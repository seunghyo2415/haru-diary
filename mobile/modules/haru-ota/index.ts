import { requireOptionalNativeModule } from 'expo-modules-core';

type HaruOta = { restart(): boolean };
export default requireOptionalNativeModule<HaruOta>('HaruOta');
