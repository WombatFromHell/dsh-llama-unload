# dsh-llama-unload

DSH bundle adding an `/unload` human command for llama-swap servers — the same
call as the `llama-swap-unload` helper script
(`curl -sfX POST <url>/api/models/unload`).

Tested on DSH **v0.3.0-rc.4** (`engines`: `>=0.3.0-rc.4 <0.4.0`).

- `/unload` — unload on the default server (`http://127.0.0.1:9931`).
- `/unload <name>` — unload on a named server from config.

Requests time out after 15 s. HTTP >= 400, connection errors, and timeouts are
reported as command errors; the response body is echoed (clipped to 500 chars).

## Status dot

A green/red dot in the composer tool row beside the model selector tracks
the current session's model against every configured llama-swap server. The
model is matched via each server's `/models` list (OpenAI-style `data[].id`,
which includes unloaded models); when a server serves it, the dot is green
while that server's `/running` (`running[].model`) lists the model, red
otherwise; unreachable, or UNLOADED for over 30 s, dims it to gray; hovering
shows `LOADED`/`UNLOADED`/`UNREACHABLE` and the detected server address. A
model no server lists is not a llama-swap model and hides the dot. The dot
also stays hidden until the conversation has stats to display (the usage
pills have something to show); no polling happens until then. Load state
polls every 2.5 s, the server list every 60 s; polling pauses in background
tabs and backs off while a server is down; the browser talks to llama-swap
directly — llama-swap's default CORS policy is `*`, but if
`security.cors.allowedOrigins` is configured the GUI origin must be listed —
so the dot reflects the machine running the browser.

## Install

**GUI** — open **Plugins**, click **Add plugin**, and enter the GitHub
repository address `WombatFromHell/dsh-llama-unload` (a package name or local
directory path works too).

**CLI** —

```sh
dsh plugin --profile web add github:WombatFromHell/dsh-llama-unload
```

Replace `web` with your profile name.

**From a clone** —

```sh
git clone https://github.com/WombatFromHell/dsh-llama-unload
dsh plugin --profile web add link:/path/to/dsh-llama-unload
```

The `link:` install symlinks the checkout into the profile, so you can edit
the source and restart DSH to pick up changes.

## Configuration

`~/.dsh/plugins/dsh-llama-unload/config.yaml` is generated with commented
defaults on first load — edit or delete it freely:

```yaml
# URL used by bare /unload
default: http://127.0.0.1:9931
# Named servers for /unload <name>
#servers:
#  lab: http://127.0.0.1:9931
#  work: http://10.0.0.5:9931
```

Precedence (highest first): a `config:` block on the `llama-unload` row in
`cordis.patch.yml` > this file > built-in defaults. All fields are optional.

## Known limitations

- The status dot requires a reachable llama-swap; a down server grays it out
  and a browser-side network failure shows UNREACHABLE.
- The browser polls its own localhost; a remote browser host sees only its
  local llama-swap.
- All three endpoints (`POST /api/models/unload`, `GET /running`,
  `GET /models`) require operator/inference grants when llama-swap has API
  auth configured; neither the command nor the dot sends keys, so a
  no-auth setup (the default) is what works.
