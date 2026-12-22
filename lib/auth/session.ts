import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { keysEqual, readAuthRecord } from './key-store';

/**
 * 单用户会话（自托管模式，不引入账号体系）
 * ------------------------------------------
 * - 登录凭据是项目启动时生成、持久化的唯一管理密钥（lib/auth/key-store.ts）。
 * - 会话是一个无状态的签名 cookie：`<过期时间戳>.<HMAC>`，签名 key 由管理密钥派生，
 *   所以更换密钥（删除 data/auth-key.json 并重启）会让所有已登录会话立即失效。
 * - 没有开发免登录、也没有"未配置密钥"：启动钩子保证密钥存在；万一缺失则任何会话都无效。
 *
 * 本文件只依赖 node:crypto 与本地密钥文件，可以在 proxy、Route Handler、脚本和测试里直接用。
 */

export const SESSION_COOKIE = 'resumate_session';
/** 登录态有效期 */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function signingKey(key: string): Buffer {
  return createHash('sha256').update(`resumate-session:${key}`).digest();
}

function sign(payload: string, key: string): string {
  return createHmac('sha256', signingKey(key)).update(payload).digest('base64url');
}

/** 签发会话令牌；密钥记录不存在时返回 null（此时不存在可用登录态） */
export function createSessionToken(now = Date.now()): string | null {
  const key = readAuthRecord()?.key;
  if (!key) return null;
  const expiresAt = String(now + SESSION_TTL_MS);
  return `${expiresAt}.${sign(expiresAt, key)}`;
}

export function verifySessionToken(token: string | undefined | null, now = Date.now()): boolean {
  const key = readAuthRecord()?.key;
  if (!key || !token) return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const expiresAt = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!/^\d{13}$/.test(expiresAt) || Number(expiresAt) <= now) return false;
  const expected = Buffer.from(sign(expiresAt, key));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** 校验用户输入的管理密钥（常量时间比较，内部先各做 SHA-256） */
export function checkKey(input: string): boolean {
  const record = readAuthRecord();
  return record !== null && keysEqual(input, record.key);
}
