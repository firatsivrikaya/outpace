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

## Updates

A copy checks for a new release each time it's opened, and starts the new version right away. So closing Outpace and opening it again is how to update on demand. It waits 8 seconds for that at most, and a slower download is used the next time. A copy that stays open also checks every 6 hours. A version that fails to start falls back to the one before.

Updates are signed with a key created on the first build at `~/.config/outpace/release-key.pem`. A copy only accepts updates signed with it, and the release script refuses to publish without it, so keep a copy of that file. Releases also stay on one major version of Node: a copy can't update to a release built with a newer one, so the script refuses that too.
