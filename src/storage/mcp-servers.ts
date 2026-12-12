import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

export type McpAuthType = 'none' | 'bearer' | 'oauth';

export type McpOAuthConfig = {
  clientId?: string;
  clientSecret?: string;
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  registrationEndpoint?: string;
  scopes?: string;
  redirectUri?: string;
  accessToken?: string;
  refreshToken?: string;
  tokenType?: string;
  expiresAt?: number;
};

export type McpStoredTool = {
  name: string;
  registeredName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  enabled: boolean;
};

export type McpServerConfig = {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  authType: McpAuthType;
  bearerToken?: string;
  customHeaders?: Record<string, string>;
  oauth?: McpOAuthConfig;
  tools: McpStoredTool[];
  lastSyncedAt?: number | null;
  lastError?: string | null;
};

const MCP_SERVERS_FILENAME = 'edith-mcp-servers.json';
const WEB_MCP_SERVERS_KEY = 'edith_mcp_servers_v1';

function getMcpServersFile(): File {
  return new File(Paths.document, MCP_SERVERS_FILENAME);
}

function sanitizeHeaders(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k, v]) => typeof k === 'string' && k.trim().length > 0 && typeof v === 'string')
    .map(([k, v]) => [k.trim(), (v as string).trim()] as const);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function sanitizeOAuth(raw: unknown): McpOAuthConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const pickStr = (key: string): string | undefined =>
    typeof obj[key] === 'string' && (obj[key] as string).trim().length > 0
      ? (obj[key] as string).trim()
      : undefined;

  const expiresAt =
    typeof obj.expiresAt === 'number' && Number.isFinite(obj.expiresAt)
      ? obj.expiresAt
      : undefined;

  const oauth: McpOAuthConfig = {
    clientId: pickStr('clientId'),
    clientSecret: pickStr('clientSecret'),
    authorizationEndpoint: pickStr('authorizationEndpoint'),
    tokenEndpoint: pickStr('tokenEndpoint'),
    registrationEndpoint: pickStr('registrationEndpoint'),
    scopes: pickStr('scopes'),
    redirectUri: pickStr('redirectUri'),
    accessToken: pickStr('accessToken'),
    refreshToken: pickStr('refreshToken'),
    tokenType: pickStr('tokenType'),
    expiresAt,
  };

  return Object.values(oauth).some((v) => v !== undefined) ? oauth : undefined;
}

function sanitizeTools(raw: unknown): McpStoredTool[] {
  if (!Array.isArray(raw)) return [];
  const tools: McpStoredTool[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.name !== 'string' || typeof rec.registeredName !== 'string') continue;
    const schema =
      rec.inputSchema && typeof rec.inputSchema === 'object' && !Array.isArray(rec.inputSchema)
        ? (rec.inputSchema as Record<string, unknown>)
        : { type: 'object', properties: {} };
    tools.push({
      name: rec.name,
      registeredName: rec.registeredName,
      description: typeof rec.description === 'string' ? rec.description : '',
      inputSchema: schema,
      enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
    });
  }
  return tools;
}

function parseMcpServersJson(raw: string): McpServerConfig[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const list: McpServerConfig[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.id !== 'string' || typeof rec.url !== 'string') continue;
      const authType: McpAuthType =
        rec.authType === 'bearer' || rec.authType === 'oauth' ? rec.authType : 'none';
      list.push({
        id: rec.id,
        name:
          typeof rec.name === 'string' && rec.name.trim().length > 0
            ? rec.name.trim()
            : rec.url,
        url: rec.url.trim(),
        enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
        authType,
        bearerToken:
          typeof rec.bearerToken === 'string' && rec.bearerToken.trim().length > 0
            ? rec.bearerToken.trim()
            : undefined,
        customHeaders: sanitizeHeaders(rec.customHeaders),
        oauth: sanitizeOAuth(rec.oauth),
        tools: sanitizeTools(rec.tools),
        lastSyncedAt:
          typeof rec.lastSyncedAt === 'number' && Number.isFinite(rec.lastSyncedAt)
            ? rec.lastSyncedAt
            : null,
        lastError: typeof rec.lastError === 'string' ? rec.lastError : null,
      });
    }
    return list;
  } catch {
    return [];
  }
}

export async function loadMcpServers(): Promise<McpServerConfig[]> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(WEB_MCP_SERVERS_KEY);
      return raw ? parseMcpServersJson(raw) : [];
    }

    const file = getMcpServersFile();
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    return parseMcpServersJson(raw);
  } catch (err) {
    console.warn('Failed to load MCP servers:', err);
    return [];
  }
}

export async function saveMcpServers(servers: McpServerConfig[]): Promise<void> {
  try {
    const payload = JSON.stringify(servers);
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(WEB_MCP_SERVERS_KEY, payload);
      return;
    }

    const file = getMcpServersFile();
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    await file.write(payload);
  } catch (err) {
    console.warn('Failed to save MCP servers:', err);
  }
}
