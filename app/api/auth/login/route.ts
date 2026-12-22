import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { setSessionCookie } from '@/lib/auth/cookie';
import { ensureAuthRecord } from '@/lib/auth/key-store';
import { checkKey } from '@/lib/auth/session';
import { createThrottle, type Throttle } from '@/lib/auth/throttle';

const BodySchema = z.object({ key: z.string().min(1).max(200) });

/**
 * 登录限速：按来源 IP 一个桶（10 次 / 15 分钟），再加一个全局桶兜底（50 次 / 15 分钟）——
 * 直连部署时 x-forwarded-for 可以伪造，全局桶保证换着 IP 也刷不动。
 * 开发模式下 HMR 会重复加载模块，挂到 globalThis 上避免计数被重置。
 */
const globalForThrottle = globalThis as unknown as { __resumateLoginThrottle?: { byIp: Throttle; global: Throttle } };
const throttles = (globalForThrottle.__resumateLoginThrottle ??= { byIp: createThrottle(10), global: createThrottle(50) });

/** POST /api/auth/login { key } → 校验管理密钥并设置会话 cookie */
export async function POST(req: NextRequest) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  }

  // 保证密钥记录存在（正常由启动钩子生成；万一缺失也让 START 流程能恢复）
  ensureAuthRecord();

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
  const [ipState, globalState] = [throttles.byIp.check(ip), throttles.global.check('all')];
  const blocked = ipState.blocked ? ipState : globalState.blocked ? globalState : null;
  if (blocked) {
    return NextResponse.json(
      { error: 'TOO_MANY_ATTEMPTS', message: `尝试次数过多，请 ${Math.max(1, Math.ceil(blocked.retryAfterSec / 60))} 分钟后再试` },
      { status: 429, headers: { 'Retry-After': String(blocked.retryAfterSec) } },
    );
  }

  if (!checkKey(parsed.data.key)) {
    throttles.byIp.fail(ip);
    throttles.global.fail('all');
    return NextResponse.json({ error: 'BAD_KEY', message: '密钥不正确' }, { status: 401 });
  }
  throttles.byIp.reset(ip);
  throttles.global.reset('all');

  const response = NextResponse.json({ ok: true });
  if (!setSessionCookie(response, req)) {
    return NextResponse.json({ error: 'AUTH_UNAVAILABLE', message: '管理密钥尚未就绪，请重启服务后再试' }, { status: 503 });
  }
  return response;
}
