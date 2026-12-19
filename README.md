# dsh-llama-unload

DSH bundle adding an `/unload` human command for llama-swap servers — the same
call as the `llama-swap-unload` helper script
(`curl -sfX POST <url>/api/models/unload`).

- `/unload` — unload on the default server (`http://127.0.0.1:9931`).
- `/unload <name>` — unload on a named server from config.

Requests time out after 15 s. HTTP >= 400, connection errors, and timeouts are
reported as command errors; the response body is echoed (clipped to 500 chars).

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