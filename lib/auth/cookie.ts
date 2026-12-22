import type { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, SESSION_TTL_MS, createSessionToken } from './session';

/** 登录 / 首次领取密钥成功后设置会话 Cookie（属性与改造前一致） */
export function setSessionCookie(response: NextResponse, request: NextRequest): boolean {
  const token = createSessionToken();
  if (!token) return false;
  response.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'strict',
    // 反向代理做 TLS 终止时带上 Secure；纯 HTTP（本机 / 内网）不能带，否则浏览器会丢弃这个 cookie
    secure: (request.headers.get('x-forwarded-proto') ?? '').split(',')[0].trim() === 'https',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
  return true;
}
