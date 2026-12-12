import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useMemo } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ModelProvider } from '@/context/ai';
import { VoiceProvider } from '@/context/voice';
import { useIsDark, useTheme } from '@/hooks/use-theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const isDark = useIsDark();
  const theme = useTheme();

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.screen).catch(() => {});
  }, [theme.screen]);

  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: theme.primary,
        background: theme.screen,
        card: theme.surface,
        text: theme.text,
        border: theme.border,
        notification: theme.primary,
      },
    };
  }, [isDark, theme]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.screen }}>
      <ThemeProvider value={navigationTheme}>
        <VoiceProvider>
          <ModelProvider>
            <AnimatedSplashOverlay />
            <Stack screenOptions={{ contentStyle: { backgroundColor: theme.screen } }}>
              <Stack.Screen name="index" options={{ title: 'Home', headerShown: false }} />
              <Stack.Screen name="settings" options={{ title: 'Settings', headerShown: false }} />
              <Stack.Screen name="model-settings" options={{ title: 'Model Settings', headerShown: false }} />
              <Stack.Screen name="customization" options={{ title: 'Customization', headerShown: false }} />
              <Stack.Screen name="tools" options={{ title: 'Tools List', headerShown: false }} />
              <Stack.Screen name="mcp" options={{ title: 'MCP Servers', headerShown: false }} />
              <Stack.Screen name="history" options={{ title: 'Chat History', headerShown: false }} />
              <Stack.Screen name="explore" options={{ title: 'Explore' }} />
            </Stack>
          </ModelProvider>
        </VoiceProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
