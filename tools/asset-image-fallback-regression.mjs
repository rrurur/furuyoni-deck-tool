import fs from "node:fs";
import assert from "node:assert/strict";

const source=fs.readFileSync(new URL("../asset-image-resolver.js",import.meta.url),"utf8");
const resolver=await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
const config={
  assetBaseUrl:"https://furuyoni-diary-1918f.web.app/assets",
  currentSeason:"1-2",
  legacySeason:"10-2",
  currentAssetFolder:"replay",
  assetFoldersBySeason:{"再演":"replay","10-2":"s10-2"},
  assetVersion:"20261130-card-assets-sync-02",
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
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_22_renri_o_n_1.png?v=20261130-card-assets-sync-02",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_22_renri_o_n_1.png"
];
const expectedTarot=[
  "https://furuyoni-diary-1918f.web.app/assets/replay/tarots/tarot_22.png?v=20261130-card-assets-sync-02",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/tarots/tarot_22.png"
];
assert.deepEqual(resolver.assetImageCandidates(cardPath,"1-2",config),expectedCard);
assert.deepEqual(resolver.assetImageCandidates(tarotPath,"1-2",config),expectedTarot);
assert.deepEqual(
  resolver.assetImageCandidates(cardPath,"10-2",config),
  [expectedCard[1],expectedCard[0]]
);


const oldSainePath="images/na_02_saine_o_n_1_s6_2.png";
assert.deepEqual(resolver.assetImageCandidates(oldSainePath,"1-2",config),[
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_o_n_1_s6_2.png?v=20261130-card-assets-sync-02",
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_o_n_1.png?v=20261130-card-assets-sync-02",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_02_saine_o_n_1_s6_2.png",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_02_saine_o_n_1.png"
]);
assert.deepEqual(resolver.assetImageCandidates(oldSainePath,"10-2",config),[
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_02_saine_o_n_1_s6_2.png",
  "https://furuyoni-diary-1918f.web.app/assets/s10-2/images/na_02_saine_o_n_1.png",
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_o_n_1_s6_2.png?v=20261130-card-assets-sync-02",
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_o_n_1.png?v=20261130-card-assets-sync-02"
]);
assert.deepEqual(resolver.assetImageCandidates("images/na_02_saine_a1_n_1_rework.png","1-2",config).slice(0,2),[
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_a1_n_1_rework.png?v=20261130-card-assets-sync-02",
  "https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_a1_n_1.png?v=20261130-card-assets-sync-02"
]);

const img={src:"",onerror:null,removeAttribute(name){if(name==="src")this.src="";}};
resolver.applyAssetImageFallback(img,cardPath,"1-2",config);
assert.equal(img.src,expectedCard[0]);
img.onerror();
assert.equal(img.src,expectedCard[1]);
img.onerror();
assert.equal(img.onerror,null);

const attempts=[];
const loaded=await resolver.loadAssetImageFallback(cardPath,"1-2",config,async url=>{
  attempts.push(url);
  if(url===expectedCard[0]) throw new Error("archived asset not in current folder");
  return {src:url};
});
assert.deepEqual(attempts,expectedCard);
assert.equal(loaded.src,expectedCard[1]);

const noAssetConfig={...config,assetBaseUrl:""};
assert.deepEqual(
  resolver.assetImageCandidates(cardPath,"10-2",noAssetConfig),
  ["images_10-2/na_22_renri_o_n_1.png"]
);
console.log("asset-image-fallback-regression: PASS", checkedAssetPaths);
