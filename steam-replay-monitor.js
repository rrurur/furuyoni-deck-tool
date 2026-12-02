// Browser-only, account-scoped Steam replay monitor. Never reads outside the chosen folder.
export function replaySignature(file){
  return JSON.stringify([file.name,file.size,file.lastModified]);
}
export function completedReply(data){
  return !!(data?.InitData && Array.isArray(data.Records) && data.Records.length
    && [1,2].includes(Number(data.LocalPlayerId))
    && Number(data.Time)>0
    && (typeof data.Result==="boolean" || data.IsDraw===true || data.IsInterrupted===true));
}
export function sameReplayRecord(row,payload){
  const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length
    && JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
  return Number(row.replayTimeMs)===payload.replayTimeMs && row.resultType===payload.resultType
    && same(row.myTarotNames,payload.myTarotNames) && same(row.oppTarotNames,payload.oppTarotNames)
    && same(row.cardPaths,payload.cardPaths) && same(row.oppCardPaths,payload.oppCardPaths)
    && (Number(row.replayChunkCount)>0 || !!row.replayPath);
}
export function buildAutoReplayPayload(imported,{season,matchType,resultType,replayTimeMs,tarotIndexByName,cardIdByPath}){
  const names=(value,minimum,maximum)=>{
    if(!Array.isArray(value)||value.length<minimum||value.length>maximum
      ||new Set(value).size!==value.length||value.some(n=>!tarotIndexByName.has(n)))
      throw new Error("リプレイのキャラクター情報が不完全です。");
    return value.slice();
  };
  const cards=value=>{
    if(!Array.isArray(value)||value.length!==10||value.some(p=>typeof p!=="string"||!p))
      throw new Error("リプレイのデッキ情報が不完全です。");
    return value.slice();
  };
  const myTarotNames=names(imported.myTarotNames,2,3);
  const oppTarotNames=names(imported.oppTarotNames,2,3);
  const mySelectedTarotNames=names(imported.mySelectedTarotNames,2,2);
  const oppSelectedTarotNames=names(imported.oppSelectedTarotNames,2,2);
  if(!mySelectedTarotNames.every(n=>myTarotNames.includes(n))||!oppSelectedTarotNames.every(n=>oppTarotNames.includes(n)))
    throw new Error("リプレイの選択情報が不完全です。");
  const cardPaths=cards(imported.myDeckPaths),oppCardPaths=cards(imported.oppDeckPaths);
  const ids=paths=>paths.map(p=>cardIdByPath.get(p)??-1);
  return {season,matchType,resultType,replayTimeMs,deckName:"",memo:"",
    myTarotNames,oppTarotNames,mySelectedTarotNames,oppSelectedTarotNames,
    myTarotIdx:myTarotNames.map(n=>tarotIndexByName.get(n)),
    oppTarotIdx:oppTarotNames.map(n=>tarotIndexByName.get(n)),
    cardPaths,oppCardPaths,cardIds:ids(cardPaths),oppCardIds:ids(oppCardPaths)};
}
function dbOpen(){
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open("furuyoni-steam-watch-v1",1);
    r.onupgradeneeded=()=>r.result.createObjectStore("accounts");
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
}
async function storeOp(uid,action,value){
  const db=await dbOpen();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction("accounts",action==="get"?"readonly":"readwrite");
    const store=tx.objectStore("accounts");
    const req=action==="get"?store.get(uid):action==="delete"?store.delete(uid):store.put(value,uid);
    tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
}
export function createSteamReplayMonitor({button,getUid,save,afterSave,downloadBridge,report=console.warn,getTriathlonEnabled=()=>false,store=storeOp}){
  const endpoint="http://127.0.0.1:17391";
  let uid=null,config=null,timer=null,generation=0,busy=false,connected=false,deadline=0,downloaded=false;
  const supported=!!window.fetch && !!window.indexedDB && !!navigator.locks && typeof File==="function";
  const lock=(id,callback)=>navigator.locks.request("furuyoni-steam:"+id,callback);
  const stop=()=>{generation++;clearTimeout(timer);timer=null;busy=false;connected=false;downloaded=false;deadline=0;};
  const paint=()=>{button.hidden=!supported;button.disabled=!uid;button.textContent="Steam連携";};
  const current=(id,gen)=>uid===id && getUid()===id && generation===gen;
  const active=(id,gen)=>current(id,gen)&&config?.enabled===true&&(config.mode!=="triathlon"||getTriathlonEnabled());
  const schedule=(gen,delay=2000)=>{
    if(!active(uid,gen))return;
    clearTimeout(timer);
    timer=setTimeout(()=>{timer=null;scan(gen);},delay);
  };
  async function request(path){
    const response=await fetch(endpoint+path,{method:"GET",mode:"cors",cache:"no-store",credentials:"omit"});
    if(!response.ok)throw new Error("Local Steam bridge unavailable");
    return response.json();
  }
  async function acknowledge(id){await request("/ack?id="+encodeURIComponent(id));}
  const sameSession=(a,b)=>a?.enabled===true&&a.mode===b?.mode&&a.startedAt===b?.startedAt;
  async function scan(gen){
    const id=uid;
    if(!active(id,gen)||busy)return;
    busy=true;
    try{
      const status=await request("/status");
      if(!active(id,gen))return;
      if(!status?.ready)throw new Error("Steam bridge is not ready");
      connected=true;
      const response=await request("/next");
      if(!active(id,gen))return;
      if(response?.item){
        const item=response.item;
        const state=await store(id,"get");
        if(!active(id,gen))return;
        if(!sameSession(state,config)){stop();config=state;paint();return;}
        // The bridge can retain a queue while posting is switched off.
        // Acknowledge old entries without publishing or deleting local files.
        const modified=Number(item.lastModifiedMs);
        if(state.done?.[item.id]||(config.mode==="triathlon"&&(!modified||modified<=config.startedAt))){
          if(active(id,gen))await acknowledge(item.id);
        }else{
          const binary=atob(item.data);
          const bytes=new Uint8Array(binary.length);
          for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
          const file=new File([bytes],item.name,{type:"application/octet-stream",lastModified:modified||Date.now()});
          await save(file,id,()=>active(id,gen));
          if(!active(id,gen))return;
          const saved=await lock(id,async()=>{
            if(!active(id,gen))return false;
            const latest=await store(id,"get");
            if(!active(id,gen)||!sameSession(latest,config))return false;
            const done={...(latest.done||{}),[item.id]:true};
            const keys=Object.keys(done);
            for(const key of keys.slice(0,Math.max(0,keys.length-2000)))delete done[key];
            const next={...latest,done};
            await store(id,"put",next);
            if(active(id,gen))config=next;
            return active(id,gen);
          });
          if(!saved||!active(id,gen))return;
          await acknowledge(item.id);
          if(active(id,gen))await afterSave();
        }
      }
      if(active(id,gen))schedule(gen,1000);
    }catch(error){
      if(!current(id,gen))return;
      connected=false;report("Steam replay bridge:",error);
      if(active(id,gen)){
        if(config.mode!=="triathlon"&&deadline&&Date.now()>deadline){
          await configure(false,"manual",false);
        }else schedule(gen,5000);
      }
    }finally{if(current(id,gen))busy=false;}
  }
  async function connectAndSchedule(id,gen,download){
    if(!active(id,gen))return;
    try{
      const status=await request("/status");
      if(!status?.ready)throw new Error("Steam bridge is not ready");
      if(!active(id,gen))return;
      connected=true;
    }catch{
      if(!active(id,gen))return;
      connected=false;
      if(download&&!downloaded){downloaded=true;downloadBridge?.();}
    }
    if(active(id,gen))schedule(gen,0);
  }
  async function configure(enabled,mode,download=false){
    const id=uid;
    if(!id||!supported||getUid()!==id)return;
    if(enabled&&config?.enabled&&config.mode===mode){
      if(!busy&&!connected)await connectAndSchedule(id,generation,download);
      return;
    }
    // Invalidate in-flight work immediately, before any asynchronous storage call.
    stop();
    const gen=generation,startedAt=Date.now();
    config={...(config||{}),enabled,mode,startedAt};
    paint();
    try{
      const next=await lock(id,async()=>{
        const old=await store(id,"get");
        if(!current(id,gen))return null;
        const value={...(old||{}),enabled,mode,startedAt,done:old?.done||{}};
        await store(id,"put",value);return value;
      });
      if(!next||!current(id,gen))return;
      config=next;
      if(enabled){
        if(mode==="manual")deadline=Date.now()+15*60*1000;
        await connectAndSchedule(id,gen,download);
      }
    }catch(error){if(current(id,gen)){config={...config,enabled:false};report("Steam bridge account state:",error);}}
  }
  async function accountChanged(nextUid){
    stop();uid=nextUid||null;config=null;paint();
    if(!uid||!supported)return;
    const id=uid,gen=generation;
    try{
      const next=await lock(id,async()=>{
        const old=await store(id,"get");
        if(!current(id,gen))return null;
        const tri=getTriathlonEnabled();
        if(tri&&!(old?.enabled&&old.mode==="triathlon")){
          const value={...(old||{}),enabled:true,mode:"triathlon",startedAt:Date.now(),done:old?.done||{}};
          await store(id,"put",value);return value;
        }
        if(!tri&&old?.mode==="triathlon"&&old.enabled){
          const value={...old,enabled:false};
          await store(id,"put",value);return value;
        }
        return old||{enabled:false,done:{}};
      });
      if(!next||!current(id,gen))return;
      config=next;if(config.enabled)schedule(gen,0);
    }catch(error){report("Steam bridge account state:",error);}
  }
  function setTriathlonEnabled(enabled){return configure(!!enabled,"triathlon",!!enabled);}
  button.addEventListener("click",async()=>{
    if(!uid||!supported||getUid()!==uid||busy)return;
    if(getTriathlonEnabled()){
      // While checked, the checkbox owns the setting. Steam button can reconnect.
      await configure(true,"triathlon",true);return;
    }
    await configure(!(config?.enabled&&connected),"manual",true);
  });
  paint();
  return {accountChanged,setTriathlonEnabled};
}
