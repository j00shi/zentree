# Zentree

A [Sine](https://github.com/CosmoCreeper/Sine) mod for the [Zen browser](https://zen-browser.app)
that gives native tabs a Sidebery-style hierarchy: tabs can own child tabs
(arbitrary depth), opening a link from a tab nests it as a child, and a parent
tab's subtree collapses/expands. Built by reusing Zen's native folder engine
(`gZenFolders`, which extends Firefox tab groups).

Design/plan: `~/.claude/plans/pasted-content-id-5b5d-i-want-dapper-pnueli.md`.

## Layout

```
mod/                 the Sine mod itself (this is what ships)
  theme.json         Sine manifest (scripts -> zentree.uc.js, style -> zentree.css)
  zentree.uc.js      the mod (runs in browser chrome; access to gBrowser/gZenFolders)
  zentree.css        userChrome styles
  preferences.json   Sine preferences UI
tools/
  setup-dev-profile.sh  create/refresh the isolated dev profile
  dev.sh                launch the dev Zen instance (Marionette + logging)
  mz.py                 zero-dep Marionette client (CHROME context)
```

## Development loop

A dedicated, disposable Zen profile (`zentree-dev`) runs as a second app
alongside your normal Zen, so restarts never touch your daily browser.

```bash
# one-time (idempotent): build the dev profile, link the mod, set dev prefs
tools/setup-dev-profile.sh

# launch the dev instance (background it); your daily Zen is unaffected
DEV="$(tools/setup-dev-profile.sh --print-path)"
tools/dev.sh "$DEV" &        # logs to ./.zen.log

# drive the chrome context (gBrowser, gZenFolders, window.zentree all in scope)
python3 tools/mz.py eval 'return window.zentree.probe()'
python3 tools/mz.py eval 'return gBrowser.tabs.length'

# see the sidebar (writes a PNG of the whole chrome window)
python3 tools/mz.py shot /tmp/zen-sidebar.png

# after editing mod/*.uc.js, reload cleanly
python3 tools/mz.py restart
# ...wait for the port, then re-eval. For small live tweaks you can instead:
python3 tools/mz.py eval 'return (async()=>{(await import("chrome://userscripts/content/core/manager.sys.mjs")).default.rebuildMods();return "rebuilt"})()'
```

Watch logs: `tail -f .zen.log` (chrome `console.log` and `dump()` both land there).

## Gotchas (hard-won — do not remove the fixes)

- **Chrome-context Marionette needs `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`** set at
  launch, else `SetContext('chrome')` fails with "System access is required".
  Set in `dev.sh`.
- **Sine won't inject local (non-store) JS** unless `sine.allow-unsafe-js=true`
  (see `getScripts` in Sine's `utils.sys.mjs`: gated on `allowUnsafeJS || origin==="store"`).
  Set in the dev profile's `user.js`.
- **Content-only MCPs don't help.** gecko-mcp / firefox-mcp-marionette operate in
  *content* scope and explicitly route around privileged scope — they cannot
  reach `gBrowser`. Raw Marionette chrome context (what `mz.py` does) is required.
- **Shell traps:** `/dev/tcp` port checks fail under zsh (use `nc -z`); XHR to
  `chrome://` URLs is blocked from the sandbox (read files via IOUtils instead).
- **Marionette serves one client at a time** — don't run an MCP against :2828
  while using `mz.py`.
- **Reload semantics:** userChrome scripts don't hot-reload into an existing
  window; `@ignorecache` only affects new windows. Use `mz.py restart` for a
  clean reload. Re-running the script in-place stacks listeners, so the mod's
  `init()` must be idempotent and tear down any prior instance.

## Requirements

Zen with Sine installed (provides the engine the dev profile copies), Node (for
nothing here, but handy), Python 3 (stdlib only — `mz.py` has no deps).
