import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { decryptSecret, encryptSecret } from '../../lib/crypto.js';
import { env } from '../../config/env.js';
import { ideasoftConfig, IDEASOFT_CALLBACK_PATH } from './config.js';
import { IdeasoftError } from './errors.js';
import { apiHostFor, storeBaseUrl } from './host.js';
import { assertPublicHost, fetchWithTimeout } from './net.js';

export const redirectUri = () => `${env.API_URL}${IDEASOFT_CALLBACK_PATH}`;

export function buildAuthorizeUrl(domain: string, clientId: string, state: string): string {
  const u = new URL(ideasoftConfig.authorizePath, storeBaseUrl(domain));
  u.searchParams.set('client_id', clientId);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('state', state);
  u.searchParams.set('redirect_uri', redirectUri());
  return u.toString();
}

const tokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.coerce.number().optional(),
  scope: z.string().optional().nullable(),
  token_type: z.string().optional(),
});

async function tokenRequest(domain: string, form: Record<string, string>) {
  await assertPublicHost(domain);
  const res = await fetchWithTimeout(new URL(ideasoftConfig.tokenPath, storeBaseUrl(domain)).toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(form).toString(),
  });
  const text = await res.text();
  if (!res.ok) {
    if (res.status === 429) throw new IdeasoftError('RATE_LIMITED', 'HTTP 429', res.status);
    if (res.status >= 500) throw new IdeasoftError('UPSTREAM_ERROR', `HTTP ${res.status}`, res.status);
    // Yanıt gövdesi gizli bilgi içerebilir; yalnızca durum kodu ve kısa hata kodu taşınır.
    let errCode = '';
    try {
      errCode = String((JSON.parse(text) as { error?: string }).error ?? '');
    } catch {
      /* yoksay */
    }
    if (form.grant_type === 'refresh_token' && (errCode === 'invalid_grant' || errCode === 'invalid_token')) {
      throw new IdeasoftError('AUTH_EXPIRED', `HTTP ${res.status}`, res.status);
    }
    throw new IdeasoftError('TOKEN_EXCHANGE_FAILED', `HTTP ${res.status}${errCode ? ` ${errCode}` : ''}`, res.status);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new IdeasoftError('INVALID_RESPONSE', 'Token yanıtı JSON değil');
  }
  const parsed = tokenResponse.safeParse(json);
  if (!parsed.success) throw new IdeasoftError('INVALID_RESPONSE', 'Token yanıtında access_token yok');
  return parsed.data;
}

async function saveTokens(storeId: string, t: z.infer<typeof tokenResponse>) {
  await prisma.storeCredential.update({
    where: { storeId },
    data: {
      encAccessToken: encryptSecret(t.access_token),
      ...(t.refresh_token ? { encRefreshToken: encryptSecret(t.refresh_token) } : {}),
      accessTokenExpiresAt: t.expires_in ? new Date(Date.now() + t.expires_in * 1000) : null,
    },
  });
  if (t.scope) await prisma.store.update({ where: { id: storeId }, data: { grantedScopes: t.scope.slice(0, 500) } });
}

export async function exchangeCode(storeId: string, code: string) {
  const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, include: { credential: true } });
  if (!store.credential) throw new IdeasoftError('NOT_CONNECTED', 'API kimlik bilgileri girilmemiş');
  const t = await tokenRequest(await apiHostFor(store), {
    grant_type: 'authorization_code',
    client_id: decryptSecret(store.credential.encClientId),
    client_secret: decryptSecret(store.credential.encClientSecret),
    code,
    redirect_uri: redirectUri(),
  });
  await saveTokens(storeId, t);
}

export async function refreshAccessToken(storeId: string): Promise<string> {
  const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, include: { credential: true } });
  const c = store.credential;
  if (!c?.encRefreshToken) throw new IdeasoftError('AUTH_EXPIRED', 'Yenileme anahtarı yok');
  const t = await tokenRequest(await apiHostFor(store), {
    grant_type: 'refresh_token',
    client_id: decryptSecret(c.encClientId),
    client_secret: decryptSecret(c.encClientSecret),
    refresh_token: decryptSecret(c.encRefreshToken),
  });
  await saveTokens(storeId, t);
  return t.access_token;
}

/** Geçerli bir erişim anahtarı döndürür; süresi dolmak üzereyse yeniler. */
export async function getAccessToken(storeId: string): Promise<string> {
  const c = await prisma.storeCredential.findUnique({ where: { storeId } });
  if (!c?.encAccessToken) {
    if (c?.encRefreshToken) return refreshAccessToken(storeId);
    throw new IdeasoftError('NOT_CONNECTED');
  }
  if (c.accessTokenExpiresAt && c.accessTokenExpiresAt.getTime() < Date.now() + 60_000) {
    return refreshAccessToken(storeId);
  }
  return decryptSecret(c.encAccessToken);
}
