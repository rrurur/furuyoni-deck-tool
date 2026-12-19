import {seasonalCardAssetUrl} from "./season-card-assets.js?v=20261220-season10-2-correction-01";

function uniqueNonEmpty(values){
  return [...new Set((values||[]).filter(value=>typeof value==="string"&&value.trim()))];
}

const FALLBACK_ASSET_SUFFIXES=["_rework","_s2","_s3","_s4","_s5","_s6","_s6_2","_s7","_s7_2","_s8","_s8_2","_s9","_s9_5","_s10"];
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
  const baseStem=stem.replace(/_rework$/i,"").replace(/_s\d+(?:_\d+)?$/i,"");
  const candidates=[path];
  if(stem!==baseStem) candidates.push(directory+baseStem+extension);
  candidates.push(directory+baseStem+"_rework"+extension);
  for(const suffix of FALLBACK_ASSET_SUFFIXES.filter(x=>x!=="_rework")){
    candidates.push(directory+baseStem+suffix+extension);
    candidates.push(directory+baseStem+"_rework"+suffix+extension);
  }
  return uniqueNonEmpty(candidates);
}

export function assetImageCandidates(assetPath, season, config){
  const path=String(assetPath||"").replace(/^\.\//,"");
  if(!path) return [];
  if(/^https?:\/\//i.test(path)) return [path];

  // Saved decks may contain the old erroneous multi-Megami image path.
  const sharedStem=path.startsWith("images/") ? path.slice(7).replace(/\.png$/i,"").replaceAll("-","_").replace(/_rework$/i,"").replace(/_s\d+(?:_\d+)?$/i,"") : "";
  const canonical= /^(?:re|na)_02(?:[/_]+04)?[/_]+saine[/_]+tokoyo_a1_n_1(?:[/_]4)?$/i.test(sharedStem) ? "images/na_02_saine_a1_n_1.png" : path;
  const variants=assetPathVariants(canonical);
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
    const urls=folders.flatMap(folder=>variants.map(variant=>{
      const url=`${baseUrl}/${folder}/${variant}`;
      return folder===currentFolder && config?.assetVersion
        ? `${url}?v=${encodeURIComponent(config.assetVersion)}`
        : url;
    }));
    const updated=seasonalCardAssetUrl(canonical,requestedSeason,config);
    return updated?[updated,...urls]:urls;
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
