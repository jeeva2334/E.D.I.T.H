import { type ComponentRef, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { Colors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type TouchSliderProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  accessibilityLabel: string;
  onValueChange: (value: number) => void;
  onSlidingChange?: (sliding: boolean) => void;
};

/**
 * Horizontal touch slider used for adjusting token budgets.
 */
export function TouchSlider({
  value,
  min,
  max,
  step = 1,
  accessibilityLabel,
  onValueChange,
  onSlidingChange,
}: TouchSliderProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const trackRef = useRef<ComponentRef<typeof View>>(null);
  const metricsRef = useRef({ pageX: 0, width: 1 });

  const commitFromPageX = (pageX: number) => {
    const { pageX: trackX, width } = metricsRef.current;
    if (width <= 0) return;

    const ratio = Math.max(0, Math.min(1, (pageX - trackX) / width));
    if (max <= min) {
      onValueChange(min);
      return;
    }

    let next = min + ratio * (max - min);
    if (step > 0) {
      next = min + Math.round((next - min) / step) * step;
    } else {
      next = Math.round(next);
    }
    onValueChange(Math.max(min, Math.min(max, next)));
  };

  const ratio = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 1;
  const pct = Math.round(ratio * 1000) / 10;

  return (
    <View
      ref={trackRef}
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value }}
      onLayout={(evt) => {
        const width = evt.nativeEvent.layout.width;
        if (width > 0) {
          metricsRef.current.width = width;
        }
        trackRef.current?.measureInWindow((x, _y, measuredWidth) => {
          if (measuredWidth > 0) {
            metricsRef.current = { pageX: x, width: measuredWidth };
          }
        });
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(evt) => {
        onSlidingChange?.(true);
        const touchPageX = evt.nativeEvent.pageX;
        trackRef.current?.measureInWindow((x, _y, width) => {
          if (width > 0) {
            metricsRef.current = { pageX: x, width };
          }
          commitFromPageX(touchPageX);
        });
      }}
      onResponderMove={(evt) => {
        commitFromPageX(evt.nativeEvent.pageX);
      }}
      onResponderRelease={() => {
        onSlidingChange?.(false);
      }}
      onResponderTerminate={() => {
        onSlidingChange?.(false);
      }}
      style={styles.sliderTouchArea}>
      <View style={styles.progressTrack} pointerEvents="none">
        <View style={[styles.progressFill, { width: `${pct}%` }]} />
      </View>
      <View style={[styles.sliderThumb, { left: `${pct}%` }]} pointerEvents="none" />
    </View>
  );
}

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  sliderTouchArea: {
    flex: 1,
    height: 32,
    justifyContent: 'center',
    position: 'relative',
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.track,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: theme.primary,
  },
  sliderThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    marginLeft: -9,
    backgroundColor: theme.primary,
    borderWidth: 2.5,
    borderColor: theme.surface,
    shadowColor: theme.shadow,
    shadowOpacity: 0.22,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  });
}
