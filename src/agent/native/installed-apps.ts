import { NativeModules, Platform } from "react-native";

export interface AppInfo {
  packageName: string;
  appName: string;
  versionName: string | null;
  versionCode: string;
  enabled: boolean;
  systemApp: boolean;
  launchable: boolean;
}

type InstalledAppsNative = {
  getAppInfo: (packageName: string) => Promise<AppInfo | null>;
  checkAppInstalled: (packageName: string) => Promise<boolean>;
};

function getInstalledAppsNative(): InstalledAppsNative {
  if (Platform.OS !== "android") {
    throw new Error("Installed Android app tools are only available on Android devices.");
  }
  const mod = (NativeModules.AppLauncher ?? NativeModules.InstalledApps) as
    | InstalledAppsNative
    | undefined;
  if (!mod || typeof mod.getAppInfo !== "function" || typeof mod.checkAppInstalled !== "function") {
    throw new Error(
      'Native AppLauncher module is unavailable in this build. Rebuild the Android app with "npx expo run:android".',
    );
  }
  return mod;
}

export const getAppInfo = (
  packageName: string
): Promise<AppInfo | null> => {
  return getInstalledAppsNative().getAppInfo(packageName);
};

export const checkAppInstalled = (
  packageName: string
): Promise<boolean> => {
  return getInstalledAppsNative().checkAppInstalled(packageName);
};