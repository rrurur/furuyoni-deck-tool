import assert from "node:assert/strict";
import fs from "node:fs";
import { extractReplayFormData } from "../replay-import.js";

const tarotData = JSON.parse(fs.readFileSync(new URL("../characters_tarot.json", import.meta.url), "utf8"));
const config = JSON.parse(fs.readFileSync(new URL("../season_config.json", import.meta.url), "utf8"));
const script = fs.readFileSync(new URL("../script.js", import.meta.url), "utf8");

const data = {
  LocalPlayerId: 1,
  CharaIds: [1, 2],
  OpponentCharaIds: [216],
  InitData: {
    AllCardsData: {},
    CardZones: [],
    PlayersData: [
      { ID: 1, CharaIds: [1, 2] },
      { ID: 2, CharaIds: [216] }
    ]
  },
  Records: []
};

const extracted = extractReplayFormData(data, tarotData);
assert.deepEqual(extracted.oppTarotNames, ["yatsuha_aa1"]);
assert.deepEqual(extracted.oppSelectedTarotNames, ["yatsuha_aa1"]);
assert.ok(config.replayTarotNames.includes("yatsuha"));
assert.ok(config.replayTarotNames.includes("yatsuha_a1"));
assert.equal(config.replayTarotNames.filter(name => name.startsWith("yatsuha")).join(","), "yatsuha_aa1");
assert.ok(script.includes('"yatsuha_aa1"'), "fallback tarot allowlist must include Yatsuha AA");
assert.match(script, /\/_\(\?:a\[12\]\|aa1\)\$\//, "origin filter must exclude alternate Yatsuha AA tarot");
assert.ok(script.includes('replay-import.js?v=20261130-yatsuha-aa1-01'), "replay importer module cache must be refreshed");

console.log("yatsuha_aa1_replay_regression: PASS");
