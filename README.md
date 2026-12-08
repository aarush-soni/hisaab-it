# Expense Tracker

Offline tracker for Indian bank and UPI alerts. All data stays on the phone.

## Put it on GitHub (from Termux)

```bash
pkg install git nodejs
unzip expense-tracker.zip && cd expense-tracker
npm test                      # should print "All ... tests passed"
git init && git add . && git commit -m "First version"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/expense-tracker.git
git push -u origin main       # create the empty repo on github.com first
```

## Get the APK

1. On GitHub open the repo, then the **Actions** tab, then **Build APK**. It runs on every push to `main`, or press **Run workflow**.
2. After about 5-8 minutes open the finished run and download **expense-tracker-debug** from Artifacts.
3. Unzip it on your phone, install `app-debug.apk` (allow "install unknown apps" when asked).

## Before publishing

Change `appId` in `capacitor.config.json` to your own, e.g. `com.yourname.expensetracker`. It cannot be changed after Play Store release.

## Layout

- `src/` parser, bank detection, report logic (runs in Node and in the app)
- `tests/` run with `npm test`
- `www/index.html` the app screen
- `scripts/build-web.js` bundles `src/` for the app
- `.github/workflows/build-apk.yml` cloud APK build
