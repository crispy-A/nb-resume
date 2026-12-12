import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAdminPassword, isAuthRequired } from '@/lib/auth/session';
import { LoginForm, NotConfigured } from './login-form';
import s from './login.module.css';

export const metadata = { title: '登录' };

interface LoginProps {
  searchParams: Promise<{ next?: string }>;
}

export default function LoginPage({ searchParams }: LoginProps) {
  return (
    <main className={s.page}>
      <Suspense fallback={null}>
        <Gate params={searchParams} />
      </Suspense>
    </main>
  );
}

/** 只允许站内相对路径，防止 ?next=//evil.com 这类开放跳转；登录后默认回后台 */
function safeNext(next?: string): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : '/admin';
}

async function Gate({ params }: { params: Promise<{ next?: string }> }) {
  const { next } = await params;
  // 不需要登录（开发环境且未配置口令）时不该停在这个页面
  if (!isAuthRequired()) redirect(safeNext(next));
  return getAdminPassword() ? <LoginForm next={safeNext(next)} /> : <NotConfigured />;
}
