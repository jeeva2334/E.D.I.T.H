import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { useVoiceAmplitude } from 'expo-thinking-orbs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

export const WAVEFORM_BAR_COUNT = 34;
const INITIAL_WAVEFORM = new Array<number>(WAVEFORM_BAR_COUNT).fill(0.08);

export type VoiceSession = {
  isListening: boolean;
  transcript: string;
  committedTranscript: string;
  partialTranscript: string;
  waveform: number[];
  voiceError: string | null;
  amplitude: SharedValue<number>;
  startListening: () => Promise<void>;
  stopListening: () => void;
  resetTranscript: () => void;
  clearError: () => void;
};

/**
 * Manages live streaming speech-to-text via `expo-speech-recognition`,
 * driving `expo-thinking-orbs` amplitude and a rolling waveform array.
 */
export function useVoiceSession(): VoiceSession {
  const micAmplitude = useVoiceAmplitude();

  const [isListening, setIsListening] = useState(false);
  const [committedTranscript, setCommittedTranscript] = useState('');
  const [partialTranscript, setPartialTranscript] = useState('');
  const [waveform, setWaveform] = useState<number[]>(INITIAL_WAVEFORM);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const isListeningRef = useRef(false);
  const committedRef = useRef('');
  const partialRef = useRef('');
  const attemptRef = useRef(0);

  useSpeechRecognitionEvent('start', () => {
    isListeningRef.current = true;
    setIsListening(true);
  });

  useSpeechRecognitionEvent('end', () => {
    isListeningRef.current = false;
    setIsListening(false);
    micAmplitude.set(0);

    const trailing = partialRef.current;
    if (trailing) {
      const next = committedRef.current
        ? `${committedRef.current} ${trailing}`
        : trailing;
      committedRef.current = next;
      partialRef.current = '';
      setCommittedTranscript(next);
      setPartialTranscript('');
      console.log('[SpeechToText Final]:', next);
    }
  });

  useSpeechRecognitionEvent('result', (event) => {
    const text = event.results[0]?.transcript?.trim() ?? '';
    if (!text) return;

    if (event.isFinal) {
      const next = committedRef.current ? `${committedRef.current} ${text}` : text;
      committedRef.current = next;
      partialRef.current = '';
      setCommittedTranscript(next);
      setPartialTranscript('');
      console.log('[SpeechToText Final]:', next);
      return;
    }

    partialRef.current = text;
    setPartialTranscript(text);
    const combined = committedRef.current ? `${committedRef.current} ${text}` : text;
    console.log('[SpeechToText Live]:', combined);
  });

  useSpeechRecognitionEvent('volumechange', (event) => {
    if (!isListeningRef.current) return;
    // expo-speech-recognition reports volume in roughly -2..10.
    const normalized = event.value <= 0 ? 0.06 : Math.min(1, event.value / 10);
    const curved = normalized ** 0.75;
    micAmplitude.set(curved);
    setWaveform((prev) => [...prev.slice(1), Math.max(0.08, curved)]);
  });

  useSpeechRecognitionEvent('error', (event) => {
    isListeningRef.current = false;
    setIsListening(false);
    micAmplitude.set(0);

    if (event.error === 'aborted' || event.error === 'no-speech') {
      return;
    }
    console.warn('[SpeechToText Error]:', event.error, event.message);
    setVoiceError(event.message || `Speech recognition error: ${event.error}`);
  });

  const startListening = useCallback(async () => {
    if (isListeningRef.current) return;
    const attemptId = ++attemptRef.current;
    setVoiceError(null);

    try {
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        setVoiceError('Speech recognition is unavailable on this device.');
        return;
      }

      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (attemptId !== attemptRef.current) return;
      if (!permission.granted) {
        setVoiceError('Microphone and speech recognition permissions are required.');
        return;
      }

      isListeningRef.current = true;
      setIsListening(true);

      ExpoSpeechRecognitionModule.start({
        lang: 'en-US',
        interimResults: true,
        continuous: true,
        addsPunctuation: true,
        volumeChangeEventOptions:
          Platform.OS === 'web'
            ? undefined
            : {
                enabled: true,
                intervalMillis: 70,
              },
      });
    } catch (err) {
      isListeningRef.current = false;
      setIsListening(false);
      micAmplitude.set(0);
      setVoiceError(err instanceof Error ? err.message : 'Unable to start speech recognition.');
    }
  }, [micAmplitude]);

  const stopListening = useCallback(() => {
    attemptRef.current += 1;
    isListeningRef.current = false;
    setIsListening(false);
    micAmplitude.set(0);
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // Ignore if recognition already stopped.
    }
  }, [micAmplitude]);

  const resetTranscript = useCallback(() => {
    committedRef.current = '';
    partialRef.current = '';
    setCommittedTranscript('');
    setPartialTranscript('');
    setWaveform(INITIAL_WAVEFORM);
    setVoiceError(null);
  }, []);

  const clearError = useCallback(() => {
    setVoiceError(null);
  }, []);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, []);

  const transcript = [committedTranscript, partialTranscript].filter(Boolean).join(' ');

  return {
    isListening,
    transcript,
    committedTranscript,
    partialTranscript,
    waveform,
    voiceError,
    amplitude: micAmplitude.level,
    startListening,
    stopListening,
    resetTranscript,
    clearError,
  };
}
