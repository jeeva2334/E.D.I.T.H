
import {
    NativeModules,
    PermissionsAndroid,
    Platform,
} from "react-native";

const { NotificationModule } = NativeModules;

export interface DeviceNotification {
  key: string;
  packageName: string;
  title: string;
  text: string;
  postedTime: number;
  notificationId: number;
}

export interface EdithNotification {
  id: number;
  title: string;
  message: string;
  createdAt: number;
}

export async function hasNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  if (Number(Platform.Version) < 33) return true;
  return PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
  );
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  if (Number(Platform.Version) < 33) return true;
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (await PermissionsAndroid.check(permission)) return true;
  const result = await PermissionsAndroid.request(permission);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export async function ensureNotificationPermission(): Promise<void> {
  if (!(await requestNotificationPermission())) {
    throw new Error("Notification permission denied");
  }
}

export async function isNotificationAccessEnabled(): Promise<boolean> {
  if (Platform.OS !== "android" || !NotificationModule?.isNotificationAccessEnabled) {
    return false;
  }
  return NotificationModule.isNotificationAccessEnabled();
}

// Open settings for notification listener access
export async function openNotificationAccessSettings(): Promise<boolean> {
  return NotificationModule.openNotificationAccessSettings();
}

// 1. Read active device notifications
export async function getNotifications(): Promise<DeviceNotification[]> {
  return NotificationModule.getNotifications();
}

// 2. Dismiss notification
export async function dismissNotification(key: string): Promise<boolean> {
  return NotificationModule.dismissNotification(key);
}

// 3. Create local notification
export async function createNotification(
  title: string,
  message: string
) {
  await ensureNotificationPermission();

  return NotificationModule.createNotification(title, message);
}

// 4. Get Edith's notification history
export async function getNotificationHistory(): Promise<EdithNotification[]> {
  return NotificationModule.getNotificationHistory();
}