import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const EXCLUDED_APPS_FILENAME = 'edith-excluded-apps.json';
const WEB_EXCLUDED_APPS_KEY = 'edith_excluded_apps_v1';

function getExcludedAppsFile(): File {
  return new File(Paths.document, EXCLUDED_APPS_FILENAME);
}

function parseExcludedAppsJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string') {
        const trimmed = item.trim();
        if (trimmed) seen.add(trimmed);
      }
    }
    return Array.from(seen);
  } catch {
    return [];
  }
}

export async function loadExcludedApps(): Promise<string[]> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(WEB_EXCLUDED_APPS_KEY);
      return raw ? parseExcludedAppsJson(raw) : [];
    }

    const file = getExcludedAppsFile();
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    return parseExcludedAppsJson(raw);
  } catch (err) {
    console.warn('Failed to load excluded apps:', err);
    return [];
  }
}

export async function saveExcludedApps(packageNames: string[]): Promise<void> {
  try {
    const unique = Array.from(new Set(packageNames.map((p) => p.trim()).filter(Boolean)));
    const payload = JSON.stringify(unique);

    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(WEB_EXCLUDED_APPS_KEY, payload);
      return;
    }

    const file = getExcludedAppsFile();
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    await file.write(payload);
  } catch (err) {
    console.warn('Failed to save excluded apps:', err);
  }
}
