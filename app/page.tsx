import Link from 'next/link';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { listPublished } from '@/lib/resume/repo';
import { toBlocks } from '@/lib/resume/render';
import s from './home.module.css';

/**
 * 站点首页（公开，不需要登录）
 * --------------------------
 * - 只有一份已发布的简历：直接跳到它——个人域名打开就是简历，这也是最常见的部署形态
 * - 多份：索引页，访客自己挑
 * - 一份都没发布：空状态 + 后台入口（站点主人第一次部署时走这条路）
 */
export default function HomePage() {
  return (
    <main className={s.page}>
      <header className={s.header}>
        <Link href="/" className={s.logo}>Resu<em>mate</em></Link>
        <Link href="/admin" className={s.adminLink}>管理</Link>
      </header>
      <Suspense fallback={<div className={s.status}>加载中…</div>}>
        <PublicIndex />
      </Suspense>
    </main>
  );
}

async function PublicIndex() {
  const published = await listPublished();
  // redirect() 必须在请求期组件里调用；它会中断渲染并让浏览器跳转
  if (published.length === 1) redirect(`/r/${published[0].slug}`);
  if (published.length === 0) {
    return (
      <div className={s.empty}>
        <p className={s.emptyTitle}>这里还没有发布的简历</p>
        <p className={s.emptyHint}>
          站点主人请先<a className={s.link} href="/admin">进入后台</a>新建并发布；发布后这个地址就是你的简历。
        </p>
      </div>
    );
  }
  return (
    <>
      <ul className={s.grid}>
        {published.map((r) => {
          const basics = toBlocks(r.content).find((b) => b.kind === 'basics');
          const name = basics?.kind === 'basics' && basics.name ? basics.name : r.title;
          const headline = basics?.kind === 'basics' ? basics.headline : '';
          return (
            <li key={r.id}>
              <Link className={s.card} href={`/r/${r.slug}`}>
                <span className={s.cardTitle}>{name}</span>
                <span className={s.cardMeta}>{headline || r.title}</span>
                <span className={s.cardCta}>查看简历 →</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className={s.footer}>由 ResuMate 提供支持</p>
    </>
  );
}
