import Link from 'next/link';
import s from './status.module.css';

/** 全站 404：没匹配到的路由，以及调用 notFound() 的页面 */
export default function NotFound() {
  return (
    <main className={s.page}>
      <div className={s.card}>
        <div className={s.code}>404</div>
        <h1 className={s.title}>页面不存在</h1>
        <p className={s.text}>链接可能写错了，或者这个页面已经被移走。</p>
        <div className={s.actions}>
          <Link className={s.primary} href="/">返回首页</Link>
        </div>
      </div>
    </main>
  );
}
