/**
 * 首次发布任务条与发布前检查（纯函数，可单测）
 * --------------------------------------------
 * 「完成度」只用来指路，不是硬门槛：低风险问题（必填为空的条目不会展示）只提醒；
 * 只有会导致页面几乎为空的问题（没有姓名 / 没有任何可展示内容）才在发布前要求确认，
 * 用户确认后仍可发布——不用隐含规则拦截。
 */
import { isComplete, type Basics, type Module, type ResumeContent } from './schema';

export type FirstPublishStepKey = 'name' | 'contact' | 'history' | 'preview' | 'publish';

export interface FirstPublishStep {
  key: FirstPublishStepKey;
  label: string;
  done: boolean;
}

export interface FirstPublishChecklist {
  steps: FirstPublishStep[];
  done: number;
  total: number;
  /** 必填为空的条目数（这些条目不会出现在展示页） */
  incomplete: number;
}

/** 模板里给新模块预填的占位名，不算用户真的填了姓名 */
const PLACEHOLDER_NAME = '你的名字';

/** 任务条里「至少完成一段经历或项目」认的模块（与文档 5.2 的条件一致） */
const HISTORY_TYPES = ['education', 'experience', 'projects'] as const;

export function getBasics(content: ResumeContent): Basics | null {
  const m = content.modules.find((x) => x.type === 'basics');
  return m && m.type === 'basics' ? m.items : null;
}

export function hasName(basics: Basics | null): boolean {
  const name = basics?.name.trim() ?? '';
  return name.length > 0 && name !== PLACEHOLDER_NAME;
}

export function hasContact(basics: Basics | null): boolean {
  if (!basics) return false;
  return Boolean(basics.email.trim() || basics.phone.trim() || basics.links.some((l) => l.url.trim()));
}

/** 有任一可见的 教育 / 经历 / 项目 条目填完了必填字段 */
export function hasHistory(content: ResumeContent): boolean {
  return content.modules.some(
    (m) =>
      m.visible &&
      (HISTORY_TYPES as readonly string[]).includes(m.type) &&
      Array.isArray(m.items) &&
      m.items.some((it) => isComplete(m.type, it)),
  );
}

/** 非「个人信息」的模块里是否有可展示的内容（单独一个姓名不算） */
function moduleHasContent(m: Module): boolean {
  if (m.type === 'basics') return false;
  if (m.type === 'about') return Boolean(m.items.body.trim() || m.items.traits.length > 0);
  if (m.type === 'skills') return m.items.groups.some((g) => g.skills.some((s) => s.name.trim().length > 0));
  if (Array.isArray(m.items)) return m.items.some((it) => isComplete(m.type, it));
  return false;
}

export function hasAnyContent(content: ResumeContent): boolean {
  return content.modules.some((m) => m.visible && moduleHasContent(m));
}

/** 会导致展示页几乎为空的问题；空数组 = 没有硬问题 */
export function publishBlockers(content: ResumeContent): string[] {
  const blockers: string[] = [];
  if (!hasName(getBasics(content))) blockers.push('还没有填写姓名：展示页缺少最基本的身份信息');
  if (!hasAnyContent(content)) blockers.push('还没有可展示的经历、项目或教育内容：展示页除了姓名之外会是空的');
  return blockers;
}

export function firstPublishChecklist(
  content: ResumeContent,
  state: { previewed: boolean; published: boolean; incomplete: number },
): FirstPublishChecklist {
  const basics = getBasics(content);
  const steps: FirstPublishStep[] = [
    { key: 'name', label: '填写姓名', done: hasName(basics) },
    { key: 'contact', label: '填写联系方式', done: hasContact(basics) },
    { key: 'history', label: '至少完成一段经历或项目', done: hasHistory(content) },
    { key: 'preview', label: '检查展示页或 PDF 预览', done: state.previewed },
    { key: 'publish', label: '发布给访客', done: state.published },
  ];
  return {
    steps,
    done: steps.filter((s) => s.done).length,
    total: steps.length,
    incomplete: state.incomplete,
  };
}
