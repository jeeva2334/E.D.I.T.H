import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash,
  Unlink,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { normalizeMcpUrl } from '@/agent/mcp/client';
import { mcpManager } from '@/agent/mcp/manager';
import { getMcpOAuthRedirectUri, isHttpOrHttpsUrl } from '@/agent/mcp/oauth';
import { Colors, MaxContentWidth } from '@/constants/theme';
import { useIsDark, useTheme } from '@/hooks/use-theme';
import type { McpAuthType, McpServerConfig } from '@/storage/mcp-servers';

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];
type FormAuthMode = 'auto' | McpAuthType;

type FormState = {
  id?: string;
  name: string;
  url: string;
  enabled: boolean;
  authType: FormAuthMode;
  bearerToken: string;
  customHeadersText: string;
  clientId: string;
  clientSecret: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint: string;
  scopes: string;
  redirectUri: string;
};

function createEmptyForm(): FormState {
  return {
    name: '',
    url: '',
    enabled: true,
    authType: 'auto',
    bearerToken: '',
    customHeadersText: '',
    clientId: '',
    clientSecret: '',
    authorizationEndpoint: '',
    tokenEndpoint: '',
    registrationEndpoint: '',
    scopes: '',
    redirectUri: '',
  };
}

function serverToForm(server: McpServerConfig): FormState {
  const headersLines = server.customHeaders
    ? Object.entries(server.customHeaders)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n')
    : '';
  return {
    id: server.id,
    name: server.name,
    url: server.url,
    enabled: server.enabled,
    authType: server.authType,
    bearerToken: server.bearerToken ?? '',
    customHeadersText: headersLines,
    clientId: server.oauth?.clientId ?? '',
    clientSecret: server.oauth?.clientSecret ?? '',
    authorizationEndpoint: server.oauth?.authorizationEndpoint ?? '',
    tokenEndpoint: server.oauth?.tokenEndpoint ?? '',
    registrationEndpoint: server.oauth?.registrationEndpoint ?? '',
    scopes: server.oauth?.scopes ?? '',
    redirectUri: server.oauth?.redirectUri ?? '',
  };
}

function parseHeadersText(raw: string): Record<string, string> | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Custom headers JSON must be an object.');
    }
    const entries = Object.entries(parsed as Record<string, unknown>)
      .map(([k, v]) => [k.trim(), String(v ?? '').trim()] as const)
      .filter(([k]) => k.length > 0);
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }

  const out: Record<string, string> = {};
  for (const line of trimmed.split('\n')) {
    const clean = line.trim();
    if (!clean) continue;
    const colonIdx = clean.indexOf(':');
    if (colonIdx <= 0) {
      throw new Error(`Invalid header line "${clean}". Use "Key: Value" format.`);
    }
    const key = clean.slice(0, colonIdx).trim();
    const value = clean.slice(colonIdx + 1).trim();
    if (key) {
      out[key] = value;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function formatProtocolBadge(url: string): string {
  try {
    return new URL(url).protocol.replace(':', '').toUpperCase();
  } catch {
    return 'HTTP';
  }
}

function formatRelativeSync(timestamp?: number | null): string {
  if (!timestamp) return 'Not synced yet';
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Synced just now';
  if (mins < 60) return `Synced ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Synced ${hours}h ago`;
  return `Synced ${new Date(timestamp).toLocaleDateString()}`;
}

function getOAuthStatusLabel(server: McpServerConfig): {
  label: string;
  authorized: boolean;
  expired: boolean;
} {
  if (server.authType !== 'oauth') {
    return { label: '', authorized: false, expired: false };
  }
  const hasToken = Boolean(server.oauth?.accessToken);
  if (!hasToken) {
    return { label: 'OAuth Not Authorized', authorized: false, expired: false };
  }
  const expired =
    typeof server.oauth?.expiresAt === 'number' && server.oauth.expiresAt <= Date.now();
  if (expired && !server.oauth?.refreshToken) {
    return { label: 'OAuth Expired', authorized: false, expired: true };
  }
  return {
    label: expired ? 'OAuth Refresh Ready' : 'OAuth Authorized',
    authorized: true,
    expired,
  };
}

export default function McpServersScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const isDark = useIsDark();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [servers, setServers] = useState<McpServerConfig[]>(() => mcpManager.getServers());
  const [, setTick] = useState(0);
  const [expandedServerIds, setExpandedServerIds] = useState<Record<string, boolean>>({});
  const [copiedRedirect, setCopiedRedirect] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showAdvancedOAuth, setShowAdvancedOAuth] = useState(false);
  const [form, setForm] = useState<FormState>(() => createEmptyForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [detectionNote, setDetectionNote] = useState<string | null>(null);
  const [isDetectingAuth, setIsDetectingAuth] = useState(false);
  const [isSavingModal, setIsSavingModal] = useState(false);

  const redirectUri = useMemo(() => getMcpOAuthRedirectUri(), []);

  useEffect(() => {
    let active = true;
    void mcpManager.init().then(() => {
      if (active) {
        setServers([...mcpManager.getServers()]);
      }
    });
    const unsubscribe = mcpManager.subscribe(() => {
      setServers([...mcpManager.getServers()]);
      setTick((prev) => prev + 1);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const activeToolsCount = useMemo(
    () =>
      servers.reduce(
        (sum, s) => sum + (s.enabled ? s.tools.filter((t) => t.enabled).length : 0),
        0,
      ),
    [servers],
  );

  const handleCopyRedirect = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(redirectUri);
      setCopiedRedirect(true);
      setTimeout(() => setCopiedRedirect(false), 1800);
    } catch {
      // Ignore clipboard failures.
    }
  }, [redirectUri]);

  const openAddModal = useCallback(() => {
    setForm(createEmptyForm());
    setFormError(null);
    setDetectionNote(null);
    setShowAdvancedOAuth(false);
    setIsModalOpen(true);
  }, []);

  const openEditModal = useCallback((server: McpServerConfig) => {
    setForm(serverToForm(server));
    setFormError(null);
    setDetectionNote(null);
    setShowAdvancedOAuth(
      Boolean(
        server.oauth?.clientId ||
          server.oauth?.clientSecret ||
          server.oauth?.authorizationEndpoint ||
          server.oauth?.tokenEndpoint ||
          server.oauth?.registrationEndpoint ||
          server.oauth?.scopes ||
          server.oauth?.redirectUri,
      ),
    );
    setIsModalOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    if (isSavingModal || isDetectingAuth) return;
    setIsModalOpen(false);
    setFormError(null);
    setDetectionNote(null);
  }, [isDetectingAuth, isSavingModal]);

  const runAuthDetection = useCallback(async () => {
    setFormError(null);
    setDetectionNote(null);

    let customHeaders: Record<string, string> | undefined;
    try {
      customHeaders = parseHeadersText(form.customHeadersText);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Invalid custom headers.');
      return null;
    }

    setIsDetectingAuth(true);
    try {
      const detected = await mcpManager.detectAuthType(form.url, customHeaders);
      setForm((prev) => ({
        ...prev,
        url: detected.normalizedUrl,
        authType: detected.authType,
        authorizationEndpoint:
          detected.oauth?.authorizationEndpoint ?? prev.authorizationEndpoint,
        tokenEndpoint: detected.oauth?.tokenEndpoint ?? prev.tokenEndpoint,
        registrationEndpoint:
          detected.oauth?.registrationEndpoint ?? prev.registrationEndpoint,
        scopes: detected.oauth?.scopes ?? prev.scopes,
      }));
      if (detected.authType === 'oauth' && detected.requiresManualClientId && !form.clientId.trim()) {
        setShowAdvancedOAuth(true);
      }
      setDetectionNote(detected.reason);
      return detected;
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to detect auth type.');
      return null;
    } finally {
      setIsDetectingAuth(false);
    }
  }, [form.clientId, form.customHeadersText, form.url]);

  const validateAndBuildDraft = useCallback(
    (resolvedAuthType: McpAuthType, oauthOverrides?: { authorizationEndpoint?: string; tokenEndpoint?: string; registrationEndpoint?: string; scopes?: string }) => {
      const normalizedUrl = normalizeMcpUrl(form.url);
      const customHeaders = parseHeadersText(form.customHeadersText);

      const optionalUrl = (label: string, raw: string): string | undefined => {
        const trimmed = raw.trim();
        if (!trimmed) return undefined;
        if (!isHttpOrHttpsUrl(trimmed)) {
          throw new Error(`${label} must start with http:// or https://.`);
        }
        return trimmed;
      };

      const authorizationEndpoint = optionalUrl(
        'OAuth Authorization URL',
        oauthOverrides?.authorizationEndpoint ?? form.authorizationEndpoint,
      );
      const tokenEndpoint = optionalUrl(
        'OAuth Token URL',
        oauthOverrides?.tokenEndpoint ?? form.tokenEndpoint,
      );
      const registrationEndpoint = optionalUrl(
        'OAuth Registration URL',
        oauthOverrides?.registrationEndpoint ?? form.registrationEndpoint,
      );
      const scopes = (oauthOverrides?.scopes ?? form.scopes).trim() || undefined;

      return {
        id: form.id,
        name: form.name.trim() || new URL(normalizedUrl).host,
        url: normalizedUrl,
        enabled: form.enabled,
        authType: resolvedAuthType,
        bearerToken: form.bearerToken.trim() || undefined,
        customHeaders,
        oauth:
          resolvedAuthType === 'oauth'
            ? {
                clientId: form.clientId.trim() || undefined,
                clientSecret: form.clientSecret.trim() || undefined,
                authorizationEndpoint,
                tokenEndpoint,
                registrationEndpoint,
                scopes,
                redirectUri: form.redirectUri.trim() || undefined,
              }
            : undefined,
      };
    },
    [form],
  );

  const handleSaveModal = useCallback(
    async (mode: 'save' | 'connect') => {
      setFormError(null);
      setDetectionNote(null);

      setIsSavingModal(true);
      try {
        let targetAuthType: McpAuthType =
          form.authType === 'auto' ? 'none' : form.authType;
        let oauthOverrides:
          | {
              authorizationEndpoint?: string;
              tokenEndpoint?: string;
              registrationEndpoint?: string;
              scopes?: string;
            }
          | undefined;

        if (form.authType === 'auto') {
          const customHeaders = parseHeadersText(form.customHeadersText);
          const detected = await mcpManager.detectAuthType(form.url, customHeaders);
          targetAuthType = detected.authType;
          oauthOverrides = detected.oauth;

          setForm((prev) => ({
            ...prev,
            url: detected.normalizedUrl,
            authType: detected.authType,
            authorizationEndpoint:
              detected.oauth?.authorizationEndpoint ?? prev.authorizationEndpoint,
            tokenEndpoint: detected.oauth?.tokenEndpoint ?? prev.tokenEndpoint,
            registrationEndpoint:
              detected.oauth?.registrationEndpoint ?? prev.registrationEndpoint,
            scopes: detected.oauth?.scopes ?? prev.scopes,
          }));
          setDetectionNote(detected.reason);

          if (mode === 'connect') {
            if (detected.authType === 'bearer' && !form.bearerToken.trim()) {
              const hasAuthHeader = Object.keys(customHeaders ?? {}).some(
                (k) => k.toLowerCase() === 'authorization',
              );
              if (!hasAuthHeader) {
                setFormError('Server requires a Bearer token. Paste your token below and tap Save & Connect.');
                return;
              }
            }
            if (
              detected.authType === 'oauth' &&
              detected.requiresManualClientId &&
              !form.clientId.trim()
            ) {
              setShowAdvancedOAuth(true);
              setFormError('OAuth detected, but Dynamic Client Registration is not advertised. Enter Client ID below and tap Save & Authorize.');
              return;
            }
          }
        }

        const draft = validateAndBuildDraft(targetAuthType, oauthOverrides);
        const saved = await mcpManager.saveServer(draft);
        setIsModalOpen(false);

        if (mode === 'connect') {
          if (saved.authType === 'oauth') {
            await mcpManager.authorizeServerOAuth(saved.id);
          } else if (saved.enabled) {
            await mcpManager.syncServer(saved.id);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Operation failed.';
        if (isModalOpen) {
          setFormError(msg);
        } else {
          Alert.alert('MCP Connection', msg);
        }
      } finally {
        setIsSavingModal(false);
      }
    },
    [
      form.authType,
      form.bearerToken,
      form.clientId,
      form.customHeadersText,
      form.url,
      isModalOpen,
      validateAndBuildDraft,
    ],
  );

  const handleDeleteServer = useCallback((server: McpServerConfig) => {
    Alert.alert(
      'Delete MCP Server',
      `Remove "${server.name}" and unregister its tools?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void mcpManager.deleteServer(server.id);
          },
        },
      ],
    );
  }, []);

  const handleSyncServer = useCallback(async (serverId: string) => {
    try {
      await mcpManager.syncServer(serverId);
    } catch (err) {
      Alert.alert(
        'MCP Sync Failed',
        err instanceof Error ? err.message : 'Unable to sync MCP server.',
      );
    }
  }, []);

  const handleAuthorizeOAuth = useCallback(async (serverId: string) => {
    try {
      await mcpManager.authorizeServerOAuth(serverId);
    } catch (err) {
      Alert.alert(
        'OAuth Authorization',
        err instanceof Error ? err.message : 'OAuth sign-in failed.',
      );
    }
  }, []);

  const toggleExpandTools = useCallback((serverId: string) => {
    setExpandedServerIds((prev) => ({
      ...prev,
      [serverId]: !prev[serverId],
    }));
  }, []);

  const listHeader = useMemo(
    () => (
      <View style={styles.topStack}>
        <View style={styles.bannerCard}>
          <View style={styles.bannerTitleRow}>
            <Plug size={16} color={theme.primaryText} strokeWidth={2.1} />
            <Text style={styles.bannerTitle}>
              {servers.length} {servers.length === 1 ? 'server' : 'servers'} •{' '}
              {activeToolsCount} active {activeToolsCount === 1 ? 'tool' : 'tools'}
            </Text>
          </View>
          <Text style={styles.bannerSubtitle}>
            Supports Streamable HTTP over http:// and https:// with optional Bearer or OAuth 2.1 + PKCE authentication.
          </Text>

          <View style={styles.redirectBox}>
            <View style={styles.redirectTextWrap}>
              <Text style={styles.redirectLabel}>OAuth Redirect URI</Text>
              <Text style={styles.redirectValue} numberOfLines={1} selectable>
                {redirectUri}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Copy OAuth redirect URI"
              onPress={() => void handleCopyRedirect()}
              style={({ pressed }) => [styles.copyPill, pressed && styles.pressed]}>
              {copiedRedirect ? (
                <Check size={13} color={theme.primaryText} strokeWidth={2.2} />
              ) : (
                <Copy size={13} color={theme.primaryText} strokeWidth={2.1} />
              )}
              <Text style={styles.copyPillText}>{copiedRedirect ? 'Copied' : 'Copy'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    ),
    [
      activeToolsCount,
      copiedRedirect,
      handleCopyRedirect,
      redirectUri,
      servers.length,
      styles,
      theme.primaryText,
    ],
  );

  const renderServerCard = useCallback(
    ({ item: server }: { item: McpServerConfig }) => {
      const isSyncing = mcpManager.isSyncing(server.id);
      const isAuthorizing = mcpManager.isAuthorizing(server.id);
      const isBusy = isSyncing || isAuthorizing;
      const oauthStatus = getOAuthStatusLabel(server);
      const protocol = formatProtocolBadge(server.url);
      const enabledTools = server.tools.filter((t) => t.enabled).length;
      const isExpanded = Boolean(expandedServerIds[server.id]);

      const statusColor = !server.enabled
        ? theme.mutedDot
        : server.lastError
          ? theme.errorText
          : server.authType === 'oauth' && !oauthStatus.authorized
            ? theme.warningDot
            : server.tools.length > 0
              ? theme.listeningDot
              : theme.idleDot;

      return (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardTitleWrap}>
              <View style={styles.nameRow}>
                <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                <Text style={styles.serverName} numberOfLines={1}>
                  {server.name}
                </Text>
              </View>
              <Text style={styles.serverUrl} numberOfLines={1} selectable>
                {server.url}
              </Text>
            </View>

            <Switch
              value={server.enabled}
              onValueChange={(value) => {
                void mcpManager.toggleServerEnabled(server.id, value);
              }}
              trackColor={{ false: theme.track, true: theme.primary }}
              thumbColor={theme.onPrimary}
              accessibilityLabel={`Toggle ${server.name}`}
            />
          </View>

          <View style={styles.badgesRow}>
            <View style={styles.chip}>
              <Text style={styles.chipText}>{protocol}</Text>
            </View>
            <View style={styles.chip}>
              <Text style={styles.chipText}>
                {server.authType === 'none'
                  ? 'No Auth'
                  : server.authType === 'bearer'
                    ? 'Bearer Token'
                    : 'OAuth 2.1'}
              </Text>
            </View>
            {server.authType === 'oauth' ? (
              <View
                style={[
                  styles.chip,
                  oauthStatus.authorized ? styles.chipSuccess : styles.chipWarning,
                ]}>
                <Text
                  style={[
                    styles.chipText,
                    oauthStatus.authorized ? styles.chipSuccessText : styles.chipWarningText,
                  ]}>
                  {oauthStatus.label}
                </Text>
              </View>
            ) : null}
            <Text style={styles.syncMeta}>{formatRelativeSync(server.lastSyncedAt)}</Text>
          </View>

          {server.lastError ? (
            <View style={styles.errorBox}>
              <AlertCircle size={14} color={theme.errorText} strokeWidth={2} />
              <Text style={styles.errorText}>{server.lastError}</Text>
            </View>
          ) : null}

          <View style={styles.actionsRow}>
            {server.authType === 'oauth' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Authorize ${server.name}`}
                disabled={isBusy}
                onPress={() => void handleAuthorizeOAuth(server.id)}
                style={({ pressed }) => [
                  styles.primaryActionBtn,
                  pressed && styles.pressed,
                  isBusy && styles.disabled,
                ]}>
                {isAuthorizing ? (
                  <ActivityIndicator size="small" color={theme.onPrimary} />
                ) : (
                  <KeyRound size={14} color={theme.onPrimary} strokeWidth={2.1} />
                )}
                <Text style={styles.primaryActionText}>
                  {isAuthorizing
                    ? 'Authorizing...'
                    : oauthStatus.authorized
                      ? 'Re-auth'
                      : 'Authorize OAuth'}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sync ${server.name}`}
              disabled={isBusy}
              onPress={() => void handleSyncServer(server.id)}
              style={({ pressed }) => [
                styles.secondaryActionBtn,
                pressed && styles.pressed,
                isBusy && styles.disabled,
              ]}>
              {isSyncing ? (
                <ActivityIndicator size="small" color={theme.primaryText} />
              ) : (
                <RefreshCw size={14} color={theme.primaryText} strokeWidth={2.1} />
              )}
              <Text style={styles.secondaryActionText}>
                {isSyncing ? 'Syncing...' : 'Sync Tools'}
              </Text>
            </Pressable>

            {server.authType === 'oauth' && server.oauth?.accessToken ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Disconnect OAuth for ${server.name}`}
                disabled={isBusy}
                onPress={() => void mcpManager.disconnectOAuth(server.id)}
                style={({ pressed }) => [styles.iconActionBtn, pressed && styles.pressed]}>
                <Unlink size={15} color={theme.textSecondary} strokeWidth={2} />
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${server.name}`}
              disabled={isBusy}
              onPress={() => openEditModal(server)}
              style={({ pressed }) => [styles.iconActionBtn, pressed && styles.pressed]}>
              <Pencil size={15} color={theme.textSecondary} strokeWidth={2} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delete ${server.name}`}
              disabled={isBusy}
              onPress={() => handleDeleteServer(server)}
              style={({ pressed }) => [styles.iconActionBtn, pressed && styles.pressed]}>
              <Trash size={15} color={theme.errorText} strokeWidth={2} />
            </Pressable>
          </View>

          {server.tools.length > 0 ? (
            <View style={styles.toolsSection}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Toggle tools list for ${server.name}`}
                onPress={() => toggleExpandTools(server.id)}
                style={({ pressed }) => [styles.toolsToggleHeader, pressed && styles.pressed]}>
                <Text style={styles.toolsToggleTitle}>
                  Tools ({enabledTools}/{server.tools.length} enabled)
                </Text>
                {isExpanded ? (
                  <ChevronUp size={16} color={theme.textSecondary} strokeWidth={2} />
                ) : (
                  <ChevronDown size={16} color={theme.textSecondary} strokeWidth={2} />
                )}
              </Pressable>

              {isExpanded ? (
                <View style={styles.toolsList}>
                  {server.tools.map((tool) => (
                    <View key={tool.name} style={styles.toolRow}>
                      <View style={styles.toolInfo}>
                        <Text style={styles.toolName}>{tool.name}</Text>
                        <Text style={styles.toolDesc} numberOfLines={2}>
                          {tool.description}
                        </Text>
                      </View>
                      <Switch
                        value={tool.enabled}
                        onValueChange={(val) => {
                          void mcpManager.toggleToolEnabled(server.id, tool.name, val);
                        }}
                        trackColor={{ false: theme.track, true: theme.primary }}
                        thumbColor={theme.onPrimary}
                        accessibilityLabel={`Toggle tool ${tool.name}`}
                      />
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      );
    },
    [
      expandedServerIds,
      handleAuthorizeOAuth,
      handleDeleteServer,
      handleSyncServer,
      openEditModal,
      styles,
      theme,
      toggleExpandTools,
    ],
  );

  return (
    <View style={styles.screen}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={styles.frame}>
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}>
            <ArrowLeft size={20} color={theme.text} strokeWidth={2} />
          </Pressable>

          <Text style={styles.headerTitle}>MCP Servers</Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add MCP server"
            onPress={openAddModal}
            style={({ pressed }) => [styles.addCircleButton, pressed && styles.pressed]}>
            <Plus size={20} color={theme.onPrimary} strokeWidth={2.2} />
          </Pressable>
        </View>

        <FlatList
          data={servers}
          keyExtractor={(item) => item.id}
          renderItem={renderServerCard}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <Plug size={24} color={theme.primaryText} strokeWidth={2} />
              </View>
              <Text style={styles.emptyTitle}>No MCP servers connected</Text>
              <Text style={styles.emptySubtitle}>
                Connect any remote or LAN MCP server via http:// or https://, with optional OAuth 2.1 or Bearer auth.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add your first MCP server"
                onPress={openAddModal}
                style={({ pressed }) => [styles.emptyCta, pressed && styles.pressed]}>
                <Plus size={16} color={theme.onPrimary} strokeWidth={2.2} />
                <Text style={styles.emptyCtaText}>Add MCP Server</Text>
              </Pressable>
            </View>
          }
          style={styles.list}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
          showsVerticalScrollIndicator={false}
        />
      </View>

      <Modal
        visible={isModalOpen}
        animationType="slide"
        transparent
        onRequestClose={closeModal}>
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            ]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {form.id ? 'Edit MCP Server' : 'Add MCP Server'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close modal"
                onPress={closeModal}
                style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}>
                <X size={18} color={theme.text} strokeWidth={2} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Server Name</Text>
                <TextInput
                  style={styles.input}
                  value={form.name}
                  onChangeText={(text) => setForm((prev) => ({ ...prev, name: text }))}
                  placeholder="e.g. Home Lab MCP"
                  placeholderTextColor={theme.placeholder}
                  keyboardAppearance={isDark ? 'dark' : 'light'}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>MCP Endpoint URL (http:// or https://) *</Text>
                <View style={styles.urlRow}>
                  <TextInput
                    style={[styles.input, styles.urlInput]}
                    value={form.url}
                    onChangeText={(text) => setForm((prev) => ({ ...prev, url: text }))}
                    placeholder="http://192.168.1.50:3000/mcp"
                    placeholderTextColor={theme.placeholder}
                    keyboardType="url"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Detect MCP authentication type"
                    disabled={isDetectingAuth || isSavingModal || !form.url.trim()}
                    onPress={() => void runAuthDetection()}
                    style={({ pressed }) => [
                      styles.detectBtn,
                      pressed && styles.pressed,
                      (isDetectingAuth || isSavingModal || !form.url.trim()) &&
                        styles.disabled,
                    ]}>
                    {isDetectingAuth ? (
                      <ActivityIndicator size="small" color={theme.primaryText} />
                    ) : (
                      <Text style={styles.detectBtnText}>Detect</Text>
                    )}
                  </Pressable>
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Authentication</Text>
                <View style={styles.segmentedRow}>
                  {(
                    [
                      { key: 'auto', label: 'Auto' },
                      { key: 'none', label: 'None' },
                      { key: 'bearer', label: 'Bearer' },
                      { key: 'oauth', label: 'OAuth' },
                    ] as const
                  ).map((option) => {
                    const active = form.authType === option.key;
                    return (
                      <Pressable
                        key={option.key}
                        accessibilityRole="button"
                        onPress={() =>
                          setForm((prev) => ({ ...prev, authType: option.key }))
                        }
                        style={({ pressed }) => [
                          styles.segmentBtn,
                          active && styles.segmentBtnActive,
                          pressed && styles.pressed,
                        ]}>
                        <Text
                          style={[
                            styles.segmentText,
                            active && styles.segmentTextActive,
                          ]}>
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {detectionNote ? (
                <View style={styles.detectionBox}>
                  <ShieldCheck size={14} color={theme.primaryText} strokeWidth={2.1} />
                  <Text style={styles.detectionText}>{detectionNote}</Text>
                </View>
              ) : null}

              {form.authType === 'auto' ? (
                <View style={styles.oauthBox}>
                  <View style={styles.oauthInfoHeader}>
                    <ShieldCheck size={15} color={theme.primaryText} strokeWidth={2.1} />
                    <Text style={styles.oauthInfoTitle}>Automatic Auth Detection</Text>
                  </View>
                  <Text style={styles.oauthInfoDesc}>
                    Tap Detect or Save & Connect to probe the endpoint for open access, Bearer auth, or OAuth 2.1 + PKCE discovery metadata (.well-known) over http:// or https://.
                  </Text>
                </View>
              ) : null}

              {form.authType === 'bearer' ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Bearer Token</Text>
                  <TextInput
                    style={styles.input}
                    value={form.bearerToken}
                    onChangeText={(text) =>
                      setForm((prev) => ({ ...prev, bearerToken: text }))
                    }
                    placeholder="Paste token"
                    placeholderTextColor={theme.placeholder}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                  />
                </View>
              ) : null}

              {form.authType === 'oauth' ? (
                <View style={styles.oauthBox}>
                  <View style={styles.oauthInfoHeader}>
                    <ShieldCheck size={15} color={theme.primaryText} strokeWidth={2.1} />
                    <Text style={styles.oauthInfoTitle}>OAuth 2.1 + PKCE</Text>
                  </View>
                  <Text style={styles.oauthInfoDesc}>
                    Supports http:// and https:// OAuth servers. Endpoints and Client ID are auto-discovered via .well-known metadata and Dynamic Client Registration when available.
                  </Text>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setShowAdvancedOAuth((prev) => !prev)}
                    style={({ pressed }) => [styles.advancedToggle, pressed && styles.pressed]}>
                    <Text style={styles.advancedToggleText}>
                      {showAdvancedOAuth
                        ? 'Hide OAuth Overrides'
                        : 'Configure Client ID / HTTP Endpoints'}
                    </Text>
                    {showAdvancedOAuth ? (
                      <ChevronUp size={15} color={theme.primaryText} strokeWidth={2} />
                    ) : (
                      <ChevronDown size={15} color={theme.primaryText} strokeWidth={2} />
                    )}
                  </Pressable>

                  {showAdvancedOAuth ? (
                    <View style={styles.advancedFields}>
                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>Client ID (optional)</Text>
                        <TextInput
                          style={styles.input}
                          value={form.clientId}
                          onChangeText={(text) =>
                            setForm((prev) => ({ ...prev, clientId: text }))
                          }
                          placeholder="Leave blank for dynamic registration"
                          placeholderTextColor={theme.placeholder}
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                        />
                      </View>

                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>Client Secret (optional)</Text>
                        <TextInput
                          style={styles.input}
                          value={form.clientSecret}
                          onChangeText={(text) =>
                            setForm((prev) => ({ ...prev, clientSecret: text }))
                          }
                          placeholder="Optional for confidential clients"
                          placeholderTextColor={theme.placeholder}
                          autoCapitalize="none"
                          autoCorrect={false}
                          secureTextEntry
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                        />
                      </View>

                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>
                          Authorization URL (http:// or https://)
                        </Text>
                        <TextInput
                          style={styles.input}
                          value={form.authorizationEndpoint}
                          onChangeText={(text) =>
                            setForm((prev) => ({ ...prev, authorizationEndpoint: text }))
                          }
                          placeholder="http://192.168.1.50:3000/authorize"
                          placeholderTextColor={theme.placeholder}
                          keyboardType="url"
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                        />
                      </View>

                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>
                          Token URL (http:// or https://)
                        </Text>
                        <TextInput
                          style={styles.input}
                          value={form.tokenEndpoint}
                          onChangeText={(text) =>
                            setForm((prev) => ({ ...prev, tokenEndpoint: text }))
                          }
                          placeholder="http://192.168.1.50:3000/token"
                          placeholderTextColor={theme.placeholder}
                          keyboardType="url"
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                        />
                      </View>

                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>
                          Registration URL (optional)
                        </Text>
                        <TextInput
                          style={styles.input}
                          value={form.registrationEndpoint}
                          onChangeText={(text) =>
                            setForm((prev) => ({ ...prev, registrationEndpoint: text }))
                          }
                          placeholder="http://192.168.1.50:3000/register"
                          placeholderTextColor={theme.placeholder}
                          keyboardType="url"
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                        />
                      </View>

                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>Scopes (space-separated)</Text>
                        <TextInput
                          style={styles.input}
                          value={form.scopes}
                          onChangeText={(text) =>
                            setForm((prev) => ({ ...prev, scopes: text }))
                          }
                          placeholder="mcp:tools openid"
                          placeholderTextColor={theme.placeholder}
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                        />
                      </View>

                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>
                          Redirect URI override (defaults to {redirectUri})
                        </Text>
                        <TextInput
                          style={styles.input}
                          value={form.redirectUri}
                          onChangeText={(text) =>
                            setForm((prev) => ({ ...prev, redirectUri: text }))
                          }
                          placeholder={redirectUri}
                          placeholderTextColor={theme.placeholder}
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Custom Headers (optional, Key: Value)</Text>
                <TextInput
                  style={[styles.input, styles.multilineInput]}
                  value={form.customHeadersText}
                  onChangeText={(text) =>
                    setForm((prev) => ({ ...prev, customHeadersText: text }))
                  }
                  placeholder={'x-api-key: your-key'}
                  placeholderTextColor={theme.placeholder}
                  multiline
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardAppearance={isDark ? 'dark' : 'light'}
                />
              </View>

              {formError ? (
                <View style={styles.errorBox}>
                  <AlertCircle size={14} color={theme.errorText} strokeWidth={2} />
                  <Text style={styles.errorText}>{formError}</Text>
                </View>
              ) : null}
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable
                accessibilityRole="button"
                disabled={isSavingModal || isDetectingAuth}
                onPress={() => void handleSaveModal('save')}
                style={({ pressed }) => [
                  styles.modalSecondaryBtn,
                  pressed && styles.pressed,
                  (isSavingModal || isDetectingAuth) && styles.disabled,
                ]}>
                <Text style={styles.modalSecondaryText}>Save Only</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={isSavingModal || isDetectingAuth}
                onPress={() => void handleSaveModal('connect')}
                style={({ pressed }) => [
                  styles.modalPrimaryBtn,
                  pressed && styles.pressed,
                  (isSavingModal || isDetectingAuth) && styles.disabled,
                ]}>
                {isSavingModal ? (
                  <ActivityIndicator size="small" color={theme.onPrimary} />
                ) : null}
                <Text style={styles.modalPrimaryText}>
                  {form.authType === 'oauth'
                    ? 'Save & Authorize'
                    : form.authType === 'auto'
                      ? 'Detect & Connect'
                      : 'Save & Connect'}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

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
    },
    addCircleButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: '600',
      letterSpacing: -0.3,
      color: theme.text,
    },
    list: {
      flex: 1,
    },
    listContent: {
      paddingHorizontal: 16,
      paddingTop: 4,
      gap: 12,
    },
    topStack: {
      marginBottom: 2,
    },
    bannerCard: {
      backgroundColor: theme.surfaceAccent,
      borderRadius: 20,
      padding: 15,
      gap: 8,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    bannerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    bannerTitle: {
      fontSize: 14.5,
      fontWeight: '700',
      color: theme.text,
    },
    bannerSubtitle: {
      fontSize: 12.5,
      lineHeight: 18,
      color: theme.textSecondary,
    },
    redirectBox: {
      marginTop: 2,
      backgroundColor: theme.surface,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 9,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    redirectTextWrap: {
      flex: 1,
      gap: 2,
    },
    redirectLabel: {
      fontSize: 11,
      fontWeight: '600',
      color: theme.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    redirectValue: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.text,
      fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    },
    copyPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      backgroundColor: theme.surfaceAccent,
    },
    copyPillText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.primaryText,
    },
    emptyCard: {
      backgroundColor: theme.surface,
      borderRadius: 22,
      padding: 24,
      alignItems: 'center',
      gap: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    emptyIconCircle: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: theme.surfaceAccent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.text,
    },
    emptySubtitle: {
      fontSize: 13,
      lineHeight: 19,
      color: theme.textSecondary,
      textAlign: 'center',
    },
    emptyCta: {
      marginTop: 4,
      height: 42,
      paddingHorizontal: 18,
      borderRadius: 21,
      backgroundColor: theme.primary,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    emptyCtaText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.onPrimary,
    },
    card: {
      backgroundColor: theme.surface,
      borderRadius: 20,
      padding: 15,
      gap: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    cardTitleWrap: {
      flex: 1,
      gap: 3,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    statusDot: {
      width: 9,
      height: 9,
      borderRadius: 4.5,
    },
    serverName: {
      flex: 1,
      fontSize: 15.5,
      fontWeight: '700',
      color: theme.text,
    },
    serverUrl: {
      fontSize: 12.5,
      color: theme.textSecondary,
    },
    badgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
    },
    chip: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 9,
      backgroundColor: theme.surfaceMuted,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    chipSuccess: {
      backgroundColor: theme.successBg,
      borderColor: theme.successBorder,
    },
    chipWarning: {
      backgroundColor: theme.warningBg,
      borderColor: theme.warningBorder,
    },
    chipText: {
      fontSize: 11,
      fontWeight: '600',
      color: theme.textChip,
    },
    chipSuccessText: {
      color: theme.primaryText,
    },
    chipWarningText: {
      color: theme.warningText,
    },
    syncMeta: {
      fontSize: 11.5,
      color: theme.textMuted,
      marginLeft: 'auto',
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 7,
      backgroundColor: theme.errorBg,
      borderColor: theme.errorBorder,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    errorText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      color: theme.errorText,
    },
    actionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
    },
    primaryActionBtn: {
      height: 36,
      paddingHorizontal: 13,
      borderRadius: 18,
      backgroundColor: theme.primary,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    primaryActionText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.onPrimary,
    },
    secondaryActionBtn: {
      height: 36,
      paddingHorizontal: 13,
      borderRadius: 18,
      backgroundColor: theme.surfaceAccent,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    secondaryActionText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.primaryText,
    },
    iconActionBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: theme.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    toolsSection: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.border,
      paddingTop: 10,
      gap: 8,
    },
    toolsToggleHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    toolsToggleTitle: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.textSecondary,
    },
    toolsList: {
      gap: 8,
    },
    toolRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      backgroundColor: theme.surfaceMuted,
      borderRadius: 13,
      paddingHorizontal: 11,
      paddingVertical: 8,
    },
    toolInfo: {
      flex: 1,
      gap: 2,
    },
    toolName: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.text,
    },
    toolDesc: {
      fontSize: 11.5,
      lineHeight: 16,
      color: theme.textSecondary,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: theme.backdropStrong,
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: theme.surface,
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      maxHeight: '90%',
      paddingTop: 16,
      paddingHorizontal: 18,
      gap: 12,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    modalTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: theme.text,
    },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: theme.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalScroll: {
      flexGrow: 0,
    },
    modalScrollContent: {
      gap: 12,
      paddingBottom: 6,
    },
    fieldGroup: {
      gap: 5,
    },
    fieldLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.textChip,
    },
    input: {
      minHeight: 42,
      borderRadius: 13,
      backgroundColor: theme.surfaceMuted,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.borderStrong,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 14,
      color: theme.text,
    },
    urlRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    urlInput: {
      flex: 1,
    },
    detectBtn: {
      height: 42,
      paddingHorizontal: 14,
      borderRadius: 13,
      backgroundColor: theme.surfaceAccent,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    detectBtnText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.primaryText,
    },
    detectionBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      backgroundColor: theme.successBg,
      borderColor: theme.successBorder,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    detectionText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      color: theme.primaryText,
      fontWeight: '500',
    },
    multilineInput: {
      minHeight: 72,
      textAlignVertical: 'top',
    },
    segmentedRow: {
      flexDirection: 'row',
      gap: 8,
    },
    segmentBtn: {
      flex: 1,
      height: 38,
      borderRadius: 12,
      backgroundColor: theme.surfaceMuted,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
    },
    segmentBtnActive: {
      backgroundColor: theme.surfaceAccent,
      borderColor: theme.primary,
    },
    segmentText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.textSecondary,
    },
    segmentTextActive: {
      color: theme.primaryText,
    },
    oauthBox: {
      backgroundColor: theme.surfaceElevated,
      borderRadius: 16,
      padding: 12,
      gap: 8,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    oauthInfoHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    oauthInfoTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.text,
    },
    oauthInfoDesc: {
      fontSize: 12,
      lineHeight: 17,
      color: theme.textSecondary,
    },
    advancedToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 4,
    },
    advancedToggleText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.primaryText,
    },
    advancedFields: {
      gap: 10,
      paddingTop: 4,
    },
    modalFooter: {
      flexDirection: 'row',
      gap: 10,
      paddingTop: 4,
    },
    modalSecondaryBtn: {
      flex: 1,
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.borderStrong,
    },
    modalSecondaryText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.text,
    },
    modalPrimaryBtn: {
      flex: 1.4,
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
    },
    modalPrimaryText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.onPrimary,
    },
    pressed: {
      opacity: 0.8,
    },
    disabled: {
      opacity: 0.55,
    },
  });
}
