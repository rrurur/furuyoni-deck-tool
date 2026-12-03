import assert from "node:assert/strict";
import fs from "node:fs";
import {extractReplayFormData,reconcileDeckTarots,encodeCompactReplyData,decodeReply} from "../replay-import.js";
const catalog=JSON.parse(fs.readFileSync(new URL("../characters_tarot.json",import.meta.url),"utf8"));
const get=name=>catalog.find(t=>t.name===name);
const renri=get("renri"),future=get("innealra_nornir_3");
const deck=[...renri.cards.slice(0,4),...future.cards.slice(1,4),renri.cards[7],future.cards[7],future.cards[8]];
const wrong=["renri","yukihi_a"],correct=["renri","innealra_nornir_3"];
assert.deepEqual(reconcileDeckTarots(wrong,wrong,deck,catalog),{candidates:correct,selected:correct});
assert.deepEqual(reconcileDeckTarots([...wrong,"yurina"],wrong,deck,catalog),{candidates:[...correct,"yurina"],selected:correct});
const ambiguous=[renri.cards[0],future.cards[0]];
assert.deepEqual(reconcileDeckTarots(wrong,wrong,ambiguous,catalog),{candidates:wrong,selected:wrong});
const cards=deck.map((p,i)=>({ID:i+1,OwnerId:2,Zone:i<7?20:21,Type:i<7?1:2}));
const data={LocalPlayerId:1,CharaIds:[1,2],OpponentCharaIds:[22,6],InitData:{AllCardsData:Object.fromEntries(deck.map((p,i)=>[i+1,p.replace("images/na_","re_").replace(".png","")])),PlayersData:[{ID:1,CharaIds:[1,2]},{ID:2,CharaIds:[22,226]}],CardZones:[{ID:20,Type:257,PlayerId:2},{ID:21,Type:261,PlayerId:2}],TokenZones:[]},Records:[{GameState:{CardsStatus:cards}}]};
for(const source of [data,decodeReply(encodeCompactReplyData(data))]){
 const imported=extractReplayFormData(source,catalog);
 assert.deepEqual(imported.oppSelectedTarotNames,correct);
 assert.equal(imported.oppTarotNames[1],"innealra_nornir_3");
}
for(const [id,name] of [[26,"innealra_nornir_1"],[126,"innealra_nornir_2"],[226,"innealra_nornir_3"]]){
 const source={...data,OpponentCharaIds:[22,id],InitData:{...data.InitData,PlayersData:[{ID:2,CharaIds:[22,id]}]},Records:[]};
 assert.deepEqual(extractReplayFormData(source,catalog).oppTarotNames,["renri",name]);
}
console.log("opponent tarot regression: PASS");
