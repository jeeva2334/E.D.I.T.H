import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ThinkingOrb, VoiceOrb } from 'expo-thinking-orbs';
import {
  ArrowUp,
  ChartColumnIncreasing,
  Code,
  Image as ImageIcon,
  Lightbulb,
  type LucideIcon,
  Menu,
  Mic,
  Minus,
  Plus,
  Square,
  SquarePen,
  X,
} from 'lucide-react-native';
import { type ComponentRef, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatMessageList } from '@/components/chat-message-list';
import { SideDrawer } from '@/components/side-drawer';
import { TouchSlider } from '@/components/touch-slider';
import { VoiceSheet } from '@/components/voice-sheet';
import { Colors, MaxContentWidth } from '@/constants/theme';
import { ModelContext } from '@/context/ai';
import { VoiceContext } from '@/context/voice';
import { useIsDark, useTheme } from '@/hooks/use-theme';
import { useVoiceSession } from '@/hooks/use-voice-session';

type SuggestionChip = {
  id: string;
  label: string;
  promptPrefix: string;
  Icon: LucideIcon;
};

const SUGGESTIONS: SuggestionChip[] = [
  {
    id: 'brainstorm',
    label: 'Brainstorm ideas',
    promptPrefix: 'Brainstorm creative ideas for ',
    Icon: Lightbulb,
  },
  {
    id: 'image',
    label: 'Create an image',
    promptPrefix: 'Create an image of ',
    Icon: ImageIcon,
  },
  {
    id: 'analyze',
    label: 'Analyze data',
    promptPrefix: 'Analyze this data: ',
    Icon: ChartColumnIncreasing,
  },
  {
    id: 'code',
    label: 'Write code',
    promptPrefix: 'Write clean code to ',
    Icon: Code,
  },
];

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const theme = useTheme();
  const isDark = useIsDark();
  const orbTheme = isDark ? 'dark' : 'light';
  const styles = useMemo(() => createStyles(theme), [theme]);

  const voiceSession = useVoiceSession();
  const {
    model: activeModelUri,
    loading: isLoadingModel,
    loadProgress,
    aiWorking: isGenerating,
    isModelReady,
    usingGpu,
    error: modelError,
    messages,
    sessions,
    activeSessionId,
    recentModels,
    thinkTokens,
    maxThinkTokens,
    activeContextTokens,
    contextUsedTokens,
    setThinkTokens,
    chatCompletion,
    repeatCompletion,
    stopCompletion,
    clearMessages,
    openSession,
    deleteSession,
    clearAllSessions,
    reloadLastModel,
    clearError: clearModelError,
  } = useContext(ModelContext);
  const { isOffloaded: isTtsOffloaded, reloadTts } = useContext(VoiceContext);

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isVoiceSheetOpen, setIsVoiceSheetOpen] = useState(false);
  const [isOrbMenuOpen, setIsOrbMenuOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleOpenOrbMenu = useCallback(() => {
    Keyboard.dismiss();
    setIsOrbMenuOpen(true);
  }, []);

  const handleOpenDrawer = useCallback(() => {
    Keyboard.dismiss();
    setIsDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setIsDrawerOpen(false);
  }, []);

  const handleChipPress = (chip: SuggestionChip) => {
    setPrompt(chip.promptPrefix);
    setStatusNotice(null);
    inputRef.current?.focus();
  };

  const handleOpenVoiceSheet = async () => {
    Keyboard.dismiss();
    clearModelError();
    setStatusNotice(null);
    voiceSession.resetTranscript();
    setIsVoiceSheetOpen(true);
    await voiceSession.startListening();
  };

  const handleCloseVoiceSheet = () => {
    voiceSession.stopListening();
    setIsVoiceSheetOpen(false);
    if (voiceSession.transcript) {
      setPrompt(voiceSession.transcript);
    }
  };

  const handleSwitchToKeyboard = () => {
    voiceSession.stopListening();
    setIsVoiceSheetOpen(false);
    if (voiceSession.transcript) {
      setPrompt(voiceSession.transcript);
    }
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const hasSavedAgentModel = Boolean(activeModelUri || recentModels[0]?.uri);

  const sendPromptText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    if (isLoadingModel) {
      setPrompt(trimmed);
      setStatusNotice(`Model is still loading (${loadProgress}%)...`);
      return;
    }

    if (!isModelReady) {
      setPrompt(trimmed);
      if (hasSavedAgentModel) {
        const executeLoadAndSend = async () => {
          setStatusNotice('Reloading model into memory...');
          const loaded = await reloadLastModel();
          if (loaded) {
            setStatusNotice(null);
            Keyboard.dismiss();
            clearModelError();
            setPrompt('');
            await chatCompletion(trimmed);
          }
        };

        if (Platform.OS === 'web') {
          setStatusNotice('Models are not loaded in memory. Tap to reload.');
          void executeLoadAndSend();
          return;
        }

        Alert.alert(
          'Models not loaded',
          isTtsOffloaded
            ? 'The chat model and TTS are currently offloaded from memory. Load the chat model now and send your message?'
            : 'The chat model is not currently loaded in memory. Load it now and send your message?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Load & Send',
              onPress: () => {
                void executeLoadAndSend();
              },
            },
          ],
        );
        return;
      }

      setStatusNotice('Load a local .gguf chat model in Model Settings first.');
      router.push('/model-settings');
      return;
    }

    Keyboard.dismiss();
    setStatusNotice(null);
    clearModelError();
    setPrompt('');

    await chatCompletion(trimmed);
  };

  const handleConfirmVoiceTranscript = () => {
    const dictated = voiceSession.transcript.trim();
    voiceSession.stopListening();
    setIsVoiceSheetOpen(false);
    voiceSession.resetTranscript();
    if (dictated) {
      void sendPromptText(dictated);
    }
  };

  const handleNewChat = () => {
    void clearMessages();
    setPrompt('');
    setStatusNotice(null);
  };

  const handleOpenVoiceSheetRef = useRef(handleOpenVoiceSheet);
  useEffect(() => {
    handleOpenVoiceSheetRef.current = handleOpenVoiceSheet;
  });

  useEffect(() => {
    const dispatchAction = (action: string) => {
      setIsDrawerOpen(false);
      setIsOrbMenuOpen(false);

      if (action === 'voice') {
        void handleOpenVoiceSheetRef.current();
        return;
      }
      if (action === 'tools') {
        router.push('/tools');
        return;
      }
      if (action === 'mcp') {
        router.push('/mcp');
        return;
      }
      if (action === 'customization') {
        router.push('/customization');
        return;
      }
      if (action === 'history') {
        router.push('/history');
        return;
      }
      if (action === 'modelSettings') {
        router.push('/model-settings');
        return;
      }
      if (action === 'settings') {
        router.push('/settings');
        return;
      }
      if (action === 'newChat') {
        void clearMessages();
        setPrompt('');
        setStatusNotice(null);
        setTimeout(() => {
          inputRef.current?.focus();
        }, 180);
        return;
      }
      if (action === 'chat') {
        setTimeout(() => {
          inputRef.current?.focus();
        }, 180);
      }
    };

    const dispatchUrl = (url: string | null | undefined) => {
      if (!url) return;
      try {
        const parsed = Linking.parse(url);
        const action = parsed.queryParams?.widgetAction;
        if (typeof action === 'string' && action.length > 0) {
          dispatchAction(action);
        }
      } catch {
        // Ignore malformed deep links.
      }
    };

    void Linking.getInitialURL().then(dispatchUrl);
    const subscription = Linking.addEventListener('url', (event) => {
      dispatchUrl(event.url);
    });
    return () => {
      subscription.remove();
    };
  }, [clearMessages, router]);

  const handleActionPress = async () => {
    if (isGenerating) {
      await stopCompletion();
      return;
    }

    const trimmed = prompt.trim();
    if (!trimmed) {
      await handleOpenVoiceSheet();
      return;
    }

    await sendPromptText(trimmed);
  };

  const activeRecentModel = recentModels.find((m) => m.uri === activeModelUri);
  const activeModelName = activeRecentModel?.name ?? null;

  const contextLeftTokens = Math.max(0, activeContextTokens - contextUsedTokens);
  const contextUsedPct =
    activeContextTokens > 0
      ? Math.min(100, Math.round((contextUsedTokens / activeContextTokens) * 100))
      : 0;
  const thinkStep = Math.max(64, Math.round(maxThinkTokens / 12));
  const thinkDragStep = Math.max(16, Math.round(maxThinkTokens / 100));
  const thinkPresets = [
    { key: 'none', label: 'None', value: 0 },
    { key: 'low', label: 'Low', value: Math.round(maxThinkTokens * 0.2) },
    { key: 'medium', label: 'Med', value: Math.round(maxThinkTokens * 0.45) },
    { key: 'high', label: 'High', value: Math.round(maxThinkTokens * 0.75) },
    { key: 'max', label: 'Max', value: maxThinkTokens },
  ];
  const thinkLabel =
    thinkTokens === 0
      ? 'None (0 tok)'
      : thinkTokens >= maxThinkTokens
        ? `Max (${maxThinkTokens} tok)`
        : `${thinkTokens} / ${maxThinkTokens} tok`;

  const hasPromptText = prompt.trim().length > 0;
  const hasMessages = messages.length > 0;

  return (
    <>
      <SideDrawer
        visible={isDrawerOpen}
        openGestureEnabled={!isVoiceSheetOpen}
        sessions={sessions}
        activeSessionId={activeSessionId}
        isModelReady={isModelReady}
        isLoadingModel={isLoadingModel}
        usingGpu={usingGpu}
        onOpen={handleOpenDrawer}
        onClose={handleCloseDrawer}
        onOpenSettings={() => {
          setIsDrawerOpen(false);
          router.push('/settings');
        }}
        onNewChat={handleNewChat}
        onSelectSession={(sessionId) => {
          void openSession(sessionId);
        }}
        onDeleteSession={(sessionId) => {
          void deleteSession(sessionId);
        }}
        onClearAllSessions={() => {
          void clearAllSessions();
        }}>
        <View style={styles.screen}>
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.frame}>
              {/* Minimal Top Bar: Side Drawer trigger on left, E.D.I.T.H center, New Chat on right */}
              <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open menu drawer"
                  onPress={handleOpenDrawer}
                  style={({ pressed }) => [
                    styles.circleIconButton,
                    pressed && styles.pressed,
                  ]}>
                  <Menu size={20} color={theme.text} strokeWidth={2} />
                </Pressable>

            {!hasMessages ? (
              <Text style={styles.brandTitle}>E.D.I.T.H</Text>
            ) : null}

            {hasMessages ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="New chat"
                onPress={handleNewChat}
                style={({ pressed }) => [
                  styles.circleIconButton,
                  pressed && styles.pressed,
                ]}>
                <SquarePen size={18} color={theme.text} strokeWidth={2} />
              </Pressable>
            ) : (
              <View style={styles.headerSpacer} />
            )}
          </View>

          {/* Main Content: Chat Feed or Empty Home Hero */}
          {hasMessages ? (
            <ChatMessageList
              messages={messages}
              isGenerating={isGenerating}
              onRepeat={(messageId) => {
                void repeatCompletion(messageId);
              }}
            />
          ) : (
            <View style={styles.hero}>
              {isLoadingModel ? (
                <ThinkingOrb
                  state="composing"
                  size={228}
                  theme={orbTheme}
                  color={theme.orbColor}
                  colorTo={theme.orbColorTo}
                />
              ) : (
                <VoiceOrb
                  state="idle"
                  size={228}
                  theme={orbTheme}
                  color={theme.orbColor}
                  colorTo={theme.orbColorTo}
                />
              )}
              <Text style={styles.heroTitle}>
                {isLoadingModel
                  ? `Loading model\n(${loadProgress}%)`
                  : 'What can I create\nfor you today?'}
              </Text>
            </View>
          )}

          {/* Bottom Controls */}
          <View
            style={[
              styles.bottomArea,
              { paddingBottom: Math.max(insets.bottom, 12) + 6 },
            ]}>
            {modelError || statusNotice ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dismiss status message"
                onPress={() => {
                  clearModelError();
                  setStatusNotice(null);
                }}
                style={[
                  styles.noticePill,
                  modelError ? styles.noticeError : styles.noticeInfo,
                ]}>
                <Text
                  style={[
                    styles.noticeText,
                    modelError ? styles.noticeTextError : styles.noticeTextInfo,
                  ]}
                  numberOfLines={1}>
                  {modelError ?? statusNotice}
                </Text>
              </Pressable>
            ) : !isLoadingModel && (!isModelReady || isTtsOffloaded) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reload offloaded models into memory"
                onPress={() => {
                  if (!isModelReady && hasSavedAgentModel) {
                    void reloadLastModel();
                  } else if (!isModelReady) {
                    router.push('/model-settings');
                  }
                  if (isTtsOffloaded) {
                    void reloadTts();
                  }
                }}
                style={[styles.noticePill, styles.noticeWarning]}>
                <Text style={[styles.noticeText, styles.noticeTextWarning]} numberOfLines={1}>
                  {!isModelReady && hasSavedAgentModel
                    ? 'Models not loaded in memory • Tap to reload'
                    : !isModelReady
                      ? 'No chat model loaded • Tap to select .gguf'
                      : 'TTS model offloaded • Loads automatically when spoken'}
                </Text>
              </Pressable>
            ) : null}

            {!hasMessages ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.chipsScroll}>
                {SUGGESTIONS.map((chip) => (
                  <Pressable
                    key={chip.id}
                    accessibilityRole="button"
                    accessibilityLabel={chip.label}
                    onPress={() => handleChipPress(chip)}
                    style={({ pressed }) => [
                      styles.suggestionChip,
                      pressed && styles.pressed,
                    ]}>
                    <View style={styles.chipIconCircle}>
                      <chip.Icon size={16} color={theme.primaryText} strokeWidth={2} />
                    </View>
                    <Text style={styles.chipLabel}>{chip.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            <View style={styles.composerWrapper}>
              <View style={styles.composerBar}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Context memory and thinking level"
                  hitSlop={6}
                  onPress={handleOpenOrbMenu}
                  style={({ pressed }) => [styles.orbButton, pressed && styles.pressed]}>
                  <VoiceOrb
                    state="idle"
                    size={38}
                    theme={orbTheme}
                    color={theme.orbColor}
                    colorTo={theme.orbColorTo}
                  />
                </Pressable>

                <TextInput
                  ref={inputRef}
                  style={styles.input}
                  value={prompt}
                  onChangeText={setPrompt}
                  placeholder="Ask me anything"
                  placeholderTextColor={theme.placeholder}
                  keyboardAppearance={isDark ? 'dark' : 'light'}
                  returnKeyType="send"
                  onSubmitEditing={() => {
                    void handleActionPress();
                  }}
                  accessibilityLabel="Ask me anything"
                />

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    isGenerating
                      ? 'Stop generation'
                      : hasPromptText
                        ? 'Send prompt'
                        : 'Voice input'
                  }
                  onPress={() => {
                    void handleActionPress();
                  }}
                  style={({ pressed }) => [
                    styles.actionButton,
                    pressed && styles.pressed,
                  ]}>
                  {isGenerating ? (
                    <Square size={18} color={theme.onPrimary} fill={theme.onPrimary} strokeWidth={2} />
                  ) : hasPromptText ? (
                    <ArrowUp size={20} color={theme.onPrimary} strokeWidth={2.2} />
                  ) : (
                    <Mic size={20} color={theme.onPrimary} strokeWidth={2} />
                  )}
                </Pressable>
              </View>
            </View>
          </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </SideDrawer>

      <VoiceSheet
        visible={isVoiceSheetOpen}
        modelLabel={activeModelName ? `Voice ${activeModelName}` : 'Voice EDITH'}
        isListening={voiceSession.isListening}
        committedTranscript={voiceSession.committedTranscript}
        partialTranscript={voiceSession.partialTranscript}
        waveform={voiceSession.waveform}
        amplitude={voiceSession.amplitude}
        voiceError={voiceSession.voiceError}
        onStartListening={() => {
          void voiceSession.startListening();
        }}
        onStopListening={voiceSession.stopListening}
        onResetTranscript={() => {
          voiceSession.resetTranscript();
          if (!voiceSession.isListening) {
            void voiceSession.startListening();
          }
        }}
        onOpenOptions={() => {
          voiceSession.stopListening();
          setIsVoiceSheetOpen(false);
          router.push('/settings');
        }}
        onSwitchToKeyboard={handleSwitchToKeyboard}
        onConfirmTranscript={handleConfirmVoiceTranscript}
        onClose={handleCloseVoiceSheet}
      />

      <Modal
        visible={isOrbMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsOrbMenuOpen(false)}>
        <View style={styles.orbMenuBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            style={StyleSheet.absoluteFill}
            onPress={() => setIsOrbMenuOpen(false)}
          />
          <View
            style={[
              styles.orbMenuCard,
              { marginBottom: Math.max(insets.bottom, 12) + 76 },
            ]}>
            <View style={styles.orbMenuHeader}>
              <View style={styles.orbMenuTitleRow}>
                <View
                  style={[
                    styles.orbMenuDot,
                    { backgroundColor: isModelReady ? theme.primary : theme.mutedDot },
                  ]}
                />
                <Text style={styles.orbMenuTitle} numberOfLines={1}>
                  {activeModelName ?? 'No model loaded'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close context menu"
                onPress={() => setIsOrbMenuOpen(false)}
                style={({ pressed }) => [styles.orbMenuCloseBtn, pressed && styles.pressed]}>
                <X size={16} color={theme.text} strokeWidth={2} />
              </Pressable>
            </View>

            {/* Context Left in Memory */}
            <View style={styles.orbMenuSection}>
              <View style={styles.orbMenuRow}>
                <Text style={styles.orbMenuLabel}>Context Left in Memory</Text>
                <Text style={styles.orbMenuValue}>
                  {isModelReady
                    ? `${contextLeftTokens.toLocaleString()} / ${activeContextTokens.toLocaleString()} tok`
                    : 'Not loaded'}
                </Text>
              </View>

              <View style={styles.memoryTrack}>
                <View style={[styles.memoryFill, { width: `${contextUsedPct}%` }]} />
              </View>

              <View style={styles.orbMenuRow}>
                <Text style={styles.orbMenuSubText}>
                  {isModelReady
                    ? `${contextUsedTokens.toLocaleString()} used (${contextUsedPct}%)`
                    : 'Load a .gguf model in Settings'}
                </Text>
                {isModelReady ? (
                  <Text style={styles.orbMenuSubText}>{usingGpu ? 'GPU' : 'CPU'}</Text>
                ) : null}
              </View>
            </View>

            <View style={styles.orbMenuDivider} />

            {/* Thinking Level */}
            <View style={styles.orbMenuSection}>
              <View style={styles.orbMenuRow}>
                <Text style={styles.orbMenuLabel}>Think Level</Text>
                <Text style={styles.orbMenuValue}>{thinkLabel}</Text>
              </View>

              <View style={styles.presetRow}>
                {thinkPresets.map((preset) => {
                  const isSelected =
                    preset.key === 'none'
                      ? thinkTokens === 0
                      : preset.key === 'max'
                        ? thinkTokens >= maxThinkTokens
                        : Math.abs(thinkTokens - preset.value) <=
                            Math.round(thinkStep / 2) &&
                          thinkTokens > 0 &&
                          thinkTokens < maxThinkTokens;

                  return (
                    <Pressable
                      key={preset.key}
                      accessibilityRole="button"
                      accessibilityLabel={`Set think level to ${preset.label}`}
                      onPress={() => setThinkTokens(preset.value)}
                      style={({ pressed }) => [
                        styles.presetChip,
                        isSelected && styles.presetChipActive,
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.presetText,
                          isSelected && styles.presetTextActive,
                        ]}>
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.stepperRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Decrease think level"
                  disabled={thinkTokens <= 0}
                  onPress={() => setThinkTokens(Math.max(0, thinkTokens - thinkStep))}
                  style={({ pressed }) => [
                    styles.stepperBtn,
                    thinkTokens <= 0 && styles.disabled,
                    pressed && styles.pressed,
                  ]}>
                  <Minus size={15} color={theme.text} strokeWidth={2.2} />
                </Pressable>

                <TouchSlider
                  value={thinkTokens}
                  min={0}
                  max={maxThinkTokens}
                  step={thinkDragStep}
                  accessibilityLabel="Think level slider"
                  onValueChange={setThinkTokens}
                />

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Increase think level"
                  disabled={thinkTokens >= maxThinkTokens}
                  onPress={() =>
                    setThinkTokens(Math.min(maxThinkTokens, thinkTokens + thinkStep))
                  }
                  style={({ pressed }) => [
                    styles.stepperBtn,
                    thinkTokens >= maxThinkTokens && styles.disabled,
                    pressed && styles.pressed,
                  ]}>
                  <Plus size={15} color={theme.text} strokeWidth={2.2} />
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.screen,
    alignItems: 'center',
  },
  flex: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    justifyContent: 'space-between',
  },
  header: {
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerSpacer: {
    width: 44,
    height: 44,
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 2.2,
    color: theme.text,
  },
  circleIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  heroTitle: {
    marginTop: 18,
    fontSize: 31,
    lineHeight: 38,
    fontWeight: '600',
    letterSpacing: -0.7,
    color: theme.text,
    textAlign: 'center',
  },
  bottomArea: {
    gap: 12,
  },
  noticePill: {
    alignSelf: 'center',
    maxWidth: '88%',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  noticeInfo: {
    backgroundColor: theme.surfaceAccent,
  },
  noticeWarning: {
    backgroundColor: theme.warningBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.warningBorder,
  },
  noticeError: {
    backgroundColor: theme.errorBg,
  },
  noticeText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  noticeTextInfo: {
    color: theme.primaryText,
  },
  noticeTextWarning: {
    color: theme.warningText,
  },
  noticeTextError: {
    color: theme.errorText,
  },
  chipsScroll: {
    paddingHorizontal: 16,
    gap: 10,
  },
  suggestionChip: {
    height: 46,
    backgroundColor: theme.surface,
    borderRadius: 23,
    paddingLeft: 8,
    paddingRight: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  chipIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.surfaceAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipLabel: {
    fontSize: 14.5,
    fontWeight: '500',
    letterSpacing: -0.15,
    color: theme.text,
  },
  composerWrapper: {
    paddingHorizontal: 16,
  },
  composerBar: {
    minHeight: 60,
    backgroundColor: theme.surface,
    borderRadius: 30,
    paddingLeft: 10,
    paddingRight: 7,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  input: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    color: theme.text,
    paddingVertical: 6,
  },
  orbButton: {
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbMenuBackdrop: {
    flex: 1,
    backgroundColor: theme.backdrop,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  orbMenuCard: {
    width: '100%',
    maxWidth: MaxContentWidth,
    backgroundColor: theme.surface,
    borderRadius: 24,
    padding: 16,
    gap: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  orbMenuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  orbMenuTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  orbMenuDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  orbMenuTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: theme.text,
  },
  orbMenuCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbMenuSection: {
    gap: 8,
  },
  orbMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  orbMenuLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: theme.text,
  },
  orbMenuValue: {
    fontSize: 12.5,
    fontWeight: '600',
    color: theme.primaryText,
  },
  orbMenuSubText: {
    fontSize: 11.5,
    color: theme.textMuted,
  },
  memoryTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.track,
    overflow: 'hidden',
  },
  memoryFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: theme.primary,
  },
  orbMenuDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.border,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 6,
  },
  presetChip: {
    flex: 1,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
  },
  presetChipActive: {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
  },
  presetText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.textChip,
  },
  presetTextActive: {
    color: theme.onPrimary,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepperBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.98 }],
  },
  });
}
