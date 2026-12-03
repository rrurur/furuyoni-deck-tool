import assert from "node:assert/strict";
import fs from "node:fs";
import { normalizeLastSelection, preferredLastSelection, firstHistoryMatch } from "../selection-prefs.js";
import { createTriathlon } from "../triathlon.js";
const local={matchType:"origin",season:"10-2",myNames:["b","a","c"],oppNames:["x","y"]};
const stale={matchType:"complete",season:"1-2",myNames:["old"],oppNames:[]};
assert.deepEqual(preferredLastSelection(local,stale),local);
assert.deepEqual(preferredLastSelection(null,stale),stale);
assert.equal(preferredLastSelection(null,null),null);
const empty={...local,myNames:[],oppNames:[]};
assert.deepEqual(preferredLastSelection(empty,stale),empty);
assert.deepEqual(normalizeLastSelection({...local,myNames:["b",null,"a","c","d"]}).myNames,["b","a","c"]);
assert.deepEqual(normalizeLastSelection(JSON.parse(JSON.stringify(local))),local);
const script=fs.readFileSync(new URL("../script.js",import.meta.url),"utf8");
assert.ok(!script.includes("if(!authReady||triathlon?.activeFormat()) return;"));
assert.ok(!script.includes("if(!format)persistMatchAndMyPicks()"));
assert.ok(script.includes("prefs.lastSelection=preferredLastSelection(localLast,data?.prefs?.lastSelection)"));
assert.ok(!script.includes("restoreLastSelection()"));
assert.ok(script.includes("await refreshUserPlays();\n      if(!current())return;\n      restoreHistorySelection();"));
assert.ok(script.includes("firstHistoryMatch(filterBaseByPeriodAndSeason(),matchTypeId(matchType))"));
assert.ok(script.includes('mySelected=tarotsFromNames(names("myTarotNames","myTarotIdx"))'));
assert.ok(script.includes('oppSelected=tarotsFromNames(names("oppTarotNames","oppTarotIdx"))'));
assert.ok(script.includes("resetRunState();\n  restoreHistorySelection();"));
const displayedHistory=[
  {id:"newest-other",matchTypeNum:2,myTarotNames:["x","y"]},
  {id:"newest-complete",matchTypeNum:1,myTarotNames:["c","a","b"],mySelectedTarotNames:["a","b"]},
  {id:"older-complete",matchTypeNum:1,myTarotNames:["old","old2"]},
  {id:"origin",matchTypeNum:0,myTarotNames:["o1","o2"]}
];
assert.equal(firstHistoryMatch(displayedHistory,1),displayedHistory[1]);
assert.equal(firstHistoryMatch(displayedHistory,2),displayedHistory[0]);
assert.equal(firstHistoryMatch(displayedHistory,0),displayedHistory[3]);
assert.equal(firstHistoryMatch(displayedHistory.slice(0,1),1),null);
assert.equal(firstHistoryMatch([],1),null);
// Execute the real history selection functions against realistic history rows.
const storedFunctions=script.slice(script.indexOf("function storedSelectionForDisplay("),script.indexOf("function storedTarotIndexes("));
const restoreFunction=script.slice(script.indexOf("function restoreHistorySelection("),script.indexOf("function clampMyPickToMode("));
const runRestore=new Function("firstHistoryMatch","rows","mode",`
  const MAX_PICK=3, LEGACY_TAROT_NAMES=["l1","l2","l3"];
  const tarotData=["c","a","b","x","y","o1","o2","old","old2","l1","l2","l3"].map(name=>({name}));
  let mySelected=[{name:"old"}],oppSelected=[{name:"old2"}],formSeason="1-2",deckDisplaySeason="1-2",matchType=mode;
  const filterBaseByPeriodAndSeason=()=>rows;
  const matchTypeId=v=>v;
  const normalizeSeason=v=>v||"10-2";
  const tarotsFromNames=names=>names.map(name=>tarotData.find(t=>t.name===name)).filter(Boolean);
  ${storedFunctions}
  ${restoreFunction}
  restoreHistorySelection();
  return {my:mySelected.map(t=>t.name),opp:oppSelected.map(t=>t.name),formSeason};
`);
assert.deepEqual(runRestore(firstHistoryMatch,[{...displayedHistory[1],season:"1-2",oppTarotNames:["x","y"]}],1),{my:["a","b","c"],opp:["x","y"],formSeason:"1-2"});
assert.deepEqual(runRestore(firstHistoryMatch,[{matchTypeNum:2,season:"10-2",myTarotIdx:[2,0],oppTarotIdx:[1,0]}],2),{my:["l3","l1"],opp:["l2","l1"],formSeason:"10-2"});
assert.deepEqual(runRestore(firstHistoryMatch,[],1),{my:[],opp:[],formSeason:"1-2"});
assert.ok(script.includes("lastSelection: prefs.lastSelection"));
assert.ok(script.includes("clampOppPickToMode(); persistMatchAndMyPicks(); renderAll();"));
const nodes=new Map(),store=new Map();
function element(id){
  if(!nodes.has(id))nodes.set(id,{value:id==="triathlonRule"?"2":id==="triathlonSeason"?"1-2":"",checked:false,handlers:{},addEventListener(k,fn){this.handlers[k]=fn;},replaceChildren(){},appendChild(){},setAttribute(){}});
  return nodes.get(id);
}
globalThis.document={getElementById:element,querySelectorAll:()=>[],createElement:()=>({})};
globalThis.localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
globalThis.window={addEventListener(){}};
const oldInterval=globalThis.setInterval;globalThis.setInterval=()=>0;
let formatCalls=0;
const ctrl=createTriathlon({poolFor:()=>[{name:"a"},{name:"b"}],ordinaryPool:()=>[],onPick(){},onFormat(){formatCalls++;},onExit(){},canChange:()=>true,labelOf:n=>n});
globalThis.setInterval=oldInterval;
const toggle=element("triathlonToggle");toggle.checked=true;toggle.handlers.change();
element("triathlonStart").handlers.click();
assert.equal(formatCalls,1);
assert.ok(ctrl.activeFormat());
ctrl.changeAccount("other");
ctrl.changeAccount("");
assert.ok(ctrl.activeFormat());
assert.equal(formatCalls,1,"restoring account must not overwrite selection");
console.log("last-selection regression: PASS");
