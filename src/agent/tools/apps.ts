import { NativeModules, Platform } from 'react-native';

import { loadExcludedApps } from '@/storage/excluded-apps';
import { createCalendarEvent, createReminder, getCalendarEvents, getUpcomingEvents } from '../native/calendar';
import { getContactInfo, getContacts, makePhoneCall, sendEmail, sendSms, shareContact } from '../native/communication';
import { deviceActions } from '../native/device-actions';
import { pickFile } from '../native/filePicker';
import { getFileInfo, readCsv, readDocx, readPdf, readTxt, readXlsx, searchFileContent } from '../native/fileReader';
import { checkAppInstalled, getAppInfo } from '../native/installed-apps';
import { createNotification, dismissNotification, getNotificationHistory, getNotifications } from '../native/notifications';

export type InstalledAppInfo = {
  appName: string;
  packageName: string;
  isSystemApp: boolean;
  isLaunchable?: boolean;
};

type NativeAppLauncher = {
  getInstalledApps: () => Promise<InstalledAppInfo[]>;
  openApp: (packageName: string) => Promise<string>;
};

function getNativeAppLauncher(): NativeAppLauncher {
  if (Platform.OS !== 'android') {
    throw new Error('Installed Android app tools are only available on Android devices.');
  }
  const mod = (NativeModules.AppLauncher ?? NativeModules.InstalledApps) as
    | NativeAppLauncher
    | undefined;
  if (!mod || typeof mod.getInstalledApps !== 'function' || typeof mod.openApp !== 'function') {
    throw new Error(
      'Native AppLauncher module is unavailable in this build. Rebuild the Android app with "npx expo run:android".',
    );
  }
  return mod;
}

export async function fetchAllInstalledApps(): Promise<InstalledAppInfo[]> {
  const launcher = getNativeAppLauncher();
  const apps = await launcher.getInstalledApps();
  if (!Array.isArray(apps)) return [];
  return [...apps].sort((a, b) => {
    if (Boolean(a.isSystemApp) !== Boolean(b.isSystemApp)) {
      return a.isSystemApp ? 1 : -1;
    }
    return a.appName.localeCompare(b.appName, undefined, { sensitivity: 'base' });
  });
}

function normalizeOpenUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed.replace(
      /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//,
      (_, scheme: string) => `${scheme.toLowerCase()}://`,
    );
  }
  if (/^(mailto|tel|sms|smsto|geo|market|intent):/i.test(trimmed)) {
    return trimmed.replace(/^([a-zA-Z]+):/, (_, scheme: string) => `${scheme.toLowerCase()}:`);
  }
  return `https://${trimmed}`;
}

function toNumberArg(value: unknown, fieldName: string, integerOnly = false): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.trim())
        : NaN;
  if (!Number.isFinite(num) || (integerOnly && !Number.isInteger(num))) {
    throw new Error(`${fieldName} must be ${integerOnly ? 'an integer' : 'a number'}.`);
  }
  return num;
}

function toBooleanArg(value: unknown, fieldName: string): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  throw new Error(`${fieldName} must be a boolean.`);
}

export const getInstalledAppsTool = {
  name: 'get_installed_apps',

  description:
    'Get installed Android applications that the AI is allowed to access. Filters out apps excluded by the user.',

  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Optional case-insensitive filter on app name or package name.',
      },
      includeNonLaunchable: {
        type: 'boolean',
        description: 'Include background system packages without a launcher icon (default false).',
      },
    },
    required: [],
  },

  async execute(args?: { query?: string; includeNonLaunchable?: boolean }) {
    const [apps, excluded] = await Promise.all([
      fetchAllInstalledApps(),
      loadExcludedApps(),
    ]);
    const excludedSet = new Set(excluded);
    const includeNonLaunchable =
      args?.includeNonLaunchable !== undefined
        ? toBooleanArg(args.includeNonLaunchable, 'includeNonLaunchable')
        : false;
    const q = typeof args?.query === 'string' ? args.query.trim().toLowerCase() : '';

    return apps
      .filter((app) => {
        if (excludedSet.has(app.packageName)) return false;
        if (!includeNonLaunchable && app.isLaunchable === false) return false;
        if (q) {
          return (
            app.appName.toLowerCase().includes(q) ||
            app.packageName.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .map((app) => ({
        appName: app.appName,
        packageName: app.packageName,
      }));
  },
};

export const openAppTool = {
  name: 'open_app',

  description: 'Open an installed Android application by its package name or app name.',

  parameters: {
    type: 'object',
    properties: {
      packageName: {
        type: 'string',
        description: 'Installed Android application package name (or exact app name).',
      },
    },
    required: ['packageName'],
  },

  async execute(args: { packageName?: string }) {
    const input = typeof args?.packageName === 'string' ? args.packageName.trim() : '';
    if (!input) {
      throw new Error('packageName is required.');
    }

    const excluded = await loadExcludedApps();
    const excludedSet = new Set(excluded);
    if (excludedSet.has(input)) {
      throw new Error(`Access denied: "${input}" is excluded from AI access.`);
    }

    const launcher = getNativeAppLauncher();
    try {
      return await launcher.openApp(input);
    } catch (err) {
      // Allow matching by exact appName when the model supplies a display name instead of packageName.
      const apps = await fetchAllInstalledApps();
      const needle = input.toLowerCase();
      const matched = apps.find(
        (app) => app.appName.toLowerCase() === needle && app.isLaunchable !== false,
      );
      if (!matched) {
        throw err;
      }
      if (excludedSet.has(matched.packageName)) {
        throw new Error(
          `Access denied: "${matched.appName}" (${matched.packageName}) is excluded from AI access.`,
        );
      }
      return await launcher.openApp(matched.packageName);
    }
  },
};

type NativeDeviceTools = {
  getDeviceInfo: () => Promise<Record<string, unknown>>;
  getBatteryStatus: () => Promise<Record<string, unknown>>;
  openUrl: (url: string) => Promise<string>;
};

function getDeviceTools(): NativeDeviceTools {
  if (Platform.OS !== "android") {
    throw new Error("DeviceTools are only available on Android devices.");
  }
  const mod = NativeModules.DeviceTools as NativeDeviceTools | undefined;
  if (!mod) {
    throw new Error(
      'DeviceTools native module is unavailable in this build. Rebuild the Android app with "npx expo run:android".',
    );
  }
  return mod;
}

const deviceTools = {
  getDeviceInfo: () => getDeviceTools().getDeviceInfo(),
  getBatteryStatus: () => getDeviceTools().getBatteryStatus(),
  openUrl: (url: string) => getDeviceTools().openUrl(url),
};

export const getDeviceInfoTool = {
  name: "get_device_info",

  description: "Get Android device information",

  parameters: {
    type: "object",
    properties: {},
    required: [],
  },

  async execute() {
    return await deviceTools.getDeviceInfo();
  },
};

export const getBatteryStatus = {
  name: "get_battery_status",

  description: "Get Android device battery status",

  parameters: {
    type: "object",
    properties: {},
    required: [],
  },

  async execute() {
    return await deviceTools.getBatteryStatus();
  },
};

export const openUrl = {
  name: "open_url",

  description: "Open a URL in the default browser",

  parameters: {
    type: "object",
    properties: {
      url: {
        type: "string",
        description: "The URL to open",
      },
    },
    required: ["url"],
  },

  async execute(args: { url?: string }) {
    const url = typeof args?.url === "string" ? normalizeOpenUrl(args.url) : "";
    if (!url) {
      throw new Error("url is required.");
    }
    return await deviceTools.openUrl(url);
  }
};

export const shareContentTool = {
  name: "share_content",
  description: "Share text or a URL using Android's share menu.",
  parameters: {
    type: "object",
    properties: {
      text: { type: "string" },
      url: { type: "string" },
      title: { type: "string" }
    },
    required: []
  },
  async execute(args: { text?: string; url?: string; title?: string }) {
    if (!args.text && !args.url) {
      throw new Error("Text or URL is required");
    }
    return deviceActions.shareContent(args.text, args.url, args.title);
  }
};

export const setAlarmTool = {
  name: "set_alarm",
  description: "Create an Android alarm at a specified 24-hour time.",
  parameters: {
    type: "object",
    properties: {
      hour: { type: "integer", minimum: 0, maximum: 23 },
      minute: { type: "integer", minimum: 0, maximum: 59 },
      message: { type: "string" }
    },
    required: ["hour", "minute"]
  },
  async execute(args: { hour: number; minute: number; message?: string }) {
    return deviceActions.setAlarm(
      toNumberArg(args?.hour, "hour", true),
      toNumberArg(args?.minute, "minute", true),
      args?.message,
    );
  }
};

export const setTimerTool = {
  name: "set_timer",
  description: "Create an Android countdown timer. Duration is in seconds.",
  parameters: {
    type: "object",
    properties: {
      seconds: { type: "integer", minimum: 1 },
      message: { type: "string" }
    },
    required: ["seconds"]
  },
  async execute(args: { seconds: number; message?: string }) {
    return deviceActions.setTimer(
      toNumberArg(args?.seconds, "seconds", true),
      args?.message,
    );
  }
};

export const setBrightnessTool = {
  name: "set_brightness",
  description: "Set screen brightness. Value ranges from 0 to 1.",
  parameters: {
    type: "object",
    properties: {
      brightness: { type: "number", minimum: 0, maximum: 1 }
    },
    required: ["brightness"]
  },
  async execute(args: { brightness: number }) {
    return deviceActions.setBrightness(toNumberArg(args?.brightness, "brightness"));
  }
};

export const setVolumeTool = {
  name: "set_volume",
  description: "Set media volume from 0 to 100 percent.",
  parameters: {
    type: "object",
    properties: {
      volume: { type: "integer", minimum: 0, maximum: 100 }
    },
    required: ["volume"]
  },
  async execute(args: { volume: number }) {
    return deviceActions.setVolume(toNumberArg(args?.volume, "volume", true));
  }
};

export const toggleFlashlightTool = {
  name: "toggle_flashlight",
  description: "Turn the Android flashlight on or off.",
  parameters: {
    type: "object",
    properties: {
      enabled: { type: "boolean" }
    },
    required: ["enabled"]
  },
  async execute(args: { enabled: boolean }) {
    return deviceActions.toggleFlashlight(toBooleanArg(args?.enabled, "enabled"));
  }
};

export const getAppInfoTool = {
  name: "get_app_info",
  description:
    "Get information about an installed Android application using its package name.",
  parameters: {
    type: "object",
    properties: {
      packageName: {
        type: "string",
        description: "Android package name, e.g. com.whatsapp",
      },
    },
    required: ["packageName"],
  },
  execute: async (args: { packageName: string }) => {
    const app = await getAppInfo(args.packageName);

    if (!app) {
      return {
        success: false,
        error: "Application not found",
      };
    }

    return {
      success: true,
      app,
    };
  },
};


export const checkAppInstalledTool = {
  name: "check_app_installed",
  description:
    "Check whether an Android application is installed using its package name.",
  parameters: {
    type: "object",
    properties: {
      packageName: {
        type: "string",
        description: "Android package name, e.g. com.whatsapp",
      },
    },
    required: ["packageName"],
  },
  execute: async (args: { packageName: string }) => {
    const installed = await checkAppInstalled(args.packageName);

    return {
      packageName: args.packageName,
      installed,
    };
  },
};

export const makePhoneCallTool = {
  name: "make_phone_call",
  description: "Place a phone call directly to a phone number.",
  parameters: {
    type: "object",
    properties: {
      number: {
        type: "string",
        description: "Phone number to dial",
      },
    },
    required: ["number"],
  },
  execute: async (args: { number: string }) => {
    return makePhoneCall(args.number);
  },
}

export const sendSmsTool = {
  name: "send_sms",
  description: "Send an SMS message directly to a phone number.",
  parameters: {
    type: "object",
    properties: {
      number: { type: "string" },
      message: { type: "string" },
    },
    required: ["number", "message"],
  },
  execute: async (args: {
    number: string;
    message: string;
  }) => {
    return sendSms(args.number, args.message);
  },
}

export const getContactsTool =  {
  name: "get_contacts",
  description: "Search the device contacts by name.",
  parameters: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Contact name to search",
      },
    },
    required: ["query"],
  },
  execute: async (args: { query?: string }) => {
    const query = typeof args?.query === "string" ? args.query.trim() : "";
    return getContacts(query);
  },
}

export const getContactInfoTool = {
  name: "get_contact_info",
  description: "Retrieve phone numbers and email addresses of a contact using their contact ID.",
  parameters: {
    type: "object",
    properties: {
      contactId: {
        type: "string",
        description: "Contact ID returned by get_contacts",
      },
    },
    required: ["contactId"],
  },
  execute: async (args: { contactId: string }) => {
    return getContactInfo(args.contactId);
  },
}

export const shareContactTool = {
  name: "share_contact",
  description: "Open Android share sheet to share contact details.",
  parameters: {
    type: "object",
    properties: {
      name: { type: "string" },
      details: {
        type: "string",
        description: "Contact information to share",
      },
    },
    required: ["name", "details"],
  },
  execute: async (args: {
    name: string;
    details: string;
  }) => {
    return shareContact(
      args.name,
      args.details
    );
  },
}

export const sendEmailTool = {
  name: "send_email",
  description: "Open the email composer with recipient, subject and body.",
  parameters: {
    type: "object",
    properties: {
      recipient: { type: "string" },
      subject: { type: "string" },
      body: { type: "string" },
    },
    required: ["recipient", "subject", "body"],
  },
  execute: async (args: {
    recipient: string;
    subject: string;
    body: string;
  }) => {
    return sendEmail(
      args.recipient,
      args.subject,
      args.body
    );
  },
}

export const getNotificationTools = {
  name: "get_notifications",
  description:
    "Read currently active notifications from apps on the device. Requires explicitly enabled notification listener access.",
  parameters: {
    type: "object",
    properties: {},
    required: [],
  },
  execute: async () => {
    return getNotifications();
  },
}

export const dismissNotificationTool = {
  name: "dismiss_notification",
  description:
    "Dismiss an accessible notification using its notification key.",
  parameters: {
    type: "object",
    properties: {
      key: {
        type: "string",
        description: "Notification key returned by get_notifications",
      },
    },
    required: ["key"],
  },
  execute: async (args: { key: string }) => {
    return dismissNotification(args.key);
  },
}

export const createNotificationTool = {
  name: "create_notification",
  description:
    "Create a local Android notification for the user.",
  parameters: {
    type: "object",
    properties: {
      title: { type: "string" },
      message: { type: "string" },
    },
    required: ["title", "message"],
  },
  execute: async (args: {
    title: string;
    message: string;
  }) => {
    return createNotification(
      args.title,
      args.message
    );
  },
}

export const getNotificationHistoryTool = {
  name: "get_notification_history",
  description:
    "Retrieve notifications previously created by Edith.",
  parameters: {
    type: "object",
    properties: {},
    required: [],
  },
  execute: async () => {
    return getNotificationHistory();
  },
}

export const getCalendarEventsTool = {
  name: "get_calendar_events",
  description:
    "Retrieve calendar events between a start and end timestamp.",
  parameters: {
    type: "object",
    properties: {
      startTime: {
        type: "number",
        description: "Start time in Unix milliseconds",
      },
      endTime: {
        type: "number",
        description: "End time in Unix milliseconds",
      },
    },
    required: ["startTime", "endTime"],
  },
  execute: async (args: {
    startTime: number;
    endTime: number;
  }) => {
    return getCalendarEvents(
      toNumberArg(args?.startTime, "startTime"),
      toNumberArg(args?.endTime, "endTime")
    );
  },
}

export const createCalendarEventTool = {
  name: "create_calendar_event",
  description:
    "Create an event in the user's Android calendar.",
  parameters: {
    type: "object",
    properties: {
      title: { type: "string" },
      description: { type: "string" },
      location: { type: "string" },
      startTime: {
        type: "number",
        description: "Start time in Unix milliseconds",
      },
      endTime: {
        type: "number",
        description: "End time in Unix milliseconds",
      },
    },
    required: [
      "title",
      "startTime",
      "endTime",
    ],
  },
  execute: async (args: {
    title: string;
    description?: string;
    location?: string;
    startTime: number;
    endTime: number;
  }) => {
    return createCalendarEvent(
      args.title,
      typeof args?.description === "string" ? args.description : "",
      typeof args?.location === "string" ? args.location : "",
      toNumberArg(args?.startTime, "startTime"),
      toNumberArg(args?.endTime, "endTime")
    );
  },
}

export const createReminderTool = {
  name: "create_reminder",
  description:
    "Schedule a local notification reminder at a future timestamp.",
  parameters: {
    type: "object",
    properties: {
      title: { type: "string" },
      message: { type: "string" },
      triggerAt: {
        type: "number",
        description: "Reminder time in Unix milliseconds",
      },
    },
    required: ["title", "triggerAt"],
  },
  execute: async (args: {
    title: string;
    message?: string;
    triggerAt: number;
  }) => {
    return createReminder(
      args.title,
      typeof args?.message === "string" && args.message.trim()
        ? args.message
        : args.title,
      toNumberArg(args?.triggerAt, "triggerAt")
    );
  },
}

export const getUpcomingEventsTool = {
  name: "get_upcoming_events",
  description:
    "Retrieve upcoming events from the user's Android calendars.",
  parameters: {
    type: "object",
    properties: {
      limit: {
        type: "number",
        description: "Maximum number of events to retrieve",
      },
    },
    required: [],
  },
  execute: async (args?: { limit?: number }) => {
    const limit =
      args?.limit !== undefined
        ? toNumberArg(args.limit, "limit", true)
        : 10;
    return getUpcomingEvents(limit);
  },
}

export const pickFileTool = {
  name: "pick_file",
  description: "Open the device file picker and let the user select a PDF, DOCX, XLSX, CSV or TXT file.",
  parameters: {
    type: "object",
    properties: {},
    required: [],
  },
  execute: async () => {
    return pickFile();
  },
}

export const getFileInfoTool =  {
  name: "get_file_info",
  description: "Get file name, extension and size.",
  parameters: {
    type: "object",
    properties: {
      uri: { type: "string" },
    },
    required: ["uri"],
  },
  execute: async (args: { uri: string }) => {
    return getFileInfo(args.uri);
  },
}

export const readPdfTool = {
  name: "read_pdf",
  description: "Extract readable text from a PDF document.",
  parameters: {
    type: "object",
    properties: {
      uri: { type: "string" },
    },
    required: ["uri"],
  },
  execute: async (args: { uri: string }) => {
    return readPdf(args.uri);
  },
}

export const readDocxTool =  {
  name: "read_docx",
  description: "Extract paragraphs and tables from a Word document.",
  parameters: {
    type: "object",
    properties: {
      uri: { type: "string" },
    },
    required: ["uri"],
  },
  execute: async (args: { uri: string }) => {
    return readDocx(args.uri);
  },
}

export const readXlsxTool =  {
  name: "read_xlsx",
  description: "Extract worksheets and cell values from an Excel workbook.",
  parameters: {
    type: "object",
    properties: {
      uri: { type: "string" },
    },
    required: ["uri"],
  },
  execute: async (args: { uri: string }) => {
    return readXlsx(args.uri);
  },
}

export const readCsvTool =  {
  name: "read_csv",
  description: "Read CSV file contents.",
  parameters: {
    type: "object",
    properties: {
      uri: { type: "string" },
    },
    required: ["uri"],
  },
  execute: async (args: { uri: string }) => {
    return readCsv(args.uri);
  },
}

export const readTxtTool =   {
  name: "read_txt",
  description: "Read plain text files.",
  parameters: {
    type: "object",
    properties: {
      uri: { type: "string" },
    },
    required: ["uri"],
  },
  execute: async (args: { uri: string }) => {
    return readTxt(args.uri);
  },
}

export const searchFileContentTool =  {
  name: "search_file_content",
  description: "Search for a phrase inside a selected document.",
  parameters: {
    type: "object",
    properties: {
      uri: { type: "string" },
      query: { type: "string" },
    },
    required: ["uri", "query"],
  },
  execute: async (args: {
    uri: string;
    query: string;
  }) => {
    return searchFileContent(
      args.uri,
      args.query
    );
  },
}