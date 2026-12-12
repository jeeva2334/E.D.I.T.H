import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, MessageSquare, Search, Trash, X } from 'lucide-react-native';
import { useContext, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, MaxContentWidth } from '@/constants/theme';
import { ModelContext } from '@/context/ai';
import { useIsDark, useTheme } from '@/hooks/use-theme';
import type { ChatSession } from '@/storage/chat-history';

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

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const isDark = useIsDark();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    sessions,
    activeSessionId,
    historyLoaded,
    openSession,
    deleteSession,
    clearAllSessions,
  } = useContext(ModelContext);

  const [query, setQuery] = useState('');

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

  const handleOpenSession = async (sessionId: string) => {
    await openSession(sessionId);
    router.back();
  };

  const handleDeleteSession = (session: ChatSession) => {
    if (Platform.OS === 'web') {
      void deleteSession(session.id);
      return;
    }

    Alert.alert(
      'Delete chat',
      `Remove "${session.title}" from local history?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteSession(session.id);
          },
        },
      ],
    );
  };

  const handleClearAll = () => {
    if (sessions.length === 0) return;

    if (Platform.OS === 'web') {
      void clearAllSessions();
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
          onPress: () => {
            void clearAllSessions();
          },
        },
      ],
    );
  };

  return (
    <View style={styles.screen}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={styles.frame}>
        {/* Header */}
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to home"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}>
            <ArrowLeft size={20} color={theme.text} strokeWidth={2} />
          </Pressable>

          <Text style={styles.headerTitle}>Chat History</Text>

          {sessions.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear all chat history"
              onPress={handleClearAll}
              style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}>
              <Trash size={18} color={theme.errorText} strokeWidth={2} />
            </Pressable>
          ) : (
            <View style={styles.headerSpacer} />
          )}
        </View>

        {/* Search */}
        {sessions.length > 0 ? (
          <View style={styles.searchWrapper}>
            <View style={styles.searchBar}>
              <Search size={17} color={theme.placeholder} strokeWidth={2} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="Search saved chats..."
                placeholderTextColor={theme.placeholder}
                keyboardAppearance={isDark ? 'dark' : 'light'}
                returnKeyType="search"
                accessibilityLabel="Search saved chats"
              />
              {query.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setQuery('')}
                  style={({ pressed }) => [styles.clearSearchBtn, pressed && styles.pressed]}>
                  <X size={15} color={theme.textSecondary} strokeWidth={2.2} />
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Content */}
        {!historyLoaded ? (
          <View style={styles.emptyContainer}>
            <ActivityIndicator size="small" color={theme.primaryText} />
            <Text style={styles.emptySubtitle}>Loading saved chats...</Text>
          </View>
        ) : filteredSessions.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <MessageSquare size={26} color={theme.primaryText} strokeWidth={1.9} />
            </View>
            <Text style={styles.emptyTitle}>
              {sessions.length === 0 ? 'No saved chats yet' : 'No matching chats'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {sessions.length === 0
                ? 'Every conversation you have is automatically saved locally on your device.'
                : 'Try searching with a different keyword.'}
            </Text>
            {sessions.length === 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Start a conversation"
                onPress={() => router.back()}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
                <Text style={styles.primaryButtonText}>Start a Chat</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <FlatList
            data={filteredSessions}
            keyExtractor={(item) => item.id}
            style={styles.list}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 16) + 12 },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const isActive = item.id === activeSessionId;
              const messageCount = item.messages.length;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open chat ${item.title}`}
                  onPress={() => {
                    void handleOpenSession(item.id);
                  }}
                  style={({ pressed }) => [
                    styles.card,
                    isActive && styles.cardActive,
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.cardHeader}>
                    <View style={styles.cardTitleRow}>
                      {isActive ? <View style={styles.activeDot} /> : null}
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete chat ${item.title}`}
                      onPress={(e) => {
                        e.stopPropagation();
                        handleDeleteSession(item);
                      }}
                      hitSlop={8}
                      style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}>
                      <Trash size={15} color={theme.textMuted} strokeWidth={2} />
                    </Pressable>
                  </View>

                  <Text style={styles.cardPreview} numberOfLines={2}>
                    {getPreviewText(item)}
                  </Text>

                  <View style={styles.cardMetaRow}>
                    <Text style={styles.metaText}>{formatRelativeTime(item.updatedAt)}</Text>
                    <View style={styles.metaDot} />
                    <Text style={styles.metaText}>
                      {messageCount} {messageCount === 1 ? 'msg' : 'msgs'}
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
          />
        )}
      </View>
    </View>
  );
}

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.screen,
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
  headerSpacer: {
    width: 44,
    height: 44,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.3,
    color: theme.text,
  },
  searchWrapper: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchBar: {
    height: 46,
    borderRadius: 23,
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
    fontSize: 15,
    color: theme.text,
    paddingVertical: 6,
  },
  clearSearchBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 12,
  },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    padding: 16,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardActive: {
    borderWidth: 1.5,
    borderColor: theme.primary,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.primary,
  },
  cardTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '600',
    color: theme.text,
    letterSpacing: -0.2,
  },
  deleteBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardPreview: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.textSecondary,
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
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
    fontSize: 12,
    fontWeight: '500',
    color: theme.primaryText,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.surfaceAccent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '600',
    color: theme.text,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14.5,
    lineHeight: 21,
    color: theme.textSecondary,
    textAlign: 'center',
  },
  primaryButton: {
    marginTop: 8,
    height: 46,
    paddingHorizontal: 22,
    borderRadius: 23,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.onPrimary,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.985 }],
  },
  });
}
