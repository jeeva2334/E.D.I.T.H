import * as DocumentPicker from 'expo-document-picker';
import {
  initLlama,
  loadLlamaModelInfo,
  type LlamaContext,
  type RNLlamaOAICompatibleMessage,
} from 'llama.rn';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { NativeModules, Platform } from 'react-native';

import { Agent, type AgentMessage } from '@/agent/core/agent';
import { registry } from '@/agent/core/tools';
import { mcpManager } from '@/agent/mcp/manager';
import type { AssistantPhase, ChatMessage } from '@/components/chat-message-list';
import { VoiceContext } from '@/context/voice';
import {
  buildSessionTitle,
  loadChatSessions,
  saveChatSessions,
  type ChatSession,
} from '@/storage/chat-history';
import {
  loadRecentModels,
  saveRecentModels,
  type RecentModelEntry,
} from '@/storage/recent-models';
import {
  DEFAULT_SYSTEM_PROMPT,
  loadSystemPrompt,
  saveSystemPrompt,
} from '@/storage/system-prompt';

const STOP_WORDS = [
  '</s>',
  '<|end|>',
  '<|eot_id|>',
  '<|eot|>',
  '<|end_of_text|>',
  '<|im_end|>',
  '<|EOT|>',
  '<|END_OF_TURN_TOKEN|>',
  '<|end_of_turn|>',
  '<end_of_turn>',
  '<turn|>',
  '<|endoftext|>',
];

const HYBRID_OR_RECURRENT_ARCHS = new Set([
  'mamba',
  'mamba2',
  'rwkv6',
  'rwkv6qwen2',
  'rwkv7',
  'arwkv7',
  'jamba',
  'barbet',
  'falcon-h1',
  'plamo2',
  'granitehybrid',
  'lfm2',
  'lfm2moe',
  'lfm3',
  'zaya1',
  'nemotron_h',
  'nemotron_h_moe',
  'metis16',
  'qwen3next',
  'kimi-linear',
  'bailingmoe3',
  'qwen35',
  'qwen35moe',
  'clover_moe',
  'qwen4exp',
  'deepseek4',
  'deepseek41',
  'minimax-01',
]);

const DEFAULT_MAX_THINK_TOKENS = 1792;
const MIN_CONTEXT_TOKENS = 512;
const DEFAULT_CONTEXT_TOKENS = 4096;
const EMPTY_RESPONSE_PLACEHOLDER = '*(Empty response)*';
const ERROR_RESPONSE_PREFIX = '**Error:**';
const MIN_REPLY_RESERVE_TOKENS = 256;

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  }
  if (typeof value === 'string') {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
  }
  return null;
}

function extractModelMaxContext(
  metadata: Record<string, unknown> | undefined,
  fallback = DEFAULT_CONTEXT_TOKENS,
): number {
  if (!metadata) return fallback;
  const arch =
    typeof metadata['general.architecture'] === 'string'
      ? metadata['general.architecture']
      : null;
  if (arch) {
    const parsed = parsePositiveInt(metadata[`${arch}.context_length`]);
    if (parsed !== null) {
      return parsed;
    }
  }
  for (const [key, value] of Object.entries(metadata)) {
    if (key.endsWith('.context_length')) {
      const parsed = parsePositiveInt(value);
      if (parsed !== null) {
        return parsed;
      }
    }
  }
  return fallback;
}

function stripAllReasoningTags(text: string, isComplete = false): string {
  let cleaned = text
    .replace(/<\/?(?:think|thought)>/gi, '')
    .replace(/\[\/?THINK\]/g, '')
    .replace(/<\|channel>thought\s*/gi, '')
    .replace(/<channel\|>/gi, '');

  if (!isComplete) {
    // Hide partial trailing tag fragments while streaming tokens.
    cleaned = cleaned
      .replace(/<\/?(?:t(?:h(?:i(?:n(?:k)?)?|o(?:u(?:g(?:h(?:t)?)?)?)?)?)?)?$/i, '')
      .replace(/<(?:\|(?:c(?:h(?:a(?:n(?:n(?:e(?:l(?:>(?:t(?:h(?:o(?:u(?:g(?:h(?:t)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?$/i, '')
      .replace(/<c(?:h(?:a(?:n(?:n(?:e(?:l(?:\|)?)?)?)?)?)?)?$/i, '')
      .replace(/\[(?:\/?(?:T(?:H(?:I(?:N(?:K)?)?)?)?)?)?$/, '');
  }

  return cleaned.trim();
}

type TagPair = {
  open: RegExp;
  close: RegExp;
};

const THINK_TAG_PAIRS: TagPair[] = [
  { open: /<think>/i, close: /<\/think>/i },
  { open: /<thought>/i, close: /<\/thought>/i },
  { open: /\[THINK\]/, close: /\[\/THINK\]/ },
  { open: /<\|channel>thought/i, close: /<channel\|>/i },
];

function appendUniqueThinking(current: string, addition: string): string {
  if (!addition) return current;
  if (current && current.includes(addition)) return current;
  return [current, addition].filter(Boolean).join('\n\n');
}

function findEarliestTagMatch(text: string): {
  pair: TagPair;
  openMatch: RegExpExecArray | null;
  closeMatch: RegExpExecArray | null;
  index: number;
  kind: 'open' | 'close';
} | null {
  let earliest: {
    pair: TagPair;
    openMatch: RegExpExecArray | null;
    closeMatch: RegExpExecArray | null;
    index: number;
    kind: 'open' | 'close';
  } | null = null;

  for (const pair of THINK_TAG_PAIRS) {
    const openMatch = pair.open.exec(text);
    const closeMatch = pair.close.exec(text);

    if (closeMatch && (!openMatch || closeMatch.index < openMatch.index)) {
      if (!earliest || closeMatch.index < earliest.index) {
        earliest = {
          pair,
          openMatch,
          closeMatch,
          index: closeMatch.index,
          kind: 'close',
        };
      }
      continue;
    }

    if (openMatch) {
      if (!earliest || openMatch.index < earliest.index) {
        earliest = {
          pair,
          openMatch,
          closeMatch,
          index: openMatch.index,
          kind: 'open',
        };
      }
    }
  }

  return earliest;
}

function parseReasoningAndAnswer(params: {
  rawContent: string;
  rawReasoning?: string;
  isComplete?: boolean;
}): {
  thinking: string;
  answer: string;
  phase: AssistantPhase;
} {
  const { rawContent, rawReasoning = '', isComplete = false } = params;
  let thinking = stripAllReasoningTags(rawReasoning, isComplete);
  let workingContent = rawContent;
  let insideThink = false;
  const answerParts: string[] = [];

  while (workingContent.length > 0) {
    const match = findEarliestTagMatch(workingContent);
    if (!match) {
      answerParts.push(workingContent);
      break;
    }

    if (match.kind === 'close' && match.closeMatch) {
      // Closing tag appeared before any opening tag (e.g. generation_prompt opened thinking).
      const beforeClose = workingContent.slice(0, match.closeMatch.index);
      const afterClose = workingContent.slice(
        match.closeMatch.index + match.closeMatch[0].length,
      );
      thinking = appendUniqueThinking(
        thinking,
        stripAllReasoningTags(beforeClose, isComplete),
      );
      workingContent = afterClose;
      continue;
    }

    if (match.openMatch) {
      const beforeOpen = workingContent.slice(0, match.openMatch.index);
      if (beforeOpen) {
        answerParts.push(beforeOpen);
      }

      const afterOpen = workingContent.slice(
        match.openMatch.index + match.openMatch[0].length,
      );
      const closeAfterOpen = match.pair.close.exec(afterOpen);

      if (closeAfterOpen) {
        const innerThink = afterOpen.slice(0, closeAfterOpen.index);
        thinking = appendUniqueThinking(
          thinking,
          stripAllReasoningTags(innerThink, isComplete),
        );
        workingContent = afterOpen.slice(
          closeAfterOpen.index + closeAfterOpen[0].length,
        );
        continue;
      }

      insideThink = true;
      thinking = appendUniqueThinking(
        thinking,
        stripAllReasoningTags(afterOpen, isComplete),
      );
      workingContent = '';
      break;
    }

    break;
  }

  let answer = stripAllReasoningTags(answerParts.join(' '), isComplete);

  // Never repeat the thinking block inside the visible response box.
  if (thinking && answer) {
    if (answer === thinking) {
      answer = '';
    } else if (answer.startsWith(thinking)) {
      answer = answer.slice(thinking.length).trim();
    }
  }

  let phase: AssistantPhase;
  if (isComplete) {
    phase = 'done';
  } else if (insideThink || (thinking.length > 0 && answer.length === 0)) {
    phase = 'thinking';
  } else if (answer.length > 0) {
    phase = 'streaming';
  } else {
    phase = 'thinking';
  }

  return { thinking, answer, phase };
}

function isUsableAssistantHistoryMessage(msg: ChatMessage): boolean {
  if (msg.role !== 'assistant') return false;
  if (msg.phase && msg.phase !== 'done') return false;
  const trimmed = msg.content.trim();
  if (!trimmed) return false;
  if (trimmed === EMPTY_RESPONSE_PLACEHOLDER) return false;
  if (trimmed.startsWith(ERROR_RESPONSE_PREFIX)) return false;
  return true;
}

/**
 * Builds strictly alternating user/assistant turns and omits failed or
 * empty-response exchanges so chat templates never see consecutive user turns
 * or error placeholders.
 */
function buildChatHistory(
  messages: ChatMessage[],
  nextUserPrompt: string,
): RNLlamaOAICompatibleMessage[] {
  const history: RNLlamaOAICompatibleMessage[] = [];
  let pendingUser: string | null = null;

  for (const msg of messages) {
    if (msg.role === 'user') {
      const userText = msg.content.trim();
      if (userText) {
        pendingUser = userText;
      }
      continue;
    }

    if (pendingUser && isUsableAssistantHistoryMessage(msg)) {
      history.push({ role: 'user', content: pendingUser });
      history.push({ role: 'assistant', content: msg.content.trim() });
      pendingUser = null;
    } else if (msg.role === 'assistant') {
      // Drop unpaired/failed user turn so roles stay strictly alternating.
      pendingUser = null;
    }
  }

  history.push({ role: 'user', content: nextUserPrompt });
  return history;
}

function buildAgentSystemPrompt(basePrompt: string, includeClockContext: boolean): string {
  const trimmed = basePrompt.trim() || DEFAULT_SYSTEM_PROMPT;
  if (!includeClockContext) {
    return trimmed;
  }
  const now = new Date();
  return `${trimmed}\n\nCurrent local date/time: ${now.toString()} (Unix ms: ${now.getTime()}).`;
}

function supportsNativeTools(context: LlamaContext): boolean {
  const jinja = context.model?.chatTemplates?.jinja;
  if (!jinja) return false;
  if (jinja.toolUse) {
    return jinja.toolUseCaps
      ? jinja.toolUseCaps.tools && jinja.toolUseCaps.toolCalls
      : true;
  }
  return Boolean(jinja.default && jinja.defaultCaps?.tools && jinja.defaultCaps?.toolCalls);
}

function supportsSystemRole(context: LlamaContext): boolean {
  const jinja = context.model?.chatTemplates?.jinja;
  if (!jinja) return true;
  if (jinja.toolUse && jinja.toolUseCaps) {
    return jinja.toolUseCaps.systemRole;
  }
  if (jinja.default && jinja.defaultCaps) {
    return jinja.defaultCaps.systemRole;
  }
  return true;
}

async function trimHistoryToContext(
  context: LlamaContext,
  history: AgentMessage[],
  activeCtxTokens: number,
  enableThinking: boolean,
  tools?: object,
): Promise<{ history: AgentMessage[]; promptTokens: number | null }> {
  const formatOptions = {
    ...(tools ? { tools } : {}),
    enable_thinking: enableThinking,
    reasoning_format: 'auto' as const,
    chat_template_kwargs: {
      enable_thinking: enableThinking,
    },
  };

  if (history.length <= 1) {
    try {
      const formatted = await context.getFormattedChat(history, undefined, formatOptions);
      if (formatted.prompt) {
        const { tokens } = await context.tokenize(formatted.prompt);
        return { history, promptTokens: tokens.length };
      }
    } catch {
      // Ignore best-effort count failure.
    }
    return { history, promptTokens: null };
  }

  const trimmed = [...history];
  const replyReserve = Math.max(
    MIN_REPLY_RESERVE_TOKENS,
    Math.min(1024, Math.floor(activeCtxTokens * 0.25)),
  );
  const maxPromptTokens = Math.max(256, activeCtxTokens - replyReserve);
  let lastTokenCount: number | null = null;

  while (trimmed.length > 1) {
    try {
      const formatted = await context.getFormattedChat(trimmed, undefined, formatOptions);
      if (!formatted.prompt) break;
      const { tokens } = await context.tokenize(formatted.prompt);
      lastTokenCount = tokens.length;
      if (tokens.length <= maxPromptTokens) break;
    } catch {
      break;
    }

    const startOffset = trimmed[0]?.role === 'system' ? 1 : 0;
    let lastUserIdx = -1;
    for (let i = trimmed.length - 1; i >= startOffset; i -= 1) {
      if (trimmed[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx <= startOffset) {
      break;
    }

    // Remove the oldest historical user turn and its paired assistant/tool turns,
    // preserving any leading system message and the active user turn.
    let removeEnd = startOffset + 1;
    while (removeEnd < lastUserIdx && trimmed[removeEnd].role !== 'user') {
      removeEnd += 1;
    }
    trimmed.splice(startOffset, removeEnd - startOffset);
    lastTokenCount = null;
  }

  return { history: trimmed, promptTokens: lastTokenCount };
}

function formatModelNameFromPath(modelPath: string | null): string | null {
  if (!modelPath) return null;
  const clean = modelPath.split('?')[0];
  const segment = clean.split('/').pop() || clean.split('\\').pop() || '';
  if (!segment) return null;
  return decodeURIComponent(segment).replace(/\.gguf$/i, '');
}

function isGgufAsset(asset: DocumentPicker.DocumentPickerAsset): boolean {
  const nameOrUri = (asset.name || asset.uri).split('?')[0];
  return nameOrUri.toLowerCase().endsWith('.gguf');
}

const GGUF_FILE_TYPE_NAMES: Record<number, string> = {
  0: 'F32',
  1: 'F16',
  2: 'Q4_0',
  3: 'Q4_1',
  7: 'Q8_0',
  8: 'Q5_0',
  9: 'Q5_1',
  10: 'Q2_K',
  11: 'Q3_K_S',
  12: 'Q3_K_M',
  13: 'Q3_K_L',
  14: 'Q4_K_S',
  15: 'Q4_K_M',
  16: 'Q5_K_S',
  17: 'Q5_K_M',
  18: 'Q6_K',
  19: 'IQ2_XXS',
  20: 'IQ2_XS',
  21: 'Q2_K_S',
  22: 'IQ3_XS',
  23: 'IQ3_XXS',
  24: 'IQ1_S',
  25: 'IQ4_NL',
  26: 'IQ3_S',
  27: 'IQ3_M',
  28: 'IQ2_S',
  29: 'IQ2_M',
  30: 'IQ4_XS',
  31: 'IQ1_M',
  32: 'BF16',
  36: 'TQ1_0',
  37: 'TQ2_0',
  38: 'MXFP4_MOE',
  39: 'NVFP4',
  40: 'Q1_0',
  41: 'Q2_0',
  42: 'F8_E4M3',
};

function formatMetaScalar(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  return null;
}

function buildGgufInspectInfo(params: {
  modelPath: string;
  fileInfo: Record<string, unknown> | null;
  loadedContext: LlamaContext | null;
  fileSize?: number | null;
  fallbackName?: string | null;
}): GgufInspectInfo {
  const { modelPath, fileInfo, loadedContext, fileSize = null, fallbackName = null } = params;
  const loadedMeta =
    (loadedContext?.model?.metadata as Record<string, unknown> | undefined) ?? {};
  const merged: Record<string, unknown> = {
    ...loadedMeta,
    ...(fileInfo ?? {}),
  };

  const arch =
    typeof merged['general.architecture'] === 'string'
      ? merged['general.architecture']
      : null;
  const gName =
    (typeof merged['general.name'] === 'string' && merged['general.name']) ||
    fallbackName ||
    formatModelNameFromPath(modelPath) ||
    'GGUF Model';

  const fileTypeNum = parsePositiveInt(merged['general.file_type']);
  const quantization =
    (fileTypeNum !== null ? GGUF_FILE_TYPE_NAMES[fileTypeNum] : null) ??
    (typeof merged['general.quantization_version'] === 'string'
      ? `v${merged['general.quantization_version']}`
      : null);

  const archInt = (suffix: string): number | null =>
    arch ? parsePositiveInt(merged[`${arch}.${suffix}`]) : null;

  const contextLength = extractModelMaxContext(merged, 0) || null;
  const embeddingLength =
    archInt('embedding_length') ??
    (typeof loadedContext?.model?.nEmbd === 'number' && loadedContext.model.nEmbd > 0
      ? loadedContext.model.nEmbd
      : null);
  const blockCount = archInt('block_count');
  const headCount = archInt('attention.head_count');
  const kvHeadCount = archInt('attention.head_count_kv');
  const vocabSize =
    parsePositiveInt(merged['tokenizer.ggml.tokens.length']) ??
    parsePositiveInt(merged['tokenizer.ggml.vocab_size']) ??
    archInt('vocab_size');

  const parameters =
    typeof loadedContext?.model?.nParams === 'number' && loadedContext.model.nParams > 0
      ? loadedContext.model.nParams
      : null;
  const resolvedSize =
    typeof loadedContext?.model?.size === 'number' && loadedContext.model.size > 0
      ? loadedContext.model.size
      : fileSize;

  const ggufVersion = parsePositiveInt(merged['version']);
  const devices = loadedContext?.devices?.filter(Boolean) ?? [];
  const backend = loadedContext
    ? loadedContext.gpu
      ? `GPU${devices.length > 0 ? ` (${devices.join(', ')})` : ''}`
      : `CPU${loadedContext.reasonNoGPU ? ` (${loadedContext.reasonNoGPU})` : ''}`
    : null;

  const entries: GgufMetadataEntry[] = Object.keys(merged)
    .sort()
    .flatMap((key) => {
      const val = formatMetaScalar(merged[key]);
      if (val === null) return [];
      const clipped = val.length > 260 ? `${val.slice(0, 260)}...` : val;
      return [{ key, value: clipped }];
    });

  return {
    name: gName,
    architecture: arch,
    quantization,
    contextLength,
    embeddingLength,
    blockCount,
    headCount,
    kvHeadCount,
    vocabSize,
    parameters,
    fileSize: resolvedSize,
    ggufVersion,
    isRecurrent: Boolean(loadedContext?.model?.is_recurrent),
    isHybrid: Boolean(loadedContext?.model?.is_hybrid),
    backend,
    entries,
  };
}

export type GgufMetadataEntry = {
  key: string;
  value: string;
};

export type GgufInspectInfo = {
  name: string;
  architecture: string | null;
  quantization: string | null;
  contextLength: number | null;
  embeddingLength: number | null;
  blockCount: number | null;
  headCount: number | null;
  kvHeadCount: number | null;
  vocabSize: number | null;
  parameters: number | null;
  fileSize: number | null;
  ggufVersion: number | null;
  isRecurrent: boolean;
  isHybrid: boolean;
  backend: string | null;
  entries: GgufMetadataEntry[];
};

export type LoadModelMeta = {
  name?: string;
  size?: number | null;
  summary?: string | null;
  contextTokens?: number;
  thinkTokens?: number;
};

export type ModelContextValue = {
  model: string | null;
  setModel: (model: string | null) => void;
  loading: boolean;
  loadingModelUri: string | null;
  loadProgress: number;
  isPicking: boolean;
  isLoadingModelInfo: boolean;
  modelSummary: string | null;
  inspectedGgufInfo: GgufInspectInfo | null;
  aiWorking: boolean;
  isModelReady: boolean;
  usingGpu: boolean;
  error: string | null;
  messages: ChatMessage[];
  sessions: ChatSession[];
  activeSessionId: string | null;
  historyLoaded: boolean;
  recentModels: RecentModelEntry[];
  thinkTokens: number;
  maxThinkTokens: number;
  targetContextTokens: number;
  activeContextTokens: number;
  contextUsedTokens: number;
  modelMaxContext: number;
  systemPrompt: string;
  defaultSystemPrompt: string;
  setThinkTokens: (tokens: number) => void;
  setTargetContextTokens: (tokens: number) => void;
  setSystemPrompt: (prompt: string) => void;
  resetSystemPrompt: () => void;
  reloadActiveModelWithContext: (tokens?: number) => Promise<boolean>;
  loadModel: (modelPath: string, meta?: LoadModelMeta) => Promise<boolean>;
  offloadModel: () => Promise<void>;
  reloadLastModel: () => Promise<boolean>;
  pickAndLoadModel: () => Promise<boolean>;
  inspectActiveModel: () => Promise<GgufInspectInfo | null>;
  clearInspectedGgufInfo: () => void;
  removeRecentModel: (id: string) => Promise<void>;
  chatCompletion: (prompt: string) => Promise<string | null>;
  repeatCompletion: (messageId: string) => Promise<string | null>;
  stopCompletion: () => Promise<void>;
  clearMessages: () => Promise<void>;
  openSession: (sessionId: string) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  clearAllSessions: () => Promise<void>;
  clearError: () => void;
};

export const ModelContext = createContext<ModelContextValue>({
  model: null,
  setModel: () => {},
  loading: false,
  loadingModelUri: null,
  loadProgress: 0,
  isPicking: false,
  isLoadingModelInfo: false,
  modelSummary: null,
  inspectedGgufInfo: null,
  aiWorking: false,
  isModelReady: false,
  usingGpu: false,
  error: null,
  messages: [],
  sessions: [],
  activeSessionId: null,
  historyLoaded: false,
  recentModels: [],
  thinkTokens: Math.round(DEFAULT_MAX_THINK_TOKENS * 0.5),
  maxThinkTokens: DEFAULT_MAX_THINK_TOKENS,
  targetContextTokens: DEFAULT_CONTEXT_TOKENS,
  activeContextTokens: DEFAULT_CONTEXT_TOKENS,
  contextUsedTokens: 0,
  modelMaxContext: DEFAULT_CONTEXT_TOKENS,
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
  setThinkTokens: () => {},
  setTargetContextTokens: () => {},
  setSystemPrompt: () => {},
  resetSystemPrompt: () => {},
  reloadActiveModelWithContext: async () => false,
  loadModel: async () => false,
  offloadModel: async () => {},
  reloadLastModel: async () => false,
  pickAndLoadModel: async () => false,
  inspectActiveModel: async () => null,
  clearInspectedGgufInfo: () => {},
  removeRecentModel: async () => {},
  chatCompletion: async () => null,
  repeatCompletion: async () => null,
  stopCompletion: async () => {},
  clearMessages: async () => {},
  openSession: async () => {},
  deleteSession: async () => {},
  clearAllSessions: async () => {},
  clearError: () => {},
});

export function ModelProvider({ children }: { children: React.ReactNode }) {
  const [model, setModel] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingModelUri, setLoadingModelUri] = useState<string | null>(null);
  const [loadProgress, setLoadProgress] = useState(0);
  const [isPicking, setIsPicking] = useState(false);
  const [isLoadingModelInfo, setIsLoadingModelInfo] = useState(false);
  const [modelSummary, setModelSummary] = useState<string | null>(null);
  const [inspectedGgufInfo, setInspectedGgufInfo] = useState<GgufInspectInfo | null>(null);
  const [aiWorking, setAiWorking] = useState(false);
  const [isModelReady, setIsModelReady] = useState(false);
  const [usingGpu, setUsingGpu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [recentModels, setRecentModels] = useState<RecentModelEntry[]>([]);

  const [modelMaxContext, setModelMaxContext] = useState(DEFAULT_CONTEXT_TOKENS);
  const [targetContextTokens, setTargetContextTokensState] = useState(DEFAULT_CONTEXT_TOKENS);
  const [activeContextTokens, setActiveContextTokens] = useState(DEFAULT_CONTEXT_TOKENS);
  const [contextUsedTokens, setContextUsedTokens] = useState(0);
  const [maxThinkTokens, setMaxThinkTokens] = useState(DEFAULT_MAX_THINK_TOKENS);
  const [thinkTokens, setThinkTokensState] = useState(
    Math.round(DEFAULT_MAX_THINK_TOKENS * 0.5),
  );
  const [systemPrompt, setSystemPromptState] = useState(DEFAULT_SYSTEM_PROMPT);

  const contextRef = useRef<LlamaContext | null>(null);
  const modelRef = useRef<string | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const sessionsRef = useRef<ChatSession[]>([]);
  const recentModelsRef = useRef<RecentModelEntry[]>([]);
  const activeSessionIdRef = useRef<string | null>(null);
  const modelMaxContextRef = useRef(DEFAULT_CONTEXT_TOKENS);
  const targetContextTokensRef = useRef(DEFAULT_CONTEXT_TOKENS);
  const activeContextTokensRef = useRef(DEFAULT_CONTEXT_TOKENS);
  const maxThinkTokensRef = useRef(DEFAULT_MAX_THINK_TOKENS);
  const thinkTokensRef = useRef(Math.round(DEFAULT_MAX_THINK_TOKENS * 0.5));
  const systemPromptRef = useRef(DEFAULT_SYSTEM_PROMPT);
  const aiWorkingRef = useRef(false);
  const loadAttemptRef = useRef(0);
  const conversationSeqRef = useRef(0);
  const messageSeqRef = useRef(0);
  const sessionSeqRef = useRef(0);
  const recentSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const updateModel = useCallback((nextModel: string | null) => {
    modelRef.current = nextModel;
    setModel(nextModel);
  }, []);

  const scheduleRecentModelsSave = useCallback(() => {
    if (recentSaveTimerRef.current) {
      clearTimeout(recentSaveTimerRef.current);
    }
    recentSaveTimerRef.current = setTimeout(() => {
      recentSaveTimerRef.current = null;
      void saveRecentModels(recentModelsRef.current);
    }, 200);
  }, []);

  const setThinkTokens = useCallback(
    (nextTokens: number) => {
      const max = maxThinkTokensRef.current;
      const clamped = Math.max(0, Math.min(max, Math.round(nextTokens)));
      thinkTokensRef.current = clamped;
      setThinkTokensState(clamped);

      const activePath = modelRef.current;
      if (!activePath) return;

      const idx = recentModelsRef.current.findIndex((item) => item.uri === activePath);
      if (idx === -1) return;

      const updated = recentModelsRef.current.map((item, i) =>
        i === idx ? { ...item, thinkTokens: clamped } : item,
      );
      recentModelsRef.current = updated;
      setRecentModels(updated);
      scheduleRecentModelsSave();
    },
    [scheduleRecentModelsSave],
  );

  const setTargetContextTokens = useCallback((nextTokens: number) => {
    const ceiling = isModelReady ? modelMaxContextRef.current : 32768;
    const clamped = Math.max(MIN_CONTEXT_TOKENS, Math.min(ceiling, Math.round(nextTokens)));
    targetContextTokensRef.current = clamped;
    setTargetContextTokensState(clamped);
  }, [isModelReady]);

  const setSystemPrompt = useCallback((nextPrompt: string) => {
    const resolved = nextPrompt.trim() ? nextPrompt : DEFAULT_SYSTEM_PROMPT;
    systemPromptRef.current = resolved;
    setSystemPromptState(resolved);
    void saveSystemPrompt(resolved);
  }, []);

  const resetSystemPrompt = useCallback(() => {
    systemPromptRef.current = DEFAULT_SYSTEM_PROMPT;
    setSystemPromptState(DEFAULT_SYSTEM_PROMPT);
    void saveSystemPrompt(DEFAULT_SYSTEM_PROMPT);
  }, []);

  const updateMessages = useCallback((updater: (prev: ChatMessage[]) => ChatMessage[]) => {
    setMessages((prev) => {
      const next = updater(prev);
      messagesRef.current = next;
      return next;
    });
  }, []);

  const updateSessions = useCallback((updater: (prev: ChatSession[]) => ChatSession[]) => {
    setSessions((prev) => {
      const next = updater(prev);
      sessionsRef.current = next;
      return next;
    });
  }, []);

  const persistActiveSession = useCallback(
    (sessionId: string, nextMessages: ChatMessage[]) => {
      if (nextMessages.length === 0) return;

      const now = Date.now();
      const settledMessages: ChatMessage[] = nextMessages.map((msg) =>
        msg.phase && msg.phase !== 'done' ? { ...msg, phase: 'done' } : msg,
      );

      let updatedList: ChatSession[] = [];
      updateSessions((prev) => {
        const existing = prev.find((s) => s.id === sessionId);
        const sessionRecord: ChatSession = {
          id: sessionId,
          title: buildSessionTitle(settledMessages),
          modelName: existing?.modelName ?? formatModelNameFromPath(modelRef.current),
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          messages: settledMessages,
        };
        const others = prev.filter((s) => s.id !== sessionId);
        updatedList = [sessionRecord, ...others];
        return updatedList;
      });

      void saveChatSessions(updatedList);
    },
    [updateSessions],
  );

  useEffect(() => {
    let active = true;
    void mcpManager.init();
    void Promise.all([loadChatSessions(), loadRecentModels(), loadSystemPrompt()]).then(
      ([loadedSessions, loadedModels, loadedPrompt]) => {
        if (!active || !mountedRef.current) return;
        sessionsRef.current = loadedSessions;
        setSessions(loadedSessions);
        recentModelsRef.current = loadedModels;
        setRecentModels(loadedModels);
        systemPromptRef.current = loadedPrompt;
        setSystemPromptState(loadedPrompt);
        setHistoryLoaded(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const upsertRecentModel = useCallback((entry: RecentModelEntry) => {
    if (recentSaveTimerRef.current) {
      clearTimeout(recentSaveTimerRef.current);
      recentSaveTimerRef.current = null;
    }
    const others = recentModelsRef.current.filter(
      (item) => item.uri !== entry.uri && item.id !== entry.id,
    );
    const next = [entry, ...others].slice(0, 10);
    recentModelsRef.current = next;
    setRecentModels(next);
    void saveRecentModels(next);
  }, []);

  const removeRecentModel = useCallback(async (id: string) => {
    if (recentSaveTimerRef.current) {
      clearTimeout(recentSaveTimerRef.current);
      recentSaveTimerRef.current = null;
    }
    const next = recentModelsRef.current.filter((item) => item.id !== id);
    recentModelsRef.current = next;
    setRecentModels(next);
    await saveRecentModels(next);
  }, []);

  const releaseContext = useCallback(async () => {
    const existing = contextRef.current;
    contextRef.current = null;
    setIsModelReady(false);
    setUsingGpu(false);
    setContextUsedTokens(0);
    setInspectedGgufInfo(null);
    if (!existing) return;
    try {
      await existing.stopCompletion();
    } catch {
      // Ignore if not generating.
    }
    try {
      await existing.release();
    } catch {
      // Ignore release errors.
    }
  }, []);

  const loadModel = useCallback(
    async (modelPath: string, meta?: LoadModelMeta): Promise<boolean> => {
      const attemptId = ++loadAttemptRef.current;
      setLoading(true);
      setLoadingModelUri(modelPath);
      setLoadProgress(0);
      setError(null);
      updateModel(modelPath);

      const displayName =
        meta?.name || formatModelNameFromPath(modelPath) || 'Local Model';

      let resolvedSummary = meta?.summary ?? null;
      let resolvedArch: string | null = null;
      let trainedMaxContext = 4096;
      try {
        const info = (await loadLlamaModelInfo(modelPath)) as Record<string, unknown>;
        trainedMaxContext = extractModelMaxContext(info);
        resolvedArch =
          typeof info['general.architecture'] === 'string'
            ? info['general.architecture'].trim().toLowerCase()
            : null;
        if (!resolvedSummary) {
          const gName =
            typeof info['general.name'] === 'string' ? info['general.name'] : null;
          resolvedSummary = [gName, resolvedArch].filter(Boolean).join(' • ') || null;
        }
      } catch {
        // Best-effort metadata inspection; fallback to 4096.
      }

      // Record in recent models immediately so even if loading fails or is switched later it remains accessible.
      const existingEntry = recentModelsRef.current.find((m) => m.uri === modelPath);
      const savedContextTokens =
        meta?.contextTokens ?? existingEntry?.contextTokens ?? null;
      const savedThinkTokens =
        meta?.thinkTokens ?? existingEntry?.thinkTokens ?? null;
      const nextSummary = resolvedSummary ?? existingEntry?.summary ?? null;
      setModelSummary(nextSummary);
      upsertRecentModel({
        id: existingEntry?.id ?? `model-${Date.now()}`,
        name: displayName,
        uri: modelPath,
        size: meta?.size ?? existingEntry?.size ?? null,
        summary: nextSummary,
        contextTokens: savedContextTokens,
        thinkTokens: savedThinkTokens,
        lastUsedAt: Date.now(),
      });

      try {
        await releaseContext();
        if (!mountedRef.current || attemptId !== loadAttemptRef.current) return false;

        const requestedCtx =
          meta?.contextTokens ??
          existingEntry?.contextTokens ??
          targetContextTokensRef.current;
        const activeCtx = Math.max(
          MIN_CONTEXT_TOKENS,
          Math.min(trainedMaxContext, requestedCtx),
        );
        const isHybridOrRecurrent =
          resolvedArch !== null && HYBRID_OR_RECURRENT_ARCHS.has(resolvedArch);
        const useGpu = Platform.OS === 'ios' || !isHybridOrRecurrent;
        const nextContext = await initLlama(
          {
            model: modelPath,
            use_mlock: Platform.OS === 'ios',
            n_ctx: activeCtx,
            // Use unified KV so sequence 0 gets full n_ctx while keeping 2 recurrent cells
            // (n_parallel=1 shrinks recurrent memory to 1 cell and aliases the zero-state slot).
            n_parallel: 2,
            kv_unified: true,
            flash_attn_type: 'auto',
            // State snapshots work on CPU and iOS Metal, but fail on Android OpenCL + flash_attn='auto'.
            state_cache_budget_mb: Platform.OS === 'android' && useGpu ? 0 : 160,
            // Android OpenCL corrupts hybrid DeltaNet/recurrent models (e.g. Qwen3.5), so keep
            // them on ARM64 CPU while offloading standard attention models to GPU.
            n_gpu_layers: useGpu ? 99 : 0,
          },
          (progress) => {
            if (mountedRef.current && attemptId === loadAttemptRef.current) {
              setLoadProgress(progress);
            }
          },
        );

        if (!mountedRef.current || attemptId !== loadAttemptRef.current) {
          await nextContext.release().catch(() => {});
          return false;
        }

        const contextMetadata = nextContext.model?.metadata as Record<string, unknown> | undefined;
        const resolvedModelMax = extractModelMaxContext(contextMetadata, trainedMaxContext);
        const clampedTargetCtx = Math.max(
          MIN_CONTEXT_TOKENS,
          Math.min(resolvedModelMax, activeCtx),
        );
        const nextMaxThink = Math.max(256, clampedTargetCtx - 256);

        contextRef.current = nextContext;
        modelMaxContextRef.current = resolvedModelMax;
        targetContextTokensRef.current = clampedTargetCtx;
        activeContextTokensRef.current = clampedTargetCtx;
        maxThinkTokensRef.current = nextMaxThink;

        setModelMaxContext(resolvedModelMax);
        setTargetContextTokensState(clampedTargetCtx);
        setActiveContextTokens(clampedTargetCtx);
        setMaxThinkTokens(nextMaxThink);
        const requestedThink =
          meta?.thinkTokens ??
          existingEntry?.thinkTokens ??
          thinkTokensRef.current;
        // Clamp think level into the new model's range (preserving 0 if None).
        const nextThink =
          requestedThink === 0
            ? 0
            : Math.min(
                nextMaxThink,
                requestedThink > 0 ? requestedThink : Math.round(nextMaxThink * 0.5),
              );
        thinkTokensRef.current = nextThink;
        setThinkTokensState(nextThink);

        const currentEntry = recentModelsRef.current.find((m) => m.uri === modelPath);
        upsertRecentModel({
          id: currentEntry?.id ?? existingEntry?.id ?? `model-${Date.now()}`,
          name: displayName,
          uri: modelPath,
          size: meta?.size ?? currentEntry?.size ?? existingEntry?.size ?? null,
          summary: nextSummary,
          contextTokens: clampedTargetCtx,
          thinkTokens: nextThink,
          lastUsedAt: Date.now(),
        });

        setUsingGpu(Boolean(nextContext.gpu));
        setIsModelReady(true);
        setLoadProgress(100);
        console.log('Model loaded successfully:', modelPath, {
          activeCtx,
          resolvedModelMax,
          nextMaxThink,
          toolsSupported: supportsNativeTools(nextContext),
          gpu: nextContext.gpu,
          devices: nextContext.devices,
          reasonNoGPU: nextContext.reasonNoGPU,
        });
        return true;
      } catch (err) {
        console.error('Error loading model:', err);
        if (mountedRef.current && attemptId === loadAttemptRef.current) {
          setIsModelReady(false);
          setError(err instanceof Error ? err.message : 'Failed to load model.');
        }
        return false;
      } finally {
        if (mountedRef.current && attemptId === loadAttemptRef.current) {
          setLoading(false);
          setLoadingModelUri(null);
        }
      }
    },
    [releaseContext, updateModel, upsertRecentModel],
  );

  const reloadActiveModelWithContext = useCallback(
    async (tokens?: number): Promise<boolean> => {
      const activePath = modelRef.current;
      if (!activePath) return false;
      const desired = tokens ?? targetContextTokensRef.current;
      const existing = recentModelsRef.current.find((m) => m.uri === activePath);
      return loadModel(activePath, {
        name: existing?.name,
        size: existing?.size ?? null,
        summary: existing?.summary ?? null,
        contextTokens: desired,
      });
    },
    [loadModel],
  );

  const offloadModel = useCallback(async () => {
    loadAttemptRef.current += 1;
    conversationSeqRef.current += 1;
    aiWorkingRef.current = false;
    setAiWorking(false);
    setLoading(false);
    setLoadingModelUri(null);
    setLoadProgress(0);
    await releaseContext();
  }, [releaseContext]);

  const reloadLastModel = useCallback(async (): Promise<boolean> => {
    const targetPath = modelRef.current ?? recentModelsRef.current[0]?.uri ?? null;
    if (!targetPath) return false;
    const existing = recentModelsRef.current.find((m) => m.uri === targetPath);
    return loadModel(targetPath, {
      name: existing?.name,
      size: existing?.size ?? null,
      summary: existing?.summary ?? null,
      contextTokens: existing?.contextTokens ?? undefined,
      thinkTokens: existing?.thinkTokens ?? undefined,
    });
  }, [loadModel]);

  const pickAndLoadModel = useCallback(async (): Promise<boolean> => {
    if (isPicking || loading) return false;
    setIsPicking(true);
    setError(null);

    let asset: DocumentPicker.DocumentPickerAsset | null = null;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        // Android/iOS document pickers do not recognize .gguf via MIME type, so allow picking and validate extension.
        type: Platform.OS === 'web' ? '.gguf' : '*/*',
        multiple: false,
        copyToCacheDirectory: true,
        base64: false,
      });

      if (result.canceled || result.assets.length === 0) {
        return false;
      }

      const picked = result.assets[0];
      if (!isGgufAsset(picked)) {
        setError('Only .gguf files are allowed.');
        return false;
      }
      asset = picked;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to select file.');
      return false;
    } finally {
      if (mountedRef.current) {
        setIsPicking(false);
      }
    }

    const label = asset.name.replace(/\.gguf$/i, '');
    return loadModel(asset.uri, {
      name: label,
      size: asset.size ?? null,
    });
  }, [isPicking, loadModel, loading]);

  const inspectActiveModel = useCallback(async (): Promise<GgufInspectInfo | null> => {
    const targetUri = modelRef.current;
    if (!targetUri || isLoadingModelInfo) return null;
    setIsLoadingModelInfo(true);
    setError(null);
    try {
      let fileInfo: Record<string, unknown> | null = null;
      let loadError: unknown = null;
      try {
        fileInfo = (await loadLlamaModelInfo(targetUri)) as Record<string, unknown>;
      } catch (err) {
        loadError = err;
      }

      const activeContext = contextRef.current;
      if (!fileInfo && !activeContext?.model?.metadata) {
        throw loadError instanceof Error
          ? loadError
          : new Error('Failed to load GGUF model metadata.');
      }

      const recentEntry = recentModelsRef.current.find((item) => item.uri === targetUri);
      const details = buildGgufInspectInfo({
        modelPath: targetUri,
        fileInfo,
        loadedContext: activeContext,
        fileSize: recentEntry?.size ?? null,
        fallbackName: recentEntry?.name ?? null,
      });

      const summary =
        [details.name, details.architecture, details.quantization]
          .filter(Boolean)
          .join(' • ') || 'GGUF metadata loaded';

      if (mountedRef.current) {
        setModelSummary(summary);
        setInspectedGgufInfo(details);
      }
      return details;
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to load model info.');
      }
      return null;
    } finally {
      if (mountedRef.current) {
        setIsLoadingModelInfo(false);
      }
    }
  }, [isLoadingModelInfo]);

  const clearInspectedGgufInfo = useCallback(() => {
    setInspectedGgufInfo(null);
  }, []);

  const executeCompletion = useCallback(
    async (params: {
      prompt: string;
      historyMessages: ChatMessage[];
      baseMessages: ChatMessage[];
    }): Promise<string | null> => {
      const trimmed = params.prompt.trim();
      if (!trimmed || aiWorkingRef.current) return null;

      const context = contextRef.current;
      if (!context) {
        const message = 'Model context is not initialized.';
        console.error(message);
        setError(message);
        return null;
      }

      aiWorkingRef.current = true;
      setAiWorking(true);
      setError(null);

      let sessionId = activeSessionIdRef.current;
      if (!sessionId) {
        sessionId = `session-${Date.now()}-${++sessionSeqRef.current}`;
        activeSessionIdRef.current = sessionId;
        setActiveSessionId(sessionId);
      }

      const currentThinkBudget = thinkTokensRef.current;
      const currentMaxThink = maxThinkTokensRef.current;
      const enableThinking = currentThinkBudget > 0;
      const isUnlimitedMax = currentThinkBudget >= currentMaxThink;

      const conversationId = conversationSeqRef.current;
      const rawHistory = buildChatHistory(params.historyMessages, trimmed);

      const assistantId = `msg-${Date.now()}-${++messageSeqRef.current}`;

      const initialMessages: ChatMessage[] = [
        ...params.baseMessages,
        {
          id: assistantId,
          role: 'assistant',
          content: '',
          thinking: '',
          phase: enableThinking ? 'thinking' : 'streaming',
        },
      ];

      updateMessages(() => initialMessages);
      persistActiveSession(sessionId, initialMessages);

      const toolsEnabled = supportsNativeTools(context);
      const effectiveSystemPrompt = buildAgentSystemPrompt(
        systemPromptRef.current,
        toolsEnabled,
      );
      const agentMessages: AgentMessage[] = effectiveSystemPrompt
        ? supportsSystemRole(context)
          ? [{ role: 'system', content: effectiveSystemPrompt }, ...rawHistory]
          : rawHistory.map((msg, idx) =>
              idx === rawHistory.length - 1 && msg.role === 'user'
                ? {
                    ...msg,
                    content: `${effectiveSystemPrompt}\n\nUser request: ${msg.content}`,
                  }
                : msg,
            )
        : [...rawHistory];

      try {
        const agent = new Agent({
          llm: context,
          registry,
          messages: agentMessages,
          enableThinking,
          isUnlimitedMax,
          currentThinkBudget,
          activeContextTokens: activeContextTokensRef.current,
          stopWords: [...STOP_WORDS],
          toolsEnabled,
          isCancelled: () =>
            conversationSeqRef.current !== conversationId || !mountedRef.current,
          trimMessages: async (msgs, tools) => {
            const { history, promptTokens } = await trimHistoryToContext(
              context,
              msgs,
              activeContextTokensRef.current,
              enableThinking,
              tools,
            );
            return { messages: history, promptTokens };
          },
          onStreamUpdate: ({ answer, thinking, phase, promptTokens }) => {
            if (conversationSeqRef.current !== conversationId || !mountedRef.current) return;
            if (typeof promptTokens === 'number' && promptTokens >= 0) {
              setContextUsedTokens(
                Math.min(activeContextTokensRef.current, Math.max(0, promptTokens)),
              );
            }
            updateMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantId
                  ? {
                      ...msg,
                      content: answer,
                      thinking,
                      phase:
                        !enableThinking && phase === 'thinking' ? 'streaming' : phase,
                    }
                  : msg,
              ),
            );
          },
          parseReasoningAndAnswer,
        });

        const agentOutput = await agent.run();
        if (!agentOutput || conversationSeqRef.current !== conversationId || !mountedRef.current) {
          return null;
        }

        const {
          result: completionResult,
          rawContent,
          rawReasoning,
          toolCalls: executedToolCalls,
        } = agentOutput;

        const {
          text,
          content,
          reasoning_content,
          timings,
          tokens_evaluated,
          tokens_predicted,
          stopped_eos,
          stopped_word,
          stopped_limit,
          context_full,
          interrupted,
        } = completionResult;

        console.log('Completion stats:', {
          tokens_evaluated,
          tokens_predicted,
          stopped_eos,
          stopped_word,
          stopped_limit,
          context_full,
          interrupted,
          timings,
        });

        const nextContextUsed =
          typeof timings?.cache_n === 'number' &&
          Number.isFinite(timings.cache_n) &&
          timings.cache_n > 0
            ? Math.round(timings.cache_n)
            : (typeof tokens_evaluated === 'number' ? tokens_evaluated : 0) +
              (typeof tokens_predicted === 'number' ? tokens_predicted : 0);
        if (conversationSeqRef.current === conversationId && mountedRef.current) {
          setContextUsedTokens(
            Math.min(activeContextTokensRef.current, Math.max(0, nextContextUsed)),
          );
        }

        const rawTps =
          typeof timings?.predicted_per_second === 'number' &&
          Number.isFinite(timings.predicted_per_second) &&
          timings.predicted_per_second > 0
            ? timings.predicted_per_second
            : typeof tokens_predicted === 'number' &&
                tokens_predicted > 0 &&
                typeof timings?.predicted_ms === 'number' &&
                timings.predicted_ms > 0
              ? (tokens_predicted * 1000) / timings.predicted_ms
              : undefined;

        const finalSourceReasoning =
          typeof reasoning_content === 'string' && reasoning_content.length > 0
            ? reasoning_content
            : rawReasoning;
        const hasStructuredReasoning = finalSourceReasoning.trim().length > 0;
        const textHasClosingThinkTag =
          typeof text === 'string' &&
          THINK_TAG_PAIRS.some((pair) => pair.close.test(text));
        const finalSourceContent =
          typeof content === 'string' && (content.length > 0 || hasStructuredReasoning)
            ? content
            : rawContent.trim().length > 0
              ? rawContent
              : typeof text === 'string' &&
                  text.length > 0 &&
                  (!hasStructuredReasoning || textHasClosingThinkTag)
                ? text
                : rawContent;

        const parsedFinal = parseReasoningAndAnswer({
          rawContent: finalSourceContent,
          rawReasoning: finalSourceReasoning,
          isComplete: true,
        });
        const finalAnswer =
          parsedFinal.answer ||
          (parsedFinal.thinking ? '' : EMPTY_RESPONSE_PLACEHOLDER);

        if (conversationSeqRef.current === conversationId && mountedRef.current) {
          const finalMessages = messagesRef.current.map((msg) =>
            msg.id === assistantId
              ? {
                  ...msg,
                  content: finalAnswer,
                  thinking: parsedFinal.thinking,
                  phase: 'done' as const,
                  ...(executedToolCalls.length > 0 ? { toolCalls: executedToolCalls } : {}),
                  ...(rawTps !== undefined ? { tokensPerSecond: rawTps } : {}),
                }
              : msg,
          );
          updateMessages(() => finalMessages);
          persistActiveSession(sessionId, finalMessages);
        }

        return finalAnswer;
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Failed to generate completion.';
        console.error('Chat completion error:', err);
        if (conversationSeqRef.current === conversationId && mountedRef.current) {
          setError(errorMessage);
          const erroredMessages = messagesRef.current.map((msg) =>
            msg.id === assistantId
              ? {
                  ...msg,
                  content: `${ERROR_RESPONSE_PREFIX} ${errorMessage}`,
                  phase: 'done' as const,
                }
              : msg,
          );
          updateMessages(() => erroredMessages);
          persistActiveSession(sessionId, erroredMessages);
        }
        return null;
      } finally {
        aiWorkingRef.current = false;
        if (mountedRef.current) {
          setAiWorking(false);
        }
      }
    },
    [persistActiveSession, updateMessages],
  );

  const chatCompletion = useCallback(
    async (prompt: string): Promise<string | null> => {
      const trimmed = prompt.trim();
      if (!trimmed || aiWorkingRef.current) return null;

      const userId = `msg-${Date.now()}-${++messageSeqRef.current}`;
      const priorMessages = messagesRef.current;

      return executeCompletion({
        prompt: trimmed,
        historyMessages: priorMessages,
        baseMessages: [...priorMessages, { id: userId, role: 'user', content: trimmed }],
      });
    },
    [executeCompletion],
  );

  const repeatCompletion = useCallback(
    async (assistantMessageId: string): Promise<string | null> => {
      if (aiWorkingRef.current) return null;

      const currentMessages = messagesRef.current;
      const targetIndex = currentMessages.findIndex(
        (msg) => msg.id === assistantMessageId && msg.role === 'assistant',
      );
      if (targetIndex === -1) return null;

      let userIndex = -1;
      for (let i = targetIndex - 1; i >= 0; i -= 1) {
        if (currentMessages[i].role === 'user' && currentMessages[i].content.trim().length > 0) {
          userIndex = i;
          break;
        }
      }
      if (userIndex === -1) return null;

      return executeCompletion({
        prompt: currentMessages[userIndex].content,
        historyMessages: currentMessages.slice(0, userIndex),
        baseMessages: currentMessages.slice(0, userIndex + 1),
      });
    },
    [executeCompletion],
  );

  const stopCompletion = useCallback(async () => {
    try {
      await contextRef.current?.stopCompletion();
    } catch {
      // Ignore if not generating.
    }
  }, []);

  const clearMessages = useCallback(async () => {
    conversationSeqRef.current += 1;
    activeSessionIdRef.current = null;
    setActiveSessionId(null);
    setContextUsedTokens(0);
    updateMessages(() => []);
    try {
      await contextRef.current?.stopCompletion();
    } catch {
      // Ignore if not generating.
    }
    try {
      await contextRef.current?.clearCache(true);
    } catch {
      // Ignore cache clear failures.
    }
  }, [updateMessages]);

  const openSession = useCallback(
    async (sessionId: string) => {
      const target = sessionsRef.current.find((s) => s.id === sessionId);
      if (!target) return;

      const nextConversationId = ++conversationSeqRef.current;
      activeSessionIdRef.current = target.id;
      setActiveSessionId(target.id);
      setContextUsedTokens(0);
      updateMessages(() => target.messages);

      try {
        await contextRef.current?.stopCompletion();
      } catch {
        // Ignore if not generating.
      }
      try {
        await contextRef.current?.clearCache(true);
      } catch {
        // Ignore cache clear failures.
      }

      const activeContext = contextRef.current;
      if (activeContext && target.messages.length > 0) {
        try {
          const historyForSession = buildChatHistory(target.messages, '').slice(0, -1);
          if (historyForSession.length > 0) {
            const formatted = await activeContext.getFormattedChat(
              historyForSession,
              undefined,
              {
                enable_thinking: thinkTokensRef.current > 0,
                reasoning_format: 'auto',
                add_generation_prompt: false,
                chat_template_kwargs: {
                  enable_thinking: thinkTokensRef.current > 0,
                },
              },
            );
            if (
              formatted.prompt &&
              conversationSeqRef.current === nextConversationId &&
              mountedRef.current
            ) {
              const { tokens } = await activeContext.tokenize(formatted.prompt);
              if (
                conversationSeqRef.current === nextConversationId &&
                mountedRef.current
              ) {
                setContextUsedTokens(
                  Math.min(activeContextTokensRef.current, tokens.length),
                );
              }
            }
          }
        } catch {
          // Best-effort token count for reopened session.
        }
      }
    },
    [updateMessages],
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      let nextSessions: ChatSession[] = [];
      updateSessions((prev) => {
        nextSessions = prev.filter((s) => s.id !== sessionId);
        return nextSessions;
      });
      await saveChatSessions(nextSessions);

      if (activeSessionIdRef.current === sessionId) {
        conversationSeqRef.current += 1;
        activeSessionIdRef.current = null;
        setActiveSessionId(null);
        setContextUsedTokens(0);
        updateMessages(() => []);
      }
    },
    [updateMessages, updateSessions],
  );

  const clearAllSessions = useCallback(async () => {
    conversationSeqRef.current += 1;
    activeSessionIdRef.current = null;
    setActiveSessionId(null);
    setContextUsedTokens(0);
    updateMessages(() => []);
    updateSessions(() => []);
    await saveChatSessions([]);
  }, [updateMessages, updateSessions]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const { isReady: isTtsReady, selectedVoice } = useContext(VoiceContext);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const homeWidget = NativeModules.HomeWidget as
      | {
          updateWidgetState?: (
            modelName: string | null,
            isModelReady: boolean,
            isLoadingModel: boolean,
            usingGpu: boolean,
            isTtsReady: boolean,
            selectedVoice: string,
          ) => Promise<boolean>;
        }
      | undefined;
    if (!homeWidget?.updateWidgetState) return;

    const activeName =
      recentModels.find((item) => item.uri === model)?.name ??
      formatModelNameFromPath(model);

    void homeWidget
      .updateWidgetState(
        activeName,
        isModelReady,
        loading,
        usingGpu,
        isTtsReady,
        selectedVoice,
      )
      .catch(() => {});
  }, [isModelReady, isTtsReady, loading, model, recentModels, selectedVoice, usingGpu]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadAttemptRef.current += 1;
      if (recentSaveTimerRef.current) {
        clearTimeout(recentSaveTimerRef.current);
        recentSaveTimerRef.current = null;
      }
      const existing = contextRef.current;
      contextRef.current = null;
      if (existing) {
        void existing.stopCompletion().catch(() => {});
        void existing.release().catch(() => {});
      }
    };
  }, []);

  return (
    <ModelContext.Provider
      value={{
        model,
        setModel: updateModel,
        loading,
        loadingModelUri,
        loadProgress,
        isPicking,
        isLoadingModelInfo,
        modelSummary,
        inspectedGgufInfo,
        aiWorking,
        isModelReady,
        usingGpu,
        error,
        messages,
        sessions,
        activeSessionId,
        historyLoaded,
        recentModels,
        thinkTokens,
        maxThinkTokens,
        targetContextTokens,
        activeContextTokens,
        contextUsedTokens,
        modelMaxContext,
        systemPrompt,
        defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
        setThinkTokens,
        setTargetContextTokens,
        setSystemPrompt,
        resetSystemPrompt,
        reloadActiveModelWithContext,
        loadModel,
        offloadModel,
        reloadLastModel,
        pickAndLoadModel,
        inspectActiveModel,
        clearInspectedGgufInfo,
        removeRecentModel,
        chatCompletion,
        repeatCompletion,
        stopCompletion,
        clearMessages,
        openSession,
        deleteSession,
        clearAllSessions,
        clearError,
      }}>
      {children}
    </ModelContext.Provider>
  );
}
