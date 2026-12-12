import { createAudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import React, { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import {
  DEFAULT_VOICE_ID,
  loadSelectedVoice,
  saveSelectedVoice,
} from '@/storage/voice-settings';
import type { AudioGenerator } from '@/tts/AudioGenerator';
import { isVoiceId, type VoiceId } from '@/tts/voices';

export type PlaySoundOptions = {
  voice?: VoiceId;
  targetId?: string;
};

type VoiceContextType = {
  isPlaying: boolean;
  isLoading: boolean;
  isReady: boolean;
  isOffloaded: boolean;
  error: string | null;
  selectedVoice: VoiceId;
  activeTargetId: string | null;
  setSelectedVoice: (voice: VoiceId) => void;
  playSound: (text: string, voiceOrOptions?: VoiceId | PlaySoundOptions) => Promise<void>;
  stopSound: () => void;
  offloadTts: () => Promise<void>;
  reloadTts: () => Promise<boolean>;
  clearError: () => void;
};

export const VoiceContext = createContext<VoiceContextType>({
  isPlaying: false,
  isLoading: false,
  isReady: false,
  isOffloaded: false,
  error: null,
  selectedVoice: DEFAULT_VOICE_ID,
  activeTargetId: null,
  setSelectedVoice: () => {},
  playSound: async () => {},
  stopSound: () => {},
  offloadTts: async () => {},
  reloadTts: async () => false,
  clearError: () => {},
});

function createWav(samples: Float32Array): Uint8Array {
  const sampleRate = 44100;
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, value < 0 ? value * 32768 : value * 32767, true);
  }

  return new Uint8Array(buffer);
}

export const VoiceProvider = ({ children }: { children: React.ReactNode }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isOffloaded, setIsOffloaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedVoice, setSelectedVoiceState] = useState<VoiceId>(DEFAULT_VOICE_ID);
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null);

  const generatorRef = useRef<AudioGenerator | null>(null);
  const initPromiseRef = useRef<Promise<AudioGenerator | null> | null>(null);
  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const tempFileRef = useRef<File | null>(null);
  const selectedVoiceRef = useRef<VoiceId>(DEFAULT_VOICE_ID);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const cleanupAudio = useCallback(() => {
    try {
      playerRef.current?.pause();
    } catch {
      // Ignore pause errors.
    }
    try {
      playerRef.current?.remove();
    } catch {
      // Ignore cleanup errors.
    }
    playerRef.current = null;

    if (tempFileRef.current) {
      try {
        if (tempFileRef.current.exists) {
          tempFileRef.current.delete();
        }
      } catch {
        // Ignore temp file cleanup errors.
      }
      tempFileRef.current = null;
    }
  }, []);

  const ensureGenerator = useCallback(async (): Promise<AudioGenerator | null> => {
    if (Platform.OS === 'web') {
      throw new Error('On-device Supertonic TTS is only available on mobile builds.');
    }
    if (generatorRef.current && isReady) {
      return generatorRef.current;
    }
    if (initPromiseRef.current) {
      return initPromiseRef.current;
    }

    const promise = (async () => {
      if (mountedRef.current) {
        setIsOffloaded(false);
      }
      const { AudioGenerator } = await import('@/tts/AudioGenerator');
      const instance = generatorRef.current ?? new AudioGenerator();
      generatorRef.current = instance;
      await instance.initialize();
      if (mountedRef.current) {
        setIsReady(true);
        setIsOffloaded(false);
        setError(null);
      }
      return instance;
    })();

    initPromiseRef.current = promise;
    try {
      return await promise;
    } catch (err) {
      initPromiseRef.current = null;
      throw err;
    }
  }, [isReady]);

  useEffect(() => {
    mountedRef.current = true;

    void loadSelectedVoice().then((loaded) => {
      if (!mountedRef.current) return;
      selectedVoiceRef.current = loaded;
      setSelectedVoiceState(loaded);
    });

    if (Platform.OS !== 'web') {
      void ensureGenerator().catch((err) => {
        console.error('TTS initialization failed:', err);
        if (mountedRef.current) {
          setError(err instanceof Error ? err.message : 'TTS initialization failed.');
        }
      });
    }

    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      cleanupAudio();
    };
  }, [cleanupAudio, ensureGenerator]);

  const setSelectedVoice = useCallback((voice: VoiceId) => {
    selectedVoiceRef.current = voice;
    setSelectedVoiceState(voice);
    void saveSelectedVoice(voice);
  }, []);

  const stopSound = useCallback(() => {
    requestSeqRef.current += 1;
    cleanupAudio();
    setIsLoading(false);
    setIsPlaying(false);
    setActiveTargetId(null);
  }, [cleanupAudio]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const offloadTts = useCallback(async () => {
    requestSeqRef.current += 1;
    cleanupAudio();
    setIsLoading(false);
    setIsPlaying(false);
    setActiveTargetId(null);
    setIsReady(false);
    setIsOffloaded(true);
    initPromiseRef.current = null;

    const existing = generatorRef.current;
    generatorRef.current = null;
    if (existing) {
      await existing.unload().catch(() => {});
    }
  }, [cleanupAudio]);

  const reloadTts = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === 'web') return false;
    try {
      setIsOffloaded(false);
      setIsLoading(true);
      await ensureGenerator();
      return true;
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'TTS initialization failed.');
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [ensureGenerator]);

  const playSound = useCallback(
    async (text: string, voiceOrOptions?: VoiceId | PlaySoundOptions) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      const options: PlaySoundOptions =
        typeof voiceOrOptions === 'string'
          ? { voice: isVoiceId(voiceOrOptions) ? voiceOrOptions : undefined }
          : voiceOrOptions ?? {};

      const voiceToUse = options.voice ?? selectedVoiceRef.current;
      const targetId = options.targetId ?? null;
      const requestId = ++requestSeqRef.current;

      cleanupAudio();
      setError(null);
      setIsPlaying(false);
      setIsLoading(true);
      setActiveTargetId(targetId);

      try {
        const instance = await ensureGenerator();
        if (!instance || !mountedRef.current || requestSeqRef.current !== requestId) {
          return;
        }

        const samples = await instance.generate(trimmed, {
          voice: voiceToUse,
          lang: 'en',
          speed: 1.05,
          steps: 5,
        });

        if (!mountedRef.current || requestSeqRef.current !== requestId) {
          return;
        }

        const wav = createWav(samples);
        const file = new File(Paths.cache, `edith-${Date.now()}.wav`);
        await file.write(wav);

        if (!mountedRef.current || requestSeqRef.current !== requestId) {
          try {
            if (file.exists) file.delete();
          } catch {
            // Ignore cleanup failure.
          }
          return;
        }

        tempFileRef.current = file;
        const audioPlayer = createAudioPlayer({ uri: file.uri });
        playerRef.current = audioPlayer;

        audioPlayer.addListener('playbackStatusUpdate', (status) => {
          if (!mountedRef.current || requestSeqRef.current !== requestId) return;
          setIsPlaying(status.playing);

          if (status.didJustFinish) {
            cleanupAudio();
            setIsPlaying(false);
            setActiveTargetId(null);
          }
        });

        setIsLoading(false);
        setIsPlaying(true);
        audioPlayer.play();
      } catch (err) {
        console.error('Speech generation failed:', err);
        if (mountedRef.current && requestSeqRef.current === requestId) {
          setError(err instanceof Error ? err.message : 'Speech generation failed.');
          setIsLoading(false);
          setIsPlaying(false);
          setActiveTargetId(null);
        }
      }
    },
    [cleanupAudio, ensureGenerator],
  );

  return (
    <VoiceContext.Provider
      value={{
        isPlaying,
        isLoading,
        isReady,
        isOffloaded,
        error,
        selectedVoice,
        activeTargetId,
        setSelectedVoice,
        playSound,
        stopSound,
        offloadTts,
        reloadTts,
        clearError,
      }}>
      {children}
    </VoiceContext.Provider>
  );
};
