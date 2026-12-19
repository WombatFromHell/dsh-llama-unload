// dsh-llama-unload: user config layer checks (plain node, no DSH).
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_CONFIG_YAML,
  ensureConfig,
  configDir,
  loadConfig,
  mergeUserConfig,
  parseConfig,
} from "../lib/user-config.js";

// parseConfig: flat shape only
assert.deepEqual(parseConfig(""), {});
assert.deepEqual(parseConfig("default: http://x:1\n"), {
  default: "http://x:1",
});
assert.deepEqual(
  parseConfig("# c\nservers:\n  lab: http://a:1\n  work: http://b:2\n"),
  { servers: { lab: "http://a:1", work: "http://b:2" } },
);
assert.deepEqual(parseConfig("unknown: x\ndefault: http://y:2"), {
  default: "http://y:2",
});
// servers map ends at the next top-level key
assert.deepEqual(
  parseConfig("servers:\n  lab: http://a:1\ndefault: http://y:2"),
  {
    servers: { lab: "http://a:1" },
    default: "http://y:2",
  },
);

// ensureConfig: generates defaults once (wx), honours DSH_HOME
const home = join(import.meta.dirname, "..", ".test-home");
rmSync(home, { recursive: true, force: true });
const env = { DSH_HOME: home };
try {
  const file = ensureConfig(env);
  assert.equal(readFileSync(file, "utf-8"), DEFAULT_CONFIG_YAML);
  ensureConfig(env); // second call: no-op, file kept
  assert.equal(loadConfig(file).default, "http://127.0.0.1:9931");

  // precedence: row config > file > built-in defaults
  writeFileSync(
    file,
    "default: http://file:1\nservers:\n  lab: http://lab:1\n",
  );
  assert.deepEqual(mergeUserConfig({}, env), {
    default: "http://file:1",
    servers: { lab: "http://lab:1" },
  });
  assert.deepEqual(mergeUserConfig({ default: "http://row:1" }, env), {
    default: "http://row:1",
    servers: { lab: "http://lab:1" },
  });
  assert.deepEqual(mergeUserConfig({ servers: { row: "http://row:1" } }, env), {
    default: "http://file:1",
    servers: { row: "http://row:1" },
  });
} finally {
  rmSync(home, { recursive: true, force: true });
}

// configDir mirrors dsh-home-paths: ~ expansion in DSH_HOME
assert.equal(
  configDir({ DSH_HOME: "~/custom" }),
  join(homedir(), "custom", "plugins", "dsh-llama-unload"),
);
assert.equal(
  configDir({}),
  join(homedir(), ".dsh", "plugins", "dsh-llama-unload"),
);
console.log("user-config tests passed");
