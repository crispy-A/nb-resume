import { sanitizeRichTextHtml } from '@/lib/resume/rich-text';

/**
 * 只读富文本渲染：所有调用方都走同一个白名单清洗函数，再用 `rich-text` 全局排版类
 * 让加粗 / 斜体 / 对齐 / 列表 / 缩进 / 链接在 A4、PDF、展示页里拥有一致的基础样式。
 */
export function RichTextView({ html, className }: { html?: string; className?: string }) {
  if (!html || !html.trim()) return null;
  return (
    <div
      className={`rich-text${className ? ` ${className}` : ''}`}
      dangerouslySetInnerHTML={{ __html: sanitizeRichTextHtml(html) }}
    />
  );
}
