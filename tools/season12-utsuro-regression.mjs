import assert from 'node:assert/strict';
import fs from 'node:fs';
import {seasonalCardAssetUrl} from '../season-card-assets.js';
import {assetImageCandidates,applyAssetImageFallback,loadAssetImageFallback} from '../asset-image-resolver.js';
const config=JSON.parse(fs.readFileSync(new URL('../season_config.json',import.meta.url)));
const characters=JSON.parse(fs.readFileSync(new URL('../characters_tarot.json',import.meta.url)));
const prior=config.cardAssetOverlays['1-2'];
const paths=prior.paths.filter(p=>prior.foldersByPath[p]!=='s10-2-20261220-corrected');
assert.equal(paths.length,24);
assert.equal(paths.filter(p=>prior.foldersByPath[p]).length,7);
assert.equal(paths.filter(p=>!config.cardAssetOverlays['1-2'].foldersByPath[p]).length,17);
const baseline={...config,cardAssetOverlays:{...config.cardAssetOverlays,'1-2':{...prior,paths:prior.paths.filter(p=>!paths.includes(p))}}};
for(const path of paths){
 const updated=config.assetBaseUrl+'/'+(config.cardAssetOverlays['1-2'].foldersByPath[path]||'s1-2-20261212')+'/'+path;
 assert.equal(assetImageCandidates(path,'1-2',config)[0],updated);
 const img={};applyAssetImageFallback(img,path,'1-2',config);assert.equal(img.src,updated);
 assert.equal((await loadAssetImageFallback(path,'1-2',config,async src=>({src}))).src,updated);
 for(const old of ['1-1','再演1-1','再演','10-2','10-1']){
  assert.equal(seasonalCardAssetUrl(path,old,config),'');
  assert.deepEqual(assetImageCandidates(path,old,config),assetImageCandidates(path,old,baseline));
 }
}
for(const tarot of characters){
 for(const path of [tarot.img,...tarot.cards]){
  for(const season of ['1-1','再演','10-2'])
   assert.deepEqual(assetImageCandidates(path,season,config),assetImageCandidates(path,season,baseline));
  const updated=seasonalCardAssetUrl(path,'1-2',config);
  if(updated)assert.equal(assetImageCandidates(path,'1-2',config)[0],updated);
  else assert.deepEqual(assetImageCandidates(path,'1-2',config),assetImageCandidates(path,'1-2',baseline));
 }
}
console.log('deck editor, history, export: all 24 current cards (17 preserved + 7 updates), historical seasons unchanged');

for(const [alias,canonical] of Object.entries(config.cardAssetOverlays['1-2'].aliases).filter(([,p])=>paths.includes(p))){
 const updated=seasonalCardAssetUrl(canonical,'1-2',config);
 assert.ok(updated.includes('/s1-2-20261214/'));
 for(const path of [alias,alias.replace(/\.png$/,'_s1_2.png'),alias.replace('na_','re_')]){
  assert.equal(seasonalCardAssetUrl(path,'1-2',config),updated);
  assert.equal(seasonalCardAssetUrl(path,'再演1-2',config),updated);
  for(const season of ['1-1','再演1-1','再演','10-2','10-1',''])assert.equal(seasonalCardAssetUrl(path,season,config),'');
  assert.equal(assetImageCandidates(path,'1-2',config)[0],updated);
  for(const season of ['1-1','再演','10-2'])assert.deepEqual(assetImageCandidates(path,season,config),assetImageCandidates(path,season,baseline));
 }
}
