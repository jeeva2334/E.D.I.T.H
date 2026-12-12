import {
  MessageSquare,
  Search,
  Settings,
  SquarePen,
  Trash,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Alert,
  BackHandler,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { ResourceGauges } from '@/components/resource-gauges';
import { Colors, MaxContentWidth } from '@/constants/theme';
import { useSystemStats } from '@/hooks/use-system-stats';
import { useIsDark, useTheme } from '@/hooks/use-theme';
import type { ChatSession } from '@/storage/chat-history';

const PAGE_SIZE = 10;
const EDGE_SWIPE_WIDTH = 44;
const SWIPE_OPEN_RATIO = 0.25;
const SWIPE_VELOCITY_THRESHOLD = 450;

function dismissKeyboard() {
  Keyboard.dismiss();
}

type SideDrawerProps = {
  children: ReactNode;
  visible: boolean;
  openGestureEnabled?: boolean;
  sessions: ChatSession[];
  activeSessionId: string | null;
  isModelReady: boolean;
  isLoadingModel: boolean;
  usingGpu?: boolean;
  onOpen: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
  onNewChat: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onClearAllSessions: () => void;
};

function formatRelativeTime(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

function getPreviewText(session: ChatSession): string {
  const last = [...session.messages]
    .reverse()
    .find((msg) => msg.content.trim().length > 0);
  if (!last) return 'No messages';
  return last.content.replace(/\s+/g, ' ').trim();
}

/**
 * Full-screen left-sliding drawer housing Settings (model loading), New Chat,
 * and paginated local chat history (10 chats per page with "Show more").
 */
export function SideDrawer({
  children,
  visible,
  openGestureEnabled = true,
  sessions,
  activeSessionId,
  isModelReady,
  isLoadingModel,
  usingGpu = false,
  onOpen,
  onClose,
  onOpenSettings,
  onNewChat,
  onSelectSession,
  onDeleteSession,
  onClearAllSessions,
}: SideDrawerProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const theme = useTheme();
  const isDark = useIsDark();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [prevVisible, setPrevVisible] = useState(visible);
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const systemStats = useSystemStats({ enabled: visible });

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setVisibleCount(PAGE_SIZE);
    }
  }

  const translateX = useSharedValue(visible ? 0 : -screenWidth);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  const openPan = usePanGesture({
    enabled: !visible && openGestureEnabled,
    hitSlop: { left: 0, width: EDGE_SWIPE_WIDTH },
    activeOffsetX: 12,
    failOffsetX: -12,
    failOffsetY: [-18, 18],
    onActivate: () => {
      'worklet';
      scheduleOnRN(dismissKeyboard);
    },
    onUpdate: (event) => {
      'worklet';
      const width = Math.max(screenWidth, 1);
      const nextX = Math.min(0, Math.max(-width, -width + event.translationX));
      translateX.set(nextX);
      backdropOpacity.set(Math.max(0, Math.min(1, (nextX + width) / width)));
    },
    onDeactivate: (event) => {
      'worklet';
      const width = Math.max(screenWidth, 1);
      const shouldOpen =
        !event.canceled &&
        (event.translationX > width * SWIPE_OPEN_RATIO ||
          event.velocityX > SWIPE_VELOCITY_THRESHOLD);

      if (shouldOpen) {
        translateX.set(
          withTiming(0, {
            duration: 240,
            easing: Easing.out(Easing.cubic),
          }),
        );
        backdropOpacity.set(withTiming(1, { duration: 200 }));
        scheduleOnRN(onOpen);
      } else {
        translateX.set(
          withTiming(-width, {
            duration: 220,
            easing: Easing.out(Easing.cubic),
          }),
        );
        backdropOpacity.set(withTiming(0, { duration: 180 }));
      }
    },
  });

  const closePan = usePanGesture({
    enabled: visible,
    activeOffsetX: -14,
    failOffsetX: 14,
    failOffsetY: [-18, 18],
    onActivate: () => {
      'worklet';
      scheduleOnRN(dismissKeyboard);
    },
    onUpdate: (event) => {
      'worklet';
      const width = Math.max(screenWidth, 1);
      const nextX = Math.min(0, Math.max(-width, event.translationX));
      translateX.set(nextX);
      backdropOpacity.set(Math.max(0, Math.min(1, (nextX + width) / width)));
    },
    onDeactivate: (event) => {
      'worklet';
      const width = Math.max(screenWidth, 1);
      const shouldClose =
        !event.canceled &&
        (-event.translationX > width * SWIPE_OPEN_RATIO ||
          event.velocityX < -SWIPE_VELOCITY_THRESHOLD);

      if (shouldClose) {
        translateX.set(
          withTiming(-width, {
            duration: 220,
            easing: Easing.out(Easing.cubic),
          }),
        );
        backdropOpacity.set(withTiming(0, { duration: 180 }));
        scheduleOnRN(onClose);
      } else {
        translateX.set(
          withTiming(0, {
            duration: 220,
            easing: Easing.out(Easing.cubic),
          }),
        );
        backdropOpacity.set(withTiming(1, { duration: 180 }));
      }
    },
  });

  useEffect(() => {
    if (visible) {
      dismissKeyboard();
      translateX.set(
        withTiming(0, {
          duration: 260,
          easing: Easing.out(Easing.cubic),
        }),
      );
      backdropOpacity.set(withTiming(1, { duration: 220 }));
    } else {
      translateX.set(
        withTiming(-screenWidth, {
          duration: 240,
          easing: Easing.out(Easing.cubic),
        }),
      );
      backdropOpacity.set(withTiming(0, { duration: 200 }));
    }
  }, [backdropOpacity, screenWidth, translateX, visible]);

  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose, visible]);

  const drawerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const filteredSessions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return sessions;
    return sessions.filter((session) => {
      if (session.title.toLowerCase().includes(trimmed)) return true;
      return session.messages.some((msg) =>
        msg.content.toLowerCase().includes(trimmed),
      );
    });
  }, [query, sessions]);

  const visibleSessions = useMemo(
    () => filteredSessions.slice(0, visibleCount),
    [filteredSessions, visibleCount],
  );
  const remainingCount = Math.max(0, filteredSessions.length - visibleSessions.length);

  const handleDelete = (session: ChatSession) => {
    if (Platform.OS === 'web') {
      onDeleteSession(session.id);
      return;
    }
    Alert.alert('Delete chat', `Remove "${session.title}" from local history?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => onDeleteSession(session.id),
      },
    ]);
  };

  const handleClearAll = () => {
    if (sessions.length === 0) return;
    if (Platform.OS === 'web') {
      onClearAllSessions();
      return;
    }
    Alert.alert(
      'Clear chat history',
      'Delete all locally saved chats? This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: onClearAllSessions,
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <GestureDetector gesture={openPan}>
        <View style={styles.content}>{children}</View>
      </GestureDetector>

      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        style={[styles.backdrop, backdropAnimatedStyle]}
      />

      <GestureDetector gesture={closePan}>
        <Animated.View
          pointerEvents={visible ? 'auto' : 'none'}
          accessibilityViewIsModal={visible}
          accessibilityElementsHidden={!visible}
          importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
          style={[styles.drawer, drawerAnimatedStyle]}>
          <View
            style={[
              styles.frame,
              {
                paddingTop: insets.top + 10,
                paddingBottom: Math.max(insets.bottom, 14),
              },
            ]}>
            {/* Top Drawer Bar: Settings on top-left, Title, New Chat + Close */}
            <View style={styles.header}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open settings"
                onPress={onOpenSettings}
                style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}>
                <Settings size={20} color={theme.text} strokeWidth={2} />
              </Pressable>

              <Text style={styles.headerTitle}>EDITH</Text>

              <View style={styles.headerRight}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="New chat"
                  onPress={() => {
                    onNewChat();
                    onClose();
                  }}
                  style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}>
                  <SquarePen size={18} color={theme.text} strokeWidth={2} />
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close drawer"
                  onPress={onClose}
                  style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}>
                  <X size={20} color={theme.text} strokeWidth={2} />
                </Pressable>
              </View>
            </View>

            {/* CPU / GPU / RAM Gauge Strip */}
            <ResourceGauges
              stats={systemStats}
              isModelReady={isModelReady}
              isLoadingModel={isLoadingModel}
              usingGpu={usingGpu}
            />

            {/* Recent Chats Section Header */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent Chats</Text>
              {sessions.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear all chats"
                  onPress={handleClearAll}
                  style={({ pressed }) => [pressed && styles.pressed]}>
                  <Text style={styles.clearAllText}>Clear all</Text>
                </Pressable>
              ) : null}
            </View>

            {/* Search Chats */}
            <View style={styles.searchBar}>
              <Search size={17} color={theme.placeholder} strokeWidth={2} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={(text) => {
                  setQuery(text);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Search recent chats..."
                placeholderTextColor={theme.placeholder}
                keyboardAppearance={isDark ? 'dark' : 'light'}
                returnKeyType="search"
                accessibilityLabel="Search recent chats"
              />
              {query.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => {
                    setQuery('');
                    setVisibleCount(PAGE_SIZE);
                  }}
                  style={({ pressed }) => [styles.clearBtn, pressed && styles.pressed]}>
                  <X size={14} color={theme.textSecondary} strokeWidth={2.2} />
                </Pressable>
              ) : null}
            </View>

            {/* Paginated Recent Chats */}
            {visibleSessions.length === 0 ? (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconCircle}>
                  <MessageSquare size={24} color={theme.primaryText} strokeWidth={1.9} />
                </View>
                <Text style={styles.emptyTitle}>
                  {sessions.length === 0 ? 'No recent chats yet' : 'No matching chats'}
                </Text>
                <Text style={styles.emptySubtitle}>
                  {sessions.length === 0
                    ? 'Start chatting on the home screen and your conversations will appear here.'
                    : 'Try searching with a different keyword.'}
                </Text>
              </View>
            ) : (
              <FlatList
                data={visibleSessions}
                keyExtractor={(item) => item.id}
                style={styles.list}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => {
                  const isActive = item.id === activeSessionId;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Open chat ${item.title}`}
                      onPress={() => {
                        onSelectSession(item.id);
                        onClose();
                      }}
                      style={({ pressed }) => [
                        styles.chatCard,
                        isActive && styles.chatCardActive,
                        pressed && styles.pressed,
                      ]}>
                      <View style={styles.chatHeader}>
                        <View style={styles.chatTitleRow}>
                          {isActive ? <View style={styles.activeDot} /> : null}
                          <Text style={styles.chatTitle} numberOfLines={1}>
                            {item.title}
                          </Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Delete chat ${item.title}`}
                          onPress={(e) => {
                            e.stopPropagation();
                            handleDelete(item);
                          }}
                          hitSlop={8}
                          style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}>
                          <Trash size={14} color={theme.textMuted} strokeWidth={2} />
                        </Pressable>
                      </View>

                      <Text style={styles.chatPreview} numberOfLines={1}>
                        {getPreviewText(item)}
                      </Text>

                      <View style={styles.chatMeta}>
                        <Text style={styles.metaText}>
                          {formatRelativeTime(item.updatedAt)}
                        </Text>
                        <View style={styles.metaDot} />
                        <Text style={styles.metaText}>
                          {item.messages.length}{' '}
                          {item.messages.length === 1 ? 'msg' : 'msgs'}
                        </Text>
                        {item.modelName ? (
                          <>
                            <View style={styles.metaDot} />
                            <Text style={styles.modelTag} numberOfLines={1}>
                              {item.modelName}
                            </Text>
                          </>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                }}
                ListFooterComponent={
                  remainingCount > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Show more recent chats"
                      onPress={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                      style={({ pressed }) => [
                        styles.showMoreButton,
                        pressed && styles.pressed,
                      ]}>
                      <Text style={styles.showMoreText}>
                        Show more ({Math.min(PAGE_SIZE, remainingCount)} of {remainingCount})
                      </Text>
                    </Pressable>
                  ) : undefined
                }
              />
            )}
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    backgroundColor: theme.backdrop,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
    backgroundColor: theme.screen,
    alignItems: 'center',
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: 18,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: theme.text,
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
  searchBar: {
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.surface,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    color: theme.text,
    paddingVertical: 6,
  },
  clearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  clearAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.errorText,
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: 10,
    paddingBottom: 16,
  },
  chatCard: {
    backgroundColor: theme.surface,
    borderRadius: 18,
    padding: 14,
    gap: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
  },
  chatCardActive: {
    borderWidth: 1.5,
    borderColor: theme.primary,
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  chatTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: theme.primary,
  },
  chatTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: theme.text,
  },
  deleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatPreview: {
    fontSize: 13.5,
    color: theme.textSecondary,
  },
  chatMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  metaText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: theme.textMuted,
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: theme.metaDot,
  },
  modelTag: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '500',
    color: theme.primaryText,
  },
  showMoreButton: {
    marginTop: 4,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.surfaceAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showMoreText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.primaryText,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  emptyIconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: theme.surfaceAccent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: theme.text,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.textSecondary,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.985 }],
  },
  });
}
