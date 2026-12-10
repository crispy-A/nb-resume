import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, isAuthRequired, verifySessionToken } from '@/lib/auth/session';

/**
 * 后台访问控制（乐观检查）
 * ------------------------
 * 保护范围：后台首页 `/`、编辑器 `/edit/*`、全部接口 `/api/*`。
 * 公开的内容页 `/r/*`、登录页和下面这几个接口不经过校验。
 *
 * 这里只看签名 cookie 是否有效，不做数据访问；真正的鉴权边界在各 Route Handler 和
 * 页面里（lib/auth/guard.ts），即使 matcher 配错也不会把数据暴露出去。
 */

/** 不需要登录态的接口 */
const PUBLIC_API = new Set(['/api/auth/login', '/api/auth/logout', '/api/health']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * 改写类请求的 Origin 必须与浏览器访问时用的主机名一致。
 * 比对的是请求头里的 Host / X-Forwarded-Host，而不是 request.nextUrl——
 * standalone / next start 下 nextUrl 会被归一成 localhost:<port>，拿它比对会把
 * 用 127.0.0.1 或自定义域名访问的合法请求误判成跨站。
 */
function isSameOrigin(origin: string, request: NextRequest): boolean {
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const hosts = [request.headers.get('host'), request.headers.get('x-forwarded-host')]
    .flatMap((value) => (value ? value.split(',') : []))
    .map((host) => host.trim().toLowerCase());
  return hosts.includes(originHost);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_API.has(pathname)) return NextResponse.next();

  const isProtectedPage = pathname === '/' || pathname.startsWith('/edit/');
  const isApi = pathname.startsWith('/api/');
  if (!isProtectedPage && !isApi) return NextResponse.next();

  // CSRF 双保险：会话 cookie 是 SameSite=Strict，跨站请求本来就带不上；
  // 这里再要求改写类请求的 Origin 与当前站点一致
  if (isApi && !SAFE_METHODS.has(request.method)) {
    const origin = request.headers.get('origin');
    if (origin && !isSameOrigin(origin, request)) {
      return NextResponse.json({ error: 'FORBIDDEN', message: '跨站请求被拒绝' }, { status: 403 });
    }
  }

  if (!isAuthRequired()) return NextResponse.next();
  if (verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  if (isApi) {
    return NextResponse.json({ error: 'UNAUTHORIZED', message: '未登录或登录已过期，请重新登录' }, { status: 401 });
  }
  const next = pathname + request.nextUrl.search;
  return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, request.nextUrl));
}

export const config = {
  // `/:path?` 只是为了命中根路径；其余单段路径在函数里直接放行
  matcher: ['/:path?', '/edit/:path*', '/api/:path*'],
};
