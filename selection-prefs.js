// Account-scoped, last visible selection. An empty selection is intentional.
export function normalizeLastSelection(value){
  if(!value||typeof value!=="object"||!Array.isArray(value.myNames)||!Array.isArray(value.oppNames))return null;
  const names=values=>values.filter(n=>typeof n==="string"&&n.length>0).slice(0,3);
  return {
    matchType:typeof value.matchType==="string"?value.matchType:"complete",
    season:typeof value.season==="string"?value.season:"",
    myNames:names(value.myNames),oppNames:names(value.oppNames)
  };
}
export function preferredLastSelection(local,remote){
  return normalizeLastSelection(local)||normalizeLastSelection(remote);
}

// Use the exact already-sorted visible history, not cached character preferences.
export function firstHistoryMatch(rows,matchTypeNum){
  return (Array.isArray(rows)?rows:[]).find(row=>row?.matchTypeNum===matchTypeNum)||null;
}
