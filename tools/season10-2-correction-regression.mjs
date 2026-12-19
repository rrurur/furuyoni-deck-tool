import assert from 'node:assert/strict';
import fs from 'node:fs';
import {seasonalCardAssetUrl} from '../season-card-assets.js';
import {assetImageCandidates,applyAssetImageFallback,loadAssetImageFallback} from '../asset-image-resolver.js';
const CONFIG_PATH=new URL('../season_config.json',import.meta.url);
const folder='s10-2-20261220-corrected';
const config=JSON.parse(fs.readFileSync(CONFIG_PATH));
const manifest=JSON.parse(fs.readFileSync(new URL('./season10-2-correction-hashes.json',import.meta.url)));
const keys=Object.keys(manifest).map(n=>'images/'+n);
assert.equal(keys.length,19);
const oldOnly=keys.filter(p=>p!=='images/na_03_himika_o_n_6.png');
const baseline=structuredClone(config);
delete baseline.cardAssetOverlays['10-2'];
delete baseline.cardAssetOverlays['1-1'];
const e=baseline.cardAssetOverlays['1-2'];
e.paths=e.paths.filter(p=>!keys.includes(p));
e.foldersByPath=Object.fromEntries(Object.entries(e.foldersByPath).filter(([p])=>!keys.includes(p)));
delete e.aliases['images/na_26_o3_f_1.png'];
assert.deepEqual(config.cardAssetOverlays['10-2'].paths.slice().sort(),keys.slice().sort());
assert.deepEqual(config.cardAssetOverlays['1-1'].paths.slice().sort(),oldOnly.slice().sort());
assert.equal(e.paths.length,24);
const check=(path,season)=>{
  const canonical=path.replace(/^images\/re_/,'images/na_').replace(/_s\d+(?:_\d+)?(?=\.png$)/,'').replace('na_26_o3_f_1.png','na_26_innealra_o3_f_1.png');
  const should=season==='10-2'?keys.includes(canonical):['1-2','再演1-2','1-1','再演1-1','再演'].includes(season)&&oldOnly.includes(canonical);
  const actual=seasonalCardAssetUrl(path,season,config);
  if(should)assert.equal(actual,config.assetBaseUrl+'/'+folder+'/'+canonical);
  else assert.equal(actual,seasonalCardAssetUrl(path,season,baseline));
  if(should){assert.equal(assetImageCandidates(path,season,config)[0],actual);const img={};applyAssetImageFallback(img,path,season,config);assert.equal(img.src,actual);}
  else if(season===''&&oldOnly.includes(canonical))assert.equal(assetImageCandidates(path,season,config)[0],config.assetBaseUrl+'/'+folder+'/'+canonical);
  else assert.deepEqual(assetImageCandidates(path,season,config),assetImageCandidates(path,season,baseline));
};
for(const path of [...keys,...Object.values(manifest).map(x=>'images/'+x.source.split('/').at(-1)),...keys.map(p=>p.replace('.png','_s10_2.png')),...keys.map(p=>p.replace('na_','re_')),
    'images/na_26_o3_f_1.png','images/re_26_o3_f_1.png','images/na_20_kanawe_o_n_2_s7_2.png','images/na_18_mizuki_o_s_3_s7_2.png','images/na_21_kamuwi_o_s_1_s7_2.png','images/na_22_renri_o_n_6_s8_2.png','images/na_23_akina_o_n_2_s9_5.png','images/na_16_yatsuha_a1_s_4_s7_2.png','images/na_20_kanawe_o_s_1_s6_2.png','images/na_23_akina_o_n_7_s8_2.png','images/na_23_akina_o_s_4_s8_2.png',
    'images/na_26_innealra_o3_f_1_az.png','images/na_13_utsuro_o_n_1.png','images/na_08_hagane_o_n_6.png','images/na_01_yurina_o_n_1.png','tarots/tarot_20.png']){
 for(const season of ['10-2','1-1','再演1-1','再演','1-2','再演1-2','10-1','10-0',''])check(path,season);
}
console.log('10-2 official corrections: all '+keys.length+' cards, later unreworked cards, prior Saien overrides and earlier seasons verified');
