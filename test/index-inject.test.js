// Pins the host→client contract: the boot global client.js reads must carry
// the merged server config under this exact name and shape.
import test from "node:test";
import assert from "node:assert/strict";
import { STATUS_GLOBAL, statusInjection } from "../lib/status-inject.js";
import { DEFAULT_URL } from "../lib/unload.js";

test("status injection carries the merged server config", () => {
  assert.equal(STATUS_GLOBAL, "__DSH_LLAMA_UNLOAD__");
  assert.deepEqual(
    statusInjection({
      default: "http://row:1",
      servers: { lab: "http://lab:2" },
    }),
    {
      kind: "global",
      name: "__DSH_LLAMA_UNLOAD__",
      value: { default: "http://row:1", servers: { lab: "http://lab:2" } },
    },
  );
});

test("status injection tolerates an empty config", () => {
  const row = statusInjection({});
  assert.equal(
    row.value.servers !== undefined && Object.keys(row.value.servers).length,
    0,
  );
  assert.equal(row.value.default, DEFAULT_URL);
});
