if (!window.GORO_DUNGEON_PLAYER_ACTOR || typeof window.GORO_DUNGEON_PLAYER_ACTOR.createSystem !== "function") {
  throw new Error("必要なプレイヤーアクター GORO_DUNGEON_PLAYER_ACTOR.createSystem を読み込めません。");
}
const playerActorSystem = window.GORO_DUNGEON_PLAYER_ACTOR.createSystem();

const TILE = 32;
const COLS = 40;
const ROWS = 30;
const MAX_DELTA = 100;
const PLAYER_DRAW = playerActorSystem.definition.draw;
const PLAYER_MOTION = playerActorSystem.definition.motion;
const STAIRS_DRAW = { offsetX: 8, offsetY: 8, w: 16, h: 16 };
const ITEM_DRAW = {
  size: 22,
  offsetX: 5,
  offsetY: 5,
  shadowX: 11,
  shadowY: 4,
  glow: {
    weapon: "rgba(250, 204, 21, 0.2)",
    weaponRare: "rgba(192, 132, 252, 0.26)",
    shield: "rgba(148, 163, 184, 0.22)",
    food: "rgba(248, 250, 252, 0.18)",
    potion: "rgba(34, 197, 94, 0.2)",
    scroll: "rgba(251, 146, 60, 0.22)",
    wand: "rgba(196, 181, 253, 0.24)",
  },
};
const HUNGER_BASE_MAX = 100;
const HUNGER_HARD_MAX = 150;
const THROW_RANGE = 6;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const appConfig = {
  assetBaseUrl: "",
  ...(window.GORO_DUNGEON_CONFIG || {}),
};

if (!window.GORO_DUNGEON_MONSTERS || typeof window.GORO_DUNGEON_MONSTERS.createSystem !== "function") {
  throw new Error("必要なモンスターシステム GORO_DUNGEON_MONSTERS.createSystem を読み込めません。");
}
const monsterSystem = window.GORO_DUNGEON_MONSTERS.createSystem(window.GORO_DUNGEON_MONSTER_CATALOG);
const monsterCatalog = monsterSystem.catalog;
const monsterTypes = monsterSystem.types;

if (!window.GORO_DUNGEON_STATUSES || typeof window.GORO_DUNGEON_STATUSES.createSystem !== "function") {
  throw new Error("必要な状態異常システム GORO_DUNGEON_STATUSES.createSystem を読み込めません。");
}
const statusSystem = window.GORO_DUNGEON_STATUSES.createSystem(window.GORO_DUNGEON_STATUS_CATALOG);

if (!window.GORO_DUNGEON_MONSTER_AI || typeof window.GORO_DUNGEON_MONSTER_AI.decide !== "function") {
  throw new Error("必要な敵AI GORO_DUNGEON_MONSTER_AI.decide を読み込めません。");
}
const monsterAi = window.GORO_DUNGEON_MONSTER_AI;

if (!window.GORO_DUNGEON_ITEMS || typeof window.GORO_DUNGEON_ITEMS.createSystem !== "function") {
  throw new Error("必要なアイテムシステム GORO_DUNGEON_ITEMS.createSystem を読み込めません。");
}
const itemSystem = window.GORO_DUNGEON_ITEMS.createSystem(window.GORO_DUNGEON_ITEM_CATALOG);
if (itemSystem.catalog.length === 0) {
  throw new Error("アイテムカタログ GORO_DUNGEON_ITEM_CATALOG が空です。");
}

if (!window.GORO_DUNGEON_SPECIAL_ENCOUNTERS || !window.GORO_DUNGEON_ENCOUNTER_DATA) {
  throw new Error("必要な特殊遭遇システムを読み込めません。");
}
if (!window.GORO_DUNGEON_RUN_RECORD || typeof window.GORO_DUNGEON_RUN_RECORD.createSystem !== "function") {
  throw new Error("必要な記録システム GORO_DUNGEON_RUN_RECORD.createSystem を読み込めません。");
}
const encounterData = window.GORO_DUNGEON_ENCOUNTER_DATA;
const specialEncounterSystem = window.GORO_DUNGEON_SPECIAL_ENCOUNTERS.createSystem({
  rng,
  weightedPickEntry,
  findTableForFloor: (tables, floor) => tableForFloor(tables, floor, { fallbackToLast: false }),
  isRoomEligible: specialEncounterRoomIsEligible,
});

function resolveAssetUrl(path) {
  if (/^(?:https?:|data:|blob:|file:)/.test(path)) return path;
  const baseUrl = appConfig.assetBaseUrl || document.baseURI;
  return new URL(path, baseUrl).toString();
}

function createImage(src) {
  const image = new Image();
  const resolvedSrc = resolveAssetUrl(src);
  image.addEventListener("error", () => {
    console.warn(`画像を読み込めません: ${resolvedSrc}`);
  });
  image.src = resolvedSrc;
  return image;
}

function createSafeStorage() {
  let available = true;
  const probeKey = "__goro_dungeon_storage_test__";
  try {
    window.localStorage.setItem(probeKey, "1");
    window.localStorage.removeItem(probeKey);
  } catch {
    available = false;
  }
  return {
    read(key) {
      if (!available) return null;
      try {
        return window.localStorage.getItem(key);
      } catch {
        available = false;
        return null;
      }
    },
    write(key, value) {
      if (!available) return false;
      try {
        window.localStorage.setItem(key, value);
        return true;
      } catch {
        available = false;
        return false;
      }
    },
    isAvailable() {
      return available;
    },
  };
}

const safeStorage = createSafeStorage();
const runRecordSystem = window.GORO_DUNGEON_RUN_RECORD.createSystem({ storage: safeStorage });
const loadedRunRecord = runRecordSystem.load();

const images = {
  player: Object.fromEntries(
    playerActorSystem.assetEntries().map(([key, path]) => [key, createImage(path)])
  ),
  ui: {
    title: createImage("assets/ui/title_bg.webp"),
    result: createImage("assets/ui/result_bg.webp"),
  },
  tiles: {
    floor1: createImage("assets/tiles/floor_01.svg"),
    floor2: createImage("assets/tiles/floor_02.svg"),
    floor3: createImage("assets/tiles/floor_03.svg"),
    wall1: createImage("assets/tiles/wall_01.svg"),
    wall2: createImage("assets/tiles/wall_02.svg"),
    wall3: createImage("assets/tiles/wall_03.svg"),
    stairsDown: createImage("assets/tiles/stairs_down.svg"),
  },
  icons: {
    weapon: createImage("assets/icons/item_weapon.svg"),
    weaponRare: createImage("assets/icons/item_weapon_rare.svg"),
    shield: createImage("assets/icons/item_shield.svg"),
    food: createImage("assets/icons/item_food.svg"),
    potion: createImage("assets/icons/item_potion.svg"),
    scroll: createImage("assets/icons/item_scroll.svg"),
    wand: null,
  },
  monsters: Object.fromEntries(
    monsterCatalog.map((monster) => [
      monster.key,
      Object.fromEntries(monsterSystem.assetEntries(monster.key).map(([key, path]) => [key, createImage(path)])),
    ])
  ),
};

const sprites = {
  player: playerActorSystem.createClips(images.player),
  tiles: {
    floor: [
      { image: images.tiles.floor1 },
      { image: images.tiles.floor2 },
      { image: images.tiles.floor3 },
    ],
    wall: [
      { image: images.tiles.wall1 },
      { image: images.tiles.wall2 },
      { image: images.tiles.wall3 },
    ],
    stairsDown: { image: images.tiles.stairsDown },
  },
  icons: {
    weapon: { image: images.icons.weapon },
    weaponRare: { image: images.icons.weaponRare },
    shield: { image: images.icons.shield },
    food: { image: images.icons.food },
    potion: { image: images.icons.potion },
    scroll: { image: images.icons.scroll },
    wand: { image: images.icons.wand },
  },
  monsters: Object.fromEntries(
    monsterCatalog.map((monster) => [monster.key, monsterSystem.createClips(monster.key, images.monsters[monster.key])])
  ),
};

const runtime = {
  lastTime: 0,
  elapsed: 0,
  hitStop: 0,
};

const debugParams = new URLSearchParams(window.location.search);
const debugHostAllowed =
  window.location.protocol === "file:" || ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
const debugStartFloor = Number.parseInt(debugParams.get("floor"), 10);
const debugEncounterSide = debugParams.get("side");
const debugMonsterKey = debugParams.get("monster");
const debug = {
  enabled: debugHostAllowed && debugParams.get("debug") === "1",
  startFloor: Number.isInteger(debugStartFloor) && debugStartFloor >= 1 && debugStartFloor <= 99 ? debugStartFloor : null,
  themeKey: debugParams.get("theme") || null,
  encounterStart: debugParams.get("encounter") === "1",
  encounterSide: ["left", "right", "above", "below"].includes(debugEncounterSide)
    ? debugEncounterSide
    : "left",
  encounterDistance: debugParams.get("adjacent") === "1" ? 1 : 2,
  monsterKey: debugMonsterKey && monsterSystem.definitions[debugMonsterKey] ? debugMonsterKey : null,
  loadout: debugParams.get("loadout") === "1",
  structureOverlay: false,
};

const itemTypes = itemSystem.definitions;

const levelTable = [
  { level: 1, nextExp: 8, maxHp: 20, atk: 5, def: 2 },
  { level: 2, nextExp: 20, maxHp: 24, atk: 6, def: 2 },
  { level: 3, nextExp: 38, maxHp: 29, atk: 7, def: 3 },
  { level: 4, nextExp: 62, maxHp: 34, atk: 8, def: 3 },
  { level: 5, nextExp: 92, maxHp: 40, atk: 9, def: 4 },
  { level: 6, nextExp: 128, maxHp: 46, atk: 10, def: 4 },
];

const RECOVERY_PROGRESS_MAX = 24;

function buildEnemySpawnTables(tables) {
  const catalogKeys = new Set(monsterCatalog.map((monster) => monster.key));
  const normalized = Array.isArray(tables) ? tables : [];
  const spawnTables = normalized
    .map((table) => ({
      ...table,
      count: Array.isArray(table.count) ? table.count : [3, 4],
      entries: (table.entries || []).filter((entry) => catalogKeys.has(entry.type) && entry.weight > 0),
    }))
    .filter((table) => table.entries.length > 0);
  if (spawnTables.length > 0) return spawnTables;
  const fallbackKey = monsterCatalog[0]?.key || monsterSystem.definitionByKey("fallback").key;
  return [{ minFloor: 1, maxFloor: 99, count: [3, 4], entries: [{ type: fallbackKey, weight: 100 }] }];
}

const floorEnemyTables = buildEnemySpawnTables(window.GORO_DUNGEON_ENEMY_SPAWN_TABLES);

function buildItemSpawnTables(tables, fallbackCount) {
  const catalogKeys = new Set(itemSystem.keys);
  const normalized = Array.isArray(tables) ? tables : [];
  const spawnTables = normalized
    .map((table) => ({
      ...table,
      count: Array.isArray(table.count) ? table.count : fallbackCount,
      entries: (table.entries || []).filter((entry) => catalogKeys.has(entry.type) && entry.weight > 0),
    }))
    .filter((table) => table.entries.length > 0);
  if (spawnTables.length > 0) return spawnTables;
  return [{ minFloor: 1, maxFloor: 99, count: fallbackCount, entries: [{ type: itemSystem.keys[0], weight: 100 }] }];
}

const floorItemTables = buildItemSpawnTables(window.GORO_DUNGEON_ITEM_SPAWN_TABLES, [3, 5]);

const floorThemeCatalog = Array.isArray(window.GORO_DUNGEON_FLOOR_THEME_CATALOG)
  ? window.GORO_DUNGEON_FLOOR_THEME_CATALOG.filter((theme) => theme?.key)
  : [];
const floorThemeTables = Array.isArray(window.GORO_DUNGEON_FLOOR_THEME_TABLES)
  ? window.GORO_DUNGEON_FLOOR_THEME_TABLES
  : [];
const standardFloorTheme = floorThemeCatalog.find((theme) => theme.key === "standard");
if (!standardFloorTheme) {
  throw new Error("標準フロアテーマ standard を読み込めません。");
}

function normalizeFloorTheme(theme) {
  const source = theme || standardFloorTheme;
  return {
    ...standardFloorTheme,
    ...source,
    generation: {
      ...standardFloorTheme.generation,
      ...(source.generation || {}),
      rooms: {
        ...standardFloorTheme.generation.rooms,
        ...(source.generation?.rooms || {}),
      },
    },
    eventRoom: {
      ...standardFloorTheme.eventRoom,
      ...(source.eventRoom || {}),
    },
  };
}

function floorThemeByKey(key) {
  return normalizeFloorTheme(floorThemeCatalog.find((theme) => theme.key === key) || standardFloorTheme);
}

function selectFloorTheme(floor) {
  if (debug.enabled && debug.themeKey) return floorThemeByKey(debug.themeKey);
  const table = tableForFloor(floorThemeTables, floor, { fallbackToLast: false });
  const candidates = (table?.entries || []).filter((entry) => entry?.theme && entry.weight > 0);
  const entry = candidates.length === 1 ? candidates[0] : weightedPickEntry(candidates);
  return floorThemeByKey(entry?.theme);
}

const floorEventTables = [
  {
    minFloor: 1,
    maxFloor: 1,
    chance: 18,
    entries: [
      { type: "treasure", weight: 60 },
      { type: "spring", weight: 40 },
    ],
  },
  {
    minFloor: 2,
    maxFloor: 3,
    chance: 28,
    entries: [
      { type: "treasure", weight: 55 },
      { type: "spring", weight: 45 },
    ],
  },
  {
    minFloor: 4,
    maxFloor: 99,
    chance: 35,
    entries: [
      { type: "treasure", weight: 50 },
      { type: "spring", weight: 50 },
    ],
  },
];

const treasureRewardTables = buildItemSpawnTables(window.GORO_DUNGEON_TREASURE_REWARD_TABLES, [2, 2]);

const eventRoomTypes = {
  treasure: {
    roomColor: "rgba(250, 204, 21, 0.13)",
    onDiscover() {
      addLog("宝物の気配がする部屋だ。");
      playSound("treasure");
      startFlash("rgba(250,204,21,0.16)", 140);
    },
    placeRewards(eventRoom) {
      placeTreasureRoomRewards(eventRoom);
    },
  },
  spring: {
    roomColor: "rgba(45, 212, 191, 0.12)",
    onDiscover() {
      addLog("澄んだ水音が聞こえる。");
      playSound("spring");
      startFlash("rgba(45,212,191,0.14)", 140);
    },
  },
  stronghold: {
    roomColor(eventRoom) {
      const encounter = specialEncounterById(eventRoom.encounterId);
      return encounter?.rank === "strong" ? "rgba(147, 51, 234, 0.14)" : "rgba(255, 255, 255, 0.08)";
    },
    onDiscover(eventRoom) {
      const encounter = specialEncounterById(eventRoom.encounterId);
      const message = resolveSpecialEncounterMessage(encounter, "roomPresence");
      if (message) addLog(message);
      if (encounter?.rank === "strong") {
        playSound("strongPresence");
        startFlash("rgba(147,51,234,0.18)", 170);
      } else {
        playSound("roomEnter");
      }
      stopDash();
    },
  },
};

const eventObjectTypes = {
  spring: {
    onStep(object) {
      handleSpringObject(object);
    },
    draw(object) {
      drawSpringObject(object);
    },
  },
};

const defeatReasons = {
  hunger: "吾郎は空腹で倒れた",
  poison: "吾郎は毒に倒れた",
  fallbackEnemy: "吾郎は力尽きた",
};

let nextItemId = 1;
let nextEventId = 1;
let inventoryRenderKey = "";
let statusRenderKey = null;

const effects = [];

const camera = {
  x: 0,
  y: 0,
  shakeTime: 0,
  shakeDuration: 0,
  shakeStrength: 0,
};

const overlay = {
  flashTime: 0,
  flashDuration: 0,
  flashColor: "rgba(255,255,255,0)",
};

const MINIMAP = {
  scale: 3,
  margin: 8,
  padding: 5,
};

const minimap = {
  visible: true,
  canvas: null,
  ctx: null,
  renderedKey: "",
};

const DASH_WALK_DURATION = 95;

const dash = {
  active: false,
  dx: 0,
  dy: 0,
};

const floorTransition = {
  active: false,
  age: 0,
  fadeOut: 260,
  hold: 500,
  fadeIn: 300,
  floorGenerated: false,
};

const UNEXPLORED_DARKNESS = 0.94;
const EXPLORED_DARKNESS = 0.58;
const VISIBILITY_FADE_MS = 140;

const visibilityFade = {
  levels: [],
};

const sound = {
  context: null,
  master: null,
  muted: true,
  musicTimer: null,
  musicStep: 0,
  lastHeartbeat: 0,
};

const ui = {
  floor: document.getElementById("floor"),
  level: document.getElementById("level"),
  hp: document.getElementById("hp"),
  atk: document.getElementById("atk"),
  def: document.getElementById("def"),
  hunger: document.getElementById("hunger"),
  exp: document.getElementById("exp"),
  status: document.getElementById("status"),
  weapon: document.getElementById("weapon"),
  shield: document.getElementById("shield"),
  inventory: document.getElementById("inventory"),
  soundToggle: document.getElementById("sound-toggle"),
  log: document.getElementById("log"),
};

const state = {
  scene: debug.enabled ? "playing" : "title",
  floor: 1,
  floorTheme: null,
  map: [],
  tileKinds: [],
  rooms: [],
  corridors: [],
  doorways: [],
  visibleTiles: new Set(),
  exploredTiles: new Set(),
  stairsSeen: false,
  enemies: [],
  items: [],
  eventRooms: [],
  eventObjects: [],
  specialEncounter: null,
  stairs: { x: 0, y: 0 },
  action: null,
  gameOver: {
    active: false,
    age: 0,
    duration: 900,
    reason: "",
  },
  stats: {
    turns: 0,
    defeated: 0,
    strongDefeated: 0,
    itemsUsed: 0,
    itemsPicked: 0,
    deepestFloor: 0,
    themesSeen: new Set(),
  },
  result: {
    summary: null,
    record: loadedRunRecord,
    updatedFields: [],
    storageAvailable: safeStorage.isAvailable(),
  },
  menu: {
    type: null,
    selectedIndex: 0,
  },
  player: {
    x: 2,
    y: 2,
    direction: "down",
    level: 1,
    hp: 20,
    maxHp: 20,
    atk: 5,
    def: 2,
    hunger: 100,
    maxHunger: HUNGER_BASE_MAX,
    exp: 0,
    recoveryProgress: 0,
    inventoryLimit: 9,
    inventory: [],
    equipment: { weapon: null, shield: null },
    statuses: [],
    gaitTime: 0,
    motion: null,
    hitTime: 0,
    hitDuration: 0,
    hitDirection: "down",
  },
};

function rng(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function requireDungeonModule(name, module, methods) {
  const missingMethod = methods.find((method) => !module || typeof module[method] !== "function");
  if (missingMethod) {
    throw new Error(`必要なダンジョンモジュール ${name}.${missingMethod} を読み込めません。script の読み込み順を確認してください。`);
  }
  return module;
}

const dungeonLayoutModule = requireDungeonModule("GORO_DUNGEON_LAYOUT", window.GORO_DUNGEON_LAYOUT, ["createBuilder"]);
const dungeonVisibilityModule = requireDungeonModule("GORO_DUNGEON_VISIBILITY", window.GORO_DUNGEON_VISIBILITY, [
  "createComputer",
]);
const dungeonTileRendererModule = requireDungeonModule("GORO_DUNGEON_TILE_RENDERER", window.GORO_DUNGEON_TILE_RENDERER, [
  "createRenderer",
]);
const dungeonDebugOverlayModule = requireDungeonModule("GORO_DUNGEON_DEBUG_OVERLAY", window.GORO_DUNGEON_DEBUG_OVERLAY, [
  "createRenderer",
]);
const dungeonEventsModule = requireDungeonModule("GORO_DUNGEON_EVENTS", window.GORO_DUNGEON_EVENTS, ["createSystem"]);

const dungeonLayoutBuilder = dungeonLayoutModule.createBuilder({
  cols: COLS,
  rows: ROWS,
  rng,
  clamp,
});
const dungeonVisibility = dungeonVisibilityModule.createComputer({
  cols: COLS,
  rows: ROWS,
});
const dungeonEvents = dungeonEventsModule.createSystem({
  rng,
  weightedPick,
  isSameRoom,
  roomsOverlap,
});

function levelEntry(level) {
  return levelTable.find((entry) => entry.level === level) || levelTable[0];
}

function maxLevelEntry() {
  return levelTable[levelTable.length - 1];
}

function nextLevelExp(level) {
  const entry = levelEntry(level);
  return entry.level >= maxLevelEntry().level ? null : entry.nextExp;
}

function expDisplayText() {
  const requiredExp = nextLevelExp(state.player.level);
  return requiredExp === null ? `${state.player.exp} / --` : `${state.player.exp} / ${requiredExp}`;
}

function canLevelUp() {
  const requiredExp = nextLevelExp(state.player.level);
  return requiredExp !== null && state.player.exp >= requiredExp;
}

function applyLevelUp(nextEntry) {
  const previous = {
    maxHp: state.player.maxHp,
    atk: state.player.atk,
    def: state.player.def,
  };

  state.player.level = nextEntry.level;
  state.player.maxHp = nextEntry.maxHp;
  state.player.hp = nextEntry.maxHp;
  state.player.atk = nextEntry.atk;
  state.player.def = nextEntry.def;

  playSound("levelUp");
  startFlash("rgba(250,204,21,0.2)", 160);
  addFloatingText("Lv UP", state.player.x, state.player.y, "#fde68a");
  addLog(`吾郎はレベル${state.player.level}になった！`);
  addLog(`最大HP ${previous.maxHp}→${state.player.maxHp} / 攻撃 ${previous.atk}→${state.player.atk} / 守備 ${previous.def}→${state.player.def}`);
}

function gainExp(amount) {
  if (!Number.isFinite(amount) || amount <= 0) return;

  state.player.exp += amount;
  addLog(`経験値を${amount}得た。`);

  while (canLevelUp()) {
    applyLevelUp(levelEntry(state.player.level + 1));
  }
}

function recoveryGainForHunger(hunger) {
  if (hunger >= 90) return 4;
  if (hunger >= 70) return 3;
  if (hunger >= 30) return 2;
  return 0;
}

function tableForFloor(tables, floor, options = {}) {
  const match = (tables || []).find((table) => floor >= table.minFloor && floor <= table.maxFloor);
  if (match) return match;
  return options.fallbackToLast === false ? null : tables?.[tables.length - 1] || null;
}

function weightedPick(entries) {
  const entry = weightedPickEntry(entries);
  return entry ? entry.type : null;
}

function weightedPickEntry(entries) {
  const candidates = (entries || []).filter((entry) => entry && entry.weight > 0);
  if (candidates.length === 0) return (entries || []).find(Boolean) || null;
  const total = candidates.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = rng(1, total);

  for (const entry of candidates) {
    roll -= entry.weight;
    if (roll <= 0) return entry;
  }

  return candidates[0];
}

function scaledSpawnCount(countRange, scale = 1) {
  const baseCount = rng(countRange[0], countRange[1]);
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return Math.max(1, Math.round(baseCount * safeScale));
}

function monsterTypeByKey(key) {
  return monsterSystem.typeByKey(key);
}

function applyNaturalRecovery() {
  if (state.player.hp <= 0) return;
  if (state.player.hp >= state.player.maxHp) {
    state.player.recoveryProgress = 0;
    return;
  }

  const recoveryGain = recoveryGainForHunger(state.player.hunger);
  if (recoveryGain <= 0) return;

  state.player.recoveryProgress += recoveryGain;
  if (state.player.recoveryProgress < RECOVERY_PROGRESS_MAX) return;

  state.player.recoveryProgress = 0;
  state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1);
  addFloatingText("+1", state.player.x, state.player.y, "#86efac");
  addLog("吾郎のHPが少し回復した。");
}

function actorStatusName(actor) {
  return actor === state.player ? "吾郎" : actor?.name || "魔物";
}

function statusMessage(statusOrKey, kind, name) {
  const key = typeof statusOrKey === "string" ? statusOrKey : statusOrKey?.key;
  const template = statusSystem.definitionByKey(key)?.messages?.[kind];
  return template ? template.replaceAll("{name}", name) : "";
}

function announceStatus(actor, key, kind) {
  const definition = statusSystem.definitionByKey(key);
  if (!definition) return;
  const message = statusMessage(key, kind, actorStatusName(actor));
  if (message) addLog(message);
  if (kind === "apply") {
    addFloatingText(definition.mark, actor.x, actor.y, definition.color);
    playSound(key === "sleep" ? "sleep" : "poison");
  }
}

function applyStatus(actor, key, options = {}) {
  const result = statusSystem.apply(actor, key, { tags: actor?.tags, ...options });
  if (result.applied) announceStatus(actor, key, "apply");
  return result;
}

function clearStatusesFromDamage(actor) {
  for (const cleared of statusSystem.onDamage(actor)) {
    announceStatus(actor, cleared.key, "cleared");
  }
}

function applyPlayerStatusTick() {
  const results = statusSystem.tick(state.player);
  for (const result of results) {
    if (result.damage > 0 && state.player.hp > 0) {
      state.player.hp = Math.max(0, state.player.hp - result.damage);
      const definition = statusSystem.definitionByKey(result.key);
      addFloatingText(`-${result.damage}`, state.player.x, state.player.y, definition?.color || "#fb7185");
      startPlayerDamage();
      playSound("poisonDamage");
      clearStatusesFromDamage(state.player);
    }
    if (result.expired) announceStatus(state.player, result.key, "expire");
    if (state.player.hp <= 0) {
      handlePlayerDefeat(result.key === "poison" ? defeatReasons.poison : defeatReasons.fallbackEnemy);
      return;
    }
  }
}

function applyEnemyStatusTick(enemy) {
  const results = statusSystem.tick(enemy);
  for (const result of results) {
    if (result.damage > 0 && enemy.hp > 0) {
      const definition = statusSystem.definitionByKey(result.key);
      damageEnemy(enemy, result.damage, {
        direction: enemy.hitDirection || "down",
        color: definition?.color || "#fde68a",
        log: false,
      });
    }
    if (result.expired && enemy.hp > 0) announceStatus(enemy, result.key, "expire");
    if (enemy.hp <= 0) return;
  }
}

function gridToWorldX(x) {
  return x * TILE;
}

function gridToWorldY(y) {
  return y * TILE;
}

function worldToScreenX(x) {
  return Math.round(x - camera.x);
}

function worldToScreenY(y) {
  return Math.round(y - camera.y);
}

function gridToScreenX(x) {
  return worldToScreenX(gridToWorldX(x));
}

function gridToScreenY(y) {
  return worldToScreenY(gridToWorldY(y));
}

const dungeonTileRenderer = dungeonTileRendererModule.createRenderer({
  ctx,
  tileSize: TILE,
  sprites: sprites.tiles,
  drawSprite,
  tileKindAt,
  isWalkable,
  gridToScreenX,
  gridToScreenY,
  getFloor: () => state.floor,
});
const dungeonDebugOverlay = dungeonDebugOverlayModule.createRenderer({
  ctx,
  tileSize: TILE,
  gridToScreenX,
  gridToScreenY,
});

function addLog(text) {
  const li = document.createElement("li");
  li.textContent = text;
  ui.log.prepend(li);
  while (ui.log.children.length > 12) {
    ui.log.removeChild(ui.log.lastChild);
  }
}

function ensureAudioContext() {
  if (!sound.context) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    sound.context = new AudioContextClass();
    sound.master = sound.context.createGain();
    sound.master.gain.value = 0.16;
    sound.master.connect(sound.context.destination);
  }

  if (sound.context.state === "suspended") {
    sound.context.resume();
  }

  return sound.context;
}

function setSoundMuted(muted) {
  sound.muted = muted;
  if (ui.soundToggle) {
    ui.soundToggle.textContent = muted ? "音 OFF" : "音 ON";
    ui.soundToggle.setAttribute("aria-pressed", String(!muted));
  }

  if (muted) {
    stopMusic();
  } else {
    ensureAudioContext();
    startMusic();
  }
}

function playTone(frequency, duration = 0.08, type = "square", volume = 0.18, delay = 0) {
  if (sound.muted) return;
  const audio = ensureAudioContext();
  if (!audio || !sound.master) return;

  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(sound.master);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function playSound(name) {
  if (sound.muted) return;

  if (name === "move") {
    playTone(130, 0.035, "square", 0.05);
    return;
  }
  if (name === "attack") {
    playTone(220, 0.06, "sawtooth", 0.09);
    playTone(160, 0.05, "square", 0.06, 0.035);
    return;
  }
  if (name === "hit") {
    playTone(520, 0.045, "square", 0.11);
    return;
  }
  if (name === "damage") {
    playTone(96, 0.12, "sawtooth", 0.1);
    return;
  }
  if (name === "defeat") {
    playTone(420, 0.08, "square", 0.1);
    playTone(260, 0.1, "square", 0.09, 0.08);
    return;
  }
  if (name === "levelUp") {
    playTone(523, 0.07, "triangle", 0.09);
    playTone(659, 0.08, "triangle", 0.09, 0.06);
    playTone(784, 0.12, "square", 0.08, 0.13);
    return;
  }
  if (name === "treasure") {
    playTone(659, 0.06, "triangle", 0.08);
    playTone(880, 0.08, "triangle", 0.08, 0.07);
    return;
  }
  if (name === "spring") {
    playTone(349, 0.09, "sine", 0.07);
    playTone(523, 0.11, "sine", 0.07, 0.08);
    return;
  }
  if (name === "pickup") {
    playTone(440, 0.06, "square", 0.08);
    playTone(660, 0.07, "square", 0.08, 0.06);
    return;
  }
  if (name === "use") {
    playTone(392, 0.06, "triangle", 0.08);
    playTone(523, 0.08, "triangle", 0.08, 0.055);
    return;
  }
  if (name === "stairs") {
    playTone(659, 0.07, "square", 0.08);
    playTone(523, 0.07, "square", 0.08, 0.09);
    playTone(392, 0.08, "square", 0.08, 0.18);
    playTone(330, 0.14, "triangle", 0.08, 0.28);
    return;
  }
  if (name === "gameOver") {
    playTone(220, 0.14, "sawtooth", 0.1);
    playTone(165, 0.16, "sawtooth", 0.1, 0.14);
    playTone(110, 0.28, "sawtooth", 0.1, 0.3);
    return;
  }
  if (name === "menu") {
    playTone(330, 0.04, "square", 0.06);
    return;
  }
  if (name === "cursor") {
    playTone(260, 0.025, "square", 0.04);
    return;
  }
  if (name === "drop") {
    playTone(180, 0.08, "triangle", 0.06);
    return;
  }
  if (name === "throw") {
    playTone(300, 0.05, "triangle", 0.07);
    playTone(220, 0.06, "square", 0.05, 0.04);
    return;
  }
  if (name === "scroll") {
    playTone(494, 0.06, "sine", 0.07);
    playTone(587, 0.07, "sine", 0.07, 0.055);
    playTone(740, 0.09, "triangle", 0.06, 0.11);
    return;
  }
  if (name === "thunder") {
    playTone(140, 0.05, "sawtooth", 0.12);
    playTone(1180, 0.06, "square", 0.09, 0.03);
    playTone(90, 0.24, "sawtooth", 0.1, 0.08);
    return;
  }
  if (name === "slayer") {
    playTone(880, 0.05, "square", 0.1);
    playTone(1320, 0.08, "triangle", 0.09, 0.04);
    return;
  }
  if (name === "fail") {
    playTone(90, 0.08, "sawtooth", 0.06);
    return;
  }
  if (name === "encounter") {
    playTone(740, 0.05, "square", 0.1);
    playTone(988, 0.07, "square", 0.09, 0.05);
    return;
  }
  if (name === "strongPresence") {
    playTone(98, 0.11, "sawtooth", 0.08);
    playTone(73, 0.16, "triangle", 0.07, 0.1);
    return;
  }
  if (name === "strongEncounter") {
    playTone(147, 0.09, "sawtooth", 0.1);
    playTone(110, 0.12, "square", 0.09, 0.07);
    playTone(196, 0.14, "triangle", 0.08, 0.16);
    return;
  }
  if (name === "strongDefeat") {
    playTone(220, 0.08, "sawtooth", 0.09);
    playTone(330, 0.09, "triangle", 0.09, 0.07);
    playTone(494, 0.14, "square", 0.08, 0.15);
    return;
  }
  if (name === "moveCorridor") {
    playTone(102, 0.035, "square", 0.05);
    return;
  }
  if (name === "roomEnter") {
    playTone(392, 0.05, "triangle", 0.055);
    playTone(494, 0.07, "triangle", 0.05, 0.06);
    return;
  }
  if (name === "heartbeat") {
    playTone(72, 0.09, "sine", 0.13);
    playTone(56, 0.12, "sine", 0.11, 0.13);
    return;
  }
  if (name === "poison" || name === "poisonDamage") {
    playTone(name === "poison" ? 180 : 120, 0.1, "sawtooth", 0.07);
    return;
  }
  if (name === "sleep") {
    playTone(440, 0.08, "sine", 0.06);
    playTone(330, 0.12, "sine", 0.05, 0.08);
    return;
  }
  if (name === "ranged") {
    playTone(620, 0.05, "triangle", 0.07);
    playTone(420, 0.08, "sine", 0.06, 0.04);
  }
}

function startMusic() {
  if (sound.musicTimer || sound.muted) return;
  const notes = [110, 146.83, 164.81, 196, 164.81, 146.83];
  const dangerNotes = [98, 110, 130.81, 110, 103.83, 92.5];
  sound.musicTimer = window.setInterval(() => {
    if (sound.muted) return;
    const inDanger =
      state.player.hp > 0 && state.player.maxHp > 0 && state.player.hp / state.player.maxHp <= 0.35;
    const sequence = inDanger ? dangerNotes : notes;
    const note = sequence[sound.musicStep % sequence.length];
    playTone(note, inDanger ? 0.11 : 0.16, "triangle", inDanger ? 0.03 : 0.025);
    sound.musicStep += 1;
  }, 420);
}

function stopMusic() {
  if (!sound.musicTimer) return;
  window.clearInterval(sound.musicTimer);
  sound.musicTimer = null;
}

function isImageReady(image) {
  return image && image.complete && image.naturalWidth > 0;
}

function directionFromDelta(dx, dy) {
  if (dx > 0) return "right";
  if (dx < 0) return "left";
  if (dy > 0) return "down";
  if (dy < 0) return "up";
  return state.player.direction;
}

function directionToDelta(direction) {
  if (direction === "right") return { dx: 1, dy: 0 };
  if (direction === "left") return { dx: -1, dy: 0 };
  if (direction === "down") return { dx: 0, dy: 1 };
  return { dx: 0, dy: -1 };
}

function directionBetween(from, to) {
  return directionFromDelta(Math.sign(to.x - from.x), Math.sign(to.y - from.y));
}

function setPlayerDirection(dx, dy) {
  state.player.direction = directionFromDelta(dx, dy);
}

function canAcceptInput() {
  return (
    state.scene === "playing" &&
    !state.action &&
    !state.player.motion &&
    !state.gameOver.active &&
    !isMenuOpen() &&
    !floorTransition.active
  );
}

function isMenuOpen() {
  return Boolean(state.menu.type);
}

function startPlayerWalk(fromX, fromY, toX, toY, duration = 160) {
  state.player.motion = {
    type: "walk",
    fromX,
    fromY,
    toX,
    toY,
    age: 0,
    duration,
    gaitStart: state.player.gaitTime || 0,
  };
}

function startPlayerDamage(direction = state.player.direction) {
  state.player.hitTime = PLAYER_MOTION.damageDuration;
  state.player.hitDuration = PLAYER_MOTION.damageDuration;
  state.player.hitDirection = direction;
}

function clearPlayerMotion() {
  state.player.motion = null;
}

function updatePlayerMotion(delta) {
  const motion = state.player.motion;
  if (!motion) return;

  motion.age = Math.min(motion.duration, motion.age + delta);
  if (motion.type === "walk") {
    const progress = clamp(motion.age / Math.max(1, motion.duration), 0, 1);
    state.player.gaitTime = motion.gaitStart + progress * PLAYER_MOTION.walkContactInterval;
  }
  if (motion.age >= motion.duration) {
    clearPlayerMotion();
  }
}

function updatePlayerReaction(delta) {
  state.player.hitTime = Math.max(0, (state.player.hitTime || 0) - delta);
}

function getPlayerVisualGrid() {
  const motion = state.player.motion;
  if (!motion) {
    return { x: state.player.x, y: state.player.y, progress: 1, walking: false };
  }

  if (motion.type === "attack") {
    const progress = clamp(motion.age / motion.duration, 0, 1);
    const lunge = progress < 0.5 ? progress * 2 * 0.32 : (1 - progress) * 2 * 0.32;
    const delta = directionToDelta(motion.direction);
    return {
      x: state.player.x + delta.dx * lunge,
      y: state.player.y + delta.dy * lunge,
      progress,
      walking: false,
      attacking: true,
    };
  }

  if (motion.type !== "walk") {
    return { x: state.player.x, y: state.player.y, progress: 1, walking: false };
  }

  const progress = clamp(motion.age / motion.duration, 0, 1);
  const eased = 1 - Math.pow(1 - progress, 3);
  return {
    x: motion.fromX + (motion.toX - motion.fromX) * eased,
    y: motion.fromY + (motion.toY - motion.fromY) * eased,
    progress,
    walking: true,
  };
}

function getPlayerSprite() {
  const direction = state.player.direction;
  const visual = getPlayerVisualGrid();
  let action = "idle";
  let progress = 0;
  if (visual.attacking) {
    action = "attack";
    progress = visual.progress;
  } else if (visual.walking) {
    action = "walk";
    progress = visual.progress;
  }

  const clip = playerActorSystem.clipFor(sprites.player, action, direction);
  if (action === "walk") {
    return playerActorSystem.frameAtElapsed(clip, state.player.gaitTime)?.sprite || null;
  }
  return playerActorSystem.frameAtProgress(clip, progress)?.sprite || null;
}

function addFloatingText(text, x, y, color = "#ffffff") {
  effects.push({
    type: "floatingText",
    text,
    x,
    y,
    age: 0,
    duration: 650,
    color,
  });
}

function addAlertEffect(x, y, variant = "normal") {
  effects.push({
    type: "alert",
    variant,
    x,
    y,
    age: 0,
    duration: 620,
  });
}

function updateEnemyEncounters() {
  if (state.gameOver.active) return;

  let normalEncountered = false;
  let strongEncountered = false;
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue;
    const visible = isVisibleTile(enemy.x, enemy.y);
    if (visible && !enemy.spotted) {
      enemy.spotted = true;
      if (!enemy.encounterAnnounced) {
        enemy.encounterAnnounced = true;
        const strong = enemy.encounterRank === "strong";
        addAlertEffect(enemy.x, enemy.y, strong ? "strong" : "normal");
        addLog(resolveEnemyEncounterMessage(enemy));
        if (strong) {
          strongEncountered = true;
          startFlash("rgba(190,24,93,0.2)", 190);
          startCameraShake(170, 3);
          stopDash();
        } else {
          normalEncountered = true;
        }
      }
    } else if (!visible && enemy.spotted) {
      enemy.spotted = false;
    }
  }

  if (strongEncountered) {
    playSound("strongEncounter");
  } else if (normalEncountered) {
    playSound("encounter");
  }
}

function addSlashEffect(x, y, direction) {
  effects.push({
    type: "slash",
    x,
    y,
    direction,
    age: 0,
    duration: 140,
  });
}

function addImpactEffect(x, y) {
  effects.push({
    type: "impact",
    x,
    y,
    age: 0,
    duration: 140,
  });
}

function addThrowEffect(item, toX, toY) {
  effects.push({
    type: "throwItem",
    icon: itemTypes[item.type].icon,
    fromX: state.player.x,
    fromY: state.player.y,
    x: toX,
    y: toY,
    age: 0,
    duration: 190,
  });
}

function addMagicBoltEffect(from, to, color) {
  effects.push({
    type: "magicBolt",
    fromX: from.x,
    fromY: from.y,
    x: to.x,
    y: to.y,
    color,
    age: 0,
    duration: 220,
  });
}

function addDefeatEffect(enemy) {
  effects.push({
    type: "defeat",
    sprite: enemy.sprite,
    x: enemy.x,
    y: enemy.y,
    age: 0,
    duration: 300,
  });
}

function addMonsterBurstEffect(enemy, variant = "hit") {
  effects.push({
    type: "monsterBurst",
    variant,
    sprite: enemy.sprite,
    x: enemy.x,
    y: enemy.y,
    age: 0,
    duration: variant === "attack" ? 180 : 220,
  });
}

function startHitStop(duration) {
  runtime.hitStop = Math.max(runtime.hitStop, duration);
}

function startCameraShake(duration = 120, strength = 2) {
  camera.shakeTime = duration;
  camera.shakeDuration = duration;
  camera.shakeStrength = strength;
}

function startFlash(color = "rgba(255,255,255,0.25)", duration = 120) {
  overlay.flashTime = duration;
  overlay.flashDuration = duration;
  overlay.flashColor = color;
}

function clearTransientVisuals() {
  effects.length = 0;
  state.action = null;
  closeMenu();
  state.gameOver.active = false;
  state.gameOver.age = 0;
  state.gameOver.reason = "";
  clearPlayerMotion();
  camera.x = 0;
  camera.y = 0;
  camera.shakeTime = 0;
  camera.shakeDuration = 0;
  overlay.flashTime = 0;
  overlay.flashDuration = 0;
  runtime.hitStop = 0;
  floorTransition.active = false;
  floorTransition.age = 0;
  floorTransition.floorGenerated = false;
  state.player.hitTime = 0;
  state.player.hitDuration = 0;
}

function equippedNameForSlot(slot) {
  const item = equippedItem(slot);
  return item ? itemSystem.displayName(item) : "なし";
}

function currentInventoryItem() {
  return state.player.inventory[state.menu.selectedIndex] || null;
}

function openInventoryMenu() {
  if (!canAcceptInput() || state.player.hp <= 0) return;
  state.menu.type = "inventory";
  state.menu.selectedIndex = clamp(state.menu.selectedIndex, 0, Math.max(0, state.player.inventory.length - 1));
  playSound("menu");
}

function closeMenu() {
  state.menu.type = null;
  state.menu.selectedIndex = 0;
}

function moveMenuCursor(delta) {
  if (state.menu.type !== "inventory") return;
  const count = state.player.inventory.length;
  if (count === 0) return;
  state.menu.selectedIndex = (state.menu.selectedIndex + delta + count) % count;
  playSound("cursor");
}

function confirmInventoryMenu() {
  if (state.menu.type !== "inventory") return;
  const item = currentInventoryItem();
  if (!item) {
    playSound("fail");
    return;
  }
  const index = state.menu.selectedIndex;
  closeMenu();
  useInventorySlot(index);
}

function dropInventoryItem(index) {
  const fromInventoryMenu = state.menu.type === "inventory";
  if (!fromInventoryMenu && (!canAcceptInput() || state.player.hp <= 0)) return;
  const item = state.player.inventory[index];
  if (!item) {
    playSound("fail");
    return;
  }

  if (itemAt(state.player.x, state.player.y)) {
    playSound("fail");
    addLog("足元に物があって置けない。");
    return;
  }

  const label = itemSystem.displayName(item);
  removeInventoryItem(item);
  state.items.push({
    id: item.id,
    type: item.type,
    upgrade: item.upgrade || 0,
    uses: item.uses,
    x: state.player.x,
    y: state.player.y,
  });
  if (fromInventoryMenu) {
    state.menu.selectedIndex = clamp(index, 0, Math.max(0, state.player.inventory.length - 1));
  }
  playSound("drop");
  addLog(`${label}を置いた。`);
  if (fromInventoryMenu) closeMenu();
}

function handleMenuInput(key) {
  if (key === "escape" || key === "i") {
    closeMenu();
    playSound("menu");
    return;
  }
  if (key === "arrowup" || key === "w") {
    moveMenuCursor(-1);
    return;
  }
  if (key === "arrowdown" || key === "s") {
    moveMenuCursor(1);
    return;
  }
  if (key === "enter") {
    confirmInventoryMenu();
    return;
  }
  if (key === "d") {
    dropInventoryItem(state.menu.selectedIndex);
    return;
  }
  if (key === "t") {
    throwInventoryItem(state.menu.selectedIndex);
  }
}

function defeatReasonFromEnemy(enemy) {
  if (!enemy) return defeatReasons.fallbackEnemy;
  return monsterSystem.definitionByKey(enemy.sprite).defeatText || `${enemy.name}に倒された`;
}

function startGameOver(reason) {
  if (state.gameOver.active) return;

  state.player.hp = 0;
  state.action = null;
  stopDash();
  closeMenu();
  clearPlayerMotion();
  state.gameOver.active = true;
  state.gameOver.age = 0;
  state.gameOver.reason = reason;
  finalizeRunResult();
  playSound("gameOver");
  startCameraShake(260, 6);
  startFlash("rgba(185, 28, 28, 0.42)", 260);
  addLog(`${reason} Rキーで再挑戦、Enterキーで結果を見る。`);
}

function handlePlayerDefeat(reason) {
  if (state.player.hp <= 0) {
    startGameOver(reason);
  }
}

function splitTextByLength(text, maxLength) {
  const lines = [];
  for (let index = 0; index < text.length; index += maxLength) {
    lines.push(text.slice(index, index + maxLength));
  }
  return lines;
}

function updateCameraTarget() {
  const visual = getPlayerVisualGrid();
  const playerCenterX = gridToWorldX(visual.x) + TILE / 2;
  const playerCenterY = gridToWorldY(visual.y) + TILE / 2;
  const mapWidth = COLS * TILE;
  const mapHeight = ROWS * TILE;

  camera.x = clamp(playerCenterX - canvas.width / 2, 0, Math.max(0, mapWidth - canvas.width));
  camera.y = clamp(playerCenterY - canvas.height / 2, 0, Math.max(0, mapHeight - canvas.height));
}

function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS;
}

function encounterRankProfile(rank) {
  return encounterData.rankProfiles[rank] || encounterData.rankProfiles.normal;
}

function createEnemy(type, x, y, options = {}) {
  const rank = options.encounterRank || "normal";
  return monsterSystem.createEnemy(type, x, y, state.floor, {
    ...options,
    encounterRank: rank,
    rankProfile: encounterRankProfile(rank),
  });
}

function isSameRoom(a, b) {
  return a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function roomsOverlap(a, b) {
  if (!a || !b) return false;
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function specialEncounterRoomIsEligible(room, { startRoom, stairRoom, table }) {
  if (isSameRoom(room, startRoom) || isSameRoom(room, stairRoom)) return false;
  if (roomsOverlap(room, startRoom) || roomsOverlap(room, stairRoom)) return false;
  return room.w >= (table.minRoomW || 1) && room.h >= (table.minRoomH || 1);
}

function roomContains(room, x, y) {
  return x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
}

function tileKey(x, y) {
  return `${x},${y}`;
}

function tileKindAt(x, y) {
  if (!inBounds(x, y) || !state.tileKinds[y]) return "wall";
  return state.tileKinds[y][x] || "wall";
}

function computeVisibleTiles() {
  state.visibleTiles = dungeonVisibility.compute(
    {
      map: state.map,
      tileKinds: state.tileKinds,
      rooms: state.rooms,
      corridors: state.corridors,
      doorways: state.doorways,
    },
    state.player
  );

  for (const key of state.visibleTiles) {
    state.exploredTiles.add(key);
  }
  if (!state.stairsSeen && state.visibleTiles.has(tileKey(state.stairs.x, state.stairs.y))) {
    state.stairsSeen = true;
  }
}

function isVisibleTile(x, y) {
  return state.visibleTiles.has(tileKey(x, y));
}

function isExploredTile(x, y) {
  return state.exploredTiles.has(tileKey(x, y));
}

function resetVisibilityFade() {
  visibilityFade.levels = Array.from({ length: ROWS }, () => new Array(COLS).fill(1));
}

function hasVisibleNeighbor(x, y) {
  return (
    isVisibleTile(x + 1, y) ||
    isVisibleTile(x - 1, y) ||
    isVisibleTile(x, y + 1) ||
    isVisibleTile(x, y - 1)
  );
}

function visibilityDarknessTarget(x, y) {
  if (isVisibleTile(x, y)) return 0;
  const softened = hasVisibleNeighbor(x, y);
  if (isExploredTile(x, y)) {
    return softened ? EXPLORED_DARKNESS * 0.55 : EXPLORED_DARKNESS;
  }
  return softened ? UNEXPLORED_DARKNESS * 0.7 : UNEXPLORED_DARKNESS;
}

function updateVisibilityFade(delta) {
  if (!visibilityFade.levels.length) return;
  const blend = clamp(delta / VISIBILITY_FADE_MS, 0, 1);
  for (let y = 0; y < ROWS; y++) {
    const row = visibilityFade.levels[y];
    for (let x = 0; x < COLS; x++) {
      const target = visibilityDarknessTarget(x, y);
      row[x] += (target - row[x]) * blend;
    }
  }
}

function floorDarknessTint() {
  const themeTint = state.floorTheme?.darkness;
  if (
    themeTint &&
    Number.isFinite(themeTint.r) &&
    Number.isFinite(themeTint.g) &&
    Number.isFinite(themeTint.b)
  ) {
    return themeTint;
  }
  if (state.floor >= 7) return { r: 26, g: 4, b: 9 };
  if (state.floor >= 4) return { r: 12, g: 4, b: 24 };
  return { r: 3, g: 7, b: 18 };
}

function eventRoomAt(x, y) {
  return state.eventRooms.find((eventRoom) => roomContains(eventRoom.room, x, y));
}

function eventObjectAt(x, y) {
  return state.eventObjects.find((object) => object.x === x && object.y === y);
}

function specialEncounterById(encounterId) {
  if (!encounterId || state.specialEncounter?.id !== encounterId) return null;
  return state.specialEncounter;
}

function resolveSpecialEncounterMessage(encounter, kind) {
  if (!encounter) return "";
  const monster = monsterSystem.definitionByKey(encounter.monsterKey);
  return specialEncounterSystem.resolveMessage({
    encounter,
    monster,
    rankProfile: encounterRankProfile(encounter.rank),
    kind,
    name: monster.name,
  });
}

function resolveEnemyEncounterMessage(enemy) {
  const monster = monsterSystem.definitionByKey(enemy.sprite);
  return specialEncounterSystem.resolveMessage({
    encounter: {
      rank: enemy.encounterRank,
      messages: enemy.encounterMessages,
    },
    monster,
    rankProfile: encounterRankProfile(enemy.encounterRank),
    kind: "encounter",
    name: enemy.name,
  });
}

function eventTableForCurrentFloor() {
  return tableForFloor(floorEventTables, state.floor);
}

function eventRoomType(type) {
  return eventRoomTypes[type] || null;
}

function eventObjectType(type) {
  return eventObjectTypes[type] || null;
}

function treasureRewardTableForCurrentFloor() {
  return tableForFloor(treasureRewardTables, state.floor);
}

function selectEventRooms(rooms, startRoom, stairRoom) {
  state.eventObjects = [];
  state.specialEncounter = null;
  const specialResult = specialEncounterSystem.selectEncounter({
    tables: encounterData.specialEncounterTables,
    floor: state.floor,
    rooms,
    startRoom,
    stairRoom,
    nextId: nextEventId,
  });
  if (specialResult.encounter) {
    state.specialEncounter = specialResult.encounter;
    state.eventRooms = [specialResult.eventRoom];
    nextEventId = specialResult.nextId;
    return;
  }

  selectNormalEventRooms(rooms, startRoom, stairRoom);
}

function selectNormalEventRooms(rooms, startRoom, stairRoom) {
  const result = dungeonEvents.selectRooms({
    rooms,
    startRoom,
    stairRoom,
    table: eventTableForCurrentFloor(),
    nextId: nextEventId,
    roomRequirements: state.floorTheme?.eventRoom,
  });
  state.eventRooms = result.eventRooms;
  nextEventId = result.nextId;
}

function eventObjectPlacementBlocked(x, y) {
  if (!isWalkable(x, y)) return true;
  if (state.player.x === x && state.player.y === y) return true;
  if (state.stairs.x === x && state.stairs.y === y) return true;
  if (enemyAt(x, y) || itemAt(x, y)) return true;
  return Boolean(eventObjectAt(x, y));
}

function placeEventObjects() {
  const result = dungeonEvents.placeObjects({
    eventRooms: state.eventRooms,
    isBlocked: eventObjectPlacementBlocked,
    nextId: nextEventId,
  });
  state.eventObjects = result.eventObjects;
  nextEventId = result.nextId;
}

function buildFloorLayout(theme) {
  return dungeonLayoutBuilder.buildFloorLayout({ generation: theme.generation });
}

function generateFloor() {
  state.floorTheme = selectFloorTheme(state.floor);
  state.stats.deepestFloor = Math.max(state.stats.deepestFloor, state.floor);
  state.stats.themesSeen.add(state.floorTheme.key);
  const layout = buildFloorLayout(state.floorTheme);

  state.map = layout.map;
  state.tileKinds = layout.tileKinds;
  state.rooms = layout.rooms;
  state.corridors = layout.corridors;
  state.doorways = layout.doorways;
  state.exploredTiles = new Set();
  state.stairsSeen = false;
  minimap.renderedKey = "";
  dash.active = false;
  resetVisibilityFade();
  state.action = null;
  const start = layout.rooms[0];
  start.visited = true;
  state.player.x = start.cx;
  state.player.y = start.cy;
  state.player.hitTime = 0;
  state.player.hitDuration = 0;
  state.player.hitDirection = state.player.direction;
  clearPlayerMotion();
  updateCameraTarget();

  const stairRoom = layout.rooms[layout.rooms.length - 1];
  state.stairs = { x: stairRoom.cx, y: stairRoom.cy };

  selectEventRooms(layout.rooms, start, stairRoom);
  placeEventObjects();
  placeEnemies(layout.rooms);
  placeSpecialEncounterEnemy();
  positionDebugPlayerNearSpecialEncounter();
  placeDebugMonsterNearPlayer();
  placeItems(layout.rooms);
  placeEventRewards();
  computeVisibleTiles();
  announceSpecialEncounterPresence();
  if (debug.enabled && debug.encounterStart) {
    handleEventRoomDiscoveryAtPlayer();
  }
}

function isWalkable(x, y) {
  if (!inBounds(x, y)) return false;
  return state.map[y][x] === ".";
}

function enemyAt(x, y) {
  return state.enemies.find((e) => e.x === x && e.y === y && e.hp > 0);
}

function itemAt(x, y) {
  return state.items.find((item) => item.x === x && item.y === y);
}

function isEnemyPlacementBlocked(x, y) {
  if (!isWalkable(x, y)) return true;
  if (state.player.x === x && state.player.y === y) return true;
  if (state.stairs.x === x && state.stairs.y === y) return true;
  if (eventObjectAt(x, y)) return true;
  return Boolean(enemyAt(x, y));
}

function equippedItem(slot) {
  const equippedId = state.player.equipment[slot];
  if (!equippedId) return null;
  const item = state.player.inventory.find((entry) => entry.id === equippedId);
  if (!item || itemSystem.equipSlotOf(item.type) !== slot) return null;
  return item;
}

function equippedWeapon() {
  return equippedItem("weapon");
}

function equippedShield() {
  return equippedItem("shield");
}

function isEquipped(item) {
  return Boolean(item) && Object.values(state.player.equipment).includes(item.id);
}

function weaponAttackBonus() {
  const weapon = equippedWeapon();
  return weapon ? itemSystem.attackBonus(weapon) : 0;
}

function shieldDefenseBonus() {
  const shield = equippedShield();
  return shield ? itemSystem.defenseBonus(shield) : 0;
}

function playerAttackPower() {
  return state.player.atk + weaponAttackBonus();
}

function playerDefensePower() {
  return state.player.def + shieldDefenseBonus();
}

function slayerBonusAgainst(enemy) {
  const weapon = equippedWeapon();
  if (!weapon || !enemy) return 0;
  return itemSystem.slayerBonusFor(weapon, enemy.tags);
}

function placeEnemies(rooms) {
  state.enemies = [];
  const table = tableForFloor(floorEnemyTables, state.floor);
  if (!table?.entries?.length) return;
  const candidates = rooms
    .slice(1)
    .filter((room) => !state.specialEncounter || !isSameRoom(room, state.specialEncounter.room));
  const count = scaledSpawnCount(table.count, state.floorTheme?.enemyCountScale);
  let attempts = 0;

  while (state.enemies.length < count && attempts < 160 && candidates.length > 0) {
    attempts += 1;
    const room = candidates[rng(0, candidates.length - 1)];
    const x = rng(room.x, room.x + room.w - 1);
    const y = rng(room.y, room.y + room.h - 1);

    if (isEnemyPlacementBlocked(x, y)) continue;
    const entry = weightedPickEntry(table.entries);
    if (!entry?.type) break;
    const type = monsterTypeByKey(entry.type);
    state.enemies.push(createEnemy(type, x, y, { encounterRank: entry.rank || "normal" }));
  }
}

function placeSpecialEncounterEnemy() {
  const encounter = state.specialEncounter;
  if (!encounter) return;
  const position = specialEncounterSystem.findPlacement(encounter, isEnemyPlacementBlocked);
  if (!position) {
    state.eventRooms = state.eventRooms.filter((room) => room.encounterId !== encounter.id);
    state.specialEncounter = null;
    state.eventObjects = [];
    selectNormalEventRooms(state.rooms, state.rooms[0], state.rooms[state.rooms.length - 1]);
    placeEventObjects();
    return;
  }

  const type = monsterTypeByKey(encounter.monsterKey);
  state.enemies.push(
    createEnemy(type, position.x, position.y, {
      encounterRank: encounter.rank,
      encounterId: encounter.id,
      encounterMessages: encounter.messages,
      rewardProfile: encounter.rewardProfile,
    })
  );
}

function positionDebugPlayerNearSpecialEncounter() {
  if (!debug.enabled || !debug.encounterStart) return;
  applyDebugEncounterLoadout();
  const enemy = state.enemies.find((candidate) => candidate.encounterId === state.specialEncounter?.id);
  if (!enemy) return;
  const positionsBySide = {
    left: { x: enemy.x - debug.encounterDistance, y: enemy.y },
    right: { x: enemy.x + debug.encounterDistance, y: enemy.y },
    above: { x: enemy.x, y: enemy.y - debug.encounterDistance },
    below: { x: enemy.x, y: enemy.y + debug.encounterDistance },
  };
  const preferred = positionsBySide[debug.encounterSide];
  const positions = [preferred, ...Object.values(positionsBySide).filter((position) => position !== preferred)];
  const position = positions.find(
    (candidate) => isWalkable(candidate.x, candidate.y) && !enemyAt(candidate.x, candidate.y)
  );
  if (!position) return;
  state.player.x = position.x;
  state.player.y = position.y;
  updateCameraTarget();
}

function placeDebugMonsterNearPlayer() {
  if (!debug.enabled || !debug.monsterKey) return;
  const distance = debug.encounterDistance;
  const positionsBySide = {
    left: { x: state.player.x - distance, y: state.player.y },
    right: { x: state.player.x + distance, y: state.player.y },
    above: { x: state.player.x, y: state.player.y - distance },
    below: { x: state.player.x, y: state.player.y + distance },
  };
  const preferred = positionsBySide[debug.encounterSide];
  const positions = [preferred, ...Object.values(positionsBySide).filter((position) => position !== preferred)];
  const position = positions.find((candidate) => isWalkable(candidate.x, candidate.y));
  if (!position) return;
  const type = monsterTypeByKey(debug.monsterKey);
  state.enemies = [createEnemy(type, position.x, position.y)];
}

function applyDebugEncounterLoadout() {
  if (!debug.loadout) return;
  const level = levelEntry(3);
  state.player.level = level.level;
  state.player.maxHp = level.maxHp;
  state.player.hp = level.maxHp;
  state.player.atk = level.atk;
  state.player.def = level.def;
  const weapon = createItemInstance("ironSword");
  const shield = createItemInstance("woodenShield");
  state.player.inventory = [weapon, shield];
  state.player.equipment.weapon = weapon.id;
  state.player.equipment.shield = shield.id;
}

function announceSpecialEncounterPresence() {
  const encounter = state.specialEncounter;
  if (!encounter) return;
  const message = resolveSpecialEncounterMessage(encounter, "floorPresence");
  if (message) addLog(message);
  if (encounter.rank === "strong") playSound("strongPresence");
}

function randomItemType() {
  const table = tableForFloor(floorItemTables, state.floor);
  return table?.entries?.length ? weightedPick(table.entries) : null;
}

// Every item instance, on the floor or in the bag, is built here so that
// individual state such as the upgrade level always travels with the item.
function createItemInstance(type, options = {}) {
  const definition = itemTypes[type];
  const item = {
    id: nextItemId,
    type,
    upgrade: itemSystem.clampUpgrade(type, options.upgrade || 0),
  };
  if (definition?.kind === "wand") {
    item.uses = Number.isFinite(options.uses) ? Math.max(0, Math.floor(options.uses)) : definition.uses || 0;
  }
  nextItemId += 1;
  if (Number.isFinite(options.x) && Number.isFinite(options.y)) {
    item.x = options.x;
    item.y = options.y;
  }
  return item;
}

function isItemPlacementBlocked(x, y) {
  if (!isWalkable(x, y)) return true;
  if (state.player.x === x && state.player.y === y) return true;
  if (state.stairs.x === x && state.stairs.y === y) return true;
  if (eventObjectAt(x, y)) return true;
  if (enemyAt(x, y)) return true;
  return Boolean(itemAt(x, y));
}

function placeItems(rooms) {
  state.items = [];
  const table = tableForFloor(floorItemTables, state.floor);
  if (!table?.entries?.length || !Array.isArray(table.count)) return;
  const candidates = rooms
    .slice(1)
    .filter((room) => !state.specialEncounter || !isSameRoom(room, state.specialEncounter.room));
  const count = scaledSpawnCount(table.count, state.floorTheme?.itemCountScale);
  let attempts = 0;

  while (state.items.length < count && attempts < 120 && candidates.length > 0) {
    attempts += 1;
    const room = candidates[rng(0, candidates.length - 1)];
    const x = rng(room.x, room.x + room.w - 1);
    const y = rng(room.y, room.y + room.h - 1);

    if (isItemPlacementBlocked(x, y)) continue;
    const type = randomItemType();
    if (!type || !itemTypes[type]) break;
    state.items.push(createItemInstance(type, { x, y }));
  }
}

function placeTreasureRoomRewards(eventRoom) {
  const table = treasureRewardTableForCurrentFloor();
  if (!table?.entries?.length || !Array.isArray(table.count)) return;
  const count = rng(table.count[0], table.count[1]);
  let placed = 0;
  let attempts = 0;

  while (placed < count && attempts < 80) {
    attempts += 1;
    const x = rng(eventRoom.room.x, eventRoom.room.x + eventRoom.room.w - 1);
    const y = rng(eventRoom.room.y, eventRoom.room.y + eventRoom.room.h - 1);

    if (isItemPlacementBlocked(x, y)) continue;
    const type = weightedPick(table.entries);
    if (!type || !itemTypes[type]) break;
    state.items.push(createItemInstance(type, { x, y }));
    placed += 1;
  }
}

function placeEventRewards() {
  for (const eventRoom of state.eventRooms) {
    const definition = eventRoomType(eventRoom.type);
    if (definition && definition.placeRewards) {
      definition.placeRewards(eventRoom);
    }
  }
}

function rewardPlacementPositions(x, y) {
  const positions = [{ x, y }];
  for (let radius = 1; radius <= 2; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        positions.push({ x: x + dx, y: y + dy });
      }
    }
  }
  return positions;
}

function placeEnemyGuaranteedReward(enemy) {
  if (!enemy.rewardProfile) return null;
  const profile = encounterData.rewardProfiles[enemy.rewardProfile];
  if (!profile?.entries?.length) return null;
  const position = rewardPlacementPositions(enemy.x, enemy.y).find(
    (candidate) => !isItemPlacementBlocked(candidate.x, candidate.y)
  );
  if (!position) {
    addLog("強敵の落とし物を置ける場所がなかった。");
    return null;
  }
  const entry = weightedPickEntry(profile.entries);
  if (!entry?.type || !itemTypes[entry.type]) return null;
  const item = createItemInstance(entry.type, { x: position.x, y: position.y, upgrade: entry.upgrade });
  state.items.push(item);
  addLog(`${itemSystem.displayName(item)}を落とした！`);
  return item;
}

function handleEnemyDefeat(enemy) {
  state.stats.defeated += 1;
  const strong = enemy.countsAsStrongDefeat;
  if (strong) {
    state.stats.strongDefeated += 1;
    playSound("strongDefeat");
    addDefeatEffect(enemy);
    addFloatingText("強敵撃破", enemy.x, enemy.y, "#fde047");
    addLog(`強敵の${enemy.name}をたおした！`);
    startHitStop(170);
    startCameraShake(220, 5);
    startFlash("rgba(250,204,21,0.2)", 210);
    placeEnemyGuaranteedReward(enemy);
    if (state.specialEncounter?.id === enemy.encounterId) {
      state.specialEncounter.completed = true;
    }
  } else {
    playSound("defeat");
    addDefeatEffect(enemy);
    addFloatingText("撃破", enemy.x, enemy.y, "#fca5a5");
    addLog(`${enemy.name}をたおした！`);
  }
  gainExp(enemy.exp);
}

function damageEnemy(enemy, amount, options = {}) {
  if (!enemy || enemy.hp <= 0) return { damaged: false, killed: false };
  const damage = Math.max(0, Math.floor(amount || 0));
  if (damage <= 0) return { damaged: false, killed: false };

  enemy.hp = Math.max(0, enemy.hp - damage);
  enemy.hitTime = 180;
  enemy.hitDuration = 180;
  enemy.hitDirection = options.direction || directionBetween(state.player, enemy);
  addMonsterBurstEffect(enemy, "hit");
  addImpactEffect(enemy.x, enemy.y);
  addFloatingText(String(damage), enemy.x, enemy.y, options.color || "#fde68a");
  clearStatusesFromDamage(enemy);
  if (options.log) addLog(options.log.replaceAll("{damage}", String(damage)).replaceAll("{name}", enemy.name));

  if (enemy.hp <= 0) handleEnemyDefeat(enemy);
  return { damaged: true, killed: enemy.hp <= 0, damage };
}

function tryApplyEnemyOnHitStatus(enemy) {
  const onHitStatus = enemy?.onHitStatus;
  if (!onHitStatus?.key || state.player.hp <= 0) return;
  if (rng(1, 100) > Math.max(0, onHitStatus.chance || 0)) return;
  applyStatus(state.player, onHitStatus.key);
}

function damagePlayerFromEnemy(enemy, amount, logText) {
  const damage = Math.max(1, Math.floor(amount || 1));
  state.player.hp = Math.max(0, state.player.hp - damage);
  startPlayerDamage(directionBetween(enemy, state.player));
  addFloatingText(String(damage), state.player.x, state.player.y, "#fb7185");
  playSound("damage");
  startCameraShake();
  startFlash("rgba(239,68,68,0.22)", 120);
  addLog(logText.replaceAll("{damage}", String(damage)).replaceAll("{name}", enemy.name));
  clearStatusesFromDamage(state.player);
  tryApplyEnemyOnHitStatus(enemy);
  handlePlayerDefeat(defeatReasonFromEnemy(enemy));
}

function buildPlayerAttackResult(enemy) {
  const slayerBonus = slayerBonusAgainst(enemy);
  const damage = Math.max(1, playerAttackPower() + slayerBonus + rng(0, 2));
  const killed = enemy.hp - damage <= 0;
  const counterDamage = killed ? 0 : Math.max(1, enemy.atk - playerDefensePower() + rng(0, 1));
  return { damage, killed, counterDamage, slayerBonus };
}

function startPlayerAttack(enemy) {
  const direction = directionBetween(state.player, enemy);
  state.player.direction = direction;
  playSound("attack");
  const result = buildPlayerAttackResult(enemy);
  const duration = result.killed ? 300 : 430;
  state.action = {
    type: "playerAttack",
    age: 0,
    duration,
    target: enemy,
    direction,
    result,
    appliedSlash: false,
    appliedHit: false,
    appliedCounter: false,
  };
  state.player.motion = {
    type: "attack",
    age: 0,
    duration: 240,
    direction,
  };
}

function finishAction() {
  const finished = state.action;
  state.action = null;
  clearPlayerMotion();

  if (finished && finished.type === "playerAttack") {
    tickTurn({ skipEnemy: finished.target });
  }
}

function applyPlayerAttackHit(action) {
  if (action.appliedHit) return;

  const enemy = action.target;
  action.appliedHit = true;
  if (!enemy || enemy.hp <= 0) return;

  playSound(action.result.slayerBonus > 0 ? "slayer" : "hit");
  startHitStop(action.result.killed ? 130 : 60);
  startCameraShake(90, action.result.killed ? 4 : 2);
  if (action.result.slayerBonus > 0) {
    const weapon = equippedWeapon();
    addFloatingText("特効", enemy.x, enemy.y - 1, "#c084fc");
    startFlash("rgba(192,132,252,0.18)", 150);
    addLog(`${itemSystem.displayName(weapon)}が${itemSystem.slayerLabelFor(weapon)}に効いた！`);
  }
  damageEnemy(enemy, action.result.damage, {
    direction: action.direction,
    log: "{name}に{damage}ダメージ。",
  });

}

function applyEnemyCounter(action) {
  if (action.appliedCounter || action.result.killed) return;

  const enemy = action.target;
  action.appliedCounter = true;
  if (!enemy || enemy.hp <= 0 || state.player.hp <= 0) return;

  enemy.counterTime = 140;
  enemy.counterDuration = 140;
  enemy.counterDirection = directionBetween(enemy, state.player);
  addMonsterBurstEffect(enemy, "attack");
  damagePlayerFromEnemy(enemy, action.result.counterDamage, "{name}の反撃！ 吾郎は{damage}ダメージを受けた。");
}

function updateAction(delta) {
  const action = state.action;
  if (!action) return;

  action.age += delta;

  if (action.type === "playerAttack") {
    if (!action.appliedSlash && action.age >= 70) {
      action.appliedSlash = true;
      addSlashEffect(action.target.x, action.target.y, action.direction);
    }
    if (action.age >= 95) {
      applyPlayerAttackHit(action);
    }
    if (action.age >= 280) {
      applyEnemyCounter(action);
    }
  }

  if (action.age >= action.duration) {
    finishAction();
  }
}

function isBlockedForEnemy(x, y, enemy) {
  if (!isWalkable(x, y)) return true;
  const occupant = enemyAt(x, y);
  if (occupant && occupant !== enemy) return true;
  const encounter = specialEncounterById(enemy?.encounterId);
  return Boolean(encounter && !specialEncounterSystem.containsPosition(encounter, x, y));
}

function straightPathTo(from, to, range) {
  const dx = Math.sign(to.x - from.x);
  const dy = Math.sign(to.y - from.y);
  if (dx !== 0 && dy !== 0) return null;
  const distance = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
  if (distance === 0 || distance > range) return null;

  const path = [];
  let x = from.x;
  let y = from.y;
  for (let step = 0; step < distance; step++) {
    x += dx;
    y += dy;
    if (!isWalkable(x, y)) return null;
    if ((x !== to.x || y !== to.y) && enemyAt(x, y)) return null;
    path.push({ x, y });
  }
  return path;
}

function performEnemyMelee(enemy) {
  const damage = Math.max(1, enemy.atk - playerDefensePower() + rng(0, 1));
  enemy.counterTime = 140;
  enemy.counterDuration = 140;
  enemy.counterDirection = directionBetween(enemy, state.player);
  addMonsterBurstEffect(enemy, "attack");
  damagePlayerFromEnemy(enemy, damage, "{name}の攻撃！ {damage}ダメージ。");
}

function performEnemyRanged(enemy) {
  const damage = Math.max(1, (enemy.rangedAtk || enemy.atk) - playerDefensePower() + rng(0, 1));
  enemy.counterTime = 140;
  enemy.counterDuration = 140;
  enemy.counterDirection = directionBetween(enemy, state.player);
  addMonsterBurstEffect(enemy, "attack");
  addMagicBoltEffect(enemy, state.player, "#f5d0fe");
  playSound("ranged");
  damagePlayerFromEnemy(enemy, damage, "{name}の胞子弾！ {damage}ダメージ。");
}

function performEnemyIntent(enemy, intent) {
  if (!intent || intent.type === "wait") return;
  if (intent.type === "move") {
    if (
      (intent.x !== state.player.x || intent.y !== state.player.y) &&
      !isBlockedForEnemy(intent.x, intent.y, enemy)
    ) {
      enemy.moveFromX = enemy.x;
      enemy.moveFromY = enemy.y;
      enemy.x = intent.x;
      enemy.y = intent.y;
      enemy.moveTime = 180;
      enemy.moveDuration = 180;
    }
    return;
  }
  if (intent.type === "melee") {
    performEnemyMelee(enemy);
    return;
  }
  if (intent.type === "ranged") performEnemyRanged(enemy);
}

function moveEnemies(options = {}) {
  for (const e of state.enemies) {
    if (state.gameOver.active) return;
    if (options.skipEnemy === e) continue;
    if (e.hp <= 0) continue;
    const blockedBeforeTick = statusSystem.blocksAction(e);
    applyEnemyStatusTick(e);
    if (e.hp <= 0) continue;
    if (blockedBeforeTick || statusSystem.blocksAction(e)) continue;

    const intent = monsterAi.decide(e, {
      player: { x: state.player.x, y: state.player.y },
      isBlockedForEnemy,
      straightPathTo,
      rng: Math.random,
    });
    performEnemyIntent(e, intent);
  }
}

function tickTurn(options = {}) {
  if (state.player.hp <= 0) return;
  state.stats.turns += 1;
  state.player.hunger = Math.max(0, state.player.hunger - 1);

  const starved = state.player.hunger === 0;
  if (starved) {
    state.player.hp = Math.max(0, state.player.hp - 1);
    startPlayerDamage();
    addLog("満腹度が0！ 空腹ダメージ。");
    playSound("damage");
    handlePlayerDefeat(defeatReasons.hunger);
  }
  if (state.gameOver.active) return;
  applyPlayerStatusTick();
  if (state.gameOver.active) return;
  if (!starved && !statusSystem.blocksNaturalRecovery(state.player)) {
    applyNaturalRecovery();
  }
  if (!options.skipEnemies) {
    moveEnemies(options);
  }
}

function handleRoomEntryAtPlayer() {
  const room = state.rooms.find((entry) => roomContains(entry, state.player.x, state.player.y));
  if (!room || room.visited) return;

  room.visited = true;
  if (!eventRoomAt(state.player.x, state.player.y)) {
    playSound("roomEnter");
  }
}

function handleEventRoomDiscoveryAtPlayer() {
  const eventRoom = eventRoomAt(state.player.x, state.player.y);
  if (!eventRoom || eventRoom.discovered) return;

  eventRoom.discovered = true;
  const definition = eventRoomType(eventRoom.type);
  if (definition && definition.onDiscover) {
    definition.onDiscover(eventRoom);
  }
}

function handleSpringObject(object) {
  if (object.used) {
    addLog("泉は静まり返っている。");
    return;
  }

  const needsHp = state.player.hp < state.player.maxHp;
  const needsHunger = state.player.hunger < state.player.maxHunger;
  if (!needsHp && !needsHunger) {
    addLog("泉の水は静かに揺れている。");
    return;
  }

  const beforeHp = state.player.hp;
  const beforeHunger = state.player.hunger;
  if (needsHp) {
    const healAmount = Math.max(8, Math.floor(state.player.maxHp * 0.35));
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + healAmount);
  }
  if (needsHunger) {
    state.player.hunger = state.player.maxHunger;
  }
  object.used = true;
  const recoveredHp = state.player.hp - beforeHp;
  const recoveredHunger = state.player.hunger - beforeHunger;
  const recoveryLabels = [];
  if (recoveredHp > 0) recoveryLabels.push(`HP+${recoveredHp}`);
  if (recoveredHunger > 0) recoveryLabels.push("満腹全快");
  addFloatingText(recoveryLabels.join(" / "), state.player.x, state.player.y, needsHp ? "#5eead4" : "#fbbf24");
  playSound("spring");
  startFlash("rgba(45,212,191,0.22)", 180);
  const recoveryLogs = [];
  if (recoveredHp > 0) recoveryLogs.push(`HP ${beforeHp}→${state.player.hp}`);
  if (recoveredHunger > 0) recoveryLogs.push(`満腹度 ${beforeHunger}→${state.player.hunger}`);
  addLog(`泉の水が吾郎をいやした。${recoveryLogs.join("、")}。`);
}

function handleEventObjectAtPlayer() {
  const object = eventObjectAt(state.player.x, state.player.y);
  if (!object) return;

  const definition = eventObjectType(object.type);
  if (definition && definition.onStep) {
    definition.onStep(object);
  }
}

function pickUpItemAtPlayer() {
  const item = itemAt(state.player.x, state.player.y);
  if (!item) return false;

  if (state.player.inventory.length >= state.player.inventoryLimit) {
    addLog("持ち物がいっぱいで拾えない。");
    return false;
  }

  state.items = state.items.filter((entry) => entry.id !== item.id);
  state.player.inventory.push({ id: item.id, type: item.type, upgrade: item.upgrade || 0, uses: item.uses });
  state.stats.itemsPicked += 1;
  playSound("pickup");
  addLog(`${itemSystem.displayName(item)}を拾った。`);
  return true;
}

function removeInventoryItem(item) {
  state.player.inventory = state.player.inventory.filter((entry) => entry.id !== item.id);
  for (const slot of Object.keys(state.player.equipment)) {
    if (state.player.equipment[slot] === item.id) {
      state.player.equipment[slot] = null;
    }
  }
}

function toggleEquip(item, slot) {
  if (state.player.equipment[slot] === item.id) {
    state.player.equipment[slot] = null;
    playSound("drop");
    addLog(`${itemSystem.displayName(item)}を外した。`);
    return;
  }

  state.player.equipment[slot] = item.id;
  playSound("use");
  addLog(`${itemSystem.displayName(item)}を装備した。${itemSystem.effectText(item)}。`);
}

function eatFoodItem(item) {
  const definition = itemTypes[item.type];
  const beforeHunger = state.player.hunger;
  const beforeMax = state.player.maxHunger;

  if (definition.hungerMax) {
    state.player.maxHunger = Math.min(HUNGER_HARD_MAX, state.player.maxHunger + definition.hungerMax);
  }
  state.player.hunger = Math.min(state.player.maxHunger, state.player.hunger + (definition.hunger || 0));
  removeInventoryItem(item);
  playSound("use");
  addLog(`${itemSystem.displayName(item)}を食べた。満腹度 ${beforeHunger}→${state.player.hunger}。`);
  if (state.player.maxHunger > beforeMax) {
    addFloatingText(`最大満腹+${state.player.maxHunger - beforeMax}`, state.player.x, state.player.y, "#fbbf24");
    addLog(`満腹度の最大値が ${beforeMax}→${state.player.maxHunger} になった。`);
  }
}

function drinkPotionItem(item) {
  const definition = itemTypes[item.type];
  if (definition.cureAll) {
    const cleared = statusSystem.clearAll(state.player);
    removeInventoryItem(item);
    playSound("use");
    if (cleared.length > 0) {
      addFloatingText("全快", state.player.x, state.player.y, "#86efac");
      addLog(`${itemSystem.displayName(item)}を使い、状態異常をすべて治した。`);
    } else {
      addLog(`${itemSystem.displayName(item)}を使ったが、体調に変化はなかった。`);
    }
    return;
  }
  const before = state.player.hp;
  state.player.hp = Math.min(state.player.maxHp, state.player.hp + (definition.heal || 0));
  removeInventoryItem(item);
  playSound("use");
  addLog(`${itemSystem.displayName(item)}を使った。HP ${before}→${state.player.hp}。`);
}

// The enhance scroll has no target picker, so the priority order is fixed:
// the weapon first, then the shield. The log always names what was raised.
function applyEnhanceScroll() {
  const target = equippedWeapon() || equippedShield();
  if (!target) {
    addLog("巻物の力は行き場をなくして消えた。");
    return;
  }

  if (!itemSystem.canUpgrade(target)) {
    addLog(`${itemSystem.displayName(target)}はこれ以上強くならなかった。`);
    return;
  }

  const before = itemSystem.displayName(target);
  target.upgrade = itemSystem.clampUpgrade(target.type, (target.upgrade || 0) + 1);
  playSound("levelUp");
  startFlash("rgba(250,204,21,0.2)", 170);
  addFloatingText("強化", state.player.x, state.player.y, "#fde047");
  addLog(`${before}は${itemSystem.displayName(target)}になった。${itemSystem.effectText(target)}。`);
}

function thunderScrollTargets() {
  const room = state.rooms.find((entry) => roomContains(entry, state.player.x, state.player.y));
  if (room) {
    return state.enemies.filter((enemy) => enemy.hp > 0 && roomContains(room, enemy.x, enemy.y));
  }
  return state.enemies.filter(
    (enemy) =>
      enemy.hp > 0 && Math.max(Math.abs(enemy.x - state.player.x), Math.abs(enemy.y - state.player.y)) <= 2
  );
}

function applyThunderScroll(definition) {
  const targets = thunderScrollTargets();
  playSound("thunder");
  startFlash("rgba(191,219,254,0.32)", 200);
  startCameraShake(200, 4);

  if (targets.length === 0) {
    addLog("いかずちは空を切った。");
    return;
  }

  const damage = Math.max(1, definition.power || 1);
  for (const enemy of targets) {
    damageEnemy(enemy, damage, {
      direction: directionBetween(state.player, enemy),
      color: "#bfdbfe",
      log: "いかずちが{name}に{damage}ダメージ。",
    });
  }
}

function readScrollItem(item) {
  const definition = itemTypes[item.type];
  removeInventoryItem(item);
  playSound("scroll");
  addLog(`${itemSystem.displayName(item)}を読んだ。`);

  if (definition.effect === "enhance") {
    applyEnhanceScroll();
    return;
  }
  if (definition.effect === "thunder") {
    applyThunderScroll(definition);
    return;
  }
  addLog("何も起こらなかった。");
}

function throwPathTiles(dx, dy) {
  const tiles = [];
  let x = state.player.x;
  let y = state.player.y;

  for (let step = 0; step < THROW_RANGE; step++) {
    x += dx;
    y += dy;
    if (!isWalkable(x, y)) break;
    tiles.push({ x, y });
    if (enemyAt(x, y)) break;
  }
  return tiles;
}

function waveWandItem(item) {
  const beforeName = itemSystem.displayName(item);
  if ((item.uses || 0) <= 0) {
    playSound("fail");
    addLog(`${beforeName}を振ったが、もう力は残っていない。`);
    return false;
  }

  item.uses -= 1;
  const delta = directionToDelta(state.player.direction);
  const path = throwPathTiles(delta.dx, delta.dy);
  const landing = path[path.length - 1];
  const target = landing ? enemyAt(landing.x, landing.y) : null;
  playSound("sleep");
  addLog(`${beforeName}を振った。`);

  if (!target) {
    addLog("杖の光は何にも届かなかった。");
    return true;
  }

  addMagicBoltEffect(state.player, target, "#c4b5fd");
  const result = applyStatus(target, "sleep");
  if (!result.applied) addLog(`${target.name}には杖の力が効かなかった。`);
  return true;
}

// Looser than isItemPlacementBlocked: a thrown item may land at the thrower's feet.
function canDropThrownItemAt(x, y) {
  if (!isWalkable(x, y)) return false;
  if (state.stairs.x === x && state.stairs.y === y) return false;
  if (eventObjectAt(x, y)) return false;
  if (enemyAt(x, y)) return false;
  return !itemAt(x, y);
}

function resolveThrownHit(item, enemy) {
  const damage = Math.max(1, itemSystem.throwPowerOf(item) + rng(0, 1));
  playSound("hit");
  startHitStop(60);
  startCameraShake(90, 2);
  damageEnemy(enemy, damage, {
    direction: directionBetween(state.player, enemy),
    log: `{name}に{damage}ダメージ。${itemSystem.displayName(item)}は壊れた。`,
  });
}

function dropThrownItem(item, path) {
  const candidates = path.slice().reverse();
  candidates.push({ x: state.player.x, y: state.player.y });
  const position = candidates.find((candidate) => canDropThrownItemAt(candidate.x, candidate.y));

  if (!position) {
    addLog(`${itemSystem.displayName(item)}はどこかへ消えてしまった。`);
    return;
  }

  state.items.push({
    id: item.id,
    type: item.type,
    upgrade: item.upgrade || 0,
    uses: item.uses,
    x: position.x,
    y: position.y,
  });
  playSound("drop");
  addLog(`${itemSystem.displayName(item)}は床に落ちた。`);
}

function throwInventoryItem(index) {
  const fromInventoryMenu = state.menu.type === "inventory";
  if (!fromInventoryMenu && (!canAcceptInput() || state.player.hp <= 0)) return;
  const item = state.player.inventory[index];
  if (!item) {
    playSound("fail");
    return;
  }

  if (isEquipped(item)) {
    playSound("fail");
    addLog("装備中のものは投げられない。");
    return;
  }

  const delta = directionToDelta(state.player.direction);
  const path = throwPathTiles(delta.dx, delta.dy);
  const landing = path[path.length - 1] || { x: state.player.x, y: state.player.y };
  const target = path.length > 0 ? enemyAt(landing.x, landing.y) : null;

  removeInventoryItem(item);
  if (fromInventoryMenu) {
    state.menu.selectedIndex = clamp(index, 0, Math.max(0, state.player.inventory.length - 1));
    closeMenu();
  }

  addThrowEffect(item, landing.x, landing.y);
  playSound("throw");
  addLog(`${itemSystem.displayName(item)}を投げた！`);

  if (target) {
    resolveThrownHit(item, target);
  } else {
    dropThrownItem(item, path);
  }

  tickTurn();
}

function useInventorySlot(slotIndex) {
  if (!canAcceptInput() || state.player.hp <= 0) return;
  const item = state.player.inventory[slotIndex];
  if (!item) {
    addLog("その番号の持ち物はない。");
    return;
  }

  const slot = itemSystem.equipSlotOf(item.type);
  if (slot) {
    toggleEquip(item, slot);
    state.stats.itemsUsed += 1;
    tickTurn();
    return;
  }

  const kind = itemSystem.kindOf(item.type);
  if (kind === "food") {
    eatFoodItem(item);
    state.stats.itemsUsed += 1;
    tickTurn();
    return;
  }

  if (kind === "potion") {
    drinkPotionItem(item);
    state.stats.itemsUsed += 1;
    tickTurn();
    return;
  }

  if (kind === "scroll") {
    readScrollItem(item);
    state.stats.itemsUsed += 1;
    tickTurn();
    return;
  }

  if (kind === "wand") {
    if (waveWandItem(item)) {
      state.stats.itemsUsed += 1;
      tickTurn();
    }
    return;
  }

  playSound("fail");
  addLog(`${itemSystem.displayName(item)}の使い方が分からない。`);
}

function inventorySlotFromKeyboardEvent(event) {
  const codeMatch = /^(?:Digit|Numpad)([1-9])$/.exec(event.code || "");
  if (codeMatch) return Number(codeMatch[1]) - 1;
  const keyMatch = /^([1-9])$/.exec(event.key || "");
  return keyMatch ? Number(keyMatch[1]) - 1 : null;
}

function handleInventoryShortcut(event) {
  const slotIndex = inventorySlotFromKeyboardEvent(event);
  if (slotIndex === null) return false;
  if (isMenuOpen() && !event.shiftKey && !event.altKey) return false;

  event.preventDefault();
  if (event.altKey) {
    dropInventoryItem(slotIndex);
  } else if (event.shiftKey) {
    throwInventoryItem(slotIndex);
  } else {
    useInventorySlot(slotIndex);
  }
  return true;
}

function resetPlayerRunState() {
  state.floor = 1;
  state.floorTheme = null;
  state.items = [];
  state.eventRooms = [];
  state.eventObjects = [];
  state.specialEncounter = null;
  state.action = null;
  state.gameOver.active = false;
  state.gameOver.age = 0;
  state.gameOver.reason = "";
  state.stats.turns = 0;
  state.stats.defeated = 0;
  state.stats.strongDefeated = 0;
  state.stats.itemsUsed = 0;
  state.stats.itemsPicked = 0;
  state.stats.deepestFloor = 0;
  state.stats.themesSeen = new Set();
  const initialLevel = levelEntry(1);
  state.player.level = initialLevel.level;
  state.player.maxHp = initialLevel.maxHp;
  state.player.hp = state.player.maxHp;
  state.player.atk = initialLevel.atk;
  state.player.def = initialLevel.def;
  state.player.maxHunger = HUNGER_BASE_MAX;
  state.player.hunger = state.player.maxHunger;
  state.player.exp = 0;
  state.player.recoveryProgress = 0;
  state.player.direction = "down";
  state.player.inventory = [];
  state.player.equipment = { weapon: null, shield: null };
  state.player.statuses = [];
  state.player.gaitTime = 0;
  state.player.hitTime = 0;
  state.player.hitDuration = 0;
  state.player.hitDirection = "down";
  nextItemId = 1;
  nextEventId = 1;
  inventoryRenderKey = "";
  statusRenderKey = null;
}

function startNewRun(message = "ダンジョンに入った。階段を目指そう。青いマスが階段だ。") {
  resetPlayerRunState();
  clearTransientVisuals();
  state.scene = "playing";
  generateFloor();
  addLog(message);
}

function returnToTitle() {
  clearTransientVisuals();
  state.scene = "title";
}

function handleNonPlayingInput(key) {
  if (state.scene === "title") {
    if (key === "h") {
      state.scene = "help";
      playSound("menu");
      return;
    }
    if (key === "s") {
      const nextMuted = !sound.muted;
      setSoundMuted(nextMuted);
      if (!nextMuted) playSound("use");
      return;
    }
    startNewRun();
    return;
  }

  if (state.scene === "help") {
    if (key === "escape") {
      state.scene = "title";
      playSound("menu");
    }
    return;
  }

  if (state.scene === "result") {
    if (key === "r") {
      startNewRun("再挑戦！");
      return;
    }
    if (key === "escape") returnToTitle();
  }
}

function tryMove(dx, dy, options = {}) {
  if (!canAcceptInput() || state.player.hp <= 0) return;
  setPlayerDirection(dx, dy);
  const nx = state.player.x + dx;
  const ny = state.player.y + dy;

  const e = enemyAt(nx, ny);
  if (e) {
    startPlayerAttack(e);
    return;
  }

  if (!isWalkable(nx, ny)) return;
  startPlayerWalk(state.player.x, state.player.y, nx, ny, options.walkDuration);
  state.player.x = nx;
  state.player.y = ny;
  const footingKind = tileKindAt(nx, ny);
  playSound(footingKind === "corridor" || footingKind === "doorway" ? "moveCorridor" : "move");
  pickUpItemAtPlayer();
  handleRoomEntryAtPlayer();
  handleEventRoomDiscoveryAtPlayer();
  handleEventObjectAtPlayer();

  if (nx === state.stairs.x && ny === state.stairs.y) {
    startFloorTransition();
    return;
  }

  tickTurn();
}

function startFloorTransition() {
  floorTransition.active = true;
  floorTransition.age = 0;
  floorTransition.floorGenerated = false;
  stopDash();
}

function updateFloorTransition(delta) {
  if (!floorTransition.active) return;

  floorTransition.age += delta;

  if (!floorTransition.floorGenerated && floorTransition.age >= floorTransition.fadeOut) {
    floorTransition.floorGenerated = true;
    state.floor += 1;
    playSound("stairs");
    addLog(`${state.floor}Fへ進んだ。`);
    generateFloor();
    if (state.floorTheme?.arrivalText) {
      addLog(`【${state.floorTheme.name}】${state.floorTheme.arrivalText}`);
    }
  }

  const total = floorTransition.fadeOut + floorTransition.hold + floorTransition.fadeIn;
  if (floorTransition.age >= total) {
    floorTransition.active = false;
  }
}

function anyEnemyVisible() {
  return state.enemies.some((enemy) => enemy.hp > 0 && isVisibleTile(enemy.x, enemy.y));
}

function discoveredEventRoomCount() {
  return state.eventRooms.filter((eventRoom) => eventRoom.discovered).length;
}

function dashExits(x, y, backDx, backDy) {
  const deltas = [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 },
  ];
  return deltas.filter(
    (delta) =>
      !(delta.dx === backDx && delta.dy === backDy) && isWalkable(x + delta.dx, y + delta.dy)
  );
}

function stopDash(logText) {
  if (dash.active && logText) {
    addLog(logText);
  }
  dash.active = false;
}

function shouldStopDashAfterStep(before) {
  if (state.gameOver.active) return true;
  if (state.floor !== before.floor) return true;
  if (state.player.hp < before.hp) return true;
  if (state.items.length !== before.itemCount) return true;
  if (state.player.inventory.length !== before.inventoryCount) return true;
  if (discoveredEventRoomCount() !== before.discoveredCount) return true;
  if (itemAt(state.player.x, state.player.y)) return true;
  if (eventObjectAt(state.player.x, state.player.y)) return true;

  const kind = tileKindAt(state.player.x, state.player.y);
  if (kind === "doorway") return true;
  return false;
}

function dashStep() {
  if (!dash.active) return;
  if (!canAcceptInput() || state.player.hp <= 0) {
    stopDash();
    return;
  }

  const nx = state.player.x + dash.dx;
  const ny = state.player.y + dash.dy;
  if (!isWalkable(nx, ny) || enemyAt(nx, ny)) {
    stopDash();
    return;
  }

  const before = {
    floor: state.floor,
    hp: state.player.hp,
    itemCount: state.items.length,
    inventoryCount: state.player.inventory.length,
    discoveredCount: discoveredEventRoomCount(),
  };

  tryMove(dash.dx, dash.dy, { walkDuration: DASH_WALK_DURATION });

  if (shouldStopDashAfterStep(before)) {
    stopDash();
    return;
  }

  computeVisibleTiles();
  if (anyEnemyVisible()) {
    stopDash("敵の気配を感じて立ち止まった。");
    return;
  }

  if (tileKindAt(state.player.x, state.player.y) === "corridor") {
    const exits = dashExits(state.player.x, state.player.y, -dash.dx, -dash.dy);
    if (exits.length === 0) {
      stopDash();
      return;
    }
    if (exits.length >= 2) {
      stopDash("分かれ道で立ち止まった。");
      return;
    }
    dash.dx = exits[0].dx;
    dash.dy = exits[0].dy;
  }
}

function startDash(dx, dy) {
  if (!canAcceptInput() || state.player.hp <= 0) return;
  dash.active = true;
  dash.dx = dx;
  dash.dy = dy;
  dashStep();
}

function updateDash() {
  if (!dash.active) return;
  if (canAcceptInput()) {
    dashStep();
  }
}


function drawBlobMonsterShape(px, py, draw, shape) {
  const centerX = px + draw.w / 2;
  const footY = py + draw.h;

  ctx.fillStyle = shape.fill;
  ctx.beginPath();
  ctx.ellipse(centerX, footY - 10, draw.w / 2, draw.h / 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shape.shade;
  ctx.beginPath();
  ctx.ellipse(centerX, footY - 7, draw.w / 2.6, draw.h / 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shape.eye;
  ctx.beginPath();
  ctx.arc(centerX - 7, footY - 13, 3.5, 0, Math.PI * 2);
  ctx.arc(centerX + 7, footY - 13, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = shape.eye;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centerX, footY - 8, 7, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}

function drawWingedMonsterShape(px, py, draw, shape) {
  const centerX = px + draw.w / 2;

  ctx.fillStyle = shape.fill;
  ctx.beginPath();
  ctx.moveTo(px + 3, py + draw.h * 0.55);
  ctx.lineTo(centerX - 6, py + 8);
  ctx.lineTo(centerX + 4, py + draw.h * 0.5);
  ctx.lineTo(px + draw.w - 4, py + 8);
  ctx.lineTo(px + draw.w - 2, py + draw.h * 0.72);
  ctx.lineTo(centerX + 5, py + draw.h - 5);
  ctx.lineTo(centerX - 6, py + draw.h * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shape.eye;
  ctx.beginPath();
  ctx.arc(centerX - 5, py + draw.h * 0.62, 2.5, 0, Math.PI * 2);
  ctx.arc(centerX + 5, py + draw.h * 0.62, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawBlockMonsterShape(px, py, draw, shape) {
  const centerX = px + draw.w / 2;

  ctx.fillStyle = shape.fill;
  ctx.beginPath();
  drawRoundRectPath(px + 5, py + 5, draw.w - 10, draw.h - 8, 8);
  ctx.fill();
  ctx.fillStyle = shape.shade;
  ctx.fillRect(px + 8, py + draw.h - 17, draw.w - 16, 8);
  ctx.fillStyle = shape.eye;
  ctx.beginPath();
  drawRoundRectPath(centerX - 11, py + 21, 7, 7, 3);
  drawRoundRectPath(centerX + 4, py + 21, 7, 7, 3);
  ctx.fill();
}

function drawImpMonsterShape(px, py, draw, shape) {
  const centerX = px + draw.w / 2;
  const top = py + draw.h * 0.12;
  ctx.fillStyle = shape.shade || "#4c1d95";

  // Wings behind a compact two-legged body, matching the dedicated sprite silhouette.
  ctx.beginPath();
  ctx.moveTo(centerX - 9, py + 29);
  ctx.lineTo(centerX - 28, py + 19);
  ctx.lineTo(centerX - 23, py + 31);
  ctx.lineTo(centerX - 30, py + 37);
  ctx.lineTo(centerX - 10, py + 42);
  ctx.moveTo(centerX + 9, py + 29);
  ctx.lineTo(centerX + 28, py + 19);
  ctx.lineTo(centerX + 23, py + 31);
  ctx.lineTo(centerX + 30, py + 37);
  ctx.lineTo(centerX + 10, py + 42);
  ctx.fill();

  ctx.fillStyle = shape.accent || "#c7354b";
  ctx.beginPath();
  ctx.moveTo(centerX - 7, top + 6);
  ctx.lineTo(centerX - 16, top - 7);
  ctx.lineTo(centerX - 12, top + 9);
  ctx.moveTo(centerX + 7, top + 6);
  ctx.lineTo(centerX + 16, top - 7);
  ctx.lineTo(centerX + 12, top + 9);
  ctx.fill();

  ctx.fillStyle = shape.fill || "#7c3aed";
  ctx.beginPath();
  ctx.ellipse(centerX, py + 22, 13, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = shape.accent || "#c7354b";
  ctx.beginPath();
  ctx.moveTo(centerX - 9, py + 35);
  ctx.lineTo(centerX + 9, py + 35);
  ctx.lineTo(centerX + 13, py + 54);
  ctx.lineTo(centerX - 13, py + 54);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = shape.fill || "#e96b67";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(centerX - 9, py + 39);
  ctx.lineTo(centerX - 18, py + 47);
  ctx.moveTo(centerX + 9, py + 39);
  ctx.lineTo(centerX + 18, py + 47);
  ctx.stroke();

  ctx.fillStyle = shape.eye || "#fef3c7";
  ctx.fillRect(centerX - 9, py + 20, 6, 4);
  ctx.fillRect(centerX + 3, py + 20, 6, 4);
  ctx.strokeStyle = shape.accent || "#f59e0b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(centerX + 13, py + 49, 12, -1.15, 1.05);
  ctx.stroke();
}

function drawMonsterShape(enemy, px, py, draw = monsterSystem.defaults.draw) {
  const shape = monsterSystem.definitionByKey(enemy.sprite).fallbackShape;
  const shapeRenderers = {
    blob: drawBlobMonsterShape,
    winged: drawWingedMonsterShape,
    block: drawBlockMonsterShape,
    imp: drawImpMonsterShape,
  };
  const renderer = shapeRenderers[shape.kind] || drawBlockMonsterShape;
  renderer(px, py, draw, shape);
}

function drawRoundRectPath(x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
}

function enemyMotionPhase(enemy, motion) {
  if (statusSystem.has(enemy, "sleep")) return 0.75;
  const spriteOffset = enemy.sprite.length * 29;
  const positionOffset = enemy.x * 41 + enemy.y * 53;
  const alertFactor = enemy.spotted ? 0.6 : 1;
  const cycle = Math.max(1, (motion.cycle || 760) * alertFactor);
  return ((runtime.elapsed + spriteOffset + positionOffset) % cycle) / cycle;
}

function enemyMotionTuning(enemy, motion) {
  const phase = enemyMotionPhase(enemy, motion);
  const wave = Math.sin(phase * Math.PI * 2);
  const pulse = (wave + 1) / 2;
  const flap = Math.abs(wave);
  const tuning = {
    bob: -(motion.floatOffset || 0) - motion.bob * pulse,
    scaleX: 1 + (motion.scaleX - 1) * pulse + flap * (motion.flapScaleX || 0),
    scaleY: 1 + (motion.scaleY - 1) * pulse + flap * (motion.flapScaleY || 0),
    rotation: wave * (motion.wobble || 0),
    shadowScale: (motion.shadowBase || 1) + pulse * (motion.shadowPulse || 0),
    alpha: 1,
  };

  if (enemy.hitTime > 0) {
    const progress = enemy.hitTime / Math.max(1, enemy.hitDuration || 1);
    tuning.alpha = Math.floor(enemy.hitTime / 45) % 2 === 0 ? 0.55 : 1;
    tuning.scaleX *= 1 + ((motion.hitScaleX || 1.08) - 1) * progress;
    tuning.scaleY *= 1 + ((motion.hitScaleY || 0.92) - 1) * progress;
    tuning.rotation += Math.sin(progress * Math.PI * 8) * (motion.hitRotation || 0.09);
  }

  if (enemy.counterTime > 0) {
    const progress = enemy.counterTime / Math.max(1, enemy.counterDuration || 1);
    const strike = Math.sin(progress * Math.PI);
    tuning.scaleX *= 1 + ((motion.attackScaleX || 1.04) - 1) * strike;
    tuning.scaleY *= 1 + ((motion.attackScaleY || 1.02) - 1) * strike;
    tuning.rotation += (motion.attackRotation || 0.07) * strike;
    tuning.shadowScale += strike * (motion.attackShadowPulse || 0.06);
  }

  return tuning;
}

function drawEnemyShadow(position, draw, motion, tuning) {
  const footX = position.x + draw.w / 2;
  const footY = position.y + draw.h + (motion.shadowOffsetY || 0);
  const scale = tuning.shadowScale || 1;

  ctx.save();
  ctx.fillStyle = "rgba(3, 7, 18, 0.34)";
  ctx.beginPath();
  ctx.ellipse(footX, footY - 2, motion.shadowX * scale, motion.shadowY * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function enemyActionFrame(enemy, clips) {
  let action = "idle";
  let progress = enemyMotionPhase(enemy, monsterSystem.definitionByKey(enemy.sprite).motion);
  if (enemy.moveTime > 0) {
    action = "move";
    progress = 1 - enemy.moveTime / Math.max(1, enemy.moveDuration || 1);
  }
  if (enemy.counterTime > 0) {
    action = "attack";
    progress = 1 - enemy.counterTime / Math.max(1, enemy.counterDuration || 1);
  }
  if (enemy.hitTime > 0) {
    action = "hit";
    progress = 1 - enemy.hitTime / Math.max(1, enemy.hitDuration || 1);
  }
  const frames = monsterSystem.clipFor(clips, action);
  return monsterSystem.frameAtProgress(frames, progress);
}

function drawEnemySpriteWithIdle(enemy, clips, position, draw, motion) {
  const tuning = enemyMotionTuning(enemy, motion);
  const anchorY = draw.h * motion.anchor;
  const frame = enemyActionFrame(enemy, clips);

  drawEnemyShadow(position, draw, motion, tuning);

  ctx.save();
  ctx.globalAlpha = tuning.alpha;
  ctx.translate(position.x + draw.w / 2, position.y + anchorY + tuning.bob);
  ctx.rotate(tuning.rotation);
  ctx.scale(tuning.scaleX, tuning.scaleY);
  const didDraw = drawSprite(frame?.sprite, -draw.w / 2, -anchorY, draw.w, draw.h);
  if (!didDraw) {
    drawMonsterShape(enemy, -draw.w / 2, -anchorY, draw);
  }
  ctx.restore();

  return didDraw;
}

function drawPlayerShape(px, py) {
  ctx.fillStyle = "#e8c89f";
  ctx.beginPath();
  ctx.ellipse(px + PLAYER_DRAW.w / 2, py + 18, 16, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#14213d";
  ctx.fillRect(px + 20, py + 38, 28, 34);
  ctx.fillStyle = "#111827";
  ctx.fillRect(px + 27, py + 16, 4, 4);
  ctx.fillRect(px + 39, py + 16, 4, 4);
}

function drawSprite(sprite, dx, dy, dw, dh) {
  if (!sprite || !isImageReady(sprite.image)) return false;

  ctx.save();
  if (sprite.flipX) {
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    dx = 0;
    dy = 0;
  }

  if (Number.isFinite(sprite.x)) {
    ctx.drawImage(sprite.image, sprite.x, sprite.y, sprite.w, sprite.h, dx, dy, dw, dh);
  } else {
    ctx.drawImage(sprite.image, dx, dy, dw, dh);
  }

  ctx.restore();
  return true;
}

function updateAnimations(delta) {
  if (runtime.hitStop > 0) {
    runtime.hitStop = Math.max(0, runtime.hitStop - delta);
    return;
  }

  runtime.elapsed += delta;
  updatePlayerMotion(delta);
  updatePlayerReaction(delta);
  updateAction(delta);
  updateDash();
  updateEnemyReactions(delta);
  computeVisibleTiles();
  updateEnemyEncounters();
  updateVisibilityFade(delta);
  updateHeartbeat();
  updateCameraTarget();
  updateEffects(delta);
  updateGameOver(delta);
  updateCamera(delta);
  updateOverlay(delta);
  updateFloorTransition(delta);
}

function updateHeartbeat() {
  if (sound.muted || state.gameOver.active || state.player.hp <= 0 || state.player.maxHp <= 0) {
    return;
  }
  const ratio = state.player.hp / state.player.maxHp;
  if (ratio > 0.35) return;

  const interval = ratio <= 0.18 ? 700 : 980;
  if (runtime.elapsed - (sound.lastHeartbeat || 0) >= interval) {
    sound.lastHeartbeat = runtime.elapsed;
    playSound("heartbeat");
  }
}

function updateGameOver(delta) {
  if (!state.gameOver.active) return;
  state.gameOver.age = Math.min(state.gameOver.duration, state.gameOver.age + delta);
}

function updateEnemyReactions(delta) {
  for (const enemy of state.enemies) {
    enemy.hitTime = Math.max(0, (enemy.hitTime || 0) - delta);
    enemy.counterTime = Math.max(0, (enemy.counterTime || 0) - delta);
    enemy.moveTime = Math.max(0, (enemy.moveTime || 0) - delta);
  }
}

function updateEffects(delta) {
  for (const effect of effects) {
    effect.age += delta;
  }

  for (let i = effects.length - 1; i >= 0; i--) {
    if (effects[i].age >= effects[i].duration) {
      effects.splice(i, 1);
    }
  }
}

function updateCamera(delta) {
  camera.shakeTime = Math.max(0, camera.shakeTime - delta);
}

function updateOverlay(delta) {
  overlay.flashTime = Math.max(0, overlay.flashTime - delta);
}

function applyCameraShake() {
  if (camera.shakeTime <= 0 || camera.shakeStrength <= 0) return;

  const progress = camera.shakeTime / Math.max(1, camera.shakeDuration);
  const strength = camera.shakeStrength * progress;
  const offsetX = (Math.random() * 2 - 1) * strength;
  const offsetY = (Math.random() * 2 - 1) * strength;
  ctx.translate(offsetX, offsetY);
}

function drawTileSprite(tile, x, y) {
  dungeonTileRenderer.drawTile(tile, x, y);
}

function drawMapLayer() {
  const startX = clamp(Math.floor(camera.x / TILE) - 1, 0, COLS - 1);
  const endX = clamp(Math.ceil((camera.x + canvas.width) / TILE) + 1, 0, COLS);
  const startY = clamp(Math.floor(camera.y / TILE) - 1, 0, ROWS - 1);
  const endY = clamp(Math.ceil((camera.y + canvas.height) / TILE) + 1, 0, ROWS);

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const tile = state.map[y][x];
      drawTileSprite(tile, x, y);
    }
  }
}

function drawVisibilityLayer() {
  const startX = clamp(Math.floor(camera.x / TILE) - 1, 0, COLS - 1);
  const endX = clamp(Math.ceil((camera.x + canvas.width) / TILE) + 1, 0, COLS);
  const startY = clamp(Math.floor(camera.y / TILE) - 1, 0, ROWS - 1);
  const endY = clamp(Math.ceil((camera.y + canvas.height) / TILE) + 1, 0, ROWS);

  const tint = floorDarknessTint();

  ctx.save();
  for (let y = startY; y < endY; y++) {
    const row = visibilityFade.levels[y];
    if (!row) continue;
    for (let x = startX; x < endX; x++) {
      const level = row[x];
      if (level < 0.02) continue;
      ctx.fillStyle = `rgba(${tint.r}, ${tint.g}, ${tint.b}, ${level.toFixed(3)})`;
      ctx.fillRect(gridToScreenX(x), gridToScreenY(y), TILE, TILE);
    }
  }
  ctx.restore();

  drawPlayerLight();
}

function drawPlayerLight() {
  if (state.gameOver.active) return;

  const visual = getPlayerVisualGrid();
  const cx = worldToScreenX(gridToWorldX(visual.x) + TILE / 2);
  const cy = worldToScreenY(gridToWorldY(visual.y) + TILE / 2);
  const flicker = Math.sin(runtime.elapsed / 850) * 2.5;
  const radius = TILE * 2.6 + flicker;

  const gradient = ctx.createRadialGradient(cx, cy, TILE * 0.4, cx, cy, radius);
  gradient.addColorStop(0, "rgba(255, 216, 150, 0.085)");
  gradient.addColorStop(0.55, "rgba(255, 206, 130, 0.04)");
  gradient.addColorStop(1, "rgba(255, 200, 120, 0)");

  ctx.save();
  ctx.fillStyle = gradient;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  ctx.restore();
}

function minimapTileColor(kind) {
  if (kind === "room") return "rgba(203, 213, 225, 0.85)";
  if (kind === "corridor") return "rgba(122, 136, 158, 0.8)";
  if (kind === "doorway") return "rgba(240, 244, 250, 0.95)";
  return null;
}

function updateMinimapCanvas() {
  const renderKey = `${state.floor}:${state.exploredTiles.size}:${state.stairsSeen}`;
  if (renderKey === minimap.renderedKey && minimap.canvas) return;
  minimap.renderedKey = renderKey;

  if (!minimap.canvas) {
    minimap.canvas = document.createElement("canvas");
    minimap.canvas.width = COLS * MINIMAP.scale;
    minimap.canvas.height = ROWS * MINIMAP.scale;
    minimap.ctx = minimap.canvas.getContext("2d");
  }

  const mctx = minimap.ctx;
  mctx.clearRect(0, 0, minimap.canvas.width, minimap.canvas.height);

  for (const entry of state.exploredTiles) {
    const [x, y] = entry.split(",").map(Number);
    const color = minimapTileColor(tileKindAt(x, y));
    if (!color) continue;
    mctx.fillStyle = color;
    mctx.fillRect(x * MINIMAP.scale, y * MINIMAP.scale, MINIMAP.scale, MINIMAP.scale);
  }

  if (state.stairsSeen) {
    const sx = state.stairs.x * MINIMAP.scale;
    const sy = state.stairs.y * MINIMAP.scale;
    mctx.fillStyle = "#38bdf8";
    mctx.fillRect(sx - 1, sy - 1, MINIMAP.scale + 2, MINIMAP.scale + 2);
  }
}

function drawMinimapLayer() {
  if (!minimap.visible) return;
  updateMinimapCanvas();

  const w = minimap.canvas.width + MINIMAP.padding * 2;
  const h = minimap.canvas.height + MINIMAP.padding * 2;
  const px = canvas.width - w - MINIMAP.margin;
  const py = MINIMAP.margin;

  ctx.save();
  ctx.fillStyle = "rgba(2, 6, 23, 0.74)";
  ctx.beginPath();
  drawRoundRectPath(px, py, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.drawImage(minimap.canvas, px + MINIMAP.padding, py + MINIMAP.padding);

  const pulse = 0.55 + Math.sin(runtime.elapsed / 220) * 0.45;
  const playerX = px + MINIMAP.padding + (state.player.x + 0.5) * MINIMAP.scale;
  const playerY = py + MINIMAP.padding + (state.player.y + 0.5) * MINIMAP.scale;
  ctx.globalAlpha = clamp(pulse, 0.25, 1);
  ctx.fillStyle = "#facc15";
  ctx.beginPath();
  ctx.arc(playerX, playerY, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDebugStructureOverlay() {
  if (!debug.structureOverlay) return;
  dungeonDebugOverlay.draw(
    {
      rooms: state.rooms,
      corridors: state.corridors,
      doorways: state.doorways,
    },
    state.visibleTiles
  );
}

function eventRoomColor(eventRoom) {
  const definition = eventRoomType(eventRoom.type);
  if (!definition?.roomColor) return "rgba(255, 255, 255, 0.08)";
  return typeof definition.roomColor === "function" ? definition.roomColor(eventRoom) : definition.roomColor;
}

function drawEventRoomLayer() {
  for (const eventRoom of state.eventRooms) {
    ctx.save();
    ctx.fillStyle = eventRoomColor(eventRoom);
    for (let y = eventRoom.room.y; y < eventRoom.room.y + eventRoom.room.h; y++) {
      for (let x = eventRoom.room.x; x < eventRoom.room.x + eventRoom.room.w; x++) {
        if (!isWalkable(x, y)) continue;
        if (!isVisibleTile(x, y)) continue;
        ctx.fillRect(gridToScreenX(x) + 2, gridToScreenY(y) + 2, TILE - 4, TILE - 4);
      }
    }
    ctx.restore();
  }
}

function drawStairsLayer() {
  const stairsVisible = isVisibleTile(state.stairs.x, state.stairs.y);
  if (!stairsVisible && !state.stairsSeen) return;

  const sx = gridToScreenX(state.stairs.x) + STAIRS_DRAW.offsetX;
  const sy = gridToScreenY(state.stairs.y) + STAIRS_DRAW.offsetY;

  ctx.save();
  ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
  ctx.beginPath();
  ctx.ellipse(gridToScreenX(state.stairs.x) + TILE / 2, gridToScreenY(state.stairs.y) + TILE / 2 + 2, 15, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const didDraw = drawSprite(
    sprites.tiles.stairsDown,
    gridToScreenX(state.stairs.x),
    gridToScreenY(state.stairs.y),
    TILE,
    TILE
  );
  if (!didDraw) {
    ctx.fillStyle = "#93c5fd";
    ctx.fillRect(sx, sy, STAIRS_DRAW.w, STAIRS_DRAW.h);
  }
}

function drawSpringObject(object) {
  const sx = gridToScreenX(object.x);
  const sy = gridToScreenY(object.y);
  const pulse = object.used ? 0 : Math.sin(runtime.elapsed / 240) * 1.5;
  const alpha = object.used ? 0.38 : 0.78;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = object.used ? "rgba(15, 118, 110, 0.22)" : "rgba(45, 212, 191, 0.22)";
  ctx.beginPath();
  ctx.arc(sx + TILE / 2, sy + TILE / 2, 13 + pulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = object.used ? "#134e4a" : "#67e8f9";
  ctx.beginPath();
  ctx.ellipse(sx + TILE / 2, sy + TILE / 2 + 2, 11, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = object.used ? "#0f766e" : "#ccfbf1";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(sx + TILE / 2, sy + TILE / 2 + 2, 12, 7, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = object.used ? "rgba(20, 184, 166, 0.32)" : "rgba(240, 253, 250, 0.72)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(sx + 10, sy + 16);
  ctx.quadraticCurveTo(sx + 16, sy + 13 + pulse, sx + 22, sy + 16);
  ctx.stroke();
  ctx.restore();
}

function drawEventObjectLayer() {
  for (const object of state.eventObjects) {
    if (!isVisibleTile(object.x, object.y)) continue;
    const definition = eventObjectType(object.type);
    if (definition && definition.draw) {
      definition.draw(object);
    }
  }
}

// Kept separate from the icon path so every item kind still reads as its own
// silhouette when the SVG icons are unavailable.
const ITEM_FALLBACK_COLORS = {
  weapon: "#d6b15f",
  weaponRare: "#c084fc",
  shield: "#94a3b8",
  food: "#f97316",
  potion: "#22c55e",
  scroll: "#fbbf24",
  wand: "#c4b5fd",
};

function drawItemFallbackShape(itemType, sx, sy) {
  const kind = itemType.kind;
  ctx.fillStyle = ITEM_FALLBACK_COLORS[itemType.icon] || ITEM_FALLBACK_COLORS[kind] || "#22c55e";
  ctx.beginPath();

  if (kind === "weapon") {
    ctx.moveTo(sx + 10, sy + 23);
    ctx.lineTo(sx + 22, sy + 9);
    ctx.lineTo(sx + 24, sy + 12);
    ctx.lineTo(sx + 12, sy + 25);
  } else if (kind === "shield") {
    ctx.moveTo(sx + 16, sy + 7);
    ctx.lineTo(sx + 25, sy + 11);
    ctx.lineTo(sx + 25, sy + 18);
    ctx.lineTo(sx + 16, sy + 26);
    ctx.lineTo(sx + 7, sy + 18);
    ctx.lineTo(sx + 7, sy + 11);
    ctx.closePath();
  } else if (kind === "food") {
    ctx.moveTo(sx + 16, sy + 7);
    ctx.lineTo(sx + 26, sy + 25);
    ctx.lineTo(sx + 6, sy + 25);
    ctx.closePath();
  } else if (kind === "scroll") {
    ctx.rect(sx + 8, sy + 9, 16, 15);
  } else if (kind === "wand") {
    ctx.moveTo(sx + 9, sy + 24);
    ctx.lineTo(sx + 21, sy + 8);
    ctx.lineTo(sx + 24, sy + 11);
    ctx.lineTo(sx + 12, sy + 26);
    ctx.closePath();
  } else {
    ctx.arc(sx + TILE / 2, sy + TILE / 2, 8, 0, Math.PI * 2);
  }

  ctx.fill();

  if (kind === "scroll") {
    ctx.fillStyle = "#7c2d12";
    ctx.fillRect(sx + 6, sy + 7, 20, 3);
    ctx.fillRect(sx + 6, sy + 23, 20, 3);
  }
}

function drawItemLayer() {
  for (const item of state.items) {
    if (!isVisibleTile(item.x, item.y)) continue;
    const itemType = itemTypes[item.type];
    const sx = gridToScreenX(item.x);
    const sy = gridToScreenY(item.y);
    const iconX = sx + ITEM_DRAW.offsetX;
    const iconY = sy + ITEM_DRAW.offsetY;

    ctx.save();
    ctx.fillStyle = ITEM_DRAW.glow[itemType.icon] || ITEM_DRAW.glow[itemType.kind] || "rgba(250, 204, 21, 0.18)";
    ctx.beginPath();
    ctx.arc(sx + TILE / 2, sy + TILE / 2, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(3, 7, 18, 0.28)";
    ctx.beginPath();
    ctx.ellipse(sx + TILE / 2, sy + TILE - 7, ITEM_DRAW.shadowX, ITEM_DRAW.shadowY, 0, 0, Math.PI * 2);
    ctx.fill();

    const didDraw = drawSprite(sprites.icons[itemType.icon], iconX, iconY, ITEM_DRAW.size, ITEM_DRAW.size);
    if (!didDraw) {
      drawItemFallbackShape(itemType, sx, sy);
    }
    ctx.restore();
  }
}

function actorVisualGrid(actor) {
  if (actor === state.player) return getPlayerVisualGrid();
  if (actor.moveTime > 0) {
    const progress = 1 - actor.moveTime / Math.max(1, actor.moveDuration || 1);
    const eased = progress * progress * (3 - 2 * progress);
    return {
      x: (actor.moveFromX ?? actor.x) + (actor.x - (actor.moveFromX ?? actor.x)) * eased,
      y: (actor.moveFromY ?? actor.y) + (actor.y - (actor.moveFromY ?? actor.y)) * eased,
    };
  }
  return actor;
}

function actorFootY(actor) {
  if (actor === state.player) {
    return gridToWorldY(getPlayerVisualGrid().y) + TILE;
  }
  return gridToWorldY(actorVisualGrid(actor).y) + TILE;
}

function actorDrawPosition(actor, draw) {
  const visual = actorVisualGrid(actor);
  const footX = gridToWorldX(visual.x) + TILE / 2;
  const footY = gridToWorldY(visual.y) + TILE;
  let reactionX = 0;
  let reactionY = 0;

  if (actor === state.player && actor.hitTime > 0) {
    const progress = actor.hitTime / Math.max(1, actor.hitDuration || 1);
    const direction = directionToDelta(actor.hitDirection || "down");
    const shake = Math.sin(progress * Math.PI * 8) * 1.4;
    reactionX += direction.dx * PLAYER_MOTION.damageKnockback * progress;
    reactionY += direction.dy * PLAYER_MOTION.damageKnockback * progress;
    reactionX += shake;
  }

  if (actor !== state.player && actor.hitTime > 0) {
    const progress = actor.hitTime / Math.max(1, actor.hitDuration || 1);
    const direction = directionToDelta(actor.hitDirection || "down");
    const knockback = monsterSystem.definitionByKey(actor.sprite).motion.hitKnockback || 5;
    reactionX += direction.dx * knockback * progress;
    reactionY += direction.dy * knockback * progress;
  }

  if (actor !== state.player && actor.counterTime > 0) {
    const progress = actor.counterTime / Math.max(1, actor.counterDuration || 1);
    const direction = directionToDelta(actor.counterDirection || "down");
    const lunge = progress > 0.5 ? (1 - progress) * 2 * 0.24 : progress * 2 * 0.24;
    reactionX += direction.dx * TILE * lunge;
    reactionY += direction.dy * TILE * lunge;
  }

  return {
    x: worldToScreenX(footX + draw.offsetX + reactionX),
    y: worldToScreenY(footY + draw.offsetY + reactionY),
  };
}

function drawPlayerShadow(position, tuning) {
  const scale = tuning.shadowScale || 1;
  ctx.save();
  ctx.fillStyle = "rgba(3, 7, 18, 0.34)";
  ctx.beginPath();
  ctx.ellipse(
    position.x + PLAYER_DRAW.w / 2,
    position.y + PLAYER_DRAW.h - 2,
    15 * scale,
    5 * scale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();
}

function playerDrawTuning() {
  const visual = getPlayerVisualGrid();
  const tuning = {
    offsetX: 0,
    offsetY: 0,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    alpha: 1,
    shadowScale: 1,
  };

  if (visual.walking) {
    const step = Math.sin(visual.progress * Math.PI * 2);
    tuning.offsetY -= Math.abs(step) * PLAYER_MOTION.walkBob;
    tuning.rotation = step * PLAYER_MOTION.walkTilt;
    tuning.shadowScale = 1 - Math.abs(step) * 0.08;
  } else if (visual.attacking) {
    const strike = Math.sin(visual.progress * Math.PI);
    const side = state.player.direction === "left" ? -1 : state.player.direction === "right" ? 1 : 0;
    tuning.offsetY -= strike * 2;
    tuning.scaleX = 1 + strike * 0.04;
    tuning.scaleY = 1 - strike * 0.025;
    tuning.rotation = side * PLAYER_MOTION.attackTilt * strike;
    tuning.shadowScale = 1 + strike * 0.05;
  } else {
    const breath = Math.sin(runtime.elapsed / PLAYER_MOTION.idleCycle);
    tuning.offsetY -= (breath + 1) * 0.45;
    tuning.scaleY = 1 + breath * 0.012;
    tuning.scaleX = 1 - breath * 0.006;
  }

  if (state.player.hitTime > 0) {
    const progress = state.player.hitTime / Math.max(1, state.player.hitDuration || 1);
    tuning.alpha = Math.floor(state.player.hitTime / 42) % 2 === 0 ? 0.58 : 1;
    tuning.rotation += Math.sin(progress * Math.PI * 6) * 0.06;
    tuning.scaleX *= 1 + progress * 0.025;
    tuning.scaleY *= 1 - progress * 0.018;
  }

  return tuning;
}

function drawPlayerSpriteWithTuning(sprite, position, tuning) {
  drawPlayerShadow(position, tuning);

  const drawW = sprite?.drawW || PLAYER_DRAW.w;
  const drawH = sprite?.drawH || PLAYER_DRAW.h;
  const drawOffsetX = sprite?.drawOffsetX || 0;
  const drawOffsetY = sprite?.drawOffsetY || 0;

  ctx.save();
  ctx.globalAlpha = tuning.alpha;
  ctx.translate(position.x + PLAYER_DRAW.w / 2 + tuning.offsetX, position.y + PLAYER_DRAW.h + tuning.offsetY);
  ctx.rotate(tuning.rotation);
  ctx.scale(tuning.scaleX, tuning.scaleY);
  const didDraw = drawSprite(
    sprite,
    -drawW / 2 + drawOffsetX,
    -drawH + drawOffsetY,
    drawW,
    drawH
  );
  if (!didDraw) {
    drawPlayerShape(-PLAYER_DRAW.w / 2, -PLAYER_DRAW.h);
  }
  ctx.restore();

  return didDraw;
}

function drawEnemyHpBar(enemy, position, draw) {
  if (!enemy.maxHp || enemy.hp >= enemy.maxHp || enemy.hp <= 0) return;

  const ratio = clamp(enemy.hp / enemy.maxHp, 0, 1);
  const barWidth = 26;
  const barHeight = 3.5;
  const x = position.x + draw.w / 2 - barWidth / 2;
  const y = position.y - 7;

  ctx.save();
  ctx.fillStyle = enemy.encounterRank === "strong" ? "rgba(88, 28, 135, 0.9)" : "rgba(3, 7, 18, 0.72)";
  ctx.fillRect(x - 1, y - 1, barWidth + 2, barHeight + 2);
  ctx.fillStyle = ratio > 0.5 ? "#4ade80" : ratio > 0.25 ? "#facc15" : "#f87171";
  ctx.fillRect(x, y, barWidth * ratio, barHeight);
  ctx.restore();
}

function drawEnemyStatusMarks(enemy, position, draw) {
  const marks = statusSystem.marks(enemy);
  if (marks.length === 0) return;
  const y = position.y - (enemy.hp < enemy.maxHp ? 17 : 9);
  const gap = 5;
  const widths = marks.map((mark) => Math.max(18, mark.mark.length * 9 + 6));
  const totalWidth = widths.reduce((sum, width) => sum + width, 0) + gap * (marks.length - 1);
  let x = position.x + draw.w / 2 - totalWidth / 2;

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 10px 'Yu Gothic UI', sans-serif";
  for (let index = 0; index < marks.length; index++) {
    const mark = marks[index];
    const width = widths[index];
    ctx.fillStyle = "rgba(3, 7, 18, 0.82)";
    ctx.fillRect(x, y - 7, width, 14);
    ctx.fillStyle = mark.color;
    ctx.fillText(mark.mark, x + width / 2, y);
    x += width + gap;
  }
  ctx.restore();
}

function drawStrongEnemyAura(position, draw) {
  const pulse = (Math.sin(runtime.elapsed / 170) + 1) / 2;
  const centerX = position.x + draw.w / 2;
  const footY = position.y + draw.h;
  ctx.save();
  ctx.globalAlpha = 0.2 + pulse * 0.12;
  ctx.strokeStyle = "#e879f9";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(centerX, footY - 3, 18 + pulse * 4, 7 + pulse * 2, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.08 + pulse * 0.06;
  ctx.fillStyle = "#c026d3";
  ctx.beginPath();
  ctx.ellipse(centerX, position.y + draw.h * 0.55, draw.w * 0.43, draw.h * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEnemyActor(enemy) {
  const monster = monsterSystem.definitionByKey(enemy.sprite);
  const draw = monster.draw;
  const motion = monster.motion;
  const position = actorDrawPosition(enemy, draw);
  const clips = sprites.monsters[enemy.sprite];
  ctx.save();
  if (enemy.encounterRank === "strong") {
    drawStrongEnemyAura(position, draw);
  }
  drawEnemySpriteWithIdle(enemy, clips, position, draw, motion);
  ctx.restore();
  drawEnemyHpBar(enemy, position, draw);
  drawEnemyStatusMarks(enemy, position, draw);
}

function drawPlayerActor() {
  const sprite = getPlayerSprite();
  const position = actorDrawPosition(state.player, PLAYER_DRAW);
  const tuning = playerDrawTuning();
  let didDraw = false;

  if (state.gameOver.active) {
    const progress = clamp(state.gameOver.age / 520, 0, 1);
    drawPlayerShadow(position, { shadowScale: Math.max(0.45, 1 - progress * 0.4) });
    ctx.save();
    ctx.globalAlpha = 1 - progress * 0.22;
    ctx.translate(position.x + PLAYER_DRAW.w / 2, position.y + PLAYER_DRAW.h - 10 + progress * 8);
    ctx.rotate(-0.65 * progress);
    didDraw = drawSprite(sprite, -PLAYER_DRAW.w / 2, -PLAYER_DRAW.h + 10, PLAYER_DRAW.w, PLAYER_DRAW.h);
    if (!didDraw) {
      drawPlayerShape(-PLAYER_DRAW.w / 2, -PLAYER_DRAW.h + 10);
    }
    ctx.restore();
  } else {
    didDraw = drawPlayerSpriteWithTuning(sprite, position, tuning);
  }
}

function drawActorLayer() {
  const actors = [
    ...state.enemies
      .filter((e) => e.hp > 0 && isVisibleTile(e.x, e.y))
      .map((enemy) => ({ type: "enemy", actor: enemy })),
    { type: "player", actor: state.player },
  ];

  actors.sort((a, b) => actorFootY(a.actor) - actorFootY(b.actor));

  for (const entry of actors) {
    if (entry.type === "player") {
      drawPlayerActor();
    } else {
      drawEnemyActor(entry.actor);
    }
  }
}

function drawEnemyLayer() {
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    if (!isVisibleTile(e.x, e.y)) continue;
    drawEnemyActor(e);
  }
}

function drawPlayerLayer() {
  drawPlayerActor();
}

function effectScreenCenter(effect) {
  return {
    x: worldToScreenX(gridToWorldX(effect.x) + TILE / 2),
    y: worldToScreenY(gridToWorldY(effect.y) + TILE / 2),
  };
}

function drawAlertEffect(effect) {
  const progress = effect.age / effect.duration;
  const alpha = progress < 0.75 ? 1 : Math.max(0, 1 - (progress - 0.75) / 0.25);
  const pop = 1 + Math.max(0, 1 - progress * 3.2) * 0.7;
  const center = effectScreenCenter(effect);
  const x = center.x;
  const y = center.y - TILE * 1.35 - Math.min(progress * 8, 4);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(pop, pop);
  const strong = effect.variant === "strong";
  const text = strong ? "!!" : "！";
  ctx.font = `bold ${strong ? 18 : 17}px 'Yu Gothic UI', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = strong ? "#f0abfc" : "#fde047";
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawSlashEffect(effect) {
  const progress = effect.age / effect.duration;
  const alpha = Math.max(0, 1 - progress);
  const center = effectScreenCenter(effect);
  const angles = {
    right: [-0.8, 0.8],
    left: [Math.PI - 0.8, Math.PI + 0.8],
    down: [0.8, Math.PI - 0.8],
    up: [Math.PI + 0.8, Math.PI * 2 - 0.8],
  };
  const [start, end] = angles[effect.direction] || angles.down;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = "rgba(255, 244, 214, 0.95)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(center.x, center.y, 18 + progress * 5, start, end);
  ctx.stroke();
  ctx.strokeStyle = "rgba(251, 191, 36, 0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(center.x, center.y, 11 + progress * 6, start, end);
  ctx.stroke();
  ctx.restore();
}

function drawImpactEffect(effect) {
  const progress = effect.age / effect.duration;
  const alpha = Math.max(0, 1 - progress);
  const center = effectScreenCenter(effect);
  const radius = 5 + progress * 12;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = "#fef3c7";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(center.x - radius, center.y);
  ctx.lineTo(center.x + radius, center.y);
  ctx.moveTo(center.x, center.y - radius);
  ctx.lineTo(center.x, center.y + radius);
  ctx.stroke();
  ctx.restore();
}

function drawDefeatEffect(effect) {
  const progress = effect.age / effect.duration;
  const alpha = Math.max(0, 1 - progress);
  const center = effectScreenCenter(effect);

  const monster = monsterSystem.definitionByKey(effect.sprite);
  const frame = monsterSystem.frameAtProgress(monsterSystem.clipFor(sprites.monsters[effect.sprite], "defeat"), progress);
  if (frame?.sprite) {
    const position = actorDrawPosition(effect, monster.draw);
    const anchorY = monster.draw.h * monster.motion.anchor;
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha * 1.35);
    drawEnemyShadow(position, monster.draw, monster.motion, { shadowScale: 1 - progress * 0.25 });
    drawSprite(frame.sprite, position.x, position.y, monster.draw.w, monster.draw.h);
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#fca5a5";
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI * 2 * i) / 6;
    const distance = 6 + progress * 18;
    ctx.fillRect(center.x + Math.cos(angle) * distance, center.y + Math.sin(angle) * distance, 4, 4);
  }
  ctx.restore();
}

function drawMonsterBurstEffect(effect) {
  const progress = effect.age / effect.duration;
  const alpha = Math.max(0, 1 - progress);
  const center = effectScreenCenter(effect);
  const isAttack = effect.variant === "attack";
  const burst = monsterSystem.definitionByKey(effect.sprite).burst;
  const spread = isAttack ? burst.attackSpread : burst.hitSpread;
  const color = isAttack ? burst.attackColor : burst.hitColor;
  const count = Math.max(1, burst.count || monsterSystem.defaults.burst.count);
  const size = burst.size || monsterSystem.defaults.burst.size;

  ctx.save();
  ctx.globalAlpha = alpha * (isAttack ? 0.75 : 0.9);

  if (burst.kind === "particles") {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const angle = Math.PI * 0.4 + i * (Math.PI / Math.max(2, count));
      const distance = 5 + progress * spread;
      ctx.beginPath();
      ctx.arc(center.x + Math.cos(angle) * distance, center.y + Math.sin(angle) * distance, size, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (burst.kind === "arcs") {
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const lift = Math.floor(i / 2) * 4;
      ctx.beginPath();
      ctx.moveTo(center.x, center.y - 5 - lift);
      ctx.quadraticCurveTo(
        center.x + side * (10 + progress * spread),
        center.y - 12 - lift + progress * 8,
        center.x + side * (19 + progress * spread * 0.65),
        center.y + 3
      );
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + 0.3;
      const distance = 4 + progress * spread;
      ctx.fillRect(center.x + Math.cos(angle) * distance, center.y + Math.sin(angle) * distance, size, size);
    }
  }

  ctx.restore();
}

function drawThrowItemEffect(effect) {
  const progress = clamp(effect.age / effect.duration, 0, 1);
  const gridX = effect.fromX + (effect.x - effect.fromX) * progress;
  const gridY = effect.fromY + (effect.y - effect.fromY) * progress;
  const size = ITEM_DRAW.size * 0.82;
  const centerX = worldToScreenX(gridToWorldX(gridX) + TILE / 2);
  const centerY = worldToScreenY(gridToWorldY(gridY) + TILE / 2 - 4);

  ctx.save();
  ctx.globalAlpha = 1 - progress * 0.25;
  ctx.translate(centerX, centerY);
  ctx.rotate(progress * Math.PI * 2);
  const didDraw = drawSprite(sprites.icons[effect.icon], -size / 2, -size / 2, size, size);
  if (!didDraw) {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(-size / 4, -size / 4, size / 2, size / 2);
  }
  ctx.restore();
}

function drawMagicBoltEffect(effect) {
  const progress = clamp(effect.age / effect.duration, 0, 1);
  const gridX = effect.fromX + (effect.x - effect.fromX) * progress;
  const gridY = effect.fromY + (effect.y - effect.fromY) * progress;
  const centerX = worldToScreenX(gridToWorldX(gridX) + TILE / 2);
  const centerY = worldToScreenY(gridToWorldY(gridY) + TILE / 2);

  ctx.save();
  ctx.globalAlpha = 1 - progress * 0.25;
  ctx.shadowBlur = 10;
  ctx.shadowColor = effect.color;
  ctx.fillStyle = effect.color;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 4 + Math.sin(progress * Math.PI) * 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEffectsLayer() {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 12px 'Yu Gothic UI', sans-serif";

  for (const effect of effects) {
    if (!isVisibleTile(effect.x, effect.y)) continue;

    if (effect.type === "alert") {
      drawAlertEffect(effect);
      continue;
    }

    if (effect.type === "slash") {
      drawSlashEffect(effect);
      continue;
    }

    if (effect.type === "impact") {
      drawImpactEffect(effect);
      continue;
    }

    if (effect.type === "defeat") {
      drawDefeatEffect(effect);
      continue;
    }

    if (effect.type === "monsterBurst") {
      drawMonsterBurstEffect(effect);
      continue;
    }

    if (effect.type === "throwItem") {
      drawThrowItemEffect(effect);
      continue;
    }

    if (effect.type === "magicBolt") {
      drawMagicBoltEffect(effect);
      continue;
    }

    if (effect.type !== "floatingText") continue;

    const progress = effect.age / effect.duration;
    const alpha = Math.max(0, 1 - progress);
    const px = worldToScreenX(gridToWorldX(effect.x) + TILE / 2);
    const py = worldToScreenY(gridToWorldY(effect.y) + 8 - progress * 14);

    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
    ctx.fillText(effect.text, px + 1, py + 1);
    ctx.fillStyle = effect.color;
    ctx.fillText(effect.text, px, py);
  }

  ctx.restore();
}

function drawMenuLayer() {
  if (state.menu.type === "inventory" && !state.gameOver.active) {
    drawInventoryMenu();
  }
}

function equippedSlotOfItem(item) {
  return Object.keys(state.player.equipment).find((slot) => state.player.equipment[slot] === item.id) || null;
}

function drawInventoryMenu() {
  const panelWidth = 440;
  const panelHeight = 380;
  const panelX = Math.round((canvas.width - panelWidth) / 2);
  const panelY = Math.round((canvas.height - panelHeight) / 2);
  const items = state.player.inventory;
  const selected = currentInventoryItem();

  ctx.save();
  ctx.fillStyle = "rgba(6, 8, 13, 0.68)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111827";
  ctx.fillRect(panelX, panelY, panelWidth, panelHeight);
  ctx.fillStyle = "rgba(9, 13, 20, 0.7)";
  ctx.fillRect(panelX + 10, panelY + 10, panelWidth - 20, panelHeight - 20);
  ctx.strokeStyle = "#d6b15f";
  ctx.lineWidth = 3;
  ctx.strokeRect(panelX + 2, panelY + 2, panelWidth - 4, panelHeight - 4);
  ctx.strokeStyle = "#5f4624";
  ctx.lineWidth = 2;
  ctx.strokeRect(panelX + 9, panelY + 9, panelWidth - 18, panelHeight - 18);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#facc15";
  ctx.font = "bold 22px 'Yu Gothic UI', sans-serif";
  ctx.fillText("持ち物", panelX + 24, panelY + 34);

  ctx.font = "bold 14px 'Yu Gothic UI', sans-serif";
  if (items.length === 0) {
    ctx.fillStyle = "#8ea3c5";
    ctx.fillText("持ち物はない", panelX + 32, panelY + 92);
  } else {
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const rowY = panelY + 74 + index * 24;
      const isSelected = index === state.menu.selectedIndex;

      if (isSelected) {
        ctx.fillStyle = "rgba(214, 177, 95, 0.24)";
        ctx.fillRect(panelX + 22, rowY - 12, panelWidth - 44, 22);
        ctx.fillStyle = "#facc15";
        ctx.fillText(">", panelX + 24, rowY);
      }

      ctx.fillStyle = isSelected ? "#f8fafc" : "#dbeafe";
      ctx.fillText(`${index + 1}. ${itemSystem.displayName(item)}`, panelX + 42, rowY);

      ctx.fillStyle = isSelected ? "#cbd5e1" : "#8ea3c5";
      ctx.fillText(itemSystem.kindLabel(item), panelX + 250, rowY);

      const equippedSlot = equippedSlotOfItem(item);
      if (equippedSlot) {
        ctx.fillStyle = "#facc15";
        ctx.fillText(equippedSlot === "shield" ? "装備 盾" : "装備 武器", panelX + 310, rowY);
      }
    }
  }

  const detailY = panelY + 282;
  ctx.fillStyle = "#090d14";
  ctx.fillRect(panelX + 22, detailY, panelWidth - 44, 62);
  ctx.strokeStyle = "#6b4e27";
  ctx.lineWidth = 2;
  ctx.strokeRect(panelX + 22, detailY, panelWidth - 44, 62);

  ctx.font = "bold 14px 'Yu Gothic UI', sans-serif";
  ctx.fillStyle = "#e6ecff";
  const effectLine = selected
    ? `[${itemSystem.kindLabel(selected)}] ${itemSystem.effectText(selected)}`
    : "アイテムを持っていない。";
  ctx.fillText(effectLine, panelX + 36, detailY + 22);

  ctx.font = "12px 'Yu Gothic UI', sans-serif";
  ctx.fillStyle = "#9fb2d4";
  ctx.fillText(selected ? itemSystem.flavorText(selected) : "", panelX + 36, detailY + 44);

  ctx.fillStyle = "#c8d3f0";
  ctx.font = "bold 12px 'Yu Gothic UI', sans-serif";
  const actionHint = selected ? `Enter: ${itemSystem.actionLabel(selected)}` : "Enter: 使う/装備";
  const hint = items.length > 0 ? `${actionHint}  T: 投げる  D: 置く  Esc: 閉じる` : "Esc: 閉じる";
  ctx.fillText(hint, panelX + 24, panelY + panelHeight - 20);
  ctx.restore();
}

function drawLowHpVignette() {
  if (state.gameOver.active || state.player.hp <= 0 || state.player.maxHp <= 0) return;
  const ratio = state.player.hp / state.player.maxHp;
  if (ratio > 0.35) return;

  const severity = clamp((0.35 - ratio) / 0.35, 0, 1);
  const pulse = 0.75 + Math.sin(runtime.elapsed / 300) * 0.25;
  const alpha = (0.16 + severity * 0.3) * pulse;
  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;
  const innerRadius = Math.min(canvas.width, canvas.height) * 0.34;
  const outerRadius = Math.max(canvas.width, canvas.height) * 0.72;

  const gradient = ctx.createRadialGradient(centerX, centerY, innerRadius, centerX, centerY, outerRadius);
  gradient.addColorStop(0, "rgba(159, 18, 57, 0)");
  gradient.addColorStop(1, `rgba(159, 18, 57, ${alpha.toFixed(3)})`);

  ctx.save();
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

function drawFloorTransitionLayer() {
  if (!floorTransition.active) return;

  const fadeOutEnd = floorTransition.fadeOut;
  const holdEnd = fadeOutEnd + floorTransition.hold;
  const total = holdEnd + floorTransition.fadeIn;
  const age = floorTransition.age;

  let darkness;
  if (age < fadeOutEnd) {
    darkness = age / fadeOutEnd;
  } else if (age < holdEnd) {
    darkness = 1;
  } else {
    darkness = Math.max(0, 1 - (age - holdEnd) / floorTransition.fadeIn);
  }

  ctx.save();
  ctx.globalAlpha = darkness;
  ctx.fillStyle = "#020412";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();

  const cardIn = clamp((age - fadeOutEnd * 0.85) / 180, 0, 1);
  const cardAlpha = cardIn * darkness;
  if (cardAlpha <= 0 || !floorTransition.floorGenerated) return;

  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;
  const rise = (1 - cardIn) * 8;

  ctx.save();
  ctx.globalAlpha = cardAlpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = "bold 40px 'Yu Gothic UI', sans-serif";
  ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
  ctx.fillText(`${state.floor}F`, centerX + 2, centerY + rise + 2);
  ctx.fillStyle = "#e2c56b";
  ctx.fillText(`${state.floor}F`, centerX, centerY + rise);

  ctx.strokeStyle = "rgba(214, 177, 95, 0.65)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - 90, centerY + rise - 34);
  ctx.lineTo(centerX + 90, centerY + rise - 34);
  ctx.moveTo(centerX - 90, centerY + rise + 34);
  ctx.lineTo(centerX + 90, centerY + rise + 34);
  ctx.stroke();

  ctx.font = "bold 15px 'Yu Gothic UI', sans-serif";
  ctx.fillStyle = "rgba(226, 197, 107, 0.92)";
  ctx.fillText(state.floorTheme?.name || standardFloorTheme.name, centerX, centerY + rise + 50);

  ctx.font = "12px 'Yu Gothic UI', sans-serif";
  ctx.fillStyle = "rgba(226, 232, 240, 0.75)";
  ctx.fillText(
    state.floorTheme?.arrivalText || standardFloorTheme.arrivalText,
    centerX,
    centerY + rise + 70
  );
  ctx.restore();
}

function drawSceneBackdrop(image, fallbackColor, accentColor) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = fallbackColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const imageDrawn = drawSprite({ image }, 0, 0, canvas.width, canvas.height);
  if (!imageDrawn) {
    ctx.fillStyle = accentColor;
    for (let y = 0; y < canvas.height; y += 48) {
      for (let x = (y / 48) % 2 === 0 ? 0 : 24; x < canvas.width; x += 64) {
        ctx.fillRect(x, y, 40, 24);
      }
    }
  }
  ctx.fillStyle = imageDrawn ? "rgba(3, 7, 18, 0.16)" : "rgba(3, 7, 18, 0.42)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawScenePanel(x, y, width, height, fill = "rgba(8, 13, 24, 0.9)") {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = "#d6b15f";
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1, y + 1, width - 2, height - 2);
  ctx.strokeStyle = "#5f4624";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 7, y + 7, width - 14, height - 14);
}

function drawTitleScene() {
  drawSceneBackdrop(images.ui.title, "#07111f", "#142a3e");
  const titleCenterX = 459;
  drawScenePanel(300, 50, 318, 370, "rgba(5, 10, 20, 0.58)");

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f8e7a6";
  ctx.font = "bold 23px 'Yu Gothic UI', sans-serif";
  ctx.fillText("吾郎の", titleCenterX, 128);
  ctx.fillStyle = "#facc15";
  ctx.font = "bold 30px 'Yu Gothic UI', sans-serif";
  ctx.fillText("不思議なダンジョン", titleCenterX, 174);
  ctx.strokeStyle = "rgba(120, 53, 15, 0.85)";
  ctx.lineWidth = 2;
  ctx.strokeRect(330, 211, 258, 2);

  ctx.fillStyle = "#e6ecff";
  ctx.font = "bold 16px 'Yu Gothic UI', sans-serif";
  ctx.fillText("キーを押して冒険を始める", titleCenterX, 270);
  ctx.fillStyle = "#fde68a";
  ctx.font = "bold 15px 'Yu Gothic UI', sans-serif";
  ctx.fillText("H : 操作説明", titleCenterX, 324);
  ctx.fillText(`S : 音 ${sound.muted ? "OFF" : "ON"}`, titleCenterX, 352);
  ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
  ctx.font = "12px 'Yu Gothic UI', sans-serif";
  ctx.fillText("矢印キー / WASD で移動", titleCenterX, 390);
  ctx.restore();
}

function drawHelpScene() {
  drawSceneBackdrop(null, "#091425", "#13263a");
  drawScenePanel(44, 28, 552, 424);
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#facc15";
  ctx.textAlign = "center";
  ctx.font = "bold 25px 'Yu Gothic UI', sans-serif";
  ctx.fillText("操作説明", canvas.width / 2, 64);

  const helpLines = [
    ["移動・攻撃", "矢印キー / WASD（敵の方向へ入力で攻撃）"],
    ["足踏み", "Space"],
    ["ダッシュ", "Shift + 方向キー"],
    ["持ち物", "I で開く / Enter で使う・装備する"],
    ["即時操作", "1〜9 使用 / Shift+番号 投げる"],
    ["持ち物メニュー", "Alt+番号 置く / メニュー内 T・D"],
    ["ミニマップ", "M"],
    ["状態異常", "毒は継続ダメージ、眠りは行動不能"],
    ["目的", "青い階段を探して、より深い階へ進もう"],
  ];
  ctx.textAlign = "left";
  for (let index = 0; index < helpLines.length; index++) {
    const y = 108 + index * 34;
    ctx.fillStyle = "#fde68a";
    ctx.font = "bold 14px 'Yu Gothic UI', sans-serif";
    ctx.fillText(helpLines[index][0], 78, y);
    ctx.fillStyle = "#e6ecff";
    ctx.font = "14px 'Yu Gothic UI', sans-serif";
    ctx.fillText(helpLines[index][1], 202, y);
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#facc15";
  ctx.font = "bold 14px 'Yu Gothic UI', sans-serif";
  ctx.fillText("Esc : タイトルへ戻る", canvas.width / 2, 424);
  ctx.restore();
}

function createRunSummary() {
  const themeNames = Array.from(state.stats.themesSeen, (key) => floorThemeByKey(key).name);
  return {
    reason: state.gameOver.reason || defeatReasons.fallbackEnemy,
    deepestFloor: state.stats.deepestFloor,
    defeated: state.stats.defeated,
    strongDefeated: state.stats.strongDefeated,
    level: state.player.level,
    exp: state.player.exp,
    turns: state.stats.turns,
    itemsUsed: state.stats.itemsUsed,
    itemsPicked: state.stats.itemsPicked,
    themesSeen: themeNames,
    weapon: equippedNameForSlot("weapon"),
    shield: equippedNameForSlot("shield"),
  };
}

function finalizeRunResult() {
  const summary = createRunSummary();
  summary.score = runRecordSystem.scoreOf(summary);
  const merged = runRecordSystem.merge(summary);
  state.result.summary = summary;
  state.result.record = merged.record;
  state.result.updatedFields = merged.updatedFields;
  state.result.storageAvailable = safeStorage.isAvailable() && merged.saved;
}

function enterResultScene() {
  if (!state.gameOver.active) return;
  if (!state.result.summary) finalizeRunResult();
  state.scene = "result";
  stopDash();
  playSound("menu");
}

function drawResultScene() {
  const summary = state.result.summary;
  drawSceneBackdrop(images.ui.result, "#130c1c", "#2a1838");
  const panelX = 242;
  const panelCenterX = 432;
  drawScenePanel(panelX, 14, 380, 450, "rgba(7, 9, 19, 0.56)");
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillStyle = "#facc15";
  ctx.font = "bold 24px 'Yu Gothic UI', sans-serif";
  ctx.fillText("冒険の記録", panelCenterX, 42);

  if (!summary) {
    ctx.fillStyle = "#e6ecff";
    ctx.font = "16px 'Yu Gothic UI', sans-serif";
    ctx.fillText("記録はまだありません。", panelCenterX, 230);
    ctx.restore();
    return;
  }

  ctx.textAlign = "left";
  ctx.fillStyle = "#fca5a5";
  ctx.font = "bold 13px 'Yu Gothic UI', sans-serif";
  splitTextByLength(summary.reason, 22)
    .slice(0, 2)
    .forEach((line, index) => ctx.fillText(line, 264, 72 + index * 18));

  ctx.fillStyle = "#fde68a";
  ctx.font = "bold 14px 'Yu Gothic UI', sans-serif";
  ctx.fillText("今回の結果", 264, 112);
  const resultColumns = [
    [
      `スコア      ${summary.score}`,
      `到達階層    ${summary.deepestFloor}F`,
      `レベル      ${summary.level}`,
      `経験値      ${summary.exp}`,
      `撃破数      ${summary.defeated}`,
    ],
    [
      `強敵撃破    ${summary.strongDefeated}`,
      `使用 / 拾得 ${summary.itemsUsed} / ${summary.itemsPicked}`,
      `経過ターン  ${summary.turns}`,
      `武器        ${summary.weapon}`,
      `盾          ${summary.shield}`,
    ],
  ];
  ctx.fillStyle = "#e6ecff";
  ctx.font = "12px 'Yu Gothic UI', sans-serif";
  resultColumns.forEach((lines, columnIndex) =>
    lines.forEach((line, index) => ctx.fillText(line, 264 + columnIndex * 178, 138 + index * 22))
  );

  ctx.fillStyle = "#fde68a";
  ctx.font = "bold 14px 'Yu Gothic UI', sans-serif";
  ctx.fillText("通ったフロア", 264, 260);
  const themeText = summary.themesSeen.length > 0 ? summary.themesSeen.join(" → ") : "記録なし";
  const themeLines = splitTextByLength(themeText, 27).slice(0, 2);
  ctx.fillStyle = "#e6ecff";
  ctx.font = "12px 'Yu Gothic UI', sans-serif";
  themeLines.forEach((line, index) => ctx.fillText(line, 264, 284 + index * 19));

  ctx.fillStyle = "#fde68a";
  ctx.font = "bold 14px 'Yu Gothic UI', sans-serif";
  ctx.fillText("自己ベスト", 264, 326);
  if (!state.result.storageAvailable) {
    ctx.fillStyle = "#fca5a5";
    ctx.font = "13px 'Yu Gothic UI', sans-serif";
    splitTextByLength("この環境では記録を保存できません", 22).forEach((line, index) =>
      ctx.fillText(line, 264, 354 + index * 22)
    );
  } else {
    const record = state.result.record;
    const updated = new Set(state.result.updatedFields);
    const bestColumns = [
      [
        ["bestScore", `最高スコア ${record.bestScore}`],
        ["bestFloor", `最高到達   ${record.bestFloor}F`],
        ["bestLevel", `最高レベル ${record.bestLevel}`],
      ],
      [
        ["bestDefeated", `最多撃破     ${record.bestDefeated}`],
        ["bestStrongDefeated", `最多強敵撃破 ${record.bestStrongDefeated}`],
        [null, `冒険回数     ${record.runCount}`],
      ],
    ];
    ctx.font = "12px 'Yu Gothic UI', sans-serif";
    bestColumns.forEach((lines, columnIndex) =>
      lines.forEach(([field, label], index) => {
        const isUpdated = field && updated.has(field);
        ctx.fillStyle = field ? (isUpdated ? "#facc15" : "#e6ecff") : "rgba(226, 232, 240, 0.72)";
        ctx.fillText(`${isUpdated ? "★ " : "  "}${label}`, 264 + columnIndex * 178, 352 + index * 24);
      })
    );
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#facc15";
  ctx.font = "bold 14px 'Yu Gothic UI', sans-serif";
  ctx.fillText("R : 再挑戦     Esc : タイトルへ", panelCenterX, 438);
  ctx.restore();
}

function drawOverlayLayer() {
  drawLowHpVignette();

  if (overlay.flashTime > 0) {
    const progress = overlay.flashTime / Math.max(1, overlay.flashDuration);
    ctx.save();
    ctx.globalAlpha = progress;
    ctx.fillStyle = overlay.flashColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  if (state.gameOver.active) {
    drawGameOverLayer();
  }
}

function drawGameOverLayer() {
  const progress = clamp(state.gameOver.age / state.gameOver.duration, 0, 1);
  const fade = clamp(progress * 1.4, 0, 0.78);
  const panelAlpha = clamp((progress - 0.25) / 0.55, 0, 1);
  const panelWidth = 420;
  const panelHeight = 356;
  const panelX = Math.round((canvas.width - panelWidth) / 2);
  const panelY = Math.round((canvas.height - panelHeight) / 2);
  const reasonLines = splitTextByLength(state.gameOver.reason || defeatReasons.fallbackEnemy, 15);

  ctx.save();
  ctx.fillStyle = `rgba(6, 8, 13, ${fade})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (panelAlpha > 0) {
    ctx.globalAlpha = panelAlpha;
    ctx.fillStyle = "#111827";
    ctx.fillRect(panelX, panelY, panelWidth, panelHeight);
    ctx.fillStyle = "rgba(9, 13, 20, 0.72)";
    ctx.fillRect(panelX + 10, panelY + 10, panelWidth - 20, panelHeight - 20);
    ctx.strokeStyle = "#d6b15f";
    ctx.lineWidth = 3;
    ctx.strokeRect(panelX + 2, panelY + 2, panelWidth - 4, panelHeight - 4);
    ctx.strokeStyle = "#5f4624";
    ctx.lineWidth = 2;
    ctx.strokeRect(panelX + 9, panelY + 9, panelWidth - 18, panelHeight - 18);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 18px 'Yu Gothic UI', sans-serif";
    ctx.fillText("ゲームオーバー", canvas.width / 2, panelY + 34);

    ctx.fillStyle = "#fca5a5";
    ctx.font = reasonLines.length > 1 ? "bold 23px 'Yu Gothic UI', sans-serif" : "bold 28px 'Yu Gothic UI', sans-serif";
    for (let i = 0; i < reasonLines.length; i++) {
      ctx.fillText(reasonLines[i], canvas.width / 2, panelY + 68 + i * 28);
    }

    ctx.fillStyle = "#e6ecff";
    ctx.font = "bold 15px 'Yu Gothic UI', sans-serif";
    const lines = [
      `到達階層: ${state.floor}F`,
      `レベル: ${state.player.level}`,
      `撃破数: ${state.stats.defeated}`,
      `強敵撃破数: ${state.stats.strongDefeated}`,
      `経験値: ${state.player.exp}`,
      `経過ターン: ${state.stats.turns}`,
      `武器: ${equippedNameForSlot("weapon")}`,
      `盾: ${equippedNameForSlot("shield")}`,
    ];

    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], canvas.width / 2, panelY + 128 + i * 23);
    }

    ctx.fillStyle = "#facc15";
    ctx.font = "bold 14px 'Yu Gothic UI', sans-serif";
    ctx.fillText("R : 再挑戦     Enter : 結果を見る", canvas.width / 2, panelY + panelHeight - 28);
  }

  ctx.restore();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  applyCameraShake();
  drawMapLayer();
  drawEventRoomLayer();
  drawStairsLayer();
  drawEventObjectLayer();
  drawItemLayer();
  drawVisibilityLayer();
  drawActorLayer();
  drawEffectsLayer();
  drawDebugStructureOverlay();
  ctx.restore();

  drawMinimapLayer();
  drawMenuLayer();
  drawOverlayLayer();
  drawFloorTransitionLayer();
}

function updateUi() {
  if (state.scene !== "playing") return;
  const attackBonus = weaponAttackBonus();
  const defenseBonus = shieldDefenseBonus();
  ui.floor.textContent = `${state.floor}F`;
  ui.level.textContent = state.player.level;
  ui.hp.textContent = `${Math.max(0, state.player.hp)} / ${state.player.maxHp}`;
  ui.atk.textContent = attackBonus > 0 ? `${state.player.atk} + ${attackBonus}` : state.player.atk;
  ui.def.textContent = defenseBonus > 0 ? `${state.player.def} + ${defenseBonus}` : state.player.def;
  ui.hunger.textContent = `${state.player.hunger} / ${state.player.maxHunger}`;
  ui.exp.textContent = expDisplayText();
  renderPlayerStatuses();
  ui.weapon.textContent = equippedNameForSlot("weapon");
  if (ui.shield) ui.shield.textContent = equippedNameForSlot("shield");
  renderInventory();
}

function renderPlayerStatuses() {
  if (!ui.status) return;
  const marks = statusSystem.marks(state.player);
  const renderKey = marks.map((mark) => `${mark.key}:${mark.remaining}`).join(",");
  if (renderKey === statusRenderKey) return;
  statusRenderKey = renderKey;
  ui.status.replaceChildren();
  if (marks.length === 0) {
    ui.status.textContent = "なし";
    return;
  }
  for (const mark of marks) {
    const span = document.createElement("span");
    span.textContent = `${mark.name}(${mark.remaining})`;
    span.style.color = mark.color;
    ui.status.appendChild(span);
  }
}

function renderInventory() {
  const equipmentKey = `${state.player.equipment.weapon || "none"}/${state.player.equipment.shield || "none"}`;
  const renderKey = `${equipmentKey}:${state.player.inventory
    .map((item) => `${item.id}-${item.type}+${item.upgrade || 0}[${item.uses ?? ""}]`)
    .join(",")}`;
  if (renderKey === inventoryRenderKey) return;
  inventoryRenderKey = renderKey;
  ui.inventory.innerHTML = "";

  if (state.player.inventory.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "なし";
    ui.inventory.appendChild(li);
    return;
  }

  for (let index = 0; index < state.player.inventory.length; index++) {
    const item = state.player.inventory[index];
    const li = document.createElement("li");
    li.textContent = `${itemSystem.displayName(item)} / ${itemSystem.effectText(item)}`;

    const equippedSlot = equippedSlotOfItem(item);
    if (equippedSlot) {
      const equipped = document.createElement("span");
      equipped.className = "equipped";
      equipped.textContent = equippedSlot === "shield" ? " 装備中(盾)" : " 装備中(武器)";
      li.appendChild(equipped);
    }

    ui.inventory.appendChild(li);
  }
}

function loop(timestamp = 0) {
  const delta = runtime.lastTime === 0 ? 0 : Math.min(MAX_DELTA, timestamp - runtime.lastTime);
  runtime.lastTime = timestamp;
  if (state.scene === "playing") {
    updateAnimations(delta);
    draw();
  } else if (state.scene === "title") {
    drawTitleScene();
  } else if (state.scene === "help") {
    drawHelpScene();
  } else {
    drawResultScene();
  }
  updateUi();
  requestAnimationFrame(loop);
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (
    key === " " ||
    key === "arrowup" ||
    key === "arrowdown" ||
    key === "arrowleft" ||
    key === "arrowright" ||
    key === "f2"
  ) {
    event.preventDefault();
  }

  if (state.scene !== "playing") {
    handleNonPlayingInput(key);
    return;
  }

  if (dash.active) {
    if (!event.repeat) {
      stopDash();
    }
    return;
  }

  if (key === "f2") {
    debug.structureOverlay = !debug.structureOverlay;
    addLog(`構造表示: ${debug.structureOverlay ? "ON" : "OFF"}`);
    return;
  }

  if (key === "m") {
    minimap.visible = !minimap.visible;
    addLog(`ミニマップ: ${minimap.visible ? "ON" : "OFF"}`);
    return;
  }

  if (key === "r" && state.gameOver.active) {
    startNewRun("再挑戦！");
    return;
  }

  if (key === "enter" && state.gameOver.active) {
    enterResultScene();
    return;
  }

  if (handleInventoryShortcut(event)) return;

  if (isMenuOpen()) {
    handleMenuInput(key);
    return;
  }

  if (key === "i") {
    openInventoryMenu();
    return;
  }

  const move = event.shiftKey ? startDash : tryMove;
  if (key === "arrowup" || key === "w") move(0, -1);
  if (key === "arrowdown" || key === "s") move(0, 1);
  if (key === "arrowleft" || key === "a") move(-1, 0);
  if (key === "arrowright" || key === "d") move(1, 0);
  if (key === " " && canAcceptInput()) tickTurn();
});

if (ui.soundToggle) {
  ui.soundToggle.addEventListener("click", () => {
    const nextMuted = !sound.muted;
    setSoundMuted(nextMuted);
    if (!nextMuted) {
      playSound("use");
    }
  });
  setSoundMuted(true);
}

if (debug.enabled) {
  if (debug.startFloor !== null) state.floor = debug.startFloor;
  window.GORO_DUNGEON_DEBUG_SNAPSHOT = () => ({
    scene: state.scene,
    floor: state.floor,
    floorTheme: state.floorTheme
      ? { key: state.floorTheme.key, name: state.floorTheme.name, arrivalText: state.floorTheme.arrivalText }
      : null,
    map: state.map.map((row) => row.slice()),
    rooms: state.rooms.map((room) => ({ ...room, doorways: room.doorways.slice() })),
    player: {
      x: state.player.x,
      y: state.player.y,
      hp: state.player.hp,
      maxHp: state.player.maxHp,
      hunger: state.player.hunger,
      maxHunger: state.player.maxHunger,
      attackPower: playerAttackPower(),
      defensePower: playerDefensePower(),
      equipment: { ...state.player.equipment },
      inventory: state.player.inventory.map((item) => ({ ...item })),
      statuses: state.player.statuses.map((status) => ({ ...status })),
    },
    stairs: { ...state.stairs },
    items: state.items.map((item) => ({ ...item })),
    eventRooms: state.eventRooms.map((eventRoom) => ({
      id: eventRoom.id,
      type: eventRoom.type,
      room: { ...eventRoom.room, doorways: eventRoom.room.doorways.slice() },
      discovered: Boolean(eventRoom.discovered),
    })),
    eventObjects: state.eventObjects.map((object) => ({ ...object })),
    enemies: state.enemies.map((enemy) => ({
      x: enemy.x,
      y: enemy.y,
      hp: enemy.hp,
      maxHp: enemy.maxHp,
      atk: enemy.atk,
      exp: enemy.exp,
      name: enemy.name,
      sprite: enemy.sprite,
      tags: (enemy.tags || []).slice(),
      statuses: (enemy.statuses || []).map((status) => ({ ...status })),
      ai: enemy.ai,
      encounterRank: enemy.encounterRank,
      rewardProfile: enemy.rewardProfile,
    })),
    specialEncounter: state.specialEncounter
      ? {
          id: state.specialEncounter.id,
          monsterKey: state.specialEncounter.monsterKey,
          rank: state.specialEncounter.rank,
          room: { ...state.specialEncounter.room },
          completed: Boolean(state.specialEncounter.completed),
        }
      : null,
    stats: { ...state.stats, themesSeen: Array.from(state.stats.themesSeen) },
  });
}
if (appConfig.testMode) {
  window.GORO_DUNGEON_TEST_API = {
    snapshot: () => ({
      scene: state.scene,
      floor: state.floor,
      mapRows: state.map.length,
      muted: sound.muted,
      player: {
        x: state.player.x,
        y: state.player.y,
        level: state.player.level,
        hp: state.player.hp,
        maxHp: state.player.maxHp,
        hunger: state.player.hunger,
        maxHunger: state.player.maxHunger,
        inventory: state.player.inventory.map((item) => ({ ...item })),
        equipment: { ...state.player.equipment },
        statuses: state.player.statuses.map((status) => ({ ...status })),
      },
      gameOver: { ...state.gameOver },
      stats: { ...state.stats, themesSeen: Array.from(state.stats.themesSeen) },
      result: {
        summary: state.result.summary ? { ...state.result.summary } : null,
        record: { ...state.result.record },
        updatedFields: state.result.updatedFields.slice(),
        storageAvailable: state.result.storageAvailable,
      },
    }),
    defeat(reason = "テストで倒れた") {
      startGameOver(reason);
    },
    spring({ hp = state.player.hp, hunger = state.player.hunger, maxHunger = state.player.maxHunger, used = false } = {}) {
      state.player.hp = Math.max(0, Math.min(state.player.maxHp, hp));
      state.player.maxHunger = Math.max(1, Math.min(HUNGER_HARD_MAX, maxHunger));
      state.player.hunger = Math.max(0, Math.min(state.player.maxHunger, hunger));
      const object = { used: Boolean(used) };
      handleSpringObject(object);
      return { used: object.used };
    },
    setInventory(types = []) {
      state.player.inventory = types.filter((type) => itemTypes[type]).map((type) => createItemInstance(type));
      state.player.equipment = { weapon: null, shield: null };
      state.items = state.items.filter((item) => item.x !== state.player.x || item.y !== state.player.y);
    },
  };
}
if (debug.enabled) {
  generateFloor();
  addLog("ダンジョンに入った。階段を目指そう。青いマスが階段だ。");
}
requestAnimationFrame(loop);
