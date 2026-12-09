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
