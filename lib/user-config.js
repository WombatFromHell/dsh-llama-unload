// dsh-llama-unload: user config layer, free of DSH imports so tests run on
// plain node. Convention (same as dsh-better-edit): $DSH_HOME/plugins/<bundle>/
// config.yaml, generated with defaults on first load. Precedence:
// row config (cordis.patch.yml) > config.yaml > built-in defaults.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export function configDir(env = process.env) {
  // Mirrors dsh-home-paths resolveRoot: env override wins, ~ expansion, resolve.
  const fromEnv = (env.DSH_HOME ?? "").trim();
  const selected = fromEnv || join(homedir(), ".dsh");
  const expanded =
    selected === "~"
      ? homedir()
      : selected.startsWith("~/") || selected.startsWith("~\\")
        ? join(homedir(), selected.slice(2))
        : selected;
  return join(resolve(expanded), "plugins", "dsh-llama-unload");
}

export const DEFAULT_CONFIG_YAML = `# dsh-llama-unload config
# Location: $DSH_HOME/plugins/dsh-llama-unload/config.yaml
# Generated with defaults on first load — edit or delete freely.
# Precedence: row config in cordis.patch.yml > this file > built-in defaults.

# URL used by bare /unload when no server name is given
default: http://127.0.0.1:9931

# Named servers for /unload <name> on multi-host setups
#servers:
#  lab: http://127.0.0.1:9931
#  work: http://10.0.0.5:9931
`;

export function ensureConfig(env = process.env) {
  const dir = configDir(env);
  const file = join(dir, "config.yaml");
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, DEFAULT_CONFIG_YAML, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") {
      console.warn(
        `dsh-llama-unload: could not write ${file}: ${error.message}`,
      );
    }
  }
  return file;
}

// Flat YAML for this plugin's shape only: `default: <url>` plus an optional
// indented `servers:` map; comments/blank lines skipped, unknown keys
// ignored. Deliberately not a general YAML parser.
// ponytail: flat two-level shape only; upgrade path: swap in a YAML lib if
// the config ever grows real nesting.
export function parseConfig(content) {
  const out = {};
  let inServers = false;
  for (const raw of content.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const indent = raw.length - raw.trimStart().length;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (indent === 0 && key === "servers" && !value) {
      inServers = true;
      continue;
    }
    if (inServers && indent > 0 && value) {
      (out.servers ??= {})[key] = value;
      continue;
    }
    inServers = false;
    if (key === "default" && value) out.default = value;
  }
  return out;
}

export function loadConfig(file) {
  try {
    return parseConfig(readFileSync(file, "utf-8"));
  } catch {
    return {};
  }
}

// Merge: explicit row config wins, then config.yaml; resolveUrl falls back
// to the built-in default URL / no servers when both are unset.
export function mergeUserConfig(rowConfig, env = process.env) {
  const file = loadConfig(ensureConfig(env));
  return {
    default: rowConfig.default ?? file.default,
    servers: rowConfig.servers ?? file.servers,
  };
}
