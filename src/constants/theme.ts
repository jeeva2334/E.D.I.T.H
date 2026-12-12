/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#171C1B',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#5C6764',

    screen: '#EFF4F2',
    surface: '#FFFFFF',
    surfaceElevated: '#F6FAF8',
    surfaceMuted: '#EFF4F2',
    surfaceAccent: '#E1EFEA',
    surfaceAccentSelected: '#EDF6F3',
    border: '#DFEAE5',
    borderStrong: '#C9D8D3',
    track: '#D7E5E0',
    metaDot: '#B8C4C0',

    primary: '#0C6F63',
    primaryPressed: '#0A5E53',
    primaryText: '#0C6F63',
    onPrimary: '#FFFFFF',
    orbColor: '#0C6F63',
    orbColorTo: '#6BB8A8',
    micHalo: '#D6EBE5',
    micHaloActive: '#BFE2D8',
    listeningDot: '#12B886',
    idleDot: '#5EA496',
    mutedDot: '#9AA5A1',
    warningDot: '#D97706',

    textStrong: '#111615',
    textMuted: '#63716D',
    textChip: '#34403D',
    placeholder: '#65706D',

    codeBg: '#E3ECE8',
    codespanBg: '#DFECE7',
    blockquoteBg: '#E5EFEA',
    thinkingText: '#3D4B47',
    thinkingCodeBg: '#DAE8E2',
    thinkingCodespanBg: '#D6E6DF',
    thinkingBlockquoteBg: '#DCEAE4',

    errorBg: '#FEE2E2',
    errorBorder: '#FECACA',
    errorText: '#B91C1C',
    warningBg: '#FFFBEB',
    warningBorder: '#FDE68A',
    warningText: '#B45309',
    warningTrack: '#D97706',
    successBg: '#F3FAF7',
    successBorder: '#CBE3DA',

    shadow: '#0D2620',
    backdrop: 'rgba(13, 38, 32, 0.28)',
    backdropStrong: 'rgba(13, 38, 32, 0.35)',
  },
  dark: {
    text: '#F0F5F3',
    background: '#0D1211',
    backgroundElement: '#1B2421',
    backgroundSelected: '#26332F',
    textSecondary: '#A4B2AE',

    screen: '#0D1211',
    surface: '#161E1C',
    surfaceElevated: '#1C2623',
    surfaceMuted: '#212C29',
    surfaceAccent: '#16332C',
    surfaceAccentSelected: '#142B25',
    border: '#25332E',
    borderStrong: '#33453F',
    track: '#283732',
    metaDot: '#51635E',

    primary: '#0E8373',
    primaryPressed: '#0B6D60',
    primaryText: '#38CBB6',
    onPrimary: '#FFFFFF',
    orbColor: '#2CC2AC',
    orbColorTo: '#8CE6D7',
    micHalo: '#173A33',
    micHaloActive: '#1E4C43',
    listeningDot: '#20D49B',
    idleDot: '#4FA897',
    mutedDot: '#657570',
    warningDot: '#F59E0B',

    textStrong: '#FFFFFF',
    textMuted: '#93A39E',
    textChip: '#D1DDD9',
    placeholder: '#7D8E89',

    codeBg: '#1B2522',
    codespanBg: '#19352E',
    blockquoteBg: '#162622',
    thinkingText: '#B0BFBA',
    thinkingCodeBg: '#1D2C28',
    thinkingCodespanBg: '#1B3A32',
    thinkingBlockquoteBg: '#192925',

    errorBg: '#3A191B',
    errorBorder: '#6B2A2E',
    errorText: '#FCA5A5',
    warningBg: '#2B2110',
    warningBorder: '#634817',
    warningText: '#FBBF24',
    warningTrack: '#D97706',
    successBg: '#122922',
    successBorder: '#235244',

    shadow: '#000000',
    backdrop: 'rgba(0, 0, 0, 0.56)',
    backdropStrong: 'rgba(0, 0, 0, 0.65)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
