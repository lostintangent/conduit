# Developing Conduit

## Setup

Install Node 22.22.2 or newer (or 24.15 or newer), which node-gyp 13 needs for the watcher build, and [Bun](https://bun.sh) canary (`bun upgrade --canary`). Then run `bun install` and `bun start`. `bun install` also adds a pre-commit hook that lints and formats staged files.

## Checks

- `bun run test` runs the unit tests. Plain `bun test` stops and says so, because each test file needs a fresh global.
- `bun lint` and `bun fmt` lint and format.
- `bun check` typechecks the app, and `bun check -p build` typechecks the build scripts, which run under Bun.
- `bun run package`, then `bun run e2e`, runs the end-to-end tests against the packaged app.

Each e2e launch gets its own temporary home and user data directory, and its app stops when the test run does, even one that times out or is stopped with Ctrl-C. `CONDUIT_E2E_KEEP=1` keeps them, and `CONDUIT_E2E_APP` points at another `Conduit.app`. `CONDUIT_E2E_ARTIFACTS=<dir>` saves each launch's last screenshot, app log and Playwright trace, and CI uploads these when a run fails. A launch that a test quits or crashes always saves its log, and saves its screenshot and trace first if a test has failed since it started, so passing runs quit with no delay.

Only one e2e run goes at a time on a machine, since two runs' windows take focus from each other. A second run waits on `/tmp/conduit-e2e.lock` and says so, and the lock goes when the run holding it ends, however it ends.

CI splits the e2e files across three jobs by the times in `e2e/timings.json`, and counts a file without a time as an average one. After adding a slow file, or slowing one down a lot, refresh the times with `bun run e2e --timings=timings.json --update-timings`.

The tests drive their windows over CDP, so the harness sets `CONDUIT_E2E_IGNORE_MOUSE`, which makes the app's windows ignore the real mouse. Clicks and hovers go to whatever is under them, and your pointer, or a window opening under it, can't hover things mid-test.

`bun run profile` profiles a realistic session in the packaged app: tab switches, a splitter drag, terminal echo and throughput, scrolling a browser pane, and idle CPU and memory per process. CI doesn't run it. Run it before and after a change and compare the summaries. It writes a summary, the raw results and CPU profiles of the tab switches and the splitter drag for DevTools to a temporary folder, or to `CONDUIT_PROFILE_OUT`. Its browser panes load real sites, so expect some noise.

## How the code is organized

Conduit is a thin core plus one folder per feature. The core finds each feature's files by path with `import.meta.glob`, so a feature contributes by putting a file in the right place.

- `src/main.ts` creates the window. `src/main/` holds the rest of the main process: lifecycle, menus, and the socket server for the CLI. `src/main/features.ts` loads every feature's service and startup.
- `src/preload/window/` builds `window.conduit`, and `src/cli/` is the `conduit` command used in Conduit's terminals ([cli.md](cli.md)).
- `src/renderer/` is the React core: the command, keybinding and menu engine in `commands/`, CLI request routing in `cli/`, UI primitives in `ui/`, the Query client in `query.ts` and Store atoms in `createAtom.ts`.
- `src/shared/` holds what main and the renderer both use: the service contract in `rpc.ts`, command IDs, the CLI protocol, and types shared by three or more features.

A feature lives in `src/features/<name>/` and has only the parts it needs:

- `model.ts` holds its types, shared by its main and renderer halves.
- `main/service.ts` default-exports an object of methods. Main serves each as `<name>:<method>`, the preload exposes it as `window.conduit.<name>.<method>()`, and merging `<name>: typeof service` into `Services` in `@shared/rpc` types it for the renderer. Events work the same way: merge them into `Events` in `model.ts`, send them with `emitter("<name>")` from `src/main/events.ts`, and listen with `window.conduit.<name>.on(event, listener)`.
- `main/startup.ts` runs before the window loads, and may return a disposer that quit awaits.
- `client/` is renderer logic, `components/` is React, and `commands.ts` lists palette commands, keybindings and menu items.
- `panes.tsx` renders the feature's pane, whose `type` is the folder name. Its pane type also joins the `Pane` union in `src/features/workbench/model.ts`.
- `cli/command.ts` adds `conduit` subcommands, and `cli/handler.ts` answers them in the renderer. The browser also has `preload/`, which runs in its webviews.

Data that main owns lives in TanStack Query, through the feature's `client/queries.ts`, and main's events keep it fresh. TanStack Store atoms hold only UI state, like tabs, layout and the sidebar, never a copy of something main owns.

## Browser panes

Electron never asks macOS for location access, so a site's location only works once Conduit is switched on in System Settings > Privacy & Security > Location Services.

## Releasing

1. `bun pm version patch` (or `minor`), then `git push --follow-tags`.
2. `gh workflow run release.yml`.

The workflow runs the tests, then Forge builds, signs, notarizes and publishes a GitHub release for the new version. Installed copies update themselves from this repo's releases. It needs three secrets: `MACOS_SIGNING_CERTIFICATE` (the Developer ID `.p12`, base64), `MACOS_SIGNING_PASSWORD` and `NOTARY_APP_PASSWORD`. The certificate expires on February 1, 2027.
