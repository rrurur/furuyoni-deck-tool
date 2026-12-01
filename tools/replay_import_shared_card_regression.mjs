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
console.log("replay_import_shared_card_regression: PASS");
