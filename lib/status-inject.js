// The boot-global row client.js reads. Kept free of DSH imports so tests can
// pin the host→client contract on plain node (same convention as user-config).
import { DEFAULT_URL } from "./unload.js";

export const STATUS_GLOBAL = "__DSH_LLAMA_UNLOAD__";

export function statusInjection(settings) {
  return {
    kind: "global",
    name: STATUS_GLOBAL,
    // Same fallback as resolveUrl: an empty config still tracks the default
    // server, so the dot never faces an empty server list.
    value: {
      default: settings.default ?? DEFAULT_URL,
      servers: settings.servers ?? {},
    },
  };
}
