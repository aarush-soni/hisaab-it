// Copies the native Android code into the generated android/ project and registers the
// notification listener in AndroidManifest.xml. Runs in CI after `npx cap add android`.
// Safe to run more than once.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const appId = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8')).appId;
const mainDir = path.join(root, 'android', 'app', 'src', 'main');

if (!fs.existsSync(mainDir)) {
  console.error('android/ project not found. Run `npx cap add android` first.');
  process.exit(1);
}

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
  if (!manifest.includes('</application>')) {
    console.error('Could not find </application> in AndroidManifest.xml');
    process.exit(1);
  }
  manifest = manifest.replace('</application>', service + '    </application>');
  fs.writeFileSync(manifestPath, manifest);
  console.log('Added NotificationCaptureService to AndroidManifest.xml');
} else {
  console.log('Manifest already has NotificationCaptureService');
}
