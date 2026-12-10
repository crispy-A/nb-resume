import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkPassword, createSessionToken, isAuthRequired, verifySessionToken } from '../lib/auth/session';
import { createThrottle } from '../lib/auth/throttle';

// Next 的类型声明把 NODE_ENV 标成只读；测试里需要来回切换，经这个视图读写
const env = process.env as Record<string, string | undefined>;
const saved = { password: env.ADMIN_PASSWORD, nodeEnv: env.NODE_ENV };
afterEach(() => {
  if (saved.password === undefined) delete env.ADMIN_PASSWORD;
  else env.ADMIN_PASSWORD = saved.password;
  if (saved.nodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = saved.nodeEnv;
});

test('会话令牌：签名有效、过期即失效、改口令即全部失效', () => {
  env.ADMIN_PASSWORD = 'correct horse';
  const t0 = 1_700_000_000_000;
  const token = createSessionToken(t0)!;
  assert.ok(token, '配置了口令就能签发');
  assert.equal(verifySessionToken(token, t0 + 1000), true);
  assert.equal(verifySessionToken(token, t0 + 7 * 24 * 3600 * 1000 - 1), true, '到期前最后一毫秒仍有效');
  assert.equal(verifySessionToken(token, t0 + 7 * 24 * 3600 * 1000), false, '到期即失效');
  assert.equal(verifySessionToken(`${t0 + 1e13}.${token.split('.')[1]}`), false, '篡改过期时间会被签名拦下');
  assert.equal(verifySessionToken(token.slice(0, -2) + 'xx'), false, '篡改签名');
  assert.equal(verifySessionToken('garbage'), false);
  assert.equal(verifySessionToken(undefined), false);
  env.ADMIN_PASSWORD = 'changed';
  assert.equal(verifySessionToken(token, t0 + 1000), false, '换口令后旧会话全部失效');
});

test('口令校验：常量时间比较的正确性，以及未配置时的行为', () => {
  env.ADMIN_PASSWORD = 's3cret';
  assert.equal(checkPassword('s3cret'), true);
  assert.equal(checkPassword('s3creT'), false);
  assert.equal(checkPassword(''), false);
  delete env.ADMIN_PASSWORD;
  env.NODE_ENV = 'development';
  assert.equal(isAuthRequired(), false, '开发环境未配置口令 → 免登录');
  assert.equal(createSessionToken(), null, '免登录时不签发令牌');
  assert.equal(checkPassword('anything'), true);
});

test('生产环境未配置口令：失败即关闭', () => {
  delete env.ADMIN_PASSWORD;
  env.NODE_ENV = 'production';
  assert.equal(isAuthRequired(), true);
  assert.equal(createSessionToken(), null);
  assert.equal(verifySessionToken('anything'), false, '任何人都没有有效的登录态');
  assert.equal(checkPassword('anything'), false);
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
