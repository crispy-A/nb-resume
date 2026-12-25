import type { Module, ThemeId, ResumeContent } from './schema';
import { formatDate, formatPeriod, isComplete, normalizeUrl } from './schema';
import { resolveSchoolLogo } from './school-logo';

/**
 * 纯函数渲染器：把 ResumeContent 渲染成结构化中间表示（IR），
 * 再由 A4 预览 / 展示页 / PDF 模板各自决定视觉样式。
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
  /** 所在部门（经历 / 项目简化表单） */
  department?: string;
  /** 通用富文本编辑框的 HTML（经历 / 项目） */
  detail?: string;
  /** 是否启用子模块模式 */
  submoduleMode?: boolean;
  url?: string;
  tags: string[];
  bullets: string[];
  summary?: string;
  extra?: { label: string; value: string }[];
  links?: { label: string; url: string }[];
  featured?: boolean;
  coverUrl?: string;
  /** 教育经历校徽图片地址（已映射为校徽库图片接口 / 本地上传地址） */
  logoUrl?: string;
  /** 二级子项目：实习 / 项目经历下按项目组织的要点 */
  subprojects?: SubEntry[];
}

export interface SubEntry {
  id: string;
  name: string;
  role: string;
  detail?: string;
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

/** 非空要点：编辑器里留空的行不进 IR，否则纸面 / 时间轴会出现空行 */
const nonEmpty = (bullets: string[]) => bullets.filter((b) => b.trim());

/** 补协议头后仍有效的链接（空 URL、不安全协议都剔除） */
const validLinks = (links: { label: string; url: string }[]) =>
  links.map((l) => ({ label: l.label, url: normalizeUrl(l.url) })).filter((l) => l.url);

/**
 * 把可见模块转成 IR。
 * - 只输出"完整"的条目：必填为空的条目在此过滤（编辑器会提示）。
 * - 所有 URL 经 normalizeUrl 补协议头，不安全的协议（javascript: 等）被丢弃。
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
          links: validLinks(m.items.links),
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
            logoUrl: resolveSchoolLogo(e.logoUrl),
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
              department: e.department,
              period: formatPeriod(e.period),
              location: e.location,
              detail: e.detail,
              submoduleMode: e.submoduleMode,
              url: normalizeUrl(e.url),
            tags: e.tags,
            // 没填子项目名的子项目 = 直接写在经历下的要点，拍平到条目本身
            bullets: nonEmpty(e.subprojects.filter((s) => !s.name).flatMap((s) => s.bullets)),
            subprojects: e.subprojects.filter((s) => s.name).map((s) => ({
                id: s.id,
                name: s.name,
                role: s.role,
                detail: s.detail,
                tags: s.tags,
              bullets: nonEmpty(s.bullets),
              links: validLinks(s.links),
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
            department: p.department,
            period: formatPeriod(p.period),
            location: p.location,
            detail: p.detail,
            submoduleMode: p.submoduleMode,
            tags: p.tags,
            bullets: nonEmpty(p.subprojects.filter((s) => !s.name).flatMap((s) => s.bullets)),
            subprojects: p.subprojects.filter((s) => s.name).map((s) => ({
                id: s.id,
                name: s.name,
                role: s.role,
                detail: s.detail,
                tags: s.tags,
              bullets: nonEmpty(s.bullets),
              links: validLinks(s.links),
            })),
            summary: p.summary,
            links: validLinks(p.links),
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
            period: c.date ? formatDate(c.date) : '',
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
          entries: m.items.filter((p) => isComplete('portfolio', p)).map((p) => {
            const link = normalizeUrl(p.link);
            return {
              id: p.id,
              primary: p.title,
              secondary: p.description,
              period: '',
              tags: [],
              bullets: [],
              links: link ? [{ label: '查看', url: link }] : [],
              coverUrl: normalizeUrl(p.imageUrl),
            };
          }),
        });
        break;
      case 'custom':
        out.push({
          kind: 'entries',
          ...base,
          entries: m.items.filter((c) => isComplete('custom', c)).map((c) => ({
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

/** 该区块是否有可展示内容（条目被必填过滤后可能为空；空区块在纸面预览 / PDF / 展示页都不渲染） */
export function blockHasContent(block: Block): boolean {
  if (block.kind === 'basics') return true;
  if (block.kind === 'about') return Boolean(block.body.trim() || block.traits.length > 0);
  if (block.kind === 'skills') return block.groups.length > 0;
  return block.entries.length > 0;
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
