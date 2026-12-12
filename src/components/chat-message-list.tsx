import { requireOptionalNativeModule } from 'expo';
import { ThinkingOrb } from 'expo-thinking-orbs';
import { Check, ChevronDown, ChevronRight, Copy, RotateCcw, Square, Volume2, Wrench } from 'lucide-react-native';
import { Fragment, memo, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useMarkdown, type MarkedStyles } from 'react-native-marked';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import type { ToolCallRecord } from '@/agent/tools/types';
import { Colors } from '@/constants/theme';
import { VoiceContext } from '@/context/voice';
import { useIsDark, useTheme } from '@/hooks/use-theme';

export type AssistantPhase = 'thinking' | 'streaming' | 'done';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinking?: string;
  phase?: AssistantPhase;
  tokensPerSecond?: number;
  toolCalls?: ToolCallRecord[];
};

function formatTokensPerSecond(tps?: number): string | null {
  if (typeof tps !== 'number' || !Number.isFinite(tps) || tps <= 0) return null;
  const formatted = tps >= 10 ? Math.round(tps) : Number(tps.toFixed(1));
  return `${formatted}/tps`;
}

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];

function createMarkdownStyles(theme: AppTheme): MarkedStyles {
  return {
    text: {
      fontSize: 15.5,
      lineHeight: 23,
      color: theme.text,
    },
    paragraph: {
      marginVertical: 5,
    },
    strong: {
      fontWeight: '700',
      color: theme.textStrong,
    },
    em: {
      fontStyle: 'italic',
      color: theme.text,
    },
    h1: {
      fontSize: 22,
      lineHeight: 28,
      fontWeight: '700',
      color: theme.textStrong,
      marginTop: 10,
      marginBottom: 6,
    },
    h2: {
      fontSize: 18.5,
      lineHeight: 25,
      fontWeight: '700',
      color: theme.textStrong,
      marginTop: 10,
      marginBottom: 4,
    },
    h3: {
      fontSize: 16.5,
      lineHeight: 23,
      fontWeight: '600',
      color: theme.text,
      marginTop: 8,
      marginBottom: 4,
    },
    list: {
      marginVertical: 4,
    },
    li: {
      fontSize: 15.5,
      lineHeight: 23,
      color: theme.text,
    },
    codespan: {
      backgroundColor: theme.codespanBg,
      color: theme.primaryText,
      fontSize: 13.5,
      paddingHorizontal: 4,
      borderRadius: 4,
    },
    code: {
      backgroundColor: theme.codeBg,
      borderRadius: 14,
      padding: 12,
      marginVertical: 6,
    },
    codeText: {
      fontSize: 13.5,
      lineHeight: 20,
      color: theme.text,
    },
    blockquote: {
      borderLeftWidth: 3,
      borderLeftColor: theme.primary,
      backgroundColor: theme.blockquoteBg,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      marginVertical: 6,
    },
    link: {
      color: theme.primaryText,
      textDecorationLine: 'underline',
    },
    hr: {
      backgroundColor: theme.border,
      height: StyleSheet.hairlineWidth,
      marginVertical: 10,
    },
  };
}

function createThinkingMarkdownStyles(theme: AppTheme, base: MarkedStyles): MarkedStyles {
  return {
    ...base,
    text: {
      fontSize: 13.5,
      lineHeight: 20,
      color: theme.thinkingText,
    },
    paragraph: {
      marginVertical: 3,
    },
    strong: {
      fontWeight: '700',
      color: theme.text,
    },
    em: {
      fontStyle: 'italic',
      color: theme.thinkingText,
    },
    h1: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '700',
      color: theme.text,
      marginTop: 6,
      marginBottom: 3,
    },
    h2: {
      fontSize: 15,
      lineHeight: 21,
      fontWeight: '700',
      color: theme.text,
      marginTop: 6,
      marginBottom: 2,
    },
    h3: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
      color: theme.text,
      marginTop: 4,
      marginBottom: 2,
    },
    li: {
      fontSize: 13.5,
      lineHeight: 20,
      color: theme.thinkingText,
    },
    codespan: {
      backgroundColor: theme.thinkingCodespanBg,
      color: theme.primaryText,
      fontSize: 12.5,
      paddingHorizontal: 4,
      borderRadius: 4,
    },
    code: {
      backgroundColor: theme.thinkingCodeBg,
      borderRadius: 10,
      padding: 10,
      marginVertical: 4,
    },
    codeText: {
      fontSize: 12.5,
      lineHeight: 18,
      color: theme.text,
    },
    blockquote: {
      borderLeftWidth: 2.5,
      borderLeftColor: theme.primary,
      backgroundColor: theme.thinkingBlockquoteBg,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 6,
      marginVertical: 4,
    },
  };
}

function AnimatedThinkingLabel({
  active,
  style,
}: {
  active: boolean;
  style: ReturnType<typeof createStyles>['thinkingLabel'];
}) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!active || reducedMotion) {
      opacity.value = 1;
      return;
    }

    opacity.value = withRepeat(
      withTiming(0.42, {
        duration: 850,
        easing: Easing.inOut(Easing.sin),
      }),
      -1,
      true,
    );
  }, [active, opacity, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.Text style={[style, animatedStyle]}>
      {active ? 'Thinking' : 'Thought process'}
    </Animated.Text>
  );
}

const MarkdownContent = memo(function MarkdownContent({
  content,
  markdownStyles,
  colorScheme,
  wrapStyle,
}: {
  content: string;
  markdownStyles: MarkedStyles;
  colorScheme: 'light' | 'dark';
  wrapStyle: ReturnType<typeof createStyles>['markdownWrap'];
}) {
  const elements = useMarkdown(content, {
    colorScheme,
    styles: markdownStyles,
    selectable: true,
  });

  return (
    <View style={wrapStyle}>
      {elements.map((element, index) => (
        <Fragment key={index}>{element}</Fragment>
      ))}
    </View>
  );
});

const AssistantMessageRow = memo(function AssistantMessageRow({
  item,
  canRepeat,
  repeatDisabled,
  onRepeat,
  theme,
  isDark,
  styles,
  markdownStyles,
  thinkingMarkdownStyles,
}: {
  item: ChatMessage;
  canRepeat: boolean;
  repeatDisabled: boolean;
  onRepeat?: (messageId: string) => void;
  theme: AppTheme;
  isDark: boolean;
  styles: ReturnType<typeof createStyles>;
  markdownStyles: MarkedStyles;
  thinkingMarkdownStyles: MarkedStyles;
}) {
  const [showThinking, setShowThinking] = useState(false);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
    isPlaying,
    isLoading: isVoiceLoading,
    activeTargetId,
    playSound,
    stopSound,
  } = useContext(VoiceContext);

  const isThisVoiceLoading = isVoiceLoading && activeTargetId === item.id;
  const isThisVoicePlaying = isPlaying && activeTargetId === item.id;

  const handleToggleSpeak = () => {
    if (isThisVoiceLoading || isThisVoicePlaying) {
      stopSound();
      return;
    }
    const text = item.content.trim();
    if (!text) return;
    void playSound(text, { targetId: item.id });
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    const text = item.content.trim();
    if (!text) return;

    if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExpoClipboard')) {
      Alert.alert(
        'Rebuild required',
        'ExpoClipboard is not in this dev build yet. Run "npx expo run:android" to enable clipboard copying.',
      );
      return;
    }

    const Clipboard = await import('expo-clipboard');
    await Clipboard.setStringAsync(text);
    setCopied(true);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(false);
    }, 1800);
  };

  const phase: AssistantPhase = item.phase ?? 'done';
  const hasThinkingText = Boolean(item.thinking && item.thinking.trim().length > 0);
  const hasAnswerText = item.content.trim().length > 0;
  const showThinkingToggle = phase === 'thinking' || hasThinkingText;
  const tpsLabel = formatTokensPerSecond(item.tokensPerSecond);
  const toolCalls = item.toolCalls ?? [];
  const showToolCalls = phase === 'done' && toolCalls.length > 0;
  const showRepeatAction = canRepeat && Boolean(onRepeat);
  const showActionsRow =
    phase === 'done' && (hasAnswerText || showRepeatAction || Boolean(tpsLabel));

  const toggleToolExpanded = (key: string) => {
    setExpandedTools((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const orbTheme = isDark ? 'dark' : 'light';

  return (
    <View style={styles.assistantBlock}>
      {showThinkingToggle ? (
        <View style={styles.thinkingSection}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              showThinking ? 'Hide thinking process' : 'Show thinking process'
            }
            onPress={() => setShowThinking((prev) => !prev)}
            style={({ pressed }) => [
              styles.thinkingHeader,
              pressed && styles.pressed,
            ]}>
            {phase === 'thinking' ? (
              <ThinkingOrb
                state="solving"
                size={24}
                theme={orbTheme}
                color={theme.orbColor}
                colorTo={theme.orbColorTo}
              />
            ) : null}

            <AnimatedThinkingLabel active={phase === 'thinking'} style={styles.thinkingLabel} />

            {showThinking ? (
              <ChevronDown size={15} color={theme.textSecondary} strokeWidth={2} />
            ) : (
              <ChevronRight size={15} color={theme.textSecondary} strokeWidth={2} />
            )}
          </Pressable>

          {showThinking ? (
            <View style={styles.thinkingBody}>
              {hasThinkingText && item.thinking ? (
                <MarkdownContent
                  content={item.thinking}
                  markdownStyles={thinkingMarkdownStyles}
                  colorScheme={orbTheme}
                  wrapStyle={styles.markdownWrap}
                />
              ) : (
                <Text style={styles.thinkingText}>Reasoning in progress...</Text>
              )}
            </View>
          ) : null}
        </View>
      ) : null}

      {phase === 'streaming' ? (
        <View style={styles.streamingOrbRow}>
          <ThinkingOrb
            state="working"
            size={24}
            theme={orbTheme}
            color={theme.orbColor}
            colorTo={theme.orbColorTo}
          />
        </View>
      ) : null}

      {hasAnswerText ? (
        <MarkdownContent
          content={item.content}
          markdownStyles={markdownStyles}
          colorScheme={orbTheme}
          wrapStyle={styles.markdownWrap}
        />
      ) : null}

      {showToolCalls ? (
        <View style={styles.toolCallsSection}>
          {toolCalls.map((toolCall, idx) => {
            const toolKey = `${toolCall.id}-${idx}`;
            const isExpanded = Boolean(expandedTools[toolKey]);
            return (
              <View key={toolKey} style={styles.toolCallCard}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${isExpanded ? 'Collapse' : 'Expand'} tool ${toolCall.name}`}
                  onPress={() => toggleToolExpanded(toolKey)}
                  style={({ pressed }) => [
                    styles.toolCallHeader,
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.toolCallTitleRow}>
                    <Wrench size={12} color={theme.textMuted} strokeWidth={2} />
                    <Text style={styles.toolCallName} numberOfLines={1}>
                      {toolCall.name}
                    </Text>
                    {typeof toolCall.durationMs === 'number' ? (
                      <Text style={styles.toolCallMeta}>
                        • {toolCall.durationMs}ms
                      </Text>
                    ) : null}
                  </View>
                  {isExpanded ? (
                    <ChevronDown size={13} color={theme.textMuted} strokeWidth={2} />
                  ) : (
                    <ChevronRight size={13} color={theme.textMuted} strokeWidth={2} />
                  )}
                </Pressable>

                {isExpanded ? (
                  <View style={styles.toolCallDetails}>
                    <Text style={styles.toolCallDetailLabel}>Input</Text>
                    <Text style={styles.toolCallDetailText} selectable>
                      {toolCall.input || '{}'}
                    </Text>
                    <Text style={styles.toolCallDetailLabel}>
                      {toolCall.isError ? 'Error' : 'Response'}
                    </Text>
                    <Text
                      style={[
                        styles.toolCallDetailText,
                        toolCall.isError && styles.toolCallErrorText,
                      ]}
                      selectable>
                      {toolCall.output || '(empty)'}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {showActionsRow ? (
        <View style={styles.actionsRow}>
          {hasAnswerText ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copied ? 'Response copied' : 'Copy response'}
                hitSlop={6}
                onPress={() => {
                  void handleCopy();
                }}
                style={({ pressed }) => [
                  styles.iconActionButton,
                  pressed && styles.pressed,
                ]}>
                {copied ? (
                  <Check size={14} color={theme.primaryText} strokeWidth={2.2} />
                ) : (
                  <Copy size={14} color={theme.textSecondary} strokeWidth={2} />
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isThisVoicePlaying
                    ? 'Stop reading aloud'
                    : isThisVoiceLoading
                      ? 'Generating speech'
                      : 'Read response aloud'
                }
                hitSlop={6}
                onPress={handleToggleSpeak}
                style={({ pressed }) => [
                  styles.iconActionButton,
                  pressed && styles.pressed,
                ]}>
                {isThisVoiceLoading ? (
                  <ActivityIndicator size={12} color={theme.primaryText} />
                ) : isThisVoicePlaying ? (
                  <Square
                    size={12}
                    color={theme.primaryText}
                    fill={theme.primaryText}
                    strokeWidth={2}
                  />
                ) : (
                  <Volume2 size={14} color={theme.textSecondary} strokeWidth={2} />
                )}
              </Pressable>
            </>
          ) : null}

          {showRepeatAction ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Repeat response"
              disabled={repeatDisabled}
              hitSlop={6}
              onPress={() => {
                onRepeat?.(item.id);
              }}
              style={({ pressed }) => [
                styles.iconActionButton,
                pressed && styles.pressed,
                repeatDisabled && styles.disabled,
              ]}>
              <RotateCcw size={14} color={theme.textSecondary} strokeWidth={2} />
            </Pressable>
          ) : null}

          {tpsLabel ? <Text style={styles.tpsText}>{tpsLabel}</Text> : null}
        </View>
      ) : null}
    </View>
  );
});

export function ChatMessageList({
  messages,
  isGenerating = false,
  onRepeat,
}: {
  messages: ChatMessage[];
  isGenerating?: boolean;
  onRepeat?: (messageId: string) => void;
}) {
  const theme = useTheme();
  const isDark = useIsDark();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const markdownStyles = useMemo(() => createMarkdownStyles(theme), [theme]);
  const thinkingMarkdownStyles = useMemo(
    () => createThinkingMarkdownStyles(theme, markdownStyles),
    [markdownStyles, theme],
  );
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const shouldAutoScrollRef = useRef(true);
  const isUserDraggingRef = useRef(false);
  const lastTurnIdRef = useRef<string | null>(null);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceFromBottom =
      contentSize.height - (contentOffset.y + layoutMeasurement.height);

    if (isUserDraggingRef.current && distanceFromBottom > 48) {
      shouldAutoScrollRef.current = false;
    } else if (distanceFromBottom <= 32) {
      shouldAutoScrollRef.current = true;
    } else if (distanceFromBottom > 72) {
      shouldAutoScrollRef.current = false;
    }
  };

  useEffect(() => {
    if (messages.length === 0) {
      lastTurnIdRef.current = null;
      shouldAutoScrollRef.current = true;
      return;
    }

    let latestUserMsg: ChatMessage | undefined;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        latestUserMsg = messages[i];
        break;
      }
    }
    const latestTurnId = latestUserMsg?.id ?? messages[messages.length - 1]?.id ?? null;
    const isNewTurn = latestTurnId !== lastTurnIdRef.current;

    if (isNewTurn) {
      lastTurnIdRef.current = latestTurnId;
      shouldAutoScrollRef.current = true;
    }

    if (!shouldAutoScrollRef.current || isUserDraggingRef.current) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      if (!shouldAutoScrollRef.current || isUserDraggingRef.current) return;
      listRef.current?.scrollToEnd({ animated: isNewTurn });
    });
    return () => cancelAnimationFrame(frame);
  }, [messages]);

  return (
    <FlatList
      ref={listRef}
      data={messages}
      keyExtractor={(item) => item.id}
      style={styles.list}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={handleScroll}
      onScrollBeginDrag={() => {
        isUserDraggingRef.current = true;
      }}
      onScrollEndDrag={() => {
        isUserDraggingRef.current = false;
      }}
      renderItem={({ item, index }) => {
        if (item.role === 'user') {
          return (
            <View style={styles.userRow}>
              <View style={styles.userBubble}>
                <Text style={styles.userText}>{item.content}</Text>
              </View>
            </View>
          );
        }

        let hasPrecedingUser = false;
        for (let i = index - 1; i >= 0; i -= 1) {
          if (messages[i].role === 'user' && messages[i].content.trim().length > 0) {
            hasPrecedingUser = true;
            break;
          }
        }

        return (
          <AssistantMessageRow
            item={item}
            canRepeat={hasPrecedingUser}
            repeatDisabled={isGenerating}
            onRepeat={onRepeat}
            theme={theme}
            isDark={isDark}
            styles={styles}
            markdownStyles={markdownStyles}
            thinkingMarkdownStyles={thinkingMarkdownStyles}
          />
        );
      }}
    />
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  list: {
    flex: 1,
    width: '100%',
  },
  listContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 20,
    gap: 18,
  },
  userRow: {
    width: '100%',
    alignItems: 'flex-end',
  },
  userBubble: {
    maxWidth: '82%',
    backgroundColor: theme.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  userText: {
    fontSize: 15.5,
    lineHeight: 22,
    color: theme.text,
  },
  assistantBlock: {
    width: '100%',
    paddingRight: 8,
    gap: 8,
  },
  thinkingSection: {
    gap: 8,
  },
  thinkingHeader: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  thinkingLabel: {
    fontSize: 14.5,
    fontWeight: '600',
    color: theme.text,
    letterSpacing: -0.15,
  },
  thinkingBody: {
    backgroundColor: theme.blockquoteBg,
    borderLeftWidth: 2.5,
    borderLeftColor: theme.primary,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  thinkingText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: theme.thinkingText,
  },
  streamingOrbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 2,
  },
  markdownWrap: {
    width: '100%',
  },
  toolCallsSection: {
    gap: 6,
    marginTop: 2,
  },
  toolCallCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    backgroundColor: theme.surfaceElevated,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 6,
  },
  toolCallHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toolCallTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolCallName: {
    fontSize: 12.5,
    fontWeight: '500',
    color: theme.textMuted,
    flexShrink: 1,
  },
  toolCallMeta: {
    fontSize: 11.5,
    fontWeight: '400',
    color: theme.textMuted,
  },
  toolCallDetails: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.border,
    paddingTop: 6,
    gap: 4,
  },
  toolCallDetailLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  toolCallDetailText: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.textMuted,
  },
  toolCallErrorText: {
    color: theme.errorText,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 2,
  },
  iconActionButton: {
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tpsText: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: '500',
    color: theme.textMuted,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.72,
  },
  });
}
