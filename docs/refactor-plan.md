---
title: 重构记录与实施结果
updated: 2026-12-22
status: implemented
---

# 重构记录与实施结果

> 2026-12-21：R-001 ~ R-005 已按用户确认的方案全部实施，并完成类型检查、Lint、单测、端到端冒烟与浏览器验证。
> 上半部分保留当时的决策记录（含最初「先记录、待明确指令再执行」的约定）；各条的「执行结果」是最终落地情况。附录 B 是改造前的登录现状，仅供对照。
> 功能影响分析见 [功能盘点与重构影响地图](feature-inventory.md)；当前功能以根 README 为准。
>
> **语义基线（2026-12-22）**：ResuMate 是自部署、自管理的私有简历编辑平台，默认不对外开放；全站只有一个权限级别：**持有项目密钥＝拥有全部权限**。不存在公开 / 发布 / 访客 / 只读角色，也没有发布状态；`/r/[slug]` 是简历的 HTML 展示页，打开条件就是项目密钥鉴权。本文是重构当时的记录，正文（包括用户原话与状态说明）里的「公开」「发布」「草稿」「访客」「只读」等词只描述旧模型或当时的删除对象，不代表当前产品语义。

## 状态说明

- `已记录 · 待确认`：用户已提出意向，但范围 / 方案还需要确认
- `已记录 · 待执行`：范围已明确，等用户给出开始执行的指令
- `已执行`：已改完并验证（执行时补充改动文件与验证结果）
- `已取消`：用户明确不做

## 需求清单

### R-001 删除打印功能

- **提出时间**：2026-12-21
- **用户原话**：「打印功能可以先删除」
- **状态**：✅ 已执行（2026-12-21）
- **执行结果**：删除 `/r/[slug]/print`（页面、样式、打印按钮）及展示页 / 编辑器 / 后台 / 发布面板里的全部打印入口；**保留 PDF 下载**——新增内部只读模板 `/internal/pdf/[slug]`（`app/internal/pdf/[slug]/page.tsx`，noindex、无用户入口），`lib/resume/pdf.ts` 改为让无头 Chromium 打开它；发布面板 PDF 失败时改为提示稍后重试 + 重试下载。E2E 验证 `/r/<slug>/print` 404、PDF 仍能生成并下载。原「待确认」问题由实施时采用的方案回答：打印删除，PDF 保留。
- **已知牵连**：当前的「打印」和「PDF」不是两条完全独立的链路——
  - `app/r/[slug]/print/page.tsx` 是用户点「打印」打开的页面；
  - 同一个 `/r/[slug]/print` 也是服务端生成 PDF 时 Chromium 打开的模板页（`lib/resume/pdf.ts` 里 `page.goto(.../print)`）。
- **执行前需要确认的范围（三选一）**：
  1. **只删打印相关的用户入口和打印页，同时保留 PDF 下载**：不能直接删 `/print`；需要先为 PDF 拆一个内部专用打印模板 / 路由，或者改变 PDF 渲染方式。展示页「打印」按钮、编辑器与后台的「打印 / PDF 预览」、发布失败面板里的「打印页」按钮、草稿 Hero 的「打印草稿页」都要逐一处理。
  2. **删除所有打印功能，并连带删除 PDF 导出**：一起删 `/print`、PDF 生成与下载、发布面板 PDF 状态、Docker 里的 Chromium / Noto CJK 等，边界最干净、改动最大。
  3. **只删普通用户看到的「打印」入口，保留内部 `/print` 给 PDF 用**（相当于第 1 种的简化做法，但 `/print` 链接仍会暴露给知道地址的人）。
- **潜在触点（仅供执行时参考）**：
  - 展示页 `components/showcase/showcase.tsx` 的工具栏「打印」、Hero「打印草稿页」、草稿提示条
  - `app/r/[slug]/print/page.tsx`、`print-button.tsx`、`print.module.css`
  - 编辑器「更多」里的「打印 / PDF 预览」、移动端工具区同名入口
  - `PublishSuccessPanel` 的 PDF 轮询 / 失败时候的「打印页」按钮
  - 后台卡片菜单「打印 / PDF 预览」、无简历时的展示页空状态文案
  - `lib/resume/pdf.ts`、`app/r/[slug]/resume.pdf/route.ts`、publish route 的 `after(ensurePdf)`
  - `Dockerfile` 的 Chromium 与 Noto CJK 字体、相关环境变量
  - `tests/`、`scripts/smoke.mjs`、README / 文档中的相关断言与说明
- **待用户回答**：这里的「打印功能」是否包含「简历 PDF 下载」？（截至 2026-12-21 本次记录仍未确认）

### R-002 删除导入 JSON / 导出 JSON 功能

- **提出时间**：2026-12-21
- **用户原话**：「导入JSON和导出JSON功能我需要你更详细的描述一下两个是用来干什么的我再决定要不要更改。」
- **用户决定**（2026-12-21）：「导入导出JSON功能可以删除，先记录」
- **状态**：✅ 已执行（2026-12-21）
- **执行结果**：删除 `app/admin/import-button.tsx`、`app/api/resumes/import/route.ts`、`app/api/resumes/[id]/export/route.ts`、`lib/resume/portable.ts`、`tests/portable.test.ts`；后台顶部 / 首启引导 / 编辑器「更多」/ 后台卡片菜单里的导入导出入口全部移除；单测更新为 72 个（全通过）；冒烟确认 `/api/resumes/:id/export` 404、`POST /api/resumes/import` 不再可用（被动态 `[id]` 路由挡成 405）。README 与 smoke 已同步。
- **执行范围（记录）**：
  1. 删除后台顶部「导入 JSON」入口，以及空库首启引导里的「导入 JSON / 选择文件」入口；
  2. 删除编辑器「更多」与后台简历卡片菜单里的「导出 JSON」入口（含移动端工具区同名入口）；
  3. 删除 `POST /api/resumes/import`、`GET /api/resumes/:id/export` 两个接口；
  4. 清理仅为导入 / 导出服务的代码、测试和文档（`lib/resume/portable.ts` 是否还有别的用途要在执行时检查；现有引用集中在导入导出与测试）；
  5. 同步更新 `tests/portable.test.ts`、`scripts/smoke.mjs`、README / 文档中的相关断言与说明。
- **不包含**：打印 / PDF 链路（仍归 R-001，待确认）；其他简历功能（编辑、发布、展示、复制等）不动。
- **详细说明**：见本文件「附录 A」。
- **执行时注意**：导入 / 导出与打印、PDF 没有代码依赖，可独立删除；不要顺手改到其他功能。

### R-003 简历预览按 A4 分页：超过一页就拆成多页展示

- **提出时间**：2026-12-21
- **用户原话**：「简历预览，按照A4大小，如果超过了就分割一页展示。记录」
- **状态**：✅ 已执行（2026-12-21）
- **执行结果**：新增 `components/resume/paginated-sheet.tsx` + `paginated-sheet.module.css` 以及 `SheetFlow`；编辑器右栏改为 `PaginatedSheet`，A4 页面 420×594、版心 360×530，超出自动续页并显示总页数 / 「第 x / N 页」。经典 / 极简 / 学术用 CSS 多栏分页（条目 / 子项目 / 页眉 `break-inside: avoid`，标题 `break-after: avoid`）；双栏经典用连续两栏纸面纵向切片，保留并排侧栏。默认样例实测经典 3 页、双栏 2 页、极简 3 页、学术 3 页；切换版式与改变内容后自动重算。
- **需求要点（记录）**：
  1. 编辑器里的简历预览要按 A4 纸张尺寸展示；
  2. 内容超过一页时，自动在分页处拆开，显示为第 1 页、第 2 页……多张 A4 页（连续纵向排列），而不是一张无限变长的纸；
  3. 边距 / 版心与当前纸面版式保持统一，不能因为分页改变已有版式的视觉。
- **现状**：编辑器的 A4 预览（`components/editor/editor.tsx` 右栏）当前是一个连续的 `Sheet`（固定 A4 比例宽度 + CSS `zoom` 缩放），没有多页模型；浏览器的分页目前只发生在真实打印时（`@page A4 / 12mm`）。因此这是**预览层的新能力**，不是改个开关。
- **执行前待确认的细节**：
  1. 分页时是否允许一行文字 / 一个条目的内容跨页拆开，还是尽量把整个条目 / 子项目挪到下一页（避免标题落在页底）？第一版可以采用哪种简单规则？
  2. 编辑器缩放（70%–140%）与「当前模块高亮 / 定位滚动」如何跨页保留？
  3. 如果 R-001 保留了 PDF 或打印：分页结果是否必须与打印页 / PDF 的实际分页一致？（若保留，建议使用同一套分页规则，避免预览 2 页、打印 3 页；若全部删除，则只针对编辑器预览。）
- **潜在触点（仅供执行时参考）**：`components/editor/editor.tsx` 的右栏预览（`previewScroll` / `previewInner` / `zoom` / `Sheet`）、`components/resume/sheet.tsx` 与 `sheet.module.css`、与 `Sheet` 共用版式的打印页（若保留）、`scripts/smoke.mjs` 中 A4 预览相关断言、README / 文档。
- **依赖**：与 R-001 的打印 / PDF 取舍有关；与 R-002 导入导出无关。

### R-004 首页改为 LOGO + 功能介绍 + START 入口；管理页与功能 API 使用启动时生成的密钥

- **提出时间**：2026-12-21
- **用户原话（初次）**：「首页和简历管理页，功能重复，我不需要额外的首页简历列表展示，首页先更改为LOGO展示和功能简要描述，可以做一些有意思的交互。提供登录按钮，将项目更改为需要登陆使用。项目的登录逻辑我需要你详细描述一下现在是怎么做的，我来决定改成什么样。记录」
- **用户原话（补充方案）**：「目前不需要引入完整的登录体系，维持当前密钥的形式，密钥是项目启动时生成，密钥唯一。这个密钥用于进入简历管理页，以及实际功能的后端API鉴权。首页按钮不显示登录，使用英文START，点击如果是第一次启动项目，就先生成一个密钥，要求用户复制保存。后续点击START后，展示密钥输入框，输入确认后，进入管理页，来使用项目功能。记录」
- **状态**：✅ 已执行（2026-12-21）
- **已确定的方案（记录）**：
  1. **不引入完整登录体系**：没有用户名 / 注册 / 多用户 / 角色 / 账号数据库；沿用「单一密钥 + 签名会话 Cookie」的形式。
  2. **密钥在项目启动时生成，密钥唯一**：项目只有一个有效密钥，不用用户在 `.env` 里人工设置 `ADMIN_PASSWORD`。
  3. **密钥的用途**：进入**简历管理页**，以及**实际功能的后端 API 鉴权**。
  4. **首页**：
     - 取消首页的已发布简历列表 / 简历索引展示（包括「只有一份已发布简历就直接跳到 `/r/<slug>`」的现状）；
     - 首页改为 **LOGO 展示 + 功能简要描述**，可以加入一些有意思的交互；
     - 首页入口按钮**不显示「登录」**，按钮文案使用英文 **`START`**。
  5. **点击 START 的流程**：
     - **第一次启动项目**：点击 START → 先生成一个密钥 → 要求用户**复制保存**；
     - **之后**点击 START：展示**密钥输入框** → 输入并确认正确 → 进入**管理页**（`/admin`）使用项目功能。
- **执行结果（2026-12-21）**：
  - `lib/auth/key-store.ts`：启动时 `ensureAuthRecord()`（由 `instrumentation.ts` 调用）在 `data/auth-key.json` 首次生成 32 位随机密钥并持久化（`AUTH_KEY_PATH` 可覆盖位置，mode 0600）；重启沿用；记录 `claimedAt`。另外在 auth 路由里也有 ensure 兜底。删除该文件并重启会生成新密钥（旧会话失效）。
  - `lib/auth/session.ts` 改为由持久化密钥派生 HMAC Cookie 会话；删除开发免登录和 `ADMIN_PASSWORD` 依赖；`proxy.ts` / `guard.ts` 的未解锁跳转改为 `/?start=1&next=…`；`app/api/auth/login` 接受 `{ key }`；新增 `app/api/auth/start`、`app/api/auth/claim`、`lib/auth/cookie.ts`；`/api/health` 返回 `{ auth: { required: true, claimed } }`；旧 `/login` 由 `next.config.ts` redirects 307 到 `/?start=1`，删除登录表单页面。
  - 新首页：`app/page.tsx` + `app/home-landing.tsx` + 重写 `app/home.module.css`。LOGO / 大标题 / 功能简介 / 四张可切换演示卡（模块化、A4 分页、主题版式、发布 PDF）/ 指针轻微 3D 倾斜 / 两个 `START` 按钮（顶栏 + 首屏）；点击后弹出无障碍 `role=dialog aria-modal` 弹层：首次展示密钥 + 复制 + 勾选已保存 → 进入管理页；之后显示 `type=password` 密钥输入框，错误有提示，受保护页面跳转回来会带 `next` 自动打开弹层并回到原地址。无「登录」按钮文案。
  - 公开范围按「管理端需密钥」落地：`/`、`/?start=1`、公开 `/r/[slug]` 与其 PDF、上传图片读取、SEO / health、auth START 流程保持公开；`/admin`、`/edit/*`、草稿预览、全部数据读写 API 需要管理会话。密钥、`.env.example`（删除 ADMIN_PASSWORD、加 AUTH_KEY_PATH 说明）、docker-compose、CI、Dockerfile、README 已同步。
  - 实测：首次 `/admin` → `/?start=1&next=%2Fadmin` 自动弹 setup；复制后勾选 → `/api/auth/claim` 设置 Cookie → `/admin`；新浏览器 START → 密钥输入 → 错误密钥显示「密钥不正确」→ 正确后进管理页；登出回首页再点 START 会再次要求输入；Esc 关闭并还焦点。冒烟中覆盖 START 识别已有会话、首次 claim、错误密钥 401、正确 key 登录。
- **当前现状（供对照）**：
  - `app/page.tsx` 目前是公开的「已发布简历索引」：1 份已发布 → 直接跳到 `/r/<slug>`；多份 → 档案卡片列表；0 份 → 空状态 + 进后台的入口。
  - 当前的登录密钥来自人工配置的环境变量 `ADMIN_PASSWORD`，**不是启动时生成**；`lib/auth/session.ts` 由它派生签名密钥。详细现行机制见附录 B。
  - `/admin`、`/edit/[id]` 与所有管理 API 现在已经需要登录；`proxy.ts` 的 matcher 目前不包含 `/`。公开的还有展示页 `/r/[slug]`、打印页、已发布 PDF、上传图片读取、health、robots / sitemap、登录页。
  - `listPublished()` 目前还被 `app/sitemap.ts` 使用；`home-stage.tsx`、`home.module.css`、`components/megastructure/*` 是当前首页的视觉资产。
- **当时待确认的细节（最终采用的取舍）**：
  - 最终选择：**首次启动生成一次并持久保存**，后续重启沿用；首次密钥在 `claimedAt === null` 时点 START 可再次查看（方便没保存的人），确认后只接受输入；重置 = 删除 `data/auth-key.json` 并重启；`ADMIN_PASSWORD` 完全不再读取；沿用 7 天 Cookie、SameSite=Strict、登录限速；密钥文件损坏不会被静默覆盖。以下为当时原样记录：
  1. **密钥的生命周期 / 持久化**：按「第一次启动时生成一次并持久保存，之后重启沿用；START 之后只要求输入」理解是否准确？还是每次进程重启都重新生成（那样重启后旧密钥失效、需要重新复制）？存在哪里（如 `data/` 下的密钥文件或数据库）、用什么权限保护？
  2. **首次展示与安全**：密钥生成后在哪里展示（首页首次 START 的弹窗 / 页面）？是否只展示一次、必须确认已复制才能继续？如何避免公网上线后第一个点 START 的陌生人抢先看到密钥？丢失密钥后如何重置 / 重新生成？
  3. **START 登录的实际载体**：在首页内用弹窗 / 浮层完成密钥输入，还是跳转到独立页面（复用 `/login`）？进入管理页是固定 `/admin` 吗？
  4. **旧 `ADMIN_PASSWORD` 环境变量**：改造成启动时生成密钥后是否完全废弃？已有部署的设置如何迁移 / 兼容？旧会话是否全部失效？
  5. **鉴权边界**：管理页与「实际功能的后端 API」明确要密钥；编辑器页面 `/edit/[id]`、草稿预览（`?draft=1`）属于管理侧应一并保护；**公开简历展示页 `/r/[slug]`（以及保留时的打印 / PDF）是否仍对访客公开？** 公开的 `robots.txt` / `sitemap.xml` / `/api/health` / 登录相关接口是否作为例外保留？
  6. **会话细节**：沿用现行 7 天签名 Cookie（改密钥则所有会话失效）、登录限速、SameSite=Strict 等机制是否都不变？密钥由启动时生成后，签名派生方式是否沿用「由密钥派生」？
  7. 「一些有意思的交互」的风格与程度、旧首页视觉资产（巨构背景、倾斜卡片等）是否复用到新首页。
- **潜在触点（仅供执行时参考）**：`app/page.tsx`（及 `home.module.css`、`home-stage.tsx`，`megastructure` 可能复用）；新增加 `START` 按钮与首次密钥生成 / 展示 / 输入流程；`lib/auth/session.ts` 的密钥来源（从环境变量改为启动时生成并持久化）；新增加密钥的生成 / 持久化 / 重置（启动钩子 `instrumentation.ts` 或数据目录）；`app/login/page.tsx` / `login-form.tsx`（文案与流程复用或替代）；`app/api/auth/login/route.ts`；`proxy.ts` 的保护范围；README / smoke / tests / 文档。
- **依赖**：与 R-001（打印 / PDF 是否保留）相关（若公开页 / PDF 的公开性调整）；与 R-002、R-003 无直接依赖。

### R-005 删除发布功能（保存即生效；所有简历内容仅管理会话可见）

- **提出时间**：2026-12-21
- **用户原话**：「当前情况下发布功能已失效，可以删除。」随后说明产品理由：「发布的功能从产品角度来看，再我的项目中没有意义，项目由唯一密钥进行鉴权登录，所以理论上来说，能够进入管理页的就有权限看所有的简历。所以发布的功能再项目中无用」
- **状态**：✅ 已执行（2026-12-21）
- **采用的理解**：项目由唯一管理密钥鉴权，能进管理页的人就能看所有简历，因此不再存在草稿 / 已发布两态，也不再有匿名「公开链接」视角。保存即生效；展示页、PDF、上传图片读取与内部 PDF 模板一并改为仅管理会话可见；不保留公开展示 / SEO 入口。
- **执行结果**：
  - **数据层**：`db/schema.ts` 删除 `publishedContent` / `publishedAt`；新增迁移 `0003_drop_publish_state.sql`（`ALTER TABLE resumes DROP COLUMN ...`）；旧库升级保留当前 `content`，已发布与从未发布的内容都按当前内容读取。`lib/resume/repo.ts` 删除 `Publication` / `ResumeDraft` / `publishResume` / `getPublishedBySlug` / `getPublishedState` / `listPublished`，新增 `getResumeStateBySlug`；复制简历只复制当前内容。
  - **路由 / 鉴权**：删除 `app/api/resumes/[id]/publish/route.ts`；删除 `?draft=1` 草稿预览分支。`/r/*`（展示页与 PDF）全部纳入 `proxy.ts` 保护；页面与 Route Handler 内用 `requireAdminPage` / `requireAdminApi` 再校验；`/api/uploads/<name>` 读取也需要管理会话；`/internal/pdf/[slug]` 加登录校验，`lib/resume/pdf.ts` 生成 PDF 时自签一张会话 Cookie 供 Puppeteer 使用。`sitemap.ts` 只列首页、`robots.ts` 屏蔽 `/r/`、展示页统一 `noindex` 且移除结构化数据（删除 `lib/resume/seo.ts`）。
  - **编辑器**：删除顶栏发布按钮、首次发布任务条、发布成功面板、发布 / 发布失败状态与发布队列；只保留 `保存中` / `已保存` / `保存失败 · 点击查看原因`。下载 PDF 在「更多」/ 移动端工具区常驻；外观说明、预览说明与体检文案同步更新。
  - **后台 / 体检**：删除状态筛选、计数、卡片发布状态与草稿预览菜单；卡片菜单直接打开展示页；复制对话框与删除确认文案更新。`lib/resume/library.ts` 删除 `cardStateOf` / `countByState`，只保留搜索 + 排序。`checkup.ts` 删除「公开可见性」分组、`unpublished-changes` 与 `publish` 定位目标；`readiness.ts` 仅保留 `getBasics` / `hasName` / `hasContact`。
  - **PDF**：不再由发布触发 `after(ensurePdf)`；下载时按 `updatedAt` 判断是否从当前内容重新生成；PDF 路由与内部模板都需要管理会话。
  - **首页 / 文案**：功能卡改为「展示页 · PDF」，演示文案改为 `SHOWCASE & PDF` / `已保存 · SYNCED`；清理发布、公开、草稿相关文案与注释。
  - **测试 / 文档**：单测 72 → 64（删除发布相关断言，新增「保存即生效」与升级迁移删列测试）；`scripts/smoke.mjs` 改为「保存即展示、展示页 / PDF / 图片需登录、无发布 UI」流程；README 的「草稿与发布」章节重写为「保存与展示（无发布流程）」，路由、访问控制、SEO、PDF、后台、体检、目录与 smoke 说明同步。
- **验证（2026-12-21）**：`npm run typecheck` 通过；`npm run lint` 0 error；`npm test` 64 / 64 通过；隔离全新数据库的 dev 实例 smoke ALL PASS（126 项），生产构建后全新库 smoke 128 项 ALL PASS（含首次 START 领取、展示页 / PDF / 图片 / 内部 PDF 模板未登录 307 或 401、无发布 UI、保存即展示、PDF 按需生成、发布 / 导入 / 导出 API 已删除等断言）；旧库迁移测试验证两列被删除且内容保留；实际 `data/resumes.db` 迁移后两列已删除、两份简历仍在，登录后展示页 / PDF 可访问、未登录 307。
- **取舍**：不再有公开展示页、公开 PDF 链接与 SEO；不再有历史发布快照 / 回滚；PDF 改为首次下载时按需生成（可能比发布时预生成慢一拍）；`?draft=1` 旧链接不再有特殊含义。

## 当时的操作约定（历史记录；2026-12-21 已收到实施指令并完成）

1. 现在只记录需求，不执行修改。
2. 用户明确告知要改哪些点、并给出执行指令后，再改代码。
3. 执行时须先检查本文件里对应的范围与待确认问题是否已解决；执行完更新状态、改动文件、验证结果。
4. 未列入本文件的想法属于讨论，不视为执行项。

## 变更记录

| 日期 | 事件 |
|---|---|
| 2026-12-21 | 创建本文件；记录 R-001「删除打印功能」；R-002 等待导入 / 导出 JSON 的决策。未改业务代码。 |
| 2026-12-21 | 用户决定：删除导入 JSON 与导出 JSON 两个功能，记为 R-002「已记录 · 待执行」。仍未改业务代码。 |
| 2026-12-21 | 记录 R-003：简历预览按 A4 分页，超过一页拆成多页展示；待确认分页规则与打印 / PDF 的关系。未改业务代码。 |
| 2026-12-21 | 记录 R-004：首页改为 LOGO + 功能介绍 + 登录按钮，取消公开简历列表；项目改为需登录使用；附「当前登录逻辑」详细说明（附录 B）供用户决策。未改业务代码。 |
| 2026-12-21 | 用户补充 R-004 的认证方案：不引入完整登录体系，沿用单一密钥；密钥在项目启动时生成且唯一，用于管理页与实际功能 API 鉴权；首页入口按钮改为英文 `START`，首次启动点击后生成密钥并要求复制保存，之后点击显示密钥输入框，确认后进入管理页。未改业务代码。 |
| 2026-12-21 | 用户完成前端主题同步并要求实施 R-001 ~ R-004：全部执行（见各条执行结果）；typecheck / lint（0 error）/ 单测 72 / E2E smoke ALL PASS；浏览器补测首次 START、密钥登录、四版式分页。 |
| 2026-12-21 | 用户确认发布功能无产品意义并决定删除：新增并执行 R-005——保存即生效、删除发布两态与发布 UI；展示页 / PDF / 上传图片读取改为仅管理会话可见；迁移 0003 删除发布两列；typecheck / lint（0 error）/ 单测 64 / smoke ALL PASS。 |

---

## 附录 A：导入 / 导出 JSON 是干什么的

### A.1 导出 JSON（单份简历的「便携备份」）

- **入口**：编辑器顶栏「更多 → 导出 JSON」；后台简历卡片「更多 → 导出 JSON」。
- **动作**：下载一个名为 `<slug>.resumate.json` 的文件。它是**一份简历的快照文件**，不是整站备份。
- **文件内容**：

  ```json
  {
    "format": "resumate",
    "version": 1,
    "exportedAt": "导出时间",
    "resume": {
      "id": "内部 id",
      "title": "简历标题",
      "slug": "公开地址的 slug",
      "theme": "主题",
      "layout": "版式",
      "content": { "modules": ["当前正在编辑的草稿内容"] }
    },
    "published": {
      "publishedAt": "最近一次发布时间 或 null",
      "content": { "modules": ["最近一次发布的快照"] }
    }
  }
  ```

- **包含什么**：标题、slug、主题、版式、完整草稿内容、已发布快照及其时间。它同时允许你保留「草稿和公开页不一样」的状态。
- **不包含什么**：
  - 上传到头像 / 封面 / 作品里的**图片文件本身**（JSON 只存 `/api/uploads/xxx.png` 这样的地址；换机器只有 JSON 会断图，需要把 `data/uploads/` 一起搬，或改用外链图片）。
  - 生成的 PDF 文件。
  - 登录口令、会话、其他简历、系统设置、数据库版本等。
- **典型用途**：
  1. 改大内容前留一份可读的备份；
  2. 从旧服务器迁到新实例（在新实例「导入 JSON」恢复）；
  3. 把某份简历 / 模板数据交给另一个人或保存进版本库；
  4. 手工检查或处理内容数据（可读的 JSON 文本）。
- **注意**：全站备份仍应备份 `data/` 目录（SQLite 及其 WAL、`uploads/`、`pdf/`）；导出 JSON 只覆盖一份简历的内容。

### A.2 导入 JSON（从文件**新建**一份简历）

- **入口**：后台顶部「导入 JSON」；库里没有简历时首启引导的「导入 JSON / 选择文件」。
- **动作**：选一个 `.json` 文件（≤ 2MB）→ 服务端 `POST /api/resumes/import` → **新建**一份简历并跳到它的编辑器。
- **接受什么**：
  - 本站导出的 `{ format: "resumate", … }` 导出文件；
  - 裸的 Resume 对象（`title / slug / theme / layout / content …` 同级）；
  - 旧格式（子项目出现之前的平铺 `bullets`）会自动升级成子项目；
  - 没有发布快照的旧导出文件也能导入，导入后保持「未发布」；
  - `version` 超过当前支持（1）的文件会被拒绝并提示升级。
- **不会做什么**：永远**不覆盖**已有简历；slug 已被占用时会自动换成新的 slug（如随机 slug），不会撞库报错；不会导入图片文件或 PDF。
- **带发布快照时**：导入后会直接保持「已发布」状态，但不保留原来的发布时间（`publishedAt` 会被设为本次导入时刻）。如果 slug 没被占用、沿用原 slug，公开页的地址不变；slug 被占用时改了 slug，公开地址随之改变。
- **典型用途**：
  1. 从导出文件恢复一份简历；
  2. 换服务器 / 换实例搬家；
  3. 导入别人给的简历 JSON 或自己手写 / 加工过的 Resume 对象；
  4. 把旧版本数据升级进来（旧的 `bullets` 自动迁移）。
- **当前实现里的两个问题（已记录，未修）**：
  1. **版式不保留**：`app/api/resumes/import/route.ts` 调 `createResume` 时漏传 `layout`，导入后版式变回默认 `classic`（主题和内容正常）；slug 冲突重试分支也一样。现有测试只测了导出对象里有 `layout`，没有覆盖真正的导入 API。
  2. **带发布快照时会覆盖草稿改动**：先以 `resume.content`（当前草稿）创建，随后 `publishResume(created.id, imported.published.content)` 会把草稿和已发布内容一起改成旧发布快照。若导出时草稿比公开页新（存在未发布修改），这些未发布修改会在导入后丢失。

### A.3 两者关系与取舍参考

| 方案 | 效果 | 适合的情况 |
|---|---|---|
| **都保留，并修复上面两处问题** | 单份简历可备份、可恢复、可在实例间迁移；草稿 / 发布状态按清晰规则保留 | 你会换服务器、想留可读备份、愿意保留迁移能力 |
| **只保留导出** | 还能导出一份单份快照文件；但界面里没有从文件恢复的入口（恢复只能手动改数据库或以后再加） | 只想要一份可读的保险备份 |
| **两个都删** | 界面更简单；备份方式改为直接备份 `data/` 目录（数据库 + 上传图片），迁移也是整目录拷贝 | 永远单实例自用、只靠服务器 / 数据卷备份，不需要单份简历的导入导出 |
| **改名不改能力** | 比如「备份这份简历」「从文件新建简历」，比「导入 / 导出 JSON」更容易理解 | 保留功能但担心用户看不懂 |

- **一句话区分**：**导出 = 把一份简历装进文件带走；导入 = 把这个文件变成一份新的简历。** 两者是一对；如果不需要离开当前实例的数据，这组功能可以删而不影响编辑、发布、展示和打印 / PDF（除非同时删 PDF）。
- **涉及文件（供决策后执行参考）**：`lib/resume/portable.ts`、`app/api/resumes/[id]/export/route.ts`、`app/api/resumes/import/route.ts`、`app/admin/import-button.tsx`、`app/admin/onboarding.tsx`、`app/admin/library.tsx`、`components/editor/editor.tsx`、`tests/portable.test.ts`、`scripts/smoke.mjs`。

---

## 附录 B：当前登录逻辑详细说明（2026-12-21，基于改造前现行代码）

> 相关文件：`lib/auth/session.ts`、`lib/auth/throttle.ts`、`lib/auth/guard.ts`、`proxy.ts`、`app/api/auth/login/route.ts`、`app/api/auth/logout/route.ts`、`app/login/page.tsx`、`app/login/login-form.tsx`、`components/auth/logout-button.tsx`。
>
> **注意**：本附录只记录改造前的现状。用户已在 R-004 确定改为「项目启动时生成唯一密钥 + 首页 START 流程」，后续以 R-004 的方案为准；现行环境变量口令只是对照。

### B.1 一句话概括

**没有账号体系**：只有一个由环境变量 `ADMIN_PASSWORD` 配置的管理口令。输入正确口令 → 服务端签发一个由口令派生的 HMAC 签名 Cookie（有效期 7 天）→ 此后每次请求由 `proxy.ts` + 页面 / Route Handler 里的 `guard` 双重校验。改口令 = 所有旧会话立即失效。没有数据库里的用户表、用户名、角色、注册、找回密码、第三方登录、多因素认证。

### B.2 是否需要登录：`isAuthRequired()`

`lib/auth/session.ts`：

```ts
isAuthRequired() = ADMIN_PASSWORD 非空 || NODE_ENV === 'production'
```

| 运行环境 | `ADMIN_PASSWORD` | 行为 |
|---|---|---|
| 开发（`npm run dev`） | 有 | 需要登录，与生产相同 |
| 开发 | 无 | **免登录**：所有后台 / API 直接放行；`/login` 会重定向到 next；登录接口返回 `{ ok: true, authRequired: false }` 不发 Cookie；界面隐藏退出登录 |
| 生产（`next start` / Docker） | 有 | 需要登录 |
| 生产 | 无 | **失败即关闭**：后台一律拒绝、无任何口令可通过；`/login` 不显示表单，只显示「未配置 ADMIN_PASSWORD」及配置指引（`NotConfigured`）。health 会返回 `auth.required: true, auth.configured: false` |

口令在请求时从 `process.env.ADMIN_PASSWORD` 读取；改环境变量需要重启服务进程才生效。

### B.3 会话令牌与 Cookie（`lib/auth/session.ts`）

- **Cookie 名**：`resumate_session`
- **值格式**：`<expiresAt>.<signature>`
  - `expiresAt = 登录时刻 + 7 天`（毫秒时间戳字符串，必须是 13 位数字）
  - `signature = base64url(HMAC-SHA256(key, expiresAt))`
  - `key = SHA-256("resumate-session:" + ADMIN_PASSWORD)`
- **Cookie 属性**：`HttpOnly`、`SameSite=Strict`、`Path=/`、`Max-Age=7 天`；**仅当**反向代理传来的 `x-forwarded-proto` 第一段是 `https` 时加 `Secure`（本机 / 内网纯 HTTP 不加，否则浏览器不收）。未显式设 `Domain`。
- **校验**：格式合法、过期时间未到（`> now`）、重新计算签名后用长度检查 + `timingSafeEqual` 常量时间比较。
- **口令校验**：输入与真实口令各自先做 SHA-256，再 `timingSafeEqual`；不比较原文长度 / 前缀，避免时序泄漏。
- **有效期 / 续期**：固定 7 天，**没有滑动续期**、没有 refresh token；每次登录签发新令牌；没有「记住我」选项。浏览器关掉后 Cookie 仍在有效期内。
- **无状态**：服务端不存会话表。**改 `ADMIN_PASSWORD` 会让所有旧令牌验签失败**（派生 key 变了）；这也是唯一的「全端下线」手段。无法单独踢掉某一个会话。
- **令牌里没有用户信息**，只有过期时间 + 签名；它是签名而非加密（不包含口令）。退出登录只是删浏览器里的 Cookie，已泄漏 / 被复制走的令牌在 7 天内仍有效，直到改口令或过期。

### B.4 登录页与登录流程

1. 未登录访问受保护页面（如 `/admin`）：`proxy.ts` 返回 `NextResponse.redirect(new URL('/login?next=' + encodeURIComponent(原 pathname + search), request.url))`（Next 的 redirect 默认 307）；未登录访问受保护 API 则直接回 `401 { error: 'UNAUTHORIZED', message: '未登录或登录已过期，请重新登录' }`。
2. `/login` 是公开页面。它读取 `next` 参数并用 `safeNext()` 清洗：必须以 `/` 开头、不能以 `//` 开头、不能以 `/login` 开头，否则回退 **`/admin`**（防 `?next=//evil.com` 开放跳转）。登录成功默认回 `/admin`。
3. `Gate` 逻辑：若 `isAuthRequired()` 为 false → 直接 `redirect(safeNext(next))`；若需要登录但没设置口令 → 渲染 `NotConfigured` 配置提示；否则渲染 `LoginForm`。
4. `LoginForm`（客户端组件）：只有一个 `type="password"` 的输入框（`autoComplete="current-password"`）+ 登录按钮。`POST /api/auth/login`，JSON body `{ password }`；成功后 `router.replace(next); router.refresh()`；失败显示接口返回的中文错误（如「口令不正确」「尝试次数过多，请 N 分钟后再试」），网络错误显示「网络错误，请重试」。
5. 登录接口成功时 `Set-Cookie: resumate_session=<token>; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800`（HTTPS 时带 `Secure`），并返回 `{ ok: true, authRequired: true }`。
6. 登录后的下一次请求带着 Cookie，`proxy.ts` 校验通过；页面 / 接口内的 `guard` 再校验一次，才读到数据。若此时看的是编辑页，之前想访问的 `next`（例如 `/edit/<id>` 或草稿预览 `/r/<slug>?draft=1`）会被带回来。
7. **已登录用户手动访问 `/login` 仍会看到登录表单**（当前页面没有「已有会话就自动跳走」的逻辑），重新登录会签发新 Cookie。

### B.5 登录限速与安全细节（`lib/auth/throttle.ts` + 登录接口）

- **输入校验**：`password` 必须是长度 1–200 的字符串；不合法回 `400 INVALID_INPUT`。
- **双桶限速**（进程内存 `Map`，挂在 `globalThis` 上以兼容开发 HMR）：
  - 按来源 IP：15 分钟窗口内失败 **10 次**后拦截；
  - 全局兜底：15 分钟窗口内失败 **50 次**后拦截。
- 窗口从该桶**第一次失败**起算（不是每次失败顺延）；窗口内达到上限后，后续登录尝试（包括正确口令）直接回 `429 TOO_MANY_ATTEMPTS` + `Retry-After` 秒数；窗口过去后桶清空。
- 每次失败 `+1`；任何一次成功登录会清空「该 IP 的桶」和「全局桶」（`reset`）。
- 来源 IP 取 `x-forwarded-for` 第一段 → 否则 `x-real-ip` → 否则 `'local'`。直连部署时可以伪造这些请求头，因此有全局桶兜底；真正的防爆破还需反向代理层。限速状态**重启清零、多实例不共享**。
- 登录成功 / 失败有不同响应（401 `BAD_PASSWORD` / 429），没有验证码、锁定通知、审计日志。
- 登录与退出接口在 `proxy.ts` 的 `PUBLIC_API` 白名单里，提前放行；不参与后文的同源 Origin 检查（靠 `SameSite=Strict` 的会话 Cookie 做 CSRF 防线）。

### B.6 每个请求的访问控制：两层

**第一层：`proxy.ts`（Next 16 的 proxy，旧称 middleware）——乐观拦截**

- `matcher = ['/admin/:path*', '/edit/:path*', '/api/:path*', '/r/:path*']`。
- 先放行公开 API：`/api/auth/login`、`/api/auth/logout`、`/api/health`；以及对 `/api/uploads/<name>` 的 `GET / HEAD / OPTIONS`（上传图片读取公开）。
- **草稿预览特判**：任何 `/r/*` 且查询串 `draft=1` 的请求，在需要登录且 Cookie 校验失败时，直接 `307` 到 `/login?next=<完整 pathname + search>`（登录后跳回草稿预览）。
- 之后只处理「受保护页面」`/admin`、`/admin/*`、`/edit/*` 和所有 `/api/*`；其它（包括普通 `/r/*` 展示页）直接放行。
- **写请求 Origin 校验（CSRF 双保险）**：对受保护 API 的非安全方法（非 GET / HEAD / OPTIONS），如果请求带了 `Origin`，其 host 必须出现在 `Host` 或 `X-Forwarded-Host`（支持逗号分隔多个）里，否则回 `403 FORBIDDEN`。没有 Origin 的请求不因这一条被拒；会话 Cookie 本身 `SameSite=Strict`。
- 如果 `isAuthRequired()` 为 false（仅开发 + 无口令）→ 放行。
- 再验证 Cookie：有效 → 放行；否则 API 回 `401`，页面 `307` 到 `/login?next=…`。
- 这一层只验签名 Cookie，不读数据库。

**第二层：`lib/auth/guard.ts` —— 贴近数据的最终校验**

- `isAuthenticated()`：开发免登录时直接 true；否则 `await cookies()` 读取 Cookie，并在 `await io()` 之后调用 `verifySessionToken()`（`io()` 是 Next Cache Components 的请求期标记，避免预渲染把结果烤进静态壳）。
- `requireAdminPage()`：未登录 → `redirect('/login')`（不带 next 的兜底）。
- `requireAdminApi()`：未登录 → 返回可 `return` 的 `401` JSON。
- 调用位置：`/admin` 的数据加载组件、`/edit/[id]` 的数据加载组件、草稿分支的 `/r/[slug]` 与 `/r/[slug]/print` 页面；所有简历 API（列表 / 新建 / 查改删 / 发布 / 复制 / 导出 / 导入）和 `POST /api/uploads`。

### B.7 当前哪些路径公开、哪些需要登录

| 路径 | 未登录是否可访问 | 说明 |
|---|---|---|
| `/`（当前首页） | ✅ 公开 | 已发布简历索引 / 单份直接跳转；R-004 计划重做首页 |
| `/login` | ✅ 公开 | 登录页；开发免登录时会重定向走 |
| `/robots.txt`、`/sitemap.xml` | ✅ 公开 | SEO 入口；sitemap 只列已发布 |
| `/r/[slug]`（不带 draft） | ✅ 公开 | 公开展示页，只读已发布快照 |
| `/r/[slug]?draft=1` | ❌ 需登录 | 草稿预览；proxy 先 307，页面里再校验 |
| `/r/[slug]/print`（不带 draft） | ✅ 公开 | 打印页（如果 R-001 保留） |
| `/r/[slug]/print?draft=1` | ❌ 需登录 | 草稿的打印预览 |
| `/r/[slug]/resume.pdf`（GET / HEAD） | ✅ 公开 | 只针对已发布简历；没有 draft 参数 |
| `/api/uploads/<name>` 的 GET / HEAD | ✅ 公开 | 展示页 / 打印页要引用上传图片；文件名随机、长期缓存 |
| `/api/health` | ✅ 公开 | 只返回 ok / db 状态 / auth 要求与是否配置，不含敏感信息 |
| `/api/auth/login`、`/api/auth/logout` | ✅ 公开 | 登录与退出接口 |
| `/admin`、`/admin/*` | ❌ 需登录 | 后台列表 / 首启引导 |
| `/edit/[id]` | ❌ 需登录 | 编辑器 |
| `POST /api/uploads` | ❌ 需登录 | 图片上传（GET 由 `/api/uploads/<name>` 公开读） |
| `/api/resumes` 及 `/api/resumes/*` 全部（GET / POST / PATCH / DELETE / publish / duplicate / export / import） | ❌ 需登录 | 通过 proxy + Route Handler 的 guard 双重校验 |

### B.8 退出登录

- 接口：`POST /api/auth/logout`，**无需已登录**；只是 `response.cookies.delete({ name: 'resumate_session', path: '/' })` 并返回 `{ ok: true }`。
- 界面上的 `LogoutButton`：调用该接口后 `window.location.assign('/login')`——故意整页跳转（不是 `router.push`），以清掉 Next 客户端路由缓存里的后台数据；也同时丢掉编辑器里内存状态。
- 入口：后台页头（`isAuthRequired()` 时）、编辑器「更多」菜单、移动端抽屉底部工具区。
- 因为会话无状态，登出只是删本地 Cookie；服务端没有黑名单，不能撤销已泄漏的某个令牌。

### B.9 与「全站改为需要登录」直接相关的现状

- 「管理后台需要登录」其实**已经在做**：需要登录的是 `/admin`、`/edit/*` 与所有写 API；目前**未登录可访问**的公开面是：`/` 首页、`/r/[slug]` 展示页、公开打印页、`/r/[slug]/resume.pdf`、上传图片读取、`/api/health`、`/robots.txt`、`/sitemap.xml`、`/login`。
- R-004 如果只改「首页不再列表 + 放在登录按钮」并且只保留管理侧登录，那么**登录逻辑本身可以完全不动**，主要是重写首页 + 决定登录按钮的 `next`。
- 如果要把 `首页` 也强制登录，请注意：新首页要展示 LOGO / 功能 / 登录按钮，就必须保持未登录可见；合理的拆法是「首页和 `/login` 公开，其余全要登录」。这同样意味着要改 `proxy.ts`（把普通 `/r/*`、打印页、PDF 等也纳入校验，目前普通 `/r/*` 放行）以及各公开页 / 文件路由的校验。
- 如果改成账号密码 / 多用户 / 第三方登录 / 可撤销会话 / 更长有效期等，属于**认证方案升级**：需要新增用户存储、会话表 / JWT 策略、登录与注册页、权限模型等，不是改现有 `ADMIN_PASSWORD` 的配置即可。

### B.10 相关测试与验证

- `tests/session.test.ts`：会话令牌签名有效 / 过期失效 / 改口令全部失效；口令常量时间比较；未配置口令时开发 / 生产行为；登录限速的窗口与恢复。
- `scripts/smoke.mjs`：未登录页面跳转、API 401、跨站写 403、登录、退出等端到端断言。
