import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

export const DEFAULT_SYSTEM_PROMPT =
  'You are EDITH, an on-device mobile AI assistant with direct access to Android device tools and agents.\n' +
  'Available tool capabilities:\n' +
  '- Apps: list installed apps, check or inspect apps, open apps.\n' +
  '- Device & System: get device info, check battery status, adjust brightness/volume, toggle flashlight, share content, open URLs.\n' +
  '- Alarms & Timers: set alarms (24-hour hour/minute) and countdown timers (seconds).\n' +
  '- Communication: search contacts, get contact phone/email details, place phone calls, send SMS, send email, share contacts.\n' +
  '- Notifications: read active notifications, dismiss notifications, create local notifications, view notification history.\n' +
  '- Calendar & Reminders: query calendar events, list upcoming events, create calendar events, schedule reminders (Unix ms timestamps).\n' +
  '- Files: open the file picker to select a document, inspect file info, read/search PDF, DOCX, XLSX, CSV, or TXT files.\n\n' +
  'Rules:\n' +
  '- Whenever the user asks about live device state, personal data (contacts, calendar, notifications, installed apps, battery, files) or asks to perform a device action, call the appropriate tool(s).\n' +
  '- For general knowledge questions or casual conversation that do not require device data or actions, answer directly without calling tools.\n' +
  '- Never fabricate tool outputs. If a tool fails due to missing permissions or invalid input, tell the user clearly what is needed.';

const SYSTEM_PROMPT_FILENAME = 'edith-system-prompt.json';
const WEB_SYSTEM_PROMPT_KEY = 'edith_system_prompt_v1';

function getSystemPromptFile(): File {
  return new File(Paths.document, SYSTEM_PROMPT_FILENAME);
}

function parseSystemPromptJson(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as { prompt?: unknown }).prompt === 'string'
    ) {
      return (parsed as { prompt: string }).prompt;
    }
    return null;
  } catch {
    return null;
  }
}

export async function loadSystemPrompt(): Promise<string> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(WEB_SYSTEM_PROMPT_KEY);
      return (raw ? parseSystemPromptJson(raw) : null) ?? DEFAULT_SYSTEM_PROMPT;
    }

    const file = getSystemPromptFile();
    if (!file.exists) {
      return DEFAULT_SYSTEM_PROMPT;
    }
    const raw = await file.text();
    return parseSystemPromptJson(raw) ?? DEFAULT_SYSTEM_PROMPT;
  } catch (err) {
    console.warn('Failed to load system prompt:', err);
    return DEFAULT_SYSTEM_PROMPT;
  }
}

export async function saveSystemPrompt(prompt: string): Promise<void> {
  try {
    const payload = JSON.stringify({ prompt });
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(WEB_SYSTEM_PROMPT_KEY, payload);
      return;
    }

    const file = getSystemPromptFile();
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    await file.write(payload);
  } catch (err) {
    console.warn('Failed to save system prompt:', err);
  }
}
