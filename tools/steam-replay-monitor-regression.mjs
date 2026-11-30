import assert from "node:assert/strict";
import fs from "node:fs";
const text=fs.readFileSync(new URL("../steam-replay-monitor.js",import.meta.url),"utf8");
const m=await import("data:text/javascript;base64,"+Buffer.from(text).toString("base64"));
const cards=Array.from({length:10},(_,i)=>"images/card"+i+".png");
const opts={season:"1-2",matchType:1,resultType:0,replayTimeMs:1796020000000,
 tarotIndexByName:new Map(["a","b","c","d","e","f"].map((x,i)=>[x,i])),cardIdByPath:new Map()};
const form={myTarotNames:["a","b","c"],oppTarotNames:["d","e","f"],
 mySelectedTarotNames:["a","b"],oppSelectedTarotNames:["d","e"],
 myDeckPaths:cards,oppDeckPaths:cards};
const payload=m.buildAutoReplayPayload(form,opts);
assert.equal(payload.cardPaths.length,10);
assert.equal(payload.oppCardPaths.length,10);
assert.deepEqual(payload.myTarotIdx,[0,1,2]);
assert.deepEqual(payload.oppSelectedTarotNames,["d","e"]);
assert.ok(m.sameReplayRecord({...payload,cardPaths:[...cards].reverse(),replayChunkCount:1},payload));
assert.ok(m.sameReplayRecord({...payload,replayPath:"replays/owner/file.reply"},payload));
assert.ok(!m.sameReplayRecord({...payload,replayChunkCount:0},payload));
assert.ok(!m.sameReplayRecord({...payload,resultType:1,replayChunkCount:1},payload));
assert.ok(m.completedReply({Time:1,LocalPlayerId:1,InitData:{},Records:[{}],Result:false}));
assert.ok(!m.completedReply({Time:1,LocalPlayerId:1,InitData:{},Records:[{}]}));
assert.throws(()=>m.buildAutoReplayPayload({...form,myDeckPaths:cards.slice(1)},opts));
assert.throws(()=>m.buildAutoReplayPayload({...form,myTarotNames:["a","b","unknown"]},opts));
assert.notEqual(m.replaySignature({name:"a.reply",size:1,lastModified:1}),m.replaySignature({name:"a.reply",size:2,lastModified:1}));
console.log("steam-replay-monitor-regression: PASS");
