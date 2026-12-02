// 빌드할 때 버전 번호·자동 업데이트(Expo) 설정을 넣는다.
//   APP_BUILD      : 앱 빌드 번호 (haru-diary-android 의 version.txt)
//   EAS_PROJECT_ID : 있으면 앱 안 자동 업데이트(Expo Updates)를 켠다
module.exports = ({ config }) => {
  const build = Number(process.env.APP_BUILD || 3);
  const projectId = process.env.EAS_PROJECT_ID;
  return {
    ...config,
    android: { ...config.android, versionCode: build },
    runtimeVersion: `native-${build}`,
    ...(projectId ? {
      updates: { url: `https://u.expo.dev/${projectId}`, enabled: true, checkAutomatically: 'ON_LOAD', fallbackToCacheTimeout: 0,
        requestHeaders: { 'expo-channel-name': 'production' } },
    } : { updates: { enabled: false } }),
    extra: { ...config.extra, build, ...(projectId ? { eas: { projectId } } : {}) },
  };
};
