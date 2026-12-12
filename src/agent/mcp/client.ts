export class McpUnauthorizedError extends Error {
  readonly wwwAuthenticate: string | null;

  constructor(message: string, wwwAuthenticate: string | null = null) {
    super(message);
    this.name = 'McpUnauthorizedError';
    this.wwwAuthenticate = wwwAuthenticate;
  }
}

export type McpRemoteToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

type JsonRpcRequest = {
  jsonrpc: '2.0';
  id?: number;
  method: string;
  params?: Record<string, unknown>;
};

type JsonRpcResponse = {
  jsonrpc?: string;
  id?: number | string | null;
  result?: unknown;
  error?: {
    code?: number;
    message?: string;
    data?: unknown;
  };
};

export function normalizeMcpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Server URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Enter a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Server URL must start with http:// or https://.');
  }
  return parsed.toString();
}

function parseSsePayloads(bodyText: string, expectedId: number): JsonRpcResponse | null {
  const normalized = bodyText.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  let fallback: JsonRpcResponse | null = null;

  for (const block of blocks) {
    if (!block.trim()) continue;
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    const dataStr = dataLines.join('\n').trim();
    if (!dataStr || dataStr === '[DONE]') continue;
    try {
      const parsed = JSON.parse(dataStr) as JsonRpcResponse;
      if (parsed && typeof parsed === 'object') {
        if (parsed.id === expectedId) {
          return parsed;
        }
        if (parsed.result !== undefined || parsed.error !== undefined) {
          fallback = parsed;
        }
      }
    } catch {
      // Ignore malformed SSE event chunks.
    }
  }

  return fallback;
}

function formatCallToolContent(result: unknown): unknown {
  if (!result || typeof result !== 'object') return result;
  const rec = result as {
    content?: { type?: string; text?: string; data?: string; mimeType?: string }[];
    structuredContent?: unknown;
    isError?: boolean;
  };

  if (rec.structuredContent !== undefined && (!rec.content || rec.content.length === 0)) {
    return rec.structuredContent;
  }

  const parts: string[] = [];
  if (Array.isArray(rec.content)) {
    for (const item of rec.content) {
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'text' && typeof item.text === 'string') {
        parts.push(item.text);
      } else {
        parts.push(JSON.stringify(item));
      }
    }
  }

  if (parts.length > 0) {
    const joined = parts.join('\n');
    if (rec.structuredContent !== undefined) {
      return `${joined}\n${JSON.stringify(rec.structuredContent)}`;
    }
    return joined;
  }

  return result;
}

export type McpClientOptions = {
  url: string;
  bearerToken?: string;
  customHeaders?: Record<string, string>;
  timeoutMs?: number;
};

/**
 * Streamable HTTP MCP client supporting both `http://` and `https://` endpoints.
 */
export class McpHttpClient {
  private readonly url: string;
  private readonly bearerToken?: string;
  private readonly customHeaders: Record<string, string>;
  private readonly timeoutMs: number;
  private sessionId: string | null = null;
  private initialized = false;
  private requestSeq = 0;

  constructor(options: McpClientOptions) {
    this.url = normalizeMcpUrl(options.url);
    this.bearerToken = options.bearerToken?.trim() || undefined;
    this.customHeaders = options.customHeaders ?? {};
    this.timeoutMs = options.timeoutMs ?? 25000;
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-03-26',
      ...this.customHeaders,
    };

    if (this.bearerToken) {
      headers.Authorization = `Bearer ${this.bearerToken}`;
    }
    if (this.sessionId) {
      headers['Mcp-Session-Id'] = this.sessionId;
    }
    return headers;
  }

  private async postJsonRpc(
    method: string,
    params?: Record<string, unknown>,
    isNotification = false,
  ): Promise<unknown> {
    const id = isNotification ? undefined : ++this.requestSeq;
    const payload: JsonRpcRequest = {
      jsonrpc: '2.0',
      ...(id !== undefined ? { id } : {}),
      method,
      ...(params !== undefined ? { params } : {}),
    };

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(this.url, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`MCP request timed out (${method}).`);
      }
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Unable to reach MCP server at ${this.url}: ${message}`);
    } finally {
      clearTimeout(timeoutHandle);
    }

    const nextSessionId = response.headers.get('mcp-session-id');
    if (nextSessionId) {
      this.sessionId = nextSessionId;
    }

    if (response.status === 401) {
      const wwwAuth = response.headers.get('www-authenticate');
      throw new McpUnauthorizedError(
        'MCP server requires authorization (401 Unauthorized).',
        wwwAuth,
      );
    }

    if (response.status === 202 || response.status === 204) {
      return null;
    }

    const bodyText = await response.text();
    if (!response.ok) {
      const snippet = bodyText.trim().slice(0, 240);
      throw new Error(
        `MCP HTTP ${response.status}${snippet ? `: ${snippet}` : ''}`,
      );
    }

    if (isNotification || !bodyText.trim()) {
      return null;
    }

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    let rpcResponse: JsonRpcResponse | null = null;

    if (contentType.includes('text/event-stream')) {
      rpcResponse = parseSsePayloads(bodyText, id ?? 0);
    } else {
      try {
        const parsed = JSON.parse(bodyText) as JsonRpcResponse | JsonRpcResponse[];
        if (Array.isArray(parsed)) {
          rpcResponse =
            parsed.find((item) => item && item.id === id) ?? parsed[0] ?? null;
        } else {
          rpcResponse = parsed;
        }
      } catch {
        // Some servers send SSE framing without an explicit text/event-stream header.
        rpcResponse = parseSsePayloads(bodyText, id ?? 0);
      }
    }

    if (!rpcResponse) {
      throw new Error(`Empty or invalid MCP response for ${method}.`);
    }

    if (rpcResponse.error) {
      const msg = rpcResponse.error.message || 'MCP JSON-RPC error';
      throw new Error(msg);
    }

    return rpcResponse.result ?? null;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;

    await this.postJsonRpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: {
        name: 'EDITH',
        version: '1.0.0',
      },
    });

    try {
      await this.postJsonRpc('notifications/initialized', undefined, true);
    } catch {
      // Some lightweight MCP servers omit notification handling.
    }

    this.initialized = true;
  }

  async listTools(): Promise<McpRemoteToolDefinition[]> {
    await this.initialize();

    const collected: McpRemoteToolDefinition[] = [];
    let cursor: string | undefined;

    for (let page = 0; page < 20; page += 1) {
      const result = (await this.postJsonRpc(
        'tools/list',
        cursor ? { cursor } : undefined,
      )) as {
        tools?: {
          name?: unknown;
          description?: unknown;
          inputSchema?: unknown;
        }[];
        nextCursor?: unknown;
      } | null;

      const tools = Array.isArray(result?.tools) ? result.tools : [];
      for (const tool of tools) {
        if (!tool || typeof tool.name !== 'string' || !tool.name.trim()) continue;
        const schema =
          tool.inputSchema &&
          typeof tool.inputSchema === 'object' &&
          !Array.isArray(tool.inputSchema)
            ? (tool.inputSchema as Record<string, unknown>)
            : { type: 'object', properties: {} };

        collected.push({
          name: tool.name.trim(),
          description:
            typeof tool.description === 'string' && tool.description.trim()
              ? tool.description.trim()
              : `MCP tool ${tool.name.trim()}`,
          inputSchema: schema,
        });
      }

      if (typeof result?.nextCursor === 'string' && result.nextCursor.trim()) {
        cursor = result.nextCursor.trim();
      } else {
        break;
      }
    }

    return collected;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    await this.initialize();

    const result = (await this.postJsonRpc('tools/call', {
      name,
      arguments: args,
    })) as { isError?: boolean } | null;

    const formatted = formatCallToolContent(result);
    if (result && typeof result === 'object' && result.isError) {
      const msg =
        typeof formatted === 'string'
          ? formatted
          : JSON.stringify(formatted ?? 'MCP tool returned an error.');
      throw new Error(msg);
    }

    return formatted;
  }
}
