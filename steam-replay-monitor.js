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
export function createSteamReplayMonitor({button,getUid,save,afterSave,report=console.warn}){
  let uid=null,config=null,timer=null,generation=0,busy=false,observed=new Map(),retry=new Map(),lastError="";
  const bridgeLink=document.getElementById("steamReplayBridgeLink");
  const isWindows=/Win/i.test(navigator.userAgentData?.platform||navigator.platform||"");
  const supported=typeof window.showDirectoryPicker==="function" && !!navigator.locks && !!window.indexedDB;
  const lock=(id,callback)=>navigator.locks.request("furuyoni-steam:"+id,callback);
  const stop=()=>{generation++;clearTimeout(timer);timer=null;observed.clear();retry.clear();};
  const paint=()=>{
    button.hidden=!supported;
    if(bridgeLink)bridgeLink.hidden=!supported||!isWindows;
    button.disabled=!uid;
    button.textContent=timer!==null||busy&&config?"自動保存停止":config?"自動保存を再開":"自動保存";
    button.title=lastError ? "自動保存エラー（再試行します）: "+lastError : "新規Steam対戦をログイン中のアカウントの公開履歴へ自動保存";
  };
  function active(id,gen){return uid===id && getUid()===id && generation===gen;}
  function schedule(gen,delay=10000){
    if(gen!==generation||!uid||!config)return;
    timer=setTimeout(()=>{timer=null;scan(gen);},delay);paint();
  }
  async function scan(gen){
    const id=uid;if(!active(id,gen)||!config)return;
    busy=true;paint();
    try{
      await lock(id,async()=>{
        if(!active(id,gen))return;
        const state=await storeOp(id,"get");
        if(!state||state.enabled!==true||state.startedAt!==config.startedAt){stop();config=null;return;}
        config=state;
        if(await state.handle.queryPermission({mode:"read"})!=="granted"){stop();return;}
        let changed=false;
        const entries=[];
        for await(const handle of state.handle.values()){
          if(handle.kind==="file"&&/\.reply$/i.test(handle.name))entries.push(handle);
        }
        for(const handle of entries){
          if(!active(id,gen))break;
          let signature;
          try{
            const file=await handle.getFile();
            if(file.lastModified<=state.startedAt||file.size<=0)continue;
            signature=replaySignature(file);
            if(state.done?.[signature])continue;
            if(observed.get(handle.name)!==signature){observed.set(handle.name,signature);continue;}
            if(Date.now()-file.lastModified<5000 || (retry.get(signature)||0)>Date.now())continue;
            const check=await handle.getFile();
            if(replaySignature(check)!==signature)continue;
            if(!active(id,gen))break;
            await save(check,id,()=>active(id,gen));
            state.done={...state.done,[signature]:true};
            await storeOp(id,"put",state);
            retry.delete(signature);lastError="";changed=true;
          }catch(error){
            if(signature)retry.set(signature,Date.now()+60000);
            lastError=String(error?.message||error);report("Steam replay auto-save:",handle.name,error);
          }
        }
        if(changed&&active(id,gen))await afterSave();
      });
    }catch(error){lastError=String(error?.message||error);report("Steam replay monitor:",error);}
    finally{busy=false; if(active(id,gen))schedule(gen);else paint();}
  }
  async function accountChanged(nextUid){
    stop();uid=nextUid||null;config=null;lastError="";paint();
    if(!uid||!supported)return;
    const id=uid,gen=generation;
    try{
      const state=await storeOp(id,"get");
      if(!active(id,gen))return;
      config=state?.enabled?state:null;
      if(config&&await config.handle.queryPermission({mode:"read"})==="granted"&&active(id,gen))schedule(gen,1000);
      else paint();
    }catch(error){report(error);}
  }
  button.addEventListener("click",async()=>{
    const id=uid;if(!id||!supported||getUid()!==id)return;
    if(timer!==null||busy&&config){
      stop();const previous=config;config=null;paint();
      try{await lock(id,()=>storeOp(id,"delete"));}
      catch(error){config=previous;report(error);paint();}
      return;
    }
    try{
      const old=config;
      // Directory picker and permission requests must be initiated by the user's click.
      let handle=old?.handle;
      if(!handle){
        try{
          handle=await window.showDirectoryPicker({mode:"read",startIn:"documents"});
        }catch(error){
          if(["AbortError","SecurityError","NotAllowedError"].includes(error?.name)){
            if(confirm("Steamのフォルダが選択できない場合は、Windows用の連携BATを使ってドキュメント内の FuruyoniReplayInbox を選択してください。\n連携BATをダウンロードしますか？")){
              const link=document.createElement("a");
              link.href=new URL("./tools/Furuyoni_SteamReplayBridge.bat",window.location.href).href;
              link.download="Furuyoni_SteamReplayBridge.bat";
              document.body.appendChild(link);
              link.click();
              link.remove();
            }
            return;
          }
          throw error;
        }
      }
      if(await handle.requestPermission({mode:"read"})!=="granted")return;
      if(uid!==id||getUid()!==id)return;
      const state=old||{handle,startedAt:Date.now(),done:{},enabled:true};
      await lock(id,()=>storeOp(id,"put",state));
      if(uid!==id||getUid()!==id)return;
      config=state;stop();schedule(generation,1000);
    }catch(error){if(error?.name!=="AbortError"){lastError=String(error?.message||error);report(error);alert("自動保存を開始できませんでした。\n"+lastError);}paint();}
  });
  paint();
  return {accountChanged};
}
