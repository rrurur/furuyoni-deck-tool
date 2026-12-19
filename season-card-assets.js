// A dated overlay contains only cards actually updated for a particular season.
// Existing asset files remain immutable. The corrected 10-2 originals are shared by later seasons only for cards with no Saien replacement.
export function seasonalCardAssetUrl(path,season,config={}){
  const requested=String(season||"").trim();
  const canonicalSeason=requested==="再演1-2"?"1-2":(["再演","再演1-1"].includes(requested)?"1-1":requested);
  const entry=config.cardAssetOverlays?.[canonicalSeason];
  const base=String(config.assetBaseUrl||"").replace(/\/+$/,"");
  if(!entry||!base||!Array.isArray(entry.paths)||!/^[-a-zA-Z0-9_]+$/.test(entry.folder||""))return "";
  let key=String(path||"").replace(/^\.\//,"").replace(/^images\/re_/,"images/na_")
    .replace(/_rework(?=\.png$)/i,"").replace(/_s\d+(?:_\d+)?(?=\.png$)/i,"");
  // Alias only verified filename differences in the selected season.
  key=entry.aliases?.[key]||key;
  if(!entry.paths.includes(key))return "";
  const folder=entry.foldersByPath?.[key]||entry.folder;
  if(!/^[-a-zA-Z0-9_]+$/.test(folder))return "";
  return base+"/"+folder+"/"+key;
}
