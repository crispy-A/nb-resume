/**
 * 个人信息检查辅助函数（纯函数，左栏模块状态与编辑器共用）
 * ------------------------------------------------
 * 发布流程已删除；这里只保留「有没有填写姓名 / 联系方式」这类可复用的内容检查。
 */
import type { Basics, ResumeContent } from './schema';

/** 模板里给新模块预填的占位名，不算用户真的填了姓名 */
const PLACEHOLDER_NAME = '你的名字';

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
