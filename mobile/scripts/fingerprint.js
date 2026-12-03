// 네이티브(APK) 부분의 지문. 이 값이 같은 APK 에만 앱 자체 업데이트(OTA)를 보낸다.
// 네이티브 패키지·앱 설정·네이티브 모듈이 바뀌면 지문이 바뀌고 → 새 APK 가 필요하다.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
function fingerprint(root = path.join(__dirname, '..')) {
  const h = crypto.createHash('sha256');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  // JS 만 있는 패키지(글꼴·supabase 등)는 빼고, 네이티브 코드가 있는 패키지만
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const deps = Object.keys(pkg.dependencies || {}).sort().filter((n) => {
    const dir = path.join(root, 'node_modules', n);
    return ['android', 'ios', 'expo-module.config.json', 'react-native.config.js', 'app.plugin.js'].some((f) => fs.existsSync(path.join(dir, f)));
  });
  for (const n of deps) h.update(`${n}@${lock.packages?.[`node_modules/${n}`]?.version || pkg.dependencies[n]}\n`);
  for (const f of ['app.json', 'app.config.js', ...walk(path.join(root, 'modules')).map((p) => path.relative(root, p)), ...walk(path.join(root, 'assets')).map((p) => path.relative(root, p))]) {
    h.update(f + '\n'); h.update(fs.readFileSync(path.join(root, f)));
  }
  return h.digest('hex').slice(0, 16);
}
module.exports = { fingerprint };
if (require.main === module) process.stdout.write(fingerprint());
