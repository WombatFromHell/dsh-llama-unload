import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { DEFAULT_URL, resolveUrl, unload } from "../lib/unload.js";

test("resolveUrl: default fallback and named servers", () => {
  assert.equal(resolveUrl(undefined, undefined), DEFAULT_URL);
  assert.equal(resolveUrl({}, ""), DEFAULT_URL);
  const config = { default: "http://a:1", servers: { b: "http://b:2" } };
  assert.equal(resolveUrl(config, undefined), "http://a:1");
  assert.equal(resolveUrl(config, "b"), "http://b:2");
  assert.throws(
    () => resolveUrl(config, "nope"),
    /Unknown server "nope". Configured: b/,
  );
  assert.throws(() => resolveUrl({}, "x"), /No servers configured/);
});

test("unload: POSTs /api/models/unload, maps 2xx/5xx/timeouts", async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    if (req.url.startsWith("/hang")) return; // never respond
    const boom = req.url.startsWith("/boom");
    res.writeHead(boom ? 500 : 200, { "content-type": "text/plain" });
    res.end(boom ? "gpu busy" : "ok");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const ok = await unload(base);
    assert.equal(ok.kind, "success");
    assert.match(ok.text, /HTTP 200.*ok/);
    // Trailing slash on the base must not corrupt the path.
    assert.equal((await unload(`${base}/`)).kind, "success");
    const err = await unload(`${base}/boom`);
    assert.equal(err.kind, "error");
    assert.match(err.text, /HTTP 500.*gpu busy/);
    const slow = await unload(`${base}/hang`, { timeoutMs: 50 });
    assert.equal(slow.kind, "error");
    assert.match(slow.text, /timed out after 50 ms/);
    const refused = await unload("http://127.0.0.1:1");
    assert.equal(refused.kind, "error");
    assert.match(refused.text, /llama-swap unload failed/);
    assert.deepEqual(seen, [
      "POST /api/models/unload",
      "POST /api/models/unload",
      "POST /boom/api/models/unload",
      "POST /hang/api/models/unload",
    ]);
  } finally {
    server.close();
  }
});
