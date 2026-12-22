'use client';

import { useEffect } from 'react';
import s from './campus-showcase.module.css';
import { PaginatedSheet } from '@/components/resume/paginated-sheet';
import { Icon } from '@/components/ui/icon';
import { toBlocks } from '@/lib/resume/render';
import type { Resume } from '@/lib/resume/schema';
import { typographyCssVars } from '@/lib/resume/typography';

/**
 * 校招蓝（classic）的只读展示页。
 * 与纸面 / PDF 保持一致：同一份 PaginatedSheet、同一套校招蓝版式，不做主题换肤。
 * 其它版式仍走原来的主题化 Showcase。
 */
export function CampusShowcase({ resume }: { resume: Resume }) {
  useEffect(() => {
    document.documentElement.dataset.theme = 'editorial';
  }, []);
  const blocks = toBlocks(resume.content);
  const basics = blocks.find((b) => b.kind === 'basics');
  const name = basics?.kind === 'basics' ? basics.name : '';
  return (
    <div
      className={s.page}
      data-theme="editorial"
      data-layout={resume.layout}
      data-campus-showcase
      style={typographyCssVars(resume.typography)}
    >
      <header className={s.bar}>
        <div className={s.barInner}>
          <a className={s.back} href={`/edit/${resume.id}`} aria-label="返回编辑简历">
            <Icon name="arrowLeft" size={15} />
            <span>编辑简历</span>
          </a>
          <div className={s.brand}>
            <i className={s.dot} aria-hidden="true" />
            校招蓝 · 在线简历
          </div>
          <a className={s.download} href={`/r/${resume.slug}/resume.pdf`}>
            <Icon name="download" size={15} />
            <span>下载 PDF</span>
          </a>
        </div>
      </header>
      <main className={s.main}>
        <h1 className={s.srOnly}>{name || '简历'} · 校招蓝</h1>
        <div className={s.frame}>
          <PaginatedSheet content={resume.content} layout={resume.layout} typography={resume.typography} />
        </div>
        <p className={s.hint}>下载的 PDF 与上面的纸面预览共用同一套校招蓝排版；需要修改内容或版式请返回编辑器。</p>
      </main>
    </div>
  );
}
