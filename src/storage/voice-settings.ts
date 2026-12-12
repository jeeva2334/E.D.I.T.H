import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { isVoiceId, type VoiceId } from '@/tts/voices';

export const DEFAULT_VOICE_ID: VoiceId = 'F1';

const VOICE_SETTINGS_FILENAME = 'edith-voice-settings.json';
const WEB_VOICE_SETTINGS_KEY = 'edith_voice_settings_v1';

function getVoiceSettingsFile(): File {
  return new File(Paths.document, VOICE_SETTINGS_FILENAME);
}

function parseVoiceSettingsJson(raw: string): VoiceId | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      isVoiceId((parsed as { selectedVoice?: unknown }).selectedVoice)
    ) {
      return (parsed as { selectedVoice: VoiceId }).selectedVoice;
    }
    return null;
  } catch {
    return null;
  }
}

export async function loadSelectedVoice(): Promise<VoiceId> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(WEB_VOICE_SETTINGS_KEY);
      return (raw ? parseVoiceSettingsJson(raw) : null) ?? DEFAULT_VOICE_ID;
    }

    const file = getVoiceSettingsFile();
    if (!file.exists) {
      return DEFAULT_VOICE_ID;
    }
    const raw = await file.text();
    return parseVoiceSettingsJson(raw) ?? DEFAULT_VOICE_ID;
  } catch (err) {
    console.warn('Failed to load voice settings:', err);
    return DEFAULT_VOICE_ID;
  }
}

export async function saveSelectedVoice(voice: VoiceId): Promise<void> {
  try {
    const payload = JSON.stringify({ selectedVoice: voice });
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(WEB_VOICE_SETTINGS_KEY, payload);
      return;
    }

    const file = getVoiceSettingsFile();
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    await file.write(payload);
  } catch (err) {
    console.warn('Failed to save voice settings:', err);
  }
}
