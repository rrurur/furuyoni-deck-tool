import fs from "node:fs";
import assert from "node:assert/strict";

const resolver=await import("../asset-image-resolver.js");
const config={
  assetBaseUrl:"https://furuyoni-diary-1918f.web.app/assets",
  currentSeason:"1-2",
  legacySeason:"10-2",
  currentAssetFolder:"replay",
  assetFoldersBySeason:{"再演":"replay","10-2":"s10-2"},
  assetVersion:"20261130-yatsuha-aa1-fix-01",
  imageFoldersBySeason:{"10-2":"images_10-2"},
  legacyImageFolder:"images_10-2"
};

const characters=JSON.parse(fs.readFileSync(new URL("../characters_tarot.json",import.meta.url),"utf8"));
let checkedAssetPaths=0;
for(const tarot of characters){
  for(const path of [tarot.img,...(tarot.cards||[])]){
    const urls=resolver.assetImageCandidates(path,"1-2",config);
    assert.ok(urls.some(url=>url.includes("/s10-2/")), `archive fallback missing for ${path}`);
    checkedAssetPaths++;
  }
}
assert.ok(checkedAssetPaths>=600,"expected all current character portraits and card paths to be checked");

const cardPath="images/na_22_renri_o_n_1.png";
const tarotPath="tarots/tarot_22.png";
const expectedCard=[
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_22_renri_o_n_1.png?v=20261130-yatsuha-aa1-fix-01",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_22_renri_o_n_1.png"
];
const expectedTarot=[
  "https://furuyoni-diary-1918f.web.app/assets/replay/tarots/tarot_22.png?v=20261130-yatsuha-aa1-fix-01",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/tarots/tarot_22.png"
];
assert.deepEqual(resolver.assetImageCandidates(cardPath,"1-2",config).filter(url=>expectedCard.includes(url)),expectedCard);
assert.deepEqual(resolver.assetImageCandidates(tarotPath,"1-2",config).filter(url=>expectedTarot.includes(url)),expectedTarot);
assert.deepEqual(
  resolver.assetImageCandidates(cardPath,"10-2",config).filter(url=>expectedCard.includes(url)),
  [expectedCard[1],expectedCard[0]]
);


const oldSainePath="images/na_02_saine_o_n_1_s6_2.png";
assert.deepEqual(resolver.assetImageCandidates(oldSainePath,"1-2",config).filter(url=>/na_02_saine_o_n_1(?:_s6_2)?\.png(?:\?|$)/.test(url)),[
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_o_n_1_s6_2.png?v=20261130-yatsuha-aa1-fix-01",
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_o_n_1.png?v=20261130-yatsuha-aa1-fix-01",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_02_saine_o_n_1_s6_2.png",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_02_saine_o_n_1.png"
]);
assert.deepEqual(resolver.assetImageCandidates(oldSainePath,"10-2",config).filter(url=>/na_02_saine_o_n_1(?:_s6_2)?\.png(?:\?|$)/.test(url)),[
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_02_saine_o_n_1_s6_2.png",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_02_saine_o_n_1.png",
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_o_n_1_s6_2.png?v=20261130-yatsuha-aa1-fix-01",
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_o_n_1.png?v=20261130-yatsuha-aa1-fix-01"
]);
assert.deepEqual(resolver.assetImageCandidates("images/na_02_saine_a1_n_1_rework.png","1-2",config).slice(0,2),[
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_a1_n_1_rework.png?v=20261130-yatsuha-aa1-fix-01",
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_a1_n_1.png?v=20261130-yatsuha-aa1-fix-01"
]);

const img={src:"",onerror:null,removeAttribute(name){if(name==="src")this.src="";}};
resolver.applyAssetImageFallback(img,cardPath,"1-2",config);
assert.equal(img.src,expectedCard[0]);
const fallbackCandidates=resolver.assetImageCandidates(cardPath,"1-2",config);
for(const url of fallbackCandidates.slice(1)){img.onerror();assert.equal(img.src,url);}
assert.ok(fallbackCandidates.includes(expectedCard[1]));
img.onerror();assert.equal(img.onerror,null);

const attempts=[];
const loaded=await resolver.loadAssetImageFallback(cardPath,"1-2",config,async url=>{
  attempts.push(url);
  if(url!==expectedCard[1]) throw new Error("archived asset not in current folder");
  return {src:url};
});
assert.deepEqual(attempts,fallbackCandidates.slice(0,fallbackCandidates.indexOf(expectedCard[1])+1));
assert.equal(loaded.src,expectedCard[1]);

const noAssetConfig={...config,assetBaseUrl:""};
assert.deepEqual(
  resolver.assetImageCandidates(cardPath,"10-2",noAssetConfig).slice(0,1),
  ["images_10-2/na_22_renri_o_n_1.png"]
);
console.log("asset-image-fallback-regression: PASS", checkedAssetPaths);
