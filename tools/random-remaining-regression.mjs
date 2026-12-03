import assert from "node:assert/strict";
import fs from "node:fs";
import {fillRandomTarots,tarotGroup,createTriathlon} from "../triathlon.js";
const pool=["a","a_a1","b","c","d"].map(name=>({name}));
const [a,alt,b,c,d]=pool;
const rng=()=>0.4;
const names=x=>x.map(t=>t.name);
for(const fixed of [[],[a],[b,a],[c,b,a]]){
  const result=fillRandomTarots(pool,fixed,[],rng);
  assert.equal(result.length,3);
  assert.deepEqual(result.slice(0,fixed.length),fixed);
  assert.equal(new Set(result.map(tarotGroup)).size,3);
}
assert.deepEqual(names(fillRandomTarots(pool,[a,b],["a","b","c"],rng)),["a","b","d"]);
assert.deepEqual(fillRandomTarots([a,alt],[a]),[a]);
assert.deepEqual(fillRandomTarots(pool,[a,b,c],[],rng),[a,b,c]);
const nodes=new Map(),store=new Map();
function element(id){
  if(!nodes.has(id))nodes.set(id,{value:id==="triathlonRule"?"3":id==="triathlonSeason"?"1-2":"",checked:false,handlers:{},addEventListener(k,fn){this.handlers[k]=fn;},replaceChildren(){},appendChild(){},setAttribute(){}});
  return nodes.get(id);
}
globalThis.document={getElementById:element,querySelectorAll:()=>[],createElement:()=>({})};
globalThis.localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
globalThis.window={addEventListener(){}};
const oldInterval=globalThis.setInterval;globalThis.setInterval=()=>0;
let selected=[a,b],calls=0,draws=0;
const ctrl=createTriathlon({poolFor:()=>pool,ordinaryPool:()=>pool,getSelected:()=>selected,onFill:x=>{calls++;selected=x;},onPick(){draws++;},onFormat(){},onExit(){},canChange:()=>true,labelOf:n=>n});
globalThis.setInterval=oldInterval;
element("randomRemaining").handlers.click();
assert.deepEqual(selected.slice(0,2),[a,b]);assert.equal(selected.length,3);
element("randomRemaining").handlers.click();assert.equal(calls,1);
element("randomThree").handlers.click();assert.equal(draws,1);
assert.equal(store.size,0);
const toggle=element("triathlonToggle");toggle.checked=true;toggle.handlers.change();
element("triathlonStart").handlers.click();
const before=JSON.parse(store.get("furuyoni_triathlon_v1:local"));
selected=[a];element("randomRemaining").handlers.click();
assert.equal(selected.length,3);assert.equal(selected[0],a);
assert.deepEqual(JSON.parse(store.get("furuyoni_triathlon_v1:local")),before);
const script=fs.readFileSync(new URL("../script.js",import.meta.url),"utf8");
assert.ok(script.includes("getSelected:()=>mySelected"));
const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
assert.ok(html.includes('id="randomRemaining">残りをランダム'));
console.log("random remaining regression: PASS");
