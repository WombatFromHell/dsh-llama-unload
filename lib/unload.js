// dsh-llama-unload: the /unload HTTP call, free of DSH imports so the test
// runs on plain node.

export const DEFAULT_URL = "http://127.0.0.1:9931";
const UNLOAD_PATH = "/api/models/unload";
const TIMEOUT_MS = 15_000;

/**
 * Target URL for an optional server name from the plugin config.
 * @param {{ default?: string, servers?: Record<string, string> }} [config]
 * @param {string} [name] server name from the command argument
 */
export function resolveUrl(config, name) {
  if (!name) return config?.default ?? DEFAULT_URL;
  const url = config?.servers?.[name];
  if (url === undefined) {
    const known = Object.keys(config?.servers ?? {}).sort();
    throw new Error(
      known.length > 0
        ? `Unknown server "${name}". Configured: ${known.join(", ")}`
        : `No servers configured; /unload targets ${DEFAULT_URL}.`,
    );
  }
  return url;
}

/**
 * POST the llama-swap unload endpoint (same call as the llama-swap-unload
 * script: `curl -sfX POST <url>/api/models/unload`) and map it to a command
 * result: HTTP >= 400, connection failure, or timeout is an error.
 * @param {string} url server base URL
 * @param {{ timeoutMs?: number }} [options]
 */
export async function unload(url, { timeoutMs = TIMEOUT_MS } = {}) {
  let res;
  try {
    res = await fetch(`${url.replace(/\/+$/, "")}${UNLOAD_PATH}`, {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const reason =
      error?.name === "TimeoutError"
        ? `timed out after ${timeoutMs} ms`
        : error.message;
    return {
      kind: "error",
      text: `llama-swap unload failed for ${url}: ${reason}`,
    };
  }
  const body = (await res.text().catch(() => "")).trim();
  const detail = body ? `: ${body.slice(0, 500)}` : "";
  if (!res.ok) {
    return {
      kind: "error",
      text: `llama-swap ${url} returned HTTP ${res.status}${detail}`,
    };
  }
  return {
    kind: "success",
    text: `Unloaded models on ${url} (HTTP ${res.status})${detail}`,
  };
}
