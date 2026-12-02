import type { Module, ThemeId, ResumeContent } from './schema';
import { formatPeriod, isComplete, normalizeUrl } from './schema';

/**
 * 纯函数渲染器：把 ResumeContent 渲染成结构化中间表示（IR），
 * 再由 A4 预览 / 展示页 / 打印页各自决定视觉样式。
 * 这样三种视图共享同一套数据 → 排版规则，不会出现编辑器和展示页内容不一致。
 */

export interface BlockBase {
  moduleId: string;
  moduleType: Module['type'];
  title: string;
}

export interface BasicsBlock extends BlockBase {
  kind: 'basics';
  name: string;
  headline: string;
  summary: string;
  location: string;
  email: string;
  phone: string;
  avatarUrl: string;
  openToWork: boolean;
  links: { label: string; url: string }[];
  headlines: string[];
}

export interface EntryBlock extends BlockBase {
  kind: 'entries';
  entries: Entry[];
}

export interface Entry {
  id: string;
  primary: string; // 公司 / 学校 / 项目名
  secondary: string; // 职位 / 专业·学位 / 角色
  period: string;
  location?: string;
  url?: string;
  tags: string[];
  bullets: string[];
  summary?: string;
  extra?: { label: string; value: string }[];
  links?: { label: string; url: string }[];
  featured?: boolean;
  coverUrl?: string;
  /** 二级子项目：实习 / 项目经历下按项目组织的要点 */
  subprojects?: SubEntry[];
}

export interface SubEntry {
  id: string;
  name: string;
  role: string;
  tags: string[];
  bullets: string[];
  links: { label: string; url: string }[];
}

export interface SkillsBlock extends BlockBase {
  kind: 'skills';
  showLevels: boolean;
  groups: { id: string; name: string; skills: { name: string; note: string; level?: number }[] }[];
}

export interface AboutBlock extends BlockBase {
  kind: 'about';
  body: string;
  traits: string[];
}

export type Block = BasicsBlock | EntryBlock | SkillsBlock | AboutBlock;

/**
 * 把可见模块转成 IR。
 * - 只输出"完整"的条目：必填为空的条目在此过滤（编辑器会提示）。
 * - 所有 URL 经 normalizeUrl 补协议头。
 */
export function toBlocks(content: ResumeContent): Block[] {
  const out: Block[] = [];
  for (const m of content.modules) {
    if (!m.visible) continue;
    const base = { moduleId: m.id, moduleType: m.type, title: m.title };
    switch (m.type) {
      case 'basics':
        out.push({
          kind: 'basics',
          ...base,
          ...m.items,
          avatarUrl: normalizeUrl(m.items.avatarUrl),
          links: m.items.links.filter((l) => l.url).map((l) => ({ label: l.label, url: normalizeUrl(l.url) })),
        });
        break;
      case 'about':
        out.push({ kind: 'about', ...base, ...m.items });
        break;
      case 'skills':
        out.push({
          kind: 'skills',
          ...base,
          ...m.items,
          // 没填名字的技能 / 分组不进 IR
          groups: m.items.groups
            .map((g) => ({ ...g, skills: g.skills.filter((sk) => sk.name.trim()) }))
            .filter((g) => g.name.trim() && g.skills.length > 0),
        });
        break;
      case 'education':
        out.push({
          kind: 'entries',
          ...base,
          entries: m.items.filter((e) => isComplete('education', e)).map((e) => ({
            id: e.id,
            primary: e.school,
            secondary: [e.major, e.degree].filter(Boolean).join(' · '),
            period: formatPeriod(e.period),
            tags: e.courses,
            bullets: [],
            extra: e.gpa ? [{ label: 'GPA', value: e.gpa }] : [],
            ...(e.honors ? { bullets: [e.honors] } : {}),
          })),
        });
        break;
      case 'experience':
        out.push({
          kind: 'entries',
          ...base,
          entries: m.items.filter((e) => isComplete('experience', e)).map((e) => ({
            id: e.id,
            primary: e.org,
            secondary: e.role,
            period: formatPeriod(e.period),
            location: e.location,
            url: normalizeUrl(e.url),
            tags: e.tags,
            // 兼容：没有子项目但有旧 bullets 时，把所有子项目 bullets 拍平
            bullets: e.subprojects.length === 0 ? [] : e.subprojects.filter((s) => !s.name).flatMap((s) => s.bullets),
            subprojects: e.subprojects.filter((s) => s.name).map((s) => ({
              id: s.id,
              name: s.name,
              role: s.role,
              tags: s.tags,
              bullets: s.bullets.filter(Boolean),
              links: s.links.filter((l) => l.url).map((l) => ({ label: l.label, url: normalizeUrl(l.url) })),
            })),
            featured: e.featured,
          })),
        });
        break;
      case 'projects':
        out.push({
          kind: 'entries',
          ...base,
          entries: m.items.filter((p) => isComplete('projects', p)).map((p) => ({
            id: p.id,
            primary: p.name,
            secondary: p.role,
            period: formatPeriod(p.period),
            tags: p.tags,
            bullets: p.subprojects.length === 0 ? [] : p.subprojects.filter((s) => !s.name).flatMap((s) => s.bullets),
            subprojects: p.subprojects.filter((s) => s.name).map((s) => ({
              id: s.id,
              name: s.name,
              role: s.role,
              tags: s.tags,
              bullets: s.bullets.filter(Boolean),
              links: s.links.filter((l) => l.url).map((l) => ({ label: l.label, url: normalizeUrl(l.url) })),
            })),
            summary: p.summary,
            links: p.links.filter((l) => l.url).map((l) => ({ label: l.label, url: normalizeUrl(l.url) })),
            featured: p.featured,
            coverUrl: normalizeUrl(p.coverUrl),
          })),
        });
        break;
      case 'credentials':
        out.push({
          kind: 'entries',
          ...base,
          entries: m.items.filter((c) => isComplete('credentials', c)).map((c) => ({
            id: c.id,
            primary: c.title,
            secondary: c.issuer,
            period: c.date ? c.date.replace('-', '.') : '',
            url: normalizeUrl(c.url),
            tags: [],
            bullets: c.description ? [c.description] : [],
          })),
        });
        break;
      case 'languages':
        out.push({
          kind: 'entries',
          ...base,
          entries: m.items.filter((l) => isComplete('languages', l)).map((l) => ({
            id: l.id,
            primary: l.name,
            secondary: l.proficiency,
            period: '',
            tags: [],
            bullets: [],
            extra: l.level ? [{ label: '等级', value: '★'.repeat(l.level) }] : [],
          })),
        });
        break;
      case 'portfolio':
        out.push({
          kind: 'entries',
          ...base,
          entries: m.items.filter((p) => isComplete('portfolio', p)).map((p) => ({
            id: p.id,
            primary: p.title,
            secondary: p.description,
            period: '',
            tags: [],
            bullets: [],
            links: p.link ? [{ label: '查看', url: normalizeUrl(p.link) }] : [],
            coverUrl: normalizeUrl(p.imageUrl),
          })),
        });
        break;
      case 'custom':
        out.push({
          kind: 'entries',
          ...base,
          entries: m.items.map((c) => ({
            id: c.id,
            primary: c.title,
            secondary: c.subtitle,
            period: c.period ? formatPeriod(c.period) : '',
            tags: [],
            bullets: c.body ? [c.body] : [],
          })),
        });
        break;
    }
  }
  return out;
}

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  tagline: string;
  swatches: [string, string, string];
}

export const THEMES: ThemeMeta[] = [
  { id: 'editorial', name: '编辑部', tagline: '暖白纸感 · 衬线标题', swatches: ['#f7f5f0', '#1f4e8c', '#1c1f26'] },
  { id: 'midnight', name: '午夜', tagline: '深色 · 几何无衬线', swatches: ['#1a1d26', '#7aa5e0', '#ecebe6'] },
  { id: 'mint', name: '薄荷', tagline: '清爽浅绿 · 无衬线', swatches: ['#eef8f3', '#2f9e7a', '#1f3d36'] },
  { id: 'sakura', name: '樱花', tagline: '柔和粉 · 衬线标题', swatches: ['#fbf0f2', '#d94f7a', '#3d2a30'] },
];
