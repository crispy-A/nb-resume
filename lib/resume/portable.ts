import { z } from 'zod';
import { ResumeSchema, type Resume } from './schema';

/**
 * 简历的导出 / 导入格式（"数据可带走"）
 * --------------------------------------
 * 一份简历 = 一个 JSON 文件：整棵 content + 标题 / slug / 主题。用途是备份，
 * 以及把简历从一个实例搬到另一个实例。导入永远是"新建一份"，不会覆盖已有简历。
 *
 * 同时接受两种输入：
 * - 本格式的导出文件 { format, version, exportedAt, resume }
 * - 裸的 Resume 对象（resume.resume 字段同级就是 title / slug / theme / content）
 * 旧数据（子项目出现前的 bullets 数组）由 schema 里的 preprocess 在解析时自动升级。
 */

export const PORTABLE_FORMAT = 'resumate';
export const PORTABLE_VERSION = 1;

export const ExportFileSchema = z.object({
  format: z.literal(PORTABLE_FORMAT),
  version: z.number().int().min(1).max(PORTABLE_VERSION, '文件来自更新版本的 ResuMate，请先升级本实例'),
  exportedAt: z.string(),
  resume: ResumeSchema,
});

export interface ExportFile {
  format: typeof PORTABLE_FORMAT;
  version: number;
  exportedAt: string;
  resume: Resume;
}

export function exportFile(resume: Resume): ExportFile {
  return { format: PORTABLE_FORMAT, version: PORTABLE_VERSION, exportedAt: new Date().toISOString(), resume };
}

/** 把 zod 的 issue 压成"路径：原因"一句话 */
function describeIssue(issue: { path: PropertyKey[]; message: string }): string {
  const where = issue.path.map(String).join('.');
  return where ? `${where}：${issue.message}` : issue.message;
}

/**
 * 解析导入内容；不符合格式时抛 Error，message 可以直接展示给用户。
 * 先按形状判断是"导出文件"还是"裸 Resume"，再报对应的那条具体问题，
 * 避免"看起来像文件、却报了裸对象缺少 id"这种误导。
 */
export function parseImported(json: unknown): Resume {
  const asFile = ExportFileSchema.safeParse(json);
  if (asFile.success) return asFile.data.resume;

  const obj = typeof json === 'object' && json !== null ? (json as Record<string, unknown>) : null;
  if (obj && typeof obj.resume === 'object' && obj.resume !== null) {
    const stale = asFile.error.issues.find((i) => i.path[0] === 'version');
    throw new Error(`文件格式不符，${describeIssue(stale ?? asFile.error.issues[0])}`);
  }

  const asResume = ResumeSchema.safeParse(json);
  if (asResume.success) return asResume.data;
  if (obj && 'content' in obj) {
    throw new Error(`文件格式不符，${describeIssue(asResume.error.issues[0])}`);
  }
  throw new Error('文件格式不符：这不是 ResuMate 导出的简历 JSON');
}
