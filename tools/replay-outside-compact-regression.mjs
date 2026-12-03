import assert from "node:assert/strict";
import {compactReplyData,encodeCompactReplyData,decodeReply} from "../replay-import.js";
const c={ID:201,OwnerId:1,Zone:24,CardTextId:100,CardCode:"re_18_mizuki_o_t_1",Slug:"re_18_mizuki_o_t_1",Type:1,MainType:3,SubType:0,Status:0,Charge:0};
const data={LocalPlayerId:1,InitData:{AllCardsData:{100:c.CardCode},PlayersData:[{ID:1,CharaIds:[18]}],CardZones:[{ID:24,PlayerId:1,Type:264},{ID:21,PlayerId:1,Type:258}],TokenZones:[]},Records:[{GameState:{CardsStatus:[c]}},{Action:{ActionType:1,PlayerId:1,Group:1,Payload:[16,{CardIds:[201],OriginZoneId:24,TargetZoneId:21}]},GameState:{CardsStatus:[{...c,Zone:21}]}}]};
for(const out of [compactReplyData(data),decodeReply(encodeCompactReplyData(data))]){
assert.deepEqual(out.InitData.CardZones,data.InitData.CardZones);
assert.deepEqual(out.Records[0].GameState.CardsStatus,[c]);
assert.deepEqual(out.Records[1].Action.Payload,data.Records[1].Action.Payload);
assert.equal(out.Records[1].GameState.CardsStatus[0].Zone,21);
}
console.log("replay outside compact regression: PASS");
