// Browser half: a green/red dot in the composer tool row, just left of the
// model selector (the graft badge's seat, order 21 behind its 20), showing
// whether the current session's model is loaded on its llama-swap server.
// The host injects the merged server config as a boot global; the dot
// matches the session's model against each server's /models (OpenAI-style
// list of configured models, loaded or not), then checks /running on the
// match. A model no server lists is not a llama-swap model: the dot hides.
// The dot also stays hidden until the session has stats to show.
//
// Cadence: /running of the matched server every 2.5 s; the /models sweep
// only every 60 s (attribution changes when llama-swap's config changes,
// and always re-sweeps on model switch or tab return); polling pauses in
// background tabs and backs off exponentially while a server is down.
// ponytail: first-matching-server wins when several list the model, and
// remote browser hosts poll their own localhost; upgrade path is a
// host-side status endpoint if that ever matters.
window.__ModuleLoader__.load({
  id: "dsh-llama-unload",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const CFG = window.__DSH_LLAMA_UNLOAD__ ?? {};
    const urls = [
      ...new Set(
        [CFG.default, ...Object.values(CFG.servers ?? {})].filter(Boolean),
      ),
    ];
    const RUNNING_MS = 2500;
    const MODELS_MS = 60000;
    const BACKOFF_MS = 15000;
    const IDLE_MS = 30000;
    const TONE = {
      green: "var(--dsw-alias-state-success-primary)",
      red: "var(--dsw-alias-state-error-primary)",
      gray: "#888", // no neutral dsw token worth coupling to for an 8px dot
    };

    // One sweep: which configured servers list `model`?
    async function sweep(model) {
      const results = await Promise.all(
        urls.map(async (url) => {
          try {
            const res = await fetch(`${url}/models`, {
              signal: AbortSignal.timeout(5000),
            });
            const data = await res.json();
            return {
              ok: true,
              url,
              has:
                Array.isArray(data.data) &&
                data.data.some((m) => m.id === model),
            };
          } catch {
            return { ok: false, url, has: false };
          }
        }),
      );
      return results;
    }

    function StatusDot({ directory, useProjection }) {
      const state = React.useSyncExternalStore(
        (cb) => directory.subscribe(cb),
        () => directory.getSnapshot(),
      );
      const model = state.current?.model ?? null;
      // Mirror of the shipped pills' own null gates (StatsPills.tsx): the
      // activity pill lights on a closed step (detailed) or decode timing
      // (compact), the usage pill on billed tokens. The mode seat isn't
      // injected here, so the union runs a hair wide: a compact-mode step
      // that closed without output would still count.
      // ponytail: an assembly without the sessionStats projection hides the
      // dot; upgrade path is injecting the performanceUsage seat and the
      // window fold as fallback.
      const stats = useProjection("sessionStats");
      const usage = useProjection("tokenUsage");
      const barHasStats =
        (stats !== undefined && (stats.steps > 0 || stats.decodeMs > 0)) ||
        (usage !== undefined &&
          (usage.uncachedInputTokens +
            usage.cacheReadTokens +
            usage.cacheWriteTokens >
            0 ||
            usage.outputTokens > 0));
      const [dot, setDot] = React.useState({ tone: "red", title: "CHECKING…" });
      React.useEffect(() => {
        if (model === null || !barHasStats) {
          setDot(null);
          return undefined;
        }
        let alive = true;
        let timer;
        let visible = document.visibilityState === "visible";
        let listings = null; // last /models sweep result
        let listedAt = 0;
        let matched = null; // url serving `model`; null when none does
        let fails = 0;
        let unloadedSince = null;
        const apply = (next) => {
          if (alive) setDot(next);
        };
        const backoff = () =>
          Math.min(RUNNING_MS * 2 ** Math.min(fails, 4), BACKOFF_MS);
        const unreachable = () => {
          const addr = matched ?? urls[0] ?? "";
          return addr ? `UNREACHABLE · ${addr}` : "UNREACHABLE";
        };
        const schedule = (ms) => {
          if (alive && visible) timer = setTimeout(tick, ms);
        };

        async function tick() {
          if (!alive || !visible) return;
          try {
            if (listings === null || Date.now() - listedAt > MODELS_MS) {
              listings = await sweep(model);
              listedAt = Date.now();
              matched = listings.find((r) => r.has)?.url ?? null;
            }
            if (!listings.some((r) => r.ok)) {
              apply({ tone: "gray", title: unreachable() });
              fails += 1;
              schedule(backoff());
              return;
            }
            if (matched === null) {
              apply(null);
              fails = 0;
              schedule(RUNNING_MS);
              return;
            }
            const res = await fetch(`${matched}/running`, {
              signal: AbortSignal.timeout(5000),
            });
            const data = await res.json();
            const entry = Array.isArray(data.running)
              ? data.running.find((m) => m.model === model)
              : undefined;
            if (entry === undefined) unloadedSince ??= Date.now();
            else unloadedSince = null;
            apply(
              entry === undefined
                ? {
                    tone: Date.now() - unloadedSince > IDLE_MS ? "gray" : "red",
                    title: `UNLOADED · ${matched}`,
                  }
                : { tone: "green", title: `LOADED · ${matched}` },
            );
            fails = 0;
            schedule(RUNNING_MS);
          } catch {
            apply({ tone: "gray", title: unreachable() });
            fails += 1;
            schedule(backoff());
          }
        }

        const onVisibility = () => {
          const now = document.visibilityState === "visible";
          if (now === visible) return;
          visible = now;
          clearTimeout(timer);
          if (visible) {
            listedAt = 0;
            tick();
          } // re-sweep on return
        };
        document.addEventListener("visibilitychange", onVisibility);
        if (visible) tick();

        return () => {
          alive = false;
          clearTimeout(timer);
          document.removeEventListener("visibilitychange", onVisibility);
        };
      }, [model, barHasStats]);
      if (dot === null || !barHasStats) return null;
      return h("span", {
        title: dot.title,
        style: {
          display: "inline-block",
          width: 8,
          height: 8,
          borderRadius: "50%",
          background: TONE[dot.tone],
        },
      });
    }

    return {
      inject: ["slots", "modelDirectories"],
      apply(ctx) {
        ctx.slots.inject("conversation.input.right", () =>
          ctx.slots.register(
            {
              name: "conversation.input.right",
              id: "llama-status",
              order: 21,
              inject: (sessionId) => ({
                directory: ctx.modelDirectories.directoryFor(sessionId).store,
              }),
            },
            StatusDot,
          ),
        );
      },
    };
  },
});
