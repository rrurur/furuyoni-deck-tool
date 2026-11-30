import fs from "node:fs";
import assert from "node:assert/strict";
import { decodeReply, encodeCompactReplyData, extractReplayFormData } from "../replay-import.js";

const replayPath=process.argv[2];
if(!replayPath) throw new Error("Usage: node tools/replay-import-official-regression.mjs <official.reply>");
const raw=fs.readFileSync(replayPath);
const data=decodeReply(raw);
const tarotData=JSON.parse(fs.readFileSync(new URL("../characters_tarot.json",import.meta.url),"utf8"));
const available=new Set(tarotData.flatMap(t=>t.cards||[]));
const expected=extractReplayFormData(data,tarotData);
assert.equal(expected.myDeckPaths.length,10,"local deck should contain 7 normal + 3 special cards");
assert.equal(expected.oppDeckPaths.length,10,"opponent deck should contain 7 normal + 3 special cards");
for(const path of [...expected.myDeckPaths,...expected.oppDeckPaths]){
  assert.ok(available.has(path),`deck card image path is not in characters_tarot.json: ${path}`);
}
for(const [label,candidates,selected,banned] of [
  ["local",expected.myTarotNames,expected.mySelectedTarotNames,expected.myBannedCharIds],
  ["opponent",expected.oppTarotNames,expected.oppSelectedTarotNames,expected.oppBannedCharIds]
]){
  assert.equal(candidates.length,3,`${label}: all three candidates including BAN must be retained`);
  assert.equal(selected.length,2,`${label}: both selected characters must be retained`);
  assert.equal(banned.length,1,`${label}: the banned character must be retained separately`);
  for(const name of candidates) assert.ok(tarotData.some(t=>t.name===name),`${label}: character ID did not resolve: ${name}`);
}
const compact=decodeReply(encodeCompactReplyData(data));
assert.deepEqual(compact.CharaIds,data.CharaIds,"compact replay must retain local three-character selection");
assert.deepEqual(compact.OpponentCharaIds,data.OpponentCharaIds,"compact replay must retain opponent three-character selection");
assert.deepEqual(compact.InitData.PlayersData.map(p=>p.CharaIds),data.InitData.PlayersData.map(p=>p.CharaIds),"compact replay must retain each player's selected pair");
const compactImported=extractReplayFormData(compact,tarotData);
assert.deepEqual(compactImported,expected,"compact and original replay imports must match");
for(const [variantId,expectedName] of [[101,"yurina_a1"],[201,"yurina_a2"]]){
  const variantData={
    ...data,
    OpponentCharaIds:[variantId,11,12]
  };
  const variantImport=extractReplayFormData(variantData,tarotData);
  assert.equal(variantImport.oppTarotNames[2],expectedName,`opponent BAN variant ID ${variantId} should resolve to ${expectedName}`);
}
console.log("replay-import-official-regression: PASS");
console.log(JSON.stringify({
  localCharacters:expected.myTarotNames,
  opponentCharacters:expected.oppTarotNames,
  localDeckCards:expected.myDeckPaths.length,
  opponentDeckCards:expected.oppDeckPaths.length
},null,2));
