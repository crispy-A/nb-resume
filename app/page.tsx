import Link from 'next/link';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { listPublished } from '@/lib/resume/repo';
import { toBlocks } from '@/lib/resume/render';
import { InkIcon } from '@/components/ui/ink-icon';
import { HomeStage } from './home-stage';
import s from './home.module.css';

/**
 * 站点首页（公开，不需要登录）
 * --------------------------
 * - 只有一份已发布的简历：直接跳到它——个人域名打开就是简历，这也是最常见的部署形态
 * - 多份：索引页，访客自己挑（视觉与 /admin 同为「巨构档案库」主题）
 * - 一份都没发布：空状态 + 后台入口（站点主人第一次部署时走这条路）
 */
export default function HomePage() {
  return (
    <HomeStage>
      <header className={s.header}>
        <div className={s.masthead}>
          <p className={s.kicker}>MEGASTRUCTURE ARCHIVE · 巨构档案库</p>
          <h1 className={s.logo} data-text="RESUMATE">
            <Link href="/" className={s.logoLink}>Resu<em>mate</em></Link>
          </h1>
          <p className={s.tagline}>
            <span>公开简历索引</span>
            <span className={s.sep} aria-hidden="true" />
            <span>浏览并打开一份简历</span>
          </p>
        </div>
        <Link href="/admin" className={s.adminLink}>管理后台</Link>
      </header>
      <div className={s.rule} aria-hidden="true" />
      <Suspense fallback={<div className={s.status}>LOADING ARCHIVE · 加载中…</div>}>
        <PublicIndex />
      </Suspense>
    </HomeStage>
  );
}

async function PublicIndex() {
  const published = await listPublished();
  // redirect() 必须在请求期组件里调用；它会中断渲染并让浏览器跳转
  if (published.length === 1) redirect(`/r/${published[0].slug}`);
  if (published.length === 0) {
    return (
      <div className={s.emptyPanel}>
        <p className={s.emptyKicker}>ARCHIVE EMPTY · 000 FILES</p>
        <p className={s.emptyTitle}>这里还没有发布的简历</p>
        <p className={s.emptyHint}>
          站点主人请先进入后台新建并发布；发布后这个地址就是你的简历。
        </p>
        <Link className={s.emptyCta} href="/admin">进入后台 →</Link>
      </div>
    );
  }

  // 走马灯只放氛围文案；统计固定在列表标题右侧，不跟着滚动
  const ticker = ['RESUMATE ARCHIVE', 'PUBLIC CATALOGUE', 'SCALE 1:2000', 'SECTOR 07', 'STRUCTURE ONLINE', 'ARC-07 / TUBE 04', 'GRID 24×24'];

  return (
    <>
      <div className={s.ticker} aria-hidden="true">
        <div className={s.tickerTrack}>
          {[0, 1].map((k) => (
            <div key={k} className={s.tickerGroup}>
              {ticker.map((t, i) => (
                <span key={i} className={s.tickerItem}><i />{t}</span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <section className={s.dossier} aria-label="已发布的简历">
        <div className={s.listHead}>
          <h2 className={s.listTitle}><b>档案</b>RECORDS</h2>
          <span className={s.listCount}>
            <span className={s.countFiles}>{String(published.length).padStart(2, '0')} FILES</span>
            <span className={s.countItem}><i />ONLINE</span>
          </span>
        </div>

        <ul className={s.grid}>
          {published.map((r, i) => {
            const basics = toBlocks(r.content).find((b) => b.kind === 'basics');
            const name = basics?.kind === 'basics' && basics.name ? basics.name : r.title;
            const headline = basics?.kind === 'basics' ? basics.headline : '';
            return (
              <li key={r.id}>
                <Link className={s.card} href={`/r/${r.slug}`} data-tilt>
                  <span className={s.cardTop}>
                    <span className={s.sector}>S-{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.state}><i className={s.lamp} aria-hidden="true" />PUBLIC</span>
                  </span>
                  <span className={s.cardTitle}>{name}</span>
                  <span className={s.cardMeta}>{headline || r.title}</span>
                  <span className={s.cardFoot}>
                    <span className={s.slug}>/r/{r.slug}</span>
                    <span className={s.cardCta}><InkIcon name="eye" size={13} />查看简历</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <p className={s.footer}>
        <span>由 ResuMate 提供支持</span>
        <span>PUBLIC INDEX · SECTOR 07</span>
      </p>
    </>
  );
}
