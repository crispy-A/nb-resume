import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkKey, createSessionToken, verifySessionToken } from '../lib/auth/session';
import { authKeyPath, claimAuthKey, ensureAuthRecord, readAuthRecord } from '../lib/auth/key-store';
import { createThrottle } from '../lib/auth/throttle';

// 每个测试用独立的临时密钥文件，绝不读写项目真实 data/auth-key.json
const env = process.env as Record<string, string | undefined>;
const savedKeyPath = env.AUTH_KEY_PATH;
let dir = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'resumate-auth-'));
  env.AUTH_KEY_PATH = join(dir, 'auth-key.json');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  if (savedKeyPath === undefined) delete env.AUTH_KEY_PATH;
  else env.AUTH_KEY_PATH = savedKeyPath;
});

test('启动生成唯一密钥并持久化：只生成一次，重启沿用；未领取前可领取一次', () => {
  assert.equal(readAuthRecord(), null, '首次启动前没有密钥');
  const first = ensureAuthRecord();
  assert.match(first.key, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(first.claimedAt, null);
  assert.equal(existsSync(authKeyPath()), true);
  assert.deepEqual(readAuthRecord(), first);
  assert.deepEqual(ensureAuthRecord(), first, '再次 ensure 不换密钥，重启沿用');
  assert.equal(claimAuthKey('wrong'), 'invalid-key');
  assert.equal(claimAuthKey(first.key), 'claimed');
  assert.notEqual(readAuthRecord()!.claimedAt, null);
  assert.equal(claimAuthKey(first.key), 'already-claimed', '只能领取一次');
  assert.equal(ensureAuthRecord().key, first.key, '领取不会更换密钥');
});

test('删除密钥文件后重启会生成新的唯一密钥（用于重置）', () => {
  const first = ensureAuthRecord();
  rmSync(authKeyPath());
  const second = ensureAuthRecord();
  assert.notEqual(second.key, first.key);
  assert.equal(second.claimedAt, null);
});

test('会话令牌：签名有效、过期即失效、换密钥后全部失效', () => {
  assert.equal(createSessionToken(), null, '没有密钥记录时不签发令牌');
  assert.equal(verifySessionToken('anything'), false);
  assert.equal(checkKey('anything'), false);

  const { key } = ensureAuthRecord();
  const t0 = 1_700_000_000_000;
  const token = createSessionToken(t0)!;
  assert.ok(token);
  assert.equal(verifySessionToken(token, t0 + 1000), true);
  assert.equal(verifySessionToken(token, t0 + 7 * 24 * 3600 * 1000 - 1), true, '到期前最后一毫秒仍有效');
  assert.equal(verifySessionToken(token, t0 + 7 * 24 * 3600 * 1000), false, '到期即失效');
  assert.equal(verifySessionToken(`${t0 + 1e13}.${token.split('.')[1]}`), false, '篡改过期时间会被签名拦下');
  assert.equal(verifySessionToken(token.slice(0, -2) + 'xx'), false, '篡改签名');
  assert.equal(verifySessionToken('garbage'), false);
  assert.equal(verifySessionToken(undefined), false);

  rmSync(authKeyPath());
  ensureAuthRecord();
  assert.equal(verifySessionToken(token, t0 + 1000), false, '换密钥后旧会话全部失效');
  assert.equal(checkKey(key), false, '旧密钥不再可用');
});

test('密钥校验：常量时间比较的正确性', () => {
  const { key } = ensureAuthRecord();
  assert.equal(checkKey(key), true);
  assert.equal(checkKey(`${key}!`), false);
  assert.equal(checkKey(key.slice(0, -1)), false);
  assert.equal(checkKey(''), false);
});

test('登录限速：窗口内失败达上限后拦截，窗口滑过后恢复', () => {
  const throttle = createThrottle(3, 60_000);
  const now = 0;
  assert.equal(throttle.check('a', now).blocked, false);
  throttle.fail('a', now); throttle.fail('a', 10); throttle.fail('a', 20);
  assert.equal(throttle.check('a', 30).blocked, true);
  assert.equal(throttle.check('a', 30).retryAfterSec, 60);
  assert.equal(throttle.check('b', 30).blocked, false, '别的来源不受影响');
  assert.equal(throttle.check('a', 60_000).blocked, false, '窗口滑过后恢复');
  throttle.fail('a', 70_000); throttle.fail('a', 70_500);
  assert.equal(throttle.check('a', 70_600).blocked, false, '新窗口重新计数');
  throttle.reset('a');
  assert.equal(throttle.check('a', 70_700).blocked, false);
});
