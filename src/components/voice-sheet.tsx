import { VoiceOrb } from 'expo-thinking-orbs';
import { Check, EllipsisVertical, Keyboard, Mic, Plus, X } from 'lucide-react-native';
import { useMemo, useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, MaxContentWidth } from '@/constants/theme';
import { useIsDark, useTheme } from '@/hooks/use-theme';

type VoiceSheetProps = {
  visible: boolean;
  modelLabel: string;
  isListening: boolean;
  committedTranscript: string;
  partialTranscript: string;
  waveform: number[];
  amplitude: SharedValue<number>;
  voiceError: string | null;
  onStartListening: () => void;
  onStopListening: () => void;
  onResetTranscript: () => void;
  onOpenOptions: () => void;
  onSwitchToKeyboard: () => void;
  onConfirmTranscript: () => void;
  onClose: () => void;
};

/**
 * Full-height voice assistant modal sheet modeled after `src/image.png`,
 * featuring live transcription, a scrolling audio waveform, and hold/tap-to-talk controls.
 */
export function VoiceSheet({
  visible,
  modelLabel,
  isListening,
  committedTranscript,
  partialTranscript,
  waveform,
  amplitude,
  voiceError,
  onStartListening,
  onStopListening,
  onResetTranscript,
  onOpenOptions,
  onSwitchToKeyboard,
  onConfirmTranscript,
  onClose,
}: VoiceSheetProps) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const isDark = useIsDark();
  const orbTheme = isDark ? 'dark' : 'light';
  const styles = useMemo(() => createStyles(theme), [theme]);
  const pressStartTimeRef = useRef<number | null>(null);
  const wasListeningOnPressInRef = useRef(false);

  const handleMicPressIn = () => {
    pressStartTimeRef.current = Date.now();
    wasListeningOnPressInRef.current = isListening;
    if (!isListening) {
      onStartListening();
    }
  };

  const handleMicPressOut = () => {
    const startedAt = pressStartTimeRef.current;
    pressStartTimeRef.current = null;
    const heldMs = startedAt != null ? Date.now() - startedAt : 0;

    // Support both hold-to-talk (>350ms hold stops on release) and quick tap toggle.
    if (heldMs >= 350 && isListening) {
      onStopListening();
    } else if (heldMs < 350 && wasListeningOnPressInRef.current) {
      onStopListening();
    }
  };

  const hasTranscript = Boolean(committedTranscript || partialTranscript);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              marginTop: Math.max(insets.top, 10) + 4,
              paddingBottom: Math.max(insets.bottom, 16) + 10,
            },
          ]}>
          <View style={styles.inner}>
            {/* Top Header */}
            <View style={styles.header}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close voice sheet"
                onPress={onClose}
                style={({ pressed }) => [
                  styles.circleButton,
                  pressed && styles.pressed,
                ]}>
                <X size={20} color={theme.text} strokeWidth={2} />
              </Pressable>

              <View style={styles.voicePill}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: isListening ? theme.listeningDot : theme.primary },
                  ]}
                />
                <Text style={styles.voicePillText} numberOfLines={1}>
                  {modelLabel}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Voice options"
                onPress={onOpenOptions}
                style={({ pressed }) => [
                  styles.circleButton,
                  pressed && styles.pressed,
                ]}>
                <EllipsisVertical size={20} color={theme.text} strokeWidth={2} />
              </Pressable>
            </View>

            {/* Center Orb + Live Transcript + Waveform */}
            <View style={styles.centerSection}>
              <Text style={styles.statusTitle}>
                {isListening ? 'Listening ...' : 'Tap or hold mic'}
              </Text>

              <VoiceOrb
                state={isListening ? 'listening' : 'idle'}
                inputAmplitude={amplitude}
                size={208}
                theme={orbTheme}
                color={theme.orbColor}
                colorTo={theme.orbColorTo}
              />

              <View style={styles.transcriptBox}>
                {voiceError ? (
                  <Text style={styles.errorText}>{voiceError}</Text>
                ) : hasTranscript ? (
                  <Text style={styles.transcriptText} numberOfLines={4}>
                    {committedTranscript ? (
                      <Text style={styles.committedText}>{committedTranscript}</Text>
                    ) : null}
                    {committedTranscript && partialTranscript ? ' ' : null}
                    {partialTranscript ? (
                      <Text style={styles.partialText}>
                        {partialTranscript}
                        {isListening ? ' ...' : ''}
                      </Text>
                    ) : isListening ? (
                      <Text style={styles.partialText}> ...</Text>
                    ) : null}
                  </Text>
                ) : (
                  <Text style={styles.placeholderText}>
                    {isListening
                      ? 'Speak now — live transcription appears here ...'
                      : 'Press and hold the microphone to speak'}
                  </Text>
                )}
              </View>

              {/* Rolling Live Audio Waveform */}
              <View style={styles.waveformContainer} accessibilityElementsHidden>
                <View style={styles.waveformActiveArea}>
                  {waveform.map((level, index) => {
                    const progress = (index + 1) / waveform.length;
                    const barHeight = Math.round(6 + level * 52);
                    const opacity = 0.12 + progress * 0.78;
                    return (
                      <View
                        key={index}
                        style={[
                          styles.waveBar,
                          {
                            height: barHeight,
                            opacity,
                          },
                        ]}
                      />
                    );
                  })}
                  <View style={styles.playhead} />
                </View>
                <View style={styles.waveformTrailingSpace} />
              </View>
            </View>

            {/* Bottom Controls */}
            <View style={styles.bottomBar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear transcript"
                onPress={onResetTranscript}
                style={({ pressed }) => [
                  styles.secondaryCircleButton,
                  pressed && styles.pressed,
                ]}>
                <Plus size={22} color={theme.text} strokeWidth={2} />
              </Pressable>

              <View style={styles.micCenterGroup}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Hold to talk"
                  onPressIn={handleMicPressIn}
                  onPressOut={handleMicPressOut}
                  style={({ pressed }) => [
                    styles.micHalo,
                    isListening && styles.micHaloActive,
                    pressed && styles.pressed,
                  ]}>
                  <View
                    style={[
                      styles.micButton,
                      isListening && styles.micButtonActive,
                    ]}>
                    <Mic size={24} color={theme.onPrimary} strokeWidth={2} />
                  </View>
                </Pressable>
                <Text style={styles.holdLabel}>
                  {isListening ? 'Listening...' : 'Hold to talk'}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  hasTranscript ? 'Send voice prompt' : 'Switch to keyboard'
                }
                onPress={hasTranscript ? onConfirmTranscript : onSwitchToKeyboard}
                style={({ pressed }) => [
                  styles.secondaryCircleButton,
                  hasTranscript && styles.confirmCircleButton,
                  pressed && styles.pressed,
                ]}>
                {hasTranscript ? (
                  <Check size={20} color={theme.onPrimary} strokeWidth={2.4} />
                ) : (
                  <Keyboard size={20} color={theme.text} strokeWidth={2} />
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: theme.backdrop,
    justifyContent: 'flex-end',
  },
  sheet: {
    flex: 1,
    backgroundColor: theme.screen,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingTop: 18,
    alignItems: 'center',
  },
  inner: {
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
  voicePill: {
    height: 44,
    maxWidth: 210,
    backgroundColor: theme.surface,
    borderRadius: 22,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  voicePillText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
    color: theme.text,
  },
  centerSection: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: theme.text,
    marginBottom: 14,
  },
  transcriptBox: {
    marginTop: 22,
    paddingHorizontal: 28,
    minHeight: 74,
    justifyContent: 'center',
    alignItems: 'center',
  },
  transcriptText: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '500',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  committedText: {
    color: theme.text,
  },
  partialText: {
    color: theme.textSecondary,
  },
  placeholderText: {
    fontSize: 15.5,
    lineHeight: 22,
    textAlign: 'center',
    color: theme.textMuted,
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: theme.errorText,
  },
  waveformContainer: {
    marginTop: 18,
    width: '100%',
    height: 66,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  waveformActiveArea: {
    flex: 3,
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  waveBar: {
    width: 2.5,
    borderRadius: 1.5,
    backgroundColor: theme.text,
  },
  playhead: {
    width: 1.5,
    height: 58,
    borderRadius: 1,
    backgroundColor: theme.text,
    marginLeft: 3,
  },
  waveformTrailingSpace: {
    flex: 1,
  },
  bottomBar: {
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  secondaryCircleButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  confirmCircleButton: {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
  },
  micCenterGroup: {
    alignItems: 'center',
    gap: 8,
  },
  micHalo: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: theme.micHalo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micHaloActive: {
    backgroundColor: theme.micHaloActive,
  },
  micButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.primary,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  micButtonActive: {
    backgroundColor: theme.primaryPressed,
  },
  holdLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
  });
}
