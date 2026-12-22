import { NextResponse, type NextRequest } from 'next/server';
import { BASE_PATH, withBase } from '@/lib/base-path';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth/session';

/**
 * 后台访问控制（乐观检查）
 * ------------------------
 * 保护范围：后台 `/admin`、编辑器 `/edit/*`、展示页 `/r/*`（含 PDF）、内部 PDF 模板 `/internal/*`、全部接口 `/api/*`。
 * 公开的只有首页 `/`（START 解锁入口）、健康检查与 START 解锁流程接口。
 *
 * 这里只看签名 cookie 是否有效，不做数据访问；真正的鉴权边界在各 Route Handler 和
 * 页面里（lib/auth/guard.ts），即使 matcher 配错也不会把数据暴露出去。
 */

/** 不需要管理会话的接口（START 解锁流程本身） */
const PUBLIC_API = new Set(['/api/auth/login', '/api/auth/logout', '/api/auth/start', '/api/auth/claim', '/api/health']);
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
  // 子路径部署时 nextUrl.pathname 可能带也可能不带 basePath（不同版本行为不同），这里统一归一化成应用内路径
  const rawPath = request.nextUrl.pathname;
  const pathname = BASE_PATH && (rawPath === BASE_PATH || rawPath.startsWith(`${BASE_PATH}/`))
    ? rawPath.slice(BASE_PATH.length) || '/'
    : rawPath;
  if (PUBLIC_API.has(pathname)) return NextResponse.next();

  const isProtectedPage = pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/edit/') || pathname.startsWith('/r/') || pathname.startsWith('/internal/');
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

  if (verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  if (isApi) {
    return NextResponse.json({ error: 'UNAUTHORIZED', message: '未登录或登录已过期，请重新登录' }, { status: 401 });
  }
  const next = pathname + request.nextUrl.search;
  return NextResponse.redirect(new URL(withBase(`/?start=1&next=${encodeURIComponent(next)}`), request.nextUrl));
}

export const config = {
  matcher: ['/admin/:path*', '/edit/:path*', '/api/:path*', '/r/:path*', '/internal/:path*'],
};
