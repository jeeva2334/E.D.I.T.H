import * as Device from 'expo-device';
import { useEffect, useRef, useState } from 'react';
import { NativeModules, Platform } from 'react-native';

type NativeSystemStatsPayload = {
  deviceRamTotalMb: number;
  deviceRamUsedMb: number;
  deviceRamAvailMb: number;
  deviceRamPercent: number;
  appRamMb: number;
  lowMemory: boolean;
  appCpuMs: number;
  wallClockMs: number;
  cpuCores: number;
  gpuPercent: number;
  thermalStatus: number;
};

interface SystemStatsNativeModule {
  getStats(): Promise<NativeSystemStatsPayload>;
}

const nativeSystemStats = NativeModules.SystemStats as
  | SystemStatsNativeModule
  | undefined;

export type SystemResourceStats = {
  nativeAvailable: boolean;
  cpuPercent: number | null;
  cpuCores: number | null;
  gpuPercent: number | null;
  ramPercent: number | null;
  deviceRamUsedMb: number | null;
  deviceRamTotalMb: number | null;
  appRamMb: number | null;
  lowMemory: boolean;
  thermalStatus: number | null;
};

type CpuSample = {
  appCpuMs: number;
  wallClockMs: number;
};

const INITIAL_STATS: SystemResourceStats = {
  nativeAvailable: false,
  cpuPercent: null,
  cpuCores: null,
  gpuPercent: null,
  ramPercent: null,
  deviceRamUsedMb: null,
  deviceRamTotalMb:
    typeof Device.totalMemory === 'number' && Device.totalMemory > 0
      ? Math.round((Device.totalMemory / (1024 * 1024)) * 10) / 10
      : null,
  appRamMb: null,
  lowMemory: false,
  thermalStatus: null,
};

function readFallbackStats(): SystemResourceStats {
  const totalMb =
    typeof Device.totalMemory === 'number' && Device.totalMemory > 0
      ? Math.round((Device.totalMemory / (1024 * 1024)) * 10) / 10
      : null;

  if (Platform.OS === 'web' && typeof performance !== 'undefined') {
    const perfWithMemory = performance as Performance & {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
    };
    if (perfWithMemory.memory && perfWithMemory.memory.jsHeapSizeLimit > 0) {
      const appRamMb =
        Math.round((perfWithMemory.memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
      const limitMb =
        Math.round((perfWithMemory.memory.jsHeapSizeLimit / (1024 * 1024)) * 10) / 10;
      return {
        ...INITIAL_STATS,
        deviceRamTotalMb: totalMb ?? limitMb,
        deviceRamUsedMb: appRamMb,
        appRamMb,
        ramPercent:
          limitMb > 0 ? Math.min(100, Math.round((appRamMb / limitMb) * 1000) / 10) : null,
      };
    }
  }

  return {
    ...INITIAL_STATS,
    deviceRamTotalMb: totalMb,
  };
}

/**
 * Polls device/app CPU, GPU, and RAM metrics while `enabled` is true.
 * Uses the native `SystemStats` Android module when available, with graceful fallback.
 */
export function useSystemStats(options: {
  enabled: boolean;
  intervalMs?: number;
}): SystemResourceStats {
  const { enabled, intervalMs = 1500 } = options;
  const [stats, setStats] = useState<SystemResourceStats>(() => readFallbackStats());
  const prevCpuSampleRef = useRef<CpuSample | null>(null);
  const lastCpuPercentRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) {
      prevCpuSampleRef.current = null;
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let isFirstSample = true;

    const poll = async () => {
      if (Platform.OS !== 'android' || !nativeSystemStats?.getStats) {
        if (!cancelled) {
          setStats(readFallbackStats());
        }
        return;
      }

      try {
        const raw = await nativeSystemStats.getStats();
        if (cancelled) return;

        let cpuPercent = lastCpuPercentRef.current;
        const prev = prevCpuSampleRef.current;
        if (prev) {
          const deltaCpu = raw.appCpuMs - prev.appCpuMs;
          const deltaWall = raw.wallClockMs - prev.wallClockMs;
          if (deltaWall > 50 && deltaCpu >= 0) {
            const cores = Math.max(1, raw.cpuCores || 1);
            const normalized = (deltaCpu / (deltaWall * cores)) * 100;
            cpuPercent = Math.min(100, Math.max(0, Math.round(normalized * 10) / 10));
            lastCpuPercentRef.current = cpuPercent;
          }
        }
        prevCpuSampleRef.current = {
          appCpuMs: raw.appCpuMs,
          wallClockMs: raw.wallClockMs,
        };

        setStats({
          nativeAvailable: true,
          cpuPercent,
          cpuCores: raw.cpuCores,
          gpuPercent: raw.gpuPercent >= 0 ? Math.round(raw.gpuPercent * 10) / 10 : null,
          ramPercent: Math.min(100, Math.max(0, raw.deviceRamPercent)),
          deviceRamUsedMb: raw.deviceRamUsedMb,
          deviceRamTotalMb: raw.deviceRamTotalMb,
          appRamMb: raw.appRamMb,
          lowMemory: raw.lowMemory,
          thermalStatus: raw.thermalStatus >= 0 ? raw.thermalStatus : null,
        });
      } catch {
        if (!cancelled) {
          setStats(readFallbackStats());
        }
      }

      if (!cancelled) {
        const nextDelay = isFirstSample ? 350 : intervalMs;
        isFirstSample = false;
        timerId = setTimeout(() => {
          void poll();
        }, nextDelay);
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timerId) {
        clearTimeout(timerId);
      }
    };
  }, [enabled, intervalMs]);

  return stats;
}
