import 'react-native-url-polyfill/auto';
import { Image, Platform } from 'react-native';
import { registerRootComponent } from 'expo';
import App from './src/App';

// 내려받은 업데이트(파일)로 실행될 때도 글꼴·그림은 APK 안에 있는 것을 쓰게 한다.
// (업데이트 파일에 35MB 글꼴을 다시 싣지 않기 위해)
if (Platform.OS === 'android') {
  (Image.resolveAssetSource as any).setCustomSourceTransformer((r: any) =>
    r.isLoadedFromServer() ? r.assetServerURL() : r.resourceIdentifierWithoutScale());
}

registerRootComponent(App);
