## Install

Download the zip for your computer from **Assets** below (ignore `latest.json` and the `.bin` file, which Outpace's updater uses), then:

**Windows** (`outpace-windows.zip`, for 64-bit Intel and AMD PCs)
1. Right-click the zip, choose **Extract All…**, and open the extracted `outpace` folder.
2. Double-click **outpace.cmd**. If Windows says it protected your PC, click **More info**, then **Run anyway**.

**Mac** (`outpace-mac-apple-silicon.zip` for M1 or newer, `outpace-mac-intel.zip` for older Macs; Apple menu → About This Mac shows which)
1. Double-click the zip, then open the `outpace` folder.
2. Double-click **outpace.command**. The first time, macOS refuses it: open **System Settings → Privacy & Security**, scroll down, click **Open Anyway** next to outpace.command, and confirm.

**Linux** (`outpace-linux.zip`, for 64-bit Intel and AMD): unzip it and run `outpace/outpace.sh`.

Outpace opens in a window of its own when Chrome, Edge, Brave or Chromium is installed, and in a tab of your default browser otherwise. A small terminal window opens with it. Leave that terminal window open (you can minimise it): closing it stops Outpace. Closing Outpace's own window or tab is fine. **Quit Outpace** at the bottom of every page stops it too.

The first time it runs, Outpace adds itself to the Start menu and the desktop on Windows, to your Applications folder on Mac, and to the app menu on Linux. Next time, open it from there like any other app.

## Start with the computer

At the bottom of every page there's a switch, **Start with Windows** (**Start when I log in** on Mac and Linux). Turn it on and Outpace is already running after you log in, without opening its window. It's off until you turn it on.

The first start takes about a minute while Outpace loads prices. To look around before entering anything, choose **See a sample portfolio**.

## Updates

Outpace updates itself. To get a new version right away, close Outpace and open it again: it fetches the new version and starts it. While it runs it also checks every few hours, and the page offers **Restart to update** when a new version is ready. Your entries and settings are kept.

## US stocks

Turkish funds and stocks, gold, currencies and crypto work right away. For US stocks, and the S&P 500 and Nasdaq 100 comparisons, create a free account at [alpaca.markets](https://alpaca.markets) and generate API keys (paper-trading keys work). In Outpace, choose **Add a transaction**, click the asset search, choose **Connect US stocks**, and paste both keys.

## Your data

Everything stays on your computer, in `%LOCALAPPDATA%\outpace` on Windows, `~/Library/Application Support/outpace` on Mac and `~/.local/share/outpace` on Linux. Outpace keeps a daily backup beside it, in `data-backups`. Outpace talks to the price sources and to GitHub for updates. It has no account, no ads and no tracking.

To uninstall, turn off the start switch, quit Outpace, then delete the Outpace shortcuts, the `outpace` folder you unzipped and the data folder above.

## Reporting a problem

The bottom of every page shows the version, such as `Outpace 0.1.1 · 959c97a`. Paste it into [a new issue](https://github.com/firatsivrikaya/outpace/issues/new).

## Support

Outpace is free and open source: the code is at [github.com/firatsivrikaya/outpace](https://github.com/firatsivrikaya/outpace). If it's useful to you, you can [sponsor its development](https://github.com/sponsors/firatsivrikaya) on GitHub, or [buy me a coffee](https://buymeacoffee.com/firatsivrikaya) without an account.
