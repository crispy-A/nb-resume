/**
 * 简历模块类型系统
 * ----------------
 * 一个 Resume = 有序的 Module 列表。
 * 每个 Module 有固定 type，type 决定 items 的字段 schema。
 * 所有类型定义与 zod schema 同源，保证 API 入口校验与前端类型一致。
 *
 * "可保存" 与 "可展示" 是两层约束：
 * - 可保存（本文件的 schema）：用户可编辑的文本字段不设 min(1)，URL 不强制合法，
 *   保证编辑中途（刚点「添加一条」、链接还没敲完）自动保存不会被校验拦下。
 * - 可展示（REQUIRED_FIELDS / isComplete）：必填为空的条目不进预览 / 展示 / PDF，编辑器会提示。
 */
import { z } from 'zod';
import {
  RICH_TEXT_MAX,
  escapeHtml,
  richTextFromBullets,
  richTextParagraphs,
  sanitizeRichTextHtml,
} from './rich-text';

/* ---------- 通用片段 ---------- */

const isoDate = z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/, '日期格式应为 YYYY-MM 或 YYYY-MM-DD');

/** 时间范围："2024-06" ~ "2024-09"、"2024-06-15" ~ "2024-09-20" 或 end 为 null 表示"至今" */
export const DateRangeSchema = z.object({
  start: isoDate.or(z.literal('')), // 空字符串 = 编辑中尚未填写
  end: isoDate.nullable(),
});
export type DateRange = z.infer<typeof DateRangeSchema>;

export const LinkSchema = z.object({
  label: z.string().max(40).default(''),
  /** 存用户原文；展示时经 normalizeUrl 补协议头 */
  url: z.string().max(500).default(''),
});
export type Link = z.infer<typeof LinkSchema>;

export const TagSchema = z.string().trim().min(1).max(30);
export const TagListSchema = z.array(TagSchema).max(30).default([]);

/** 单条要点的长度上限，编辑器输入框用同一常量限制 */
export const BULLET_MAX = 300;

/* ---------- 各模块 items schema ---------- */

/** 个人信息：单例模块 */
export const BasicsSchema = z.object({
  name: z.string().max(30),
  headline: z.string().max(60).default(''),
  summary: z.string().max(300).default(''),
  location: z.string().max(40).default(''),
  email: z.string().max(80).default(''),
  phone: z.string().max(30).default(''),
  avatarUrl: z.string().max(500).default(''),
  openToWork: z.boolean().default(true),
  links: z.array(LinkSchema).max(10).default([]),
  /** 展示页 Hero 轮播头衔，为空时只用 headline */
  headlines: z.array(z.string().max(40)).max(6).default([]),
});
export type Basics = z.infer<typeof BasicsSchema>;

/** 子项目：实习 / 项目经历下的二级单位，每个有自己的要点 */
function legacySubprojectDetail(o: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof o.summary === 'string' && o.summary.trim()) parts.push(o.summary);
  let html = richTextParagraphs(parts);
  if (Array.isArray(o.bullets)) html += richTextFromBullets(o.bullets as string[]);
  if (Array.isArray(o.tags) && o.tags.length) html += `<p>${escapeHtml(`技术栈：${(o.tags as string[]).join('、')}`)}</p>`;
  if (Array.isArray(o.links)) {
    for (const l of o.links as { label?: string; url?: string }[]) {
      const url = normalizeUrl(l.url ?? '');
      if (url) html += `<p><a href="${escapeHtml(url)}">${escapeHtml(l.label || url)}</a></p>`;
    }
  }
  return html;
}

function upgradeSubproject(v: unknown): unknown {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const o = v as Record<string, unknown>;
  const detail = typeof o.detail === 'string' && o.detail.trim() ? o.detail : legacySubprojectDetail(o);
  return { ...o, detail: sanitizeRichTextHtml(detail) };
}

export const SubProjectSchema = z.preprocess(upgradeSubproject, z.object({
  id: z.string().min(1),
  name: z.string().max(80).default(''),
  role: z.string().max(60).default(''),
  /** 通用富文本编辑框（HTML 白名单） */
  detail: z.string().max(RICH_TEXT_MAX).default(''),
  summary: z.string().max(200).default(''),
  tags: TagListSchema,
  bullets: z.array(z.string().max(BULLET_MAX)).max(12).default([]),
  links: z.array(LinkSchema).max(3).default([]),
}));
export type SubProject = z.infer<typeof SubProjectSchema>;

/**
 * 读取兼容：旧格式 { bullets: string[] } → { subprojects: [{ bullets }] }。
 * 用 preprocess 在 parse 阶段自动升级，旧数据无需迁移脚本。
 */
function upgradeToSubprojects(v: unknown): unknown {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if (!Array.isArray(o.subprojects)) {
      const legacyBullets = Array.isArray(o.bullets) ? o.bullets : [];
      return { ...o, subprojects: legacyBullets.length ? [{ id: 'sub_legacy', name: '', role: '', summary: '', tags: [], bullets: legacyBullets, links: [] }] : [] };
    }
  }
  return v;
}

function legacyEntriesDetail(o: Record<string, unknown>, submoduleMode: boolean, kind: 'experience' | 'projects'): string {
  const html: string[] = [];
  if (typeof o.summary === 'string' && o.summary.trim()) html.push(`<p>${escapeHtml(o.summary)}</p>`);
  if (kind === 'projects' && Array.isArray(o.links)) {
    for (const l of o.links as { label?: string; url?: string }[]) {
      const url = normalizeUrl(l.url ?? '');
      if (url) html.push(`<p><a href="${escapeHtml(url)}">${escapeHtml(l.label || url)}</a></p>`);
    }
  }
  if (Array.isArray(o.tags) && o.tags.length) html.push(`<p>${escapeHtml(`技术栈：${(o.tags as string[]).join('、')}`)}</p>`);
  const subs = Array.isArray(o.subprojects) ? (o.subprojects as Record<string, unknown>[]) : [];
  const flat = subs.filter((sp) => !String(sp.name ?? '').trim());
  const named = subs.filter((sp) => String(sp.name ?? '').trim());
  if (!submoduleMode && named.length > 0) {
    // 旧数据默认会保留子模块；只有关闭子模块模式时才把子模块内容合并进主编辑框
    for (const sp of named) {
      const name = String(sp.name ?? '').trim();
      const role = String(sp.role ?? '').trim();
      html.push(`<p><strong>${escapeHtml(role ? `${name} · ${role}` : name)}</strong></p>`);
      const bullets = Array.isArray(sp.bullets) ? (sp.bullets as string[]) : [];
      html.push(richTextFromBullets(bullets));
      if (typeof sp.summary === 'string' && sp.summary.trim()) html.push(`<p>${escapeHtml(sp.summary)}</p>`);
    }
  }
  const parentBullets = flat.flatMap((sp) => (Array.isArray(sp.bullets) ? (sp.bullets as string[]) : []));
  html.push(richTextFromBullets(parentBullets));
  return html.join('');
}

function upgradeExperienceItem(v: unknown): unknown {
  const base = upgradeToSubprojects(v);
  if (!base || typeof base !== 'object' || Array.isArray(base)) return base;
  const o = base as Record<string, unknown>;
  const subs = Array.isArray(o.subprojects) ? o.subprojects : [];
  const hasNamedSubs = subs.some((sp) => sp && typeof sp === 'object' && String((sp as Record<string, unknown>).name ?? '').trim() !== '');
  const submoduleMode = typeof o.submoduleMode === 'boolean' ? o.submoduleMode : hasNamedSubs;
  const detail = typeof o.detail === 'string' && o.detail.trim()
    ? o.detail
    : legacyEntriesDetail(o, submoduleMode, 'experience');
  return {
    ...o,
    department: typeof o.department === 'string' ? o.department : '',
    submoduleMode,
    detail: sanitizeRichTextHtml(detail),
  };
}

function upgradeProjectItem(v: unknown): unknown {
  const base = upgradeToSubprojects(v);
  if (!base || typeof base !== 'object' || Array.isArray(base)) return base;
  const o = base as Record<string, unknown>;
  const subs = Array.isArray(o.subprojects) ? o.subprojects : [];
  const hasNamedSubs = subs.some((sp) => sp && typeof sp === 'object' && String((sp as Record<string, unknown>).name ?? '').trim() !== '');
  const submoduleMode = typeof o.submoduleMode === 'boolean' ? o.submoduleMode : hasNamedSubs;
  const detail = typeof o.detail === 'string' && o.detail.trim()
    ? o.detail
    : legacyEntriesDetail(o, submoduleMode, 'projects');
  return {
    ...o,
    department: typeof o.department === 'string' ? o.department : '',
    submoduleMode,
    detail: sanitizeRichTextHtml(detail),
  };
}

/** 经历类（工作 / 实习 / 校园 / 志愿）：公司 → 多个子项目 → 每个项目多个要点 */
export const ExperienceItemSchema = z.preprocess(
  upgradeExperienceItem,
  z.object({
    id: z.string().min(1),
    org: z.string().max(60),
    role: z.string().max(60).default(''),
    /** 所在部门 */
    department: z.string().max(60).default(''),
    location: z.string().max(40).default(''),
    period: DateRangeSchema,
    /** 通用富文本编辑框（工作内容） */
    detail: z.string().max(RICH_TEXT_MAX).default(''),
    /** 是否启用子模块模式（默认关闭；旧数据带子项目时保持开启） */
    submoduleMode: z.boolean().default(false),
    url: z.string().max(300).default(''),
    tags: TagListSchema,
    subprojects: z.array(SubProjectSchema).max(12).default([]),
    /** 展示页是否作为"精选"显示 */
    featured: z.boolean().default(false),
  }),
);
export type ExperienceItem = z.infer<typeof ExperienceItemSchema>;

export const ProjectItemSchema = z.preprocess(
  upgradeProjectItem,
  z.object({
    id: z.string().min(1),
    name: z.string().max(80),
    role: z.string().max(60).default(''),
    department: z.string().max(60).default(''),
    location: z.string().max(40).default(''),
    period: DateRangeSchema,
    detail: z.string().max(RICH_TEXT_MAX).default(''),
    submoduleMode: z.boolean().default(false),
    summary: z.string().max(300).default(''),
    tags: TagListSchema,
    subprojects: z.array(SubProjectSchema).max(12).default([]),
    links: z.array(LinkSchema).max(5).default([]),
    coverUrl: z.string().max(500).default(''),
    featured: z.boolean().default(true),
  }),
);
export type ProjectItem = z.infer<typeof ProjectItemSchema>;

/** 预设校徽图片地址（东北大学横版校徽）；渲染时会映射到数据库校徽库的图片接口，见 lib/resume/school-logo.ts */
export const DEFAULT_SCHOOL_LOGO_URL = 'https://www.neu.edu.cn/images/libpic/logo.png';

export const EducationItemSchema = z.object({
  id: z.string().min(1),
  school: z.string().max(80),
  degree: z.string().max(20).default(''),
  major: z.string().max(60).default(''),
  period: DateRangeSchema,
  gpa: z.string().max(20).default(''),
  courses: TagListSchema,
  honors: z.string().max(200).default(''),
  /** 校徽图片地址；默认东北大学校徽，空串表示不显示 */
  logoUrl: z.string().max(500).default(DEFAULT_SCHOOL_LOGO_URL),
});
export type EducationItem = z.infer<typeof EducationItemSchema>;

/** 技能：分组，每组若干技能，可选等级 1-5 */
export const Skill = z.object({
  name: z.string().max(30),
  level: z.number().int().min(1).max(5).optional(),
  note: z.string().max(60).default(''),
});
export const SkillGroupSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(30),
  skills: z.array(Skill).max(20).default([]),
});
export type SkillGroup = z.infer<typeof SkillGroupSchema>;

export const SkillsSchema = z.object({
  showLevels: z.boolean().default(false),
  groups: z.array(SkillGroupSchema).max(10).default([]),
});
export type Skills = z.infer<typeof SkillsSchema>;

/** 证书 / 荣誉 / 获奖 */
export const CredentialItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().max(80),
  issuer: z.string().max(60).default(''),
  date: isoDate.optional(),
  url: z.string().max(300).default(''),
  description: z.string().max(200).default(''),
});
export type CredentialItem = z.infer<typeof CredentialItemSchema>;

/** 自定义模块：标题 + 自由要点或自由段落 */
export const CustomItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().max(80).default(''),
  subtitle: z.string().max(80).default(''),
  period: DateRangeSchema.optional(),
  body: z.string().max(1000).default(''),
});
export type CustomItem = z.infer<typeof CustomItemSchema>;

/** 作品集：图片 + 标题 + 链接 */
export const PortfolioItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().max(80),
  imageUrl: z.string().max(500),
  link: z.string().max(300).default(''),
  description: z.string().max(200).default(''),
});
export type PortfolioItem = z.infer<typeof PortfolioItemSchema>;

/** 语言 */
export const LanguageItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(30),
  proficiency: z.string().max(30).default(''),
  level: z.number().int().min(1).max(5).optional(),
});
export type LanguageItem = z.infer<typeof LanguageItemSchema>;

/** 自我评价 / 关于我：纯文本 */
export const AboutSchema = z.object({
  body: z.string().max(1000).default(''),
  traits: TagListSchema,
});
export type About = z.infer<typeof AboutSchema>;

/* ---------- 模块定义 ---------- */

export const ModuleTypeSchema = z.enum([
  'basics',
  'about',
  'education',
  'experience',
  'projects',
  'skills',
  'credentials',
  'languages',
  'portfolio',
  'custom',
]);
export type ModuleType = z.infer<typeof ModuleTypeSchema>;

/** 各类型对应的 items schema */
export const ItemsSchemas = {
  basics: BasicsSchema,
  about: AboutSchema,
  education: z.array(EducationItemSchema).max(6),
  experience: z.array(ExperienceItemSchema).max(12),
  projects: z.array(ProjectItemSchema).max(12),
  skills: SkillsSchema,
  credentials: z.array(CredentialItemSchema).max(20),
  languages: z.array(LanguageItemSchema).max(10),
  portfolio: z.array(PortfolioItemSchema).max(12),
  custom: z.array(CustomItemSchema).max(12),
} as const;

/** 模块元信息：哪些类型是单例、默认标题、是否允许多实例 */
export interface ModuleMeta {
  type: ModuleType;
  label: string;
  description: string;
  singleton: boolean;
  defaultTitle: string;
  deletable: boolean;
  /** 添加模块菜单里的分组 */
  group: '核心' | '经历' | '能力' | '更多';
}

export const MODULE_META: Record<ModuleType, ModuleMeta> = {
  basics: { type: 'basics', label: '个人信息', description: '姓名、头衔、联系方式、求职状态', singleton: true, defaultTitle: '个人信息', deletable: false, group: '核心' },
  about: { type: 'about', label: '自我评价', description: '一段话 + 性格标签', singleton: true, defaultTitle: '关于我', deletable: true, group: '核心' },
  education: { type: 'education', label: '教育经历', description: '学校、专业、GPA、课程', singleton: true, defaultTitle: '教育经历', deletable: true, group: '核心' },
  experience: { type: 'experience', label: '实习 / 工作经历', description: '公司、职位、要点', singleton: true, defaultTitle: '实习经历', deletable: true, group: '经历' },
  projects: { type: 'projects', label: '项目经历', description: '项目、角色、技术栈、链接', singleton: true, defaultTitle: '项目经历', deletable: true, group: '经历' },
  skills: { type: 'skills', label: '专业技能', description: '分组技能，可选等级', singleton: true, defaultTitle: '专业技能', deletable: true, group: '能力' },
  languages: { type: 'languages', label: '语言能力', description: '语言与熟练度', singleton: true, defaultTitle: '语言能力', deletable: true, group: '能力' },
  credentials: { type: 'credentials', label: '证书与荣誉', description: '证书、奖项、奖学金', singleton: true, defaultTitle: '证书与荣誉', deletable: true, group: '能力' },
  portfolio: { type: 'portfolio', label: '作品集', description: '图片作品与外链', singleton: true, defaultTitle: '作品集', deletable: true, group: '更多' },
  custom: { type: 'custom', label: '自定义模块', description: '自由命名，适合校园经历、开源贡献等', singleton: false, defaultTitle: '自定义模块', deletable: true, group: '更多' },
};

export const MODULE_ORDER: ModuleType[] = ['basics', 'education', 'experience', 'projects', 'skills', 'credentials', 'languages', 'about', 'portfolio', 'custom'];

/** 单个模块（discriminated union） */
export const ModuleSchema = z.discriminatedUnion('type', [
  z.object({ id: z.string().min(1), type: z.literal('basics'), title: z.string().max(30), visible: z.boolean().default(true), items: BasicsSchema }),
  z.object({ id: z.string().min(1), type: z.literal('about'), title: z.string().max(30), visible: z.boolean().default(true), items: AboutSchema }),
  z.object({ id: z.string().min(1), type: z.literal('education'), title: z.string().max(30), visible: z.boolean().default(true), items: z.array(EducationItemSchema).max(6) }),
  z.object({ id: z.string().min(1), type: z.literal('experience'), title: z.string().max(30), visible: z.boolean().default(true), items: z.array(ExperienceItemSchema).max(12) }),
  z.object({ id: z.string().min(1), type: z.literal('projects'), title: z.string().max(30), visible: z.boolean().default(true), items: z.array(ProjectItemSchema).max(12) }),
  z.object({ id: z.string().min(1), type: z.literal('skills'), title: z.string().max(30), visible: z.boolean().default(true), items: SkillsSchema }),
  z.object({ id: z.string().min(1), type: z.literal('credentials'), title: z.string().max(30), visible: z.boolean().default(true), items: z.array(CredentialItemSchema).max(20) }),
  z.object({ id: z.string().min(1), type: z.literal('languages'), title: z.string().max(30), visible: z.boolean().default(true), items: z.array(LanguageItemSchema).max(10) }),
  z.object({ id: z.string().min(1), type: z.literal('portfolio'), title: z.string().max(30), visible: z.boolean().default(true), items: z.array(PortfolioItemSchema).max(12) }),
  z.object({ id: z.string().min(1), type: z.literal('custom'), title: z.string().max(30), visible: z.boolean().default(true), items: z.array(CustomItemSchema).max(12) }),
]);

export type Module = z.infer<typeof ModuleSchema>;
export type ModuleOf<T extends ModuleType> = Extract<Module, { type: T }>;
export type ItemsOf<T extends ModuleType> = ModuleOf<T>['items'];

/* ---------- 整份简历 ---------- */

export const THEME_IDS = ['editorial', 'midnight', 'mint', 'sakura'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

/**
 * 纸面版式：决定文档的结构与排版风格（与主题解耦，主题只管配色与字体）。
 * 编辑器的 A4 分页预览、服务端生成的 PDF 共用同一套；展示页按版式做对应呈现。
 */
export const LAYOUT_IDS = ['classic', 'twoColumn', 'academic'] as const;
export type LayoutId = (typeof LAYOUT_IDS)[number];

export const LAYOUT_META: Record<LayoutId, { name: string; tagline: string }> = {
  classic: { name: '校招蓝', tagline: '蓝线分区 · 宋体正文 · 校招常用单栏' },
  twoColumn: { name: '双栏经典', tagline: '主栏写经历，侧栏放联系方式与技能' },
  academic: { name: '学术 CV', tagline: '衬线字体、小节编号，适合科研与教职' },
};

/** 文字排版的可选档位与范围；编辑器下拉框、PATCH 校验与渲染夹取共用。 */
export const TYPOGRAPHY_LIMITS = {
  /** 正文字号（pt）：PDF 里正文的实际字号 */
  fontSizePt: { min: 10, max: 18, step: 0.5 },
  lineHeight: { min: 1.1, max: 2.6, step: 0.1 },
  /** 模块间距（mm）：档位 2 / 4 / 6 / 8 */
  moduleGap: { min: 2, max: 8, step: 2 },
  /** 页边距（mm）：上下左右同一数值，作用于 A4 预览与 PDF */
  pageMargin: { min: 4, max: 20, step: 1 },
} as const;

/** 正文字号 pt 与旧 fontScale 的换算基准：倍率 1 对应正文 11.5pt（PDF 实测 11.475pt，视觉不变） */
export const BASE_BODY_PT = 11.5;

export const DEFAULT_TYPOGRAPHY = {
  fontSizePt: 11.5,
  lineHeight: 1.5,
  bodyBold: false,
  moduleGap: 4,
  pageMargin: 8,
} as const;

function rangeValues(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  for (let v = min; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(2)));
  return out;
}

/** 下拉框预设：正文字号 10–18pt（0.5）/ 行距 1.10–2.60（0.1）/ 模块间距 2·4·6·8mm / 页边距 4–20mm（1） */
export const TYPOGRAPHY_PRESETS = {
  fontSizePt: rangeValues(
    TYPOGRAPHY_LIMITS.fontSizePt.min,
    TYPOGRAPHY_LIMITS.fontSizePt.max,
    TYPOGRAPHY_LIMITS.fontSizePt.step,
  ),
  lineHeight: rangeValues(
    TYPOGRAPHY_LIMITS.lineHeight.min,
    TYPOGRAPHY_LIMITS.lineHeight.max,
    TYPOGRAPHY_LIMITS.lineHeight.step,
  ),
  moduleGap: [2, 4, 6, 8],
  pageMargin: rangeValues(
    TYPOGRAPHY_LIMITS.pageMargin.min,
    TYPOGRAPHY_LIMITS.pageMargin.max,
    TYPOGRAPHY_LIMITS.pageMargin.step,
  ),
} as const;

/** 把数值夹到 [min,max] 并对齐到以 min 为起点的 step 格点（非法数值回落到 min） */
export function snapToStep(value: number, limit: { min: number; max: number; step: number }): number {
  if (!Number.isFinite(value)) return limit.min;
  // +1e-6：抵消二进制浮点误差（如 1.55 距 1.1 是 4.4999… 个 0.1 步），让正好落在两档中间的值确定地向上取整
  const steps = Math.round((value - limit.min) / limit.step + 1e-6);
  const snapped = steps * limit.step + limit.min;
  return Number(Math.min(limit.max, Math.max(limit.min, snapped)).toFixed(2));
}

export function clampFontSizePt(value: number): number {
  return Number.isFinite(value) ? snapToStep(value, TYPOGRAPHY_LIMITS.fontSizePt) : DEFAULT_TYPOGRAPHY.fontSizePt;
}

export function clampLineHeight(value: number): number {
  return Number.isFinite(value) ? snapToStep(value, TYPOGRAPHY_LIMITS.lineHeight) : DEFAULT_TYPOGRAPHY.lineHeight;
}

/** 模块间距只有 2 / 4 / 6 / 8 四个档位：先夹到范围，再取最近的档位 */
export function clampModuleGap(mm: number): number {
  if (!Number.isFinite(mm)) return DEFAULT_TYPOGRAPHY.moduleGap;
  const clamped = Math.min(TYPOGRAPHY_LIMITS.moduleGap.max, Math.max(TYPOGRAPHY_LIMITS.moduleGap.min, mm));
  return TYPOGRAPHY_PRESETS.moduleGap.reduce(
    (best, cur) => (Math.abs(cur - clamped) < Math.abs(best - clamped) ? cur : best),
    TYPOGRAPHY_PRESETS.moduleGap[0],
  );
}

export function clampPageMargin(mm: number): number {
  return Number.isFinite(mm) ? snapToStep(mm, TYPOGRAPHY_LIMITS.pageMargin) : DEFAULT_TYPOGRAPHY.pageMargin;
}

/** 旧字段 fontScale（0.85–1.2 倍）→ 正文字号 pt（对齐到 0.5pt 档） */
export function legacyFontScaleToPt(fontScale: number): number {
  return clampFontSizePt(fontScale * BASE_BODY_PT);
}

/**
 * 文档级文字排版（外观）：正文字号 / 行间距 / 正文加粗 / 模块间距 / 页边距。
 * 与主题、版式一样是每份简历自己的设置；不改内容结构，A4 预览、PDF、展示页共用。
 * 旧数据只有 fontScale（倍率）：读入时换算成 fontSizePt，之后只写新字段。
 */
export const TypographySchema = z
  .object({
    fontSizePt: z
      .number()
      .min(TYPOGRAPHY_LIMITS.fontSizePt.min, '字号过小')
      .max(TYPOGRAPHY_LIMITS.fontSizePt.max, '字号过大')
      .optional(),
    fontScale: z.number().min(0.85, '字号倍率过小').max(1.2, '字号倍率过大').optional(),
    lineHeight: z
      .number()
      .min(TYPOGRAPHY_LIMITS.lineHeight.min, '行间距过小')
      .max(TYPOGRAPHY_LIMITS.lineHeight.max, '行间距过大')
      .default(DEFAULT_TYPOGRAPHY.lineHeight),
    bodyBold: z.boolean().default(DEFAULT_TYPOGRAPHY.bodyBold),
    moduleGap: z
      .number()
      .min(TYPOGRAPHY_LIMITS.moduleGap.min, '模块间距过小')
      .max(TYPOGRAPHY_LIMITS.moduleGap.max, '模块间距过大')
      .default(DEFAULT_TYPOGRAPHY.moduleGap),
    pageMargin: z
      .number()
      .min(TYPOGRAPHY_LIMITS.pageMargin.min, '页边距过小')
      .max(TYPOGRAPHY_LIMITS.pageMargin.max, '页边距过大')
      .default(DEFAULT_TYPOGRAPHY.pageMargin),
  })
  .transform((v) => ({
    fontSizePt: clampFontSizePt(
      v.fontSizePt ?? (v.fontScale !== undefined ? legacyFontScaleToPt(v.fontScale) : DEFAULT_TYPOGRAPHY.fontSizePt),
    ),
    lineHeight: clampLineHeight(v.lineHeight),
    bodyBold: v.bodyBold,
    moduleGap: clampModuleGap(v.moduleGap),
    pageMargin: clampPageMargin(v.pageMargin),
  }));
export type ResumeTypography = z.infer<typeof TypographySchema>;
/** 写入前的入参形状：旧字段 fontScale 仍可传（读时换算），新代码只写 fontSizePt */
export type ResumeTypographyInput = z.input<typeof TypographySchema>;

export const ResumeContentSchema = z.object({
  modules: z.array(ModuleSchema).max(16),
});
export type ResumeContent = z.infer<typeof ResumeContentSchema>;

export const ResumeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(60),
  slug: z.string().min(1).max(60).regex(/^[a-z0-9-]+$/, 'slug 只能包含小写字母、数字和连字符'),
  theme: z.enum(THEME_IDS),
  /** 纸面版式；老数据（没有这个字段）默认经典单栏 */
  layout: z.enum(LAYOUT_IDS).default('classic'),
  /** 文字排版（字号 / 行间距 / 正文加粗）；老数据（没有这个字段）用默认值 */
  typography: TypographySchema.default({ ...DEFAULT_TYPOGRAPHY }),
  content: ResumeContentSchema,
});
export type Resume = z.infer<typeof ResumeSchema>;

/** API 入参：更新简历 */
export const UpdateResumeInputSchema = z.object({
  title: z.string().min(1).max(60).optional(),
  slug: z.string().min(1).max(60).regex(/^[a-z0-9-]+$/).optional(),
  theme: z.enum(THEME_IDS).optional(),
  layout: z.enum(LAYOUT_IDS).optional(),
  typography: TypographySchema.optional(),
  content: ResumeContentSchema.optional(),
});
export type UpdateResumeInput = z.infer<typeof UpdateResumeInputSchema>;

export const CreateResumeInputSchema = z.object({
  title: z.string().min(1).max(60).default('我的简历'),
  slug: z.string().min(1).max(60).regex(/^[a-z0-9-]+$/).optional(),
  theme: z.enum(THEME_IDS).default('editorial'),
  /** sample：预填示例内容；blank：模块齐全但字段留空 */
  template: z.enum(['sample', 'blank']).default('sample'),
  typography: TypographySchema.optional(),
});
export type CreateResumeInput = z.infer<typeof CreateResumeInputSchema>;

/** API 入参：复制简历（只接收新简历的标题 / slug / 是否复制外观，源数据由 URL 上的 id 决定） */
export const DuplicateResumeInputSchema = z.object({
  title: z.string().trim().min(1).max(60),
  slug: z.string().trim().min(1).max(60).regex(/^[a-z0-9-]+$/, 'slug 只能包含小写字母、数字和连字符').optional(),
  /** 是否沿用源简历的主题与版式；false 时用默认外观。默认 true */
  copyAppearance: z.boolean().default(true),
});
export type DuplicateResumeInput = z.infer<typeof DuplicateResumeInputSchema>;

/* ---------- 工具函数 ---------- */

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rand}`;
}

type ModuleMap = {
  basics: ModuleOf<'basics'>;
  about: ModuleOf<'about'>;
  education: ModuleOf<'education'>;
  experience: ModuleOf<'experience'>;
  projects: ModuleOf<'projects'>;
  skills: ModuleOf<'skills'>;
  credentials: ModuleOf<'credentials'>;
  languages: ModuleOf<'languages'>;
  portfolio: ModuleOf<'portfolio'>;
  custom: ModuleOf<'custom'>;
};

/** 创建空模块，返回类型随 type 精确收窄 */
export function createModule<T extends ModuleType>(type: T, title?: string): ModuleMap[T] {
  const meta = MODULE_META[type];
  const base = { id: createId('m'), type, title: title ?? meta.defaultTitle, visible: true };
  switch (type) {
    case 'basics':
      return { ...base, items: { name: '你的名字', headline: '', summary: '', location: '', email: '', phone: '', avatarUrl: '', openToWork: true, links: [], headlines: [] } } as unknown as ModuleMap[T];
    case 'about':
      return { ...base, items: { body: '', traits: [] } } as unknown as ModuleMap[T];
    case 'skills':
      return { ...base, items: { showLevels: false, groups: [] } } as unknown as ModuleMap[T];
    default:
      return { ...base, items: [] } as unknown as ModuleMap[T];
  }
}

/** 展示用日期：'2024-06' → '2024.06'，'2024-06-15' → '2024.06.15' */
export function formatDate(v: string): string {
  const parts = v.split('-');
  return parts.join('.');
}

/** 展示 / PDF 时放行的协议；javascript: / data: 等一律丢弃，用户填的链接不能变成可执行脚本 */
const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

/**
 * 用户可能只填 github.com/me：展示 / PDF 时补 https://；空值原样返回。
 * 已带协议头的只放行 SAFE_SCHEMES，其余返回空串，调用方据此不渲染链接 / 图片。
 */
export function normalizeUrl(u: string): string {
  const v = u.trim();
  if (!v) return '';
  // 站内相对路径（比如上传接口返回的 /api/uploads/xxx.png）原样保留。
  // 以 // 或 /\ 开头的是"协议相对"地址，浏览器会把开头的斜杠折叠掉，等于外站链接，直接丢弃
  if (v.startsWith('/')) {
    if (v.startsWith('//') || v.startsWith('/\\')) return '';
    return v;
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v);
  if (scheme) return SAFE_SCHEMES.has(scheme[1].toLowerCase()) ? v : '';
  return `https://${v}`;
}

/** 展示态必填字段：编辑时允许为空，但为空的条目不进预览 / 展示 / PDF */
const REQUIRED_FIELDS: Partial<Record<ModuleType, readonly string[]>> = {
  basics: ['name'],
  education: ['school'],
  experience: ['org'],
  projects: ['name'],
  credentials: ['title'],
  languages: ['name'],
  portfolio: ['title', 'imageUrl'],
  custom: ['title'],
};

/** 条目中仍为空的必填字段名；空数组表示完整。非必填类型恒为完整 */
export function missingRequired(moduleType: ModuleType, item: unknown): string[] {
  const fields = REQUIRED_FIELDS[moduleType];
  if (!fields || !item || typeof item !== 'object') return [];
  const o = item as Record<string, unknown>;
  return fields.filter((f) => typeof o[f] !== 'string' || !(o[f] as string).trim());
}

export function isComplete(moduleType: ModuleType, item: unknown): boolean {
  return missingRequired(moduleType, item).length === 0;
}

/** 时间范围展示：两端精度不同时统一到月；同月省略月份前缀 */
export function formatPeriod(p: DateRange): string {
  if (!p.start) return p.end ? formatDate(p.end) : '';
  const startHasDay = /^\d{4}-\d{2}-\d{2}$/.test(p.start);
  const endHasDay = p.end ? /^\d{4}-\d{2}-\d{2}$/.test(p.end) : false;
  // 混合精度：天级降为月级，避免 "2021.03 – 2028.06.01" 这种不对称
  const start = startHasDay && endHasDay ? p.start : p.start.slice(0, 7);
  const end = p.end ? (startHasDay && endHasDay ? p.end : p.end.slice(0, 7)) : null;
  const endLabel = end ? formatDate(end) : '至今';
  const [sy, sm, sd] = start.split('-');
  if (!sd) {
    // 月精度：起止同月只写一次（"2026.12"），否则 "2026.12 – 2026-12"
    if (end && end.slice(0, 4) === sy && end.slice(5, 7) === sm) return `${sy}.${sm}`;
    return `${sy}.${sm} – ${endLabel}`;
  }
  const [ey, em, ed] = end!.split('-');
  const endText = sy === ey ? (sm === em ? ed : `${em}.${ed}`) : formatDate(end!);
  return `${sy}.${sm}.${sd} – ${endText}`;
}
