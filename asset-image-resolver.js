function uniqueNonEmpty(values){
  return [...new Set((values||[]).filter(value=>typeof value==="string"&&value.trim()))];
}

function assetPathVariants(assetPath){
  const path=String(assetPath||"").replace(/^\.\//,"");
  if(!path) return [];
  const slash=path.lastIndexOf("/");
  const directory=slash>=0?path.slice(0,slash+1):"";
  const leaf=slash>=0?path.slice(slash+1):path;
  const dot=leaf.lastIndexOf(".");
  if(dot<=0) return [path];
  const stem=leaf.slice(0,dot);
  const extension=leaf.slice(dot);
  const withoutRework=stem.replace(/_rework$/i,"");
  const withoutSeason=stem.replace(/_s\d+(?:_\d+)?$/i,"");
  const withoutBoth=withoutRework.replace(/_s\d+(?:_\d+)?$/i,"");
  const withoutBothReverse=withoutSeason.replace(/_rework$/i,"");
  return uniqueNonEmpty([
    path,
    ...[withoutRework,withoutSeason,withoutBoth,withoutBothReverse]
      .filter(value=>value!==stem)
      .map(value=>directory+value+extension)
  ]);
}

export function assetImageCandidates(assetPath, season, config){
  const path=String(assetPath||"").replace(/^\.\//,"");
  if(!path) return [];
  if(/^https?:\/\//i.test(path)) return [path];

  const variants=assetPathVariants(path);
  const baseUrl=String(config?.assetBaseUrl||"").replace(/\/+$/,"");
  const currentSeason=String(config?.currentSeason||"");
  const requestedSeason=String(season||currentSeason);
  const currentFolder=String(config?.currentAssetFolder||"");
  const foldersBySeason=config?.assetFoldersBySeason||{};

  if(baseUrl && /^(images|tarots)\//.test(path)){
    const primaryFolder=requestedSeason===currentSeason
      ? currentFolder
      : (foldersBySeason[requestedSeason]||foldersBySeason[config?.legacySeason]||currentFolder);
    const folders=uniqueNonEmpty([
      primaryFolder,
      currentFolder,
      ...Object.values(foldersBySeason)
    ]);
    return folders.flatMap(folder=>variants.map(variant=>{
      const url=`${baseUrl}/${folder}/${variant}`;
      return folder===currentFolder && config?.assetVersion
        ? `${url}?v=${encodeURIComponent(config.assetVersion)}`
        : url;
    }));
  }

  if(path.startsWith("images/")){
    const legacyFolder=config?.imageFoldersBySeason?.[requestedSeason]
      || (requestedSeason!==currentSeason ? config?.legacyImageFolder : "");
    if(legacyFolder){
      return uniqueNonEmpty(variants.map(variant=>variant.replace(/^images\//,`${legacyFolder}/`)));
    }
  }
  return variants;
}

export function applyAssetImageFallback(img, assetPath, season, config){
  const candidates=assetImageCandidates(assetPath,season,config);
  img.onerror=null;
  if(!candidates.length){
    img.removeAttribute?.("src");
    return;
  }
  let index=0;
  img.onerror=()=>{
    index++;
    if(index<candidates.length){
      img.src=candidates[index];
    }else{
      img.onerror=null;
    }
  };
  img.src=candidates[0];
}

export async function loadAssetImageFallback(assetPath, season, config, loadImage){
  const candidates=assetImageCandidates(assetPath,season,config);
  let lastError=null;
  for(const url of candidates){
    try{
      return await loadImage(url);
    }catch(error){
      lastError=error;
    }
  }
  throw lastError||new Error(`image not found: ${assetPath}`);
}
