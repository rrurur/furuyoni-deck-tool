// Furuyoni triathlon: independent, browser/account-scoped progress.
export function tarotGroup(t) {
  const m=String(t?.img||"").match(/tarot_(\d+)/);
  return m?m[1]:String(t?.name||"").replace(/_a{1,2}[12]$/,"");
}

export function triathlonPool(tarots,replayNames,legacyNames,format) {
  const replay=new Set(replayNames), legacy=new Set(legacyNames);
  // The two additional reenactment variants are not in the original 10-2 release.
  const old=t=>legacy.has(t.name)&&!["korunu_a1","megumi_a1"].includes(t.name);
  const origin=t=>!/_a{1,2}[12]$/.test(t.name);
  return tarots.filter(t=>{
    if(format.season==="10-2"){
      if(!old(t))return false;
      if(format.pool==="classic")return true;
      return replay.has(t.name)&&(format.pool!=="origin"||origin(t));
    }
    if(format.pool==="classic")return true;
    return replay.has(t.name)&&(format.pool!=="origin"||origin(t));
  });
}

export function randomTarots(pool,count,completed=[],rng=Math.random) {
  const done=new Set(completed), seen=new Set(), selected=[];
  function shuffle(list){
    const out=list.slice();
    for(let i=out.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
    return out;
  }
  // Always exhaust distinct uncleared goddesses before choosing cleared fillers.
  for(const t of [...shuffle(pool.filter(t=>!done.has(t.name))),...shuffle(pool.filter(t=>done.has(t.name)))]){
    if(seen.has(tarotGroup(t)))continue;
    selected.push(t);seen.add(tarotGroup(t));
    if(selected.length===count)break;
  }
  return selected.length===count?shuffle(selected):[];
}

export function fillRandomTarots(pool,selected,completed=[],rng=Math.random){
  const fixed=selected.slice();
  const remaining=3-fixed.length;
  if(remaining<=0)return fixed;
  const groups=new Set(fixed.map(tarotGroup));
  const additions=randomTarots(pool.filter(t=>!groups.has(tarotGroup(t))),remaining,completed,rng);
  return additions.length===remaining?[...fixed,...additions]:fixed;
}

export function makeRun(format,pool,now=Date.now(),id=String(now)) {
  return {id,format:{...format},targets:[...new Set(pool.map(t=>t.name))],completed:[],records:[],startedAt:now,endedAt:null,status:"active"};
}

export function applyResult(run,attempt,key,now=Date.now(),playId=null){
  if(!run||!attempt||attempt.runId!==run.id||!key||run.records.some(r=>r.key===key||(playId&&r.playId===playId)))return run;
  const candidates=Array.isArray(attempt.candidates)?attempt.candidates.slice():[];
  const adopted=Array.isArray(attempt.adopted)?attempt.adopted.slice():[];
  const records=[...run.records,{key,kind:attempt.kind,candidates,adopted,season:attempt.season,pool:attempt.pool,timeMs:attempt.timeMs||now,...(playId?{playId}:{}),recordedAt:now}];
  return rebuildRun(run,records,now);
}

function rebuildRun(run,records,now=Date.now()){
  const completed=new Set(),firstWins=new Map();
  for(const r of records)if(r.kind==="win")for(const n of r.adopted){
    if(!n)continue;
    completed.add(n);
    const time=Math.max(run.startedAt,r.timeMs||r.recordedAt||now);
    if(!firstWins.has(n)||time<firstWins.get(n))firstWins.set(n,time);
  }
  const finished=run.targets.length>0&&run.targets.every(n=>completed.has(n));
  const status=finished?"complete":run.status==="ended"?"ended":"active";
  const endedAt=finished?Math.max(run.startedAt,...run.targets.map(n=>firstWins.get(n)||now)):status==="ended"?run.endedAt:null;
  return {...run,records,completed:[...completed],endedAt,status};
}

// New entries use the history document ID. Old entries used a replay fingerprint.
export function removeResult(run,playId,legacyAttempt=null,now=Date.now()){
  if(!run||!playId||!Array.isArray(run.records))return run;
  const directKey="record:"+playId;
  const legacyKey=legacyAttempt?.timeMs?resultKey(legacyAttempt,playId):null;
  const records=run.records.filter(r=>r.playId?r.playId!==playId:r.key!==directKey&&(!legacyKey||r.key!==legacyKey));
  return records.length===run.records.length?run:rebuildRun(run,records,now);
}

export function resultKey(attempt,id) {
  return attempt?.timeMs?JSON.stringify(["replay",attempt.timeMs,[...attempt.candidates].sort(),[...attempt.adopted].sort(),attempt.kind]):`record:${id}`;
}

export function legacyTarots(tarots,paths) {
  const entries=paths.map(p=>({p,m:String(p).match(/\/na_(\d{2})_[a-z]+_(o[123]?|a{1,2}[12])_([ns])_(\d+)(?:_s\d+(?:_\d+)?|_rework)?\.png$/i)})).filter(x=>x.m);
  return tarots.map(t=>{
    const no=tarotGroup(t).padStart(2,"0"), name=t.name;
    const variant=name.match(/_(a{1,2}[12])$/)?.[1]||(name.startsWith("innealra_nornir_")?`o${name.at(-1)}`:"o");
    const map=new Map();
    for(const v of ["o",variant])for(const {p,m} of entries)if(m[1]===no&&m[2]===v)map.set(`${m[3]}_${m[4]}`,p);
    return {...t,cards:map.size?[...map.values()]:t.cards};
  });
}

export function createTriathlon({poolFor,ordinaryPool,onPick,onFormat,onExit,canChange,canDraw=canChange,labelOf,getPool=()=>"complete",getSelected=()=>[],onFill=()=>{},onProgress=()=>{},onEnabledChange=()=>{}}){
  const $=id=>document.getElementById(id);
  const toggle=$("triathlonToggle"),panel=$("triathlonPanel"),rule=$("triathlonRule"),season=$("triathlonSeason"),start=$("triathlonStart"),end=$("triathlonEnd"),reset=$("triathlonReset"),r2=$("randomTwo"),r3=$("randomThree"),status=$("triathlonStatus"),remaining=$("triathlonRemaining"),completed=$("triathlonCompleted"),clock=$("triathlonClock"),history=$("triathlonHistory");
  let account="",state={enabled:false,run:null,history:[]};
  const key=()=>`furuyoni_triathlon_v1:${account||"local"}`;
  const read=()=>{try{const v=JSON.parse(localStorage.getItem(key())||"null");return v&&Array.isArray(v.history)?v:{enabled:false,run:null,history:[]};}catch{return {enabled:false,run:null,history:[]};}};
  const write=next=>{try{localStorage.setItem(key(),JSON.stringify(next));state=next;return true;}catch(e){console.error(e);return false;}};
  const archiveHistory=(items,run)=>[...new Map([...items,...(run?.status==="complete"?[run]:[])].filter(Boolean).map(r=>[r.id,r])).values()];
  const successHistory=(items,run)=>archiveHistory(items,run).filter(r=>r.status==="complete"&&!(run&&r.id===run.id&&run.status!=="complete"));
  const active=()=>state.enabled&&state.run?.status==="active"?state.run:null;
  const fmtTime=n=>n?new Date(n).toLocaleString("ja-JP"):"—";
  function duration(ms){let t=Math.max(0,Math.floor(ms/1000));return `${Math.floor(t/3600)}:${String(Math.floor(t/60)%60).padStart(2,"0")}:${String(t%60).padStart(2,"0")}`;}
  function tick(){const run=state.run;clock.textContent=run?`開始 ${fmtTime(run.startedAt)} ／ 終了 ${fmtTime(run.endedAt)} ／ 経過 ${duration((run.endedAt||Date.now())-run.startedAt)}`:"";}
  function render(){
    const run=state.run,isActive=!!active(),running=run?.status==="active";
    toggle.checked=state.enabled;panel.hidden=!state.enabled;
    if(running){rule.value=String(run.format.count);season.value=run.format.season;}
    rule.disabled=season.disabled=!!running;
    start.disabled=!!running;end.disabled=!running;reset.disabled=!run;
    r2.disabled=r3.disabled=false;
    for(const [id,select] of [["triathlonRule",rule],["triathlonSeason",season]]){
      for(const b of document.querySelectorAll?.('[data-tri-control="'+id+'"]')||[]){
        b.disabled=select.disabled;b.setAttribute("aria-pressed",String(b.dataset.value===select.value));
      }
    }
    status.textContent=(run?`${run.status==="complete"?"達成":run.status==="ended"?"終了":state.enabled?"挑戦中":"一時停止"}　${run.targets.filter(n=>run.completed.includes(n)).length}/${run.targets.length}柱　${run.records.filter(r=>r.kind==="win").length}勝 ${run.records.filter(r=>r.kind==="loss").length}敗`:"");
    const done=new Set(run?.completed||[]);
    const labels=names=>names.map(labelOf).join("　")||"—";
    remaining.textContent=run?`未達成：${labels(run.targets.filter(n=>!done.has(n)))}`:"";
    completed.textContent=run?`達成：${labels(run.completed)}`:"";
    history.replaceChildren();
    for(const old of successHistory(state.history,state.run).reverse()){
      const line=document.createElement("div");
      line.textContent=`${old.format.count===3?"三拾一捨":"通常"}／${old.format.season==="1-2"?"再演1-2":"10-2"}／${({complete:"完全",origin:"起源",classic:"古典"})[old.format.pool]}　${old.targets.filter(n=>old.completed.includes(n)).length}/${old.targets.length}柱　${fmtTime(old.startedAt)} ～ ${fmtTime(old.endedAt)}　${duration((old.endedAt||old.startedAt)-old.startedAt)}`;
      history.appendChild(line);
    }
    onProgress(state.enabled?run?.completed||[]:[]);
    tick();
  }
  function changeAccount(uid){account=uid||"";state=read();render();}
  toggle.addEventListener("change",()=>{
    if(!canChange()){toggle.checked=state.enabled;return;}
    const wasActive=!!active();
    const next={...read(),enabled:toggle.checked};
    if(write(next)){onEnabledChange(state.enabled);if(active())onFormat(active().format);else if(wasActive)onExit();}render();
  });
  function begin(count=Number(rule.value)){
    if(!canChange())return false;
    const latest=read();if(latest.run?.status==="active")return false;
    const f={count,season:season.value,pool:getPool()};
    rule.value=String(count);
    const p=poolFor(f);if(new Set(p.map(tarotGroup)).size<f.count){render();return false;}
    const now=Date.now(),id=globalThis.crypto?.randomUUID?.()||`${now}-${Math.random()}`;
    const next={enabled:true,run:makeRun(f,p,now,id),history:archiveHistory(latest.history,latest.run)};
    const ok=write(next);if(ok){onFormat(f);}render();return ok;
  }
  start.addEventListener("click",()=>begin());
  for(const b of document.querySelectorAll?.("[data-tri-control]")||[]){b.addEventListener("click",()=>{const select=$(b.dataset.triControl);if(!select.disabled){select.value=b.dataset.value;render();}});}
  end.addEventListener("click",()=>{
    if(!canChange())return;
    const latest=read();if(latest.run?.status!=="active"||!confirm("現在のトライアスロンを終了しますか？"))return;
    if(write({...latest,enabled:false,run:{...latest.run,status:"ended",endedAt:Date.now()}})){onEnabledChange(false);onExit();}render();
  });
  reset.addEventListener("click",()=>{
    if(!canChange())return;
    const latest=read();if(!latest.run)return;
    const wasActive=!!active();
    const history=archiveHistory(latest.history,latest.run);
    if(write({...latest,run:null,history})){if(wasActive)onExit();}render();
  });
  function draw(count){
    if(!canDraw())return;
    state=read();
    // Random selection must never create a run or start its timer.
    const run=active();
    const choices=randomTarots(run?poolFor(run.format).filter(t=>run.targets.includes(t.name)):ordinaryPool(),count,run?.completed||[]);
    if(!choices.length){render();return;}
    onPick(choices,run?.format||null);render();
  }
  r2.addEventListener("click",()=>draw(2));r3.addEventListener("click",()=>draw(3));
  $("randomRemaining")?.addEventListener("click",()=>{
    if(!canDraw())return;
    state=read();
    const fixed=getSelected();
    const choices=fillRandomTarots(ordinaryPool(),fixed,active()?.completed||[]);
    if(choices.length>fixed.length){onFill(choices);render();}
  });
  function capture({candidates,adopted,kind,season,pool,timeMs}){
    state=read();
    if(!state.enabled)return null;
    const existing=state.run;
    // A checked box is sufficient: create a run only after the first save succeeds.
    let run=existing;
    if(!run||run.status==="ended"){
      const format={count:Number(rule.value),season:seasonSelectValue(),pool:getPool()};
      const now=Date.now(),id=globalThis.crypto?.randomUUID?.()||`${now}-${Math.random()}`;
      run=makeRun(format,poolFor(format),now,id);
    }
    return {account,runId:run.id,previousRunId:existing?.id||null,newRun:run===existing?null:run,candidates:[...candidates],adopted:[...adopted],kind,season,pool,timeMs:Number(timeMs)||null};
  }
  function seasonSelectValue(){return season.value;}
  function record(attempt,id){
    if(!attempt||!id||attempt.account!==account)return;
    const latest=read();
    if((latest.run?.id||null)!==attempt.previousRunId)return;
    const base=attempt.newRun||latest.run;
    if(!base)return;
    // Each separately saved history entry is a self-reported result.
    const run=applyResult(base,attempt,"record:"+id,Date.now(),id);
    if(run!==base&&write({...latest,run,history:archiveHistory(archiveHistory(latest.history,latest.run),run)})){
      if(run.status==="complete"&&base.status!=="complete")onExit();
    }else state=read();
    render();
  }
  function remove(playId,legacyAttempt=null,owner=account){
    if(owner!==account)return;
    const latest=read(),before=latest.enabled&&latest.run?.status==="active";
    const run=removeResult(latest.run,playId,legacyAttempt);
    const history=latest.history.map(old=>{
      const next=old.id===run?.id?run:removeResult(old,playId,legacyAttempt);
      return next!==old&&next.status==="active"&&next.id!==run?.id?{...next,status:"ended",endedAt:old.endedAt}:next;
    });
    if(run===latest.run&&history.every((r,i)=>r===latest.history[i]))return;
    if(write({...latest,run,history})){
      if(!before&&active())onFormat(active().format);
      else if(before&&!active())onExit();
    }
    render();
  }
  window.addEventListener("storage",e=>{if(e.key===key()){
    const before=active()?.id,wasEnabled=state.enabled;state=read();const after=active()?.id;
    if(wasEnabled!==state.enabled)onEnabledChange(state.enabled);
    if(after&&after!==before)onFormat(active().format);else if(before&&!after)onExit();render();
  }});
  setInterval(tick,1000);
  render();
  return {changeAccount,isEnabled:()=>!!state.enabled,activeFormat:()=>active()?.format||null,completedNames:()=>state.enabled?state.run?.completed||[]:[],render,capture,record,remove};
}
