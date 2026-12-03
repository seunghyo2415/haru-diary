// 빌드할 때 버전 번호 · 네이티브 지문(앱 자체 업데이트용)을 넣는다.
//   APP_BUILD : 앱 빌드 번호 (haru-diary-android 의 version.txt)
const { fingerprint } = require('./scripts/fingerprint');

module.exports = ({ config }) => {
  const build = Number(process.env.APP_BUILD || 0);
  return {
    ...config,
    android: { ...config.android, ...(build ? { versionCode: build } : {}) },
    extra: { ...config.extra, build, fp: fingerprint() },
  };
};
