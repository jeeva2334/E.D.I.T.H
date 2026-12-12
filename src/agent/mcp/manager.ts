import { registry } from '@/agent/core/tools';
import type { Tool } from '@/agent/tools/types';
import {
  loadMcpServers,
  saveMcpServers,
  type McpAuthType,
  type McpOAuthConfig,
  type McpServerConfig,
  type McpStoredTool,
} from '@/storage/mcp-servers';

import {
  McpHttpClient,
  McpUnauthorizedError,
  normalizeMcpUrl,
  type McpRemoteToolDefinition,
} from './client';
import {
  authorizeMcpServerWithOAuth,
  probeMcpOAuthMetadata,
  refreshMcpOAuthToken,
} from './oauth';

export type McpAuthDetectionResult = {
  normalizedUrl: string;
  authType: McpAuthType;
  reason: string;
  oauth?: Partial<McpOAuthConfig>;
  requiresManualClientId?: boolean;
};

export type McpServerDraft = {
  id?: string;
  name: string;
  url: string;
  enabled: boolean;
  authType: McpAuthType;
  bearerToken?: string;
  customHeaders?: Record<string, string>;
  oauth?: McpOAuthConfig;
};

type McpListener = () => void;

function slugifySegment(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function buildServerPrefix(server: McpServerConfig): string {
  const nameSlug = slugifySegment(server.name, 'server').slice(0, 16);
  const idSuffix = slugifySegment(server.id, 'id').slice(-6);
  return `mcp_${nameSlug}_${idSuffix}_`;
}

function buildRegisteredToolName(
  server: McpServerConfig,
  toolName: string,
  usedNames: Set<string>,
): string {
  const prefix = buildServerPrefix(server);
  const toolSlug = slugifySegment(toolName, 'tool').slice(0, 36);
  let candidate = `${prefix}${toolSlug}`;
  let counter = 2;
  while (usedNames.has(candidate)) {
    candidate = `${prefix}${toolSlug}_${counter}`;
    counter += 1;
  }
  usedNames.add(candidate);
  return candidate;
}

function resolveAuthToken(server: McpServerConfig): string | undefined {
  if (server.authType === 'bearer') {
    return server.bearerToken?.trim() || undefined;
  }
  if (server.authType === 'oauth') {
    return server.oauth?.accessToken?.trim() || undefined;
  }
  return undefined;
}

class McpManager {
  private servers: McpServerConfig[] = [];
  private clients = new Map<string, McpHttpClient>();
  private registeredNamesByServer = new Map<string, string[]>();
  private listeners = new Set<McpListener>();
  private initPromise: Promise<void> | null = null;
  private syncingIds = new Set<string>();
  private authorizingIds = new Set<string>();

  private emit() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore subscriber errors.
      }
    }
  }

  subscribe(listener: McpListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getServers(): McpServerConfig[] {
    return this.servers;
  }

  isSyncing(serverId: string): boolean {
    return this.syncingIds.has(serverId);
  }

  isAuthorizing(serverId: string): boolean {
    return this.authorizingIds.has(serverId);
  }

  getActiveToolCount(): number {
    let count = 0;
    for (const server of this.servers) {
      if (!server.enabled) continue;
      count += server.tools.filter((t) => t.enabled).length;
    }
    return count;
  }

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      this.servers = await loadMcpServers();
      this.syncRegistryForAllServers();
      this.emit();

      // Best-effort background refresh for enabled servers that can authenticate.
      const toSync = this.servers.filter(
        (s) => s.enabled && (s.authType !== 'oauth' || Boolean(s.oauth?.accessToken || s.oauth?.refreshToken)),
      );
      await Promise.allSettled(toSync.map((server) => this.syncServer(server.id)));
    })();

    return this.initPromise;
  }

  private async persist(): Promise<void> {
    await saveMcpServers(this.servers);
  }

  private getOrCreateClient(server: McpServerConfig): McpHttpClient {
    const existing = this.clients.get(server.id);
    if (existing) return existing;

    const client = new McpHttpClient({
      url: server.url,
      bearerToken: resolveAuthToken(server),
      customHeaders: server.customHeaders,
    });
    this.clients.set(server.id, client);
    return client;
  }

  private resetClient(serverId: string) {
    this.clients.delete(serverId);
  }

  private unregisterServerTools(serverId: string) {
    const existingNames = this.registeredNamesByServer.get(serverId) ?? [];
    for (const name of existingNames) {
      registry.unregister(name);
    }
    this.registeredNamesByServer.set(serverId, []);
  }

  private syncRegistryForServer(server: McpServerConfig) {
    this.unregisterServerTools(server.id);
    if (!server.enabled) return;

    const toolsToRegister: Tool[] = [];
    const registeredNames: string[] = [];

    for (const storedTool of server.tools) {
      if (!storedTool.enabled) continue;
      const adapter: Tool = {
        name: storedTool.registeredName,
        description: `[MCP: ${server.name}] ${storedTool.description}`,
        parameters: storedTool.inputSchema,
        execute: async (args: Record<string, unknown>) =>
          this.executeRemoteTool(server.id, storedTool.name, args ?? {}),
      };
      toolsToRegister.push(adapter);
      registeredNames.push(storedTool.registeredName);
    }

    this.registeredNamesByServer.set(server.id, registeredNames);
    registry.registerMany(toolsToRegister);
  }

  private syncRegistryForAllServers() {
    for (const server of this.servers) {
      this.syncRegistryForServer(server);
    }
  }

  private async ensureFreshOAuthIfNeeded(server: McpServerConfig): Promise<McpServerConfig> {
    if (server.authType !== 'oauth') return server;
    const oauth = server.oauth;
    if (!oauth?.refreshToken) return server;

    const nearExpiry =
      !oauth.accessToken ||
      (typeof oauth.expiresAt === 'number' && oauth.expiresAt <= Date.now() + 60_000);

    if (!nearExpiry) return server;

    const refreshed = await refreshMcpOAuthToken(server);
    const updated: McpServerConfig = {
      ...server,
      oauth: refreshed,
      lastError: null,
    };
    this.replaceServerInMemory(updated);
    this.resetClient(server.id);
    await this.persist();
    this.emit();
    return updated;
  }

  private replaceServerInMemory(updated: McpServerConfig) {
    const idx = this.servers.findIndex((s) => s.id === updated.id);
    if (idx === -1) {
      this.servers = [updated, ...this.servers];
    } else {
      this.servers = this.servers.map((s) => (s.id === updated.id ? updated : s));
    }
  }

  private async executeRemoteTool(
    serverId: string,
    remoteToolName: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    let server = this.servers.find((s) => s.id === serverId);
    if (!server || !server.enabled) {
      throw new Error('MCP server is disabled or removed.');
    }

    server = await this.ensureFreshOAuthIfNeeded(server);
    if (server.authType === 'oauth' && !server.oauth?.accessToken) {
      throw new Error(
        `MCP server "${server.name}" requires OAuth authorization. Open MCP Servers to authorize.`,
      );
    }

    try {
      const client = this.getOrCreateClient(server);
      return await client.callTool(remoteToolName, args);
    } catch (err) {
      if (
        err instanceof McpUnauthorizedError &&
        server.authType === 'oauth' &&
        server.oauth?.refreshToken
      ) {
        const refreshed = await refreshMcpOAuthToken(server);
        const updated: McpServerConfig = {
          ...server,
          oauth: refreshed,
          lastError: null,
        };
        this.replaceServerInMemory(updated);
        this.resetClient(server.id);
        await this.persist();
        this.emit();

        const retryClient = this.getOrCreateClient(updated);
        return await retryClient.callTool(remoteToolName, args);
      }

      if (err instanceof McpUnauthorizedError) {
        const message =
          server.authType === 'oauth'
            ? 'OAuth token rejected (401). Please re-authorize on the MCP Servers page.'
            : 'Unauthorized (401). Check the server credentials.';
        this.replaceServerInMemory({ ...server, lastError: message });
        await this.persist();
        this.emit();
        throw new Error(message);
      }

      throw err;
    }
  }

  async detectAuthType(
    rawUrl: string,
    customHeaders?: Record<string, string>,
  ): Promise<McpAuthDetectionResult> {
    const normalizedUrl = normalizeMcpUrl(rawUrl);

    try {
      const probeClient = new McpHttpClient({
        url: normalizedUrl,
        customHeaders,
        timeoutMs: 10000,
      });
      await probeClient.initialize();
      return {
        normalizedUrl,
        authType: 'none',
        reason: 'Detected: No authentication required.',
      };
    } catch (err) {
      if (err instanceof McpUnauthorizedError) {
        const probe = await probeMcpOAuthMetadata(normalizedUrl, err.wwwAuthenticate);
        if (probe.discovered) {
          const scopes =
            probe.challengeScope || probe.scopesSupported?.join(' ') || undefined;
          return {
            normalizedUrl,
            authType: 'oauth',
            reason: probe.authServerFound
              ? 'Detected: OAuth 2.1 + PKCE (metadata discovered).'
              : 'Detected: OAuth 2.1 + PKCE (protected resource metadata found).',
            oauth: {
              authorizationEndpoint: probe.authorizationEndpoint,
              tokenEndpoint: probe.tokenEndpoint,
              registrationEndpoint: probe.registrationEndpoint,
              scopes,
            },
            requiresManualClientId: !probe.registrationEndpoint,
          };
        }

        return {
          normalizedUrl,
          authType: 'bearer',
          reason:
            'Detected: Bearer / token auth required (401 without OAuth discovery metadata).',
        };
      }

      const probe = await probeMcpOAuthMetadata(normalizedUrl, null);
      if (probe.discovered) {
        const scopes =
          probe.challengeScope || probe.scopesSupported?.join(' ') || undefined;
        return {
          normalizedUrl,
          authType: 'oauth',
          reason: 'Detected: OAuth 2.1 + PKCE (metadata discovered).',
          oauth: {
            authorizationEndpoint: probe.authorizationEndpoint,
            tokenEndpoint: probe.tokenEndpoint,
            registrationEndpoint: probe.registrationEndpoint,
            scopes,
          },
          requiresManualClientId: !probe.registrationEndpoint,
        };
      }

      throw err;
    }
  }

  async saveServer(draft: McpServerDraft): Promise<McpServerConfig> {
    await this.init();
    const normalizedUrl = normalizeMcpUrl(draft.url);
    const trimmedName = draft.name.trim() || new URL(normalizedUrl).host;

    const existing = draft.id ? this.servers.find((s) => s.id === draft.id) : undefined;
    const id =
      existing?.id ?? `mcp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const urlChanged = existing ? existing.url !== normalizedUrl : false;
    const mergedOAuth: McpOAuthConfig | undefined =
      draft.authType === 'oauth'
        ? {
            ...(existing?.oauth ?? {}),
            ...(draft.oauth ?? {}),
          }
        : undefined;

    const nextServer: McpServerConfig = {
      id,
      name: trimmedName,
      url: normalizedUrl,
      enabled: draft.enabled,
      authType: draft.authType,
      bearerToken:
        draft.authType === 'bearer' ? draft.bearerToken?.trim() || undefined : undefined,
      customHeaders: draft.customHeaders,
      oauth: mergedOAuth,
      tools: urlChanged ? [] : existing?.tools ?? [],
      lastSyncedAt: urlChanged ? null : existing?.lastSyncedAt ?? null,
      lastError: null,
    };

    this.replaceServerInMemory(nextServer);
    this.resetClient(id);
    this.syncRegistryForServer(nextServer);
    await this.persist();
    this.emit();
    return nextServer;
  }

  async deleteServer(serverId: string): Promise<void> {
    await this.init();
    this.unregisterServerTools(serverId);
    this.resetClient(serverId);
    this.servers = this.servers.filter((s) => s.id !== serverId);
    await this.persist();
    this.emit();
  }

  async toggleServerEnabled(serverId: string, enabled: boolean): Promise<void> {
    await this.init();
    const server = this.servers.find((s) => s.id === serverId);
    if (!server) return;

    const updated: McpServerConfig = {
      ...server,
      enabled,
    };
    this.replaceServerInMemory(updated);
    this.syncRegistryForServer(updated);
    await this.persist();
    this.emit();

    if (enabled && updated.tools.length === 0) {
      await this.syncServer(serverId);
    }
  }

  async toggleToolEnabled(
    serverId: string,
    toolName: string,
    enabled: boolean,
  ): Promise<void> {
    await this.init();
    const server = this.servers.find((s) => s.id === serverId);
    if (!server) return;

    const updated: McpServerConfig = {
      ...server,
      tools: server.tools.map((t) => (t.name === toolName ? { ...t, enabled } : t)),
    };
    this.replaceServerInMemory(updated);
    this.syncRegistryForServer(updated);
    await this.persist();
    this.emit();
  }

  async authorizeServerOAuth(serverId: string): Promise<McpServerConfig> {
    await this.init();
    const server = this.servers.find((s) => s.id === serverId);
    if (!server) {
      throw new Error('MCP server not found.');
    }

    this.authorizingIds.add(serverId);
    this.emit();

    try {
      // Probe once without failing on 401 so we can capture WWW-Authenticate metadata if provided.
      let wwwAuthHeader: string | null = null;
      if (!server.oauth?.authorizationEndpoint || !server.oauth?.tokenEndpoint) {
        try {
          const probeClient = new McpHttpClient({
            url: server.url,
            customHeaders: server.customHeaders,
            timeoutMs: 8000,
          });
          await probeClient.initialize();
        } catch (err) {
          if (err instanceof McpUnauthorizedError) {
            wwwAuthHeader = err.wwwAuthenticate;
          }
        }
      }

      const oauth = await authorizeMcpServerWithOAuth(server, wwwAuthHeader);
      const updated: McpServerConfig = {
        ...server,
        authType: 'oauth',
        oauth,
        lastError: null,
      };
      this.replaceServerInMemory(updated);
      this.resetClient(serverId);
      await this.persist();
      this.emit();

      return await this.syncServer(serverId);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'OAuth authorization failed.';
      const latest = this.servers.find((s) => s.id === serverId);
      if (latest) {
        this.replaceServerInMemory({ ...latest, lastError: message });
        await this.persist();
      }
      this.emit();
      throw err;
    } finally {
      this.authorizingIds.delete(serverId);
      this.emit();
    }
  }

  async disconnectOAuth(serverId: string): Promise<void> {
    await this.init();
    const server = this.servers.find((s) => s.id === serverId);
    if (!server) return;

    const updated: McpServerConfig = {
      ...server,
      oauth: server.oauth
        ? {
            ...server.oauth,
            accessToken: undefined,
            refreshToken: undefined,
            expiresAt: undefined,
          }
        : undefined,
      lastError: null,
    };
    this.replaceServerInMemory(updated);
    this.resetClient(serverId);
    await this.persist();
    this.emit();
  }

  async syncServer(serverId: string): Promise<McpServerConfig> {
    await this.init();
    const initialServer = this.servers.find((s) => s.id === serverId);
    if (!initialServer) {
      throw new Error('MCP server not found.');
    }
    let server: McpServerConfig = initialServer;

    this.syncingIds.add(serverId);
    this.emit();

    try {
      server = await this.ensureFreshOAuthIfNeeded(server);
      if (server.authType === 'oauth' && !server.oauth?.accessToken) {
        throw new Error('Authorize OAuth first before syncing tools.');
      }

      let remoteTools: McpRemoteToolDefinition[];
      try {
        this.resetClient(serverId);
        const client = this.getOrCreateClient(server);
        remoteTools = await client.listTools();
      } catch (err) {
        if (
          err instanceof McpUnauthorizedError &&
          server.authType === 'oauth' &&
          server.oauth?.refreshToken
        ) {
          const refreshed = await refreshMcpOAuthToken(server);
          server = { ...server, oauth: refreshed, lastError: null };
          this.replaceServerInMemory(server);
          this.resetClient(serverId);
          const retryClient = this.getOrCreateClient(server);
          remoteTools = await retryClient.listTools();
        } else {
          throw err;
        }
      }

      const prevEnabledByName = new Map(
        server.tools.map((tool) => [tool.name, tool.enabled]),
      );
      const usedNames = new Set<string>();
      const storedTools: McpStoredTool[] = remoteTools.map((tool) => ({
        name: tool.name,
        registeredName: buildRegisteredToolName(server, tool.name, usedNames),
        description: tool.description,
        inputSchema: tool.inputSchema,
        enabled: prevEnabledByName.get(tool.name) ?? true,
      }));

      const updated: McpServerConfig = {
        ...server,
        tools: storedTools,
        lastSyncedAt: Date.now(),
        lastError: null,
      };
      this.replaceServerInMemory(updated);
      this.syncRegistryForServer(updated);
      await this.persist();
      this.emit();
      return updated;
    } catch (err) {
      const message =
        err instanceof McpUnauthorizedError
          ? server.authType === 'oauth'
            ? 'Server returned 401 Unauthorized. Tap Authorize OAuth to sign in.'
            : 'Server returned 401 Unauthorized. Check your token or switch auth to OAuth.'
          : err instanceof Error
            ? err.message
            : 'Failed to sync MCP server.';

      const latest = this.servers.find((s) => s.id === serverId) ?? initialServer;
      const errored: McpServerConfig = {
        ...latest,
        lastError: message,
      };
      this.replaceServerInMemory(errored);
      await this.persist();
      this.emit();
      throw new Error(message);
    } finally {
      this.syncingIds.delete(serverId);
      this.emit();
    }
  }
}

export const mcpManager = new McpManager();
