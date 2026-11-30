import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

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
const functionSource = extractFunction(script, "storedCardPaths");
const context = {
  CURRENT_SEASON: "1-2",
  LEGACY_SEASON: "10-2",
  LEGACY_CARD_PATHS: legacy.cardPaths,
  cardPathById: currentPaths,
  normalizeSeason(value) {
    const season = typeof value === "string" ? value.trim() : "";
    return season || this.LEGACY_SEASON;
  }
};
vm.runInNewContext(functionSource, context);

const changedCurrentPaths = [
  "images/na_04_tokoyo_o_n_2.png",     // 跳ね兎
  "images/na_04_tokoyo_o_n_3.png",     // 雅打ち
  "images/na_04_tokoyo_a2_n_3.png",    // 畏掠め
  "images/na_05_oboro_o_n_4.png",      // 斬撃乱舞
  "images/na_05_oboro_o_n_5.png",      // 忍歩
  "images/na_05_oboro_o_n_6.png",      // 誘導
  "images/na_05_oboro_a1_n_4.png",     // 不意打ち
  "images/na_08_hagane_a1_n_7.png"     // 旋回起
];
for (const path of changedCurrentPaths) {
  const id = currentPaths.indexOf(path);
  assert.ok(id >= 0, "current card map must contain " + path);
  assert.deepEqual(Array.from(context.storedCardPaths({season:"1-2",cardIds:[id]})), [path]);
  assert.deepEqual(Array.from(context.storedCardPaths({season:"再演",cardIds:[id]})), [path]);
}

const oboroCurrentId = currentPaths.indexOf("images/na_05_oboro_o_n_4.png");
assert.equal(legacy.cardPaths[oboroCurrentId], "images/na_05_oboro_o_n_3.png",
  "fixture must expose the old/current index mismatch for Oboro");
assert.deepEqual(
  Array.from(context.storedCardPaths({season:"10-2",cardIds:[oboroCurrentId]})),
  [legacy.cardPaths[oboroCurrentId]],
  "old season records must keep the immutable legacy map"
);
assert.deepEqual(
  Array.from(context.storedCardPaths({cardIds:[oboroCurrentId]})),
  [legacy.cardPaths[oboroCurrentId]],
  "records without a season must retain legacy fallback"
);
assert.deepEqual(
  Array.from(context.storedCardPaths({season:"1-2",cardIds:[oboroCurrentId],cardPaths:["images/na_05_oboro_o_n_4.png"]})),
  ["images/na_05_oboro_o_n_4.png"],
  "explicit stored paths must take precedence over numeric IDs"
);
console.log("card-id-season-regression: PASS");
