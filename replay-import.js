const LEGACY_TO_CURRENT_ASSET = {
  "na_04_tokoyo_o_n_2":"na_04_tokoyo_o_n_3",
  "na_04_tokoyo_o_n_3":"na_04_tokoyo_o_n_2",
  "na_04_tokoyo_a2_n_2":"na_04_tokoyo_a2_n_3",
  "na_05_oboro_o_n_3":"na_05_oboro_o_n_4",
  "na_05_oboro_o_n_4":"na_05_oboro_o_n_5",
  "na_05_oboro_o_n_5":"na_05_oboro_o_n_6",
  "na_05_oboro_o_n_6":"na_05_oboro_o_n_3",
  "na_05_oboro_a1_n_3":"na_05_oboro_a1_n_4",
  "na_08_hagane_a1_n_2":"na_08_hagane_a1_n_7"
};

const CHAR_ID_TO_BASE = {
  1:"yurina",2:"saine",3:"himika",4:"tokoyo",5:"oboro",6:"yukihi_a",7:"shinra",8:"hagane",
  9:"chikage",10:"kururu",11:"thallya",12:"raira",13:"utsuro",14:"honoka",15:"korunu",16:"yatsuha",
  17:"hatsumi",18:"mizuki",19:"megumi",20:"kanawe",21:"kamuwi",22:"renri",23:"akina",24:"shisui",
  25:"misora",26:"innealra_nornir_1",104:"tokoyo_a1",126:"innealra_nornir_2",226:"innealra_nornir_3"
};

class MsgpackReader {
  constructor(buffer){
    this.bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    this.index = 0;
    this.decoder = new TextDecoder("utf-8");
  }
  readBytes(n){
    if(this.index+n>this.bytes.length) throw new Error("unexpected end of msgpack data");
    const out=this.bytes.subarray(this.index,this.index+n); this.index+=n; return out;
  }
  u8(){ return this.readBytes(1)[0]; }
  u16(){ const v=this.view.getUint16(this.index,false); this.index+=2; return v; }
  u32(){ const v=this.view.getUint32(this.index,false); this.index+=4; return v; }
  i8(){ const v=this.view.getInt8(this.index); this.index+=1; return v; }
  i16(){ const v=this.view.getInt16(this.index,false); this.index+=2; return v; }
  i32(){ const v=this.view.getInt32(this.index,false); this.index+=4; return v; }
  u64(){ const v=this.view.getBigUint64(this.index,false); this.index+=8; return Number(v); }
  i64(){ const v=this.view.getBigInt64(this.index,false); this.index+=8; return Number(v); }
  f32(){ const v=this.view.getFloat32(this.index,false); this.index+=4; return v; }
  f64(){ const v=this.view.getFloat64(this.index,false); this.index+=8; return v; }
  str(n){ return this.decoder.decode(this.readBytes(n)); }
  map(n){ const o={}; for(let i=0;i<n;i++){ const k=this.unpack(); o[String(k)]=this.unpack(); } return o; }
  arr(n){ return Array.from({length:n},()=>this.unpack()); }
  unpack(){
    const code=this.u8();
    if(code<=0x7f) return code;
    if(code>=0xe0) return code-256;
    if(code>=0xa0 && code<=0xbf) return this.str(code&0x1f);
    if(code>=0x90 && code<=0x9f) return this.arr(code&0x0f);
    if(code>=0x80 && code<=0x8f) return this.map(code&0x0f);
    switch(code){
      case 0xc0:return null; case 0xc2:return false; case 0xc3:return true;
      case 0xcc:return this.u8(); case 0xcd:return this.u16(); case 0xce:return this.u32(); case 0xcf:return this.u64();
      case 0xd0:return this.i8(); case 0xd1:return this.i16(); case 0xd2:return this.i32(); case 0xd3:return this.i64();
      case 0xca:return this.f32(); case 0xcb:return this.f64();
      case 0xd9:return this.str(this.u8()); case 0xda:return this.str(this.u16()); case 0xdb:return this.str(this.u32());
      case 0xdc:return this.arr(this.u16()); case 0xdd:return this.arr(this.u32());
      case 0xde:return this.map(this.u16()); case 0xdf:return this.map(this.u32());
      case 0xc4:return this.readBytes(this.u8()).slice();
      case 0xc5:return this.readBytes(this.u16()).slice();
      case 0xc6:return this.readBytes(this.u32()).slice();
      default: throw new Error(`unsupported msgpack code 0x${code.toString(16).padStart(2,"0")}`);
    }
  }
}

export function decodeReply(buffer){
  const r=new MsgpackReader(buffer);
  const data=r.unpack();
  if(!data || typeof data!=="object" || !data.Records || !data.InitData) throw new Error("invalid reply");
  return data;
}

function buildCardAssetIndex(tarotData){
  const paths=new Set();
  const versionedFallbacks=new Map();
  for(const tarot of tarotData||[]){
    for(const path of tarot?.cards||[]){
      if(typeof path!=="string" || !path) continue;
      paths.add(path);
      const base=path.replace(/_(?:s\d+(?:_\d+)?|rework)(?=\.png$)/i,"");
      if(!versionedFallbacks.has(base) || path===base){
        versionedFallbacks.set(base,path);
      }
    }
  }
  return {paths,versionedFallbacks};
}
function resolveCardAssetPath(path,assetIndex){
  if(!assetIndex) return path;
  if(assetIndex.paths.has(path)) return path;
  const base=path.replace(/_(?:s\d+(?:_\d+)?|rework)(?=\.png$)/i,"");
  if(assetIndex.paths.has(base)) return base;
  return assetIndex.versionedFallbacks.get(base) || path;
}
const SHARED_CARD_ASSET_PATHS = Object.freeze({
  "re_02_saine/tokoyo_a1_n_1":"na_02_saine_a1_n_1",
  "re_02_saine/tokoyo_a1_n_1/4":"na_02_saine_a1_n_1",
  "re_02/04_saine/tokoyo_a1_n_1/4":"na_02_saine_a1_n_1",
  "re_02/04__saine/tokoyo_a1_n_1/4":"na_02_saine_a1_n_1",
  "re_02_saine_a1_n_1":"na_02_saine_a1_n_1"
});
// Known replay-code compatibility aliases; never apply to the 10-2 archive.
const REPLAY_CARD_ALIASES=Object.freeze({
  "na_01_yurina_a2_n_2": "na_01_yurina_a2_n_3",
  "na_04_tokoyo_a2_n_2": "na_04_tokoyo_a2_n_3",
  "na_05_oboro_a1_n_3": "na_05_oboro_a1_n_4",
  "na_08_hagane_a1_n_2": "na_08_hagane_a1_n_7"
});
export function canonicalReplayImagePath(path){
  const raw=String(path||"");
  const match=raw.match(/^images\/(?:na|re)_(\d{2}_[a-z]+_a[12]_[ns]_\d+)(?:(?:_rework|_s\d+(?:_\d+)?))*\.png$/i);
  if(!match)return raw;
  const target=REPLAY_CARD_ALIASES["na_"+match[1].toLowerCase()];
  return target?"images/"+target+".png":raw;
}

export function cardCodeToPath(code,assetIndex,legacy=false){
  if(!code) return "";
  const s=String(code).trim().toLowerCase().replaceAll("-","_");
  if(/^(?:re|na)_02(?:[/_]+04)?[/_]+saine[/_]+tokoyo_a1_n_1(?:[/_]4)?$/i.test(s)) return resolveCardAssetPath("images/na_02_saine_a1_n_1.png",assetIndex);
  if(legacy&&s.startsWith("na_"))return resolveCardAssetPath(`images/${s}.png`,assetIndex);
  if(SHARED_CARD_ASSET_PATHS[s]){
    return resolveCardAssetPath(`images/${SHARED_CARD_ASSET_PATHS[s]}.png`,assetIndex);
  }
  if(s.startsWith("re_")){
    const path=`images/na_${s.slice(3)}.png`;
    return resolveCardAssetPath(legacy?path:canonicalReplayImagePath(path),assetIndex);
  }
  const base=s.replace(/_s\d+(?:_\d+)?$/i,"");
  if(LEGACY_TO_CURRENT_ASSET[base]) return resolveCardAssetPath(`images/${LEGACY_TO_CURRENT_ASSET[base]}.png`,assetIndex);
  return resolveCardAssetPath(legacy?`images/${s}.png`:canonicalReplayImagePath(`images/${s}.png`),assetIndex);
}

function firstGameState(data){
  for(const record of data?.Records||[]){
    if(record?.GameState && typeof record.GameState==="object") return record.GameState;
  }
  return null;
}

function playerDeckPaths(data, playerId, assetIndex, legacy=false){
  const init=data?.InitData||{};
  const all=init.AllCardsData||{};
  const normalZones=new Set(), specialZones=new Set();
  for(const z of init.CardZones||[]){
    if(Number(z.PlayerId)!==Number(playerId)) continue;
    if(Number(z.Type)===257) normalZones.add(Number(z.ID));
    if(Number(z.Type)===261) specialZones.add(Number(z.ID));
  }
  const gs=firstGameState(data);
  if(!gs) return [];
  const normals=[], specials=[];
  for(const card of gs.CardsStatus||[]){
    if(Number(card.OwnerId)!==Number(playerId)) continue;
    const code=all[String(card.ID)] ?? all[card.ID] ?? all[String(card.CardTextId)] ?? all[card.CardTextId];
    const path=cardCodeToPath(code,assetIndex,legacy);
    if(!path) continue;
    const zone=Number(card.Zone);
    if(normalZones.has(zone) && Number(card.Type)===1) normals.push(path);
    else if(specialZones.has(zone) && Number(card.Type)===2) specials.push(path);
  }
  return [...normals.slice(0,7),...specials.slice(0,3)];
}

function candidateCharIdsForPlayer(data, playerId, local){
  const top=local ? data?.CharaIds : data?.OpponentCharaIds;
  if(Array.isArray(top) && top.length) return top.slice(0,3).map(Number).filter(Number.isFinite);
  const pd=(data?.InitData?.PlayersData||[]).find(x=>Number(x.ID)===Number(playerId));
  return Array.isArray(pd?.CharaIds) ? pd.CharaIds.slice(0,3).map(Number).filter(Number.isFinite) : [];
}

function selectedCharIdsForPlayer(data, playerId){
  const pd=(data?.InitData?.PlayersData||[]).find(x=>Number(x.ID)===Number(playerId));
  return Array.isArray(pd?.CharaIds) ? pd.CharaIds.slice(0,3).map(Number).filter(Number.isFinite) : [];
}

function orderedCharSelection(data, playerId, local){
  const candidates=candidateCharIdsForPlayer(data,playerId,local);
  const selected=selectedCharIdsForPlayer(data,playerId);
  if(!selected.length) return {candidates,selected:[],banned:[]};
  const selectedSet=new Set(selected);
  const kept=[...new Set(selected)].slice(0,2);
  const banned=candidates.filter(id=>!selectedSet.has(id)).slice(0,Math.max(0,candidates.length-kept.length));
  return {candidates:[...kept,...banned],selected:kept,banned};
}

function baseCandidates(base, tarotData){
  if(!base) return [];
  if(base==="yukihi_a") return tarotData.filter(t=>t?.name==="yukihi_a" || t?.name==="yukihi_a1");
  if(base==="innealra_nornir_1") return tarotData.filter(t=>String(t?.name||"").startsWith("innealra_nornir_"));
  return tarotData.filter(t=>t?.name===base || String(t?.name||"").startsWith(base+"_"));
}

function inferTarotName(base, deckPaths, tarotData){
  const candidates=baseCandidates(base,tarotData);
  if(!candidates.length) return base;
  let best=candidates[0], bestScore=-1;
  const deck=new Set(deckPaths||[]);
  for(const t of candidates){
    let score=0;
    for(const p of t.cards||[]) if(deck.has(p)) score++;
    if(score>bestScore){ best=t; bestScore=score; }
  }
  return best?.name || base;
}

function resultKind(data){
  if(data?.IsDraw || data?.IsInterrupted) return "other";
  if(data?.Result===true) return "win";
  if(data?.Result===false) return "loss";
  return "other";
}

function charBaseForId(id,tarotData){
  const numeric=Number(id);
  if(CHAR_ID_TO_BASE[numeric]) return CHAR_ID_TO_BASE[numeric];
  for(const [offset,variant] of [[200,"a2"],[100,"a1"]]){
    const base=CHAR_ID_TO_BASE[numeric-offset];
    if(!base) continue;
    const name=base==="yukihi_a"
      ? `${base}${variant.slice(1)}`
      : (base==="yatsuha" && variant==="a2" ? "yatsuha_aa1" : `${base}_${variant}`);
    if((tarotData||[]).some(t=>t?.name===name)) return name;
  }
  return String(id);
}
function tarotNamesForIds(ids,deckPaths,tarotData){
  return (ids||[])
    .map(id=>inferTarotName(charBaseForId(id,tarotData),deckPaths,tarotData))
    .filter(Boolean);
}

// Correct a mismatched adopted pair only when the recorded deck provides
// complete and unambiguous evidence. Preserve variants and BAN information
// when the deck does not distinguish them.
export function reconcileDeckTarots(candidates,selected,paths,tarotData){
  const catalog=Array.isArray(tarotData)?tarotData:[];
  const valid=new Set(catalog.map(t=>t.name));
  const clean=names=>[...new Set((names||[]).filter(n=>valid.has(n)))].slice(0,3);
  const original=clean(candidates),adopted=clean(selected).slice(0,2);
  const fallback={candidates:original,selected:adopted};
  const normalize=p=>String(p||"").replace(/^\.\//,"").replace(/_(?:s\d+(?:_\d+)?|rework)(?=\.png$)/i,"");
  const cards=[...new Set((paths||[]).filter(Boolean).map(normalize))];
  if(cards.length<2)return fallback;
  const family=name=>String(name).replace(/_nornir_[123]$|_(?:aa1|a[12])$/,"");
  const entries=catalog.map(t=>({name:t.name,family:family(t.name),cards:new Set((t.cards||[]).map(normalize))}));
  const possible=entries.filter(t=>cards.some(p=>t.cards.has(p)));
  const pairs=[];
  for(let i=0;i<possible.length;i++)for(let j=i+1;j<possible.length;j++){
    const x=possible[i],y=possible[j];
    if(x.family===y.family)continue;
    if(!cards.every(p=>x.cards.has(p)||y.cards.has(p)))continue;
    if(!cards.some(p=>x.cards.has(p)&&!y.cards.has(p))||!cards.some(p=>y.cards.has(p)&&!x.cards.has(p)))continue;
    const names=[x.name,y.name];
    const score=names.filter(n=>adopted.includes(n)).length*4+names.filter(n=>original.includes(n)).length;
    pairs.push({names,score});
  }
  if(!pairs.length)return fallback;
  pairs.sort((x,y)=>y.score-x.score);
  if(pairs.length>1&&pairs[0].score===pairs[1].score)return fallback;
  const best=pairs[0].names;
  // Do not infer a third candidate from its absence in the deck.
  const order=[...adopted,...original,...best].filter(n=>best.includes(n));
  const chosen=[...new Set(order)];
  const knownBanned=adopted.length===2?original.filter(n=>!adopted.includes(n)):original.length===3&&best.every(n=>original.includes(n))?original.filter(n=>!best.includes(n)):[];
  const banned=knownBanned.filter(n=>!chosen.includes(n)&&!chosen.some(c=>family(c)===family(n))).slice(0,1);
  return {candidates:[...chosen,...banned],selected:chosen};
}

export function extractReplayFormData(data, tarotData, {legacy=false}={}){
  const localId=Number(data?.LocalPlayerId)||1;
  const oppId=localId===1?2:1;
  const assetIndex=buildCardAssetIndex(tarotData);
  const myDeckPaths=playerDeckPaths(data,localId,assetIndex,legacy);
  const oppDeckPaths=playerDeckPaths(data,oppId,assetIndex,legacy);
  const mySelection=orderedCharSelection(data,localId,true);
  const oppSelection=orderedCharSelection(data,oppId,false);

  const my=reconcileDeckTarots(tarotNamesForIds(mySelection.candidates,myDeckPaths,tarotData),tarotNamesForIds(mySelection.selected,myDeckPaths,tarotData),myDeckPaths,tarotData);
  const opp=reconcileDeckTarots(tarotNamesForIds(oppSelection.candidates,oppDeckPaths,tarotData),tarotNamesForIds(oppSelection.selected,oppDeckPaths,tarotData),oppDeckPaths,tarotData);
  const myTarotNames=my.candidates,oppTarotNames=opp.candidates;
  const mySelectedTarotNames=my.selected,oppSelectedTarotNames=opp.selected;

  return {
    myTarotNames,
    oppTarotNames,
    mySelectedTarotNames,
    oppSelectedTarotNames,
    myBannedCharIds:mySelection.banned,
    oppBannedCharIds:oppSelection.banned,
    myDeckPaths,
    oppDeckPaths,
    resultKind:resultKind(data)
  };
}


// Replay-only MessagePack subset. Keep the native .reply shape so the existing
// timeline viewer can decode it without a second replay format.
const COMPACT_CARD_FIELDS=["ID","OwnerId","Zone","CardTextId","CardCode","Slug","Type","MainType","SubType","Status","Charge"];
const COMPACT_TOKEN_ZONE_IDS=new Set([1001,1002,1005,1006,1007,1008,1009,1010]);
const COMPACT_ACTION_PAYLOAD_FIELDS={
  1:["CardIds","OriginZoneId","TargetZoneId"],2:["OriginZoneId","TargetZoneId","TokenType","MoveCount"],
  5:["Type"],11:["PhaseType","Turn"],12:["AttributeType","Value"],
  200:["AttackId","OwnerId","SourceCardId"],202:["AttackId"],205:["CardId","UserId"],
  300:["SourceCardId","OwnerId","AuraDamage","LifeDamage","Distance"],301:["DamageChoose"],303:["Choose"]
};
function compactPickFields(source,fields){
  if(!source||typeof source!=="object")return{};
  const out={};for(const key of fields)if(Object.prototype.hasOwnProperty.call(source,key))out[key]=source[key];return out;
}
function compactReplyAction(action){
  const out=compactPickFields(action,["PlayerId","ActionType","ActionReason","Group","Payload"]);
  const allowed=COMPACT_ACTION_PAYLOAD_FIELDS[Number(action?.ActionType)],payload=action?.Payload;
  if(allowed&&Array.isArray(payload)&&payload.length>=2&&payload[1]&&typeof payload[1]==="object"&&!Array.isArray(payload[1])){
    out.Payload=[payload[0],compactPickFields(payload[1],allowed),...payload.slice(2)];
  }
  return out;
}
function compactReplyGameState(gameState){
  const out={};
  if(gameState?.BoardStatus&&typeof gameState.BoardStatus==="object")out.BoardStatus=compactPickFields(gameState.BoardStatus,["RealDistance","Dust","Turn","TurnPlayer"]);
  if(Array.isArray(gameState?.CardsStatus))out.CardsStatus=gameState.CardsStatus.filter(card=>card&&typeof card==="object").map(card=>compactPickFields(card,COMPACT_CARD_FIELDS));
  return out;
}
export function compactReplyData(data){
  if(!data||!Array.isArray(data.Records)||!data.InitData)throw new Error("軽量化できる .reply 形式ではありません。");
  const out=compactPickFields(data,["Result","LocalPlayerId","PlayersMeta","CharaIds","OpponentCharaIds","Time","Version","IsDraw","IsInterrupted"]);
  out.ReplayCompactVersion=2;
  const init=data.InitData||{},compactInit={};
  // Keep the complete action payload for Renri, including choice and reveal
  // metadata whose numeric identifiers have not yet been verified.
  const renriMatch=Object.values(init.AllCardsData||{}).some(code=>/(?:^|_)22_renri(?:_|$)/i.test(String(code)))||[...(data.CharaIds||[]),...(data.OpponentCharaIds||[]),...(init.PlayersData||[]).flatMap(p=>p.CharaIds||[])].some(id=>[22,122,222].includes(Number(id)));
  if(init.AllCardsData&&typeof init.AllCardsData==="object")compactInit.AllCardsData=init.AllCardsData;
  compactInit.PlayersData=(Array.isArray(init.PlayersData)?init.PlayersData:[]).filter(p=>p&&typeof p==="object").map(p=>compactPickFields(p,["ID","CharaIds"]));
  compactInit.TokenZones=(Array.isArray(init.TokenZones)?init.TokenZones:[]).filter(z=>z&&typeof z==="object").map(z=>compactPickFields(z,["ID","PlayerId","Type","Tokens"]));
  compactInit.CardZones=(Array.isArray(init.CardZones)?init.CardZones:[]).filter(z=>z&&typeof z==="object").map(z=>compactPickFields(z,["ID","PlayerId","Type"]));
  out.InitData=compactInit;
  out.Records=data.Records.map((record,index)=>{
    if(!record||typeof record!=="object")throw new Error("リプレイ記録 "+index+" が不正です。");
    const compact={};
    if(Object.prototype.hasOwnProperty.call(record,"Index"))compact.Index=record.Index;
    if(record.Action&&typeof record.Action==="object")compact.Action=renriMatch?record.Action:compactReplyAction(record.Action);
    if(record.GameState&&typeof record.GameState==="object")compact.GameState=compactReplyGameState(record.GameState);
    return compact;
  });
  return out;
}
class MsgpackWriter{
  constructor(){this.parts=[];this.length=0;}
  raw(bytes){const view=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);this.parts.push(view);this.length+=view.length;}
  byte(value){this.raw(Uint8Array.of(value&255));}
  uint16(value){const b=new Uint8Array(2);new DataView(b.buffer).setUint16(0,value,false);this.raw(b);}
  uint32(value){const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,value,false);this.raw(b);}
  int8(value){const b=new Uint8Array(1);new DataView(b.buffer).setInt8(0,value);this.raw(b);}
  int16(value){const b=new Uint8Array(2);new DataView(b.buffer).setInt16(0,value,false);this.raw(b);}
  int32(value){const b=new Uint8Array(4);new DataView(b.buffer).setInt32(0,value,false);this.raw(b);}
  uint64(value){const b=new Uint8Array(8);new DataView(b.buffer).setBigUint64(0,BigInt(value),false);this.raw(b);}
  int64(value){const b=new Uint8Array(8);new DataView(b.buffer).setBigInt64(0,BigInt(value),false);this.raw(b);}
  float64(value){const b=new Uint8Array(8);new DataView(b.buffer).setFloat64(0,value,false);this.raw(b);}
  string(value){const bytes=new TextEncoder().encode(value),n=bytes.length;if(n<=31)this.byte(0xa0|n);else if(n<=255){this.byte(0xd9);this.byte(n);}else if(n<=65535){this.byte(0xda);this.uint16(n);}else{this.byte(0xdb);this.uint32(n);}this.raw(bytes);}
  arrayHeader(n){if(n<=15)this.byte(0x90|n);else if(n<=65535){this.byte(0xdc);this.uint16(n);}else{this.byte(0xdd);this.uint32(n);}}
  mapHeader(n){if(n<=15)this.byte(0x80|n);else if(n<=65535){this.byte(0xde);this.uint16(n);}else{this.byte(0xdf);this.uint32(n);}}
  write(value){
    if(value===null||value===undefined){this.byte(0xc0);return;}if(value===false){this.byte(0xc2);return;}if(value===true){this.byte(0xc3);return;}
    if(typeof value==="number"){
      if(Number.isSafeInteger(value)){
        if(value>=0){if(value<=0x7f)this.byte(value);else if(value<=0xff){this.byte(0xcc);this.byte(value);}else if(value<=0xffff){this.byte(0xcd);this.uint16(value);}else if(value<=0xffffffff){this.byte(0xce);this.uint32(value);}else{this.byte(0xcf);this.uint64(value);}}
        else{if(value>=-32)this.byte(value);else if(value>=-128){this.byte(0xd0);this.int8(value);}else if(value>=-32768){this.byte(0xd1);this.int16(value);}else if(value>=-2147483648){this.byte(0xd2);this.int32(value);}else{this.byte(0xd3);this.int64(value);}}
      }else{this.byte(0xcb);this.float64(value);}return;
    }
    if(typeof value==="string"){this.string(value);return;}
    if(typeof value==="bigint"){if(value>=0n){this.byte(0xcf);const b=new Uint8Array(8);new DataView(b.buffer).setBigUint64(0,value,false);this.raw(b);}else{this.byte(0xd3);const b=new Uint8Array(8);new DataView(b.buffer).setBigInt64(0,value,false);this.raw(b);}return;}
    if(value instanceof ArrayBuffer){this.write(new Uint8Array(value));return;}
    if(ArrayBuffer.isView(value)){const bytes=new Uint8Array(value.buffer,value.byteOffset,value.byteLength),n=bytes.length;if(n<=255){this.byte(0xc4);this.byte(n);}else if(n<=65535){this.byte(0xc5);this.uint16(n);}else{this.byte(0xc6);this.uint32(n);}this.raw(bytes);return;}
    if(Array.isArray(value)){this.arrayHeader(value.length);for(const item of value)this.write(item);return;}
    if(typeof value==="object"){const entries=Object.entries(value).filter(([,v])=>v!==undefined);this.mapHeader(entries.length);for(const [key,item] of entries){this.string(key);this.write(item);}return;}
    throw new Error("MessagePackに変換できない値が含まれています。");
  }
  finish(){const out=new Uint8Array(this.length);let offset=0;for(const part of this.parts){out.set(part,offset);offset+=part.length;}return out;}
}
export function encodeCompactReplyData(data){const writer=new MsgpackWriter();writer.write(compactReplyData(data));return writer.finish();}
export function compactReplyBytes(buffer){return encodeCompactReplyData(decodeReply(buffer));}

