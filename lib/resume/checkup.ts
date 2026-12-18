/**
 * 简历体检（纯函数）
 * ------------------
 * 把已有的必填检查（missingRequired / isComplete）、要点质量（analyzeBullet）和
 * 发布状态组合成一份可执行的检查报告：每个问题都带「定位」目标（模块 / 条目 / 要点 / 字段），
 * 编辑器据此滚动、展开并聚焦到对应输入框。
 *
 * 质量等级（文档 7.3，文字 + 图标，不依赖颜色）：
 * - pass ✓ 通过 / warn ! 建议完善 / fail × 无法展示 / info ○ 尚未发布或未填写
 */
import { analyzeBullet, ZH_BULLET_STRATEGY, type BulletQualityStrategy } from './bullet-quality';
import { getBasics, hasContact, hasName } from './readiness';
import { isComplete, missingRequired, normalizeUrl, type Module, type ModuleType, type ResumeContent, type SubProject } from './schema';

export type CheckLevel = 'pass' | 'warn' | 'fail' | 'info';

/** 「定位」目标：编辑器据此切模块、展开条目 / 子项目并聚焦字段 */
export type CheckTarget =
  | { kind: 'module'; moduleId: string }
  | { kind: 'item'; moduleId: string; itemId: string }
  | { kind: 'bullet'; moduleId: string; itemId: string; subId: string; bulletIndex: number }
  | { kind: 'field'; moduleId: string; field: 'name' | 'email' | 'phone' | 'link' | 'avatar' }
  | { kind: 'publish' }
  | { kind: 'none' };

/** 一次定位请求：nonce 变化时目标模块的编辑器会重新挂载并展开到目标条目 */
export interface LocateRequest {
  nonce: number;
  target: CheckTarget;
}

export type CheckIssueCode =
  | 'missing-basics'
  | 'missing-name'
  | 'missing-contact'
  | 'incomplete-item'
  | 'bullet-weak-start'
  | 'bullet-no-verb'
  | 'bullet-no-metric'
  | 'bullet-too-long'
  | 'unsafe-link'
  | 'unpublished-changes';

export interface CheckIssue {
  /** 稳定 id（React key + 测试断言） */
  id: string;
  code: CheckIssueCode;
  section: string;
  level: 'fail' | 'warn';
  title: string;
  detail: string;
  actionLabel: string;
  target: CheckTarget;
}

export interface CheckSection {
  key: string;
  label: string;
  level: CheckLevel;
  /** 行尾状态文字（不含图标；图标由界面按 level 配：✓ ! × ○） */
  statusText: string;
  /** 该分组自己负责的可执行问题（矩阵行只做汇总，避免同一个问题出现两次） */
  issues: CheckIssue[];
}

export interface CheckupReport {
  sections: CheckSection[];
  /** 全部可执行问题：无法展示的在前，其次建议完善的；同级按分组顺序 */
  issues: CheckIssue[];
  summary: { level: 'pass' | 'warn' | 'fail'; text: string; fail: number; warn: number };
  bulletStats: { total: number; withoutMetric: number };
}

export interface CheckupOptions {
  published: boolean;
  hasUnpublishedChanges: boolean;
  /** 要点质量策略：默认中文；双语时按简历语言传入 */
  strategy?: BulletQualityStrategy;
}

/** 必填字段中文名：问题详情里说清楚到底缺什么 */
const FIELD_LABELS: Partial<Record<ModuleType, Record<string, string>>> = {
  basics: { name: '姓名' },
  education: { school: '学校' },
  experience: { org: '公司 / 组织' },
  projects: { name: '项目名称' },
  credentials: { title: '名称' },
  languages: { name: '语言' },
  portfolio: { title: '作品标题', imageUrl: '图片地址' },
  custom: { title: '标题' },
};

/** 有「一条一条」必填项的经历类模块，在面板里单独占一行 */
const HISTORY_MODULE_TYPES: ModuleType[] = ['experience', 'projects', 'education'];
/** 带要点（subprojects[].bullets）的模块 */
const BULLET_MODULE_TYPES: ModuleType[] = ['experience', 'projects'];

function requiredLabels(m: Module, item: unknown): string[] {
  return missingRequired(m.type, item).map((f) => FIELD_LABELS[m.type]?.[f] ?? f);
}

function itemDisplayName(item: unknown): string {
  const o = item as Record<string, unknown>;
  for (const key of ['org', 'name', 'school', 'title']) {
    const v = o[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

function truncate(s: string, max = 26): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

const LEVEL_RANK: Record<CheckIssue['level'], number> = { fail: 0, warn: 1 };

export function buildCheckup(content: ResumeContent, opts: CheckupOptions): CheckupReport {
  const strategy = opts.strategy ?? ZH_BULLET_STRATEGY;
  const sections: CheckSection[] = [];

  const basicsModule = content.modules.find((m) => m.type === 'basics');
  const basics = getBasics(content);

  /* ---- 身份信息 ---- */
  {
    const issues: CheckIssue[] = [];
    if (!basics) {
      issues.push({
        id: 'identity:missing-module',
        code: 'missing-basics',
        section: 'identity',
        level: 'fail',
        title: '缺少个人信息模块',
        detail: '简历需要包含个人信息模块（姓名、联系方式）。',
        actionLabel: '',
        target: { kind: 'none' },
      });
    } else if (!hasName(basics)) {
      issues.push({
        id: `identity:name:${basicsModule!.id}`,
        code: 'missing-name',
        section: 'identity',
        level: 'fail',
        title: '还没有填写姓名',
        detail: '展示页缺少最基本的身份信息，发布前会要求你确认。',
        actionLabel: '去填写',
        target: { kind: 'field', moduleId: basicsModule!.id, field: 'name' },
      });
    }
    sections.push({ key: 'identity', label: '身份信息', level: issues.length ? 'fail' : 'pass', statusText: issues.length ? '未填写' : '通过', issues });
  }

  /* ---- 联系方式 ---- */
  {
    const issues: CheckIssue[] = [];
    if (!basics) {
      sections.push({ key: 'contact', label: '联系方式', level: 'info', statusText: '未填写', issues });
    } else if (!hasContact(basics)) {
      issues.push({
        id: `contact:${basicsModule!.id}`,
        code: 'missing-contact',
        section: 'contact',
        level: 'warn',
        title: '还没有联系方式',
        detail: '至少填写邮箱、电话或一个社交链接，招聘方才能联系你。',
        actionLabel: '去填写',
        target: { kind: 'field', moduleId: basicsModule!.id, field: 'email' },
      });
      sections.push({ key: 'contact', label: '联系方式', level: 'warn', statusText: '建议完善', issues });
    } else {
      sections.push({ key: 'contact', label: '联系方式', level: 'pass', statusText: '通过', issues });
    }
  }

  /* ---- 经历类模块（工作 / 项目 / 教育） + 要点质量 ---- */
  const bulletIssues: CheckIssue[] = [];
  let bulletTotal = 0;
  let bulletWithoutMetric = 0;

  for (const type of HISTORY_MODULE_TYPES) {
    const m = content.modules.find((x) => x.type === type);
    if (!m || !Array.isArray(m.items)) continue;
    const items = m.items as { id: string }[];

    let incomplete = 0;
    let moduleBulletProblems = 0;

    if (m.visible) {
      items.forEach((item, idx) => {
        if (!isComplete(m.type, item)) {
          incomplete += 1;
          // 不会展示的条目不参与要点检查，避免同一个条目既报「未完成」又报一串要点问题
          return;
        }
        if (!BULLET_MODULE_TYPES.includes(m.type)) return;
        const itemName = itemDisplayName(item);
        const subs = ((item as unknown as { subprojects?: SubProject[] }).subprojects ?? []);
        subs.forEach((sp) => {
          const subName = (sp.name ?? '').trim();
          sp.bullets.forEach((text, bIdx) => {
            const t = (text ?? '').trim();
            if (!t) return;
            bulletTotal += 1;
            const analysis = analyzeBullet(t, strategy);
            if (analysis.issues.some((i) => i.code === 'no-metric')) bulletWithoutMetric += 1;
            if (analysis.level === 'ok') return;
            moduleBulletProblems += 1;
            const owner = itemName && subName
              ? `「${itemName} › ${subName}」`
              : itemName
                ? `「${itemName}」`
                : `${m.title}第 ${idx + 1} 条${subName ? `「${subName}」` : ''}`;
            const first = analysis.issues[0];
            bulletIssues.push({
              id: `bullet:${m.id}:${item.id}:${sp.id}:${bIdx}`,
              code: `bullet-${first.code}` as CheckIssueCode,
              section: 'bullets',
              level: 'warn',
              title: `${owner}第 ${bIdx + 1} 条要点：${analysis.issues.map((i) => i.short).join('、')}`,
              detail: `${analysis.issues.map((i) => i.text).join('；')}。`,
              actionLabel: '定位到这条要点',
              target: { kind: 'bullet', moduleId: m.id, itemId: item.id, subId: sp.id, bulletIndex: bIdx },
            });
          });
        });
      });
    }

    let level: CheckLevel;
    let statusText: string;
    if (!m.visible) {
      level = 'info';
      statusText = '已隐藏';
    } else if (incomplete > 0) {
      level = 'fail';
      statusText = `${incomplete} 项未完成`;
    } else if (moduleBulletProblems > 0) {
      level = 'warn';
      statusText = `${moduleBulletProblems} 项待优化`;
    } else if (items.length === 0) {
      level = 'info';
      statusText = '未填写';
    } else {
      level = 'pass';
      statusText = '通过';
    }
    // 行本体只放汇总；具体的未完成问题在「空白条目」、要点问题在「要点质量」，保证每个问题只出现一次
    sections.push({ key: `module-${m.type}`, label: m.title, level, statusText, issues: [] });
  }

  /* ---- 要点质量 ---- */
  {
    let level: CheckLevel;
    let statusText: string;
    if (bulletTotal === 0) {
      level = 'info';
      statusText = '暂无要点';
    } else if (bulletWithoutMetric > 0) {
      level = 'warn';
      statusText = `${bulletWithoutMetric} / ${bulletTotal} 条缺少数字`;
    } else if (bulletIssues.length > 0) {
      level = 'warn';
      statusText = `${bulletIssues.length} 条待优化`;
    } else {
      level = 'pass';
      statusText = '通过';
    }
    sections.push({ key: 'bullets', label: '要点质量', level, statusText, issues: bulletIssues });
  }

  /* ---- 空白条目（所有可见列表模块里必填为空的条目；basics 由「身份信息」负责） ---- */
  {
    const issues: CheckIssue[] = [];
    for (const m of content.modules) {
      if (!m.visible || !Array.isArray(m.items)) continue;
      (m.items as { id: string }[]).forEach((item, idx) => {
        if (isComplete(m.type, item)) return;
        const labels = requiredLabels(m, item);
        issues.push({
          id: `blank:${m.id}:${item.id}`,
          code: 'incomplete-item',
          section: 'blank',
          level: 'fail',
          title: `${m.title} · 第 ${idx + 1} 条未完成`,
          detail: `未填写${labels.join('、')}：这个条目不会出现在展示页，补全后即可显示。`,
          actionLabel: '定位并填写',
          target: { kind: 'item', moduleId: m.id, itemId: item.id },
        });
      });
    }
    sections.push({ key: 'blank', label: '空白条目', level: issues.length ? 'fail' : 'pass', statusText: issues.length ? `${issues.length} 项` : '通过', issues });
  }

  /* ---- 链接检查：会被 normalizeUrl 丢弃的地址（javascript: / data: / 协议相对地址等） ---- */
  {
    const linkRefs: { url: string; where: string; target: CheckTarget }[] = [];
    if (basics && basicsModule) {
      if (basics.avatarUrl.trim()) {
        linkRefs.push({ url: basics.avatarUrl.trim(), where: '个人信息 · 头像地址', target: { kind: 'field', moduleId: basicsModule.id, field: 'avatar' } });
      }
      basics.links.forEach((l, i) => {
        if (l.url.trim()) linkRefs.push({ url: l.url.trim(), where: `个人信息 · 社交链接 ${i + 1}`, target: { kind: 'field', moduleId: basicsModule.id, field: 'link' } });
      });
    }
    for (const m of content.modules) {
      if (!m.visible || !Array.isArray(m.items)) continue;
      if (m.type === 'experience') {
        m.items.forEach((it, i) => {
          if (it.url.trim()) linkRefs.push({ url: it.url.trim(), where: `${m.title} · 第 ${i + 1} 条公司链接`, target: { kind: 'item', moduleId: m.id, itemId: it.id } });
          it.subprojects.forEach((sp) => {
            sp.links.forEach((l) => {
              if (l.url.trim()) linkRefs.push({ url: l.url.trim(), where: `${m.title} · 第 ${i + 1} 条子项目链接`, target: { kind: 'item', moduleId: m.id, itemId: it.id } });
            });
          });
        });
      } else if (m.type === 'projects') {
        m.items.forEach((it, i) => {
          if (it.coverUrl.trim()) linkRefs.push({ url: it.coverUrl.trim(), where: `${m.title} · 第 ${i + 1} 条封面图`, target: { kind: 'item', moduleId: m.id, itemId: it.id } });
          it.links.forEach((l) => {
            if (l.url.trim()) linkRefs.push({ url: l.url.trim(), where: `${m.title} · 第 ${i + 1} 条链接`, target: { kind: 'item', moduleId: m.id, itemId: it.id } });
          });
          it.subprojects.forEach((sp) => {
            sp.links.forEach((l) => {
              if (l.url.trim()) linkRefs.push({ url: l.url.trim(), where: `${m.title} · 第 ${i + 1} 条子模块链接`, target: { kind: 'item', moduleId: m.id, itemId: it.id } });
            });
          });
        });
      } else if (m.type === 'credentials') {
        m.items.forEach((it, i) => {
          if (it.url.trim()) linkRefs.push({ url: it.url.trim(), where: `${m.title} · 第 ${i + 1} 条链接`, target: { kind: 'item', moduleId: m.id, itemId: it.id } });
        });
      } else if (m.type === 'portfolio') {
        m.items.forEach((it, i) => {
          if (it.imageUrl.trim()) linkRefs.push({ url: it.imageUrl.trim(), where: `${m.title} · 第 ${i + 1} 条图片`, target: { kind: 'item', moduleId: m.id, itemId: it.id } });
          if (it.link.trim()) linkRefs.push({ url: it.link.trim(), where: `${m.title} · 第 ${i + 1} 条外链`, target: { kind: 'item', moduleId: m.id, itemId: it.id } });
        });
      }
    }

    const issues: CheckIssue[] = [];
    linkRefs.forEach((ref, i) => {
      if (normalizeUrl(ref.url) !== '') return;
      issues.push({
        id: `link:${i}`,
        code: 'unsafe-link',
        section: 'links',
        level: 'fail',
        title: `链接格式不安全：${truncate(ref.url)}`,
        detail: `${ref.where}：只支持 http / https / mailto / tel 或站内地址（/api/uploads/…），这条链接不会出现在展示页。`,
        actionLabel: '定位并修改',
        target: ref.target,
      });
    });
    let level: CheckLevel;
    let statusText: string;
    if (issues.length > 0) {
      level = 'fail';
      statusText = `${issues.length} 条链接不安全`;
    } else if (linkRefs.length === 0) {
      level = 'info';
      statusText = '暂无链接';
    } else {
      level = 'pass';
      statusText = '通过';
    }
    sections.push({ key: 'links', label: '链接检查', level, statusText, issues });
  }

  /* ---- 公开可见性 ---- */
  {
    const issues: CheckIssue[] = [];
    let level: CheckLevel;
    let statusText: string;
    if (!opts.published) {
      level = 'info';
      statusText = '尚未发布';
    } else if (opts.hasUnpublishedChanges) {
      level = 'warn';
      statusText = '有未发布的修改';
      issues.push({
        id: 'publish:changed',
        code: 'unpublished-changes',
        section: 'publish',
        level: 'warn',
        title: '有未发布的修改',
        detail: '访客看到的还是上一次发布的内容，点「发布修改」同步到公开页。',
        actionLabel: '去发布',
        target: { kind: 'publish' },
      });
    } else {
      level = 'pass';
      statusText = '已发布';
    }
    sections.push({ key: 'publish', label: '公开可见性', level, statusText, issues });
  }

  /* ---- 汇总 ---- */
  const sectionOrder = new Map(sections.map((s, i) => [s.key, i]));
  const issues = sections
    .flatMap((s) => s.issues)
    .sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || (sectionOrder.get(a.section) ?? 0) - (sectionOrder.get(b.section) ?? 0));

  const fail = issues.filter((i) => i.level === 'fail').length;
  const warn = issues.filter((i) => i.level === 'warn').length;
  const summary: CheckupReport['summary'] = fail > 0
    ? { level: 'fail', text: warn > 0 ? `${fail} 处无法展示 · ${warn} 项建议完善` : `${fail} 处无法展示`, fail, warn }
    : warn > 0
      ? { level: 'warn', text: `${warn} 项建议完善`, fail, warn }
      : { level: 'pass', text: '通过', fail, warn };

  return { sections, issues, summary, bulletStats: { total: bulletTotal, withoutMetric: bulletWithoutMetric } };
}
