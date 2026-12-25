---
title: 编辑器文字排版：行业做法与本项目实现
updated: 2026-12-25
status: implemented
---

# 编辑器文字排版

## 1. 行业产品做法

调研时间：2026-12-21。以下只记录与「字体大小 / 加粗 / 行间距」相关的外部产品官方说明。

| 产品 | 可调的排版项 | 入口与交互 | 对本项目的启发 |
|---|---|---|---|
| [FlowCV](https://app.flowcv.com/resume/customization) | Document Settings / Typography：Base Font Size、Full Name / Section Headings / Entry Header 相对字号、Line Height、Space Between Elements、Capitalization、Font | 独立 Design / Customization 面板，按**文字角色**分别调字号与间距 | 字号、行距属于文档设计参数，不是逐个文字框填的富文本 |
| [Teal](https://help.tealhq.com/en/articles/9510029-design-mode-presentation-sections-tabs) | Styling：Font、Line Height（120%–200%）、List Line Height；Advanced 还有 Text Sizes、Text Weights、Vertical Spacing | Resume Designer → Presentation / Advanced 标签，滑杆或数值输入，自动保存 | 行高（段落）与列表行高可以拆分；正文与标题分开调字重 |
| [Kickresume](https://www.kickresume.com/en/help-center/resume/) | 颜色、字体、**font size**、**line spacing**、A4 / Letter、页码、日期格式 | 左侧 Design 面板，改完自动保存 | 文档级字号 / 行距是简历编辑器的基础设计能力 |
| [Resume.io](https://help.resume.io/en/articles/3784640) | Layout：主题 / 配色、**line spacing**；模板决定字体风格 | 简历预览顶部直接调行距 | 行距是少数直接放在预览旁的常用参数；字体风格交给模板，不追求无限可调 |
| [Reactive Resume](https://github.com/amruthpillai/reactive-resume/blob/7cb690e2194eab92f0e0a090af70a9df5d9cb972/docs/guides/formatting-text.mdx) | Bold / Italic / Underline / 链接 / 列表；Markdown 快捷键；样式系统可单独覆盖 rich-text 中的粗体 | 选区格式工具栏；排版样式与富文本内容分离 | 选区级粗体与文档级排版是两套职责，可以并存，但需要独立的富文本数据模型 |
| [Google Docs](https://support.google.com/docs/answer/179738) | 选区加粗（Ctrl/⌘+B）、字号增减（Ctrl/⌘+Shift+.</>）、段落行距 | 先选中文字，再用工具条或快捷键 | 选区工具需要明确的选中状态和键盘入口 |

### 归纳

1. **字体大小、行间距几乎都是文档 / 版式级设置**：产品通常按文字角色（正文、姓名、标题、日期）给出倍率、pt 或滑杆，而不是让用户给任意一段文字填一个 px。这样改一处置全篇一致，也不会破坏 A4 分页。
2. **加粗有两类**：一类是「正文 / 标题等角色的字重」（Teal 的 Text Weights），另一类是「选中几个词加粗」（Reactive Resume、Teal 的选区工具条）。前者稳定、适合整体调视觉密度；后者用于突出关键词。
3. **参数都有边界、默认值与恢复默认**：行高通常限制在大约 1.2–2.0；字号用相对倍率或基准 pt + 角色偏移，避免极端值破坏可读性与分页。
4. **富文本（任意选区加粗 / 改字号）意味着额外数据模型**：需要选区标记、串行化格式、所有输出端解析，以及迁移旧纯文本。主流产品要么全站用统一的编辑器（Reactive Resume 的 Tiptap 类方案），要么只对少数长描述开放。

## 2. 本项目方案

### 用户可见改动

桌面端 **文字排版** 直接内联在编辑器顶栏中间（`[data-typography-picker]`）；窄屏 ≤760px 顶栏放不下时回退到「外观」下拉框内。**2026-12-25 起改为四个下拉预设 + 加粗 + 恢复默认**（原滑杆 / `A−` `A+` 步进已删除）：

- **字号（正文字号）**：10–18pt，0.5pt 一档（17 个预设），默认 11.5pt；`--font-scale = pt / 11.5`，默认 1 与旧 100% 视觉一致。
- **行距**：1.10–2.60 倍，0.10 一档（16 个预设），默认 1.50。
- **模块间距**：2 / 4 / 6 / 8mm 四档，默认 4mm；只作用在模块之间的垂直留白（各版式 `.section` 的上下 padding，校招蓝只有上 padding）。
- **页边距**：4–20mm，1mm 一档（17 个预设），默认 8mm；一个数值管上下左右，A4 预览版心与 PDF `@page` 共用。
- **加粗**：正文与要点整体加粗（字重 400 → 600）；标题原有的 600 / 700 字重不变。
- **恢复默认**：一键回到 11.5pt / 1.50 / 未加粗 / 4mm / 8mm。
- 这组设置直接作用于 A4 分页预览、下载的 PDF 与展示页；编辑页原底部外观区、说明条与预览样例已移除（2026-12-22 前端整理）。纸面版式与展示页主题（四套版式通用）仍放在顶栏「外观」下拉框里。

选择理由是原项目的内容模型以**结构化纯文本**为主（要点 / 简介 / 正文都是字符串），大量视图共享同一份 schema。本轮先采用行业里最通用的「文档级排版」：不引入富文本编辑器，不破坏现有自动保存、A4 分页与 PDF 的一致性。

> 2026-12-22 后续：经历 / 项目条目新增了选区级「通用富文本编辑框」（加粗 / 斜体 / 对齐 / 列表 / 缩进 / 链接与编辑框内撤销重做，见 [rich-text-editor.md](rich-text-editor.md)）。文档级文字排版（字号倍率 / 行间距 / 正文加粗）保留，并与选区级格式叠加；上文的「不引入富文本编辑器」只是本调研当轮的范围。

### 数据与接口

- `ResumeTypography`：`{ fontSizePt: number; lineHeight: number; bodyBold: boolean; moduleGap: number; pageMargin: number }`，默认 `11.5 / 1.5 / false / 4 / 8`。
- 旧字段 `fontScale`（0.85–1.2 倍）只用于兼容读入：`fontSizePt = round(fontScale × 11.5 × 2) / 2`（1 → 11.5pt、1.15 → 13pt、1.2 → 14pt），旧行高按 0.1 就近取整；之后只写新字段，无需 DB 迁移。
- 作为简历**外观字段**存在 `resumes.typography`（JSON 文本，迁移 `0004_typography.sql`），与 `theme`、`layout` 一样：
  - 改动把编辑器标脏，走同一条 800ms 防抖自动保存队列（2026-12-22 起全局撤销 / 重做历史已删除；富文本编辑框只维护自己的局部历史）；
  - `PATCH /api/resumes/:id` 接受 `typography`，schema 的 `TypographySchema` 校验 min/max，再把数值对齐到预设格点；
  - 复制为新简历时 `copyAppearance` 一并决定是否复制文字排版；关闭时回到默认值；
  - 旧数据库 / 没有该字段的行读取时由 schema 补默认值，不需要手工迁移。
- 纯函数：`lib/resume/schema.ts` 的 `TYPOGRAPHY_PRESETS` / `clampFontSizePt` / `clampLineHeight` / `clampModuleGap` / `clampPageMargin` / `legacyFontScaleToPt`；`lib/resume/typography.ts` 的 `normalizeTypography`、`fontSizeScale`、`moduleGapDesignPx`、`typographyCssVars`、`previewPageBox`。

### 渲染

- 根节点写 CSS 变量：`--font-scale`（= `fontSizePt / 11.5`）、`--line-height`、`--body-weight`、`--module-gap`（设计 px = `mm × 96/25.4 ÷ 1.7`；PDF 的 `--s: 1.7` 下正好是 N mm）。
- `Sheet` / `SheetFlow`（分页预览与内部 PDF 模板）与 `Showcase`（展示页）共用这组变量；`--module-gap` 只被纸面 `.section` 使用。
- 模块间距：`.section` 上下 padding 各占 `--module-gap` 的一半（合计一个模块间距），校招蓝只有顶部 padding、直接取整个值；双栏 / 学术的页眉首节顶部 padding 为 0。
- 纸面 CSS 中全部内容字号写成 `calc(Npx * var(--s) * var(--font-scale, 1))`；展示页内容字号同样乘 `--font-scale`，页面工具栏 / 目录不受影响。
- A4 预览：`PaginatedSheet` 用 `previewPageBox(typography)` 从 `pageMargin` 算 `--flow-w / --flow-h / --col-gap`（2px = 1mm；默认 8mm → 留白 16px、版心 388×562），不再写死 360×530。
- PDF：内部模板按 `pageMargin` SSR 注入 `<style>@page { margin: Nmm }</style>`（`@page` 不能用 CSS 变量；`page.pdf({ margin })` 在 `preferCSSPageSize` 下也不可靠），`pdf-render.module.css` 只声明 `@page { size: A4 }`。
- 行高由 `--line-height` 控制正文块；纸面的 `.summary`、`.bullets li`、`.line2`、`.about p`、`.skills`，展示页的 `.heroSummary`、`.projectItemDesc`、`.desc`、`.detailDesc`、`.detail li`、`.timeline li`、`.aboutBody`、`.rowDesc` 等响应 `--body-weight`。
- `PaginatedSheet` 的测量 effect 依赖 `typography`，同时有 `ResizeObserver`；改字号后会自动重新量栏数 / 页数。

### 本轮不做

- 选区级富文本（只加粗某几个词、任意选区单独字号）。它需要引入 Tiptap / ProseMirror 等富文本编辑器并把字符串字段升级成带标记的文档模型；可按行业做法在后续作为独立需求设计，而不是和文档级排版混在一起。
- 单独按姓名 / 标题 / 日期调字号，或段落行高与列表行高分开。当前只暴露一个字号倍率与一个行间距，先保持简单；`TypographySchema` 的字段后续可以扩展。

## 3. 参考资料

- FlowCV — Resume Customization / Document Settings：<https://app.flowcv.com/resume/customization>
- Teal — Presentation Tab（Font、Line Height、List Line Height、Page Setup）：<https://help.tealhq.com/en/articles/9510029-design-mode-presentation-sections-tabs>
- Teal — Advanced Tab（Text Sizes、Text Weights、Vertical Spacing）：<https://help.tealhq.com/en/articles/10644579-advanced-tab>
- Teal — Bold, Italicize, Underline, Hyperlink, and Itemize Your Resume Content：<https://help.tealhq.com/en/articles/10108990-bold-italicize-underline-hyperlink-and-itemize-your-resume-content>
- Kickresume — 简历编辑器帮助（Design：font size、line spacing 等）：<https://www.kickresume.com/en/help-center/resume/>
- Resume.io — How can I customize my resume?：<https://help.resume.io/en/articles/3784640>
- Reactive Resume — Formatting text：<https://github.com/amruthpillai/reactive-resume/blob/7cb690e2194eab92f0e0a090af70a9df5d9cb972/docs/guides/formatting-text.mdx>
- Reactive Resume — Using Custom Styles：<https://github.com/amruthpillai/reactive-resume/blob/dcf1b28c225529dcade20581b1e709b84bda9a6a/docs/guides/using-custom-styles.mdx>
- Google Docs — Keyboard shortcuts：<https://support.google.com/docs/answer/179738>
