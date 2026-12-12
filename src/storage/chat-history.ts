import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import type { ToolCallRecord } from '@/agent/tools/types';
import type { ChatMessage } from '@/components/chat-message-list';

export type ChatSession = {
  id: string;
  title: string;
  modelName: string | null;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
};

const HISTORY_FILENAME = 'edith-chat-history.json';
const WEB_STORAGE_KEY = 'edith_chat_history_v1';

function getHistoryFile(): File {
  return new File(Paths.document, HISTORY_FILENAME);
}

function normalizeToolCalls(raw: unknown): ToolCallRecord[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ToolCallRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id : null;
    const name = typeof rec.name === 'string' ? rec.name : null;
    const input = typeof rec.input === 'string' ? rec.input : '';
    const output = typeof rec.output === 'string' ? rec.output : '';
    if (!id || !name) continue;
    out.push({
      id,
      name,
      input,
      output,
      ...(typeof rec.isError === 'boolean' ? { isError: rec.isError } : {}),
      ...(typeof rec.durationMs === 'number' && Number.isFinite(rec.durationMs)
        ? { durationMs: rec.durationMs }
        : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

function normalizeMessages(rawMessages: unknown): ChatMessage[] {
  if (!Array.isArray(rawMessages)) return [];

  const out: ChatMessage[] = [];
  for (const item of rawMessages) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : null;
    const role = record.role === 'user' || record.role === 'assistant' ? record.role : null;
    const content = typeof record.content === 'string' ? record.content : '';
    const thinking = typeof record.thinking === 'string' ? record.thinking : undefined;
    const tokensPerSecond =
      typeof record.tokensPerSecond === 'number' &&
      Number.isFinite(record.tokensPerSecond) &&
      record.tokensPerSecond > 0
        ? record.tokensPerSecond
        : undefined;
    const toolCalls = normalizeToolCalls(record.toolCalls);
    if (!id || !role) continue;

    out.push({
      id,
      role,
      content,
      ...(thinking !== undefined ? { thinking } : {}),
      ...(tokensPerSecond !== undefined ? { tokensPerSecond } : {}),
      ...(toolCalls !== undefined ? { toolCalls } : {}),
      // Any persisted incomplete message is settled when reloaded from disk.
      phase: 'done',
    });
  }
  return out;
}

function parseSessionsJson(raw: string): ChatSession[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    const sessions: ChatSession[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      const id = typeof record.id === 'string' ? record.id : null;
      const title = typeof record.title === 'string' ? record.title : 'Untitled Chat';
      const modelName = typeof record.modelName === 'string' ? record.modelName : null;
      const createdAt = typeof record.createdAt === 'number' ? record.createdAt : Date.now();
      const updatedAt = typeof record.updatedAt === 'number' ? record.updatedAt : createdAt;
      const messages = normalizeMessages(record.messages);
      if (!id || messages.length === 0) continue;

      sessions.push({
        id,
        title,
        modelName,
        createdAt,
        updatedAt,
        messages,
      });
    }

    return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function buildSessionTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find((msg) => msg.role === 'user' && msg.content.trim().length > 0);
  if (!firstUser) return 'Untitled Chat';
  const collapsed = firstUser.content.replace(/\s+/g, ' ').trim();
  return collapsed.length > 52 ? `${collapsed.slice(0, 52)}...` : collapsed;
}

export async function loadChatSessions(): Promise<ChatSession[]> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(WEB_STORAGE_KEY);
      return raw ? parseSessionsJson(raw) : [];
    }

    const file = getHistoryFile();
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    return parseSessionsJson(raw);
  } catch (err) {
    console.warn('Failed to load chat history:', err);
    return [];
  }
}

export async function saveChatSessions(sessions: ChatSession[]): Promise<void> {
  try {
    const payload = JSON.stringify(sessions);

    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(WEB_STORAGE_KEY, payload);
      return;
    }

    const file = getHistoryFile();
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    await file.write(payload);
  } catch (err) {
    console.warn('Failed to save chat history:', err);
  }
}
