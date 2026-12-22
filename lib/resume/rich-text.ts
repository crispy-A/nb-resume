/**
 * 通用富文本编辑框的存储格式：经过白名单清洗的轻量 HTML。
 *
 * 只允许排版所需的标签 / 属性：加粗、斜体、下划线、对齐、有序 / 无序列表、引用缩进、
 * 链接与换行。所有渲染端（A4 预览 / PDF / 展示页）与编辑端共用这里的清洗函数，
 * 不信任任何粘贴进来的 HTML（编辑器粘贴时也只插入纯文本）。
 */

export const RICH_TEXT_MAX = 12000;

const ALLOWED_TAGS = new Set([
  'div', 'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike',
  'ul', 'ol', 'li', 'blockquote', 'a', 'span',
]);
const VOID_TAGS = new Set(['br']);
/** 这些标签连同内容一起丢弃，而不是只去标签 */
const DROP_CONTENT_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math']);
const ALIGNABLE_TAGS = new Set(['div', 'p', 'li', 'blockquote']);
const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

export function escapeHtml(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** 保留合法的 HTML 实体，转义其余可能开始标签的字符 */
function escapeText(v: string): string {
  return v
    .replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#\d{1,7}|#x[0-9a-fA-F]{1,6});)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 读某个属性（大小写不敏感；单引号 / 双引号 / 无引号都接受） */
function readAttr(attrs: string, key: string): string {
  const re = new RegExp(`(?:^|\\s)${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}

function safeHref(v: string): string {
  const href = v.trim();
  if (!href) return '';
  if (href.startsWith('/')) return href.startsWith('//') || href.startsWith('/\\') ? '' : href;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href);
  if (scheme) return SAFE_SCHEMES.has(scheme[1].toLowerCase()) ? href : '';
  return `https://${href}`;
}

/** 编辑框插入链接时使用与存储清洗一致的安全 URL 归一化 */
export function normalizeRichTextHref(v: string): string {
  return safeHref(v);
}

/** 只接受文字对齐样式，避免 margin / position 等任意样式混入 */
function safeAlign(style: string): string {
  const m = /text-align\s*:\s*(left|right|center|justify)\b/i.exec(style);
  return m ? m[1].toLowerCase() : '';
}

/**
 * 白名单清洗 HTML。输入可以来自 contenteditable、旧数据迁移或外部接口；
 * 未知标签只去壳保留文字，脚本类标签连同内容丢弃。
 */
export function sanitizeRichTextHtml(input: string): string {
  if (!input || typeof input !== 'string') return '';
  const html = input.replace(/\r\n?/g, '\n');
  let out = '';
  let i = 0;
  let dropping: string | null = null;
  const stack: string[] = [];

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      out += escapeText(html.slice(i));
      break;
    }
    out += escapeText(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith('<!', lt) || html.startsWith('<?', lt)) {
      const end = html.indexOf('>', lt + 2);
      i = end < 0 ? html.length : end + 1;
      continue;
    }
    const gt = html.indexOf('>', lt + 1);
    if (gt < 0) {
      out += `&lt;${escapeText(html.slice(lt + 1))}`;
      break;
    }
    const raw = html.slice(lt + 1, gt);
    i = gt + 1;
    const m = /^(\/)?\s*([a-zA-Z][a-zA-Z0-9]*)([\s\S]*)$/.exec(raw);
    if (!m) {
      out += `&lt;${escapeText(raw)}&gt;`;
      continue;
    }
    const closing = Boolean(m[1]);
    const name = m[2].toLowerCase();
    const attrs = m[3] ?? '';

    if (dropping) {
      if (closing && name === dropping) dropping = null;
      else if (!closing && name === dropping) dropping = null;
      continue;
    }
    if (!closing && DROP_CONTENT_TAGS.has(name)) {
      dropping = name;
      continue;
    }
    if (!ALLOWED_TAGS.has(name)) continue;

    if (closing) {
      const idx = stack.lastIndexOf(name);
      if (idx >= 0) {
        while (stack.length > idx) out += `</${stack.pop()}>`;
      }
      continue;
    }
    if (VOID_TAGS.has(name)) {
      out += `<${name}>`;
      continue;
    }
    if (name === 'a') {
      const href = safeHref(readAttr(attrs, 'href'));
      if (!href) continue; // 危险协议：只去链接壳，保留里面的文字
      out += `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">`;
    } else if (ALIGNABLE_TAGS.has(name)) {
      const align = safeAlign(readAttr(attrs, 'style'));
      out += `<${name}${align ? ` style="text-align:${align}"` : ''}>`;
    } else {
      out += `<${name}>`;
    }
    stack.push(name);
  }
  while (stack.length) out += `</${stack.pop()}>`;
  return out;
}

/** 纯文本提取（用于字数、空值判断等非渲染场景） */
export function richTextToPlainText(input: string): string {
  const html = sanitizeRichTextHtml(input);
  return html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isRichTextEmpty(input: string): boolean {
  return richTextToPlainText(input).replace(/\s/g, '') === '';
}

/**
 * 取出富文本里最内层 <li> 的纯文本（要点质量检查用）。
 * 没有嵌套时就是普通列表项；嵌套子列表只取各自最内层条目。
 */
export function richTextListItems(input: string): string[] {
  const html = sanitizeRichTextHtml(input);
  const items: string[] = [];
  const re = /<li\b[^>]*>((?:(?!<li\b)[\s\S])*?)<\/li>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const text = richTextToPlainText(m[1]);
    if (text) items.push(text);
  }
  return items;
}

/** 旧数据 / 默认模板转 HTML 的小工具 */
export function richTextFromBullets(items: string[], title?: string): string {
  const list = items.map((v) => (v ?? '').trim()).filter(Boolean);
  if (!list.length) return '';
  const head = title ? `<p><strong>${escapeHtml(title)}</strong></p>` : '';
  return `${head}<ul>${list.map((v) => `<li>${escapeHtml(v)}</li>`).join('')}</ul>`;
}

export function richTextParagraphs(parts: (string | null | undefined)[]): string {
  return parts.map((v) => (v ?? '').trim()).filter(Boolean).map((v) => `<p>${escapeHtml(v)}</p>`).join('');
}
