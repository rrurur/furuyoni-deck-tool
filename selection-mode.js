export function inferImportedMatchType(currentType, tarotNames, replayTarotNames, originTarotNames){
  const names=[...new Set((Array.isArray(tarotNames)?tarotNames:[])
    .filter(name=>typeof name==="string"&&name.trim()))];
  if(!names.length) return currentType;

  const replaySet=new Set(Array.isArray(replayTarotNames)?replayTarotNames:[]);
  if(names.some(name=>!replaySet.has(name))) return "classic";

  const originSet=new Set(Array.isArray(originTarotNames)?originTarotNames:[]);
  if(currentType==="origin" && names.some(name=>!originSet.has(name))) return "complete";

  return currentType;
}
