import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const replaySource=fs.readFileSync(new URL("../replay-import.js",import.meta.url),"utf8");
const {canonicalReplayImagePath}=await import(`data:text/javascript;base64,${Buffer.from(replaySource).toString("base64")}`);
const script = fs.readFileSync(new URL("../script.js", import.meta.url), "utf8");
const chars = JSON.parse(fs.readFileSync(new URL("../characters_tarot.json", import.meta.url), "utf8"));
const legacy = JSON.parse(fs.readFileSync(new URL("../legacy_id_map.json", import.meta.url), "utf8"));
const currentPaths = [];
const seen = new Set();
for (const tarot of chars) {
  for (const path of tarot.cards || []) {
    if (!seen.has(path)) {
      seen.add(path);
      currentPaths.push(path);
    }
  }
}
function extractFunction(source, name) {
  const marker = new RegExp("function\\s+" + name + "\\s*\\(");
  const match = marker.exec(source);
  assert.ok(match, name + " must exist");
  const start = match.index;
  const open = source.indexOf("{", start);
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = open; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (c === "\\\\") { escaped = true; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") { quote = c; continue; }
    if (c === "{") depth++;
    if (c === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error("Unclosed function " + name);
}
const functionNames = ["canonicalCardAssetPath", "resolveStoredCardPath", "storedCardPaths", "fillSlotsFromPaths"];
const functionSource = functionNames.map(name => extractFunction(script, name)).join("\n");
const context = {
  canonicalReplayImagePath,
  CURRENT_SEASON: "1-2",
  LEGACY_SEASON: "10-2",
  LEGACY_CARD_PATHS: legacy.cardPaths,
  cardPathById: currentPaths,
  deckDisplaySeason: "1-2",
  normalizeSeason(value) {
    const season = typeof value === "string" ? value.trim() : "";
    return season || "10-2";
  }
};
vm.runInNewContext(functionSource, context);

const changedCurrentPaths = [
  "images/na_04_tokoyo_o_n_2.png",
  "images/na_04_tokoyo_o_n_3.png",
  "images/na_04_tokoyo_a2_n_3.png",
  "images/na_05_oboro_o_n_4.png",
  "images/na_05_oboro_o_n_5.png",
  "images/na_05_oboro_o_n_6.png",
  "images/na_05_oboro_a1_n_4.png",
  "images/na_08_hagane_a1_n_7.png"
];
for (const path of changedCurrentPaths) {
  const id = currentPaths.indexOf(path);
  assert.ok(id >= 0, "current card map must contain " + path);
  assert.deepEqual(Array.from(context.storedCardPaths({season:"1-2",cardIds:[id]})), [path]);
  assert.deepEqual(Array.from(context.storedCardPaths({season:"再演",cardIds:[id]})), [path]);
}

const oboroCurrentId = currentPaths.indexOf("images/na_05_oboro_o_n_4.png");
assert.equal(legacy.cardPaths[oboroCurrentId], "images/na_05_oboro_o_n_3.png");
assert.deepEqual(
  Array.from(context.storedCardPaths({season:"10-2",cardIds:[oboroCurrentId]})),
  [legacy.cardPaths[oboroCurrentId]]
);
assert.deepEqual(
  Array.from(context.storedCardPaths({cardIds:[oboroCurrentId]})),
  [legacy.cardPaths[oboroCurrentId]]
);

const saineOldPath = "images/na_02_saine_o_n_1_s6_2.png";
const saineOldId = legacy.cardPaths.indexOf(saineOldPath);
assert.ok(saineOldId >= 0);
const saineCurrentPath = currentPaths[saineOldId];
assert.equal(saineCurrentPath, "images/na_02_saine_o_n_1.png");
assert.deepEqual(
  Array.from(context.storedCardPaths({season:"1-2",cardIds:[saineOldId],cardPaths:[saineOldPath]})),
  [saineCurrentPath]
);
assert.deepEqual(
  Array.from(context.storedCardPaths({season:"1-2",cardPaths:[saineOldPath]})),
  [saineCurrentPath]
);
assert.deepEqual(
  Array.from(context.storedCardPaths({season:"10-2",cardIds:[saineOldId],cardPaths:[saineOldPath]})),
  [saineOldPath]
);

const currentSaineId = currentPaths.indexOf("images/na_02_saine_o_n_1.png");
assert.deepEqual(
  Array.from(context.storedCardPaths({season:"1-2",cardIds:[currentSaineId],cardPaths:["images/na_02_saine_o_n_1.png"]})),
  ["images/na_02_saine_o_n_1.png"]
);

const slots = Array(10).fill(null);
context.fillSlotsFromPaths(slots, [saineOldPath], [saineOldId], "1-2");
assert.deepEqual(slots.slice(0,1), [saineCurrentPath]);

for(const [from,to] of Object.entries({"na_01_yurina_a2_n_2":"na_01_yurina_a2_n_3","na_04_tokoyo_a2_n_2":"na_04_tokoyo_a2_n_3","na_05_oboro_a1_n_3":"na_05_oboro_a1_n_4","na_08_hagane_a1_n_2":"na_08_hagane_a1_n_7"})){
 const source="images/"+from+".png",target="images/"+to+".png";
 assert.equal(context.resolveStoredCardPath(source,-1,"1-2"),target);
 assert.equal(context.resolveStoredCardPath(source,-1,"再演"),target);
 assert.equal(context.resolveStoredCardPath(source,-1,"10-2"),source);
}
console.log("card-id-season-regression: PASS");
