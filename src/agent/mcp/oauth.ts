import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import type { McpOAuthConfig, McpServerConfig } from '@/storage/mcp-servers';

WebBrowser.maybeCompleteAuthSession();

export type DiscoveredOAuthMetadata = {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
  scopesSupported?: string[];
};

export type ProbedOAuthMetadata = {
  discovered: boolean;
  protectedResourceFound: boolean;
  authServerFound: boolean;
  authServerBase: string;
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  registrationEndpoint?: string;
  scopesSupported?: string[];
  challengeScope?: string;
};

export function isHttpOrHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getMcpOAuthRedirectUri(customRedirectUri?: string): string {
  const trimmed = customRedirectUri?.trim();
  if (trimmed) return trimmed;
  return Linking.createURL('mcp-oauth');
}

function base64UrlEncode(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    output += chars[(triple >> 18) & 63];
    output += chars[(triple >> 12) & 63];
    output += i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '';
    output += i + 2 < bytes.length ? chars[triple & 63] : '';
  }
  return output.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function utf8Bytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const encoded = unescape(encodeURIComponent(input));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    out[i] = encoded.charCodeAt(i);
  }
  return out;
}

// Pure-TS SHA-256 so PKCE S256 works in Hermes and insecure http:// web origins.
function sha256(bytes: Uint8Array): Uint8Array {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
    0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
    0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
    0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
    0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
    0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2,
  ]);

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
    0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  const digest = new Uint8Array(32);
  const outView = new DataView(digest.buffer);
  for (let i = 0; i < 8; i += 1) {
    outView.setUint32(i * 4, H[i], false);
  }
  return digest;
}

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return base64UrlEncode(bytes);
}

function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBase64Url(48);
  const challenge = base64UrlEncode(sha256(utf8Bytes(verifier)));
  return { verifier, challenge };
}

function parseWwwAuthenticate(header: string | null | undefined): {
  resourceMetadataUrl?: string;
  scope?: string;
} {
  if (!header) return {};
  const resourceMatch = header.match(/resource_metadata="([^"]+)"/i);
  const scopeMatch = header.match(/scope="([^"]+)"/i);
  return {
    resourceMetadataUrl: resourceMatch?.[1],
    scope: scopeMatch?.[1],
  };
}

async function fetchJsonSafe(url: string): Promise<Record<string, unknown> | null> {
  if (!isHttpOrHttpsUrl(url)) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      return data as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Probes RFC 9728 / RFC 8414 / OIDC discovery endpoints without falling back
 * to guessed `/authorize` or `/token` paths.
 */
export async function probeMcpOAuthMetadata(
  serverUrl: string,
  wwwAuthenticateHeader?: string | null,
): Promise<ProbedOAuthMetadata> {
  const parsedServer = new URL(serverUrl);
  const { resourceMetadataUrl, scope: challengeScope } =
    parseWwwAuthenticate(wwwAuthenticateHeader);

  const prmCandidates: string[] = [];
  if (resourceMetadataUrl && isHttpOrHttpsUrl(resourceMetadataUrl)) {
    prmCandidates.push(resourceMetadataUrl);
  }
  const cleanPath = parsedServer.pathname.replace(/\/+$/, '');
  if (cleanPath && cleanPath !== '/') {
    prmCandidates.push(`${parsedServer.origin}/.well-known/oauth-protected-resource${cleanPath}`);
  }
  prmCandidates.push(`${parsedServer.origin}/.well-known/oauth-protected-resource`);

  let authServerBase = parsedServer.origin;
  let prmScopes: string[] | undefined;
  let protectedResourceFound = Boolean(resourceMetadataUrl);

  for (const candidate of prmCandidates) {
    const prm = await fetchJsonSafe(candidate);
    if (!prm) continue;
    if (
      Array.isArray(prm.authorization_servers) ||
      typeof prm.resource === 'string'
    ) {
      protectedResourceFound = true;
    }
    if (Array.isArray(prm.authorization_servers)) {
      const first = prm.authorization_servers.find(
        (item): item is string => typeof item === 'string' && isHttpOrHttpsUrl(item),
      );
      if (first) {
        authServerBase = first;
      }
    }
    if (Array.isArray(prm.scopes_supported)) {
      prmScopes = prm.scopes_supported.filter((s): s is string => typeof s === 'string');
    }
    break;
  }

  const parsedAuth = new URL(authServerBase);
  const authPath = parsedAuth.pathname.replace(/\/+$/, '');
  const asCandidates: string[] = [];
  if (authPath && authPath !== '/') {
    asCandidates.push(`${parsedAuth.origin}/.well-known/oauth-authorization-server${authPath}`);
    asCandidates.push(`${parsedAuth.origin}/.well-known/openid-configuration${authPath}`);
    asCandidates.push(`${parsedAuth.origin}${authPath}/.well-known/openid-configuration`);
  }
  asCandidates.push(`${parsedAuth.origin}/.well-known/oauth-authorization-server`);
  asCandidates.push(`${parsedAuth.origin}/.well-known/openid-configuration`);

  let discoveredAs: Record<string, unknown> | null = null;
  for (const candidate of asCandidates) {
    const meta = await fetchJsonSafe(candidate);
    if (
      meta &&
      typeof meta.authorization_endpoint === 'string' &&
      typeof meta.token_endpoint === 'string'
    ) {
      discoveredAs = meta;
      break;
    }
  }

  const authServerFound = discoveredAs !== null;
  const authorizationEndpoint =
    typeof discoveredAs?.authorization_endpoint === 'string'
      ? discoveredAs.authorization_endpoint
      : undefined;
  const tokenEndpoint =
    typeof discoveredAs?.token_endpoint === 'string'
      ? discoveredAs.token_endpoint
      : undefined;
  const registrationEndpoint =
    typeof discoveredAs?.registration_endpoint === 'string'
      ? discoveredAs.registration_endpoint
      : undefined;

  const scopesSupported = Array.isArray(discoveredAs?.scopes_supported)
    ? discoveredAs.scopes_supported.filter((s): s is string => typeof s === 'string')
    : prmScopes;

  return {
    discovered: protectedResourceFound || authServerFound,
    protectedResourceFound,
    authServerFound,
    authServerBase,
    authorizationEndpoint,
    tokenEndpoint,
    registrationEndpoint,
    scopesSupported,
    challengeScope,
  };
}

export async function discoverMcpOAuthMetadata(
  serverUrl: string,
  wwwAuthenticateHeader?: string | null,
  overrides?: McpOAuthConfig,
): Promise<DiscoveredOAuthMetadata> {
  if (
    overrides?.authorizationEndpoint &&
    overrides?.tokenEndpoint &&
    isHttpOrHttpsUrl(overrides.authorizationEndpoint) &&
    isHttpOrHttpsUrl(overrides.tokenEndpoint)
  ) {
    return {
      authorizationEndpoint: overrides.authorizationEndpoint.trim(),
      tokenEndpoint: overrides.tokenEndpoint.trim(),
      registrationEndpoint: overrides.registrationEndpoint?.trim(),
      scopesSupported: overrides.scopes
        ? overrides.scopes.split(/\s+/).filter(Boolean)
        : undefined,
    };
  }

  const probed = await probeMcpOAuthMetadata(serverUrl, wwwAuthenticateHeader);
  const parsedAuth = new URL(probed.authServerBase);

  const authorizationEndpoint =
    overrides?.authorizationEndpoint?.trim() ||
    probed.authorizationEndpoint ||
    `${parsedAuth.origin}/authorize`;

  const tokenEndpoint =
    overrides?.tokenEndpoint?.trim() ||
    probed.tokenEndpoint ||
    `${parsedAuth.origin}/token`;

  const registrationEndpoint =
    overrides?.registrationEndpoint?.trim() || probed.registrationEndpoint;

  if (!isHttpOrHttpsUrl(authorizationEndpoint) || !isHttpOrHttpsUrl(tokenEndpoint)) {
    throw new Error('Discovered OAuth endpoints must use http:// or https://.');
  }

  return {
    authorizationEndpoint,
    tokenEndpoint,
    registrationEndpoint,
    scopesSupported: probed.scopesSupported,
  };
}

async function registerDynamicClient(
  registrationEndpoint: string,
  redirectUri: string,
): Promise<{ clientId: string; clientSecret?: string }> {
  if (!isHttpOrHttpsUrl(registrationEndpoint)) {
    throw new Error('OAuth registration endpoint must use http:// or https://.');
  }
  const response = await fetch(registrationEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      client_name: 'EDITH Mobile Agent',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `Dynamic client registration failed (${response.status}): ${text.slice(0, 200)}`,
    );
  }

  const data = JSON.parse(text) as { client_id?: unknown; client_secret?: unknown };
  if (typeof data.client_id !== 'string' || !data.client_id.trim()) {
    throw new Error('OAuth registration response missing client_id.');
  }
  return {
    clientId: data.client_id.trim(),
    clientSecret:
      typeof data.client_secret === 'string' && data.client_secret.trim()
        ? data.client_secret.trim()
        : undefined,
  };
}

function parseTokenPayload(
  rawText: string,
  existing: McpOAuthConfig,
): McpOAuthConfig {
  const data = JSON.parse(rawText) as {
    access_token?: unknown;
    refresh_token?: unknown;
    token_type?: unknown;
    expires_in?: unknown;
    scope?: unknown;
    error?: unknown;
    error_description?: unknown;
  };

  if (typeof data.error === 'string' && data.error) {
    const desc =
      typeof data.error_description === 'string' ? `: ${data.error_description}` : '';
    throw new Error(`OAuth token error (${data.error})${desc}`);
  }

  if (typeof data.access_token !== 'string' || !data.access_token) {
    throw new Error('OAuth token response did not include an access_token.');
  }

  const expiresIn =
    typeof data.expires_in === 'number' && Number.isFinite(data.expires_in)
      ? data.expires_in
      : typeof data.expires_in === 'string' && Number.isFinite(Number(data.expires_in))
        ? Number(data.expires_in)
        : undefined;

  return {
    ...existing,
    accessToken: data.access_token,
    refreshToken:
      typeof data.refresh_token === 'string' && data.refresh_token
        ? data.refresh_token
        : existing.refreshToken,
    tokenType:
      typeof data.token_type === 'string' && data.token_type
        ? data.token_type
        : existing.tokenType ?? 'Bearer',
    expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : undefined,
    scopes:
      typeof data.scope === 'string' && data.scope.trim()
        ? data.scope.trim()
        : existing.scopes,
  };
}

function encodeFormBody(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

function extractCallbackParams(callbackUrl: string): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    const parsedUrl = new URL(callbackUrl);
    parsedUrl.searchParams.forEach((value, key) => {
      result[key] = value;
    });
  } catch {
    const parsed = Linking.parse(callbackUrl);
    if (parsed.queryParams) {
      for (const [k, v] of Object.entries(parsed.queryParams)) {
        if (typeof v === 'string') result[k] = v;
        else if (Array.isArray(v) && typeof v[0] === 'string') result[k] = v[0];
      }
    }
  }
  return result;
}

/**
 * Runs an interactive OAuth 2.1 + PKCE authorization flow over `http://` or `https://`.
 */
export async function authorizeMcpServerWithOAuth(
  server: McpServerConfig,
  wwwAuthenticateHeader?: string | null,
): Promise<McpOAuthConfig> {
  const existing = server.oauth ?? {};
  const redirectUri = getMcpOAuthRedirectUri(existing.redirectUri);
  const metadata = await discoverMcpOAuthMetadata(
    server.url,
    wwwAuthenticateHeader,
    existing,
  );

  let clientId = existing.clientId?.trim();
  let clientSecret = existing.clientSecret?.trim();

  if (!clientId) {
    if (!metadata.registrationEndpoint) {
      throw new Error(
        'OAuth Client ID is required because this server does not advertise Dynamic Client Registration.',
      );
    }
    const registered = await registerDynamicClient(
      metadata.registrationEndpoint,
      redirectUri,
    );
    clientId = registered.clientId;
    if (registered.clientSecret && !clientSecret) {
      clientSecret = registered.clientSecret;
    }
  }

  const { scope: challengeScope } = parseWwwAuthenticate(wwwAuthenticateHeader);
  const resolvedScopes =
    existing.scopes?.trim() ||
    challengeScope ||
    metadata.scopesSupported?.join(' ') ||
    '';

  const { verifier, challenge } = generatePkcePair();
  const state = randomBase64Url(24);

  const authUrl = new URL(metadata.authorizationEndpoint);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('state', state);
  if (resolvedScopes) {
    authUrl.searchParams.set('scope', resolvedScopes);
  }
  authUrl.searchParams.set('resource', server.url);

  const authResult = await WebBrowser.openAuthSessionAsync(
    authUrl.toString(),
    redirectUri,
  );

  if (authResult.type !== 'success' || !authResult.url) {
    throw new Error(
      authResult.type === 'cancel' || authResult.type === 'dismiss'
        ? 'OAuth sign-in was cancelled.'
        : 'OAuth sign-in did not complete.',
    );
  }

  const params = extractCallbackParams(authResult.url);
  if (params.error) {
    const desc = params.error_description ? `: ${params.error_description}` : '';
    throw new Error(`OAuth authorization failed (${params.error})${desc}`);
  }
  if (!params.code) {
    throw new Error('OAuth callback did not return an authorization code.');
  }
  if (params.state && params.state !== state) {
    throw new Error('OAuth state mismatch. Please try authorizing again.');
  }

  const tokenParams: Record<string, string> = {
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: verifier,
    resource: server.url,
  };
  if (clientSecret) {
    tokenParams.client_secret = clientSecret;
  }

  const tokenResponse = await fetch(metadata.tokenEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: encodeFormBody(tokenParams),
  });

  const tokenText = await tokenResponse.text();
  if (!tokenResponse.ok) {
    throw new Error(
      `OAuth token exchange failed (${tokenResponse.status}): ${tokenText.slice(0, 220)}`,
    );
  }

  const nextOAuth: McpOAuthConfig = {
    ...existing,
    clientId,
    clientSecret,
    authorizationEndpoint: metadata.authorizationEndpoint,
    tokenEndpoint: metadata.tokenEndpoint,
    registrationEndpoint: metadata.registrationEndpoint,
    scopes: resolvedScopes || existing.scopes,
    redirectUri,
  };

  return parseTokenPayload(tokenText, nextOAuth);
}

/**
 * Refreshes an existing OAuth access token using `refresh_token`.
 */
export async function refreshMcpOAuthToken(
  server: McpServerConfig,
): Promise<McpOAuthConfig> {
  const existing = server.oauth;
  if (!existing?.refreshToken || !existing?.clientId) {
    throw new Error('Missing refresh token or client ID for OAuth refresh.');
  }

  let tokenEndpoint = existing.tokenEndpoint?.trim();
  if (!tokenEndpoint) {
    const metadata = await discoverMcpOAuthMetadata(server.url, null, existing);
    tokenEndpoint = metadata.tokenEndpoint;
  }

  if (!isHttpOrHttpsUrl(tokenEndpoint)) {
    throw new Error('OAuth token endpoint must use http:// or https://.');
  }

  const params: Record<string, string> = {
    grant_type: 'refresh_token',
    refresh_token: existing.refreshToken,
    client_id: existing.clientId,
    resource: server.url,
  };
  if (existing.clientSecret) {
    params.client_secret = existing.clientSecret;
  }

  const response = await fetch(tokenEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: encodeFormBody(params),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`OAuth token refresh failed (${response.status}): ${text.slice(0, 220)}`);
  }

  return parseTokenPayload(text, {
    ...existing,
    tokenEndpoint,
  });
}
