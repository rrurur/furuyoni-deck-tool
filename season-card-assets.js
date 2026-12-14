// A dated overlay contains only cards actually updated for a particular season.
// Existing asset folders remain immutable, including the ambiguous legacy "再演".
export function seasonalCardAssetUrl(path,season,config={}){
  const requested=String(season||"").trim();
  const canonicalSeason=requested==="再演1-2"?"1-2":requested;
  const entry=config.cardAssetOverlays?.[canonicalSeason];
  const base=String(config.assetBaseUrl||"").replace(/\/+$/,"");
  if(!entry||!base||!Array.isArray(entry.paths)||!/^[-a-zA-Z0-9_]+$/.test(entry.folder||""))return "";
  const key=String(path||"").replace(/^\.\//,"").replace(/^images\/re_/,"images/na_")
    .replace(/_rework(?=\.png$)/i,"").replace(/_s\d+(?:_\d+)?(?=\.png$)/i,"");
  if(!entry.paths.includes(key))return "";
  return base+"/"+entry.folder+"/"+key;
}
