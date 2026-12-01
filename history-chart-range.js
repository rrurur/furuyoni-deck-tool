// Each played match occupies equal horizontal space. Calendar gaps consume none.
export function historyChartPoints(plays, timeOf, auto=false){
  const sorted=plays.map((p,i)=>({p,t:Number(timeOf(p)),i}))
    .filter(x=>Number.isFinite(x.t)&&x.t>0&&(x.p.resultTypeNum===0||x.p.resultTypeNum===1))
    .sort((a,b)=>a.t-b.t||a.i-b.i);
  // Default: most matches within any seven-day window; ties prefer the latest window.
  let first=0,last=sorted.length-1;
  if(auto&&sorted.length){
    const week=7*24*60*60*1000;
    let left=0,best=0;
    for(let right=0;right<sorted.length;right++){
      while(sorted[right].t-sorted[left].t>=week)left++;
      const count=right-left+1;
      if(count>=best){best=count;first=left;last=right;}
    }
  }
  let wins=0;
  return sorted.slice(first,last+1).map((x,i)=>{
    if(x.p.resultTypeNum===0)wins++;
    return {t:x.t,wr:wins/(i+1)*100};
  });
}
export function historyChartTicks(points,maxTicks=5){
  const n=points.length;if(!n)return [];
  const count=Math.min(n,maxTicks);
  const indices=Array.from({length:count},(_,i)=>count===1?0:Math.round(i*(n-1)/(count-1)));
  return indices.map(i=>({i,t:points[i].t}));
}
