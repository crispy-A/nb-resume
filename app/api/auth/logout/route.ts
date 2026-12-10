import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/auth/session';

/** POST /api/auth/logout → 清掉会话 cookie（无需已登录） */
export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete({ name: SESSION_COOKIE, path: '/' });
  return response;
}
