// A dated overlay contains only cards actually updated for a particular season.
// Existing asset folders remain immutable, including the ambiguous legacy "再演".
export function seasonalCardAssetUrl(path,season,config={}){
  const requested=String(season||"").trim();
  const canonicalSeason=requested==="再演1-2"?"1-2":requested;
  const entry=config.cardAssetOverlays?.[canonicalSeason];
  const base=String(config.assetBaseUrl||"").replace(/\/+$/,"");
  if(!entry||!base||!Array.isArray(entry.paths)||!/^[-a-zA-Z0-9_]+$/.test(entry.folder||""))return "";
  let key=String(path||"").replace(/^\.\//,"").replace(/^images\/re_/,"images/na_")
    .replace(/_rework(?=\.png$)/i,"").replace(/_s\d+(?:_\d+)?(?=\.png$)/i,"");
  // Alias only verified current-season filename differences. Never remap archived assets.
  key=entry.aliases?.[key]||key;
  if(!entry.paths.includes(key))return "";
  const folder=entry.foldersByPath?.[key]||entry.folder;
  if(!/^[-a-zA-Z0-9_]+$/.test(folder))return "";
  return base+"/"+folder+"/"+key;
}
