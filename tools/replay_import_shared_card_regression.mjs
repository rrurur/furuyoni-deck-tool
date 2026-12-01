import assert from "node:assert/strict";
import { assetImageCandidates } from "../asset-image-resolver.js";
import { cardCodeToPath } from "../replay-import.js";
assert.equal(cardCodeToPath("re_02_saine/tokoyo_a1_n_1",null),"images/na_02_saine_a1_n_1.png");
const candidates=assetImageCandidates("images/na_02_saine_a1_n_1.png","再演",{
  assetBaseUrl:"https://furuyoni-diary-1918f.web.app/assets",
  currentSeason:"再演",currentAssetFolder:"replay",assetVersion:"test",
  assetFoldersBySeason:{"10-2":"s10-2"}
});
assert.ok(candidates.includes("https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_a1_n_1_rework.png?v=test"));
assert.ok(candidates.includes("https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_a1_n_1_s6_2.png?v=test"));
for(const slug of ["re_02_saine_tokoyo_a1_n_1","re_02_saine_tokoyo_a1_n_1_4","re_02_04_saine_tokoyo_a1_n_1_4","re_02/04_saine_tokoyo_a1_n_1/4","re_02_saine/tokoyo_a1_n_1","re_02/04_saine/tokoyo_a1_n_1/4","na_02_saine_tokoyo_a1_n_1","re-02/04-saine/tokoyo-a1-n-1/4"]){
  assert.equal(cardCodeToPath(slug,null),"images/na_02_saine_a1_n_1.png",slug);
}
for(const saved of ["images/na_02_saine_tokoyo_a1_n_1.png","images/na_02_saine/tokoyo_a1_n_1.png","images/na_02_04_saine_tokoyo_a1_n_1_4.png"]){
 const urls=assetImageCandidates(saved,"1-2",{assetBaseUrl:"https://furuyoni-diary-1918f.web.app/assets",currentSeason:"1-2",currentAssetFolder:"replay",assetVersion:"test"});
 assert.equal(urls[0],"https://furuyoni-diary-1918f.web.app/assets/replay/images/na_02_saine_a1_n_1.png?v=test",saved);
}
assert.equal(cardCodeToPath("re_02_saine_a1_n_6",null),"images/na_02_saine_a1_n_6.png");
console.log("replay_import_shared_card_regression: PASS");
