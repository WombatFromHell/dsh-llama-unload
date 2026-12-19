// dsh-llama-unload: /unload human command for llama-swap servers.
//
// Mirrors the llama-swap-unload helper script (curl -sfX POST
// <url>/api/models/unload) as a DSH command. The commands service is mounted
// host-wide, so one host-level row makes /unload visible in every preset.

import z from "@deepseek-ai/schemastery";
import { DEFAULT_URL, resolveUrl, unload } from "./lib/unload.js";
import { mergeUserConfig } from "./lib/user-config.js";
import { statusInjection } from "./lib/status-inject.js";
export const Config = z.object({
  default: z.string(),
  servers: z.dict(z.string()),
});

export const inject = ["commands"];

export function apply(ctx, config = {}) {
  const settings = mergeUserConfig(config);

  // Boot global consumed by client.js: the merged server config, so the
  // status dot can match the session's model against every configured
  // server instead of a hardcoded default.
  ctx.on("webserver/index-inject", (table) => {
    table.push(statusInjection(settings));
  });
  ctx.effect(
    () =>
      ctx.commands.register({
        // CommandDefinitionId('...') is an identity brand (no runtime
        // validation), so a plain string keeps this plugin dependency-free.
        definitionId: "dsh-llama-unload/unload",
        name: "unload",
        description: `Unload models on a llama-swap server (default ${DEFAULT_URL})`,
        input: { hint: "[server]" },
        async handler(invocation) {
          let url;
          try {
            url = resolveUrl(settings, (invocation.rawInput ?? "").trim());
          } catch (error) {
            return {
              kind: "error",
              text: error instanceof Error ? error.message : String(error),
            };
          }
          return unload(url);
        },
      }),
    "dsh-llama-unload /unload",
  );
}
