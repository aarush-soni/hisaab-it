# Hisaab It

Offline tracker for Indian bank and UPI alerts. All data stays on the phone.

## Put it on GitHub (from Termux)

```bash
pkg install git nodejs
unzip hisaab-it.zip && cd hisaab-it
npm test                      # should print "All ... tests passed"
git init && git add . && git commit -m "First version"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/hisaab-it.git
git push -u origin main       # create the empty repo on github.com first
```

## Get the APK

1. On GitHub open the repo, then the **Actions** tab, then **Build Hisaab It**. It runs on every push to `main`, or press **Run workflow**.
2. After about 5-8 minutes open the finished run and download **Hisaab It** from Artifacts. Public link for anyone: `https://github.com/YOUR_USERNAME/hisaab-it/releases/latest/download/Hisaab-It.apk`
3. Unzip it on your phone, install `Hisaab It.apk` (allow "install unknown apps" when asked).

## Turn on auto-capture (installed app)

Hisaab It reads bank SMS from your messages app's notifications, so it works with any messaging app (Google Messages, Truecaller, Samsung, Vivo and others): it finds the default SMS app and any app that posts message notifications. Only messages from bank-style senders (like `AX-HDFCBK-S`, `HDFCBK` or a verified name like `HDFC Bank`) are kept, OTPs are dropped, WhatsApp/Telegram are skipped to avoid duplicates, and nothing leaves the phone. Notifications must be switched on for your messaging app, otherwise there is nothing to read.

1. Open the app and tap **Turn on** in the Auto-capture card, then switch on **Hisaab It**.
2. If Android says "Restricted setting" (common for apps installed from a file on Android 13+): Settings > Apps > Hisaab It > top-right menu (three dots) > **Allow restricted settings**, then try again.
3. On Vivo/Funtouch: Settings > Battery > Background power consumption > Hisaab It > **Allow**, and allow Autostart, so alerts are not missed while the app is closed.

Alerts that arrive while the app is closed are added the next time you open it.

## Before publishing

Change `appId` in `capacitor.config.json` to your own, e.g. `com.yourname.hisaabit`. It cannot be changed after Play Store release.

## Layout

- `src/` parser, bank detection, report logic (runs in Node and in the app)
- `tests/` run with `npm test`
- `www/index.html` the app screen
- `native/` Android code for auto-capture, plus `native/res/` launcher icons and splash logo (copied into the build by `scripts/add-native.js`)
- `assets/logo-original.png` the original logo; `store/icon-512.png` ready for the Play Store listing
- `scripts/build-web.js` bundles `src/` for the app
- `.github/workflows/build-apk.yml` cloud APK build

## Updating the app without uninstalling

Builds are signed with a fixed key stored as the GitHub secret `DEBUG_KEYSTORE_B64`, so a new APK installs over the old one. Without it, every build gets a new random key and Android says "App not installed" on updates. Keep a private backup of your `hisaab-debug.keystore` and never put it in the repo.

## Publishing a numbered release

```bash
cd ~/hisaab-it
bash release.sh 1.0.0
```

This tags the commit as `v1.0.0` and pushes it. GitHub builds a signed release APK and publishes a **Releases** entry with notes made from your commit messages, `Hisaab-It.apk` and `Hisaab-It-v1.0.0.apk` attached. Older releases stay on the page. The newest one is always at:

`https://github.com/aarush-soni/hisaab-it/releases/latest/download/Hisaab-It.apk`

Normal pushes to `main` only build a test APK (Actions tab, artifact **Hisaab It**) and do not create a release. Version numbers: the tag sets the visible version (v1.2.3 is 1.2.3); the internal build number goes up on every build, so every APK installs over the last one.

Release APKs are signed with the key in the `DEBUG_KEYSTORE_B64` secret. Before a Play Store release, create a separate upload key.

## Features

- Auto-capture of bank alerts from any messaging app's notifications
- Monthly report any time (1st of the month up to today), shown automatically at month end
- Personal / Business tags: tap a tag on a transaction to switch it; Hisaab It remembers the choice for that merchant. Filter the report by All / Personal / Business.
- CSV export (opens in Excel and Google Sheets), shared through the Android share sheet. Merchant names that start with `=`, `+`, `-` or `@` are neutralised so a malicious SMS can't run a spreadsheet formula.

## Opening animation

On launch the app shows your logo on the same dark green as the Android splash, pops it with a glow, flies it up into the header and lets the cards rise in. A tap skips it, and it is off when the phone's "remove animations" setting is on. Timings are the three constants at the top of the last `<script>` in `www/index.html`: `HOLD` (logo pause), `FLY` (flight), `CARDS_AT` (when cards start).

## Bank accounts (v1.3)

Hisaab It works out the bank and the last digits of the account or card from each alert, so the same account is grouped together even when the bank uses different sender names. The **Accounts** card shows received and spent per account for the month. Tap an account to see only its report, its transactions, and a CSV export for just that account. The month-end summary lists each account as well.

## Alerts it could not read

If something looks like a bank alert but cannot be understood, it is kept in a **Couldn't read these alerts** card (on your phone only) with a Copy button, so the format can be added later. Failed, declined and future-dated payments, and OTP messages that carry a code, are ignored on purpose. A normal alert that only has "Never share OTP" in its footer is now read correctly.

Parser formats covered: `Rs.`, `Rs`, `INR`, `₹`, `Rs:`, `Rs.6,000/-`, Dr./Cr., balance printed before the amount, credit/debit cards, masked numbers like XX1234.
