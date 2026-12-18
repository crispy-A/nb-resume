/**
 * 左栏模块导航的状态提示（纯函数，可单测）
 * -----------------------------------------
 * 对应文档 9.2：左侧导航显示每个模块的状态，让用户不打开模块也知道哪里完整、哪里有坑：
 * - 个人信息：✓ 完整 / ! 未完善（缺姓名或缺联系方式）
 * - 列表类：N 条 / ! N 条未完善 / 空
 * - 专业技能：3 组 · 11 项 / 空
 * - 自我评价：N 字 / 空
 * - 隐藏模块：已隐藏
 */
import { hasContact, hasName } from './readiness';
import { isComplete, missingRequired, type Module } from './schema';

export type NavStatusTone = 'ok' | 'warn' | 'muted';

export interface ModuleNavStatus {
  text: string;
  tone: NavStatusTone;
}

export function moduleNavStatus(m: Module): ModuleNavStatus {
  if (!m.visible) return { text: '已隐藏', tone: 'muted' };

  if (m.type === 'basics') {
    return hasName(m.items) && hasContact(m.items) ? { text: '✓ 完整', tone: 'ok' } : { text: '! 未完善', tone: 'warn' };
  }

  if (m.type === 'skills') {
    const groups = m.items.groups.length;
    const skills = m.items.groups.reduce((n, g) => n + g.skills.length, 0);
    if (groups === 0 || skills === 0) return { text: '空', tone: 'muted' };
    return { text: `${groups} 组 · ${skills} 项`, tone: 'muted' };
  }

  if (m.type === 'about') {
    const chars = m.items.body.trim().length;
    if (chars > 0) return { text: `${chars} 字`, tone: 'muted' };
    if (m.items.traits.length > 0) return { text: `${m.items.traits.length} 个标签`, tone: 'muted' };
    return { text: '空', tone: 'muted' };
  }

  if (Array.isArray(m.items)) {
    if (m.items.length === 0) return { text: '空', tone: 'muted' };
    const incomplete = m.items.filter((it) => !isComplete(m.type, it) || missingRequired(m.type, it).length > 0).length;
    if (incomplete > 0) return { text: `! ${incomplete} 条未完善`, tone: 'warn' };
    return { text: `${m.items.length} 条`, tone: 'muted' };
  }

  return { text: '', tone: 'muted' };
}
