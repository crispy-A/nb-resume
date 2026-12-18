'use client';

import { useState } from 'react';
import c from './checkup.module.css';
import { Icon } from '@/components/ui/icon';
import type { CheckIssue, CheckLevel, CheckupReport } from '@/lib/resume/checkup';

/** 质量等级用文字符号 + 颜色双通道表达（文档 7.3：不依赖颜色） */
const GLYPH: Record<CheckLevel, string> = { pass: '✓', warn: '!', fail: '×', info: '○' };
/** 问题多时先显示前几条，其余「查看全部」展开（文档 7.1） */
const VISIBLE_LIMIT = 5;

function Glyph({ level }: { level: CheckLevel }) {
  return (
    <span className={c.glyph} data-level={level} aria-hidden="true">
      {GLYPH[level]}
    </span>
  );
}

interface CheckupPanelProps {
  report: CheckupReport;
  onLocate: (issue: CheckIssue) => void;
}

/**
 * 简历体检面板（左侧栏「体检」标签）
 * - 上半部分：各检查项的汇总行（身份信息 / 联系方式 / 经历 / 要点质量 / 空白条目 / 链接检查 / 公开可见性）
 * - 下半部分：可执行的问题列表，每条都能定位到对应模块、条目、要点或字段
 */
export function CheckupPanel({ report, onLocate }: CheckupPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const issues = report.issues;
  const visible = showAll ? issues : issues.slice(0, VISIBLE_LIMIT);

  return (
    <section className={c.panel} data-checkup aria-label="简历体检">
      <header className={c.head}>
        <h2 className={c.title}>简历体检</h2>
        <span className={c.summary} data-level={report.summary.level} data-checkup-summary={report.summary.level}>
          <Glyph level={report.summary.level} />
          {report.summary.text}
        </span>
      </header>

      <ul className={c.rows}>
        {report.sections.map((sec) => (
          <li key={sec.key} className={c.row} data-section={sec.key} data-level={sec.level}>
            <span className={c.rowLabel}>{sec.label}</span>
            <span className={c.rowStatus} data-level={sec.level}>
              <Glyph level={sec.level} />
              <span>{sec.statusText}</span>
            </span>
          </li>
        ))}
      </ul>

      {issues.length === 0 ? (
        <p className={c.empty}>
          <Glyph level="pass" />
          <span>没有需要处理的问题，可以发布了。</span>
        </p>
      ) : (
        <div className={c.issuesBlock}>
          <div className={c.issuesHead}>
            <span>待处理</span>
            <span className={c.issuesCount} data-checkup-issues-count>{issues.length}</span>
          </div>
          <ul className={c.issues} data-checkup-issues>
            {visible.map((issue) => (
              <li key={issue.id} className={c.issue} data-issue={issue.code} data-level={issue.level}>
                <div className={c.issueTitle}>
                  <Glyph level={issue.level} />
                  <span>{issue.title}</span>
                </div>
                <p className={c.issueDetail}>{issue.detail}</p>
                {issue.target.kind !== 'none' && (
                  <button
                    type="button"
                    className={c.locateBtn}
                    data-locate={issue.code}
                    onClick={() => onLocate(issue)}
                    aria-label={`${issue.actionLabel}：${issue.title}`}
                  >
                    <Icon name="arrowRight" size={13} />
                    {issue.actionLabel}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {issues.length > VISIBLE_LIMIT && (
            <button type="button" className={c.moreBtn} onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
              {showAll ? '收起' : `查看全部 ${issues.length} 个问题`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
