import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

export type RecentModelEntry = {
  id: string;
  name: string;
  uri: string;
  size?: number | null;
  summary?: string | null;
  contextTokens?: number | null;
  thinkTokens?: number | null;
  lastUsedAt: number;
};

const RECENT_MODELS_FILENAME = 'edith-recent-models.json';
const WEB_RECENT_MODELS_KEY = 'edith_recent_models_v1';

function getRecentModelsFile(): File {
  return new File(Paths.document, RECENT_MODELS_FILENAME);
}

function parseRecentModelsJson(raw: string): RecentModelEntry[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    const models: RecentModelEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      const id = typeof record.id === 'string' ? record.id : null;
      const name = typeof record.name === 'string' ? record.name : null;
      const uri = typeof record.uri === 'string' ? record.uri : null;
      const size = typeof record.size === 'number' ? record.size : null;
      const summary = typeof record.summary === 'string' ? record.summary : null;
      const contextTokens =
        typeof record.contextTokens === 'number' &&
        Number.isFinite(record.contextTokens) &&
        record.contextTokens > 0
          ? Math.round(record.contextTokens)
          : null;
      const thinkTokens =
        typeof record.thinkTokens === 'number' &&
        Number.isFinite(record.thinkTokens) &&
        record.thinkTokens >= 0
          ? Math.round(record.thinkTokens)
          : null;
      const lastUsedAt =
        typeof record.lastUsedAt === 'number' ? record.lastUsedAt : Date.now();
      if (!id || !name || !uri) continue;
      models.push({
        id,
        name,
        uri,
        size,
        summary,
        contextTokens,
        thinkTokens,
        lastUsedAt,
      });
    }

    return models.sort((a, b) => b.lastUsedAt - a.lastUsedAt);
  } catch {
    return [];
  }
}

export async function loadRecentModels(): Promise<RecentModelEntry[]> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(WEB_RECENT_MODELS_KEY);
      return raw ? parseRecentModelsJson(raw) : [];
    }

    const file = getRecentModelsFile();
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    return parseRecentModelsJson(raw);
  } catch (err) {
    console.warn('Failed to load recent models:', err);
    return [];
  }
}

export async function saveRecentModels(models: RecentModelEntry[]): Promise<void> {
  try {
    const payload = JSON.stringify(models);
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(WEB_RECENT_MODELS_KEY, payload);
      return;
    }

    const file = getRecentModelsFile();
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    await file.write(payload);
  } catch (err) {
    console.warn('Failed to save recent models:', err);
  }
}
