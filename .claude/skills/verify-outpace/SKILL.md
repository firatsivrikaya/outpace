---
name: verify-outpace
description: Drive Outpace, the self-hosted portfolio tracker, in real Chromium on made-up data and fake feeds, in English and Turkish, on desktop and phone, including a sleeping server. Use to prove a change to the web UI or server works the way a user sees it, to check a feature before saying it's done, or when asked to verify, smoke test or screenshot Outpace.
---

# Verify Outpace

Outpace is a web app: a Node server in `server/` and a React page in `web/`. This skill starts throwaway copies of it and drives them through a browser. Run every command from the repo root. `$V` below means `node .claude/skills/verify-outpace/scripts/verify.ts`.

Rules that are never bent:

- Made-up data only. Never read `data/`, `midas-export`, `~/.local/share/outpace`, `tickr/data` or any `.env` file.
- Never touch ports 8790 or 8443. The owner's real server is on them. The scripts refuse those ports. `npm start` and `npm run dev` use 8790, so don't use them here.
- Never kill by name or pattern. Use `$V down`, which signals the one pid it recorded.
- Never push or commit as part of a proof.

## Doctor

Run this first, and whenever anything looks off. It's read-only.

```sh
$V doctor
```

Every line must say `ok`. It checks Node, `/usr/bin/chromium` (set `CHROMIUM` to use another), `node_modules`, and that the shell has no `PORT` or `OUTPACE_DATA` that would point at something real. If an instance is up, it also checks that the pid is ours, that the port isn't reserved, that the data is in a scratch folder, and that the instance was built from this checkout.

In a git worktree `node_modules` is missing. Link it, as `.githooks/pre-push` does: `ln -s <main checkout>/node_modules node_modules`. The link is ignored by git. Remove it when you're done.

## Launch

`$V run` launches what it needs, so most proofs need no separate launch. Each journey gets `startApp()` from `e2e/app.ts`: a fresh build (once per run), an empty data folder, a free port, and `e2e/fake-fetch.ts` so no feed leaves the machine. A journey is ready when `/api/v1/view` answers 200 and the seed has priced.

To drive by hand, start one seeded instance. Run it in the background, and it's ready when it prints `READY <url>`:

```sh
$V up
```

Then `$V doctor`, then open the URL. `$V sleep` makes that instance stop answering and `$V wake` brings it back. `$V down` stops it and removes its data.

Add `?sample` to any address for the made-up portfolio. `?lang=tr`, `?period=m`, `?ccy=USD` and `?open=TEFAS:AAA` set a starting state and work with it.

## Drive

```sh
$V list                                          # feature names
$V run                                           # everything: 11 features × en, tr × desktop, phone
$V run --only offline,chart --lang tr --screen phone
$V run --only entry-forms --jobs 1
```

A full run takes a little over two minutes. It exits 0 only when every step passed. `--jobs` defaults to 3.

`scripts/journeys.ts` holds one function per file in `features/`. Find the feature in [the map](features/README.md) before you change or add a journey. Handles come from the page: roles, accessible names and `STRINGS` from `web/src/lib/i18n.ts`, never positions. Add a journey to `JOURNEYS` and give it a file in `features/`.

For a one-off check, write a journey with `c.step('name', async () => { ... })` rather than a separate script, so it gets evidence and page checks. Every step also fails on a page error, a console error, a 5xx, the words `NaN`, `undefined` or `Infinity` on screen, or a page that scrolls sideways.

## Evidence

Each run writes to `~/.cache/outpace-verify/runs/<time>/` (set `OUTPACE_VERIFY_DIR` to move it), outside the repo:

- `results.json`: every step, pass or fail, time, notes and the error.
- `<feature>/<lang>-<screen>/NN-<step>.png`: the screen after the step.
- `<feature>/<lang>-<screen>/NN-<step>.aria.txt`: the same screen as an accessibility tree.

Report the line count from the end of the run and the failures word for word, with the evidence folder.

What counts as proof:

- Use the real user path: the page, the fake feeds, and the server. `c.app.post` is for seeding preconditions only.
- Check the action and its result, not only the last screen. For a write, read it back with `c.app.entries()`, `c.app.holding()` or `c.view()`. Those go straight to the server, past the gate, so they still work while the page thinks the server is asleep.
- Take expected numbers from the server's view and format them with the app's own `formatter`. Don't copy them from the screen.
- A failing step is a finding. Report it. Never loosen a journey to get a pass. If the seed lacks something a journey needs, say so in that feature's Gotchas.
- `?sample` runs the real calculations but has no ledger. It proves display, never writes.
- `context.setOffline` shows a refused connection only. A sleeping server needs the gate.
- The fake feeds never price gold, BIST, Alpaca or crypto. Use `?sample` for those, and don't call a live feed proven: `npm test` covers parsing against fixtures, and nothing here reaches the real sources.

## Cleanup

`$V run` stops its servers and browser and removes its scratch folder, even when steps fail. `$V down` does the same for `$V up`. Check with `$V doctor`, which should say no instance is up. Evidence is never removed by either. To clear old evidence, delete a dated folder under `~/.cache/outpace-verify/runs/` yourself.

If a run is killed with SIGKILL, its server and `/tmp/outpace-verify-*` folder stay behind. Stop that server by the pid you can see for it, not by name.

## Maintaining this

When the app changes, keep the map honest with `/pstack:maintain-verification-skill`.

**Sync commit: `a52ea68`.** This is the commit at which the map and the journeys were last confirmed to describe the app, at 308 of 308 steps. To see what has moved since:

```
git diff --stat a52ea68 HEAD -- web/src shared/view.ts server/view.ts server/index.ts e2e
```

Move the sync commit forward only after a full `$V run` passes at the new commit.
