
import { NativeModules, Platform } from "react-native";

interface DeviceActionsNative {
  shareContent(
    text: string | null,
    url: string | null,
    title: string | null
  ): Promise<boolean>;

  setAlarm(
    hour: number,
    minute: number,
    message: string | null
  ): Promise<boolean>;

  setTimer(
    seconds: number,
    message: string | null
  ): Promise<boolean>;

  canWriteSystemSettings(): Promise<boolean>;

  openWriteSystemSettings(): Promise<boolean>;

  setBrightness(brightness: number): Promise<number>;

  setVolume(volume: number): Promise<number>;

  toggleFlashlight(enabled: boolean): Promise<boolean>;

  takeScreenshot(): Promise<string>;
}

const native = NativeModules.DeviceActions as
  | DeviceActionsNative
  | undefined;

function getNative(): DeviceActionsNative {
  if (Platform.OS !== "android" || !native) {
    throw new Error("DeviceActions is only available in the Android build.");
  }

  return native;
}

export const deviceActions = {
  shareContent: (text?: string, url?: string, title?: string) =>
    getNative().shareContent(text ?? null, url ?? null, title ?? null),

  setAlarm: (hour: number, minute: number, message?: string) =>
    getNative().setAlarm(hour, minute, message ?? null),

  setTimer: (seconds: number, message?: string) =>
    getNative().setTimer(seconds, message ?? null),

  canWriteSystemSettings: () =>
    Platform.OS === "android" && native?.canWriteSystemSettings
      ? native.canWriteSystemSettings()
      : Promise.resolve(false),

  openWriteSystemSettings: () =>
    getNative().openWriteSystemSettings(),

  setBrightness: (brightness: number) =>
    getNative().setBrightness(brightness),

  setVolume: (volume: number) =>
    getNative().setVolume(volume),

  toggleFlashlight: (enabled: boolean) =>
    getNative().toggleFlashlight(enabled),

  takeScreenshot: () =>
    getNative().takeScreenshot(),
};
