import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * 管理密钥（单用户自托管）
 * ------------------------
 * - 项目启动时（instrumentation）调用 ensureAuthRecord()：只有文件不存在时才生成一次随机密钥；
 *   之后进程重启沿用同一密钥。默认存在 data/auth-key.json（和数据库、上传、PDF 同一个数据卷），
 *   可用 AUTH_KEY_PATH 指定其他位置。
 * - 密钥只在这里持久化；会话 Cookie 的签名 key 由它派生（见 session.ts），所以换密钥会让旧会话全失效。
 * - 首次 START 的引导流程会确认已复制（claimedAt）；领取之后首页只接受输入密钥。
 * - 这个文件是管理权限的凭证：不要提交到 git、不要打进镜像。data/ 已在 .gitignore 中。
 */

export interface AuthRecord {
  version: 1;
  key: string;
  createdAt: string;
  /** null = 还没有人确认保存过首次展示的密钥；确认后只接受输入 */
  claimedAt: string | null;
}

export type ClaimResult = 'claimed' | 'already-claimed' | 'invalid-key';

const KEY_PATTERN = /^[A-Za-z0-9_-]{24,128}$/;

export function authKeyPath(): string {
  const override = process.env.AUTH_KEY_PATH?.trim();
  return override ? resolve(override) : join(process.cwd(), 'data', 'auth-key.json');
}

function isAuthRecord(value: unknown): value is AuthRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    r.version === 1 &&
    typeof r.key === 'string' &&
    KEY_PATTERN.test(r.key) &&
    typeof r.createdAt === 'string' &&
    (r.claimedAt === null || typeof r.claimedAt === 'string')
  );
}

/**
 * 进程内缓存最近一次读到的记录：每个受保护请求 proxy.ts 和 guard.ts 会各校验一次会话，
 * 不缓存就是两次 readFileSync + JSON.parse。用文件 stat（mtime + size）判断缓存是否仍然新鲜，
 * 文件被外部删除 / 替换时自动失效；本进程内的写入（ensure / claim / persist）会主动失效缓存。
 */
let authCache: { file: string; mtimeMs: number; size: number; record: AuthRecord } | null = null;

function invalidateAuthCache(): void {
  authCache = null;
}

/** 读取持久化记录；尚未生成返回 null。文件损坏时抛错（不静默换钥，避免悄悄踢掉所有者）。 */
export function readAuthRecord(): AuthRecord | null {
  const file = authKeyPath();
  let info: ReturnType<typeof statSync>;
  try {
    info = statSync(file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
      authCache = null;
      return null;
    }
    throw e;
  }
  if (authCache && authCache.file === file && authCache.mtimeMs === info.mtimeMs && authCache.size === info.size) {
    return authCache.record;
  }
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
      authCache = null;
      return null;
    }
    throw e;
  }
  const parsed: unknown = JSON.parse(raw);
  if (!isAuthRecord(parsed)) throw new Error(`管理密钥文件格式异常：${file}（删除该文件并重启可重新生成）`);
  authCache = { file, mtimeMs: info.mtimeMs, size: info.size, record: parsed };
  return parsed;
}

/** 24 字节随机数的 base64url：32 个字母数字，约 192 bit 熵；不含容易混淆或需要转义的字符。 */
export function generateAuthKey(): string {
  return randomBytes(24).toString('base64url');
}

/** 项目启动时确保唯一密钥存在（首次生成后持久化，重启沿用）。 */
export function ensureAuthRecord(): AuthRecord {
  const existing = readAuthRecord();
  if (existing) return existing;

  const file = authKeyPath();
  mkdirSync(dirname(file), { recursive: true });
  const record: AuthRecord = {
    version: 1,
    key: generateAuthKey(),
    createdAt: new Date().toISOString(),
    claimedAt: null,
  };
  try {
    // wx：多个 worker 同时启动时只有一个能落盘，其余重新读同一个密钥
    writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    invalidateAuthCache();
    return record;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') {
      invalidateAuthCache();
      return readAuthRecord()!;
    }
    throw e;
  }
}

function persistAuthRecord(record: AuthRecord): void {
  const file = authKeyPath();
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  renameSync(tmp, file);
  invalidateAuthCache();
}

export function keysEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** 首次 START 展示后，用户确认已复制保存：把 claimedAt 落盘。 */
export function claimAuthKey(candidate: string): ClaimResult {
  const record = ensureAuthRecord();
  if (!keysEqual(candidate, record.key)) return 'invalid-key';
  if (record.claimedAt !== null) return 'already-claimed';
  persistAuthRecord({ ...record, claimedAt: new Date().toISOString() });
  return 'claimed';
}
