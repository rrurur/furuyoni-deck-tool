import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const script = fs.readFileSync(new URL("../script.js", import.meta.url), "utf8");
const start = script.indexOf("function stopUserPlaysLiveSync()");
const end = script.indexOf("async function refreshUserPlays()", start);
assert.ok(start >= 0 && end > start, "live-sync implementation must remain next to refreshUserPlays");
const implementation = script.slice(start, end);

const listeners = [];
let renderCount = 0;
let cacheClearCount = 0;
const context = {
  userPlays: [],
  userPlaysLiveUnsubscribe: null,
  userPlaysLiveUid: "",
  userPlaysLiveGeneration: 0,
  auth: { currentUser: { uid: "owner-a", isAnonymous: false } },
  db: {},
  HISTORY_FETCH_LIMIT: 200,
  isCloudUser: user => !!user && user.isAnonymous !== true,
  collection: (_db, name) => ({ kind: "collection", name }),
  where: (...args) => ({ kind: "where", args }),
  orderBy: (...args) => ({ kind: "orderBy", args }),
  limit: value => ({ kind: "limit", value }),
  query: (...args) => ({ kind: "query", args }),
  onSnapshot: (query, next, error) => {
    const listener = { query, next, error, unsubscribed: false };
    listeners.push(listener);
    return () => { listener.unsubscribed = true; };
  },
  deckRowsFromSnapshot: snapshot => {
    const rows = [];
    snapshot.forEach(row => rows.push(row));
    return rows;
  },
  sortHistoryRowsDesc: rows => rows.sort((a, b) => (b.replayTimeMs || b.createdAtMs || 0) - (a.replayTimeMs || a.createdAtMs || 0)),
  canModifyPlay: (play, user) => !!user && play.ownerUid === user.uid,
  clearFirestoreReadCache: () => { cacheClearCount++; },
  renderRightStatsAndHistory: () => { renderCount++; },
  isMissingFirestoreIndexError: error => error?.code === "failed-precondition" && /index/i.test(String(error?.message || "")),
  console: { warn() {} }
};

vm.runInNewContext(implementation, context);
context.startUserPlaysLiveSync("owner-a");
assert.equal(listeners.length, 1, "one listener should start for the signed-in owner");
const firstQuery = listeners[0].query.args;
assert.deepEqual(firstQuery[1].args, ["ownerUid", "==", "owner-a"]);
assert.deepEqual(firstQuery[2].args, ["createdAtMs", "desc"]);
assert.equal(firstQuery[3].value, 200);

listeners[0].next({ forEach: fn => {
  fn({ id: "old", ownerUid: "owner-a", createdAtMs: 10 });
  fn({ id: "other", ownerUid: "owner-b", createdAtMs: 30 });
  fn({ id: "new", ownerUid: "owner-a", createdAtMs: 20 });
}});
assert.deepEqual(context.userPlays.map(row => row.id), ["new", "old"]);
assert.equal(renderCount, 1);
assert.equal(cacheClearCount, 1);

const staleCallback = listeners[0].next;
context.stopUserPlaysLiveSync();
assert.equal(listeners[0].unsubscribed, true, "account change must unsubscribe the old listener");
context.auth.currentUser = { uid: "owner-b", isAnonymous: false };
staleCallback({ forEach: fn => fn({ id: "stale", ownerUid: "owner-a", createdAtMs: 40 }) });
assert.deepEqual(context.userPlays.map(row => row.id), ["new", "old"], "stale callbacks must not overwrite the new account state");

context.auth.currentUser = { uid: "owner-a", isAnonymous: false };
context.startUserPlaysLiveSync("owner-a");
const indexedListener = listeners.at(-1);
indexedListener.error({ code: "failed-precondition", message: "The query requires an index" });
const fallbackListener = listeners.at(-1);
assert.notEqual(fallbackListener, indexedListener, "missing index should attach the fallback listener");
assert.equal(fallbackListener.query.args.some(item => item.kind === "orderBy"), false, "fallback query should not require the composite index");
fallbackListener.next({ forEach: fn => fn({ id: "fallback", ownerUid: "owner-a", createdAtMs: 50 }) });
assert.deepEqual(context.userPlays.map(row => row.id), ["fallback"]);
assert.equal(renderCount, 2);
assert.equal(cacheClearCount, 2);
context.stopUserPlaysLiveSync();

console.log("history-live-sync-regression: PASS");
