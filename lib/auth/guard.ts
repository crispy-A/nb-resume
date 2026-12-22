import { io } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { withBase } from '@/lib/base-path';
import { SESSION_COOKIE, verifySessionToken } from './session';

/**
 * 请求期鉴权（页面与 Route Handler 的"最后一道"校验）
 * ------------------------------------------------------
 * proxy.ts 只负责乐观拦截（未登录的页面跳转、接口回 401）；Next 文档明确要求
 * 每个 Route Handler / 页面在贴近数据的地方再校验一次，所以这里是真正的边界。
 * `cookies()` 是请求期 API：调用方必须位于 <Suspense> 之内（页面）或是路由处理器。
 */
export async function isAuthenticated(): Promise<boolean> {
  const store = await cookies();
  // 令牌有效期要和"现在"比较。开启 partialPrefetching 后，按会话预取的运行期预渲染里
  // cookies() 会真实返回、组件继续往下执行，随后的 Date.now() 必须用 io() 标成请求期，
  // 否则 Next 会报 "encountered the unstable value `Date.now()` while prerendering"
  await io();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

/** 页面用：未登录就跳到登录页（proxy 会带上回跳地址，这里是不带参数的兜底） */
export async function requireAdminPage(): Promise<void> {
  if (await isAuthenticated()) return;
  redirect(withBase('/?start=1'));
}

/** Route Handler 用：通过返回 null，否则返回可直接 return 的 401 响应 */
export async function requireAdminApi(): Promise<NextResponse | null> {
  if (await isAuthenticated()) return null;
  return NextResponse.json({ error: 'UNAUTHORIZED', message: '未登录或登录已过期，请重新登录' }, { status: 401 });
}
