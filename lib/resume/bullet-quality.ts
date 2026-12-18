/**
 * 要点质量规则（按语言策略组织，文档 7.4）
 * -----------------------------------------
 * 中文动词 / 数字正则只属于 zh-CN 策略：以后做中英双语时新增 en-US 策略即可，
 * 不要把语言相关的正则或提示文案写进编辑器组件或 checkup 里。
 */

export type BulletIssueCode = 'weak-start' | 'no-verb' | 'no-metric' | 'too-long';

export interface BulletIssue {
  level: 'warn' | 'danger';
  code: BulletIssueCode;
  /** 简短标签，简历体检的问题标题用（如「缺少数字」） */
  short: string;
  /** 完整建议，字段级实时检测展示用 */
  text: string;
}

export interface BulletAnalysis {
  level: 'ok' | 'warn' | 'danger';
  label: string;
  issues: BulletIssue[];
}

export interface BulletQualityStrategy {
  id: string;
  /** 以弱动词开头（命中即 danger；group 1 用于提示具体词） */
  weakStart: RegExp;
  /** 以主导动作动词开头（未命中且非弱开头 → no-verb） */
  strongVerb: RegExp;
  /** 是否含量化信息（数字 / 百分比等） */
  hasMetric(text: string): boolean;
  /** 超过多少字符算太长 */
  maxLength: number;
  labels: { ok: string; warn: string; danger: string; empty: string };
  text: {
    weakStart(verb: string): string;
    noVerb: string;
    noMetric: string;
    tooLong(length: number, max: number): string;
  };
  short: {
    weakStart(verb: string): string;
    noVerb: string;
    noMetric: string;
    tooLong(max: number): string;
  };
}

export const ZH_BULLET_STRATEGY: BulletQualityStrategy = {
  id: 'zh-CN',
  weakStart: /^(协助|帮助|参与|配合|负责|支持|跟进|了解|熟悉|学习)/,
  strongVerb: /^(主导|推动|设计|实现|搭建|重构|优化|封装|建立|解决|交付|自研|落地|完成|编写|开发|创建|发起|改进|提升|缩短|减少|降低|提高|领导|管理|规划|制定|引入|迁移|排查|修复)/,
  hasMetric: (t) => /\d/.test(t),
  maxLength: 70,
  labels: { ok: '优', warn: '待改进', danger: '差', empty: '空' },
  text: {
    weakStart: (verb) => `以"${verb}"开头，建议换成主导动词：主导 / 推动 / 设计 / 实现`,
    noVerb: '开头不是动作动词，建议用"设计 / 实现 / 优化"等开头',
    noMetric: '没有数字，补充规模或结果，如"减少 38%""服务 5 个业务线"',
    tooLong: (len, max) => `超过 ${max} 字（当前 ${len}），扫读时容易丢失重点`,
  },
  short: {
    weakStart: (verb) => `以"${verb}"开头`,
    noVerb: '开头不是动作动词',
    noMetric: '缺少数字',
    tooLong: (max) => `超过 ${max} 字`,
  },
};

/** 英文要点策略：为双语预留，规则与提示都是英文（尚未在界面上暴露切换入口） */
export const EN_BULLET_STRATEGY: BulletQualityStrategy = {
  id: 'en-US',
  weakStart: /^(assisted|helped|participated|supported|involved|responsible for|worked on|contributed to)\b/i,
  strongVerb: /^(led|designed|built|implemented|shipped|launched|delivered|drove|created|developed|optimized|refactored|reduced|improved|increased|automated|migrated|fixed|architected|owned)\b/i,
  hasMetric: (t) => /\d/.test(t),
  maxLength: 160,
  labels: { ok: 'Strong', warn: 'Needs work', danger: 'Weak', empty: 'Empty' },
  text: {
    weakStart: (verb) => `Starts with "${verb}" — lead with an action verb (Led / Designed / Built)`,
    noVerb: 'Does not start with an action verb (Led / Designed / Built)',
    noMetric: 'No metric — add scale or outcome (e.g. "cut bundle size by 38%")',
    tooLong: (len, max) => `Longer than ${max} characters (currently ${len})`,
  },
  short: {
    weakStart: (verb) => `starts with "${verb}"`,
    noVerb: 'no action verb',
    noMetric: 'no metric',
    tooLong: (max) => `over ${max} chars`,
  },
};

export const DEFAULT_BULLET_STRATEGY = ZH_BULLET_STRATEGY;

/** 分析一条要点；不传策略时用中文规则（与旧行为一致） */
export function analyzeBullet(text: string, strategy: BulletQualityStrategy = DEFAULT_BULLET_STRATEGY): BulletAnalysis {
  const t = text.trim();
  const issues: BulletIssue[] = [];
  if (!t) return { level: 'warn', label: strategy.labels.empty, issues };
  const weak = strategy.weakStart.exec(t);
  if (weak) {
    issues.push({ level: 'danger', code: 'weak-start', short: strategy.short.weakStart(weak[1]), text: strategy.text.weakStart(weak[1]) });
  } else if (!strategy.strongVerb.test(t)) {
    issues.push({ level: 'warn', code: 'no-verb', short: strategy.short.noVerb, text: strategy.text.noVerb });
  }
  if (!strategy.hasMetric(t)) {
    issues.push({ level: 'warn', code: 'no-metric', short: strategy.short.noMetric, text: strategy.text.noMetric });
  }
  if (t.length > strategy.maxLength) {
    issues.push({ level: 'warn', code: 'too-long', short: strategy.short.tooLong(strategy.maxLength), text: strategy.text.tooLong(t.length, strategy.maxLength) });
  }
  const level = issues.some((i) => i.level === 'danger') ? 'danger' : issues.length ? 'warn' : 'ok';
  return { level, label: strategy.labels[level], issues };
}
