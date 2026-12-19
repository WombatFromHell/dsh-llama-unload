// dsh-llama-unload: /unload human command for llama-swap servers.
//
// Mirrors the llama-swap-unload helper script (curl -sfX POST
// <url>/api/models/unload) as a DSH command. The commands service is mounted
// host-wide, so one host-level row makes /unload visible in every preset.

import z from '@deepseek-ai/schemastery'
import { DEFAULT_URL, resolveUrl, unload } from './lib/unload.js'
import { mergeUserConfig } from './lib/user-config.js'
export const Config = z.object({
  default: z.string(),
  servers: z.dict(z.string()),
})

export const inject = ['commands']

export function apply(ctx, config = {}) {
  const settings = mergeUserConfig(config)
  ctx.effect(() =>
    ctx.commands.register({
      // CommandDefinitionId('...') is an identity brand (no runtime
      // validation), so a plain string keeps this plugin dependency-free.
      definitionId: 'dsh-llama-unload/unload',
      name: 'unload',
      description: `Unload models on a llama-swap server (default ${DEFAULT_URL})`,
      input: { hint: '[server]' },
      async handler(invocation) {
        let url
        try {
          url = resolveUrl(settings, (invocation.rawInput ?? '').trim())
        } catch (error) {
          return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
        }
        return unload(url)
      },
    }),
    'dsh-llama-unload /unload',
  )
}
