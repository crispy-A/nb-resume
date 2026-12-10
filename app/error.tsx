'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/ui/icon';
import s from './status.module.css';

/** 路由级错误边界：渲染或数据读取抛错时显示，retry() 会重新请求并渲染这一段 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = typeof error === 'object' && error !== null && 'digest' in error ? String(error.digest) : null;
  return (
    <main className={s.page}>
      <div className={s.card} role="alert">
        <span className={s.icon}><Icon name="alert" size={34} /></span>
        <h1 className={s.title}>页面出了点问题</h1>
        <p className={s.text}>
          可能是数据暂时读不到，或者遇到了一个 bug。先试试重试；如果反复出现，下面的编号能帮你在服务端日志里定位原因。
        </p>
        {digest && <code className={s.digest}>{digest}</code>}
        <div className={s.actions}>
          <button type="button" className={s.primary} onClick={() => retry()}>重试</button>
          <Link className={s.secondary} href="/">返回首页</Link>
        </div>
      </div>
    </main>
  );
}
