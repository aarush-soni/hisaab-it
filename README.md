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

## Before publishing

Change `appId` in `capacitor.config.json` to your own, e.g. `com.yourname.hisaabit`. It cannot be changed after Play Store release.

## Layout

- `src/` parser, bank detection, report logic (runs in Node and in the app)
- `tests/` run with `npm test`
- `www/index.html` the app screen
- `scripts/build-web.js` bundles `src/` for the app
- `.github/workflows/build-apk.yml` cloud APK build
