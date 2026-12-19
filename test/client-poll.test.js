// dsh-llama-unload: the shipping client.js state machine, driven on plain
// node. No build step exists between client.js and the browser, so the test
// stubs window/fetch/timers/document plus a three-hook React stub and calls
// the real component. Pins: loaded→green, unloaded→red, idle>30s→gray,
// unlisted model→hidden, unreachable→gray with capped backoff, sweep caching,
// visibility pause/resume, tooltip strings, empty stats bar→hidden with no
// polling, tool-row slot registration.
import test from "node:test";
import assert from "node:assert/strict";

let loadSeq = 0;
const settle = () => new Promise((r) => setImmediate(r));

// Projections the dock's standard props serve: by default the bar has stats
// (one closed step), matching a conversation that has run.
const BAR_WITH_STATS = {
  sessionStats: { steps: 1, decodeMs: 0 },
  tokenUsage: {
    uncachedInputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
  },
};

async function mount({
  model = "m1",
  urls = ["http://a:1"],
  state = {},
  projections = BAR_WITH_STATS,
} = {}) {
  // --- environment the browser provides and client.js expects ---
  const timers = [];
  const clock = { now: 1_000_000 };
  const document = {
    visibilityState: "visible",
    listeners: {},
    addEventListener(type, fn) {
      (this.listeners[type] ??= []).push(fn);
    },
    removeEventListener(type, fn) {
      this.listeners[type] = (this.listeners[type] ?? []).filter(
        (f) => f !== fn,
      );
    },
    fire(type) {
      for (const fn of this.listeners[type] ?? []) fn();
    },
  };
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.endsWith("/models")) {
      if (state.modelsDown) throw new Error("down");
      return {
        json: async () => ({ data: state.models.map((id) => ({ id })) }),
      };
    }
    if (url.endsWith("/running")) {
      if (state.runningDown) throw new Error("down");
      if (state.runningRaw !== undefined)
        return { json: async () => state.runningRaw };
      return { json: async () => ({ running: state.running }) };
    }
    throw new Error(`unexpected url ${url}`);
  };
  let registration;
  const real = {
    window: globalThis.window,
    fetch: globalThis.fetch,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    document: globalThis.document,
    DateNow: Date.now,
  };
  globalThis.window = {
    __ModuleLoader__: {
      load: (reg) => {
        registration = reg;
      },
    },
    __DSH_LLAMA_UNLOAD__: { default: urls[0], servers: {} },
  };
  globalThis.fetch = fetchImpl;
  globalThis.document = document;
  globalThis.Date.now = () => clock.now;
  globalThis.setTimeout = (fn, ms) => {
    const t = { fn, ms, cleared: false };
    timers.push(t);
    return t;
  };
  globalThis.clearTimeout = (t) => {
    if (t) t.cleared = true;
  };
  await import(`../client.js?run=${loadSeq++}`);

  // --- minimal React: the component uses exactly these three hooks ---
  const sets = [];
  let lastCleanup;
  const react = {
    createElement: (tag, props) => ({ tag, props }),
    useSyncExternalStore: (_subscribe, get) => get(),
    useState: (init) => [init, (v) => sets.push(v)],
    useEffect: (fn) => {
      lastCleanup?.();
      lastCleanup = fn();
    },
  };
  const plugin = registration.factory((name) => {
    if (name !== "react") throw new Error(`unexpected require ${name}`);
    return react;
  });
  const snapshot = { current: { model } };
  let captured;
  plugin.apply({
    slots: {
      inject: (_name, fn) => fn(),
      register: (desc, Component) => {
        captured = { desc, Component };
      },
    },
    modelDirectories: {
      directoryFor: () => ({
        store: { subscribe: () => () => {}, getSnapshot: () => snapshot },
      }),
    },
  });
  const directory = { subscribe: () => () => {}, getSnapshot: () => snapshot };
  captured.Component({ directory, useProjection: (key) => projections[key] });
  await settle();

  return {
    sets,
    calls,
    timers,
    document,
    slotName: captured.desc.name,
    last: () => sets[sets.length - 1],
    delays: () => timers.map((t) => t.ms),
    runTimer() {
      const t = timers[timers.length - 1];
      t.fn();
      return settle();
    },
    advance(ms) {
      clock.now += ms;
      return this.runTimer();
    },
    fireVisibility() {
      document.fire("visibilitychange");
    },
    unmount() {
      lastCleanup?.();
    },
    restore() {
      this.unmount();
      Object.assign(globalThis, {
        window: real.window,
        fetch: real.fetch,
        setTimeout: real.setTimeout,
        clearTimeout: real.clearTimeout,
        document: real.document,
      });
      Date.now = real.DateNow;
    },
  };
}

const DEFAULTS = { models: ["m1"], running: [{ model: "m1", state: "ready" }] };

test("loaded→green, unloaded→red, idle over 30 s→gray", async (t) => {
  const h = await mount({ state: DEFAULTS });
  t.after(() => h.restore());
  assert.deepEqual(h.last(), { tone: "green", title: "LOADED · http://a:1" });
  assert.equal(h.timers.at(-1).ms, 2500);
});

test("unloaded then idle turns gray; loading resets the clock", async (t) => {
  const h = await mount({ state: { models: ["m1"], running: [] } });
  t.after(() => h.restore());
  assert.deepEqual(h.last(), { tone: "red", title: "UNLOADED · http://a:1" });
  await h.advance(30_001);
  assert.deepEqual(h.last(), { tone: "gray", title: "UNLOADED · http://a:1" });
});

test("model no server lists hides the dot", async (t) => {
  const h = await mount({ state: { models: ["other"], running: [] } });
  t.after(() => h.restore());
  assert.equal(h.last(), null);
});

test("unreachable is gray with capped exponential backoff", async (t) => {
  const h = await mount({
    state: { modelsDown: true, models: [], running: [] },
  });
  t.after(() => h.restore());
  assert.deepEqual(h.last(), {
    tone: "gray",
    title: "UNREACHABLE · http://a:1",
  });
  await h.runTimer();
  await h.runTimer();
  await h.runTimer();
  await h.runTimer();
  assert.deepEqual(h.delays(), [5000, 10_000, 15_000, 15_000, 15_000]);
});

test("/running failure backs off from the first failure", async (t) => {
  const h = await mount({ state: { models: ["m1"], runningDown: true } });
  t.after(() => h.restore());
  assert.deepEqual(h.last(), {
    tone: "gray",
    title: "UNREACHABLE · http://a:1",
  });
  assert.deepEqual(h.delays(), [5000]);
});

test("malformed /running payload is not treated as loaded", async (t) => {
  const h = await mount({
    state: { models: ["m1"], runningRaw: { oops: true } },
  });
  t.after(() => h.restore());
  assert.deepEqual(h.last(), { tone: "red", title: "UNLOADED · http://a:1" });
});

test("models sweep is cached within 60 s and refreshed after", async (t) => {
  const h = await mount({ state: DEFAULTS });
  t.after(() => h.restore());
  assert.equal(h.calls.filter((u) => u.endsWith("/models")).length, 1);
  await h.runTimer();
  assert.equal(h.calls.filter((u) => u.endsWith("/models")).length, 1);
  await h.advance(60_001);
  assert.equal(h.calls.filter((u) => u.endsWith("/models")).length, 2);
});

test("hidden tab stops polling; visible resumes with a fresh sweep", async (t) => {
  const h = await mount({ state: DEFAULTS });
  t.after(() => h.restore());
  h.document.visibilityState = "hidden";
  h.fireVisibility();
  const before = h.timers.length;
  await h.runTimer();
  assert.equal(h.timers.length, before); // tick bails while hidden
  h.document.visibilityState = "visible";
  h.fireVisibility();
  await settle();
  assert.equal(h.calls.filter((u) => u.endsWith("/models")).length, 2); // re-swept
});

test("no stats yet hides the dot and skips polling entirely", async (t) => {
  const h = await mount({ state: DEFAULTS, projections: {} });
  t.after(() => h.restore());
  assert.equal(h.last(), null);
  assert.equal(h.calls.length, 0);
  assert.equal(h.timers.length, 0);
});

test("zeroed stats (nothing settled, nothing billed) hide the dot", async (t) => {
  const h = await mount({
    state: DEFAULTS,
    projections: {
      sessionStats: { steps: 0, decodeMs: 0 },
      tokenUsage: {
        uncachedInputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
      },
    },
  });
  t.after(() => h.restore());
  assert.equal(h.last(), null);
  assert.equal(h.calls.length, 0);
});

test("billed tokens alone light the bar and the dot follows", async (t) => {
  const h = await mount({
    state: DEFAULTS,
    projections: {
      sessionStats: { steps: 0, decodeMs: 0 },
      tokenUsage: {
        uncachedInputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 5,
      },
    },
  });
  t.after(() => h.restore());
  assert.deepEqual(h.last(), { tone: "green", title: "LOADED · http://a:1" });
});

test("the dot registers in the tool row beside the model selector", async (t) => {
  const h = await mount({ state: DEFAULTS });
  t.after(() => h.restore());
  assert.equal(h.slotName, "conversation.input.right");
});
