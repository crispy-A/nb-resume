import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { setSessionCookie } from '@/lib/auth/cookie';
import { claimAuthKey } from '@/lib/auth/key-store';

const BodySchema = z.object({ key: z.string().min(1).max(200) });

/**
 * 首次 START：用户确认已经把密钥复制保存后调用。
 * 只有第一份密钥（claimedAt === null）可领取；成功后设为已领取并直接下发会话 cookie。
 */
export async function POST(req: NextRequest) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const result = claimAuthKey(parsed.data.key);
  if (result === 'invalid-key') {
    return NextResponse.json({ error: 'BAD_KEY', message: '密钥不正确' }, { status: 401 });
  }
  if (result === 'already-claimed') {
    return NextResponse.json({ error: 'ALREADY_CLAIMED', message: '密钥已经确认保存过，请输入密钥进入' }, { status: 409 });
  }

  const response = NextResponse.json({ ok: true });
  if (!setSessionCookie(response, req)) {
    return NextResponse.json({ error: 'AUTH_UNAVAILABLE', message: '管理密钥尚未就绪，请重启服务后再试' }, { status: 503 });
  }
  return response;
}
