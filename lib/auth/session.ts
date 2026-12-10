import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * 单用户会话（自托管模式，不引入账号体系）
 * ------------------------------------------
 * - 登录凭据是环境变量 ADMIN_PASSWORD。
 * - 会话是一个无状态的签名 cookie：`<过期时间戳>.<HMAC>`，签名密钥由口令派生，
 *   所以改口令即让所有已登录会话失效，不需要额外的 secret 或会话存储。
 * - 生产环境未配置 ADMIN_PASSWORD 时"失败即关闭"：后台与写接口一律拒绝，
 *   并在登录页给出配置指引；开发环境未配置时放开，方便 `npm run dev` 直接用。
 *
 * 本文件只依赖 node:crypto，可以在 proxy、Route Handler、脚本和测试里直接用。
 */

export const SESSION_COOKIE = 'resumate_session';
/** 登录态有效期 */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 管理口令；未配置返回 null */
export function getAdminPassword(): string | null {
  const password = process.env.ADMIN_PASSWORD;
  return password ? password : null;
}

/** 后台是否需要登录态（生产环境恒为 true） */
export function isAuthRequired(): boolean {
  return getAdminPassword() !== null || process.env.NODE_ENV === 'production';
}

function signingKey(password: string): Buffer {
  return createHash('sha256').update(`resumate-session:${password}`).digest();
}

function sign(payload: string, password: string): string {
  return createHmac('sha256', signingKey(password)).update(payload).digest('base64url');
}

/** 签发会话令牌；未配置口令时返回 null（此时不存在"登录"这个概念） */
export function createSessionToken(now = Date.now()): string | null {
  const password = getAdminPassword();
  if (!password) return null;
  const expiresAt = String(now + SESSION_TTL_MS);
  return `${expiresAt}.${sign(expiresAt, password)}`;
}

export function verifySessionToken(token: string | undefined | null, now = Date.now()): boolean {
  const password = getAdminPassword();
  if (!password || !token) return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const expiresAt = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!/^\d{13}$/.test(expiresAt) || Number(expiresAt) <= now) return false;
  const expected = Buffer.from(sign(expiresAt, password));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** 口令校验：两边先做 SHA-256 再常量时间比较，不暴露"前缀正确"的时序信息 */
export function checkPassword(input: string): boolean {
  const password = getAdminPassword();
  if (!password) return !isAuthRequired();
  const a = createHash('sha256').update(input).digest();
  const b = createHash('sha256').update(password).digest();
  return timingSafeEqual(a, b);
}
