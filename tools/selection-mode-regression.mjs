import fs from "node:fs";
import assert from "node:assert/strict";
import { inferImportedMatchType } from "../selection-mode.js";

const config=JSON.parse(fs.readFileSync(new URL("../season_config.json",import.meta.url),"utf8"));
const tarots=JSON.parse(fs.readFileSync(new URL("../characters_tarot.json",import.meta.url),"utf8"));
const replayNames=config.replayTarotNames;
const replaySet=new Set(replayNames);
const originNames=tarots
  .filter(t=>replaySet.has(t.name)&&!/_a[12]$/.test(t.name))
  .map(t=>t.name);
const allNames=tarots.map(t=>t.name);
const legacyName=allNames.find(name=>!replaySet.has(name));
const currentBase=originNames[0];
const currentVariant=replayNames.find(name=>/_a[12]$/.test(name));

assert.ok(legacyName,"fixture needs a character outside the current replay pool");
assert.ok(currentBase,"fixture needs a current base character");
assert.ok(currentVariant,"fixture needs a current A1/A2 variant");

// Importing a legacy replay while the UI was left on 完全戦 must switch to 古典戦,
// rather than silently dropping the legacy characters from either side.
const mixedCandidates=[legacyName,currentBase,currentVariant];
const legacyMode=inferImportedMatchType("complete",mixedCandidates,replayNames,originNames);
assert.equal(legacyMode,"classic");
const allowedInClassic=new Set(allNames);
assert.ok(mixedCandidates.every(name=>allowedInClassic.has(name)));

const retainedByMode=(names,mode)=>{
  const allowed=mode==="classic"?new Set(allNames):mode==="origin"?new Set(originNames):replaySet;
  return names.filter(name=>allowed.has(name));
};
assert.deepEqual(retainedByMode(mixedCandidates,legacyMode),mixedCandidates,
  "all local and opponent replay candidates must remain visible after mode filtering");

// An A1/A2 replay imported while 起源戦 is selected must switch to 完全戦.
assert.equal(
  inferImportedMatchType("origin",[currentBase,currentVariant],replayNames,originNames),
  "complete"
);
assert.equal(
  inferImportedMatchType("classic",[currentBase,currentVariant],replayNames,originNames),
  "classic"
);

// Base-only selections can remain in the user's current 完全戦 / 起源戦 mode.
assert.equal(inferImportedMatchType("origin",[currentBase],replayNames,originNames),"origin");
assert.equal(inferImportedMatchType("complete",[currentBase],replayNames,originNames),"complete");
assert.equal(inferImportedMatchType("classic",[currentBase],replayNames,originNames),"classic");
assert.equal(inferImportedMatchType("complete",[],replayNames,originNames),"complete");

// The UI must infer the mode before either import/edit path clamps the selections.
const script=fs.readFileSync(new URL("../script.js",import.meta.url),"utf8");
const importStart=script.indexOf("async function applySelectedReplay()");
const importEnd=script.indexOf("function updateMatchUI()",importStart);
const importBody=script.slice(importStart,importEnd);
assert.ok(importBody.indexOf("adoptImportedMatchType")<importBody.indexOf("clampMyPickToMode"));
const editStart=script.indexOf("function beginEdit(play)");
const editEnd=script.indexOf("/* ---------------- 保存（履歴にも使う）",editStart);
const editBody=script.slice(editStart,editEnd);
assert.ok(editBody.indexOf("adoptImportedMatchType")<editBody.indexOf("clampMyPickToMode"));
const renderStart=script.indexOf("function renderSelectedSlots(");
const renderEnd=script.indexOf("/* ---------------- 選択ロジック",renderStart);
const renderBody=script.slice(renderStart,renderEnd);
assert.ok(renderBody.includes("for (let i = 0; i < count; i++)"),
  "every selected character must get its own rendered slot");
assert.ok(script.includes('import { inferImportedMatchType } from "./selection-mode.js";'));

console.log("selection-mode-regression: PASS",JSON.stringify({legacyName,currentBase,currentVariant,legacyMode}));
