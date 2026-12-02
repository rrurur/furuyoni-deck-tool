import { createTriathlon, triathlonPool, legacyTarots, tarotGroup } from "./triathlon.js?v=20261202-06";
import { historyChartPoints, historyChartTicks } from "./history-chart-range.js?v=20261202-history-range-01";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app-check.js";
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  GoogleAuthProvider,
  signInWithPopup,

} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  deleteDoc,
  Bytes,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getBytes,
  deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-storage.js";

import { firebaseConfig, appCheckConfig } from "./firebaseConfig.js";
import { decodeReply, extractReplayFormData, encodeCompactReplyData } from "./replay-import.js?v=20261202-triathlon-01";
import {
  encodeReplayForStorage,
  decodeStoredReplayBytes,
  makeReplayChunkPrefix,
  replayChunkPrefix,
  replayChunkId
} from "./replay-storage-codec.js";
import {
  applyAssetImageFallback,
  loadAssetImageFallback
} from "./asset-image-resolver.js?v=20261201-shared-card-03";
import { inferImportedMatchType } from "./selection-mode.js";
import { createSteamReplayMonitor, completedReply, buildAutoReplayPayload, sameReplayRecord } from "./steam-replay-monitor.js?v=20261202-triathlon-link-01";

/* （未使用でもOK：将来の保存先用） */
const baseFolder = "S10-1";
const FIRESTORE_READ_CACHE_TTL_MS = 5 * 60 * 1000;
const HISTORY_FETCH_LIMIT = 200;
const firestoreReadCache = new Map();

/* =========================================================
   シーズン設定
   - 次シーズン更新時は season_config.json と SEASON_UPDATE.md を確認
========================================================= */
const DEFAULT_SEASON_CONFIG = Object.freeze({
  assetVersion: "20261130-yatsuha-aa1-fix-01",
  currentSeason: "再演",
  legacySeason: "10-2",
  pastSeasons: ["10-2", "10-1", "10-0"],
  legacyImageFolder: "images_10-2",
  imageFoldersBySeason: {
    "10-2": "images_10-2"
  },
  assetBaseUrl: "https://furuyoni-diary-1918f.web.app/assets",
  currentAssetFolder: "replay",
  assetFoldersBySeason: {
    "10-2": "s10-2"
  },
  replayTarotNames: [
    "chikage",
    "chikage_a1",
    "hagane",
    "hagane_a1",
    "himika",
    "himika_a1",
    "korunu",
    "korunu_a1",
    "kururu",
    "kururu_a1",
    "kururu_a2",
    "megumi",
    "megumi_a1",
    "oboro",
    "oboro_a1",
    "oboro_a2",
    "raira",
    "raira_a1",
    "saine",
    "saine_a1",
    "saine_a2",
    "shinra",
    "shinra_a1",
    "thallya",
    "thallya_a1",
    "tokoyo",
    "tokoyo_a1",
    "tokoyo_a2",
    "yukihi_a",
    "yukihi_a1",
    "yatsuha_aa1",
    "yurina",
    "yurina_a1",
    "yurina_a2"
  ],
  matchTypes: ["complete", "origin", "classic"],
  matchTypeLabels: {
    complete: "完全戦",
    origin: "起源戦",
    classic: "古典戦"
  },
  weaponLabelOverrides: {
    "橇A1": "試",
    "橇Ａ１": "試",
    "棹A1": "端",
    "棹Ａ１": "端"
  },
  commonsCredit: {
    text: "ふるよに再演コモンズ/BakaFire,TOKIAME",
    role: "ふるよにコモンズ作成",
    url: "https://furuyoni.sekiseiro.com/re/add-contents/commons/"
  }
});
function normalizeSeasonConfig(raw){
  const src = (raw && typeof raw === "object") ? raw : {};
  const text = (key, fallback) => {
    const v = src[key];
    return (typeof v === "string" && v.trim()) ? v.trim() : fallback;
  };
  const list = (key, fallback) => {
    const v = src[key];
    return Array.isArray(v) ? v.filter(x => typeof x === "string" && x.trim()).map(x => x.trim()) : fallback.slice();
  };
  const object = (key, fallback) => {
    const v = src[key];
    return (v && typeof v === "object" && !Array.isArray(v)) ? { ...fallback, ...v } : { ...fallback };
  };
  const legacySeason = text("legacySeason", DEFAULT_SEASON_CONFIG.legacySeason);
  const pastSeasons = list("pastSeasons", DEFAULT_SEASON_CONFIG.pastSeasons);
  return {
    assetVersion: text("assetVersion", DEFAULT_SEASON_CONFIG.assetVersion),
    currentSeason: text("currentSeason", DEFAULT_SEASON_CONFIG.currentSeason),
    legacySeason,
    pastSeasons: pastSeasons.includes(legacySeason) ? pastSeasons : [legacySeason, ...pastSeasons],
    legacyImageFolder: text("legacyImageFolder", DEFAULT_SEASON_CONFIG.legacyImageFolder),
    imageFoldersBySeason: object("imageFoldersBySeason", DEFAULT_SEASON_CONFIG.imageFoldersBySeason),
    assetBaseUrl: text("assetBaseUrl", DEFAULT_SEASON_CONFIG.assetBaseUrl).replace(/\/+$/, ""),
    currentAssetFolder: text("currentAssetFolder", DEFAULT_SEASON_CONFIG.currentAssetFolder),
    assetFoldersBySeason: object("assetFoldersBySeason", DEFAULT_SEASON_CONFIG.assetFoldersBySeason),
    replayTarotNames: list("replayTarotNames", DEFAULT_SEASON_CONFIG.replayTarotNames),
    matchTypes: list("matchTypes", DEFAULT_SEASON_CONFIG.matchTypes),
    matchTypeLabels: object("matchTypeLabels", DEFAULT_SEASON_CONFIG.matchTypeLabels),
    weaponLabelOverrides: object("weaponLabelOverrides", DEFAULT_SEASON_CONFIG.weaponLabelOverrides),
    commonsCredit: object("commonsCredit", DEFAULT_SEASON_CONFIG.commonsCredit)
  };
}
async function loadSeasonConfig(){
  try{
    const r = await fetch("./season_config.json", { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return normalizeSeasonConfig(await r.json());
  }catch(e){
    console.warn("season_config.json の読み込みに失敗したため既定値を使います", e);
    return normalizeSeasonConfig(DEFAULT_SEASON_CONFIG);
  }
}
const SEASON_CONFIG = await loadSeasonConfig();
const CURRENT_SEASON = SEASON_CONFIG.currentSeason;
const LEGACY_SEASON = SEASON_CONFIG.legacySeason;
const PAST_SEASONS = SEASON_CONFIG.pastSeasons;
const LEGACY_IMAGE_FOLDER = SEASON_CONFIG.legacyImageFolder;
const IMAGE_FOLDERS_BY_SEASON = SEASON_CONFIG.imageFoldersBySeason;
const ASSET_BASE_URL = SEASON_CONFIG.assetBaseUrl;
const CURRENT_ASSET_FOLDER = SEASON_CONFIG.currentAssetFolder;
const ASSET_FOLDERS_BY_SEASON = SEASON_CONFIG.assetFoldersBySeason;
const ASSET_VERSION = SEASON_CONFIG.assetVersion;
const REPLAY_TAROT_NAMES = SEASON_CONFIG.replayTarotNames;
const MATCH_TYPES = SEASON_CONFIG.matchTypes;
const MATCH_TYPE_LABELS = SEASON_CONFIG.matchTypeLabels;
const WEAPON_LABEL_OVERRIDES = SEASON_CONFIG.weaponLabelOverrides;
const ASSET_IMAGE_CONFIG = {
  assetBaseUrl: ASSET_BASE_URL,
  currentSeason: CURRENT_SEASON,
  legacySeason: LEGACY_SEASON,
  currentAssetFolder: CURRENT_ASSET_FOLDER,
  assetFoldersBySeason: ASSET_FOLDERS_BY_SEASON,
  assetVersion: ASSET_VERSION,
  imageFoldersBySeason: IMAGE_FOLDERS_BY_SEASON,
  legacyImageFolder: LEGACY_IMAGE_FOLDER
};
const COMMONS_CREDIT = SEASON_CONFIG.commonsCredit;

const DEFAULT_LEGACY_ID_MAP = Object.freeze({
  cardPaths: [],
  tarotNames: []
});
async function loadLegacyIdMap(){
  try{
    const r = await fetch("./legacy_id_map.json", { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const raw = await r.json();
    return {
      cardPaths: Array.isArray(raw?.cardPaths) ? raw.cardPaths.map(String) : [],
      tarotNames: Array.isArray(raw?.tarotNames) ? raw.tarotNames.map(String) : []
    };
  }catch(e){
    console.warn("legacy_id_map.json の読み込みに失敗したため現行順を予備利用します", e);
    return DEFAULT_LEGACY_ID_MAP;
  }
}
const LEGACY_ID_MAP = await loadLegacyIdMap();
const LEGACY_CARD_PATHS = LEGACY_ID_MAP.cardPaths;
const LEGACY_TAROT_NAMES = LEGACY_ID_MAP.tarotNames;

function applyConfiguredCredit(){
  const textEl = document.getElementById("commonsCreditText");
  const linkEl = document.getElementById("commonsCreditLink");
  if (textEl) {
    const role = String(COMMONS_CREDIT.role || "").trim();
    textEl.textContent = role ? `${COMMONS_CREDIT.text}（${role}）` : COMMONS_CREDIT.text;
  }
  if (linkEl) {
    linkEl.href = COMMONS_CREDIT.url;
    linkEl.textContent = COMMONS_CREDIT.url;
  }
}
applyConfiguredCredit();

/* ---------------- Firebase ---------------- */
const DEFAULT_APP_CHECK_ORIGINS = [
  "https://furuyoni-diary-1918f.web.app",
  "https://furuyoni-diary-1918f.firebaseapp.com"
];

function shouldEnableAppCheck(){
  const key = String(appCheckConfig.recaptchaEnterpriseSiteKey || "").trim();
  if (!key) return false;
  const origins = Array.isArray(appCheckConfig.enabledOrigins)
    ? appCheckConfig.enabledOrigins
    : DEFAULT_APP_CHECK_ORIGINS;
  return origins.includes(location.origin);
}

const app = initializeApp(firebaseConfig);
if (shouldEnableAppCheck()) {
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(appCheckConfig.recaptchaEnterpriseSiteKey),
    isTokenAutoRefreshEnabled: true
  });
}
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const REPLAY_MAX_BYTES = 12 * 1024 * 1024;
const REPLAY_SOURCE_MAX_BYTES = 32 * 1024 * 1024;
const REPLAY_FIRESTORE_CHUNK_BYTES = 700 * 1024;
const REPLAY_GZIP_ENABLED = new URLSearchParams(location.search).get("replayGzip") !== "0";
const REPLAY_GZIP_MIGRATE_MODE = new URLSearchParams(location.search).get("replayGzipMigrate") === "1";
const TIMELINE_REPLAY_BASE = "https://furuyoni-diary-1918f.web.app/replay.html";

/* ---------------- 永続化（ローカル） ---------------- */
const LS_KEY = "decktool_prefs_v9";
const DEFAULT_PREFS = {
  handle: "",
  matchType: "complete",
  myPicksByMode: { complete: [], origin: [], classic: [] }
};

function accountPrefsKey(uid){
  return uid ? `${LS_KEY}:${uid}` : LS_KEY;
}
function loadLocalPrefs(uid=""){
  try{
    const raw = localStorage.getItem(accountPrefsKey(uid));
    if (!raw) return structuredClone(DEFAULT_PREFS);
    const obj = JSON.parse(raw);
    return {
      handle: typeof obj.handle === "string" ? obj.handle : "",
      matchType: normalizeMatchType(obj.matchType),
      myPicksByMode: normalizePicksByMode(obj?.myPicksByMode)
    };
  }catch{
    return structuredClone(DEFAULT_PREFS);
  }
}
let prefsAccountUid="";
let authReady=false;
function saveLocalPrefs(p){
  localStorage.setItem(accountPrefsKey(prefsAccountUid), JSON.stringify(p));
}
let prefs = loadLocalPrefs();

/* ---------------- 匿名時の履歴保存（Firestoreを触らない） ---------------- */
const LS_PLAYS_KEY = "decktool_local_plays_v1";
function loadLocalPlays(){
  try{
    const raw = localStorage.getItem(LS_PLAYS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  }catch{
    return [];
  }
}
function saveLocalPlays(arr){
  try{
    localStorage.setItem(LS_PLAYS_KEY, JSON.stringify(Array.isArray(arr) ? arr : []));
    return true;
  }catch{
    return false;
  }
}
function makeLocalId(){
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `local_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}
function isCloudUser(user){
  return !!(user && !user.isAnonymous);
}
function canModifyPlay(play,user){
  if(!play) return false;
  return isCloudUser(user) ? !!user.uid && play.ownerUid===user.uid : !play.ownerUid;
}

/* ---------------- 状態 ---------------- */
let tarotData = [];
let triathlon = null;
let triathlonLegacyData = [];
function triathlonCatalog(format){return format?.season==="10-2"?triathlonLegacyData:tarotData;}
function triathlonPoolFor(format){return triathlonPool(triathlonCatalog(format),REPLAY_TAROT_NAMES,LEGACY_TAROT_NAMES,format).sort(compareTarots);}
function activeTriathlonSeason(){return triathlon?.activeFormat()?.season||CURRENT_SEASON;}
function validTriathlonNames(names,format){const available=triathlonPoolFor(format),map=new Map(available.map(t=>[t.name,t]));return names.length===format.count&&names.every(n=>map.has(n))&&new Set(names.map(n=>tarotGroup(map.get(n)))).size===names.length;}
function replayFitsTriathlon(imported,data,format){
  if(!format||!validTriathlonNames(imported.myTarotNames,format)||!validTriathlonNames(imported.oppTarotNames,format))return false;
  if(format.season==="10-2"&&Object.values(data?.InitData?.AllCardsData||{}).some(code=>/^re[_-]/i.test(String(code))))return false;
  return true;
}
function setupTriathlon(){
  triathlon=createTriathlon({poolFor:triathlonPoolFor,ordinaryPool:filteredTarots,getPool:()=>matchType,
    canChange:()=>authReady&&!elSaveBtn?.disabled&&!editingPlayId,
    onEnabledChange:enabled=>{steamReplayMonitor?.setTriathlonEnabled(enabled);},
    canDraw:()=>tarotData.length>0&&(!authReady||!elSaveBtn?.disabled)&&!editingPlayId,
    onProgress:names=>{const done=new Set(names);for(const img of elMyTarotList?.querySelectorAll("img[data-tarot-name]")||[])img.classList.toggle("triathlon-cleared",done.has(img.dataset.tarotName));},
    labelOf:name=>displayName(tarotData.find(t=>t.name===name))||name,
    onFormat:format=>{
      const previous=deckDisplaySeason;matchType=format.pool;
      const available=new Map(triathlonPoolFor(format).map(t=>[t.name,t]));
      mySelected=mySelected.map(t=>available.get(t.name)).filter(Boolean);
      oppSelected=oppSelected.map(t=>available.get(t.name)).filter(Boolean);
      if(previous!==format.season){deckSlots.fill(null);oppDeckSlots.fill(null);clearReplaySelection();}
      deckDisplaySeason=format.season;hoverSnapshot=null;renderAll();
    },
    onExit:()=>{
      mySelected=tarotsFromNames(mySelected.map(t=>t.name));oppSelected=tarotsFromNames(oppSelected.map(t=>t.name));
      clampMyPickToMode();clampOppPickToMode();
      if(deckDisplaySeason!==CURRENT_SEASON&&!editingPlayId){deckSlots.fill(null);oppDeckSlots.fill(null);clearReplaySelection();deckDisplaySeason=CURRENT_SEASON;}
      renderAll();
    },
    onPick:(chosen,format)=>{
      hoverSnapshot=null;clearReplaySelection();deckSlots.fill(null);oppDeckSlots.fill(null);
      mySelected=chosen;deckDisplaySeason=format?.season||CURRENT_SEASON;
      if(!format)persistMatchAndMyPicks();renderAll();
    }
  });
}
let tarotIndexByName = new Map();
let cardIdByPath = new Map();
let cardPathById = [];
let deckDisplaySeason = CURRENT_SEASON;

let matchType = normalizeMatchType(prefs.matchType);
const MAX_PICK = 3;

let mySelected = [];
let oppSelected = [];

const deckSlots = Array(10).fill(null);
const oppDeckSlots = Array(10).fill(null);

let recordKind = "win"; // win / loss / other
let userPlays = []; // 数値IDは旧互換用。新規保存ではカードパス・メガミ内部名も保持する。
let userPlaysLiveUnsubscribe = null;
let userPlaysLiveUid = "";
let userPlaysLiveGeneration = 0;

// ---- 履歴ホバー/編集 ----
let editingPlayId = null;  // nullなら通常、セットされている間は「保存」で上書き
let editingPlaySeason = null;
let hoverSnapshot = null;  // ホバー前の左デッキ状態退避
let handlePrompted = false;
let pendingReplaySelectionMeta = null;
let pendingReplayTimeMs = null;
let pendingReplayPrepared = null;
const replaySelectionCache = new Map();

/* ---------------- DOM ---------------- */
const elMatchToggle = document.getElementById("matchToggle");
const elRuleStatsLine = document.getElementById("ruleStatsLine");
const elDownloadBtn = document.getElementById("downloadBtn");

const elMyTarotList = document.getElementById("myTarotList");
const elMySelectedSlots = document.getElementById("mySelectedSlots");
const elPairStatLine = document.getElementById("pairStatLine");

const elOppTarotList = document.getElementById("oppTarotList");
const elOppSelectedSlots = document.getElementById("oppSelectedSlots");
const elOppDeckToggle = document.getElementById("oppDeckToggle");
const elOppDeckArea = document.getElementById("oppDeckArea");
const elOppCardContainer = document.getElementById("oppCardContainer");
const elOppDeck = document.getElementById("oppDeck");

const elCardContainer = document.getElementById("cardContainer");
const elCardPreview = document.getElementById("preview-image");

const elDeck = document.getElementById("deck");
const elDeckName = document.getElementById("deckName");
const elMemo = document.getElementById("deckMemo");
const elAnonName = document.getElementById("anonName");

const elAuthIdText = document.getElementById("authIdText");
const elLoginBtn = document.getElementById("loginBtn");
const elSaveBtn = document.getElementById("saveBtn");
const elReplayFile = document.getElementById("replayFile");

const elReplayPreviewBtn = document.getElementById("replayPreviewBtn");
const elResetBtn = document.getElementById("resetBtn");
const elRearrangeBtn = document.getElementById("rearrangeBtn");

const elResultToggle = document.getElementById("resultToggle");

const elFilterPeriod = document.getElementById("filterPeriod");
const elFilterMatchType = document.getElementById("filterMatchType");
const elFilterSeason = document.getElementById("filterSeason");

const elHistoryCanvas = document.getElementById("historyCanvas");
const elHistoryList = document.getElementById("historyList");

/* ---------------- ユーティリティ ---------------- */
function pct(n, d, fallback=0){
  if (!d || d <= 0) return fallback;
  return Math.round((n / d) * 100);
}

function normalizeHandle(v){
  return (v || "").trim().replace(/^@+/, "");
}

function getTarotNo(tarot){
  const m = String(tarot?.img || "").match(/tarot_(\d+)/);
  return m ? parseInt(m[1], 10) : 999;
}

function displayName(tarot){
  const raw = String(tarot?.weapon || tarot?.name || "").trim();
  const normalized = raw.replace(/Ａ/g, "A");
  return WEAPON_LABEL_OVERRIDES[raw] || WEAPON_LABEL_OVERRIDES[normalized] || raw;
}
function displayNameByIdx(idx){
  const t = tarotData[idx];
  return displayName(t) || String(idx);
}

const replayTarotNameSet = new Set(REPLAY_TAROT_NAMES);

function normalizeMatchType(type){
  if (type === "paradox") return "classic";
  return MATCH_TYPES.includes(type) ? type : "complete";
}
function normalizePicksByMode(obj){
  return {
    complete: Array.isArray(obj?.complete) ? obj.complete : [],
    origin: Array.isArray(obj?.origin) ? obj.origin : [],
    classic: Array.isArray(obj?.classic) ? obj.classic : (Array.isArray(obj?.paradox) ? obj.paradox : [])
  };
}
function isReplayTarot(tarot){
  return replayTarotNameSet.has(String(tarot?.name || ""));
}
function isReplayOriginTarot(tarot){
  return isReplayTarot(tarot) && !String(tarot?.name || "").match(/_a{1,2}[12]$/);
}
function tarotVariantOrder(name){
  const s = String(name || "");
  if (!s.includes("_")) return 0;
  if (s.endsWith("_a1")) return 1;
  if (s.endsWith("_a2") || s.endsWith("_aa1")) return 2;
  return 3;
}
function compareTarots(a, b){
  const no = getTarotNo(a) - getTarotNo(b);
  if (no) return no;
  const vo = tarotVariantOrder(a?.name) - tarotVariantOrder(b?.name);
  if (vo) return vo;
  return String(a?.name || "").localeCompare(String(b?.name || ""));
}
function filteredTarots(){
  const triFormat=triathlon?.activeFormat();
  if(triFormat)return triathlonPoolFor(triFormat);
  let arr;
  if (matchType === "complete") arr = tarotData.filter(isReplayTarot);
  else if (matchType === "origin") arr = tarotData.filter(isReplayOriginTarot);
  else arr = tarotData.slice();
  return arr.slice().sort(compareTarots);
}
function adoptImportedMatchType(tarots){
  if(triathlon?.activeFormat())return;
  const names=(tarots||[]).map(t=>t?.name).filter(Boolean);
  const originNames=tarotData.filter(isReplayOriginTarot).map(t=>t.name);
  const next=inferImportedMatchType(matchType,names,REPLAY_TAROT_NAMES,originNames);
  if(next!==matchType){
    matchType=next;
    updateMatchUI();
  }
}
function findIndexByName(arr, name){
  return arr.findIndex(t => t && t.name === name);
}
function compact(arr){
  return arr.filter(Boolean);
}
function normalizeSeason(value){
  const s = (typeof value === "string") ? value.trim() : "";
  return s || LEGACY_SEASON;
}
function usesLegacyImages(season){
  return normalizeSeason(season) !== CURRENT_SEASON;
}
function imageFolderForSeason(season){
  const s = normalizeSeason(season);
  return IMAGE_FOLDERS_BY_SEASON[s] || LEGACY_IMAGE_FOLDER;
}
function assetFolderForSeason(season){
  const s = normalizeSeason(season);
  if (s === CURRENT_SEASON) return CURRENT_ASSET_FOLDER;
  return ASSET_FOLDERS_BY_SEASON[s] || ASSET_FOLDERS_BY_SEASON[LEGACY_SEASON] || CURRENT_ASSET_FOLDER;
}
function resolveAssetPath(assetPath, season=CURRENT_SEASON){
  const p = String(assetPath || "").replace(/^\.\//, "");
  if (!p) return "";
  if (/^https?:\/\//.test(p)) return p;
  if (ASSET_BASE_URL && /^(images|tarots)\//.test(p)) {
    const url = `${ASSET_BASE_URL}/${assetFolderForSeason(season)}/${p}`;
    if (normalizeSeason(season) === CURRENT_SEASON && ASSET_VERSION) {
      return `${url}?v=${encodeURIComponent(ASSET_VERSION)}`;
    }
    return url;
  }
  if (usesLegacyImages(season) && p.startsWith("images/")) {
    return p.replace(/^images\//, `${imageFolderForSeason(season)}/`);
  }
  return p;
}
function resolveCardImagePath(cardPath, season=CURRENT_SEASON){
  return resolveAssetPath(cardPath, season);
}
function resolveTarotImagePath(tarotPath){
  return resolveAssetPath(tarotPath, CURRENT_SEASON);
}
function applyCardImage(img, cardPath, season=CURRENT_SEASON){
  applyAssetImageFallback(img, cardPath, season, ASSET_IMAGE_CONFIG);
}
function applyTarotImage(img, tarotPath, season=CURRENT_SEASON){
  applyAssetImageFallback(img, tarotPath, season, ASSET_IMAGE_CONFIG);
}
function normalizeStoredPlay(play){
  if (!play || typeof play !== "object") return null;
  return { ...play, season: normalizeSeason(play.season) };
}
function canonicalCardAssetPath(path){
  return String(path || "")
    .replace(/^\.\//, "")
    .replace(/_rework(?=\.png$)/i, "")
    .replace(/_s\d+(?:_\d+)?(?=\.png$)/i, "");
}
function resolveStoredCardPath(path, id, season){
  const original = typeof path === "string" ? path : "";
  if (!original) return "";
  const normalizedSeason = normalizeSeason(season);
  const isReplaySeason = normalizedSeason === CURRENT_SEASON || normalizedSeason === "再演";
  if (!isReplaySeason) return original;

  const canonical = canonicalCardAssetPath(original);
  if (canonical !== original && cardPathById.includes(canonical)) return canonical;

  const numericId = typeof id === "number" && Number.isInteger(id) && id >= 0 ? id : -1;
  if (numericId >= 0 && !cardPathById.includes(original)) {
    const currentPath = cardPathById[numericId] || "";
    if (currentPath) return currentPath;
  }
  return original;
}
function storedCardPaths(play){
  const season = normalizeSeason(play?.season);
  const ids = Array.isArray(play?.cardIds) ? play.cardIds : [];
  if (Array.isArray(play?.cardPaths)) {
    return play.cardPaths.slice(0, 10).map((path, index) =>
      resolveStoredCardPath(typeof path === "string" ? path : "", ids[index], season)
    );
  }
  const isReplaySeason = season === CURRENT_SEASON || season === "再演";
  const lookup = isReplaySeason && cardPathById.length
    ? cardPathById
    : (LEGACY_CARD_PATHS.length ? LEGACY_CARD_PATHS : cardPathById);
  return ids.slice(0, 10).map(id => {
    if (typeof id !== "number" || id < 0) return "";
    return resolveStoredCardPath(lookup[id] || "", id, season);
  });
}
function storedTarotNames(play, namesKey, indexesKey){
  const names = play?.[namesKey];
  if (Array.isArray(names)) {
    return names.filter(name => typeof name === "string" && name).slice(0, MAX_PICK);
  }
  const indexes = Array.isArray(play?.[indexesKey]) ? play[indexesKey] : [];
  const lookup = LEGACY_TAROT_NAMES.length ? LEGACY_TAROT_NAMES : tarotData.map(t => t.name);
  return indexes.map(index => lookup[index]).filter(Boolean).slice(0, MAX_PICK);
}
function storedTarots(play, namesKey, indexesKey){
  return storedTarotNames(play, namesKey, indexesKey)
    .map(name => tarotData.find(t => t.name === name))
    .filter(Boolean);
}
function selectedTarotNames(play,namesKey){
  const key=namesKey==="myTarotNames" ? "mySelectedTarotNames" : "oppSelectedTarotNames";
  const names=play?.[key];
  return Array.isArray(names) ? names.filter(name=>typeof name==="string"&&name).slice(0,MAX_PICK) : [];
}
function orderedTarotsForDisplay(play,namesKey,indexesKey){
  const candidates=storedTarots(play,namesKey,indexesKey).slice(0,MAX_PICK);
  const selectedNames=selectedTarotNames(play,namesKey);
  if(!selectedNames.length) return candidates.map(t=>({tarot:t,banned:false}));
  const selectedSet=new Set(selectedNames);
  const chosen=candidates.filter(t=>selectedSet.has(t.name)).map(t=>({tarot:t,banned:false}));
  const banned=candidates.filter(t=>!selectedSet.has(t.name)).map(t=>({tarot:t,banned:true}));
  return [...chosen,...banned];
}
function storedTarotIndexes(play, namesKey, indexesKey){
  return storedTarotNames(play, namesKey, indexesKey)
    .map(name => tarotIndexByName.get(name))
    .filter(index => typeof index === "number");
}
function clearReplaySelection(){
  if (elReplayFile) elReplayFile.value = "";
  if (elReplayPreviewBtn) elReplayPreviewBtn.hidden = true;
  pendingReplaySelectionMeta = null;
  pendingReplayTimeMs = null;
  pendingReplayPrepared = null;
}
function replayTimestampMs(data){
  const seconds=Number(data?.Time);
  if(!Number.isFinite(seconds) || seconds<=0) return null;
  const ms=Math.trunc(seconds*1000);
  return Number.isFinite(ms) && ms>0 ? ms : null;
}

async function prepareReplayFile(file,needData=false){
  validateReplayFile(file);
  if(pendingReplayPrepared?.file===file){
    if(!needData || pendingReplayPrepared.data)return pendingReplayPrepared;
    const source=new Uint8Array(await file.arrayBuffer());
    pendingReplayPrepared.data=decodeReply(source);
    return pendingReplayPrepared;
  }
  const source=new Uint8Array(await file.arrayBuffer());
  const data=decodeReply(source);
  const compactBytes=encodeCompactReplyData(data);
  if(compactBytes.length>=REPLAY_MAX_BYTES)throw new Error("軽量化後のリプレイが12MB以上のため投稿できません。");
  const encoded=await encodeReplayForStorage(compactBytes);
  if(encoded.bytes.length>=REPLAY_MAX_BYTES)throw new Error("圧縮後のリプレイが12MB以上のため投稿できません。");
  const prepared={file,data:needData?data:null,originalSize:source.length,compactBytes,encoded};
  if(elReplayFile?.files?.[0]===file)pendingReplayPrepared=prepared;
  return prepared;
}
function historyTimeMs(play){
  return Number(play?.replayTimeMs)>0 ? Number(play.replayTimeMs) : (Number(play?.createdAtMs)||0);
}
async function openSelectedReplayPreview(){
  const file=validateReplayFile(elReplayFile?.files?.[0]||null);
  if(!file) return;
  const prepared=await prepareReplayFile(file);

  const targetOrigin=new URL(TIMELINE_REPLAY_BASE).origin;
  let popup=null;
  let buffer=null;
  let ready=false;

  const cleanup=()=>window.removeEventListener("message",onReady);
  const send=()=>{
    if(!popup || popup.closed || !ready || !buffer) return;
    cleanup();
    popup.postMessage({
      type:"furuyoni-replay-data",
      name:String(file.name||"replay.reply"),
      buffer
    },targetOrigin,[buffer]);
    buffer=null;
  };
  const onReady=(event)=>{
    if(event.origin!==targetOrigin) return;
    if(event.source!==popup) return;
    if(event.data?.type!=="furuyoni-replay-ready") return;
    ready=true;
    send();
  };

  window.addEventListener("message",onReady);
  popup=window.open(`${TIMELINE_REPLAY_BASE}?source=deck-tool`,"リプレイ");
  if(!popup){
    cleanup();
    return;
  }

  try{
    buffer=prepared.compactBytes.slice().buffer;
    send();
  }catch(error){
    cleanup();
    try{ popup.close(); }catch{}
    throw error;
  }
}

function setSaveStatus(message,kind=""){
  const node=document.getElementById("saveStatus");
  if(!node) return;
  node.textContent=message||"";
  node.className=kind||"";
}

function replaySaveStageError(stage,error){
  const message=String(error?.message||error||"unknown error");
  const code=String(error?.code||"").trim();
  const detail=code ? `${message} [${code}]` : message;
  const wrapped=new Error(`${stage}: ${detail}`);
  wrapped.code=error?.code;
  return wrapped;
}

function validateReplayFile(file){
  if (!file) return null;
  if (!String(file.name || "").toLowerCase().endsWith(".reply")) throw new Error("リプレイは .reply ファイルを選択してください。");
  if (!file.size || file.size <= 0) throw new Error("空のリプレイファイルは添付できません。");
  if (file.size > REPLAY_SOURCE_MAX_BYTES) throw new Error("元のリプレイファイルが32MBを超えているため添付できません。");
  return file;
}
async function uploadReplayForDeck(deckId, file){
  validateReplayFile(file);
  const u=auth.currentUser;
  if(!isCloudUser(u)) throw new Error("リプレイの公開にはGoogleログインが必要です。");
  const prepared=await prepareReplayFile(file);
  const encoded=prepared.encoded;
  const path=`replays/${u.uid}/${deckId}.reply`;
  await uploadBytes(storageRef(storage,path),encoded.bytes,{
    contentType:encoded.contentType,
    customMetadata:{
      originalName:String(file.name||"replay.reply"),
      replayVersion:String(encoded.version),
      originalSize:String(prepared.originalSize),
      compactSize:String(prepared.compactBytes.length)
    }
  });
  return {
    replayStorage:"storage",
    replayPath:path,
    replayName:String(file.name||"replay.reply"),
    replaySize:prepared.compactBytes.length,
    replayContentType:encoded.contentType,
    replayVersion:encoded.version,
    replayChunkCount:0
  };
}
async function uploadReplayToFirestoreLegacy(deckId,file){
  validateReplayFile(file);
  const u=auth.currentUser;
  if(!isCloudUser(u)) throw new Error("リプレイの公開にはGoogleログインが必要です。");
  const prepared=await prepareReplayFile(file);
  const bytes=prepared.compactBytes;
  const count=Math.ceil(bytes.length/REPLAY_FIRESTORE_CHUNK_BYTES);
  for(let i=0;i<count;i++){
    const start=i*REPLAY_FIRESTORE_CHUNK_BYTES;
    const end=Math.min(bytes.length,start+REPLAY_FIRESTORE_CHUNK_BYTES);
    await setDoc(doc(db,"decks",deckId,"replayChunks",String(i).padStart(4,"0")),{
      ownerUid:u.uid,
      index:i,
      data:Bytes.fromUint8Array(bytes.slice(start,end))
    });
  }
  return {
    replayStorage:"firestore",
    replayPath:"",
    replayName:String(file.name||"replay.reply"),
    replaySize:bytes.length,
    replayContentType:"application/octet-stream",
    replayVersion:1,
    replayChunkCount:count
  };
}

async function writeReplayChunks(deckId,bytes,prefix,ownerUid){
  const count=Math.ceil(bytes.length/REPLAY_FIRESTORE_CHUNK_BYTES);
  let written=0;
  try{
    for(let i=0;i<count;i++){
      const start=i*REPLAY_FIRESTORE_CHUNK_BYTES;
      const end=Math.min(bytes.length,start+REPLAY_FIRESTORE_CHUNK_BYTES);
      await setDoc(doc(db,"decks",deckId,"replayChunks",replayChunkId(prefix,i)),{
        ownerUid,
        index:i,
        data:Bytes.fromUint8Array(bytes.slice(start,end))
      });
      written++;
    }
    return count;
  }catch(error){
    // A failed upload must not leave an unreferenced replacement set behind.
    for(let i=0;i<written;i++){
      try{ await deleteDoc(doc(db,"decks",deckId,"replayChunks",replayChunkId(prefix,i))); }
      catch(cleanupError){ console.warn("partial replay cleanup skipped:",deckId,i,cleanupError?.code||cleanupError); }
    }
    throw error;
  }
}
async function deleteReplayChunkSet(deckId,replayStorage,replayChunkCount){
  const count=Number(replayChunkCount)||0;
  if(count<=0) return;
  const prefix=replayChunkPrefix(replayStorage);
  if(String(replayStorage||"")!=="firestore" && !prefix) return;
  for(let i=0;i<count;i++){
    try{
      await deleteDoc(doc(db,"decks",deckId,"replayChunks",replayChunkId(prefix,i)));
    }catch(error){
      console.warn("replay chunk cleanup skipped:",deckId,i,error?.code||error);
    }
  }
}
async function uploadReplayToFirestore(deckId,file,preparedOverride=null,expectedUid=null){
  validateReplayFile(file);
  const u=auth.currentUser;
  if(!isCloudUser(u)) throw new Error("リプレイの公開にはGoogleログインが必要です。");
  if(expectedUid!==null && u.uid!==expectedUid) throw new Error("ログインアカウントが変わりました。");
  const prepared=preparedOverride||await prepareReplayFile(file);
  const encoded=prepared.encoded;
  // Always write a new replay to its own prefixed chunk set before switching metadata.
  // This keeps the old replay intact even when gzip is unavailable or not beneficial.
  const prefix=makeReplayChunkPrefix();
  const count=await writeReplayChunks(deckId,encoded.bytes,prefix,u.uid);
  return {
    replayStorage:`firestore-gzip:${prefix}`,
    replayPath:"",
    replayName:String(file.name||"replay.reply"),
    replaySize:prepared.compactBytes.length,
    replayContentType:encoded.contentType,
    replayVersion:encoded.version,
    replayChunkCount:count
  };
}
async function saveReplayForDeck(deckId,file){
  if(!REPLAY_GZIP_ENABLED){
    const meta=await uploadReplayToFirestoreLegacy(deckId,file);
    return {
      meta,
      async commitCleanup(){},
      async rollbackCleanup(){}
    };
  }
  let previous=null;
  try{
    const snap=await getDoc(doc(db,"decks",deckId));
    if(snap.exists()) previous=snap.data()||null;
  }catch(error){
    console.warn("previous replay metadata read skipped:",error?.code||error);
  }
  let meta;
  try{
    meta=await uploadReplayToFirestore(deckId,file);
  }catch(error){
    throw replaySaveStageError("圧縮リプレイ本体の書き込み",error);
  }
  return {
    meta,
    async commitCleanup(){
      if(previous){
        // Never delete the active/new chunk set. With prefixed writes these normally differ,
        // but keep this guard as a hard safety condition for future format changes.
        if(String(previous.replayStorage||"")!==String(meta.replayStorage||"")){
          await deleteReplayChunkSet(deckId,previous.replayStorage,previous.replayChunkCount);
        }
        const oldPath=String(previous.replayPath||"").trim();
        const newPath=String(meta.replayPath||"").trim();
        if(oldPath && oldPath!==newPath){
          try{ await deleteObject(storageRef(storage,oldPath)); }
          catch(error){ console.warn("old replay object cleanup skipped:",error?.code||error); }
        }
      }
    },
    async rollbackCleanup(){
      await deleteReplayChunkSet(deckId,meta.replayStorage,meta.replayChunkCount);
    }
  };
}
async function hasReplayForPlay(play){
  if(!play?.id) return false;
  if(String(play?.replayPath||"").trim()) return true;
  const prefix=replayChunkPrefix(play?.replayStorage);
  if((play?.replayStorage==="firestore"||prefix) && Number(play?.replayChunkCount)>0) return true;
  try{
    const chunk0=await getDoc(doc(db,"decks",play.id,"replayChunks","0000"));
    return chunk0.exists();
  }catch(error){
    console.error("replay presence check failed:",error);
    return false;
  }
}
async function loadFirestoreReplayBytes(deckId,countHint=0,prefix=""){
  const chunks=[];
  let total=0;
  const limitCount=Number(countHint)>0 ? Number(countHint) : 64;
  for(let i=0;i<limitCount;i++){
    const snap=await getDoc(doc(db,"decks",deckId,"replayChunks",replayChunkId(prefix,i)));
    if(!snap.exists()){
      if(i===0) throw new Error("replay chunks not found");
      break;
    }
    const value=snap.data()?.data;
    const bytes=value?.toUint8Array ? value.toUint8Array() : null;
    if(!bytes) throw new Error("invalid replay chunk");
    chunks.push(bytes);
    total+=bytes.length;
    if(total>=REPLAY_MAX_BYTES) throw new Error("replay is too large");
    if(Number(countHint)>0 && chunks.length>=Number(countHint)) break;
  }
  const merged=new Uint8Array(total);
  let offset=0;
  for(const bytes of chunks){ merged.set(bytes,offset); offset+=bytes.length; }
  return merged;
}
async function loadReplayBytesForPlay(play){
  const id=String(play?.id||"").trim();
  if(!id) throw new Error("missing replay id");
  const chunkCount=Number(play?.replayChunkCount)||0;
  const prefix=replayChunkPrefix(play?.replayStorage);
  let storedBytes=null;
  if(play?.replayStorage==="firestore" || prefix || chunkCount>0){
    storedBytes=await loadFirestoreReplayBytes(id,chunkCount,prefix);
  }else{
    const storedPath=String(play?.replayPath||"").trim();
    if(storedPath){
      storedBytes=new Uint8Array(await getBytes(storageRef(storage,storedPath),REPLAY_MAX_BYTES));
    }else{
      try{
        storedBytes=await loadFirestoreReplayBytes(id,0,"");
      }catch{}
      if(!storedBytes){
        const ownerUid=String(play?.ownerUid||"").trim();
        if(ownerUid){
          const fallback=`replays/${ownerUid}/${id}.reply`;
          storedBytes=new Uint8Array(await getBytes(storageRef(storage,fallback),REPLAY_MAX_BYTES));
        }
      }
    }
  }
  if(!storedBytes) throw new Error("replay data not found");
  const decoded=await decodeStoredReplayBytes(storedBytes,play?.replayVersion);
  if(decoded.length>=REPLAY_MAX_BYTES) throw new Error("replay is too large");
  return decoded;
}

function replayBytesEqual(a,b){
  if(!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length!==b.length) return false;
  for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return false;
  return true;
}
function replayMaintenanceTargets(){
  const u=auth.currentUser;
  if(!isCloudUser(u)) return [];
  const rows=userPlays.filter(play=>
    String(play?.ownerUid||"")===String(u.uid)
    && (
      String(play?.replayPath||"").trim()
      || play?.replayStorage==="firestore"
      || replayChunkPrefix(play?.replayStorage)
      || Number(play?.replayChunkCount)>0
    )
    && (Number(play?.replayVersion)<2 || Number(play?.replayTimeMs)<=0)
  );
  return rows.sort((a,b)=>{
    const aTimeOnly=Number(a?.replayVersion)>=2 && Number(a?.replayTimeMs)<=0 ? 0 : 1;
    const bTimeOnly=Number(b?.replayVersion)>=2 && Number(b?.replayTimeMs)<=0 ? 0 : 1;
    return aTimeOnly-bTimeOnly || historyTimeMs(b)-historyTimeMs(a);
  });
}
async function migrateOneExistingReplay(play){
  const u=auth.currentUser;
  if(!isCloudUser(u)) throw new Error("Googleログインが必要です。");
  if(!play?.id || String(play.ownerUid||"")!==String(u.uid)) throw new Error("自分のリプレイではありません。");

  const raw=await loadReplayBytesForPlay(play);
  const decoded=decodeReply(raw);
  const replayTimeMs=replayTimestampMs(decoded);
  if(!replayTimeMs) throw new Error("リプレイ内の対戦時刻を取得できませんでした。");

  if(Number(play.replayVersion)>=2 && replayChunkPrefix(play.replayStorage)){
    await updateDoc(doc(db,"decks",play.id),{
      replayTimeMs,
      updatedAt:serverTimestamp(),
      updatedAtMs:Date.now()
    });
    play.replayTimeMs=replayTimeMs;
    return {rawBytes:raw.length,storedBytes:null,timeOnly:true,replayTimeMs};
  }

  const encoded=await encodeReplayForStorage(raw);
  if(!encoded.compressed) throw new Error("このリプレイは圧縮しても小さくならないため変更しませんでした。");

  const oldMeta={
    replayStorage:String(play.replayStorage||""),
    replayPath:String(play.replayPath||""),
    replayName:String(play.replayName||"replay.reply"),
    replaySize:Number(play.replaySize)||raw.length,
    replayContentType:String(play.replayContentType||"application/octet-stream"),
    replayVersion:Number(play.replayVersion)||1,
    replayChunkCount:Number(play.replayChunkCount)||0,
    replayTimeMs:Number(play.replayTimeMs)||0
  };
  const prefix=makeReplayChunkPrefix();
  const count=await writeReplayChunks(play.id,encoded.bytes,prefix,u.uid);
  const nextMeta={
    replayStorage:`firestore-gzip:${prefix}`,
    replayPath:"",
    replayName:oldMeta.replayName,
    replaySize:raw.length,
    replayContentType:encoded.contentType,
    replayVersion:2,
    replayChunkCount:count,
    replayTimeMs
  };

  try{
    const stored=await loadFirestoreReplayBytes(play.id,count,prefix);
    const restored=await decodeStoredReplayBytes(stored,2);
    if(!replayBytesEqual(raw,restored)) throw new Error("圧縮後の復元データが元リプレイと一致しません。");

    await updateDoc(doc(db,"decks",play.id),{
      ...nextMeta,
      updatedAt:serverTimestamp(),
      updatedAtMs:Date.now()
    });

    const check=await getDoc(doc(db,"decks",play.id));
    const d=check.data()||{};
    if(!check.exists()
      || String(d.replayStorage||"")!==nextMeta.replayStorage
      || Number(d.replayVersion)!==2
      || Number(d.replayChunkCount)!==count
      || Number(d.replayTimeMs)!==replayTimeMs){
      try{
        await updateDoc(doc(db,"decks",play.id),{
          ...oldMeta,
          updatedAt:serverTimestamp(),
          updatedAtMs:Date.now()
        });
      }catch(rollbackError){
        console.error("replay metadata rollback failed:",rollbackError);
      }
      throw new Error("保存先切替の検証に失敗したため旧リプレイ設定へ戻しました。");
    }
  }catch(error){
    await deleteReplayChunkSet(play.id,nextMeta.replayStorage,nextMeta.replayChunkCount);
    throw error;
  }

  if(oldMeta.replayStorage!==nextMeta.replayStorage){
    await deleteReplayChunkSet(play.id,oldMeta.replayStorage,oldMeta.replayChunkCount);
  }
  if(oldMeta.replayPath){
    try{ await deleteObject(storageRef(storage,oldMeta.replayPath)); }
    catch(error){ console.warn("legacy replay object cleanup skipped:",error?.code||error); }
  }

  Object.assign(play,nextMeta);
  return {rawBytes:raw.length,storedBytes:encoded.bytes.length,timeOnly:false,replayTimeMs};
}

function setupReplayMigrationTestControl(){
  const button=document.getElementById("replayGzipMigrateBtn");
  const state=document.getElementById("replayGzipMigrateState");
  if(!button||!state) return;

  if(!REPLAY_GZIP_MIGRATE_MODE || !isCloudUser(auth.currentUser)){
    button.hidden=true;
    state.hidden=true;
    return;
  }

  button.hidden=false;
  state.hidden=false;
  state.style.fontSize="11px";
  state.style.marginLeft="6px";

  const refreshState=()=>{
    const count=replayMaintenanceTargets().length;
    state.textContent=`未整理 ${count}件`;
    button.disabled=count===0;
  };
  refreshState();

  if(button.dataset.bound==="1") return;
  button.dataset.bound="1";
  button.addEventListener("click",async()=>{
    const initialTargets=replayMaintenanceTargets();
    const total=initialTargets.length;
    if(!total){refreshState();return;}
    if(!confirm(`保存済み旧リプレイ ${total}件を順番に整理します。\n\n各リプレイごとに、圧縮後のデータを読み戻して元データと完全一致することを確認してから切り替えます。\n1件でも失敗した場合はそこで停止し、失敗したリプレイの旧データは残します。\n\n続行しますか？`)) return;

    button.disabled=true;
    let completed=0,compressed=0,timeOnly=0,totalRaw=0,totalStored=0;
    let failed=null;
    try{
      while(true){
        const target=replayMaintenanceTargets()[0];
        if(!target) break;
        const label=String(target.deckName||target.id);
        state.textContent=`整理中 ${completed+1}/${total}: ${label}`;
        try{
          const result=await migrateOneExistingReplay(target);
          completed++;
          if(result.timeOnly){
            timeOnly++;
          }else{
            compressed++;
            totalRaw+=Number(result.rawBytes)||0;
            totalStored+=Number(result.storedBytes)||0;
          }
        }catch(error){
          failed={target,error};
          break;
        }
      }

      clearFirestoreReadCache();
      await refreshUserPlays();
      renderRightStatsAndHistory();
      refreshState();

      if(failed){
        const label=String(failed.target?.deckName||failed.target?.id||"不明");
        alert(`旧リプレイの一括整理を途中で停止しました。\n\n完了: ${completed}/${total}件\n失敗: ${label}\n${failed.error?.message||String(failed.error)}\n\n失敗したリプレイは旧データのまま残しています。完了済みのものだけ整理済みです。`);
      }else{
        const sizeText=compressed>0
          ? `\n圧縮対象: ${compressed}件\n${totalRaw.toLocaleString()} bytes → ${totalStored.toLocaleString()} bytes`
          : "";
        alert(`保存済み旧リプレイの整理が完了しました。\n\n完了: ${completed}件\n時刻反映のみ: ${timeOnly}件${sizeText}\n\n各リプレイは元データとの一致確認後に切り替えています。`);
      }
    }finally{
      refreshState();
    }
  });
}
function replaySelectionMeta(imported){
  return {
    myTarotNames:Array.isArray(imported?.myTarotNames)?imported.myTarotNames.slice(0,MAX_PICK):[],
    oppTarotNames:Array.isArray(imported?.oppTarotNames)?imported.oppTarotNames.slice(0,MAX_PICK):[],
    mySelectedTarotNames:Array.isArray(imported?.mySelectedTarotNames)?imported.mySelectedTarotNames.slice(0,MAX_PICK):[],
    oppSelectedTarotNames:Array.isArray(imported?.oppSelectedTarotNames)?imported.oppSelectedTarotNames.slice(0,MAX_PICK):[]
  };
}
function applyReplaySelectionMeta(play,meta){
  if(!play||!meta) return;
  play.myTarotNames=meta.myTarotNames.slice();
  play.oppTarotNames=meta.oppTarotNames.slice();
  play.mySelectedTarotNames=meta.mySelectedTarotNames.slice();
  play.oppSelectedTarotNames=meta.oppSelectedTarotNames.slice();
  play.myTarotIdx=meta.myTarotNames.map(name=>tarotIndexByName.get(name)).filter(Number.isInteger);
  play.oppTarotIdx=meta.oppTarotNames.map(name=>tarotIndexByName.get(name)).filter(Number.isInteger);
}
async function repairReplaySelection(play){
  if(!play?.id) return null;
  if(Array.isArray(play.mySelectedTarotNames)&&play.mySelectedTarotNames.length
    && Array.isArray(play.oppSelectedTarotNames)&&play.oppSelectedTarotNames.length){
    return replaySelectionMeta(play);
  }
  if(replaySelectionCache.has(play.id)) return replaySelectionCache.get(play.id);
  const task=(async()=>{
    const bytes=await loadReplayBytesForPlay(play);
    const imported=extractReplayFormData(decodeReply(bytes),tarotData);
    const meta=replaySelectionMeta(imported);
    applyReplaySelectionMeta(play,meta);
    const u=auth.currentUser;
    if(isCloudUser(u) && String(play.ownerUid||"")===String(u.uid)){
      await updateDoc(doc(db,"decks",play.id),{
        myTarotNames:meta.myTarotNames,
        oppTarotNames:meta.oppTarotNames,
        myTarotIdx:play.myTarotIdx,
        oppTarotIdx:play.oppTarotIdx,
        mySelectedTarotNames:meta.mySelectedTarotNames,
        oppSelectedTarotNames:meta.oppSelectedTarotNames
      });
    }
    return meta;
  })().catch(error=>{
    console.warn("replay selection repair skipped:",play.id,error?.code||error);
    return null;
  });
  replaySelectionCache.set(play.id,task);
  return task;
}
async function repairExistingReplaySelections(){
  const u=auth.currentUser;
  if(!isCloudUser(u)) return;
  const targets=userPlays.filter(play=>
    String(play?.ownerUid||"")===String(u.uid)
    && !(
      Array.isArray(play?.mySelectedTarotNames)&&play.mySelectedTarotNames.length
      && Array.isArray(play?.oppSelectedTarotNames)&&play.oppSelectedTarotNames.length
    )
  );
  if(!targets.length) return;
  let changed=false;
  for(let i=0;i<targets.length;i+=2){
    const batch=await Promise.all(targets.slice(i,i+2).map(repairReplaySelection));
    if(batch.some(Boolean)) changed=true;
  }
  if(changed){
    clearFirestoreReadCache();
    renderRightStatsAndHistory();
  }
}
function openReplay(play){
  if (!play?.id) return;
  window.open(`${TIMELINE_REPLAY_BASE}?deck=${encodeURIComponent(play.id)}`, "リプレイ");
}
function clearEditingState(){
  editingPlayId = null;
  editingPlaySeason = null;
  deckDisplaySeason = CURRENT_SEASON;
  clearReplaySelection();
}
function fillSlotsFromPaths(slots, paths, ids, season = deckDisplaySeason){
  slots.fill(null);
  (paths || []).slice(0, 10).forEach((path, i) => {
    const id = Array.isArray(ids) ? ids[i] : -1;
    slots[i] = resolveStoredCardPath(path, id, season) || null;
  });
}
function tarotsFromNames(names){
  return (names || []).map(name => triathlonCatalog(triathlon?.activeFormat()).find(t => t.name === name)).filter(Boolean).slice(0, MAX_PICK);
}
async function applySelectedReplay(){
  const file = validateReplayFile(elReplayFile?.files?.[0] || null);
  if (!file) return;
  const prepared = await prepareReplayFile(file,true);
  const data = prepared.data;
  const triFormat=triathlon?.activeFormat();
  const imported = extractReplayFormData(data,triathlonCatalog(triFormat),{legacy:triFormat?.season==="10-2"});
  if (elReplayFile?.files?.[0] !== file) return;
  if(triFormat&&!replayFitsTriathlon(imported,data,triFormat)){clearReplaySelection();alert("トライアスロンのフォーマットとリプレイが一致しません。");return;}
  hoverSnapshot = null;
  if (elMemo) elMemo.value = "";
  pendingReplaySelectionMeta = replaySelectionMeta(imported);
  pendingReplayTimeMs = replayTimestampMs(data);
  prepared.data=null;
  mySelected = tarotsFromNames(imported.myTarotNames);
  oppSelected = tarotsFromNames(imported.oppTarotNames);
  adoptImportedMatchType([...mySelected,...oppSelected]);
  fillSlotsFromPaths(deckSlots, imported.myDeckPaths, null, activeTriathlonSeason());
  fillSlotsFromPaths(oppDeckSlots, imported.oppDeckPaths, null, activeTriathlonSeason());
  deckDisplaySeason = activeTriathlonSeason();
  setRecordKind(imported.resultKind);
  clampMyPickToMode();
  clampOppPickToMode();
  persistMatchAndMyPicks();
  renderAll();
}
function updateMatchUI(){
  if (!elMatchToggle) return;
  [...elMatchToggle.querySelectorAll(".pill")].forEach(p => {
    p.classList.toggle("active", p.dataset.type === matchType);
    p.setAttribute("aria-disabled",String(!!triathlon?.activeFormat()));
  });
}

/* ---------------- ログイン表示（右上） ---------------- */
function updateAuthBar(user){
  const logged = isCloudUser(user);

  if (elLoginBtn){
    elLoginBtn.style.display = "inline-flex";
    elLoginBtn.textContent = logged ? "アカウント切替" : "ログイン";
  }
  if (!elAuthIdText) return;

  if (!logged){
    elAuthIdText.textContent = "";
    return;
  }

  const h = normalizeHandle(prefs.handle);
  elAuthIdText.textContent = h ? `@${h}` : "@未設定";
}

function syncHandleToInput(){
  if (!elAnonName) return;
  elAnonName.value = normalizeHandle(prefs.handle);
}

/* ---------------- 実行状態のリセット（ログイン時にリセットするもの） ---------------- */
function resetRunState(){
  if (elDeckName) elDeckName.value = "";
  if (elMemo) elMemo.value = "";
  oppSelected = [];
  deckSlots.fill(null);
  oppDeckSlots.fill(null);

  if (elCardPreview){
    elCardPreview.src = "";
    elCardPreview.alt = "";
    elCardPreview.style.background = "transparent";
  }

  clearEditingState();
  hoverSnapshot = null;
}

/* ---------------- Firebase: ユーザードック（失敗しても継続） ---------------- */
async function safeGetUserDoc(uid){
  try{
    const ref = doc(db, "users", uid);
    const snap = await getDoc(ref);
    return snap.exists() ? snap.data() : null;
  }catch{
    return null;
  }
}
async function safeSetUserDoc(uid, data){
  try{
    const ref = doc(db, "users", uid);
    await setDoc(ref, data, { merge: true });
  }catch{}
}
async function safeSetProfileDoc(uid, handle){
  try{
    const ref = doc(db, "profiles", uid);
    await setDoc(ref, { handle: normalizeHandle(handle) }, { merge: true });
  }catch{}
}

/* ---------------- 永続化（ローカル＋ログイン時のみFirestore） ---------------- */
function persistHandle(){
  if (!elAnonName || !authReady) return;
  prefs.handle = normalizeHandle(elAnonName.value);
  saveLocalPrefs(prefs);

  const u = auth.currentUser;
  if (isCloudUser(u)) {
    safeSetUserDoc(u.uid, { handle: prefs.handle });
    safeSetProfileDoc(u.uid, prefs.handle);
  }

  updateAuthBar(auth.currentUser);
}

function persistMatchAndMyPicks(){
  if(!authReady||triathlon?.activeFormat()) return;
  prefs.matchType = matchType;
  prefs.myPicksByMode[matchType] = mySelected.map(t => t.name).slice(0, MAX_PICK);
  saveLocalPrefs(prefs);

  const u = auth.currentUser;
  if (isCloudUser(u)) {
    safeSetUserDoc(u.uid, {
      handle: prefs.handle,
      prefs: { matchType: prefs.matchType, myPicksByMode: prefs.myPicksByMode },
      updatedAt: serverTimestamp()
    });
    safeSetProfileDoc(u.uid, prefs.handle);
  }
}
function clampMyPickToMode(){
  const ok = new Set(filteredTarots().map(t => t.name));
  mySelected = mySelected.filter(t => ok.has(t.name));
}
function clampOppPickToMode(){
  const ok = new Set(filteredTarots().map(t => t.name));
  oppSelected = oppSelected.filter(t => ok.has(t.name));
}

/* ---------------- 初回ログイン時：handle入力 ---------------- */
async function ensureHandleOnFirstLogin(user, userDoc){
  if (!isCloudUser(user)) return;

  const docHandle = normalizeHandle(userDoc?.handle);
  const localHandle = normalizeHandle(prefs.handle);

  // すでにFirestoreにあるならそれを採用
  if (docHandle){
    if (docHandle !== localHandle){
      prefs.handle = docHandle;
      saveLocalPrefs(prefs);
    }
    await safeSetProfileDoc(user.uid, docHandle);
    return;
  }

  // Firestoreに無いがローカルにあるなら、それを紐付け（ポップアップ不要）
  if (localHandle){
    await safeSetUserDoc(user.uid, { handle: localHandle });
    await safeSetProfileDoc(user.uid, localHandle);
    return;
  }

  // 両方無い＝初回 → ポップアップ
  if (handlePrompted) return;
  handlePrompted = true;

  const def = normalizeHandle(user.displayName || "");
  while (true){
    const raw = prompt("初回ログイン：アカウント名(@)を入力してください（Gmailは表示に使いません）", def);
    if (raw === null) break;
    const h = normalizeHandle(raw);
    if (!h) { alert("空欄は不可です。"); continue; }
    prefs.handle = h;
    saveLocalPrefs(prefs);
    await safeSetUserDoc(user.uid, { handle: h });
    await safeSetProfileDoc(user.uid, h);
    break;
  }
}

/* ---------------- 認証 ---------------- */
async function initAuth(){
  let authGeneration=0;
  onAuthStateChanged(auth, async (user)=>{
    const generation=++authGeneration;
    const current=()=>generation===authGeneration && auth.currentUser?.uid===user?.uid;
    authReady=false;
    if(elSaveBtn)elSaveBtn.disabled=true;
    if(elLoginBtn)elLoginBtn.disabled=true;
    stopUserPlaysLiveSync();
    steamReplayMonitor?.accountChanged(null);
    userPlays=[];
    mySelected=[];
    resetRunState();
    clearFirestoreReadCache();
    replaySelectionCache.clear();
    prefsAccountUid=isCloudUser(user)?user.uid:"";
    triathlon?.changeAccount(prefsAccountUid);
    prefs=loadLocalPrefs(prefsAccountUid);
    handlePrompted=false;
    updateAuthBar(user);
    syncHandleToInput();
    renderAll();
    try{
      if(!user){
        try{await signInAnonymously(auth);}catch(e){console.error(e);}
        return;
      }
      if(isCloudUser(user)){
        const data=await safeGetUserDoc(user.uid);
        if(!current())return;
        await ensureHandleOnFirstLogin(user,data);
        if(!current())return;
        if(data?.prefs?.matchType && data?.prefs?.myPicksByMode){
          prefs.matchType=normalizeMatchType(data.prefs.matchType);
          prefs.myPicksByMode=normalizePicksByMode(data.prefs.myPicksByMode);
        }
        const data2=await safeGetUserDoc(user.uid);
        if(!current())return;
        if(normalizeHandle(data2?.handle))prefs.handle=normalizeHandle(data2.handle);
        saveLocalPrefs(prefs);
      }
      syncHandleToInput();
      updateAuthBar(user);
      matchType=normalizeMatchType(prefs.matchType);
      updateMatchUI();
      const names=prefs.myPicksByMode[matchType]||[];
      mySelected=names.map(n=>tarotData.find(t=>t.name===n)).filter(Boolean).slice(0,MAX_PICK);
      clampMyPickToMode();
      resetRunState();
      await refreshUserPlays();
      if(!current())return;
      authReady=true;
      triathlon?.changeAccount(prefsAccountUid);
      renderAll();
      if(isCloudUser(user)){
        startUserPlaysLiveSync(user.uid);
        persistMatchAndMyPicks();
        setupReplayMigrationTestControl();
        await steamReplayMonitor?.accountChanged(user.uid);
        if(current())repairExistingReplaySelections().catch(error=>console.warn("replay selection repair failed:",error));
      }
    }catch(error){
      console.error("account initialization failed:",error);
    }finally{
      if(current()){
        authReady=true;
        if(elSaveBtn)elSaveBtn.disabled=false;
        if(elLoginBtn)elLoginBtn.disabled=false;
        triathlon?.render();
      }
    }
  });
}
async function doLogin(){
  if(!authReady || elSaveBtn?.disabled)return;
  const provider=new GoogleAuthProvider();
  provider.setCustomParameters({prompt:"select_account"});
  if(elLoginBtn)elLoginBtn.disabled=true;
  try{
    await signInWithPopup(auth,provider);
  }catch(e){
    console.error(e);
  }finally{
    if(elLoginBtn && authReady)elLoginBtn.disabled=false;
  }
}

/* ---------------- 対戦形式 ---------------- */
function setMatchType(type){
  if(triathlon?.activeFormat())return;
  type = normalizeMatchType(type);
  if (type === matchType) return;

  persistMatchAndMyPicks();

  matchType = type;
  updateMatchUI();

  const names = prefs.myPicksByMode[matchType] || [];
  mySelected = names.map(n => tarotData.find(t => t.name === n)).filter(Boolean).slice(0, MAX_PICK);
  clampMyPickToMode();

  resetRunState();
  persistMatchAndMyPicks();

  renderAll();
}

/* ---------------- タロット一覧（左） ---------------- */
function renderTarotList(container, selectedArr, onToggle){
  if (!container) return;
  container.innerHTML = "";
  filteredTarots().forEach(t => {
    const img = document.createElement("img");
    applyTarotImage(img, t.img, activeTriathlonSeason());
    img.alt = displayName(t);
    img.dataset.tarotName=t.name;
    if(container===elMyTarotList&&triathlon?.completedNames().includes(t.name))img.classList.add("triathlon-cleared");
    if (findIndexByName(selectedArr, t.name) >= 0) img.classList.add("selected");
    img.addEventListener("click", () => onToggle(t));
    container.appendChild(img);
  });
}

/* ---------------- 選択枠（右） ---------------- */
function renderSelectedSlots(container, selectedArr, onRemoveAt, onSwapOrMove){
  if (!container) return;
  container.innerHTML = "";

  const count = selectedArr.length;
  container.classList.toggle("has-selection", count > 0);
  if (count === 0) return;

  const inner = document.createElement("div");
  inner.className = "selected-slots-inner";

  for (let i = 0; i < count; i++) {
    const slot = document.createElement("div");
    slot.className = "sel-slot";
    slot.dataset.index = String(i);

    if (count === 3 && i === 2) slot.classList.add("disabled");

    const tarot = selectedArr[i];
    const img = document.createElement("img");

    applyTarotImage(img, tarot.img, activeTriathlonSeason());
    img.alt = displayName(tarot);

    img.draggable = true;

    img.addEventListener("click", () => onRemoveAt(i));

    img.addEventListener("dragstart", (ev) => {
      ev.dataTransfer.setData("fromIndex", String(i));
      ev.dataTransfer.effectAllowed = "move";
    });

    slot.appendChild(img);

    slot.addEventListener("dragover", (e) => e.preventDefault());
    slot.addEventListener("drop", (e) => {
      e.preventDefault();
      const fromStr = e.dataTransfer.getData("fromIndex");
      if (!fromStr) return;
      const from = parseInt(fromStr, 10);
      const to = i;
      if (Number.isNaN(from) || Number.isNaN(to)) return;
      onSwapOrMove(from, to);
    });

    inner.appendChild(slot);
  }

  container.appendChild(inner);
}

/* ---------------- 選択ロジック ---------------- */
function togglePick(arr, tarot){
  const idx = findIndexByName(arr, tarot.name);
  if (idx >= 0) {
    arr.splice(idx, 1);
    return compact(arr);
  }
  const triFormat=triathlon?.activeFormat();
  if (arr.length >= (triFormat?.count||MAX_PICK)) return arr;
  if(triFormat&&arr.some(t=>tarotGroup(t)===tarotGroup(tarot)))return arr;
  arr.push(tarot);
  return arr;
}
function removeAt(arr, idx){
  arr.splice(idx, 1);
  return compact(arr);
}
function swapOrMove(arr, from, to){
  if (from === to) return arr;
  const a = arr[from] || null;
  const b = arr[to] || null;
  if (!a) return arr;
  arr[to] = a;
  arr[from] = b;
  return arr;
}

/* ---------------- カード一覧（自分の左2人だけ、各キャラは横一列） ---------------- */
function renderCards(){
  if (!elCardContainer) return;
  elCardContainer.innerHTML = "";

  const targets = mySelected.slice(0, 2);
  targets.forEach(tarot => {
    const row = document.createElement("div");
    row.className = "card-row";

    const normals = (tarot.cards || []).filter(p => !p.includes("_s_"));
    const trumps  = (tarot.cards || []).filter(p =>  p.includes("_s_"));

    [...normals, ...trumps].forEach(cardPath => {
      const img = document.createElement("img");
      applyCardImage(img, cardPath, activeTriathlonSeason());
      img.alt = cardPath;

      if (deckSlots.includes(cardPath)) img.classList.add("in-deck");

      img.addEventListener("click", () => {
        deckDisplaySeason = activeTriathlonSeason();
        if (elCardPreview){
          applyCardImage(elCardPreview, cardPath, activeTriathlonSeason());
          elCardPreview.alt = cardPath;
          elCardPreview.style.background = "#fff";
        }

        if (deckSlots.includes(cardPath)) removeCardFromDeck(cardPath);
        else addCardToDeck(cardPath);

        renderDeck();
        renderCards();
      });

      row.appendChild(img);
    });

    elCardContainer.appendChild(row);
  });
}

/* ---------------- デッキ ---------------- */
function renderOpponentCards(){
  if (!elOppCardContainer) return;
  elOppCardContainer.innerHTML = "";
  const targets = oppSelected.slice(0, 2);
  targets.forEach(tarot => {
    const row = document.createElement("div");
    row.className = "card-row";
    const normals = (tarot.cards || []).filter(p => !p.includes("_s_"));
    const trumps = (tarot.cards || []).filter(p => p.includes("_s_"));
    [...normals, ...trumps].forEach(cardPath => {
      const img = document.createElement("img");
      applyCardImage(img, cardPath, activeTriathlonSeason());
      img.alt = cardPath;
      if (oppDeckSlots.includes(cardPath)) img.classList.add("in-deck");
      img.addEventListener("click", () => {
        if (oppDeckSlots.includes(cardPath)) removeCardFromOpponentDeck(cardPath);
        else addCardToOpponentDeck(cardPath);
        renderOpponentDeck();
        renderOpponentCards();
      });
      row.appendChild(img);
    });
    elOppCardContainer.appendChild(row);
  });
}
function setupOpponentDeck(){
  if (!elOppDeck) return;
  elOppDeck.innerHTML = "";
  for (let i=0;i<10;i++){
    const slot=document.createElement("div");
    slot.className="deck-slot";
    slot.dataset.index=String(i);
    slot.addEventListener("dragover", e=>e.preventDefault());
    slot.addEventListener("drop", e=>{
      e.preventDefault();
      const from=parseInt(e.dataTransfer.getData("oppFromIndex"),10);
      if (Number.isNaN(from)) return;
      const fromIsTrump=from>=7, toIsTrump=i>=7;
      if (fromIsTrump!==toIsTrump) return;
      const tmp=oppDeckSlots[i]; oppDeckSlots[i]=oppDeckSlots[from]; oppDeckSlots[from]=tmp;
      renderOpponentDeck(); renderOpponentCards();
    });
    elOppDeck.appendChild(slot);
  }
  renderOpponentDeck();
}
function renderOpponentDeck(){
  if (!elOppDeck) return;
  const slots=elOppDeck.querySelectorAll(".deck-slot");
  slots.forEach((slotEl,i)=>{
    slotEl.innerHTML="";
    const cardPath=oppDeckSlots[i];
    if(!cardPath) return;
    const img=document.createElement("img");
    applyCardImage(img, cardPath, deckDisplaySeason);
    img.alt=cardPath;
    img.draggable=true;
    img.addEventListener("click",()=>{ removeCardFromOpponentDeck(cardPath); renderOpponentDeck(); renderOpponentCards(); });
    img.addEventListener("dragstart",ev=>{ ev.dataTransfer.setData("oppFromIndex",String(i)); ev.dataTransfer.effectAllowed="move"; });
    slotEl.appendChild(img);
  });
}
function addCardToOpponentDeck(cardPath){
  if (oppDeckSlots.includes(cardPath)) return;
  const trump=isTrumpCard(cardPath);
  const start=trump?7:0, end=trump?9:6;
  for(let i=start;i<=end;i++){ if(!oppDeckSlots[i]){ oppDeckSlots[i]=cardPath; return; } }
}
function removeCardFromOpponentDeck(cardPath){
  const i=oppDeckSlots.indexOf(cardPath);
  if(i>=0) oppDeckSlots[i]=null;
}
function renderOpponentDeckEditor(){
  renderOpponentCards();
  renderOpponentDeck();
}

function setupDeck(){
  if (!elDeck) return;
  elDeck.innerHTML = "";
  for (let i = 0; i < 10; i++) {
    const slot = document.createElement("div");
    slot.className = "deck-slot";
    slot.dataset.index = String(i);

    slot.addEventListener("dragover", (e) => e.preventDefault());
    slot.addEventListener("drop", (e) => {
      e.preventDefault();
      const fromStr = e.dataTransfer.getData("fromIndex");
      if (!fromStr) return;
      const from = parseInt(fromStr, 10);
      const to = i;
      if (Number.isNaN(from) || Number.isNaN(to)) return;

      const fromIsTrump = from >= 7;
      const toIsTrump = to >= 7;
      if (fromIsTrump !== toIsTrump) return;

      const tmp = deckSlots[to];
      deckSlots[to] = deckSlots[from];
      deckSlots[from] = tmp;

      renderDeck();
      renderCards();
    });

    elDeck.appendChild(slot);
  }
  renderDeck();
}
function renderDeck(){
  if (!elDeck) return;
  const slots = elDeck.querySelectorAll(".deck-slot");
  slots.forEach((slotEl, i) => {
    slotEl.innerHTML = "";
    const cardPath = deckSlots[i];
    if (!cardPath) return;

    const img = document.createElement("img");
    applyCardImage(img, cardPath, deckDisplaySeason);
    img.alt = cardPath;
    img.draggable = true;

    img.addEventListener("click", () => {
      removeCardFromDeck(cardPath);
      renderDeck();
      renderCards();
    });

    img.addEventListener("dragstart", (ev) => {
      ev.dataTransfer.setData("fromIndex", String(i));
      ev.dataTransfer.effectAllowed = "move";
    });

    slotEl.appendChild(img);
  });
}
function isTrumpCard(cardPath){
  return String(cardPath).includes("_s_");
}
function addCardToDeck(cardPath){
  if (deckSlots.includes(cardPath)) return;

  const trump = isTrumpCard(cardPath);
  if (trump) {
    for (let i = 7; i <= 9; i++) {
      if (!deckSlots[i]) { deckSlots[i] = cardPath; return; }
    }
  } else {
    for (let i = 0; i <= 6; i++) {
      if (!deckSlots[i]) { deckSlots[i] = cardPath; return; }
    }
  }
}
function removeCardFromDeck(cardPath){
  for (let i = 0; i < deckSlots.length; i++) {
    if (deckSlots[i] === cardPath) { deckSlots[i] = null; break; }
  }
}

/* 再配置 */
function parseCardKey(cardPath){
  const s = String(cardPath);
  const mChar = s.match(/na_(\d+)_/);
  const charNo = mChar ? parseInt(mChar[1], 10) : 999;

  const mType = s.match(/_(n|s)_([0-9]+)/);
  const type = mType ? mType[1] : "n";
  const num = mType ? parseInt(mType[2], 10) : 999;

  const typeOrder = (type === "n") ? 0 : 1;
  return [charNo, typeOrder, num];
}
function deckRearrange(){
  const normals = [];
  const trumps = [];
  for (let i = 0; i < 10; i++) {
    const p = deckSlots[i];
    if (!p) continue;
    (isTrumpCard(p) ? trumps : normals).push(p);
  }
  normals.sort((a,b)=>{
    const ka=parseCardKey(a), kb=parseCardKey(b);
    for (let i=0;i<3;i++){ if (ka[i]!==kb[i]) return ka[i]-kb[i]; }
    return 0;
  });
  trumps.sort((a,b)=>{
    const ka=parseCardKey(a), kb=parseCardKey(b);
    for (let i=0;i<3;i++){ if (ka[i]!==kb[i]) return ka[i]-kb[i]; }
    return 0;
  });

  deckSlots.fill(null);
  for (let i = 0; i < 7; i++) deckSlots[i] = normals[i] || null;
  for (let i = 0; i < 3; i++) deckSlots[7+i] = trumps[i] || null;

  renderDeck();
  renderCards();
}
function deckReset(){
  deckSlots.fill(null);
  renderDeck();
  renderCards();
}

/* ---------------- PNG出力 ---------------- */
function safeFilename(s){
  const name = (s || "").trim() || "deck";
  return name.replace(/[\\\/:*?"<>|]/g, "_").slice(0, 60);
}
function loadImg(src){
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("image load failed: " + src));
    im.src = src;
  });
}
function loadCardImage(cardPath, season=CURRENT_SEASON){
  return loadAssetImageFallback(cardPath, season, ASSET_IMAGE_CONFIG, loadImg);
}
async function exportDeckPng(){
  try{
    const cols = 5, rows = 2;

    const slotW = 240;
    const slotH = 336;

    const gap = 12;
    const pad = 18;
    const scale = 2;

    const w = pad * 2 + cols * slotW + (cols - 1) * gap;
    const h = pad * 2 + rows * slotH + (rows - 1) * gap;

    const canvas = document.createElement("canvas");
    canvas.width  = Math.floor(w * scale);
    canvas.height = Math.floor(h * scale);

    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++){
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = pad + c * (slotW + gap);
      const y = pad + r * (slotH + gap);
      ctx.strokeRect(x, y, slotW, slotH);
    }

    const tasks = [];
    for (let i = 0; i < 10; i++){
      const p = deckSlots[i];
      if (!p) continue;
      tasks.push(loadCardImage(p, deckDisplaySeason).then(img => ({ i, img })).catch(() => null));
    }
    const loaded = (await Promise.all(tasks)).filter(Boolean);

    for (const it of loaded){
      const i = it.i;
      const img = it.img;

      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = pad + c * (slotW + gap);
      const y = pad + r * (slotH + gap);

      const s = Math.min(slotW / img.width, slotH / img.height);
      const dw = img.width * s;
      const dh = img.height * s;
      const dx = x + (slotW - dw) / 2;
      const dy = y + (slotH - dh) / 2;

      ctx.drawImage(img, dx, dy, dw, dh);
    }

    const dn = safeFilename(elDeckName?.value);
    const stamp = new Date();
    const y = stamp.getFullYear();
    const mo = String(stamp.getMonth() + 1).padStart(2, "0");
    const da = String(stamp.getDate()).padStart(2, "0");
    const hh = String(stamp.getHours()).padStart(2, "0");
    const mm = String(stamp.getMinutes()).padStart(2, "0");
    const ss = String(stamp.getSeconds()).padStart(2, "0");

    const a = document.createElement("a");
    a.download = `${dn}_${y}${mo}${da}_${hh}${mm}${ss}.png`;
    a.href = canvas.toDataURL("image/png");
    a.click();
  }catch(e){
    console.error(e);
    alert("PNG出力に失敗しました（画像パス/配置を確認してください）");
  }
}

/* ---------------- IDマップ ---------------- */
function buildIdMaps(){
  tarotIndexByName = new Map();
  tarotData.forEach((t, idx) => tarotIndexByName.set(t.name, idx));

  const all = [];
  tarotData.forEach(t => (t.cards || []).forEach(p => all.push(p)));

  const uniq = [];
  const seen = new Set();
  for (const p of all) {
    if (seen.has(p)) continue;
    seen.add(p);
    uniq.push(p);
  }

  cardIdByPath = new Map();
  cardPathById = uniq.slice();
  uniq.forEach((p, i) => cardIdByPath.set(p, i));
}

/* ---------------- 勝敗他トグル ---------------- */
function setRecordKind(kind){
  recordKind = kind;
  if (!elResultToggle) return;
  const btns = [...elResultToggle.querySelectorAll("button[data-result]")];
  btns.forEach(b => b.classList.toggle("active", b.dataset.result === kind));
}

/* ---------------- 保存（履歴にも使う） ---------------- */
function matchTypeId(type){
  type = normalizeMatchType(type);
  if (type === "origin") return 0;
  if (type === "complete") return 1;
  return 2;
}
function matchTypeFromId(num){
  if (num === 0) return "origin";
  if (num === 1) return "complete";
  return "classic";
}
function resultTypeId(kind){
  if (kind === "win") return 0;
  if (kind === "loss") return 1;
  return 2;
}
function resultKindFromId(num){
  if (num === 0) return "win";
  if (num === 1) return "loss";
  return "other";
}
function resultLabel(num){
  if (num === 0) return "勝";
  if (num === 1) return "敗";
  return "他";
}

/* ---------------- 履歴ホバー/編集：適用 ---------------- */
function snapshotLeft(){
  return {
    deckName: elDeckName ? elDeckName.value : "",
    memo: elMemo ? elMemo.value : "",
    deckSlots: deckSlots.slice(),
    deckDisplaySeason,
    previewSrc: elCardPreview ? elCardPreview.src : "",
    previewAlt: elCardPreview ? elCardPreview.alt : "",
    previewBg: elCardPreview ? elCardPreview.style.background : "transparent"
  };
}
function restoreLeft(s){
  if (!s) return;
  if (elDeckName) elDeckName.value = s.deckName || "";
  if (elMemo) elMemo.value = s.memo || "";
  for (let i=0;i<10;i++) deckSlots[i] = s.deckSlots[i] || null;
  deckDisplaySeason = normalizeSeason(s.deckDisplaySeason || CURRENT_SEASON);
  if (elCardPreview){
    elCardPreview.src = s.previewSrc || "";
    elCardPreview.alt = s.previewAlt || "";
    elCardPreview.style.background = s.previewBg || "transparent";
  }
}
function applyDeckFromStoredPlay(play){
  deckSlots.fill(null);
  const arr = storedCardPaths(play);
  for (let i=0;i<10;i++){
    deckSlots[i] = arr[i] || null;
  }
}
function startHover(play){
  if (editingPlayId) return;
  if (!play) return;
  if (!hoverSnapshot) hoverSnapshot = snapshotLeft();

  deckDisplaySeason = normalizeSeason(play.season);
  if (elDeckName) elDeckName.value = play.deckName || "";
  if (elMemo) elMemo.value = play.memo || "";
  applyDeckFromStoredPlay(play);

  renderDeck();
  renderCards();
}
function endHover(){
  if (editingPlayId) return;
  if (!hoverSnapshot) return;

  restoreLeft(hoverSnapshot);
  hoverSnapshot = null;

  renderDeck();
  renderCards();
}
function beginEdit(play){
  if(triathlon?.activeFormat()){alert("履歴を編集するにはトライアスロンをオフにしてください。");return;}
  if (!authReady || !canModifyPlay(play,auth.currentUser)) return;
  hoverSnapshot = null;
  editingPlayId = play.id;
  editingPlaySeason = normalizeSeason(play.season);
  deckDisplaySeason = editingPlaySeason;

  matchType = matchTypeFromId(play.matchTypeNum);
  updateMatchUI();

  setRecordKind(resultKindFromId(play.resultTypeNum));

  mySelected = storedTarots(play, "myTarotNames", "myTarotIdx");
  oppSelected = storedTarots(play, "oppTarotNames", "oppTarotIdx");
  adoptImportedMatchType([...mySelected,...oppSelected]);

  clampMyPickToMode();
  clampOppPickToMode();

  if (elDeckName) elDeckName.value = play.deckName || "";
  if (elMemo) elMemo.value = play.memo || "";
  if (elReplayFile) elReplayFile.value = "";
  pendingReplaySelectionMeta = (
    Array.isArray(play.mySelectedTarotNames) && play.mySelectedTarotNames.length
    && Array.isArray(play.oppSelectedTarotNames) && play.oppSelectedTarotNames.length
  ) ? replaySelectionMeta(play) : null;
  pendingReplayTimeMs = Number(play.replayTimeMs)>0 ? Number(play.replayTimeMs) : null;
  applyDeckFromStoredPlay(play);
  fillSlotsFromPaths(oppDeckSlots, play.oppCardPaths || [], play.oppCardIds, editingPlaySeason);

  if (elCardPreview){
    elCardPreview.src = "";
    elCardPreview.alt = "";
    elCardPreview.style.background = "transparent";
  }

  persistMatchAndMyPicks();
  renderAll();
}


let steamReplayMonitor=null;
async function saveDetectedSteamReplay(file,uid,isActive){
  const check=()=>{
    if(!isActive()||!isCloudUser(auth.currentUser)||auth.currentUser.uid!==uid)
      throw new Error("自動保存が停止されました。");
  };
  check();
  const prepared=await prepareReplayFile(file,true);
  if(!completedReply(prepared.data))throw new Error("対戦終了を確認できないリプレイです。");
  const selectedFormat=triathlon?.activeFormat();
  let imported=extractReplayFormData(prepared.data,triathlonCatalog(selectedFormat),{legacy:selectedFormat?.season==="10-2"});
  const replayTime=replayTimestampMs(prepared.data);
  const triAttempt=replayTime&&replayFitsTriathlon(imported,prepared.data,selectedFormat)?triathlon.capture({candidates:imported.myTarotNames,adopted:imported.mySelectedTarotNames,kind:imported.resultKind,season:selectedFormat.season,pool:selectedFormat.pool,timeMs:replayTime}):null;
  const triFormat=triAttempt?selectedFormat:null;
  if(selectedFormat&&!triFormat)imported=extractReplayFormData(prepared.data,tarotData);
  const type=triFormat?.pool||inferImportedMatchType(matchType,[...imported.myTarotNames,...imported.oppTarotNames],
    REPLAY_TAROT_NAMES,tarotData.filter(isReplayOriginTarot).map(t=>t.name));
  const payload=buildAutoReplayPayload(imported,{
    season:triFormat?.season||CURRENT_SEASON,matchType:matchTypeId(type),resultType:resultTypeId(imported.resultKind),
    replayTimeMs:replayTimestampMs(prepared.data),tarotIndexByName,cardIdByPath
  });
  // The source hash, not a mutable filename or timestamp, identifies an automatic import.
  const rawHash=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
  const hash=[...new Uint8Array(rawHash)].map(b=>b.toString(16).padStart(2,"0")).join("");
  const target=doc(db,"decks","steam_"+uid+"_"+hash);
  check();
  const duplicates=await getDocs(query(collection(db,"decks"),where("ownerUid","==",uid),
    where("replayTimeMs","==",payload.replayTimeMs)));
  if(duplicates.docs.some(s=>s.id!==target.id && sameReplayRecord(s.data(),payload)))return;
  check();
  const createdAtMs=Date.now();
  const state=await runTransaction(db,async tx=>{
    check();
    const snap=await tx.get(target);
    if(snap.exists()){
      const d=snap.data();
      if(d.ownerUid!==uid)throw new Error("リプレイの所有者が一致しません。");
      if(d.replayPath||Number(d.replayChunkCount)>0)return "done";
      // Resume an interrupted automatic save, but never overwrite its existing deck/memo.
      return "resume";
    }
    tx.set(target,{...payload,ownerUid:uid,likeCount:0,
      createdAt:serverTimestamp(),createdAtMs,updatedAt:serverTimestamp(),updatedAtMs:createdAtMs});
    return "created";
  });
  if(state==="done")return;
  let meta=null,committed=false;
  try{
    check();
    meta=await uploadReplayToFirestore(target.id,file,prepared,uid);
    check();
    await runTransaction(db,async tx=>{
      check();
      const snap=await tx.get(target);
      if(!snap.exists()||snap.data().ownerUid!==uid)throw new Error("保存先を確認できません。");
      if(snap.data().replayPath||Number(snap.data().replayChunkCount)>0)
        throw new Error("リプレイが既に保存されています。");
      tx.update(target,{...meta,updatedAt:serverTimestamp(),updatedAtMs:Date.now()});
    });
    committed=true;
  }catch(error){
    if(!committed&&isCloudUser(auth.currentUser)&&auth.currentUser.uid===uid){
      if(meta)await deleteReplayChunkSet(target.id,meta.replayStorage,meta.replayChunkCount);
      if(state==="created"){
        try{
          await runTransaction(db,async tx=>{
            const snap=await tx.get(target),d=snap.data();
            if(snap.exists()&&d.ownerUid===uid&&!d.replayPath&&!Number(d.replayChunkCount)
              &&d.updatedAtMs===createdAtMs&&d.createdAtMs===createdAtMs)tx.delete(target);
          });
        }catch(cleanupError){console.warn("automatic replay cleanup:",cleanupError);}
      }
    }
    throw error;
  }
  if(committed)triathlon?.record(triAttempt,target.id);
}
function setupSteamReplayMonitor(){
  const button=document.getElementById("steamLinkBtn");
  if(!button)return;
  steamReplayMonitor=createSteamReplayMonitor({
    button,
    downloadBridge:()=>{
      const link=document.createElement("a");
      link.href=new URL("./steam-replay-folder-bridge.bat?v=20261130-steam-link-02",window.location.href).href;
      link.download="Furuyoni_SteamReplayBridge.bat";
      document.body.appendChild(link);link.click();link.remove();
    },
    getUid:()=>isCloudUser(auth.currentUser)?auth.currentUser.uid:null,
    getTriathlonEnabled:()=>!!triathlon?.isEnabled(),
    save:saveDetectedSteamReplay,
    afterSave:async()=>{
      clearFirestoreReadCache();
      await refreshUserPlays();
      renderRightStatsAndHistory();
    }
  });
}

/* ---------------- 保存（匿名はローカル、ログイン時はFirestore） ---------------- */
async function saveDeck(){
  if (!authReady || elSaveBtn?.disabled) return;
  if (editingPlayId && !canModifyPlay(userPlays.find(p=>p.id===editingPlayId),auth.currentUser)) return;
  if (elSaveBtn) elSaveBtn.disabled = true;
  setSaveStatus("保存中…");
  let replayFile = null;
  try {
    replayFile = validateReplayFile(elReplayFile?.files?.[0] || null);
  } catch (e) {
    console.error(e);
    setSaveStatus("保存失敗","error");
    alert(e?.message||String(e));
    if (elSaveBtn) elSaveBtn.disabled = false;
    return;
  }

  const deckName = (elDeckName ? elDeckName.value : "").trim();
  const memo = (elMemo ? elMemo.value : "").trim();
  const season = editingPlayId ? normalizeSeason(editingPlaySeason || CURRENT_SEASON) : activeTriathlonSeason();

  const cardIds = deckSlots.map(p => {
    if (!p) return -1;
    const id = cardIdByPath.get(p);
    return (typeof id === "number") ? id : -1;
  });
  const cardPaths = deckSlots.map(path => path || "");
  const oppCardIds = oppDeckSlots.map(p => {
    if (!p) return -1;
    const id = cardIdByPath.get(p);
    return (typeof id === "number") ? id : -1;
  });
  const oppCardPaths = oppDeckSlots.map(path => path || "");

  const myTarotIdx = mySelected.map(t => tarotIndexByName.get(t.name)).filter(n => typeof n === "number");
  const oppTarotIdx = oppSelected.map(t => tarotIndexByName.get(t.name)).filter(n => typeof n === "number");
  const myTarotNames = mySelected.map(t => t.name);
  const oppTarotNames = oppSelected.map(t => t.name);

  const triFormat=triathlon?.activeFormat();
  const actualNames=pendingReplaySelectionMeta?.mySelectedTarotNames;
  const sameCandidates=!pendingReplaySelectionMeta||JSON.stringify([...pendingReplaySelectionMeta.myTarotNames].sort())===JSON.stringify([...myTarotNames].sort());
  const adopted=Array.isArray(actualNames)?actualNames:myTarotNames.slice(0,2);
  const triAttempt=!editingPlayId&&triFormat&&sameCandidates&&validTriathlonNames(myTarotNames,triFormat)?triathlon.capture({candidates:myTarotNames,adopted,kind:recordKind,season,pool:matchType,timeMs:pendingReplayTimeMs}):null;
  if(triFormat&&!editingPlayId&&!triAttempt){
    setSaveStatus("トライアスロンの選択・日時を確認してください","error");
    if(elSaveBtn)elSaveBtn.disabled=false;
    alert("フォーマット、採用2柱、対戦日時を確認してください。過去の対戦はトライアスロンをオフにして保存できます。");
    return;
  }
  const replaySelectionPayload = pendingReplaySelectionMeta ? {
    mySelectedTarotNames: pendingReplaySelectionMeta.mySelectedTarotNames.slice(),
    oppSelectedTarotNames: pendingReplaySelectionMeta.oppSelectedTarotNames.slice()
  } : triAttempt ? {mySelectedTarotNames:adopted.slice(),oppSelectedTarotNames:oppTarotNames.slice(0,2)} : {};
  const replayTimePayload = Number(pendingReplayTimeMs)>0 ? { replayTimeMs:Number(pendingReplayTimeMs) } : {};

  const basePayload = {
    matchType: matchTypeId(matchType),
    resultType: resultTypeId(recordKind),
    season,
    deckName,
    memo,
    ownerHandle: normalizeHandle(prefs.handle),
    myTarotIdx,
    oppTarotIdx,
    myTarotNames,
    oppTarotNames,
    ...replaySelectionPayload,
    ...replayTimePayload,
    cardIds,
    cardPaths,
    oppCardIds,
    oppCardPaths,
    updatedAtMs: Date.now()
  };

  const u = auth.currentUser;

  // 匿名（未ログイン扱い）ならローカル保存
  if (!isCloudUser(u)){
    try {
      const nowMs = Date.now();
      let triLocalId=null;
      if (editingPlayId){
        const i = userPlays.findIndex(p => p.id === editingPlayId);
        if (i >= 0){
          userPlays[i] = { ...userPlays[i], ...basePayload };
        }
        clearEditingState();
        renderDeck();
        renderCards();
      } else {
        triLocalId=makeLocalId();
        userPlays.unshift({
          id: triLocalId,
          createdAtMs: nowMs,
          matchTypeNum: basePayload.matchType,
          resultTypeNum: basePayload.resultType,
          season,
          myTarotIdx,
          oppTarotIdx,
          myTarotNames,
          oppTarotNames,
          ...replaySelectionPayload,
          ...replayTimePayload,
          deckName,
          memo,
          cardIds,
          cardPaths,
          oppCardIds,
          oppCardPaths
        });
      }
      if (!saveLocalPlays(userPlays)) {
        return;
      }
      if(triLocalId)triathlon?.record(triAttempt,triLocalId);
      renderRightStatsAndHistory();
      setSaveStatus("保存しました","ok");
    } finally {
      if (elSaveBtn) elSaveBtn.disabled = false;
    }
    return;
  }

  // ログイン済みはFirestore
  const cloudPayload = {
    matchType: basePayload.matchType,
    resultType: basePayload.resultType,
    season,
    deckName,
    memo,
    myTarotIdx,
    oppTarotIdx,
    myTarotNames,
    oppTarotNames,
    ...replaySelectionPayload,
    ...replayTimePayload,
    cardIds,
    cardPaths,
    oppCardIds,
    oppCardPaths,
    updatedAt: serverTimestamp(),
    updatedAtMs: Date.now()
  };

  try {
    if (editingPlayId) {
      const targetId = editingPlayId;
      if (replayFile) {
        const replayWrite = await saveReplayForDeck(targetId, replayFile);
        try{
          try{
            await updateDoc(doc(db, "decks", targetId), {
              ...cloudPayload,
              ...replayWrite.meta,
              updatedAt: serverTimestamp(),
              updatedAtMs: Date.now()
            });
          }catch(error){
            throw replaySaveStageError("既存記録のリプレイ情報更新",error);
          }
          await replayWrite.commitCleanup();
        }catch(error){
          await replayWrite.rollbackCleanup();
          throw error;
        }
      } else {
        await updateDoc(doc(db, "decks", targetId), cloudPayload);
      }
      clearEditingState();
      renderDeck();
      renderCards();
    } else {
      let savedRef;
      try{
        savedRef = await addDoc(collection(db, "decks"), {
          ...cloudPayload,
          ownerUid: u.uid,
          createdAt: serverTimestamp(),
          createdAtMs: Date.now(),
          likeCount: 0
        });
      }catch(error){
        throw replaySaveStageError("対戦記録本体の作成",error);
      }
      if (replayFile) {
        try {
          const replayWrite = await saveReplayForDeck(savedRef.id, replayFile);
          try{
            try{
              await updateDoc(savedRef, {
                ...replayWrite.meta,
                updatedAt: serverTimestamp(),
                updatedAtMs: Date.now()
              });
            }catch(error){
              throw replaySaveStageError("新規記録のリプレイ情報確定",error);
            }
            await replayWrite.commitCleanup();
          }catch(error){
            await replayWrite.rollbackCleanup();
            throw error;
          }
        } catch (replayError) {
          console.error("replay upload failed:", replayError);
          try { await deleteDoc(savedRef); } catch(deleteError){ console.error(deleteError); }
          throw replayError;
        }
      }
      triathlon?.record(triAttempt,savedRef.id);
      clearReplaySelection();
    }
  } catch (e) {
    console.error(e);
    setSaveStatus("保存失敗","error");
    alert(`保存に失敗しました。\n${e?.message||String(e)}`);
    if (elSaveBtn) elSaveBtn.disabled = false;
    return;
  }

  clearFirestoreReadCache();
  await refreshUserPlays();
  renderRightStatsAndHistory();
  setSaveStatus("保存しました","ok");
  if (elSaveBtn) elSaveBtn.disabled = false;
}

/* ---------------- 履歴の取得（doc id も保持） ---------------- */
function rowFromDeckDoc(docSnap){
  const d = docSnap.data();
  const mt = typeof d.matchType === "number" ? d.matchType : null;
  const rt = typeof d.resultType === "number" ? d.resultType : null;
  const season = typeof d.season === "string" ? d.season : "";

  let ms = 0;
  if (typeof d.createdAtMs === "number") ms = d.createdAtMs;
  else if (d.createdAt && typeof d.createdAt.toMillis === "function") ms = d.createdAt.toMillis();

  return {
    id: docSnap.id,
    ownerUid: typeof d.ownerUid === "string" ? d.ownerUid : "",
    ownerHandle: typeof d.ownerHandle === "string" ? d.ownerHandle : "",
    createdAtMs: ms,
    matchTypeNum: mt,
    resultTypeNum: rt,
    season,
    myTarotIdx: Array.isArray(d.myTarotIdx) ? d.myTarotIdx : [],
    oppTarotIdx: Array.isArray(d.oppTarotIdx) ? d.oppTarotIdx : [],
    myTarotNames: Array.isArray(d.myTarotNames) ? d.myTarotNames : null,
    oppTarotNames: Array.isArray(d.oppTarotNames) ? d.oppTarotNames : null,
    mySelectedTarotNames: Array.isArray(d.mySelectedTarotNames) ? d.mySelectedTarotNames : null,
    oppSelectedTarotNames: Array.isArray(d.oppSelectedTarotNames) ? d.oppSelectedTarotNames : null,
    deckName: typeof d.deckName === "string" ? d.deckName : "",
    memo: typeof d.memo === "string" ? d.memo : "",
    cardIds: Array.isArray(d.cardIds) ? d.cardIds.map(n => (typeof n==="number"? n : -1)) : Array(10).fill(-1),
    cardPaths: Array.isArray(d.cardPaths) ? d.cardPaths.map(path => typeof path === "string" ? path : "") : null,
    oppCardIds: Array.isArray(d.oppCardIds) ? d.oppCardIds.map(n => (typeof n==="number"? n : -1)) : Array(10).fill(-1),
    oppCardPaths: Array.isArray(d.oppCardPaths) ? d.oppCardPaths.map(path => typeof path === "string" ? path : "") : null,
    replayStorage: typeof d.replayStorage === "string" ? d.replayStorage : "",
    replayPath: typeof d.replayPath === "string" ? d.replayPath : "",
    replayName: typeof d.replayName === "string" ? d.replayName : "",
    replaySize: typeof d.replaySize === "number" ? d.replaySize : 0,
    replayVersion: typeof d.replayVersion === "number" ? d.replayVersion : 0,
    replayChunkCount: typeof d.replayChunkCount === "number" ? d.replayChunkCount : 0,
    replayTimeMs: typeof d.replayTimeMs === "number" ? d.replayTimeMs : 0
  };
}

function deckRowsFromSnapshot(snapshot){
  const rows = [];
  snapshot.forEach(docSnap => rows.push(rowFromDeckDoc(docSnap)));
  return rows;
}

function sortHistoryRowsDesc(rows){
  return rows.sort((a,b) => historyTimeMs(b)-historyTimeMs(a));
}

function cloneHistoryRows(rows){
  return rows.map(row => ({
    ...row,
    myTarotIdx: Array.isArray(row.myTarotIdx) ? row.myTarotIdx.slice() : [],
    oppTarotIdx: Array.isArray(row.oppTarotIdx) ? row.oppTarotIdx.slice() : [],
    myTarotNames: Array.isArray(row.myTarotNames) ? row.myTarotNames.slice() : row.myTarotNames,
    oppTarotNames: Array.isArray(row.oppTarotNames) ? row.oppTarotNames.slice() : row.oppTarotNames,
    mySelectedTarotNames: Array.isArray(row.mySelectedTarotNames) ? row.mySelectedTarotNames.slice() : row.mySelectedTarotNames,
    oppSelectedTarotNames: Array.isArray(row.oppSelectedTarotNames) ? row.oppSelectedTarotNames.slice() : row.oppSelectedTarotNames,
    cardIds: Array.isArray(row.cardIds) ? row.cardIds.slice() : Array(10).fill(-1),
    cardPaths: Array.isArray(row.cardPaths) ? row.cardPaths.slice() : row.cardPaths,
    oppCardIds: Array.isArray(row.oppCardIds) ? row.oppCardIds.slice() : Array(10).fill(-1),
    oppCardPaths: Array.isArray(row.oppCardPaths) ? row.oppCardPaths.slice() : row.oppCardPaths,
    replayTimeMs: Number(row.replayTimeMs)||0
  }));
}

async function cachedFirestoreRead(key, loader, cloneValue = value => value){
  const cached = firestoreReadCache.get(key);
  if (cached && Date.now() - cached.savedAt < FIRESTORE_READ_CACHE_TTL_MS){
    return cloneValue(cached.value);
  }
  const value = await loader();
  firestoreReadCache.set(key, { savedAt: Date.now(), value: cloneValue(value) });
  return cloneValue(value);
}

function clearFirestoreReadCache(){
  firestoreReadCache.clear();
}

function isMissingFirestoreIndexError(error){
  const code = error?.code || "";
  const message = String(error?.message || error || "");
  return code === "failed-precondition" && message.toLowerCase().includes("index");
}

async function fetchDeckRowsByOwnerUid(uid){
  if (!uid) return [];
  return cachedFirestoreRead(`deckRows:${uid}`, async () => {
    try{
      const qy = query(collection(db, "decks"), where("ownerUid", "==", uid), orderBy("createdAtMs", "desc"), limit(HISTORY_FETCH_LIMIT));
      const snap = await getDocs(qy);
      return deckRowsFromSnapshot(snap);
    }catch(e){
      if (!isMissingFirestoreIndexError(e)) throw e;
      console.warn("owner history read fallback:", e?.code || e);
      const fallbackQy = query(collection(db, "decks"), where("ownerUid", "==", uid), limit(HISTORY_FETCH_LIMIT));
      const snap = await getDocs(fallbackQy);
      return sortHistoryRowsDesc(deckRowsFromSnapshot(snap));
    }
  }, cloneHistoryRows);
}
async function fetchDeckRowsByOwnerHandles(handles){
  if (!handles.length) return [];
  return cachedFirestoreRead(`deckRowsByOwnerHandle:${handles.join("|")}`, async () => {
    try{
      const qy = query(collection(db, "decks"), where("ownerHandle", "in", handles), orderBy("createdAtMs", "desc"), limit(HISTORY_FETCH_LIMIT));
      const snap = await getDocs(qy);
      return deckRowsFromSnapshot(snap);
    }catch(e){
      if (!isMissingFirestoreIndexError(e)) throw e;
      console.warn("handle history read fallback:", e?.code || e);
      const fallbackQy = query(collection(db, "decks"), where("ownerHandle", "in", handles), limit(HISTORY_FETCH_LIMIT));
      const snap = await getDocs(fallbackQy);
      return sortHistoryRowsDesc(deckRowsFromSnapshot(snap));
    }
  }, cloneHistoryRows);
}
function autoReplayHandleCandidates(){
  const h = normalizeHandle(prefs.handle);
  if (!h) return [];
  const base = h.replace(/\(steam\)$/i, "");
  return Array.from(new Set([h, `${base}(steam)`].filter(Boolean)));
}
async function fetchAutoReplayOwnerUids(){
  const handles = autoReplayHandleCandidates();
  if (handles.length === 0) return [];
  return cachedFirestoreRead(`autoReplayOwnerUids:${handles.join("|")}`, async () => {
    const qy = query(collection(db, "profiles"), where("handle", "in", handles), limit(20));
    const snap = await getDocs(qy);
    const uids = [];
    snap.forEach(docSnap => {
      const h = normalizeHandle(docSnap.data()?.handle);
      if (handles.includes(h)) uids.push(docSnap.id);
    });
    return Array.from(new Set(uids));
  }, value => value.slice());
}
async function fetchAutoReplayRows(excludeUid=""){
  const handles = autoReplayHandleCandidates();
  const byId = new Map();
  const addRows = sourceRows => {
    for (const row of sourceRows){
      if (excludeUid && row.ownerUid === excludeUid) continue;
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
  };
  try{
    addRows(await fetchDeckRowsByOwnerHandles(handles));
    const uids = await fetchAutoReplayOwnerUids();
    for (const uid of uids){
      if (excludeUid && uid === excludeUid) continue;
      addRows(await fetchDeckRowsByOwnerUid(uid));
    }
  }catch(e){
    console.warn("auto replay history read skipped:", e?.code || e);
  }
  return Array.from(byId.values());
}
function stopUserPlaysLiveSync(){
  userPlaysLiveGeneration++;
  if(userPlaysLiveUnsubscribe){
    userPlaysLiveUnsubscribe();
    userPlaysLiveUnsubscribe=null;
  }
  userPlaysLiveUid="";
}

function startUserPlaysLiveSync(uid){
  if(!uid || userPlaysLiveUid===uid) return;
  stopUserPlaysLiveSync();
  userPlaysLiveUid=uid;
  const generation=userPlaysLiveGeneration;
  const active=()=>userPlaysLiveGeneration===generation
    && userPlaysLiveUid===uid
    && isCloudUser(auth.currentUser)
    && auth.currentUser.uid===uid;
  const applySnapshot=snapshot=>{
    if(!active()) return;
    const user=auth.currentUser;
    userPlays=sortHistoryRowsDesc(deckRowsFromSnapshot(snapshot))
      .filter(play=>canModifyPlay(play,user));
    clearFirestoreReadCache();
    renderRightStatsAndHistory();
  };
  const attach=(targetQuery,allowIndexFallback)=>{
    userPlaysLiveUnsubscribe=onSnapshot(targetQuery,applySnapshot,error=>{
      if(!active()) return;
      if(allowIndexFallback && isMissingFirestoreIndexError(error)){
        console.warn("owner history live sync fallback:",error?.code||error);
        if(userPlaysLiveUnsubscribe){
          userPlaysLiveUnsubscribe();
          userPlaysLiveUnsubscribe=null;
        }
        attach(
          query(collection(db,"decks"),where("ownerUid","==",uid),limit(HISTORY_FETCH_LIMIT)),
          false
        );
        return;
      }
      console.warn("history live sync skipped:",error?.code||error);
    });
  };
  attach(
    query(
      collection(db,"decks"),
      where("ownerUid","==",uid),
      orderBy("createdAtMs","desc"),
      limit(HISTORY_FETCH_LIMIT)
    ),
    true
  );
}

async function refreshUserPlays(){
  const u=auth.currentUser;
  const uid=isCloudUser(u)?u.uid:"";
  if(!uid){
    userPlays=loadLocalPlays().filter(p=>!p.ownerUid).map(normalizeStoredPlay).filter(Boolean)
      .sort((a,b)=>historyTimeMs(b)-historyTimeMs(a));
    return;
  }
  try{
    const rows=await fetchDeckRowsByOwnerUid(uid);
    if(auth.currentUser?.uid!==uid || !isCloudUser(auth.currentUser))return;
    userPlays=rows.filter(p=>canModifyPlay(p,u)).sort((a,b)=>historyTimeMs(b)-historyTimeMs(a));
  }catch(e){
    console.warn("history read skipped:",e?.code||e);
    if(auth.currentUser?.uid===uid)userPlays=[];
  }
}

async function deletePlay(playId){
  if (!playId || !authReady || !canModifyPlay(userPlays.find(p=>p.id===playId),auth.currentUser))return;

  const u = auth.currentUser;

  // 匿名はローカル削除
  if (!isCloudUser(u)){
    if (editingPlayId === playId) editingPlayId = null;
    userPlays = userPlays.filter(p => p.id !== playId);
    saveLocalPlays(userPlays);
    renderRightStatsAndHistory();
    return;
  }

  try{
    // Keep the established delete behavior here. Replay-chunk garbage collection is
    // handled separately so a failed parent delete cannot leave a visible deck with its replay removed.
    await deleteDoc(doc(db, "decks", playId));
  }catch(e){
    console.error("delete failed:", e);
    return;
  }
  clearFirestoreReadCache();
  if (editingPlayId === playId) editingPlayId = null;
  userPlays = userPlays.filter(p => p.id !== playId);
  renderRightStatsAndHistory();
}

/* ---------------- フィルタ（期間/方式/シーズン） ---------------- */
function periodToMs(v){
  const day = 24*60*60*1000;
  if (v === "1d") return 1*day;
  if (v === "3d") return 3*day;
  if (v === "1w") return 7*day;
  if (v === "1m") return 30*day;
  if (v === "3m") return 90*day;
  if (v === "1y") return 365*day;
  return null;
}

function filterBaseByPeriodAndSeason(){
  const now = Date.now();
  const dur = periodToMs(elFilterPeriod ? elFilterPeriod.value : "3d");
  const seasonSel = (elFilterSeason ? elFilterSeason.value : "all") || "all";

  return userPlays.filter(p => {
    if (seasonSel !== "all") {
      if (!p.season || p.season !== seasonSel) return false;
    }
    if (dur) {
      const t = historyTimeMs(p);
      if (!t || t < now - dur || t > now) return false;
    }
    return true;
  });
}

function filterForRuleStats(){
  return filterBaseByPeriodAndSeason().filter(p => p.resultTypeNum === 0 || p.resultTypeNum === 1);
}

function filterForPairStat(){
  const mtNum = matchTypeId(matchType);
  return filterBaseByPeriodAndSeason().filter(p =>
    (p.resultTypeNum === 0 || p.resultTypeNum === 1) && p.matchTypeNum === mtNum
  );
}

function filterForChart(){
  const base = filterBaseByPeriodAndSeason();
  const mt = elFilterMatchType ? elFilterMatchType.value : "all";
  const mtNum = (mt === "all") ? null : matchTypeId(mt);

  return base.filter(p => {
    if (p.resultTypeNum !== 0 && p.resultTypeNum !== 1) return false;
    if (mtNum === null) return true;
    return p.matchTypeNum === mtNum;
  });
}

/* ---------------- 右上：ルール統計 ---------------- */
function updateRuleStatsLine(){
  if (!elRuleStatsLine) return;
  const plays = filterForRuleStats();
  const total = plays.length;

  const by = {
    0: {w:0,l:0,t:0},
    1: {w:0,l:0,t:0},
    2: {w:0,l:0,t:0}
  };

  for (const p of plays) {
    const k = (p.matchTypeNum === 0 || p.matchTypeNum === 1 || p.matchTypeNum === 2) ? p.matchTypeNum : null;
    if (k === null) continue;
    by[k].t++;
    if (p.resultTypeNum === 0) by[k].w++;
    if (p.resultTypeNum === 1) by[k].l++;
  }

  const sel0 = pct(by[0].t, total, 0);
  const sel1 = pct(by[1].t, total, 0);
  const sel2 = pct(by[2].t, total, 0);

  const wr0 = pct(by[0].w, by[0].w + by[0].l, 50);
  const wr1 = pct(by[1].w, by[1].w + by[1].l, 50);
  const wr2 = pct(by[2].w, by[2].w + by[2].l, 50);

  elRuleStatsLine.textContent = "";

  const mk = (label, sel, wr) => {
    const s = document.createElement("span");
    s.textContent = `${label} ${sel}% 勝率${wr}%`;
    return s;
  };

  elRuleStatsLine.appendChild(mk(MATCH_TYPE_LABELS.complete, sel1, wr1));
  elRuleStatsLine.appendChild(mk(MATCH_TYPE_LABELS.origin, sel0, wr0));
  elRuleStatsLine.appendChild(mk(MATCH_TYPE_LABELS.classic, sel2, wr2));
}

/* ---------------- 右：ペア統計 ---------------- */
function updatePairStatLine(){
  if (!elPairStatLine) return;
  elPairStatLine.innerHTML = "";

  const idxs = mySelected
    .map(t => tarotIndexByName.get(t.name))
    .filter(n => typeof n === "number");

  if (idxs.length < 2) return;

  idxs.sort((i1, i2) => getTarotNo(tarotData[i1]) - getTarotNo(tarotData[i2]));

  const plays = filterForPairStat();
  const total = plays.length;

  const pairs = [];
  if (idxs.length >= 3) {
    const A = idxs[0], B = idxs[1], C = idxs[2];
    pairs.push([A,B], [B,C], [A,C]);
  } else {
    pairs.push([idxs[0], idxs[1]]);
  }

  for (const [A, B] of pairs) {
    let t=0, w=0, l=0;
    for (const p of plays) {
      const s = new Set(storedTarotIndexes(p, "myTarotNames", "myTarotIdx"));
      if (s.has(A) && s.has(B)) {
        t++;
        if (p.resultTypeNum === 0) w++;
        if (p.resultTypeNum === 1) l++;
      }
    }

    const use = pct(t, total, 0);
    const wr  = pct(w, w + l, 0);

    const nameA = displayNameByIdx(A);
    const nameB = displayNameByIdx(B);

    const div = document.createElement("div");
    div.className = "pair-row";
    div.textContent = `${nameA}${nameB} 使用率${use}% 勝率${wr}%`;
    elPairStatLine.appendChild(div);
  }
}

/* ---------------- 右：履歴グラフ ---------------- */
function drawHistoryChart(){
  if (!elHistoryCanvas) return;

  const playsRaw = filterForChart();
  const canvas = elHistoryCanvas;
  const wrap = canvas.parentElement;

  const cssW = Math.max(200, wrap ? wrap.clientWidth : 400);
  const cssH = Math.max(180, wrap ? wrap.clientHeight : 240);
  const dpr = window.devicePixelRatio || 1;

  canvas.width = Math.floor(cssW * dpr);
  canvas.height = Math.floor(cssH * dpr);

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,cssW,cssH);

  const padL = 38, padR = 12, padT = 12, padB = 28;
  const w = cssW - padL - padR;
  const h = cssH - padT - padB;

  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  ctx.lineWidth = 1;
  ctx.strokeRect(padL, padT, w, h);

  ctx.fillStyle = "rgba(0,0,0,0.75)";
  ctx.font = "12px system-ui";
  ctx.fillText("勝率(%)", 4, padT + 12);

  const ticksY = [0,50,100];
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.font = "11px system-ui";
  for (const t of ticksY) {
    const y = padT + (1 - t/100) * h;
    ctx.strokeStyle = "rgba(0,0,0,0.08)";
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + w, y);
    ctx.stroke();
    ctx.fillText(String(t), 10, y + 4);
  }

  const period = elFilterPeriod ? elFilterPeriod.value : "3d";

  if (period === "1d") {
    const startToday = new Date();
    startToday.setHours(0,0,0,0);
    const startT = startToday.getTime();
    const endT = Date.now();

    const plays = playsRaw
      .filter(p => historyTimeMs(p) >= startT && historyTimeMs(p) <= endT)
      .slice()
      .sort((a,b) => historyTimeMs(a)-historyTimeMs(b));

    ctx.fillStyle = "rgba(0,0,0,0.75)";
    ctx.font = "12px system-ui";
    ctx.fillText("対戦回数(今日)", padL + w - 78, cssH - 8);

    if (plays.length === 0) {
      const y50 = padT + (1 - 0.5) * h;
      ctx.strokeStyle = "rgba(0,119,204,0.35)";
      ctx.beginPath();
      ctx.moveTo(padL, y50);
      ctx.lineTo(padL + w, y50);
      ctx.stroke();

      ctx.fillStyle = "rgba(0,0,0,0.65)";
      ctx.font = "12px system-ui";
      ctx.fillText("対戦回数: 0", padL + 8, padT + 18);
      ctx.fillText("勝率: 50%", padL + 8, padT + 34);
      return;
    }

    const maxX = plays.length;
    const nx = Math.min(5, maxX);

    ctx.strokeStyle = "rgba(0,0,0,0.08)";
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.font = "11px system-ui";

    for (let i=0;i<nx;i++){
      const xCount = (nx === 1) ? 1 : Math.round(1 + (maxX - 1) * (i/(nx-1)));
      const x = padL + ((xCount - 1) / Math.max(1, (maxX - 1))) * w;

      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + h);
      ctx.stroke();

      ctx.fillText(String(xCount), x - 4, padT + h + 18);
    }

    function xToPxCount(xCount){
      if (maxX <= 1) return padL;
      return padL + ((xCount - 1) / (maxX - 1)) * w;
    }
    function yToPx(y){
      return padT + (1 - y/100) * h;
    }

    let wins = 0, losses = 0;
    const pts = [];
    for (let i=0; i<plays.length; i++){
      const p = plays[i];
      if (p.resultTypeNum === 0) wins++;
      if (p.resultTypeNum === 1) losses++;
      const n = wins + losses;
      const wr = n > 0 ? (wins / n) * 100 : 50;
      pts.push({ x: i+1, y: wr });
    }

    ctx.strokeStyle = "rgba(0,119,204,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i=0; i<pts.length; i++){
      const px = xToPxCount(pts[i].x);
      const py = yToPx(pts[i].y);
      if (i===0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.fillStyle = "rgba(0,119,204,0.9)";
    for (const p of pts){
      const px = xToPxCount(p.x);
      const py = yToPx(p.y);
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI*2);
      ctx.fill();
    }
    return;
  }

  const pts = historyChartPoints(playsRaw, historyTimeMs, period === "auto");
  const yToPx = y => padT + (1-y/100)*h;
  const xToPx = i => pts.length===1 ? padL+w/2 : padL+i/Math.max(1,pts.length-1)*w;

  ctx.fillStyle = "rgba(0,0,0,0.65)";
  ctx.font = "11px system-ui";
  if(!pts.length){
    ctx.strokeStyle="rgba(0,119,204,0.35)";
    ctx.beginPath();ctx.moveTo(padL,yToPx(50));ctx.lineTo(padL+w,yToPx(50));ctx.stroke();
    ctx.fillText("対戦回数: 0",padL+8,padT+18);
    ctx.fillText("勝率: 50%",padL+8,padT+34);
    return;
  }
  const sameDay = new Date(pts[0].t).toDateString()===new Date(pts.at(-1).t).toDateString();
  const multiYear = new Date(pts[0].t).getFullYear()!==new Date(pts.at(-1).t).getFullYear();
  const maxTicks=Math.max(2,Math.min(5,Math.floor(w/75)));
  let lastLabel="";
  for(const tick of historyChartTicks(pts,maxTicks)){
    const x=xToPx(tick.i),d=new Date(tick.t);
    ctx.strokeStyle="rgba(0,0,0,0.08)";
    ctx.beginPath();ctx.moveTo(x,padT);ctx.lineTo(x,padT+h);ctx.stroke();
    const label=sameDay?d.toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"}):
      (multiYear?d.getFullYear()+"/":"")+(d.getMonth()+1)+"/"+d.getDate();
    if(label!==lastLabel){
      const tw=ctx.measureText(label).width;
      ctx.fillText(label,Math.max(0,Math.min(cssW-tw,x-tw/2)),padT+h+18);
      lastLabel=label;
    }
  }
  ctx.strokeStyle="rgba(0,119,204,0.9)";
  ctx.lineWidth=2;
  ctx.beginPath();
  pts.forEach((p,i)=>{const x=xToPx(i),y=yToPx(p.wr);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
  ctx.stroke();
  ctx.fillStyle="rgba(0,119,204,0.9)";
  pts.forEach((p,i)=>{ctx.beginPath();ctx.arc(xToPx(i),yToPx(p.wr),2.5,0,Math.PI*2);ctx.fill();});
}

function fmtDateTime(ms){
  const d = new Date(ms || Date.now());
  return d.toLocaleString("ja-JP", {
    year:"numeric", month:"2-digit", day:"2-digit",
    hour:"2-digit", minute:"2-digit"
  });
}

/* ---------------- 右：対戦履歴（ホバーで左にプレビュー） ---------------- */
function makeNamesSpanNoSpace(play, namesKey, indexesKey){
  const wrap = document.createElement("span");
  wrap.className = "names";

  const entries=orderedTarotsForDisplay(play,namesKey,indexesKey);
  for(const entry of entries){
    const s=document.createElement("span");
    s.textContent=displayName(entry.tarot);
    if(entry.banned) s.classList.add("dim");
    wrap.appendChild(s);
  }
  return wrap;
}

function renderHistoryList(){
  if (!elHistoryList) return;

  const base = filterBaseByPeriodAndSeason();
  elHistoryList.innerHTML = "";
  if (base.length === 0) return;

  for (const p of base) {
    const row = document.createElement("div");
    row.className = "hrow";

    row.addEventListener("mouseenter", () => startHover(p));
    row.addEventListener("mouseleave", () => endHover());

    const left = document.createElement("div");
    left.className = "hleft";

    const renderNames=()=>{
      left.replaceChildren();
      left.appendChild(makeNamesSpanNoSpace(p, "myTarotNames", "myTarotIdx"));
      const hy = document.createElement("span");
      hy.textContent = " - ";
      left.appendChild(hy);
      left.appendChild(makeNamesSpanNoSpace(p, "oppTarotNames", "oppTarotIdx"));
    };
    renderNames();
    if(!selectedTarotNames(p,"myTarotNames").length){
      repairReplaySelection(p).then(meta=>{ if(meta) renderNames(); });
    }

    const date = document.createElement("div");
    date.className = "hdate";
    date.textContent = fmtDateTime(historyTimeMs(p));

    const right = document.createElement("div");
    right.className = "hright";

    const r = document.createElement("span");
    r.textContent = resultLabel(p.resultTypeNum);
    if (p.resultTypeNum === 0) r.classList.add("res-win");
    right.appendChild(r);

    const addReplayButton = () => {
      if (right.querySelector("[data-replay-button='1']")) return;
      const replay = document.createElement("button");
      replay.className = "editbtn";
      replay.type = "button";
      replay.dataset.replayButton = "1";
      replay.textContent = "リプレイ";
      replay.addEventListener("click", (e) => {
        e.stopPropagation();
        openReplay(p);
      });
      right.insertBefore(replay, right.querySelector(".editbtn"));
    };
    if (p.replayPath || (p.replayStorage === "firestore" && Number(p.replayChunkCount) > 0)) {
      addReplayButton();
    } else {
      hasReplayForPlay(p).then(hasReplay => {
        if (hasReplay) addReplayButton();
      });
    }
    if(canModifyPlay(p,auth.currentUser)){
      const edit = document.createElement("button");
      edit.className = "editbtn";
      edit.type = "button";
      edit.textContent = "編集";
      edit.addEventListener("click", (e) => {
        e.stopPropagation();
        beginEdit(p);
      });
      right.appendChild(edit);
  
      const del = document.createElement("button");
      del.className = "delbtn";
      del.type = "button";
      del.textContent = "削除";
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        deletePlay(p.id);
      });
      right.appendChild(del);
    }

    row.appendChild(left);
    row.appendChild(date);
    row.appendChild(right);
    elHistoryList.appendChild(row);
  }
}

/* ---------------- 右側まとめ更新 ---------------- */
function renderRightStatsAndHistory(){
  updateRuleStatsLine();
  updatePairStatLine();
  drawHistoryChart();
  renderHistoryList();
}

/* ---------------- 全体描画 ---------------- */
function renderAll(){
  updateMatchUI();

  renderTarotList(elMyTarotList, mySelected, (tarot) => {
    mySelected = togglePick(mySelected, tarot);
    clampMyPickToMode();
    persistMatchAndMyPicks();
    renderAll();
  });

  renderTarotList(elOppTarotList, oppSelected, (tarot) => {
    oppSelected = togglePick(oppSelected, tarot);
    clampOppPickToMode();
    renderAll();
  });

  renderSelectedSlots(
    elMySelectedSlots,
    mySelected,
    (idx) => {
      mySelected = removeAt(mySelected, idx);
      clampMyPickToMode();
      persistMatchAndMyPicks();
      renderAll();
    },
    (from,to) => {
      mySelected = swapOrMove(mySelected, from, to);
      clampMyPickToMode();
      persistMatchAndMyPicks();
      renderAll();
    }
  );

  renderSelectedSlots(
    elOppSelectedSlots,
    oppSelected,
    (idx) => { oppSelected = removeAt(oppSelected, idx); clampOppPickToMode(); renderAll(); },
    (from,to) => { oppSelected = swapOrMove(oppSelected, from, to); clampOppPickToMode(); renderAll(); }
  );

  renderCards();
  renderDeck();
  renderOpponentDeckEditor();
  renderRightStatsAndHistory();
}

/* ---------------- シーズンSelect ---------------- */
function setupSeasonSelect(){
  if (!elFilterSeason) return;
  elFilterSeason.innerHTML = "";

  const optAll = document.createElement("option");
  optAll.value = "all";
  optAll.textContent = "すべて";
  elFilterSeason.appendChild(optAll);

  const cur = document.createElement("option");
  cur.value = CURRENT_SEASON;
  cur.textContent = CURRENT_SEASON === "1-2" ? "再演1-2" : CURRENT_SEASON;
  elFilterSeason.appendChild(cur);

  for (const v of PAST_SEASONS) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = v === "1-2" ? "再演1-2" : v;
    elFilterSeason.appendChild(o);
  }

  elFilterSeason.value = CURRENT_SEASON;
}

/* ---------------- 初期化 ---------------- */
async function main(){
  if (elAnonName){
    syncHandleToInput();
    elAnonName.addEventListener("input", persistHandle);
  }

  setupSeasonSelect();

  // 直近3日間を初期表示する。
  if (elFilterPeriod) elFilterPeriod.value = "3d";

  if (elMatchToggle){
    elMatchToggle.addEventListener("click", (e) => {
      const pill = e.target.closest(".pill");
      if (!pill) return;
      setMatchType(pill.dataset.type);
    });
  }

  if (elLoginBtn) elLoginBtn.addEventListener("click", doLogin);
  if (elSaveBtn) elSaveBtn.addEventListener("click", saveDeck);
  if (elReplayFile) elReplayFile.addEventListener("change", () => {
    if (elReplayPreviewBtn) elReplayPreviewBtn.hidden = !(elReplayFile.files?.[0]);
    applySelectedReplay().catch(error => console.error("replay import failed:", error));
  });
  if (elReplayPreviewBtn) elReplayPreviewBtn.addEventListener("click", () => {
    openSelectedReplayPreview().catch(error => console.error("replay preview failed:", error));
  });
  if (elOppDeckToggle && elOppDeckArea) elOppDeckToggle.addEventListener("click", () => {
    const open = elOppDeckArea.hidden;
    elOppDeckArea.hidden = !open;
    elOppDeckToggle.textContent = open ? "▼対戦相手のデッキ" : "▶対戦相手のデッキ";
  });

  if (elResetBtn) elResetBtn.addEventListener("click", deckReset);
  if (elRearrangeBtn) elRearrangeBtn.addEventListener("click", deckRearrange);
  if (elDownloadBtn) elDownloadBtn.addEventListener("click", exportDeckPng);

  if (elResultToggle){
    elResultToggle.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-result]");
      if (!btn) return;
      setRecordKind(btn.dataset.result);
    });
  }

  [elFilterPeriod, elFilterMatchType, elFilterSeason].forEach(el => {
    if (!el) return;
    el.addEventListener("change", () => renderRightStatsAndHistory());
  });

  try {
    const res = await fetch("./characters_tarot.json", { cache: "no-store" });
    tarotData = await res.json();
  } catch (e) {
    console.error("JSON読み込みエラー:", e);
    return;
  }

  triathlonLegacyData=legacyTarots(tarotData,LEGACY_CARD_PATHS);
  setupTriathlon();
  buildIdMaps();
  setupDeck();
  setupOpponentDeck();

  matchType = normalizeMatchType(prefs.matchType);
  updateMatchUI();

  const names = prefs.myPicksByMode[matchType] || [];
  mySelected = names.map(n => tarotData.find(t => t.name === n)).filter(Boolean).slice(0, MAX_PICK);
  clampMyPickToMode();

  resetRunState();
  setRecordKind("win");

  renderAll();
  setupSteamReplayMonitor();
  await initAuth();

  window.addEventListener("resize", () => drawHistoryChart());
}

main();
