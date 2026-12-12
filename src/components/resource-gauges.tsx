import { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Colors } from '@/constants/theme';
import type { SystemResourceStats } from '@/hooks/use-system-stats';
import { useTheme } from '@/hooks/use-theme';

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];

type ResourceGaugesProps = {
  stats: SystemResourceStats;
  isModelReady: boolean;
  isLoadingModel: boolean;
  usingGpu: boolean;
};

const GAUGE_SIZE = 66;
const STROKE_WIDTH = 6;
const CENTER = GAUGE_SIZE / 2;
const RADIUS = (GAUGE_SIZE - STROKE_WIDTH) / 2;
const START_ANGLE = -120;
const SWEEP_ANGLE = 240;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const TRACK_PATH = describeArc(
  CENTER,
  CENTER,
  RADIUS,
  START_ANGLE,
  START_ANGLE + SWEEP_ANGLE,
);

function pickGaugeColor(percent: number | null, theme: AppTheme): string {
  if (percent === null) return theme.mutedDot;
  if (percent >= 85) return theme.errorText;
  if (percent >= 65) return theme.warningDot;
  return theme.primary;
}

function formatGbShort(mb: number | null): string {
  if (mb === null || !Number.isFinite(mb)) return '--';
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${gb >= 10 ? Math.round(gb) : gb.toFixed(1)}G`;
  }
  return `${Math.round(mb)}M`;
}

function SingleGauge({
  label,
  percent,
  displayValue,
  subLabel,
  accentColor,
  trackColor,
  styles,
}: {
  label: string;
  percent: number;
  displayValue: string;
  subLabel: string;
  accentColor: string;
  trackColor: string;
  styles: ReturnType<typeof createStyles>;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const activePath =
    clamped > 1
      ? describeArc(
          CENTER,
          CENTER,
          RADIUS,
          START_ANGLE,
          START_ANGLE + (clamped / 100) * SWEEP_ANGLE,
        )
      : null;

  return (
    <View style={styles.gaugeItem}>
      <View style={styles.svgBox}>
        <Svg width={GAUGE_SIZE} height={GAUGE_SIZE - 8} viewBox={`0 0 ${GAUGE_SIZE} ${GAUGE_SIZE - 4}`}>
          <Path
            d={TRACK_PATH}
            stroke={trackColor}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            fill="none"
          />
          {activePath ? (
            <Path
              d={activePath}
              stroke={accentColor}
              strokeWidth={STROKE_WIDTH}
              strokeLinecap="round"
              fill="none"
            />
          ) : null}
        </Svg>
        <View style={styles.centerOverlay} pointerEvents="none">
          <Text style={styles.valueText} numberOfLines={1}>
            {displayValue}
          </Text>
        </View>
      </View>

      <Text style={styles.labelText}>{label}</Text>
      <Text style={styles.subLabelText} numberOfLines={1}>
        {subLabel}
      </Text>
    </View>
  );
}

/**
 * Compact 3-gauge telemetry strip (CPU, GPU, RAM) designed for the side drawer.
 */
export function ResourceGauges({
  stats,
  isModelReady,
  isLoadingModel,
  usingGpu,
}: ResourceGaugesProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const cpuPercent = stats.cpuPercent;
  const cpuDisplay = cpuPercent !== null ? `${Math.round(cpuPercent)}%` : '--';
  const cpuSub =
    stats.cpuCores !== null
      ? `${stats.cpuCores} cores`
      : stats.nativeAvailable
        ? 'App CPU'
        : 'Rebuild req.';

  const gpuBackendLabel = Platform.OS === 'ios' ? 'Metal' : 'OpenCL';
  let gpuGaugePercent = 0;
  let gpuDisplay = 'IDLE';
  let gpuSub = 'No model';
  let gpuColor: string = theme.mutedDot;

  if (stats.gpuPercent !== null) {
    gpuGaugePercent = stats.gpuPercent;
    gpuDisplay = `${Math.round(stats.gpuPercent)}%`;
    gpuSub = isModelReady && usingGpu ? gpuBackendLabel : 'Live';
    gpuColor = pickGaugeColor(stats.gpuPercent, theme);
  } else if (isLoadingModel) {
    gpuGaugePercent = 50;
    gpuDisplay = 'LOAD';
    gpuSub = 'Initializing';
    gpuColor = theme.warningDot;
  } else if (isModelReady && usingGpu) {
    gpuGaugePercent = 100;
    gpuDisplay = 'ON';
    gpuSub = gpuBackendLabel;
    gpuColor = theme.listeningDot;
  } else if (isModelReady) {
    gpuGaugePercent = 15;
    gpuDisplay = 'CPU';
    gpuSub = 'Offload off';
    gpuColor = theme.idleDot;
  }

  const ramPercent = stats.ramPercent;
  const ramDisplay = ramPercent !== null ? `${Math.round(ramPercent)}%` : '--';
  const ramSub =
    stats.deviceRamUsedMb !== null && stats.deviceRamTotalMb !== null
      ? `${formatGbShort(stats.deviceRamUsedMb)}/${formatGbShort(stats.deviceRamTotalMb)}`
      : stats.deviceRamTotalMb !== null
        ? `${formatGbShort(stats.deviceRamTotalMb)} tot`
        : 'RAM';

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <SingleGauge
          label="CPU"
          percent={cpuPercent ?? 0}
          displayValue={cpuDisplay}
          subLabel={cpuSub}
          accentColor={pickGaugeColor(cpuPercent, theme)}
          trackColor={theme.track}
          styles={styles}
        />

        <SingleGauge
          label="GPU"
          percent={gpuGaugePercent}
          displayValue={gpuDisplay}
          subLabel={gpuSub}
          accentColor={gpuColor}
          trackColor={theme.track}
          styles={styles}
        />

        <SingleGauge
          label="RAM"
          percent={ramPercent ?? 0}
          displayValue={ramDisplay}
          subLabel={ramSub}
          accentColor={pickGaugeColor(ramPercent, theme)}
          trackColor={theme.track}
          styles={styles}
        />
      </View>

      {stats.appRamMb !== null ? (
        <View style={styles.footerRow}>
          <Text style={styles.footerText}>
            EDITH App RAM: {formatGbShort(stats.appRamMb)}
          </Text>
          {stats.lowMemory ? (
            <Text style={styles.lowMemText}>Low memory</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    card: {
      backgroundColor: theme.surface,
      borderRadius: 20,
      paddingHorizontal: 12,
      paddingTop: 12,
      paddingBottom: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      shadowColor: theme.shadow,
      shadowOpacity: 0.04,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
      gap: 8,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    gaugeItem: {
      flex: 1,
      alignItems: 'center',
    },
    svgBox: {
      width: GAUGE_SIZE,
      height: GAUGE_SIZE - 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    centerOverlay: {
      position: 'absolute',
      top: 16,
      left: 0,
      right: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    valueText: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.textStrong,
      letterSpacing: -0.3,
    },
    labelText: {
      marginTop: -2,
      fontSize: 11.5,
      fontWeight: '700',
      color: theme.text,
      letterSpacing: 0.4,
    },
    subLabelText: {
      marginTop: 1,
      fontSize: 10.5,
      fontWeight: '500',
      color: theme.textMuted,
    },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 6,
      paddingHorizontal: 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.border,
    },
    footerText: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.textSecondary,
    },
    lowMemText: {
      fontSize: 11,
      fontWeight: '600',
      color: theme.errorText,
    },
  });
}
