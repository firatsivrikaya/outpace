# Releasing

How the downloads are built and published. `npm run release patch` (or `minor`, `major`) releases the next version:

1. bumps the version in `package.json` (0.1.0 → 0.1.1), commits it as "Release 0.1.1" and tags that commit `v0.1.1`;
2. builds downloads for Windows, Mac (Apple silicon and Intel) and Linux, each with its own Node, so there's nothing to install; if the build fails, the bump is undone;
3. pushes the commit and tag (through the pre-push checks);
4. publishes the downloads as a GitHub release of this repository. The release is a draft until every file is up; if publishing fails, `npm run release publish` tries again.

`npm run release` alone builds the downloads in `release/` to try. Set `OUTPACE_RELEASES` to `owner/repo` to publish somewhere else.

## What a download holds

A zip holds a launcher, Node, and `app/`: the server's TypeScript, `shared/` and the built web app. The server imports no packages, so nothing is bundled. The launcher runs `start.mjs`, which starts the newest version on the computer through `server/desktop.ts`. That serves the app on port 8790 for this computer only, opens it in a window, and starts the server again if it stops unexpectedly.

A downloaded copy keeps its ledger, backups and `keys.txt` in the user's folder (`%LOCALAPPDATA%\outpace`, `~/Library/Application Support/outpace`, `~/.local/share/outpace`), never in the unzipped folder. The bottom of every page shows the version and commit, so for a report of `0.1.1 · 959c97a`, `git checkout v0.1.1` is the code they run.

Set `OUTPACE_HOME` to move the data folder, `PORT` to change the port, and `OUTPACE_OPEN` to `tab` or `none` to change what opens.

## Menu entries and starting at login

`server/install.ts` works out, per platform, the files that make a copy an app, and `server/desktop.ts` writes them once a copy is serving. The code lives in `app/`, so it reaches old downloads by update. It finds the unzipped folder from its own Node (`runtime/node`), the one path every version of a copy shares.

| | Menu entry, written on first run | Starts at login when this exists |
|---|---|---|
| Windows | `Outpace.lnk` in Start Menu\Programs and on the desktop, minimised | `Outpace.lnk` in Start Menu\Programs\Startup |
| Mac | `~/Applications/Outpace.app`, which opens `outpace.command` | `~/Library/LaunchAgents/com.outpace.app.plist` |
| Linux | `applications/outpace.desktop` under the XDG data folder | `autostart/outpace.desktop` under the XDG config folder |

- **Written once per location.** `shortcuts.json` in the data folder notes the unzipped folder. A shortcut the user deleted stays deleted, and a copy that moved gets its entries rewritten.
- **The switch is the file.** `GET` and `PUT /api/v1/login-start` read and write the file in the last column. There is no second record to disagree with it.
- **Started at login, Outpace opens no window** (`OUTPACE_OPEN=none`). Opening it from the menu then finds it running and only opens the window.
- **Windows shortcuts are written by PowerShell,** because a `.lnk` is a binary file only Windows writes.
- **`npm run release` runs this computer's download before it publishes.** `scripts/desktop/check.mjs` unzips it into a throwaway home and checks the first start, the menu entry, opening from it, the switch, and starting the way a login does. A failure stops the release. The Windows and Mac downloads are not run: they passed the same check once, on 0.1.4, and nothing runs them since.

## Stopping and updating from the page

`server/running.ts` holds what the page may do. `GET /api/v1/running` says whether the buttons show and which version is waiting. They show only in a downloaded copy, on the computer it runs on, because a copy stopped from a phone can't be started again from there.

- **The server's exit code is the request.** `POST /api/v1/quit` ends it with 0, and `POST /api/v1/restart` with `RESTART`. `server/desktop.ts` started the server and reads the code: it stops too, or starts the version it fetched.
- **The version before stays as the parent.** `start.mjs` never updates and ends with the version it started, so each restart into a new version leaves one small waiting process until Outpace is quit.
- **A new version that can't start is dropped** and the one before it serves again.
- **`scripts/desktop/check-update.mjs` proves it** on this computer's download before every release, with made-up versions served locally: two updates in a row, a version that can't start, a slow download, and Quit.

## Updates

A copy checks for a new release each time it's opened, and starts the new version right away. So closing Outpace and opening it again is how to update on demand. It waits 8 seconds for that at most, and a slower download is used the next time. A copy that stays open also checks every 6 hours, and its page then offers **Restart to update**. A version that fails to start falls back to the one before.

Updates are signed with a key created on the first build at `~/.config/outpace/release-key.pem`. A copy only accepts updates signed with it, and the release script refuses to publish without it, so keep a copy of that file. Releases also stay on one major version of Node: a copy can't update to a release built with a newer one, so the script refuses that too.
