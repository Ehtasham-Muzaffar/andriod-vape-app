import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.vaporflow.simulator3d',
  appName: 'VaporFlow 3D',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#07080a',
    captureInput: true
  },
  plugins: {
    AdMob: {
      initializeForTesting: true
    }
  }
};

export default config;
