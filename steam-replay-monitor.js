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
export function createSteamReplayMonitor({button,getUid,save,afterSave,downloadBridge,report=console.warn}){
  const endpoint="http://127.0.0.1:17391";
  let uid=null,config=null,timer=null,generation=0,busy=false,connected=false,deadline=0,downloaded=false;
  const supported=!!window.fetch && !!window.indexedDB && !!navigator.locks && typeof File==="function";
  const lock=(id,callback)=>navigator.locks.request("furuyoni-steam:"+id,callback);
  const stop=()=>{generation++;clearTimeout(timer);timer=null;busy=false;connected=false;downloaded=false;};
  const paint=()=>{
    button.hidden=!supported;
    button.disabled=!uid;
    button.textContent="Steam連携";
  };
  const active=(id,gen)=>uid===id && getUid()===id && generation===gen && config?.enabled===true;
  const schedule=(gen,delay=2000)=>{
    if(gen!==generation||!uid||!config?.enabled)return;
    clearTimeout(timer);
    timer=setTimeout(()=>{timer=null;scan(gen);},delay);
  };
  async function request(path){
    const response=await fetch(endpoint+path,{method:"GET",mode:"cors",cache:"no-store",credentials:"omit"});
    if(!response.ok)throw new Error("Local Steam bridge unavailable");
    return response.json();
  }
  async function acknowledge(id){
    await request("/ack?id="+encodeURIComponent(id));
  }
  async function scan(gen){
    const id=uid;
    if(!active(id,gen)||busy)return;
    busy=true;
    try{
      const status=await request("/status");
      if(!status?.ready)throw new Error("Steam bridge is not ready");
      connected=true;
      const response=await request("/next");
      if(response?.item){
        const item=response.item;
        const state=await storeOp(id,"get")||config;
        if(!active(id,gen))return;
        if(state.done?.[item.id]){
          await acknowledge(item.id);
        }else{
          const binary=atob(item.data);
          const bytes=new Uint8Array(binary.length);
          for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
          const file=new File([bytes],item.name,{type:"application/octet-stream",lastModified:Number(item.lastModifiedMs)||Date.now()});
          await save(file,id,()=>active(id,gen));
          if(!active(id,gen))return;
          state.done={...(state.done||{}),[item.id]:true};
          const doneKeys=Object.keys(state.done);
          if(doneKeys.length>2000){
            for(const key of doneKeys.slice(0,doneKeys.length-2000))delete state.done[key];
          }
          await storeOp(id,"put",state);
          config=state;
          await acknowledge(item.id);
          await afterSave();
        }
      }
      if(active(id,gen))schedule(gen,1000);
    }catch(error){
      connected=false;
      report("Steam replay bridge:",error);
      if(active(id,gen)){
        if(deadline&&Date.now()>deadline){
          config={...config,enabled:false};
          await storeOp(id,"put",config).catch(report);
          stop();
          paint();
        }else schedule(gen,5000);
      }
    }finally{
      busy=false;
    }
  }
  async function accountChanged(nextUid){
    stop();
    uid=nextUid||null;
    config=null;
    paint();
    if(!uid||!supported)return;
    const id=uid,gen=generation;
    try{
      const state=await storeOp(id,"get");
      if(uid!==id||getUid()!==id||generation!==gen)return;
      config=state?.enabled?state:{enabled:false,done:state?.done||{}};
      if(config.enabled){
        deadline=0;
        schedule(gen,1000);
      }
    }catch(error){report("Steam bridge account state:",error);}
  }
  button.addEventListener("click",async()=>{
    const id=uid;
    if(!id||!supported||getUid()!==id||busy)return;
    if(config?.enabled&&connected){
      stop();
      config={...config,enabled:false};
      await lock(id,()=>storeOp(id,"put",config));
      paint();
      return;
    }
    const gen=generation;
    try{
      const status=await request("/status");
      if(!status?.ready)throw new Error("Steam bridge is not ready");
      connected=true;
    }catch{
      connected=false;
      if(!downloaded){
        downloadBridge?.();
        downloaded=true;
      }
    }
    if(uid!==id||generation!==gen||getUid()!==id)return;
    config={...(config||{}),enabled:true,done:config?.done||{},startedAt:config?.startedAt||Date.now()};
    deadline=Date.now()+15*60*1000;
    await lock(id,()=>storeOp(id,"put",config));
    if(uid!==id||generation!==gen)return;
    schedule(gen,0);
    paint();
  });
  paint();
  return {accountChanged};
}
