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
 * - 可展示（REQUIRED_FIELDS / isComplete）：必填为空的条目不进预览 / 展示 / 打印，编辑器会提示。
 */
import { z } from 'zod';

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
export const SubProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(80).default(''),
  role: z.string().max(60).default(''),
  summary: z.string().max(200).default(''),
  tags: TagListSchema,
  bullets: z.array(z.string().max(BULLET_MAX)).max(12).default([]),
  links: z.array(LinkSchema).max(3).default([]),
});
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

/** 经历类（工作 / 实习 / 校园 / 志愿）：公司 → 多个子项目 → 每个项目多个要点 */
export const ExperienceItemSchema = z.preprocess(
  upgradeToSubprojects,
  z.object({
    id: z.string().min(1),
    org: z.string().max(60),
    role: z.string().max(60).default(''),
    location: z.string().max(40).default(''),
    period: DateRangeSchema,
    url: z.string().max(300).default(''),
    tags: TagListSchema,
    subprojects: z.array(SubProjectSchema).max(12).default([]),
    /** 展示页是否作为"精选"显示 */
    featured: z.boolean().default(false),
  }),
);
export type ExperienceItem = z.infer<typeof ExperienceItemSchema>;

export const ProjectItemSchema = z.preprocess(
  upgradeToSubprojects,
  z.object({
    id: z.string().min(1),
    name: z.string().max(80),
    role: z.string().max(60).default(''),
    period: DateRangeSchema,
    summary: z.string().max(300).default(''),
    tags: TagListSchema,
    subprojects: z.array(SubProjectSchema).max(12).default([]),
    links: z.array(LinkSchema).max(5).default([]),
    coverUrl: z.string().max(500).default(''),
    featured: z.boolean().default(true),
  }),
);
export type ProjectItem = z.infer<typeof ProjectItemSchema>;

export const EducationItemSchema = z.object({
  id: z.string().min(1),
  school: z.string().max(80),
  degree: z.string().max(20).default(''),
  major: z.string().max(60).default(''),
  period: DateRangeSchema,
  gpa: z.string().max(20).default(''),
  courses: TagListSchema,
  honors: z.string().max(200).default(''),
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
 * 编辑器的 A4 预览、打印页、服务端生成的 PDF 共用同一套；展示页按版式做对应呈现。
 */
export const LAYOUT_IDS = ['classic', 'twoColumn', 'minimal', 'academic'] as const;
export type LayoutId = (typeof LAYOUT_IDS)[number];

export const LAYOUT_META: Record<LayoutId, { name: string; tagline: string }> = {
  classic: { name: '经典单栏', tagline: '信息密度均衡，小节用分隔线' },
  twoColumn: { name: '双栏经典', tagline: '主栏写经历，侧栏放联系方式与技能' },
  minimal: { name: '极简单栏', tagline: '去掉装饰，只留文字与细线' },
  academic: { name: '学术 CV', tagline: '衬线字体、小节编号，适合科研与教职' },
};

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
  content: ResumeContentSchema,
});
export type Resume = z.infer<typeof ResumeSchema>;

/** API 入参：更新简历 */
export const UpdateResumeInputSchema = z.object({
  title: z.string().min(1).max(60).optional(),
  slug: z.string().min(1).max(60).regex(/^[a-z0-9-]+$/).optional(),
  theme: z.enum(THEME_IDS).optional(),
  layout: z.enum(LAYOUT_IDS).optional(),
  content: ResumeContentSchema.optional(),
});
export type UpdateResumeInput = z.infer<typeof UpdateResumeInputSchema>;

export const CreateResumeInputSchema = z.object({
  title: z.string().min(1).max(60).default('我的简历'),
  slug: z.string().min(1).max(60).regex(/^[a-z0-9-]+$/).optional(),
  theme: z.enum(THEME_IDS).default('editorial'),
  /** sample：预填示例内容；blank：模块齐全但字段留空 */
  template: z.enum(['sample', 'blank']).default('sample'),
});
export type CreateResumeInput = z.infer<typeof CreateResumeInputSchema>;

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

/** 展示 / 打印时放行的协议；javascript: / data: 等一律丢弃，用户填的链接不能变成可执行脚本 */
const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

/**
 * 用户可能只填 github.com/me：展示 / 打印时补 https://；空值原样返回。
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

/** 发布态必填字段：编辑时允许为空，但为空的条目不进预览 / 展示 / 打印 */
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

/** 整份简历里必填未填的条目数（basics 算一条） */
export function countIncomplete(content: ResumeContent): number {
  let n = 0;
  for (const m of content.modules) {
    if (Array.isArray(m.items)) {
      for (const it of m.items) if (!isComplete(m.type, it)) n++;
    } else if (!isComplete(m.type, m.items)) n++;
  }
  return n;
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

/** 要点质量分析结果 */
export interface BulletAnalysis {
  level: 'ok' | 'warn' | 'danger';
  label: string;
  issues: { level: 'warn' | 'danger'; text: string }[];
}

const WEAK_START = /^(协助|帮助|参与|配合|负责|支持|跟进|了解|熟悉|学习)/;
const STRONG_VERB = /^(主导|推动|设计|实现|搭建|重构|优化|封装|建立|解决|交付|自研|落地|完成|编写|开发|创建|发起|改进|提升|缩短|减少|降低|提高|领导|管理|规划|制定|引入|迁移|排查|修复)/;

export function analyzeBullet(text: string): BulletAnalysis {
  const t = text.trim();
  const issues: BulletAnalysis['issues'] = [];
  if (!t) return { level: 'warn', label: '空', issues };
  if (WEAK_START.test(t)) {
    const m = t.match(WEAK_START)!;
    issues.push({ level: 'danger', text: `以"${m[1]}"开头，建议换成主导动词：主导 / 推动 / 设计 / 实现` });
  } else if (!STRONG_VERB.test(t)) {
    issues.push({ level: 'warn', text: '开头不是动作动词，建议用"设计 / 实现 / 优化"等开头' });
  }
  if (!/\d/.test(t)) issues.push({ level: 'warn', text: '没有数字，补充规模或结果，如"减少 38%""服务 5 个业务线"' });
  if (t.length > 70) issues.push({ level: 'warn', text: `超过 70 字（当前 ${t.length}），扫读时容易丢失重点` });
  const level = issues.some((i) => i.level === 'danger') ? 'danger' : issues.length ? 'warn' : 'ok';
  return { level, label: { danger: '差', warn: '待改进', ok: '优' }[level], issues };
}
