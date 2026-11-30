import fs from "node:fs";
import assert from "node:assert/strict";

const script=fs.readFileSync(new URL("../script.js",import.meta.url),"utf8");

// Keep this in sync with validOwnerUpdate() in rrurur/furuyoni-timeline/firestore.rules.
// replayOriginalSize is intentionally not part of the public deck document schema.
const allowedOwnerUpdateKeys=new Set([
  "matchType","resultType","season","deckName","memo",
  "myTarotIdx","oppTarotIdx","myTarotNames","oppTarotNames",
  "mySelectedTarotNames","oppSelectedTarotNames",
  "cardIds","cardPaths","oppCardIds","oppCardPaths",
  "replayStorage","replayPath","replayName","replaySize",
  "replayContentType","replayVersion","replayChunkCount","replayTimeMs",
  "updatedAt","updatedAtMs"
]);

const replayMetadataObjects=[...script.matchAll(/return\s*\{([\s\S]*?)\n\s*\};/g)]
  .map(match=>match[1])
  .filter(body=>/\breplayStorage\s*:/.test(body)&&/replayName:\s*String\(file\.name/.test(body));

assert.equal(replayMetadataObjects.length,3,
  "Storage, legacy Firestore, and gzip Firestore must each return replay metadata");

for(const [index,body] of replayMetadataObjects.entries()){
  const keys=[...body.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*:/gm)].map(match=>match[1]);
  assert.ok(keys.includes("replayStorage"),`metadata ${index+1} is missing replayStorage`);
  assert.ok(keys.includes("replaySize"),`metadata ${index+1} is missing replaySize`);
  for(const key of keys){
    assert.ok(allowedOwnerUpdateKeys.has(key),
      `metadata ${index+1} contains Firestore-denied field: ${key}`);
  }
}

assert.doesNotMatch(script,/\breplayOriginalSize\s*:/,
  "Do not write replayOriginalSize to the deck document; Firestore rules reject it");
assert.match(script,/originalSize:\s*String\(prepared\.originalSize\)/,
  "Keep original file size in Firebase Storage custom metadata");
assert.match(script,/await updateDoc\(savedRef,\s*\{\s*\.\.\.replayWrite\.meta/s,
  "New replay metadata must still be committed to the newly-created deck");
assert.match(script,/replaySaveStageError\("新規記録のリプレイ情報確定",error\)/,
  "Keep the precise save-stage error context");

console.log("replay-save-metadata-regression: PASS");
