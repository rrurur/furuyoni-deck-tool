import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const script = fs.readFileSync(new URL("../script.js", import.meta.url), "utf8");
const config = JSON.parse(fs.readFileSync(new URL("../season_config.json", import.meta.url), "utf8"));
const chars = JSON.parse(fs.readFileSync(new URL("../characters_tarot.json", import.meta.url), "utf8"));
assert.ok(config.replayTarotNames.includes("yatsuha_aa1"));
assert.ok(chars.some(t => t.name === "yatsuha_aa1" && t.img === "tarots/tarot_16_aa1.png"));

function extract(name) {
  const start = script.indexOf("function " + name + "(");
  assert.ok(start >= 0, name + " must exist");
  const next = script.indexOf("\nfunction ", start + 1);
  return script.slice(start, next < 0 ? script.length : next);
}
const code = [
  "const REPLAY_TAROT_NAMES = " + JSON.stringify(config.replayTarotNames) + ";",
  "const replayTarotNameSet = new Set(REPLAY_TAROT_NAMES);",
  extract("isReplayTarot"),
  extract("isReplayOriginTarot"),
  "globalThis.testIsReplayTarot = isReplayTarot;",
  "globalThis.testIsReplayOriginTarot = isReplayOriginTarot;"
].join("\n");
const context = {};
vm.runInNewContext(code, context);
assert.equal(context.testIsReplayTarot({name:"yatsuha_aa1"}), true);
assert.equal(context.testIsReplayOriginTarot({name:"yatsuha_aa1"}), false);
assert.equal(context.testIsReplayOriginTarot({name:"yurina_a1"}), false);
assert.equal(context.testIsReplayOriginTarot({name:"chikage"}), true);
console.log("yatsuha-aa1-selection-regression: PASS");
