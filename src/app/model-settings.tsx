import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ThinkingOrb } from 'expo-thinking-orbs';
import {
  ArrowLeft,
  Check,
  Info,
  Minus,
  Plus,
  Trash,
  Upload,
  X,
} from 'lucide-react-native';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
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

import {
  hasCalendarPermission,
  requestCalendarPermission,
} from '@/agent/native/calendar';
import { deviceActions } from '@/agent/native/device-actions';
import {
  hasFileAccessPermission,
  requestFileAccessPermission,
} from '@/agent/native/fileReader';
import {
  hasNotificationPermission,
  isNotificationAccessEnabled,
  openNotificationAccessSettings,
  requestNotificationPermission,
} from '@/agent/native/notifications';
import { TouchSlider } from '@/components/touch-slider';
import { Colors, MaxContentWidth } from '@/constants/theme';
import { ModelContext } from '@/context/ai';
import { useIsDark, useTheme } from '@/hooks/use-theme';

function formatBytesShort(bytes?: number | null): string | null {
  if (bytes == null || !Number.isFinite(bytes)) return null;
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

function formatParamsShort(params?: number | null): string | null {
  if (params == null || !Number.isFinite(params) || params <= 0) return null;
  if (params >= 1e9) return `${(params / 1e9).toFixed(2)} B`;
  if (params >= 1e6) return `${(params / 1e6).toFixed(1)} M`;
  if (params >= 1e3) return `${(params / 1e3).toFixed(1)} K`;
  return String(params);
}

export default function ModelSettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const isDark = useIsDark();
  const orbTheme = isDark ? 'dark' : 'light';
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    model: activeModelUri,
    loading: isLoadingModel,
    loadingModelUri,
    loadProgress,
    isPicking,
    isLoadingModelInfo,
    modelSummary,
    inspectedGgufInfo,
    isModelReady,
    usingGpu,
    error,
    recentModels,
    thinkTokens,
    maxThinkTokens,
    targetContextTokens,
    activeContextTokens,
    modelMaxContext,
    systemPrompt,
    defaultSystemPrompt,
    setThinkTokens,
    setTargetContextTokens,
    setSystemPrompt,
    resetSystemPrompt,
    reloadActiveModelWithContext,
    loadModel,
    pickAndLoadModel,
    inspectActiveModel,
    clearInspectedGgufInfo,
    removeRecentModel,
    clearError,
  } = useContext(ModelContext);

  const [isGgufModalOpen, setIsGgufModalOpen] = useState(false);
  const [permissionsState, setPermissionsState] = useState({
    notifications: false,
    notificationAccess: false,
    calendar: false,
    systemSettings: false,
    fileAccess: false,
  });

  const refreshPermissions = useCallback(async () => {
    if (Platform.OS !== 'android') return;
    const [
      notifications,
      notificationAccess,
      calendar,
      systemSettings,
      fileAccess,
    ] = await Promise.all([
      hasNotificationPermission().catch(() => false),
      isNotificationAccessEnabled().catch(() => false),
      hasCalendarPermission().catch(() => false),
      deviceActions.canWriteSystemSettings().catch(() => false),
      hasFileAccessPermission().catch(() => false),
    ]);
    setPermissionsState({
      notifications,
      notificationAccess,
      calendar,
      systemSettings,
      fileAccess,
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshPermissions();
    }, [refreshPermissions]),
  );

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshPermissions();
      }
    });
    return () => sub.remove();
  }, [refreshPermissions]);

  const permissionRows = useMemo(
    () => [
      {
        key: 'notifications',
        title: 'Notifications',
        description: 'Post alerts and scheduled reminders',
        granted: permissionsState.notifications,
        actionLabel: 'Grant',
        onPress: async () => {
          await requestNotificationPermission();
          await refreshPermissions();
        },
      },
      {
        key: 'notificationAccess',
        title: 'Notification Access',
        description: 'Read and dismiss device notifications',
        granted: permissionsState.notificationAccess,
        actionLabel: 'Settings',
        onPress: async () => {
          await openNotificationAccessSettings();
        },
      },
      {
        key: 'calendar',
        title: 'Calendar',
        description: 'Read and create calendar events',
        granted: permissionsState.calendar,
        actionLabel: 'Grant',
        onPress: async () => {
          await requestCalendarPermission();
          await refreshPermissions();
        },
      },
      {
        key: 'systemSettings',
        title: 'System Settings',
        description: 'Adjust screen brightness and device controls',
        granted: permissionsState.systemSettings,
        actionLabel: 'Settings',
        onPress: async () => {
          await deviceActions.openWriteSystemSettings();
        },
      },
      {
        key: 'fileAccess',
        title: 'File Access',
        description: 'Read PDF, Word, Excel, CSV, and text files',
        granted: permissionsState.fileAccess,
        actionLabel: Number(Platform.Version) >= 30 ? 'Settings' : 'Grant',
        onPress: async () => {
          await requestFileAccessPermission();
          await refreshPermissions();
        },
      },
    ],
    [permissionsState, refreshPermissions],
  );

  const activeEntry = recentModels.find((item) => item.uri === activeModelUri);
  const activeName = activeEntry?.name ?? null;
  const activeSize = formatBytesShort(activeEntry?.size);
  const activeSummary = modelSummary ?? activeEntry?.summary ?? null;

  const statusDotColor = isLoadingModel
    ? theme.warningDot
    : isModelReady
      ? theme.primary
      : activeName
        ? theme.idleDot
        : theme.mutedDot;

  const statusLine = isLoadingModel
    ? `Loading into memory (${loadProgress}%)...`
    : isModelReady
      ? [activeSize, activeSummary, usingGpu ? 'GPU • Ready' : 'CPU • Ready']
          .filter(Boolean)
          .join(' • ')
      : activeName
        ? [activeSize, activeSummary].filter(Boolean).join(' • ') || 'Not loaded in memory'
        : 'Select a local .gguf chat model on your device to run offline.';

  const isBusy = isPicking || isLoadingModel;

  const thinkPresets = [
    { key: 'none', label: 'None', value: 0 },
    { key: 'low', label: 'Low', value: Math.round(maxThinkTokens * 0.2) },
    { key: 'medium', label: 'Med', value: Math.round(maxThinkTokens * 0.45) },
    { key: 'high', label: 'High', value: Math.round(maxThinkTokens * 0.75) },
    { key: 'max', label: 'Max', value: maxThinkTokens },
  ];

  const thinkStep = Math.max(64, Math.round(maxThinkTokens / 12));
  const thinkDragStep = Math.max(16, Math.round(maxThinkTokens / 100));
  const thinkLabel =
    thinkTokens === 0
      ? 'None (0 tok)'
      : thinkTokens >= maxThinkTokens
        ? `Max (${maxThinkTokens} tok)`
        : `${thinkTokens} / ${maxThinkTokens} tok`;

  const contextCeiling = isModelReady ? modelMaxContext : 32768;
  const contextPresets = [
    { key: '1k', label: '1K', value: 1024 },
    { key: '2k', label: '2K', value: 2048 },
    { key: '4k', label: '4K', value: 4096 },
    { key: '8k', label: '8K', value: 8192 },
    { key: 'max', label: 'Max', value: contextCeiling },
  ];
  const contextStep = 512;
  const needsContextReload = isModelReady && targetContextTokens !== activeContextTokens;

  const [isSlidingControl, setIsSlidingControl] = useState(false);
  const [isEditingContext, setIsEditingContext] = useState(false);
  const [contextInput, setContextInput] = useState(() => String(targetContextTokens));
  const [systemPromptDraft, setSystemPromptDraft] = useState(systemPrompt);
  const [isEditingSystemPrompt, setIsEditingSystemPrompt] = useState(false);

  const displayedSystemPrompt = isEditingSystemPrompt ? systemPromptDraft : systemPrompt;
  const isSystemPromptDirty =
    isEditingSystemPrompt && systemPromptDraft !== systemPrompt;
  const isSystemPromptCustom = systemPrompt !== defaultSystemPrompt;

  const commitSystemPrompt = () => {
    setIsEditingSystemPrompt(false);
    setSystemPrompt(displayedSystemPrompt);
  };

  const commitContextInput = () => {
    setIsEditingContext(false);
    const digits = contextInput.replace(/[^0-9]/g, '');
    if (!digits) {
      setContextInput(String(targetContextTokens));
      return;
    }
    const parsed = Number(digits);
    if (!Number.isFinite(parsed)) {
      setContextInput(String(targetContextTokens));
      return;
    }
    const clamped = Math.max(512, Math.min(contextCeiling, Math.round(parsed)));
    setTargetContextTokens(clamped);
    setContextInput(String(clamped));
  };

  return (
    <View style={styles.screen}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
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

            <Text style={styles.headerTitle}>Model Settings</Text>

            <View style={styles.headerSpacer} />
          </View>

          <ScrollView
            style={styles.scroll}
            scrollEnabled={!isSlidingControl}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom, 20) + 12 },
            ]}
            showsVerticalScrollIndicator={false}>
          {/* Active Model Status */}
          <View style={styles.card}>
            <View style={styles.modelStatusRow}>
              {isLoadingModel ? (
                <ThinkingOrb
                  state="composing"
                  size={20}
                  theme={orbTheme}
                  color={theme.orbColor}
                  colorTo={theme.orbColorTo}
                />
              ) : (
                <View style={[styles.statusDot, { backgroundColor: statusDotColor }]} />
              )}
              <Text style={styles.modelName} numberOfLines={1}>
                {activeName ?? 'No .gguf model loaded'}
              </Text>
            </View>
            <Text style={styles.modelMeta} numberOfLines={2}>
              {statusLine}
            </Text>
          </View>

          {/* Error Banner */}
          {error ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss error"
              onPress={clearError}
              style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </Pressable>
          ) : null}

          {/* Model File Actions */}
          <View style={styles.actionsCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose local GGUF model file"
              disabled={isBusy}
              onPress={() => {
                void pickAndLoadModel();
              }}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.pressed,
                isBusy && styles.disabled,
              ]}>
              {isLoadingModel ? (
                <ThinkingOrb state="composing" size={18} theme="dark" color={theme.onPrimary} />
              ) : isPicking ? (
                <ActivityIndicator size="small" color={theme.onPrimary} />
              ) : (
                <Upload size={18} color={theme.onPrimary} strokeWidth={2} />
              )}
              <Text style={styles.primaryButtonText}>
                {isLoadingModel
                  ? `Loading Model (${loadProgress}%)`
                  : 'Choose .gguf Model File'}
              </Text>
            </Pressable>

            {activeModelUri ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Inspect GGUF model metadata"
                disabled={isLoadingModelInfo}
                onPress={() => {
                  void inspectActiveModel().then((details) => {
                    if (details) {
                      setIsGgufModalOpen(true);
                    }
                  });
                }}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.pressed,
                  isLoadingModelInfo && styles.disabled,
                ]}>
                {isLoadingModelInfo ? (
                  <ActivityIndicator size="small" color={theme.primaryText} />
                ) : (
                  <Info size={18} color={theme.primaryText} strokeWidth={2} />
                )}
                <Text style={styles.secondaryButtonText}>Inspect GGUF Info</Text>
              </Pressable>
            ) : null}
          </View>

          {/* Recent Models */}
          {recentModels.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Recent Models</Text>
              <View style={styles.recentList}>
                {recentModels.map((item) => {
                  const isLoadedInMemory = isModelReady && activeModelUri === item.uri;
                  const isThisLoading = isLoadingModel && loadingModelUri === item.uri;
                  const metaText = [formatBytesShort(item.size), item.summary]
                    .filter(Boolean)
                    .join(' • ');

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.recentRow,
                        isLoadedInMemory && styles.recentRowSelected,
                      ]}>
                      <View style={styles.recentInfo}>
                        <Text style={styles.recentName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        {metaText ? (
                          <Text style={styles.recentMeta} numberOfLines={1}>
                            {metaText}
                          </Text>
                        ) : null}
                      </View>

                      <View style={styles.recentActions}>
                        {isThisLoading ? (
                          <View style={styles.loadingChip}>
                            <ThinkingOrb
                              state="composing"
                              size={15}
                              theme={orbTheme}
                              color={theme.orbColor}
                              colorTo={theme.orbColorTo}
                            />
                            <Text style={styles.loadingChipText}>{loadProgress}%</Text>
                          </View>
                        ) : isLoadedInMemory ? (
                          <View style={styles.selectedBadge}>
                            <Check size={13} color={theme.onPrimary} strokeWidth={2.5} />
                            <Text style={styles.selectedBadgeText}>Selected</Text>
                          </View>
                        ) : (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Load ${item.name}`}
                            disabled={isBusy}
                            onPress={() => {
                              void loadModel(item.uri, {
                                name: item.name,
                                size: item.size ?? null,
                                summary: item.summary ?? null,
                                contextTokens: item.contextTokens ?? undefined,
                                thinkTokens: item.thinkTokens ?? undefined,
                              });
                            }}
                            style={({ pressed }) => [
                              styles.loadButton,
                              pressed && styles.pressed,
                              isBusy && styles.disabled,
                            ]}>
                            <Text style={styles.loadButtonText}>Load</Text>
                          </Pressable>
                        )}

                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${item.name} from recent models`}
                          onPress={() => {
                            void removeRecentModel(item.id);
                          }}
                          hitSlop={6}
                          style={({ pressed }) => [
                            styles.removeRecentBtn,
                            pressed && styles.pressed,
                          ]}>
                          <Trash size={14} color={theme.textMuted} strokeWidth={2} />
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Think Level Control */}
          <View style={styles.card}>
            <View style={styles.controlHeader}>
              <Text style={styles.controlTitle}>Think Level</Text>
              <Text style={styles.controlValue}>{thinkLabel}</Text>
            </View>

            <View style={styles.presetRow}>
              {thinkPresets.map((preset) => {
                const isSelected =
                  preset.key === 'none'
                    ? thinkTokens === 0
                    : preset.key === 'max'
                      ? thinkTokens >= maxThinkTokens
                      : Math.abs(thinkTokens - preset.value) <= Math.round(thinkStep / 2) &&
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
                onSlidingChange={setIsSlidingControl}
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

            {isModelReady ? (
              <Text style={styles.hintText}>
                Active context: {activeContextTokens.toLocaleString()} tok • Session max:{' '}
                {maxThinkTokens.toLocaleString()} tok
              </Text>
            ) : null}
          </View>

          {/* Max Context Control */}
          <View style={styles.card}>
            <View style={styles.controlHeader}>
              <Text style={styles.controlTitle}>Max Context</Text>
              <Text style={styles.controlValue}>
                {targetContextTokens.toLocaleString()} / {contextCeiling.toLocaleString()} tok
              </Text>
            </View>

            <View style={styles.presetRow}>
              {contextPresets.map((preset) => {
                const isDisabled = preset.value > contextCeiling;
                const isSelected =
                  preset.key === 'max'
                    ? targetContextTokens >= contextCeiling
                    : targetContextTokens === preset.value;

                return (
                  <Pressable
                    key={preset.key}
                    accessibilityRole="button"
                    accessibilityLabel={`Set max context to ${preset.label}`}
                    disabled={isDisabled}
                    onPress={() => setTargetContextTokens(preset.value)}
                    style={({ pressed }) => [
                      styles.presetChip,
                      isSelected && styles.presetChipActive,
                      isDisabled && styles.disabled,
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
                accessibilityLabel="Decrease max context"
                disabled={targetContextTokens <= 512}
                onPress={() =>
                  setTargetContextTokens(Math.max(512, targetContextTokens - contextStep))
                }
                style={({ pressed }) => [
                  styles.stepperBtn,
                  targetContextTokens <= 512 && styles.disabled,
                  pressed && styles.pressed,
                ]}>
                <Minus size={15} color={theme.text} strokeWidth={2.2} />
              </Pressable>

              <TouchSlider
                value={targetContextTokens}
                min={512}
                max={contextCeiling}
                step={contextStep}
                accessibilityLabel="Max context slider"
                onValueChange={setTargetContextTokens}
                onSlidingChange={setIsSlidingControl}
              />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase max context"
                disabled={targetContextTokens >= contextCeiling}
                onPress={() =>
                  setTargetContextTokens(
                    Math.min(contextCeiling, targetContextTokens + contextStep),
                  )
                }
                style={({ pressed }) => [
                  styles.stepperBtn,
                  targetContextTokens >= contextCeiling && styles.disabled,
                  pressed && styles.pressed,
                ]}>
                <Plus size={15} color={theme.text} strokeWidth={2.2} />
              </Pressable>
            </View>

            <View style={styles.contextInputRow}>
              <Text style={styles.contextInputLabel}>Custom tokens</Text>
              <TextInput
                style={styles.contextInput}
                value={isEditingContext ? contextInput : String(targetContextTokens)}
                onChangeText={(text) => setContextInput(text.replace(/[^0-9]/g, ''))}
                onFocus={() => {
                  setContextInput(String(targetContextTokens));
                  setIsEditingContext(true);
                }}
                onBlur={commitContextInput}
                onSubmitEditing={commitContextInput}
                keyboardType="number-pad"
                returnKeyType="done"
                placeholder={String(targetContextTokens)}
                placeholderTextColor={theme.placeholder}
                keyboardAppearance={isDark ? 'dark' : 'light'}
                accessibilityLabel="Custom max context tokens"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Set custom max context"
                onPress={commitContextInput}
                style={({ pressed }) => [styles.contextSetBtn, pressed && styles.pressed]}>
                <Text style={styles.contextSetBtnText}>Set</Text>
              </Pressable>
            </View>

            {needsContextReload ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Apply max context and reload model"
                disabled={isBusy}
                onPress={() => {
                  void reloadActiveModelWithContext(targetContextTokens);
                }}
                style={({ pressed }) => [
                  styles.applyContextBtn,
                  isBusy && styles.disabled,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.applyContextText}>
                  Apply & Reload ({targetContextTokens.toLocaleString()} tok)
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.hintText}>
                {isModelReady
                  ? `Model trained max: ${modelMaxContext.toLocaleString()} tok`
                  : 'Applies automatically when a model is loaded.'}
              </Text>
            )}
          </View>

          {/* System Prompt */}
          <View style={styles.card}>
            <View style={styles.controlHeader}>
              <Text style={styles.controlTitle}>System Prompt</Text>
              <Text style={styles.controlValue}>
                {isSystemPromptCustom ? 'Custom' : 'Default'}
              </Text>
            </View>

            <TextInput
              style={styles.systemPromptInput}
              value={displayedSystemPrompt}
              onChangeText={(text) => {
                setIsEditingSystemPrompt(true);
                setSystemPromptDraft(text);
              }}
              onFocus={() => {
                setSystemPromptDraft(systemPrompt);
                setIsEditingSystemPrompt(true);
              }}
              onBlur={commitSystemPrompt}
              multiline
              textAlignVertical="top"
              placeholder="Enter system instructions for EDITH..."
              placeholderTextColor={theme.placeholder}
              keyboardAppearance={isDark ? 'dark' : 'light'}
              accessibilityLabel="System prompt"
            />

            <View style={styles.systemPromptActions}>
              <Text style={[styles.hintText, styles.systemPromptHint]}>
                Live date/time is appended automatically for tool calls.
              </Text>
              <View style={styles.systemPromptButtons}>
                {isSystemPromptCustom || displayedSystemPrompt !== defaultSystemPrompt ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Reset system prompt to default"
                    onPress={() => {
                      setIsEditingSystemPrompt(false);
                      setSystemPromptDraft(defaultSystemPrompt);
                      resetSystemPrompt();
                    }}
                    style={({ pressed }) => [
                      styles.systemPromptResetBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Text style={styles.systemPromptResetText}>Reset</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Save system prompt"
                  disabled={!isSystemPromptDirty}
                  onPress={commitSystemPrompt}
                  style={({ pressed }) => [
                    styles.contextSetBtn,
                    !isSystemPromptDirty && styles.disabled,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.contextSetBtnText}>
                    {isSystemPromptDirty ? 'Save' : 'Saved'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>

          {Platform.OS === 'android' ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Permissions</Text>
              <View style={styles.recentList}>
                {permissionRows.map((item) => (
                  <View
                    key={item.key}
                    style={[
                      styles.recentRow,
                      item.granted && styles.recentRowSelected,
                    ]}>
                    <View style={styles.recentInfo}>
                      <Text style={styles.recentName}>{item.title}</Text>
                      <Text style={styles.recentMeta} numberOfLines={2}>
                        {item.description}
                      </Text>
                    </View>
                    {item.granted ? (
                      <View style={styles.selectedBadge}>
                        <Check size={13} color={theme.onPrimary} strokeWidth={2.5} />
                        <Text style={styles.selectedBadgeText}>Granted</Text>
                      </View>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Enable ${item.title}`}
                        onPress={() => {
                          void item.onPress();
                        }}
                        style={({ pressed }) => [
                          styles.loadButton,
                          pressed && styles.pressed,
                        ]}>
                        <Text style={styles.loadButtonText}>{item.actionLabel}</Text>
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Explore Starter Info"
            onPress={() => router.push('/explore')}
            style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}>
            <Text style={styles.ghostButtonText}>Explore Starter Info</Text>
          </Pressable>
        </ScrollView>
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={isGgufModalOpen && Boolean(inspectedGgufInfo)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setIsGgufModalOpen(false);
          clearInspectedGgufInfo();
        }}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {inspectedGgufInfo?.name ?? 'GGUF Info'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close GGUF info"
                onPress={() => {
                  setIsGgufModalOpen(false);
                  clearInspectedGgufInfo();
                }}
                style={({ pressed }) => [styles.modalCloseBtn, pressed && styles.pressed]}>
                <X size={18} color={theme.text} strokeWidth={2} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator={false}>
              {inspectedGgufInfo ? (
                <>
                  <View style={styles.specGrid}>
                    {[
                      { label: 'Architecture', value: inspectedGgufInfo.architecture },
                      { label: 'Quantization', value: inspectedGgufInfo.quantization },
                      {
                        label: 'Parameters',
                        value: formatParamsShort(inspectedGgufInfo.parameters),
                      },
                      {
                        label: 'File Size',
                        value: formatBytesShort(inspectedGgufInfo.fileSize),
                      },
                      {
                        label: 'Context Length',
                        value: inspectedGgufInfo.contextLength
                          ? inspectedGgufInfo.contextLength.toLocaleString()
                          : null,
                      },
                      {
                        label: 'Layers',
                        value: inspectedGgufInfo.blockCount
                          ? String(inspectedGgufInfo.blockCount)
                          : null,
                      },
                      {
                        label: 'Embedding',
                        value: inspectedGgufInfo.embeddingLength
                          ? String(inspectedGgufInfo.embeddingLength)
                          : null,
                      },
                      {
                        label: 'Heads (Q / KV)',
                        value:
                          inspectedGgufInfo.headCount || inspectedGgufInfo.kvHeadCount
                            ? `${inspectedGgufInfo.headCount ?? '—'} / ${inspectedGgufInfo.kvHeadCount ?? '—'}`
                            : null,
                      },
                      {
                        label: 'Vocab Size',
                        value: inspectedGgufInfo.vocabSize
                          ? inspectedGgufInfo.vocabSize.toLocaleString()
                          : null,
                      },
                      {
                        label: 'Model Type',
                        value: inspectedGgufInfo.isHybrid
                          ? 'Hybrid'
                          : inspectedGgufInfo.isRecurrent
                            ? 'Recurrent'
                            : 'Transformer',
                      },
                      { label: 'Backend', value: inspectedGgufInfo.backend },
                      {
                        label: 'GGUF Version',
                        value: inspectedGgufInfo.ggufVersion
                          ? `v${inspectedGgufInfo.ggufVersion}`
                          : null,
                      },
                    ]
                      .filter((spec) => Boolean(spec.value))
                      .map((spec) => (
                        <View key={spec.label} style={styles.specChip}>
                          <Text style={styles.specLabel}>{spec.label}</Text>
                          <Text style={styles.specValue}>{spec.value}</Text>
                        </View>
                      ))}
                  </View>

                  <Text style={styles.sectionTitle}>Metadata ({inspectedGgufInfo.entries.length})</Text>
                  <View style={styles.metaList}>
                    {inspectedGgufInfo.entries.map((entry) => (
                      <View key={entry.key} style={styles.metaRow}>
                        <Text style={styles.metaKey}>{entry.key}</Text>
                        <Text style={styles.metaValue} selectable>
                          {entry.value}
                        </Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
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
  keyboardWrap: {
    flex: 1,
    width: '100%',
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
  headerSpacer: {
    width: 44,
    height: 44,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.3,
    color: theme.text,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 12,
  },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  actionsCard: {
    gap: 10,
  },
  modelStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  modelName: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '600',
    color: theme.text,
  },
  modelMeta: {
    fontSize: 13,
    lineHeight: 18,
    color: theme.textSecondary,
  },
  errorBanner: {
    backgroundColor: theme.errorBg,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: {
    fontSize: 13,
    color: theme.errorText,
    fontWeight: '500',
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  recentList: {
    gap: 8,
  },
  recentRow: {
    backgroundColor: theme.surfaceElevated,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
  },
  recentRowSelected: {
    borderColor: theme.primary,
    borderWidth: 1.5,
    backgroundColor: theme.surfaceAccentSelected,
  },
  recentInfo: {
    flex: 1,
    gap: 2,
  },
  recentName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  recentMeta: {
    fontSize: 11.5,
    color: theme.textMuted,
  },
  recentActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectedBadge: {
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: theme.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  selectedBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.onPrimary,
  },
  loadingChip: {
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: theme.surfaceAccent,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  loadingChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.primaryText,
  },
  loadButton: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: theme.surfaceAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadButtonText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: theme.primaryText,
  },
  removeRecentBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  controlTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: theme.text,
  },
  controlValue: {
    fontSize: 12.5,
    fontWeight: '600',
    color: theme.primaryText,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 6,
  },
  presetChip: {
    flex: 1,
    height: 34,
    borderRadius: 17,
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
    fontSize: 12.5,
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
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
  },
  contextInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  contextInputLabel: {
    fontSize: 12.5,
    fontWeight: '500',
    color: theme.textSecondary,
  },
  contextInput: {
    flex: 1,
    height: 36,
    borderRadius: 12,
    backgroundColor: theme.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.borderStrong,
    paddingHorizontal: 12,
    fontSize: 13.5,
    fontWeight: '600',
    color: theme.text,
  },
  contextSetBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: theme.surfaceAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextSetBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.primaryText,
  },
  systemPromptInput: {
    minHeight: 148,
    maxHeight: 260,
    borderRadius: 14,
    backgroundColor: theme.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    lineHeight: 19,
    color: theme.text,
  },
  systemPromptActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  systemPromptHint: {
    flex: 1,
  },
  systemPromptButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  systemPromptResetBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: theme.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  systemPromptResetText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  hintText: {
    fontSize: 11.5,
    color: theme.textMuted,
  },
  applyContextBtn: {
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  applyContextText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.onPrimary,
  },
  primaryButton: {
    height: 50,
    borderRadius: 25,
    backgroundColor: theme.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.onPrimary,
  },
  secondaryButton: {
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.surfaceAccent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.primaryText,
  },
  ghostButton: {
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.textSecondary,
  },
  pressed: {
    opacity: 0.82,
  },
  disabled: {
    opacity: 0.45,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: theme.backdropStrong,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  modalCard: {
    width: '100%',
    maxWidth: MaxContentWidth,
    maxHeight: '84%',
    backgroundColor: theme.surface,
    borderRadius: 24,
    padding: 18,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  modalTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    color: theme.text,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    flexGrow: 0,
  },
  modalScrollContent: {
    gap: 12,
    paddingBottom: 6,
  },
  specGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  specChip: {
    minWidth: '47%',
    flexGrow: 1,
    backgroundColor: theme.surfaceElevated,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    gap: 2,
  },
  specLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  specValue: {
    fontSize: 13.5,
    fontWeight: '600',
    color: theme.text,
  },
  metaList: {
    gap: 6,
  },
  metaRow: {
    backgroundColor: theme.surfaceElevated,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    gap: 2,
  },
  metaKey: {
    fontSize: 11.5,
    fontWeight: '600',
    color: theme.primaryText,
  },
  metaValue: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.textSecondary,
  },
  });
}
