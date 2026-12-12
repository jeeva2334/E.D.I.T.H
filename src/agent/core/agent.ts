import type {
  LlamaContext,
  NativeCompletionResult,
  RNLlamaOAICompatibleMessage,
  ToolCall,
} from 'llama.rn';
import { Platform } from 'react-native';

import type { AssistantPhase } from '@/components/chat-message-list';

import type { ToolRegistry } from '../tools/registry';
import type { ToolCallRecord } from '../tools/types';

export type AgentMessage = RNLlamaOAICompatibleMessage & {
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
};

export type AgentCompletionOutput = {
  result: NativeCompletionResult;
  rawContent: string;
  rawReasoning: string;
  promptTokens: number | null;
  toolCalls: ToolCallRecord[];
};

type AgentConfig = {
  llm: LlamaContext;
  registry: ToolRegistry;
  messages: AgentMessage[];
  maxSteps?: number;
  enableThinking: boolean;
  isUnlimitedMax: boolean;
  currentThinkBudget: number;
  activeContextTokens: number;
  stopWords: string[];
  toolsEnabled: boolean;
  isCancelled: () => boolean;
  trimMessages: (
    messages: AgentMessage[],
    tools?: ReturnType<ToolRegistry['getDefinitions']>,
  ) => Promise<{ messages: AgentMessage[]; promptTokens: number | null }>;
  onStreamUpdate: (update: {
    answer: string;
    thinking: string;
    phase: AssistantPhase;
    promptTokens?: number | null;
  }) => void;
  parseReasoningAndAnswer: (params: {
    rawContent: string;
    rawReasoning?: string;
    isComplete?: boolean;
  }) => { thinking: string; answer: string; phase: AssistantPhase };
};

function serializeToolOutput(value: unknown, maxChars: number): string {
  const raw =
    typeof value === 'string'
      ? value
      : (() => {
          try {
            return JSON.stringify(value);
          } catch {
            return String(value);
          }
        })();

  if (raw.length <= maxChars) return raw;
  return `${raw.slice(0, maxChars)}\n...[truncated ${raw.length - maxChars} chars]`;
}

function formatDisplayToolValue(value: unknown, maxChars = 6000): string {
  const raw =
    typeof value === 'string'
      ? value
      : (() => {
          try {
            return JSON.stringify(value, null, 2);
          } catch {
            return String(value);
          }
        })();
  if (raw.length <= maxChars) return raw;
  return `${raw.slice(0, maxChars)}\n...[truncated ${raw.length - maxChars} chars]`;
}

function parseToolArguments(rawArgs: string): Record<string, unknown> {
  const trimmed = rawArgs.trim();
  if (!trimmed) return {};
  const parsed = JSON.parse(trimmed) as unknown;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return parsed as Record<string, unknown>;
  }
  throw new Error('Tool arguments must be a JSON object.');
}

/**
 * Runs a multi-step tool-calling loop over a `LlamaContext` and `ToolRegistry`.
 */
export class Agent {
  private readonly maxSteps: number;

  constructor(private readonly config: AgentConfig) {
    this.maxSteps = Math.max(1, config.maxSteps ?? 8);
  }

  private async runSingleCompletion(
    messages: AgentMessage[],
    tools: ReturnType<ToolRegistry['getDefinitions']> | undefined,
    priorToolLogs: string[],
  ): Promise<{
    completionResult: NativeCompletionResult;
    rawContent: string;
    rawReasoning: string;
    promptTokens: number | null;
  } | null> {
    const {
      llm,
      enableThinking,
      isUnlimitedMax,
      currentThinkBudget,
      activeContextTokens,
      stopWords,
      isCancelled,
      trimMessages,
      onStreamUpdate,
      parseReasoningAndAnswer,
    } = this.config;

    const { messages: trimmedMessages, promptTokens } = await trimMessages(messages, tools);
    if (isCancelled()) return null;

    if (promptTokens !== null) {
      onStreamUpdate({
        answer: '',
        thinking: priorToolLogs.join('\n'),
        phase: enableThinking ? 'thinking' : 'streaming',
        promptTokens,
      });
    }

    // Clear buffers on Android hybrid/recurrent contexts running on OpenCL before each
    // completion step so DeltaNet/SSM state cannot leak across iterations.
    if (
      Platform.OS === 'android' &&
      llm.gpu &&
      (llm.model?.is_recurrent || llm.model?.is_hybrid)
    ) {
      try {
        await llm.clearCache(true);
      } catch {
        // Ignore cache clear failures on fresh contexts.
      }
      if (isCancelled()) return null;
    }

    let rawAccumulated = '';
    let rawReasoning = '';
    let rawContent = '';
    let hasStructuredStream = false;
    let lastEmitAt = 0;

    const completionResult = await llm.completion(
      {
        messages: trimmedMessages as RNLlamaOAICompatibleMessage[],
        n_predict: Math.max(256, activeContextTokens - 256),
        temperature: 0.6,
        top_k: 20,
        top_p: 0.95,
        min_p: 0.05,
        penalty_repeat: 1.08,
        penalty_last_n: 64,
        enable_thinking: enableThinking,
        reasoning_format: 'auto',
        thinking_budget_tokens: !enableThinking
          ? 0
          : isUnlimitedMax
            ? undefined
            : currentThinkBudget,
        chat_template_kwargs: {
          enable_thinking: enableThinking,
        },
        stop: [...stopWords],
        ...(tools && tools.length > 0 ? { tools, tool_choice: 'auto' } : {}),
      },
      (data) => {
        if (isCancelled()) return;

        if (typeof data.reasoning_content === 'string') {
          rawReasoning = data.reasoning_content;
          if (!hasStructuredStream) {
            hasStructuredStream = true;
            rawContent = '';
          }
        }
        if (typeof data.content === 'string') {
          rawContent = data.content;
          if (!hasStructuredStream) {
            hasStructuredStream = true;
          }
        } else if (!hasStructuredStream && typeof data.accumulated_text === 'string') {
          rawContent = data.accumulated_text;
        } else if (!hasStructuredStream && typeof data.token === 'string') {
          rawAccumulated += data.token;
          rawContent = rawAccumulated;
        }

        const now = Date.now();
        if (now - lastEmitAt >= 100) {
          lastEmitAt = now;
          const parsed = parseReasoningAndAnswer({
            rawContent,
            rawReasoning,
            isComplete: false,
          });
          const combinedThinking = [...priorToolLogs, parsed.thinking]
            .filter(Boolean)
            .join('\n\n');
          onStreamUpdate({
            answer: parsed.answer,
            thinking: combinedThinking,
            phase: enableThinking ? parsed.phase : 'streaming',
          });
        }
      },
    );

    if (isCancelled()) return null;

    return {
      completionResult,
      rawContent,
      rawReasoning,
      promptTokens,
    };
  }

  async run(): Promise<AgentCompletionOutput | null> {
    const { registry, toolsEnabled, isCancelled, onStreamUpdate } = this.config;
    const toolDefs = toolsEnabled ? registry.getDefinitions() : undefined;
    const activeTools = toolDefs && toolDefs.length > 0 ? toolDefs : undefined;

    const workingMessages: AgentMessage[] = [...this.config.messages];
    const toolLogs: string[] = [];
    const executedTools: ToolCallRecord[] = [];
    let lastOutput: AgentCompletionOutput | null = null;

    for (let step = 0; step < this.maxSteps; step += 1) {
      const stepResult = await this.runSingleCompletion(
        workingMessages,
        activeTools,
        toolLogs,
      );
      if (!stepResult || isCancelled()) return null;

      const { completionResult, rawContent, rawReasoning, promptTokens } = stepResult;
      lastOutput = {
        result: completionResult,
        rawContent,
        rawReasoning,
        promptTokens,
        toolCalls: [...executedTools],
      };

      const rawToolCalls = completionResult.tool_calls;
      if (!rawToolCalls || rawToolCalls.length === 0 || completionResult.interrupted) {
        return {
          ...lastOutput,
          rawReasoning: [...toolLogs, completionResult.reasoning_content || rawReasoning]
            .filter(Boolean)
            .join('\n\n'),
          toolCalls: [...executedTools],
        };
      }

      // llama.rn serializes empty tool_call ids as null, which nlohmann::json rejects
      // when common_chat_msgs_parse_oaicompat assigns tool_call.id to std::string.
      const toolCalls: ToolCall[] = rawToolCalls.map((tc, i) => ({
        type: 'function',
        id: typeof tc.id === 'string' && tc.id.length > 0 ? tc.id : `call_${step}_${i}`,
        function: {
          name: typeof tc.function?.name === 'string' ? tc.function.name : '',
          arguments:
            typeof tc.function?.arguments === 'string'
              ? tc.function.arguments
              : JSON.stringify(tc.function?.arguments ?? {}),
        },
      }));

      workingMessages.push({
        role: 'assistant',
        content: typeof completionResult.content === 'string' ? completionResult.content : '',
        ...(typeof completionResult.reasoning_content === 'string' &&
        completionResult.reasoning_content.length > 0
          ? { reasoning_content: completionResult.reasoning_content }
          : {}),
        tool_calls: toolCalls,
      });

      for (let i = 0; i < toolCalls.length; i += 1) {
        if (isCancelled()) return null;
        const toolCall = toolCalls[i];
        const toolName = toolCall.function.name;
        const callId = toolCall.id ?? `call_${step}_${i}`;

        toolLogs.push(`Running tool \`${toolName}\`...`);
        onStreamUpdate({
          answer: '',
          thinking: toolLogs.join('\n\n'),
          phase: 'thinking',
        });

        let toolResponseText: string;
        const rawArgsString = toolCall.function?.arguments ?? '{}';
        let formattedInput = rawArgsString.trim() || '{}';
        let formattedOutput = '';
        let isError = false;
        const startedAt = Date.now();

        const tool = registry.get(toolName);
        if (!tool) {
          toolResponseText = JSON.stringify({ error: `Unknown tool: ${toolName}` });
          formattedOutput = formatDisplayToolValue({ error: `Unknown tool: ${toolName}` });
          isError = true;
          toolLogs.push(`Unknown tool \`${toolName}\`.`);
        } else {
          try {
            const parsedArgs = parseToolArguments(rawArgsString);
            formattedInput = formatDisplayToolValue(parsedArgs);
            const output = await tool.execute(parsedArgs);
            const maxChars = Math.max(2500, this.config.activeContextTokens * 2);
            toolResponseText = serializeToolOutput(output, maxChars);
            formattedOutput = formatDisplayToolValue(output);
          } catch (err) {
            const errorMessage =
              err instanceof Error ? err.message : 'Tool execution failed.';
            toolResponseText = JSON.stringify({ error: errorMessage });
            formattedOutput = formatDisplayToolValue({ error: errorMessage });
            isError = true;
            toolLogs.push(`Tool \`${toolName}\` error: ${errorMessage}`);
          }
        }

        if (isCancelled()) return null;

        executedTools.push({
          id: callId,
          name: toolName,
          input: formattedInput,
          output: formattedOutput,
          isError,
          durationMs: Date.now() - startedAt,
        });

        workingMessages.push({
          role: 'tool',
          tool_call_id: callId,
          name: toolName,
          content: toolResponseText,
        });
      }
    }

    // If the tool loop hit maxSteps while the model was still requesting tools,
    // ask for one final answer with tools disabled.
    const finalTurn = await this.runSingleCompletion(workingMessages, undefined, toolLogs);
    if (!finalTurn || isCancelled()) return lastOutput;

    return {
      result: finalTurn.completionResult,
      rawContent: finalTurn.rawContent,
      rawReasoning: [...toolLogs, finalTurn.completionResult.reasoning_content || finalTurn.rawReasoning]
        .filter(Boolean)
        .join('\n\n'),
      promptTokens: finalTurn.promptTokens,
      toolCalls: [...executedTools],
    };
  }
}
