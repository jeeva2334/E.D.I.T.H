import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ThinkingOrb } from 'expo-thinking-orbs';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import {
  ArrowLeft,
  ChevronRight,
  Cpu,
  History,
  Plug,
  Power,
  RefreshCw,
  Sliders,
  Wrench,
} from 'lucide-react-native';
import { useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { registry } from '@/agent/core/tools';
import { mcpManager } from '@/agent/mcp/manager';
import { Colors, MaxContentWidth } from '@/constants/theme';
import { ModelContext } from '@/context/ai';
import { VoiceContext } from '@/context/voice';
import { useIsDark, useTheme } from '@/hooks/use-theme';

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const isDark = useIsDark();
  const orbTheme = isDark ? 'dark' : 'light';
  const styles = useMemo(() => createStyles(theme), [theme]);

  const {
    model: activeModelUri,
    loading: isLoadingModel,
    loadProgress,
    isModelReady,
    usingGpu,
    recentModels,
    sessions,
    offloadModel,
    reloadLastModel,
  } = useContext(ModelContext);
  const {
    selectedVoice,
    isReady: isVoiceReady,
    isLoading: isVoiceLoading,
    isOffloaded: isTtsOffloaded,
    offloadTts,
    reloadTts,
  } = useContext(VoiceContext);

  const [toolCount, setToolCount] = useState(() => registry.listTools().length);
  const [mcpServerCount, setMcpServerCount] = useState(() => mcpManager.getServers().length);
  const [isTogglingMemory, setIsTogglingMemory] = useState(false);

  useEffect(() => {
    const unsubRegistry = registry.subscribe(() => {
      setToolCount(registry.listTools().length);
    });
    const unsubMcp = mcpManager.subscribe(() => {
      setMcpServerCount(mcpManager.getServers().length);
    });
    return () => {
      unsubRegistry();
      unsubMcp();
    };
  }, []);

  const activeModelName =
    recentModels.find((m) => m.uri === activeModelUri)?.name ?? null;
  const hasSavedAgentModel = Boolean(activeModelUri || recentModels[0]?.uri);
  const isAnyModelLoaded = isModelReady || isVoiceReady;
  const isMemoryBusy = isTogglingMemory || isLoadingModel || isVoiceLoading;

  const handleToggleOffload = async () => {
    if (isMemoryBusy) return;
    setIsTogglingMemory(true);
    try {
      if (isAnyModelLoaded) {
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          // Ignore if speech recognition is idle.
        }
        await Promise.all([offloadModel(), offloadTts()]);
      } else {
        await Promise.all([
          hasSavedAgentModel ? reloadLastModel() : Promise.resolve(false),
          reloadTts(),
        ]);
      }
    } finally {
      setIsTogglingMemory(false);
    }
  };

  const modelSubtitle = isLoadingModel
    ? `Loading model (${loadProgress}%)...`
    : isModelReady && activeModelName
      ? `${activeModelName} • ${usingGpu ? 'GPU' : 'CPU'}`
      : 'No model loaded in memory';

  const modelActionText = isLoadingModel
    ? `${loadProgress}%`
    : isModelReady
      ? 'Configure'
      : 'Load';

  return (
    <View style={styles.screen}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={styles.frame}>
        {/* Header */}
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}>
            <ArrowLeft size={20} color={theme.text} strokeWidth={2} />
          </Pressable>

          <Text style={styles.headerTitle}>Settings</Text>

          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 12 },
          ]}
          showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionLabel}>Memory</Text>

          <View style={styles.memoryCard}>
            <View style={styles.memoryTopRow}>
              <View style={styles.memoryInfo}>
                <Text style={styles.navTitle}>Models in Memory</Text>
                <Text style={styles.memorySubtitle}>
                  {isAnyModelLoaded
                    ? 'Offload Agent, TTS, and STT to free RAM. Models reload automatically when used.'
                    : 'All models are offloaded from RAM. Reload now or use any feature to load on demand.'}
                </Text>
              </View>
            </View>

            <View style={styles.memoryBadgesRow}>
              <View style={styles.memoryBadge}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: isLoadingModel
                        ? theme.warningDot
                        : isModelReady
                          ? theme.primary
                          : theme.mutedDot,
                    },
                  ]}
                />
                <Text style={styles.memoryBadgeText}>
                  Agent:{' '}
                  {isLoadingModel
                    ? `${loadProgress}%`
                    : isModelReady
                      ? 'Loaded'
                      : hasSavedAgentModel
                        ? 'Offloaded'
                        : 'None'}
                </Text>
              </View>

              <View style={styles.memoryBadge}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: isVoiceReady
                        ? theme.primary
                        : isTtsOffloaded
                          ? theme.mutedDot
                          : theme.warningDot,
                    },
                  ]}
                />
                <Text style={styles.memoryBadgeText}>
                  TTS: {isVoiceReady ? 'Loaded' : isTtsOffloaded ? 'Offloaded' : 'Idle'}
                </Text>
              </View>

              <View style={styles.memoryBadge}>
                <View style={[styles.statusDot, { backgroundColor: theme.idleDot }]} />
                <Text style={styles.memoryBadgeText}>STT: On-demand</Text>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isAnyModelLoaded ? 'Offload all models from memory' : 'Reload models into memory'
              }
              disabled={isMemoryBusy}
              onPress={() => {
                void handleToggleOffload();
              }}
              style={({ pressed }) => [
                isAnyModelLoaded ? styles.offloadButton : styles.reloadButton,
                isMemoryBusy && styles.disabled,
                pressed && styles.pressed,
              ]}>
              {isMemoryBusy ? (
                <ActivityIndicator
                  size="small"
                  color={isAnyModelLoaded ? theme.errorText : theme.onPrimary}
                />
              ) : isAnyModelLoaded ? (
                <Power size={16} color={theme.errorText} strokeWidth={2.2} />
              ) : (
                <RefreshCw size={16} color={theme.onPrimary} strokeWidth={2.2} />
              )}
              <Text
                style={
                  isAnyModelLoaded ? styles.offloadButtonText : styles.reloadButtonText
                }>
                {isLoadingModel
                  ? `Reloading (${loadProgress}%)...`
                  : isMemoryBusy
                    ? isAnyModelLoaded
                      ? 'Offloading...'
                      : 'Reloading...'
                    : isAnyModelLoaded
                      ? 'Offload All Models'
                      : 'Reload Models'}
              </Text>
            </Pressable>
          </View>

          <Text style={styles.sectionLabel}>AI & Voice</Text>

          {/* Local Model & Engine -> /model-settings */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open model settings"
            onPress={() => router.push('/model-settings')}
            style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}>
            <View style={styles.navLeft}>
              <View style={styles.iconCircle}>
                {isLoadingModel ? (
                  <ThinkingOrb
                    state="composing"
                    size={20}
                    theme={orbTheme}
                    color={theme.orbColor}
                    colorTo={theme.orbColorTo}
                  />
                ) : (
                  <Cpu size={18} color={theme.primaryText} strokeWidth={2} />
                )}
              </View>
              <View style={styles.navInfo}>
                <View style={styles.titleRow}>
                  <Text style={styles.navTitle}>Model & Engine</Text>
                  <View
                    style={[
                      styles.statusDot,
                      {
                        backgroundColor: isLoadingModel
                          ? theme.warningDot
                          : isModelReady
                            ? theme.primary
                            : theme.mutedDot,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.navSubtitle} numberOfLines={1}>
                  {modelSubtitle}
                </Text>
              </View>
            </View>
            <View style={styles.navRight}>
              <Text style={styles.navValue}>{modelActionText}</Text>
              <ChevronRight size={16} color={theme.primaryText} strokeWidth={2.2} />
            </View>
          </Pressable>

          {/* Customization -> /customization */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open voice customization"
            onPress={() => router.push('/customization')}
            style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}>
            <View style={styles.navLeft}>
              <View style={styles.iconCircle}>
                <Sliders size={18} color={theme.primaryText} strokeWidth={2} />
              </View>
              <View style={styles.navInfo}>
                <Text style={styles.navTitle}>Customization</Text>
                <Text style={styles.navSubtitle} numberOfLines={1}>
                  {isVoiceReady
                    ? 'Supertonic TTS voices (F1 – M5)'
                    : 'Choose & preview voice styles'}
                </Text>
              </View>
            </View>
            <View style={styles.navRight}>
              <Text style={styles.navValue}>Voice {selectedVoice}</Text>
              <ChevronRight size={16} color={theme.primaryText} strokeWidth={2.2} />
            </View>
          </Pressable>

          <Text style={styles.sectionLabel}>Agent & Integrations</Text>

          {/* Tools List -> /tools */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open tools list"
            onPress={() => router.push('/tools')}
            style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}>
            <View style={styles.navLeft}>
              <View style={styles.iconCircle}>
                <Wrench size={18} color={theme.primaryText} strokeWidth={2} />
              </View>
              <View style={styles.navInfo}>
                <Text style={styles.navTitle}>Tools List</Text>
                <Text style={styles.navSubtitle} numberOfLines={1}>
                  Inspect & test device and agent tools
                </Text>
              </View>
            </View>
            <View style={styles.navRight}>
              <Text style={styles.navValue}>{toolCount} tools</Text>
              <ChevronRight size={16} color={theme.primaryText} strokeWidth={2.2} />
            </View>
          </Pressable>

          {/* MCP Servers -> /mcp */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open MCP servers"
            onPress={() => router.push('/mcp')}
            style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}>
            <View style={styles.navLeft}>
              <View style={styles.iconCircle}>
                <Plug size={18} color={theme.primaryText} strokeWidth={2} />
              </View>
              <View style={styles.navInfo}>
                <Text style={styles.navTitle}>MCP Servers</Text>
                <Text style={styles.navSubtitle} numberOfLines={1}>
                  Remote Streamable HTTP tool servers
                </Text>
              </View>
            </View>
            <View style={styles.navRight}>
              <Text style={styles.navValue}>
                {mcpServerCount} {mcpServerCount === 1 ? 'server' : 'servers'}
              </Text>
              <ChevronRight size={16} color={theme.primaryText} strokeWidth={2.2} />
            </View>
          </Pressable>

          <Text style={styles.sectionLabel}>Data</Text>

          {/* Chat History -> /history */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open chat history"
            onPress={() => router.push('/history')}
            style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}>
            <View style={styles.navLeft}>
              <View style={styles.iconCircle}>
                <History size={18} color={theme.primaryText} strokeWidth={2} />
              </View>
              <View style={styles.navInfo}>
                <Text style={styles.navTitle}>Chat History</Text>
                <Text style={styles.navSubtitle} numberOfLines={1}>
                  Browse & manage saved conversations
                </Text>
              </View>
            </View>
            <View style={styles.navRight}>
              <Text style={styles.navValue}>
                {sessions.length} {sessions.length === 1 ? 'chat' : 'chats'}
              </Text>
              <ChevronRight size={16} color={theme.primaryText} strokeWidth={2.2} />
            </View>
          </Pressable>
        </ScrollView>
      </View>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.screen,
      alignItems: 'center',
    },
    frame: {
      flex: 1,
      width: '100%',
      maxWidth: MaxContentWidth,
    },
    header: {
      paddingHorizontal: 18,
      paddingBottom: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    circleButton: {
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
    headerTitle: {
      fontSize: 18,
      fontWeight: '700',
      letterSpacing: -0.3,
      color: theme.text,
    },
    headerSpacer: {
      width: 44,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: 18,
      paddingTop: 6,
      gap: 10,
    },
    sectionLabel: {
      marginTop: 8,
      marginBottom: 2,
      paddingHorizontal: 4,
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    navCard: {
      backgroundColor: theme.surface,
      borderRadius: 20,
      paddingHorizontal: 14,
      paddingVertical: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      shadowColor: theme.shadow,
      shadowOpacity: 0.04,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
    },
    navLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    iconCircle: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: theme.surfaceAccent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navInfo: {
      flex: 1,
      gap: 2,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    navTitle: {
      fontSize: 15.5,
      fontWeight: '600',
      color: theme.text,
    },
    navSubtitle: {
      fontSize: 12.5,
      color: theme.textSecondary,
    },
    navRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    navValue: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.primaryText,
    },
    memoryCard: {
      backgroundColor: theme.surface,
      borderRadius: 20,
      padding: 15,
      gap: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      shadowColor: theme.shadow,
      shadowOpacity: 0.04,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
    },
    memoryTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    memoryInfo: {
      flex: 1,
      gap: 4,
    },
    memorySubtitle: {
      fontSize: 12.5,
      lineHeight: 18,
      color: theme.textSecondary,
    },
    memoryBadgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    memoryBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: theme.surfaceElevated,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    memoryBadgeText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.textSecondary,
    },
    offloadButton: {
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.errorBg,
      borderWidth: 1,
      borderColor: theme.errorBorder,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    offloadButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.errorText,
    },
    reloadButton: {
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    reloadButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.onPrimary,
    },
    disabled: {
      opacity: 0.55,
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.985 }],
    },
  });
}
