---
title: P0 实施与验证报告
updated: 2026-12-22
status: completed
---

# P0 实施与验证报告

对应提案：[产品与前端 UI/UX 优化方案](product-uiux-optimization.md) 阶段一（P0，共 10 项）。2026-12-18 全部完成。

> **语义基线（2026-12-22）**：ResuMate 是自部署、自管理的私有简历编辑平台，默认不对外开放；全站只有一个权限级别：**持有项目密钥＝拥有全部权限**。不存在公开 / 发布 / 访客 / 只读角色，也没有发布状态；`/r/[slug]` 是简历的 HTML 展示页，打开条件就是项目密钥鉴权。本文是 2026-12-18 的历史实施记录，正文里的「公开」「发布」「草稿」「访客」「只读」等词均属旧模型，不代表当前语义。

## 1. 验证环境

- Windows 11 + Git Bash；headless Edge（`scripts/smoke.mjs` 默认浏览器）；Node v26。
- 端到端验证在**临时副本**里做 standalone 构建：`%LOCALAPPDATA%\Temp\resumate-stage4`（源码来自 `git ls-files -co --exclude-standard`，`node_modules` 用 robocopy 复制），独立临时 SQLite（`data-test/resumes.db`），端口 `http://127.0.0.1:3100`，`ADMIN_PASSWORD` 走环境变量。
- **未触碰**本机 `:3000` dev server 与仓库真实 `data/` 目录；每轮结束 taskkill 3100 并删除临时副本与日志。
- 临时副本构建时 Google Fonts 不可达（`next/font/google` 拉不到 Noto Serif SC），按既有约定**只在临时副本**把 `app/layout.tsx` 的字体调用替换为 `{ variable }` 变量桩（仓库文件未改），因此验证截图使用系统回退字体。
- 视觉复核：P0-1、P0-2、P0-3 做过「截图 + 视觉模型复核」；从 P0-6 起本机 Hermes 的视觉工具因代理环境报错（`Unknown scheme for proxy URL (socks4://127.0.0.1:1080)`）不可用，改为 DOM / 计算样式 / 几何测量断言，并保留截图供人工查看（`hermes/cache/scratch/shots-*`）。

## 2. 自动化结果（最终提交前状态）

| 检查 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `npm run typecheck` | 0 error |
| Lint | `npm run lint` | 0 error / 5 warning（均为既有的 `<img>` 的 `@next/next/no-img-element`） |
| 单元 / 集成测试 | `npm test` | 77 tests / 77 pass / 0 fail |
| 端到端冒烟 | `SMOKE_BASE=http://127.0.0.1:3100 ADMIN_PASSWORD=… SMOKE_SERVER_LOG=… node scripts/smoke.mjs` | ALL PASS（连跑两遍，无偶发失败） |
| 服务端日志 | 同上 `SMOKE_SERVER_LOG` | 0 处 `unstable value` / `Error:` / `⨯` |

`npm test` 覆盖：schema / IR / reducer / 会话 / 导入导出 / 数据访问（含复制简历）/ 升级迁移 / 上传与 URL 规范化 / 首启完成度 `readiness`（7）/ 体检 `checkup` / 要点质量 `bullet-quality` / 模块状态 `module-status`（7）/ 后台列表 `library`（6）。

`scripts/smoke.mjs` 新增断言分布在：统一状态区与首次发布任务条、更多菜单、发布成功面板、简历体检（含定位聚焦）、左栏模块状态、外观 / 预览关系说明、后台列表（搜索 / 状态筛选 / 排序 / 卡片动作 / 复制对话框 / 菜单删除 / API 409·400）、公开页（首屏静态可读、无 `aria-live`、行动优先级、「样式」菜单、reveal 静态兜底、桌面轮播、详情 `aria-modal` 与焦点归还）、草稿预览（「打印草稿页」）、移动端编辑器（390px 顶栏五控件 / 抽屉工具区 / A4 预览切换）、移动端公开页（项目垂直列表 / 查看详情 / Esc 还焦点）。

## 3. 逐项结果

| # | 项目 | 关键验证结果（真实运行） |
|---|---|---|
| 1 | 编辑器顶部状态重构 | 状态位 `data-phase` 全流程切换正常：`draft → saving → saved → publishing → synced / changed`，失败态可点；「更多」菜单含打印 / PDF、下载 PDF（发布后）、导出、退出、删除；桌面 1440 与窄屏 360–1920 共 17 档宽度扫描无横向溢出（期间修掉 `ui.module.css` 的 `.btn`/`.badge` 同权重覆盖与 `.app` grid 列被 min-content 撑开两个真问题） |
| 2 | 首次发布任务条 | 空白模板完成度 0/5 可达各步骤；发布后任务条消失；`HEAD /r/[slug]/resume.pdf` 轮询就绪；无姓名 / 无可展示内容时发布前确认 |
| 3 | 简历体检面板 | 左侧栏独立「体检」标签；示例模板 `warn`「3 项建议完善」3 条 issue，空白模板 `fail`「1 处无法展示 · 1 项建议完善」2 条 issue；「定位」后焦点落在对应输入框 / `textarea.bullet-input[data-bullet-index="0"]`；发布状态联动；390px 下抽屉 300px、主栏 390px 无溢出 |
| 4 | 后台搜索、筛选、排序 | 列表 3 卡（已发布 / 有修改 / 未发布）：搜索按标题 / slug 过滤；筛选计数「全部 3 / 已发布 1 / 有修改 1 / 未发布 1」；无结果出空状态 + 清除恢复；排序最近更新 / 最近创建 / 标题切换正确 |
| 5 | 复制简历 | 卡片菜单 →「复制为新简历」对话框默认标题带「副本」、slug `-copy`、默认沿用外观；slug 冲突实时提示并禁用提交；提交后跳编辑器（草稿、未发布、沿用 `academic` + `editorial`、内容为最新草稿）；API slug 冲突 409、空标题 400、不存在的接口 404；菜单删除落库 404 |
| 6 | 模块状态提示 | 示例模板：个人信息 `✓ 完整`（ok 绿）、教育 `1 条`、实习 `2 条`、项目 `3 条`、技能 `3 组 · 11 项`、证书 / 语言 `2 条`、自定义 `已隐藏`；点隐藏实习 → `已隐藏` 并带隐藏样式，点回 → `2 条`；空白模板：个人信息 `! 未完善`（warn 琥珀加粗），其余 `空`；390px 抽屉内状态一致、无溢出 |
| 7 | 编辑器移动端操作栏重构 | 390px 顶栏实测：`☰ 44px`、`个人信息 98px`、`未发布修改 78px`、`预览 44px`、`发布修改 98px`，无重叠、无横向溢出；360px 模块名截断到 68px 仍不溢出；桌面控件（返回后台 / 标题输入 / 更多 / A4 预览 / 撤销）在顶栏隐藏；抽屉 320px，底部工具区含标题输入、返回后台、撤销、重做、A4 预览、打印 / PDF 预览、下载 PDF、导出 JSON、退出登录、删除简历，9 行全部 44px；切到「体检」标签工具区仍在；点「A4 预览」抽屉关闭并打开纸面预览浮层；1440px 桌面端与改版前一致 |
| 8 | 公开页核心信息减少动效依赖 | 1440px：姓名 / 摘要 opacity 1、字符动画结束 `transform` 归零、`heroTitle` 无 `aria-live` 且 `srOnly` 文本为完整职位串、行动顺序 `简历 PDF(primary) → 联系我 → 看项目`、`details[data-style-menu]` 默认折叠含 4 个主题选项、选择「午夜」后应用并收起、最末 `.reveal` 元素 opacity 1；`prefers-reduced-motion: reduce` 下字符 / 区块动画均为 `none` 且各段 opacity 1 |
| 9 | 项目轮播线性降级 | 桌面：`.carousel` 显示、3 张卡片、`.projectList` 隐藏；手动切到第 2 张后静置 7 秒仍是第 2 张（无自动轮播）；点卡片开详情 `role=dialog aria-modal=true`、焦点在关闭按钮、Esc 后焦点回到 `[data-card="0"]`。390px：轮播 `display:none`、列表 `display:flex` 3 项（每项有标题、摘要、标签、44px「查看详情」）；点列表第 2 项打开同一详情（面板在视口内 `top=0..319`、关闭按钮 44×44 在视口内、焦点在关闭按钮、`detailBody overflow-y:auto`）；Esc 后焦点回到 `[data-project-open="1"]`；无横向溢出 |
| 10 | 明确 PDF、展示页和草稿预览的关系 | 编辑器 `[data-preview-note]` 文案（纸面预览用于打印和 PDF / 展示页预览用于公开链接）、外观区说明含「下载的 PDF 按已发布内容生成」、发布成功面板 `[data-publish-note]` 含公开链接与 PDF 来源及草稿预览仅登录可见；草稿预览 Hero 显示「打印草稿页」且无 `/resume.pdf` 链接，横幅含「下载的 PDF 也来自已发布内容」 |

## 4. 实施过程中发现并修掉的问题

- `ui.module.css` 的 `.btn` / `.badge` 与编辑器同权重规则按加载顺序覆盖，导致窄屏隐藏规则失效、顶栏撑宽整页 → 提高选择器权重（`.topbarRight .undoBtn` 等）并把 `.app` 列轨道改为 `minmax(0, 1fr)`。
- 编辑器 `<Link>` 主按钮漏了 `s.link` 基类，图标与文字挤在一起 → 补基类并提高 hover 权重。
- 跨 CSS Modules 文件覆盖类名不生效（哈希不同）：移动端发布按钮文案被 `ui.module.css` 的 `.btnLabel { display:none }` 藏掉（只剩 36px 宽图标）→ 给按钮文案加编辑器自己的类并提权重。
- CSS Modules 空规则被生产构建裁掉：`.reveal {}` 让 `s.reveal` 变成 `undefined`（类名里出现字面量 `undefined`）→ 改为 `.reveal { opacity: 1; }`。
- 冒烟脚本在 `/admin` 客户端组件水合前注入输入事件被重置（偶发失败）→ 交互前等 React fiber 挂载。
- 移动端从项目列表底部打开详情，页面变短后 `scrollY` 被钳制导致面板顶部跑到视口外 → 按 `getBoundingClientRect()` 用 `scrollBy` 滚回可见。
- 冒烟用 `getBoundingClientRect` 卡 44px 被入场动画 `scale(.985)` 瞬时误判 → 改用 `offsetWidth / offsetHeight`。

## 5. 取舍与遗留

- **取消项目轮播自动播放**：按文档「默认不自动轮播，或提供明确暂停控制」选前者（手动轮播 + 移动端列表），同时消除布局跳动与遮罩上的暂停控制需求。
- **主题切换**收进右上角「样式」`details` 菜单，切换只在当前页面临时生效（与改版前一致，未持久化）。
- **详情面板**有 `aria-modal` 与面板内 Tab 焦点循环，但未给背景加 `inert`。
- **未做（P1 / 后续）**：后台「专注模式」独立开关、模块键盘排序（上移 / 下移 / Alt+↑↓）、重命名统一入口、TOC 默认显示当前章节文字与移动端固定目录按钮、图片稳定尺寸 / 失败 fallback / `next/image` 评估、中英双语、AI（P2）。

## 6. 复现

```bash
npm run typecheck && npm run lint && npm test

# 临时副本 standalone 构建（示例）
STAGE="$LOCALAPPDATA/Temp/resumate-stage4"
mkdir -p "$STAGE" && git ls-files -co --exclude-standard -z | tar --null -cf - -T - | (cd "$STAGE" && tar -xf -)
# 复制 node_modules，若 Google Fonts 不可达在副本里把 app/layout.tsx 的 next/font/google 换成变量桩
cd "$STAGE" && npm run build
cp -r public .next/standalone/public && mkdir -p .next/standalone/.next && cp -r .next/static .next/standalone/.next/static
mkdir -p .next/standalone/db && cp -r db/migrations .next/standalone/db/migrations
cd .next/standalone && DATABASE_PATH="$(cygpath -w "$STAGE/data-test/resumes.db")" ADMIN_PASSWORD=… PORT=3100 HOSTNAME=127.0.0.1 SITE_URL='http://127.0.0.1:3100' TZ='Asia/Shanghai' node server.js

# 另一个终端
SMOKE_BASE=http://127.0.0.1:3100 ADMIN_PASSWORD=… SMOKE_SERVER_LOG=… node scripts/smoke.mjs
```
