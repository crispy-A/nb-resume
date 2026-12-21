import Link from 'next/link';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { listPublished } from '@/lib/resume/repo';
import { toBlocks } from '@/lib/resume/render';
import { GlassBrand } from '@/components/glass/brand';
import { Icon } from '@/components/ui/icon';
import g from '@/components/glass/glass.module.css';
import { HomeStage } from './home-stage';
import s from './home.module.css';

/**
 * 站点首页（公开，不需要登录）
 * --------------------------
 * - 只有一份已发布的简历：直接跳到它——个人域名打开就是简历，这也是最常见的部署形态
 * - 多份：索引页，访客自己挑（视觉与 /admin 同为「流光玻璃」主题）
 * - 一份都没发布：空状态 + 后台入口（站点主人第一次部署时走这条路）
 */
export default function HomePage() {
  return (
    <HomeStage>
      <header className={g.nav}>
        <GlassBrand tag="PUBLIC INDEX" />
        <div className={s.navEnd}>
          <span className={s.navNote}>
            <i className={s.navNoteDot} aria-hidden="true" />
            公开访问
          </span>
          <Link href="/admin" className={s.adminLink}>
            管理后台
            <Icon name="arrowRight" size={15} />
          </Link>
        </div>
      </header>

      <section className={s.hero} aria-labelledby="home-title">
        <div className={s.heroCopy}>
          <p className={g.eyebrow}>
            <span className={g.eyebrowDot} aria-hidden="true" />
            PUBLIC RESUME INDEX
          </p>
          <h1 id="home-title" className={s.title}>
            公开简历<span className={s.titleAccent}>索引</span>
          </h1>
          <p className={s.tagline}>浏览并打开一份简历，看见每一份认真书写的履历。</p>
        </div>

        {/* 纯装饰：几张叠放的磨砂玻璃「简历卡」，让玻璃材质在首屏就被看见 */}
        <div className={s.heroArt} aria-hidden="true">
          <span className={s.heroGlow} />
          <div className={`${s.sheet} ${s.sheetBack}`} />
          <div className={`${s.sheet} ${s.sheetMid}`}>
            <span className={s.sheetBar} style={{ width: '58%' }} />
            <span className={s.sheetBar} style={{ width: '82%' }} />
            <span className={s.sheetBar} style={{ width: '70%' }} />
          </div>
          <div className={`${s.sheet} ${s.sheetFront}`}>
            <div className={s.sheetHead}>
              <span className={s.sheetAvatar}>R</span>
              <span className={s.sheetId}>
                <i />
                <i />
              </span>
            </div>
            <span className={s.sheetBar} style={{ width: '94%' }} />
            <span className={s.sheetBar} style={{ width: '82%' }} />
            <span className={s.sheetBar} style={{ width: '88%' }} />
            <span className={s.sheetBar} style={{ width: '56%' }} />
            <span className={s.sheetChips}>
              <i />
              <i />
              <i />
            </span>
            <span className={s.sheetStatus}>
              <i />
              PUBLISHED · 已发布
            </span>
          </div>
          <span className={`${s.heroSpark} ${s.sparkA}`}>
            <Icon name="sparkle" size={16} />
          </span>
          <span className={`${s.heroSpark} ${s.sparkB}`}>
            <Icon name="sparkle" size={11} />
          </span>
          <span className={s.heroPill}>
            <i />
            OPEN TO WORK
          </span>
        </div>
      </section>

      <Suspense
        fallback={
          <div className={s.status}>
            <span className={s.statusDot} aria-hidden="true" />
            正在加载公开简历…
          </div>
        }
      >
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
        <span className={s.emptyIcon} aria-hidden="true">
          <Icon name="sparkle" size={26} />
        </span>
        <p className={s.emptyKicker}>NOTHING PUBLISHED YET · 尚无公开简历</p>
        <p className={s.emptyTitle}>这里还没有发布的简历</p>
        <p className={s.emptyHint}>
          站点主人请先进入后台新建并发布；发布后，这个地址就是你的简历。
        </p>
        <Link className={s.emptyCta} href="/admin">
          进入后台
          <Icon name="arrowRight" size={16} />
        </Link>
      </div>
    );
  }

  return (
    <>
      <section className={s.dossier} aria-label="已发布的简历">
        <div className={s.listHead}>
          <h2 className={s.listTitle}>
            <b>公开简历</b>
            <span className={s.listTitleEn}>PUBLIC RESUMES</span>
          </h2>
          <span className={s.listCount}>
            <span className={s.countFiles}>{String(published.length).padStart(2, '0')} 份公开</span>
            <span className={s.countItem}>
              <i />
              ONLINE
            </span>
          </span>
        </div>

        <ul className={s.grid}>
          {published.map((r, i) => {
            const basics = toBlocks(r.content).find((b) => b.kind === 'basics');
            const name = basics?.kind === 'basics' && basics.name ? basics.name : r.title;
            const headline = basics?.kind === 'basics' ? basics.headline : '';
            const initial = Array.from(name.trim())[0] ?? 'R';
            return (
              <li key={r.id}>
                <Link className={s.card} href={`/r/${r.slug}`}>
                  <span className={s.cardTop}>
                    <span className={s.sector}>NO. {String(i + 1).padStart(2, '0')}</span>
                    <span className={s.state}>
                      <i className={s.lamp} aria-hidden="true" />
                      PUBLIC
                    </span>
                  </span>

                  <span className={s.cardBody}>
                    <span className={s.monogram} aria-hidden="true">
                      {initial}
                    </span>
                    <span className={s.cardText}>
                      <span className={s.cardTitle}>{name}</span>
                      <span className={s.cardMeta}>{headline || r.title}</span>
                    </span>
                  </span>

                  <span className={s.cardFoot}>
                    <span className={s.slug}>/r/{r.slug}</span>
                    <span className={s.cardCta}>
                      <Icon name="eye" size={15} />
                      查看简历
                      <Icon name="arrowRight" size={14} />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <p className={s.footer}>
        <span>由 ResuMate 提供支持</span>
        <span>PUBLIC INDEX · RESUMATE</span>
      </p>
    </>
  );
}
