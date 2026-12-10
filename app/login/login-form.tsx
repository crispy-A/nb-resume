'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/ui/icon';
import s from './login.module.css';

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (res.ok) {
        router.replace(next);
        router.refresh();
        return;
      }
      setError(body?.message ?? (res.status === 401 ? '口令不正确' : `登录失败（${res.status}）`));
    } catch {
      setError('网络错误，请重试');
    }
    setPending(false);
  };

  return (
    <form className={s.card} onSubmit={submit} noValidate>
      <h1 className={s.logo}>Resu<em>mate</em></h1>
      <p className={s.lead}>输入管理口令进入后台</p>
      <label className={s.label} htmlFor="password">管理口令</label>
      <input
        id="password"
        className={s.input}
        type="password"
        autoComplete="current-password"
        autoFocus
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'login-error' : undefined}
      />
      {error && (
        <p id="login-error" className={s.error} role="alert">
          <Icon name="alert" size={13} />
          {error}
        </p>
      )}
      <button type="submit" className={s.submit} disabled={pending || !password}>
        {pending ? '登录中…' : '登录'}
      </button>
    </form>
  );
}

/** 生产环境没配 ADMIN_PASSWORD：后台处于锁定状态，给出配置指引而不是一个永远失败的表单 */
export function NotConfigured() {
  return (
    <div className={s.card}>
      <h1 className={s.logo}>Resu<em>mate</em></h1>
      <p className={s.lead}>后台尚未配置管理口令</p>
      <p className={s.text}>
        为了避免任何人都能修改简历，生产环境在未设置口令时会拒绝所有后台访问。
        请在启动服务时设置环境变量后重启：
      </p>
      <pre className={s.code}>ADMIN_PASSWORD=你的口令</pre>
      <p className={s.text}>Docker 部署可在 <code>docker-compose.yml</code> 的 <code>environment</code> 或 <code>.env</code> 中设置。</p>
    </div>
  );
}
