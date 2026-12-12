import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, isAuthRequired, verifySessionToken } from '@/lib/auth/session';

/**
 * 后台访问控制（乐观检查）
 * ------------------------
 * 保护范围：后台 `/admin`、编辑器 `/edit/*`、全部接口 `/api/*`；另外把未登录访问的
 * 草稿预览 `/r/*?draft=1` 拦成 307。公开的首页 `/`、展示页 `/r/*`、登录页，
 * 以及下面这几个接口不经过校验。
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

  // 草稿预览（?draft=1）挂在公开路由上，但只有登录后能看。页面里的校验发生在流式渲染开始之后，
  // 访客拿到的会是 200 + 客户端跳转；在这里先拦一道，给出真正的 307，登录后还能跳回草稿页。
  // 这只是乐观拦截，页面里仍会再校验一次（lib/auth/guard.ts）。
  if (pathname.startsWith('/r/') && request.nextUrl.searchParams.get('draft') === '1' && isAuthRequired() && !verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) {
    const next = pathname + request.nextUrl.search;
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, request.nextUrl));
  }

  const isProtectedPage = pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/edit/');
  const isApi = pathname.startsWith('/api/');
  // 上传的图片是公开资源（展示页 / 打印页要能引用），只有 GET / HEAD 放行；上传接口本身仍需登录
  if (pathname.startsWith('/api/uploads/') && SAFE_METHODS.has(request.method)) return NextResponse.next();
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
  // /r/* 只为了给未登录的 ?draft=1 一个真正的 307；其余 /r/* 请求在函数里直接放行
  matcher: ['/admin/:path*', '/edit/:path*', '/api/:path*', '/r/:path*'],
};
