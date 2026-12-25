const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const scripts = [
  "monster-catalog.js",
  "monster-system.js",
  "status-catalog.js",
  "status-system.js",
  "monster-ai.js",
  "item-catalog.js",
  "item-system.js",
  "dungeon-spawn-tables.js",
  "dungeon-item-tables.js",
  "dungeon-encounter-tables.js",
  "floor-theme-catalog.js",
  "dungeon-theme-tables.js",
  "dungeon-layout.js",
  "dungeon-visibility.js",
  "dungeon-tile-renderer.js",
  "dungeon-debug-overlay.js",
  "dungeon-events.js",
  "dungeon-special-encounters.js",
  "run-record.js",
  "player-actor.js",
  "main.js",
];

function createElement(id = "") {
  return {
    id,
    width: id === "game" ? 640 : 0,
    height: id === "game" ? 480 : 0,
    textContent: "",
    innerHTML: "",
    className: "",
    style: {},
    children: [],
    lastChild: null,
    getContext: () => ({}),
    addEventListener() {},
    setAttribute() {},
    appendChild(child) {
      this.children.push(child);
      this.lastChild = this.children[this.children.length - 1] || null;
      return child;
    },
    prepend(child) {
      this.children.unshift(child);
      this.lastChild = this.children[this.children.length - 1] || null;
    },
    removeChild(child) {
      const index = this.children.indexOf(child);
      if (index >= 0) this.children.splice(index, 1);
      this.lastChild = this.children[this.children.length - 1] || null;
    },
    replaceChildren(...children) {
      this.children = children;
      this.lastChild = this.children[this.children.length - 1] || null;
    },
  };
}

function createSeededMath(seed) {
  let state = seed >>> 0;
  const seededMath = Object.create(Math);
  seededMath.random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  return seededMath;
}

function startApp({ search, protocol = "file:", hostname = "", seed = 12345, testMode = false, storage }) {
  const elements = new Map();
  const eventHandlers = new Map();
  const storageValues = new Map();
  const drawCalls = [];
  const drawingContext = {
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    rect() {},
    arc() {},
    createRadialGradient() { return { addColorStop() {} }; },
    strokeText() {},
    ellipse() {},
    fill() {},
    stroke() {},
    translate() {},
    rotate() {},
    scale() {},
    save() {},
    restore() {},
    drawImage(image) {
      drawCalls.push({ type: "image", src: image.currentSrc });
    },
    fillText(text) {
      drawCalls.push({ type: "text", text });
    },
  };
  let animationFrame = null;
  const document = {
    baseURI: "file:///E:/Current_Dev/Git_practice/etc/goro_dangeon/game_goro_dangeon/index.html",
    getElementById(id) {
      if (!elements.has(id)) {
        const element = createElement(id);
        if (id === "game") element.getContext = () => drawingContext;
        elements.set(id, element);
      }
      return elements.get(id);
    },
    createElement(tag) {
      const element = createElement();
      if (tag === "canvas") element.getContext = () => drawingContext;
      return element;
    },
    addEventListener() {},
  };
  class ImageStub {
    constructor() {
      this.complete = true;
      this.naturalWidth = 1280;
    }
    addEventListener() {}
    set src(value) {
      this.currentSrc = value;
    }
  }
  const window = {
    location: { search, protocol, hostname },
    GORO_DUNGEON_CONFIG: { assetBaseUrl: document.baseURI, testMode },
    localStorage:
      storage ||
      {
        getItem: (key) => storageValues.get(key) ?? null,
        setItem(key, value) {
          storageValues.set(key, value);
        },
        removeItem(key) {
          storageValues.delete(key);
        },
      },
    addEventListener(type, handler) {
      eventHandlers.set(type, handler);
    },
    setInterval: () => 1,
    clearInterval() {},
  };
  const context = {
    console,
    Math: createSeededMath(seed),
    Set,
    Map,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Error,
    Date,
    URL,
    URLSearchParams,
    Image: ImageStub,
    document,
    window,
    requestAnimationFrame(callback) {
      animationFrame = callback;
    },
    performance: { now: () => 0 },
  };
  vm.createContext(context);
  for (const file of scripts) {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
  }
  if (testMode) {
    return {
      snapshot: () => window.GORO_DUNGEON_TEST_API.snapshot(),
      debugSnapshot: () => window.GORO_DUNGEON_DEBUG_SNAPSHOT?.(),
      defeat: (reason) => window.GORO_DUNGEON_TEST_API.defeat(reason),
      spring: (options) => window.GORO_DUNGEON_TEST_API.spring(options),
      setInventory: (types) => window.GORO_DUNGEON_TEST_API.setInventory(types),
      press(key, options = {}) {
        eventHandlers.get("keydown")?.({
          key,
          code: options.code || (/^[1-9]$/.test(key) ? `Digit${key}` : ""),
          repeat: Boolean(options.repeat),
          shiftKey: Boolean(options.shiftKey),
          altKey: Boolean(options.altKey),
          preventDefault() {},
        });
      },
      render() {
        const callback = animationFrame;
        if (callback) callback(0);
        return drawCalls.slice();
      },
    };
  }
  return window.GORO_DUNGEON_DEBUG_SNAPSHOT?.();
}

function assertPlacements(snapshot, label) {
  assert.strictEqual(snapshot.map.length, 30, `${label} should have 30 map rows`);
  assert(snapshot.map.every((row) => row.length === 40), `${label} should have 40 map columns`);
  const occupied = new Set([`${snapshot.player.x},${snapshot.player.y}`, `${snapshot.stairs.x},${snapshot.stairs.y}`]);
  for (const entry of [...snapshot.enemies, ...snapshot.items, ...snapshot.eventObjects]) {
    const key = `${entry.x},${entry.y}`;
    assert(!occupied.has(key), `${label} should not overlap an entity at ${key}`);
    occupied.add(key);
    assert.strictEqual(snapshot.map[entry.y][entry.x], ".", `${label} entity ${key} should be on a floor tile`);
  }
}

for (const key of ["standard", "greatHall", "warren"]) {
  const snapshot = startApp({ search: `?debug=1&floor=8&theme=${key}`, seed: 800 + key.length });
  assert(snapshot, `${key} should expose a local debug snapshot`);
  assert.strictEqual(snapshot.scene, "playing");
  assert.strictEqual(snapshot.floor, 8);
  assert.strictEqual(snapshot.floorTheme.key, key);
  assertPlacements(snapshot, key);
  if (key === "greatHall") {
    assert(snapshot.rooms.some((room) => room.feature), "greatHall startup should contain a feature room");
    assert(!snapshot.rooms[0].feature, "greatHall startup should not place the player in the feature room");
  }
  if (key === "warren") {
    assert(snapshot.rooms.every((room) => room.w <= 6 && room.h <= 5), "warren startup should use small rooms");
  }
}

const unknownTheme = startApp({ search: "?debug=1&floor=8&theme=does-not-exist" });
assert.strictEqual(unknownTheme.floorTheme.key, "standard", "unknown debug themes should fall back to standard");

const publicHost = startApp({
  search: "?debug=1&floor=8&theme=greatHall",
  protocol: "https:",
  hostname: "example.github.io",
});
assert.strictEqual(publicHost, undefined, "public hosts should not expose the debug snapshot");

// Exercise the real 5F layout and renderer. The debug monster override would
// replace the generated enemy list and could hide a broken strong encounter.
const strong5fApp = startApp({
  search: "?debug=1&floor=5&encounter=1&adjacent=1",
  testMode: true,
});
const strong5f = strong5fApp.debugSnapshot();
assert.strictEqual(strong5f.floor, 5);
assert.strictEqual(strong5f.specialEncounter?.monsterKey, "miniDevil");
const strong5fEnemy = strong5f.enemies.find((enemy) => enemy.encounterRank === "strong");
assert.strictEqual(strong5fEnemy?.sprite, "miniDevil");
assert.strictEqual(
  Math.abs(strong5fEnemy.x - strong5f.player.x) + Math.abs(strong5fEnemy.y - strong5f.player.y),
  1,
  "the debug start should place the player next to the generated strong Mini Devil"
);
assert(
  strong5fApp.render().some((call) =>
    call.type === "image" && /\/(?:monster_mini_devil\.svg|mini-devil-idle-v1\.webp)$/.test(call.src)
  ),
  "the first 5F gameplay frame should draw the strong Mini Devil's idle sprite"
);

const titleApp = startApp({ search: "", testMode: true });
assert.strictEqual(titleApp.snapshot().scene, "title");
assert.strictEqual(titleApp.snapshot().mapRows, 0, "title should not generate a dungeon floor");
const titleDrawCalls = titleApp.render();
assert(
  titleDrawCalls.some((call) => call.type === "image" && call.src.endsWith("/assets/ui/title_bg.webp")),
  "the first title frame should draw the loaded title background"
);
assert(
  titleDrawCalls.some((call) => call.type === "text" && call.text === "吾郎の"),
  "the first title frame should draw the title text"
);
titleApp.press("h");
assert.strictEqual(titleApp.snapshot().scene, "help");
titleApp.press("Escape");
assert.strictEqual(titleApp.snapshot().scene, "title");
titleApp.press("s");
assert.strictEqual(titleApp.snapshot().muted, false);
titleApp.press("ArrowRight");
assert.strictEqual(titleApp.snapshot().scene, "playing");
assert.strictEqual(titleApp.snapshot().mapRows, 30);
assert.strictEqual(titleApp.snapshot().stats.deepestFloor, 1);
assert.deepStrictEqual(titleApp.snapshot().stats.themesSeen, ["standard"]);

let springResult = titleApp.spring({ hp: 20, hunger: 25, maxHunger: 105 });
assert.strictEqual(springResult.used, true, "泉はHP満タンでも空腹なら使用される");
assert.strictEqual(titleApp.snapshot().player.hp, 20);
assert.strictEqual(titleApp.snapshot().player.hunger, 105, "泉は現在の最大満腹度まで全回復する");
assert.strictEqual(titleApp.snapshot().player.maxHunger, 105, "泉は最大満腹度を増やさない");

springResult = titleApp.spring({ hp: 5, hunger: 40, maxHunger: 105 });
assert.strictEqual(springResult.used, true);
assert.strictEqual(titleApp.snapshot().player.hp, 13, "泉のHP回復量は従来値を維持する");
assert.strictEqual(titleApp.snapshot().player.hunger, 105, "泉はHPと満腹度を同時に回復する");

springResult = titleApp.spring({ hp: 20, hunger: 105, maxHunger: 105 });
assert.strictEqual(springResult.used, false, "HPと満腹度が最大なら泉を消費しない");

springResult = titleApp.spring({ hp: 5, hunger: 40, maxHunger: 105, used: true });
assert.strictEqual(springResult.used, true);
assert.strictEqual(titleApp.snapshot().player.hp, 5, "使用済みの泉ではHPを回復しない");
assert.strictEqual(titleApp.snapshot().player.hunger, 40, "使用済みの泉では満腹度を回復しない");

titleApp.setInventory(["riceBall", "herb", "woodenSword"]);
const turnsBeforeThrow = titleApp.snapshot().stats.turns;
titleApp.press("!", { code: "Digit1", shiftKey: true });
assert.deepStrictEqual(
  titleApp.snapshot().player.inventory.map((item) => item.type),
  ["herb", "woodenSword"],
  "Shift+番号は記号化したevent.keyでも対象スロットを投げる"
);
assert.strictEqual(titleApp.snapshot().stats.turns, turnsBeforeThrow + 1, "ショートカットで投げても1ターン経過する");

titleApp.setInventory(["riceBall", "herb", "woodenSword"]);
const turnsBeforeDrop = titleApp.snapshot().stats.turns;
titleApp.press("1", { code: "Digit1", altKey: true });
assert.deepStrictEqual(
  titleApp.snapshot().player.inventory.map((item) => item.type),
  ["herb", "woodenSword"],
  "Alt+番号は対象スロットを足元へ置く"
);
assert.strictEqual(titleApp.snapshot().stats.turns, turnsBeforeDrop, "置く操作は従来どおりターンを消費しない");

titleApp.setInventory(["riceBall", "herb"]);
titleApp.press("!", { code: "Digit1", shiftKey: true, altKey: true });
assert.deepStrictEqual(
  titleApp.snapshot().player.inventory.map((item) => item.type),
  ["herb"],
  "Shift+Alt+番号はAltを優先して置く"
);
assert.strictEqual(titleApp.snapshot().stats.turns, turnsBeforeDrop, "Shift+Alt+番号もターンを消費しない");

titleApp.defeat("毒に倒れた");
assert.strictEqual(titleApp.snapshot().result.record.runCount, 1);
titleApp.press("Enter");
assert.strictEqual(titleApp.snapshot().scene, "result");
assert.strictEqual(titleApp.snapshot().result.summary.reason, "毒に倒れた");
assert.deepStrictEqual(titleApp.snapshot().result.summary.themesSeen, ["石造りの回廊"]);
assert.strictEqual(titleApp.snapshot().result.storageAvailable, true);
titleApp.press("r");
assert.strictEqual(titleApp.snapshot().scene, "playing");
assert.strictEqual(titleApp.snapshot().stats.deepestFloor, 1);
assert.strictEqual(titleApp.snapshot().stats.itemsUsed, 0);
assert.strictEqual(titleApp.snapshot().player.statuses.length, 0);
assert.strictEqual(titleApp.snapshot().player.equipment.weapon, null);
assert.strictEqual(titleApp.snapshot().player.equipment.shield, null);

titleApp.defeat();
titleApp.press("r");
assert.strictEqual(titleApp.snapshot().scene, "playing", "game over R should retry immediately");
assert.strictEqual(titleApp.snapshot().result.record.runCount, 2, "immediate retries should still save the run");
titleApp.defeat();
titleApp.press("Enter");
titleApp.press("Escape");
assert.strictEqual(titleApp.snapshot().scene, "title");

const deniedStorage = {
  getItem() {
    throw new Error("storage denied");
  },
  setItem() {
    throw new Error("storage denied");
  },
  removeItem() {
    throw new Error("storage denied");
  },
};
const noStorageApp = startApp({ search: "", testMode: true, storage: deniedStorage });
noStorageApp.press("x");
noStorageApp.defeat();
assert.doesNotThrow(() => noStorageApp.press("Enter"));
assert.strictEqual(noStorageApp.snapshot().scene, "result");
assert.strictEqual(noStorageApp.snapshot().result.storageAvailable, false);

console.log("app startup tests passed");
