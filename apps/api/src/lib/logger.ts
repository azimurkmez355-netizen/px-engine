import pino from 'pino';
import { env } from '../config/env.js';

/** Gizli bilgilerin loglara yazılmasını engelleyen redaksiyon listesi. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.clientSecret',
  '*.client_secret',
  '*.clientId',
  '*.client_id',
  '*.accessToken',
  '*.access_token',
  '*.refreshToken',
  '*.refresh_token',
  '*.code',
  '*.token',
  '*.encClientId',
  '*.encClientSecret',
  '*.encAccessToken',
  '*.encRefreshToken',
];

export const loggerOptions: pino.LoggerOptions = {
  level: env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'production' ? 'info' : 'debug',
  redact: { paths: REDACT_PATHS, censor: '[GİZLİ]' },
  ...(env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } }
    : {}),
};

export const logger = pino(loggerOptions);

/**
 * Harici API hata gövdelerinde/URL'lerinde olabilecek belirteçleri temizler.
 * İstemciye veya veritabanına yazılan her harici hata mesajı buradan geçmelidir.
 */
export function scrubSecrets(message: string): string {
  return message
    .replace(/(access_token|refresh_token|client_secret|client_id|code|token)=([^&\s"']+)/gi, '$1=[GİZLİ]')
    .replace(/("?(access_token|refresh_token|client_secret|client_id|accessToken|refreshToken)"?\s*:\s*")([^"]+)"/gi, '$1[GİZLİ]"')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/g, 'Bearer [GİZLİ]')
    .slice(0, 500);
}
