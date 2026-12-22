---
title: 通用富文本编辑框、经历 / 项目简化与编辑器内撤销重做
updated: 2026-12-22
---

# 通用富文本编辑框与经历 / 项目简化

本轮在「顶栏内联文字排版 + 外观下拉框」之后完成：

1. 删除编辑器全局撤销 / 重做（桌面顶栏、移动端抽屉、`useEditor` 的跨模块历史）。
2. 新增通用富文本编辑框，对**选中文字**提供格式工具与**编辑器内**撤销 / 重做。
3. 实习 / 工作经历、项目经历改为简化表单，并新增默认关闭的「子模块模式」。

## 1. 数据模型

`lib/resume/schema.ts`：

| 字段 | 所在 | 说明 |
|---|---|---|
| `department` | experience / projects | 所在部门，≤60 字，旧数据缺省为 `''` |
| `location` | projects 新增 | 所在城市，≤40 字；experience 原本就有 |
| `detail` | experience / projects / subprojects | 通用富文本 HTML，≤12000 字符，经白名单清洗 |
| `submoduleMode` | experience / projects | 是否启用子模块模式；新条目与默认模板为 `false` |

旧字段（`role`、`summary`、`tags`、`bullets`、`links`、`url`、`coverUrl`、`featured` 等）仍保留在 schema 与默认模板中：

- 渲染层在 `detail` 存在时使用新字段，不再展示旧标签 / 链接 / 要点；
- 旧数据通过 Zod `preprocess` 自动迁移：
  - 有**具名**子项目的旧数据 → `submoduleMode: true`，每个子项目保留名称 / 角色，旧摘要、要点、标签与链接转成其 `detail`；
  - 只有扁平要点（或没有子项目）的旧数据 → `submoduleMode: false`，扁平要点转成主编辑框的 `<ul><li>`；
  - 旧 `summary` / `tags` / `links` 等也会转成主 `detail` 的段落 / 列表 / 链接；
  - 迁移是幂等的：已有 `detail` 的内容不重新生成。
- 默认模板 sample 显式设置 `submoduleMode: false`，同时把原示例内容写进新的 `detail`，并保留旧字段供既有测试与体检兼容。
- 必填规则不变：experience 仍要求 `org`（公司名称），projects 仍要求 `name`（经历名称）。

### 富文本存储格式

`lib/resume/rich-text.ts` 是唯一实现：

- 允许标签：`div p br b strong i em u s strike ul ol li blockquote a span`；
- 允许属性：`a[href]`（仅 `http` / `https` / `mailto` / `tel`，无协议头补 `https://`，并输出 `target="_blank" rel="noopener noreferrer"`）；块级元素仅允许 `text-align:left|center|right|justify`；
- `<script>` / `<style>` / `<iframe>` 等连同内容丢弃；事件属性、`style` 中的其他属性全部去掉；
- 粘贴只接收纯文本（`text/plain`），再通过 `insertText` 写入，外部 HTML 不会进入内容；
- 渲染端（编辑器、A4 / PDF、展示页）与保存前都过同一个清洗函数；`RichTextView` 是纯展示渲染组件，不提供编辑。

## 2. 富文本编辑框

`components/editor/rich-text-editor.tsx` / `.module.css` 是不依赖第三方编辑器的受控 `contenteditable` 组件：

```ts
value: string        // 清洗后的 HTML
onChange(html)       // 每次输入 / 命令后的 HTML
placeholder, ariaLabel
```

工具栏从左到右：撤销、重做、加粗、斜体、左对齐、居中对齐、右对齐、两端对齐、无序列表、有序列表、减少缩进、增加缩进、插入链接、清除格式。

- **选区格式**：用 `mouseDown` 阻止按钮抢焦点 + 保存 / 恢复 `Range`；命令通过 `document.execCommand` 执行（`bold` / `italic` / `justify*` / `insertUnorderedList` / `insertOrderedList` / `indent` / `outdent` / `createLink` / `removeFormat`）。工具栏按下态由 `queryCommandState` 同步。
- **插入链接**：点击链接图标在工具栏下展开 URL 输入；有选区时把选中文字变成链接，折叠选区时插入 URL 文本；拒绝危险协议并给出内联错误提示。
- **编辑器内撤销 / 重做**：
  - 每个编辑框自己的 HTML 快照栈（最多 100 步）；连续键入 800ms 内合并成一步，格式命令单独成步；
  - 工具栏按钮 + 编辑框聚焦时 `Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z`、`Ctrl+Y`；仅作用于当前编辑框，不监听全局；
  - 外部 `value` 变化（切换条目 / 保存回填）时才重置本地历史；
  - 不再存在全局撤销 / 重做：模块增删 / 排序 / 隐藏 / 重命名、标题、版式、文字排版均**不可撤销**，修改后直接自动保存。
- **数据钩子**（用于测试 / 走查）：`[data-rich-text-editor]`、`[data-rich-text-input]`、`[data-rich-text-toolbar]`、`[data-rich-cmd="bold" | "italic" | "justifyLeft" | "justifyCenter" | "justifyRight" | "justifyFull" | "insertUnorderedList" | "insertOrderedList" | "indent" | "outdent" | "link" | "removeFormat"]`、`[data-rich-undo]`、`[data-rich-redo]`。

### 渲染

- 全局 `app/globals.css` 的 `.rich-text` 提供跨端一致的基础排版：段落、有序 / 无序列表、缩进（`blockquote` 左边距）、链接、加粗 / 斜体 / 删除线、对齐；
- `components/resume/rich-text-view.tsx` 以 `dangerouslySetInnerHTML` 渲染清洗后的 HTML；
- A4 / PDF：`sheet.tsx` 的通用条目与 `CampusEntry` 在 `detail` 存在时走富文本；字号 / 行距 / 正文加粗沿用 `--s`、`--font-scale`、`--line-height`、`--body-weight` 变量；
- 展示页：`showcase.tsx` 的项目详情、时间轴、移动端项目列表显示富文本；卡片摘要取富文本纯文本前 110 字；
- 展示页旧标签 / 要点 / 链接在富文本模式下隐藏；`submoduleMode` 为 `false` 时不展示子模块。

## 3. 简化后的表单

`components/editor/module-editors.tsx` → `ItemFields`：

- **实习 / 工作经历**：公司名称（必填）→ 职位名称 → 所在部门 / 所在城市（两列）→ 工作时间（起止月份）→ 内容（富文本）→ 子模块模式开关；
- **项目经历**：经历名称（必填）→ 你的角色 → 所在部门 / 所在城市 → 工作时间 → 内容 → 子模块模式开关；
- 工作时间固定 `DatePicker precision="month"`：开始 / 结束各弹 12 个月份面板，值统一 `YYYY-MM`；结束支持「至今」；旧天级值编辑时截到月；
- 旧的公司链接、技术栈 / 标签、一句话介绍、封面 URL、链接、展示页精选等字段不再出现在这两个表单；数据保留在 schema 以兼容旧内容与展示页精选排序；
- 子模块模式默认关闭；开启时若原本没有子模块，会自动加一个空子模块；关闭只隐藏、不删除数据；
- 开启后每个子模块仅三个字段：**名称 / 角色 / 通用编辑框**（`SubProjectsEditor`）；支持添加、删除、上移 / 下移、折叠；其它旧字段不再提供 UI；
- 体检定位到旧「要点」目标时：切到对应模块、展开条目；有可见子模块则聚焦对应子模块的富文本编辑框，否则聚焦主编辑框。

## 4. 体检兼容

`checkup.ts` 在条目仍有非空旧 `bullets` 时沿用自己的逻辑（默认模板与旧数据迁移就绪）；当某条目没有旧要点时，改为读取富文本里的 `<li>`（主编辑框，以及启用子模块模式时的各子模块 `detail`），生成同样的要点质量提示与定位目标（主编辑框的 `subId` 为空字符串）。

## 5. 验证

- 单测：`tests/rich-text.test.ts` 覆盖白名单清洗、空值 / 链接归一化、默认新字段、旧数据迁移、富文本列表进入体检；`tests/editor.test.ts` 重写为无全局历史后的 reducer 行为。
- 浏览器走查脚本（gitignored）：`prototypes/_shots/editor-type-audit/inspect-richtext.mjs`、`richtext-interactions.mjs`，分别检查简化表单 / 月份日历 / 工具栏，和真实选区加粗 / 斜体 / 对齐 / 列表 / 缩进 / 链接 / 撤销重做 / 落库。
- `scripts/smoke.mjs` 新增表单简化、默认非子模块模式、月份日历、工具栏、选区加粗与编辑框内撤销重做、子模块三字段等断言；删除全局撤销重做 / 移动端撤销按钮 / 旧要点输入框相关断言。
