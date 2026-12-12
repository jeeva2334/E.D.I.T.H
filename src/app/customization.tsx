import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  Check,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react-native';
import { useContext, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, MaxContentWidth } from '@/constants/theme';
import { VoiceContext } from '@/context/voice';
import { useIsDark, useTheme } from '@/hooks/use-theme';
import { VOICE_PRESETS, type VoiceId, type VoicePreset } from '@/tts/voices';

const DEFAULT_SAMPLE_PHRASE = "Hi, I'm Edith. How can I help you today?";

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];

export default function CustomizationScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const isDark = useIsDark();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const {
    isPlaying,
    isLoading,
    isReady,
    error,
    selectedVoice,
    activeTargetId,
    setSelectedVoice,
    playSound,
    stopSound,
    clearError,
  } = useContext(VoiceContext);

  const [sampleText, setSampleText] = useState(DEFAULT_SAMPLE_PHRASE);

  const femaleVoices = useMemo(
    () => VOICE_PRESETS.filter((v) => v.gender === 'female'),
    [],
  );
  const maleVoices = useMemo(
    () => VOICE_PRESETS.filter((v) => v.gender === 'male'),
    [],
  );

  const handlePreviewVoice = (voiceId: VoiceId) => {
    const targetId = `preview-${voiceId}`;
    if ((isLoading || isPlaying) && activeTargetId === targetId) {
      stopSound();
      return;
    }
    const phrase = sampleText.trim() || DEFAULT_SAMPLE_PHRASE;
    void playSound(phrase, { voice: voiceId, targetId });
  };

  const renderVoiceCard = (preset: VoicePreset) => {
    const isSelected = selectedVoice === preset.id;
    const targetId = `preview-${preset.id}`;
    const isThisLoading = isLoading && activeTargetId === targetId;
    const isThisPlaying = isPlaying && activeTargetId === targetId;

    return (
      <Pressable
        key={preset.id}
        accessibilityRole="button"
        accessibilityLabel={`Select voice ${preset.id} ${preset.label}`}
        onPress={() => setSelectedVoice(preset.id)}
        style={({ pressed }) => [
          styles.voiceCard,
          isSelected && styles.voiceCardSelected,
          pressed && styles.pressed,
        ]}>
        <View style={styles.voiceLeft}>
          <View
            style={[
              styles.voiceBadge,
              isSelected && styles.voiceBadgeSelected,
            ]}>
            <Text
              style={[
                styles.voiceBadgeText,
                isSelected && styles.voiceBadgeTextSelected,
              ]}>
              {preset.id}
            </Text>
          </View>

          <View style={styles.voiceInfo}>
            <View style={styles.voiceTitleRow}>
              <Text style={styles.voiceName}>{preset.label}</Text>
              {isSelected ? (
                <View style={styles.activePill}>
                  <Check size={11} color={theme.onPrimary} strokeWidth={2.5} />
                  <Text style={styles.activePillText}>Active</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.voiceSubtitle}>{preset.subtitle}</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isThisPlaying
              ? `Stop ${preset.id} preview`
              : `Play ${preset.id} preview`
          }
          onPress={(e) => {
            e.stopPropagation();
            handlePreviewVoice(preset.id);
          }}
          style={({ pressed }) => [
            styles.playButton,
            (isThisPlaying || isThisLoading) && styles.playButtonActive,
            pressed && styles.pressed,
          ]}>
          {isThisLoading ? (
            <ActivityIndicator size="small" color={theme.onPrimary} />
          ) : isThisPlaying ? (
            <Square
              size={14}
              color={theme.onPrimary}
              fill={theme.onPrimary}
              strokeWidth={2}
            />
          ) : (
            <Play
              size={14}
              color={theme.primaryText}
              fill={theme.primaryText}
              strokeWidth={2}
            />
          )}
          <Text
            style={[
              styles.playButtonText,
              (isThisPlaying || isThisLoading) && styles.playButtonTextActive,
            ]}>
            {isThisLoading ? 'Gen...' : isThisPlaying ? 'Stop' : 'Play'}
          </Text>
        </Pressable>
      </Pressable>
    );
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

            <Text style={styles.headerTitle}>Customization</Text>

            <View style={styles.headerSpacer} />
          </View>

          <ScrollView
            style={styles.scroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom, 20) + 16 },
            ]}
            showsVerticalScrollIndicator={false}>
            {/* Status + Active Voice Summary */}
            <View style={styles.card}>
              <View style={styles.summaryRow}>
                <View style={styles.summaryLeft}>
                  <View style={styles.iconCircle}>
                    <Volume2 size={18} color={theme.primaryText} strokeWidth={2} />
                  </View>
                  <View style={styles.summaryTextWrap}>
                    <Text style={styles.cardTitle}>EDITH Voice</Text>
                    <Text style={styles.cardSubtitle}>
                      {isReady
                        ? `Supertonic ready • Active: ${selectedVoice}`
                        : Platform.OS === 'web'
                          ? `Active: ${selectedVoice} (playback on mobile build)`
                          : `Loading Supertonic • Active: ${selectedVoice}`}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.phraseHeader}>
                <Text style={styles.phraseLabel}>Preview Phrase</Text>
                {sampleText !== DEFAULT_SAMPLE_PHRASE ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Reset preview phrase"
                    onPress={() => setSampleText(DEFAULT_SAMPLE_PHRASE)}
                    style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}>
                    <RotateCcw size={12} color={theme.primaryText} strokeWidth={2} />
                    <Text style={styles.resetText}>Reset</Text>
                  </Pressable>
                ) : null}
              </View>

              <TextInput
                style={styles.phraseInput}
                value={sampleText}
                onChangeText={setSampleText}
                placeholder={DEFAULT_SAMPLE_PHRASE}
                placeholderTextColor={theme.placeholder}
                multiline
                keyboardAppearance={isDark ? 'dark' : 'light'}
                accessibilityLabel="Voice preview phrase"
              />
            </View>

            {error ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dismiss voice error"
                onPress={clearError}
                style={styles.errorBanner}>
                <Text style={styles.errorText}>{error}</Text>
              </Pressable>
            ) : null}

            {/* Female Voices (F1 - F5) */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Female Voices (F1 – F5)</Text>
              <View style={styles.voiceList}>
                {femaleVoices.map(renderVoiceCard)}
              </View>
            </View>

            {/* Male Voices (M1 - M5) */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Male Voices (M1 – M5)</Text>
              <View style={styles.voiceList}>
                {maleVoices.map(renderVoiceCard)}
              </View>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
      gap: 16,
    },
    card: {
      backgroundColor: theme.surface,
      borderRadius: 22,
      padding: 16,
      gap: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      shadowColor: theme.shadow,
      shadowOpacity: 0.04,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
    },
    summaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    summaryLeft: {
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
    summaryTextWrap: {
      flex: 1,
      gap: 2,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.textStrong,
    },
    cardSubtitle: {
      fontSize: 13,
      color: theme.textSecondary,
    },
    phraseHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    phraseLabel: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    resetBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 10,
      backgroundColor: theme.surfaceAccent,
    },
    resetText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.primaryText,
    },
    phraseInput: {
      minHeight: 54,
      borderRadius: 14,
      backgroundColor: theme.surfaceElevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.borderStrong,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14.5,
      lineHeight: 20,
      color: theme.text,
    },
    errorBanner: {
      backgroundColor: theme.errorBg,
      borderColor: theme.errorBorder,
      borderWidth: 1,
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    errorText: {
      fontSize: 13,
      color: theme.errorText,
      fontWeight: '500',
    },
    sectionBlock: {
      gap: 10,
    },
    sectionTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      paddingHorizontal: 4,
    },
    voiceList: {
      gap: 10,
    },
    voiceCard: {
      backgroundColor: theme.surface,
      borderRadius: 20,
      paddingHorizontal: 14,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    voiceCardSelected: {
      borderWidth: 1.5,
      borderColor: theme.primary,
      backgroundColor: theme.surfaceAccentSelected,
    },
    voiceLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    voiceBadge: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: theme.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.borderStrong,
    },
    voiceBadgeSelected: {
      backgroundColor: theme.primary,
      borderColor: theme.primary,
    },
    voiceBadgeText: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.text,
    },
    voiceBadgeTextSelected: {
      color: theme.onPrimary,
    },
    voiceInfo: {
      flex: 1,
      gap: 2,
    },
    voiceTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    voiceName: {
      fontSize: 15,
      fontWeight: '600',
      color: theme.text,
    },
    activePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: theme.primary,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
    },
    activePillText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: theme.onPrimary,
    },
    voiceSubtitle: {
      fontSize: 12.5,
      color: theme.textSecondary,
    },
    playButton: {
      height: 36,
      minWidth: 74,
      paddingHorizontal: 12,
      borderRadius: 18,
      backgroundColor: theme.surfaceAccent,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    playButtonActive: {
      backgroundColor: theme.primary,
    },
    playButtonText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.primaryText,
    },
    playButtonTextActive: {
      color: theme.onPrimary,
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.985 }],
    },
  });
}
