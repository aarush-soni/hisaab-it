// Prepares the generated android/ project. Runs in CI after `npx cap add android`.
//   1. copies the native Java code (auto-capture) in
//   2. registers the notification listener in AndroidManifest.xml
//   3. sets the app version (VERSION_NAME / VERSION_CODE env vars)
//   4. enables release signing with the fixed key in ~/.android/debug.keystore
// Safe to run more than once.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const appId = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8')).appId;
const mainDir = path.join(root, 'android', 'app', 'src', 'main');

function fail(msg) {
  console.error('ERROR: ' + msg);
  process.exit(1);
}

if (!fs.existsSync(mainDir)) fail('android/ project not found. Run `npx cap add android` first.');

// 1. Java files, with the package line set to the real app id.
const javaDir = path.join(mainDir, 'java', ...appId.split('.'));
fs.mkdirSync(javaDir, { recursive: true });
const nativeDir = path.join(root, 'native');
for (const f of fs.readdirSync(nativeDir).filter((x) => x.endsWith('.java'))) {
  const src = fs.readFileSync(path.join(nativeDir, f), 'utf8').replace(/__APP_ID__/g, appId);
  fs.writeFileSync(path.join(javaDir, f), src);
  console.log('Wrote', path.relative(root, path.join(javaDir, f)));
}

// 2. Manifest: declare the listener service (once).
const manifestPath = path.join(mainDir, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
if (!manifest.includes('NotificationCaptureService')) {
  const service =
    '\n        <service\n' +
    '            android:name=".NotificationCaptureService"\n' +
    '            android:label="Hisaab It"\n' +
    '            android:exported="true"\n' +
    '            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE">\n' +
    '            <intent-filter>\n' +
    '                <action android:name="android.service.notification.NotificationListenerService" />\n' +
    '            </intent-filter>\n' +
    '        </service>\n';
  if (!manifest.includes('</application>')) fail('Could not find </application> in AndroidManifest.xml');
  manifest = manifest.replace('</application>', service + '    </application>');
  fs.writeFileSync(manifestPath, manifest);
  console.log('Added NotificationCaptureService to AndroidManifest.xml');
} else {
  console.log('Manifest already has NotificationCaptureService');
}

// 3 + 4. app/build.gradle: version and release signing.
const gradlePath = path.join(root, 'android', 'app', 'build.gradle');
let g = fs.readFileSync(gradlePath, 'utf8');

const versionName = process.env.VERSION_NAME || require(path.join(root, 'package.json')).version;
const versionCode = process.env.VERSION_CODE || '1';
if (!/^[0-9A-Za-z.+-]+$/.test(versionName)) fail('Bad VERSION_NAME: ' + versionName);
if (!/^[0-9]+$/.test(versionCode)) fail('Bad VERSION_CODE: ' + versionCode);

const codeRe = /versionCode\s+\d+/;
const nameRe = /versionName\s+["'][^"']*["']/;
if (!codeRe.test(g) || !nameRe.test(g)) fail('versionCode/versionName not found in android/app/build.gradle');
g = g.replace(codeRe, 'versionCode ' + versionCode).replace(nameRe, 'versionName "' + versionName + '"');
console.log('Version set to ' + versionName + ' (code ' + versionCode + ')');

if (!g.includes('signingConfigs')) {
  const releaseRe = /(buildTypes\s*\{\s*release\s*\{)/;
  if (!releaseRe.test(g)) fail('buildTypes { release { ... } } not found in android/app/build.gradle');
  g = g.replace(releaseRe, (m) => m + '\n            signingConfig signingConfigs.release');

  const block =
    '    signingConfigs {\n' +
    '        release {\n' +
    '            storeFile file(System.getProperty("user.home") + "/.android/debug.keystore")\n' +
    '            storePassword "android"\n' +
    '            keyAlias "androiddebugkey"\n' +
    '            keyPassword "android"\n' +
    '        }\n' +
    '    }\n';
  g = g.replace(/^[ \t]*buildTypes\s*\{/m, (m) => block + m);
  console.log('Release signing enabled');
} else {
  console.log('Release signing already configured');
}
fs.writeFileSync(gradlePath, g);

// 5. Launcher icons and splash screen (replaces the default Capacitor ones).
const resDir = path.join(mainDir, 'res');

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}
copyDir(path.join(root, 'native', 'res'), resDir);

const write = (rel, text) => {
  const f = path.join(resDir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
const XML = '<?xml version="1.0" encoding="utf-8"?>\n';

// One new colour name, so nothing in the Capacitor template can clash with it.
write('values/hisaab_colors.xml',
  XML + '<resources>\n    <color name="hisaab_icon_background">#01150E</color>\n</resources>\n');

// Adaptive icons (Android 8+): our own background colour + the logo as foreground.
const adaptive =
  XML + '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
  '    <background android:drawable="@color/hisaab_icon_background"/>\n' +
  '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n' +
  '</adaptive-icon>\n';
write('mipmap-anydpi-v26/ic_launcher.xml', adaptive);
write('mipmap-anydpi-v26/ic_launcher_round.xml', adaptive);
console.log('Launcher icons installed');

// Splash: swap the template's splash.png files for a solid colour with the logo in the middle.
// Only done if the template really references @drawable/splash.
const stylesPath = path.join(resDir, 'values', 'styles.xml');
const usesSplash = fs.existsSync(stylesPath) && fs.readFileSync(stylesPath, 'utf8').includes('@drawable/splash');
if (usesSplash) {
  for (const d of fs.readdirSync(resDir).filter((x) => x.startsWith('drawable'))) {
    const old = path.join(resDir, d, 'splash.png');
    if (fs.existsSync(old)) fs.unlinkSync(old);
  }
  write('drawable/splash.xml',
    XML + '<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n' +
    '    <item>\n        <shape android:shape="rectangle">\n' +
    '            <solid android:color="@color/hisaab_icon_background"/>\n        </shape>\n    </item>\n' +
    '    <item android:gravity="center" android:width="160dp" android:height="160dp">\n' +
    '        <bitmap android:src="@drawable/hisaab_logo" android:gravity="fill"/>\n    </item>\n' +
    '</layer-list>\n');
  // Android 12+ draws its own splash first: make it the same dark green so it flows into the animation.
  let styles = fs.readFileSync(stylesPath, 'utf8');
  if (/parent="Theme\.SplashScreen"/.test(styles) && !styles.includes('windowSplashScreenBackground')) {
    const line = '<item name="android:background">@drawable/splash</item>';
    if (styles.includes(line)) {
      styles = styles.replace(line, line + '\n        <item name="windowSplashScreenBackground">@color/hisaab_icon_background</item>');
      fs.writeFileSync(stylesPath, styles);
      console.log('System splash background set');
    }
  }
  console.log('Splash screen replaced');
} else {
  console.log('Template splash not found in styles.xml: left unchanged');
}
