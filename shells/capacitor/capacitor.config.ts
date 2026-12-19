import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ai.avatar.mobile',
  appName: 'Avatar',
  webDir: 'www',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    // iOS background audio is deferred to a native audio session; the shell
    // reuses the PWA and its service worker for offline shell assets.
    SplashScreen: {
      launchAutoHide: true,
    },
  },
};

export default config;
