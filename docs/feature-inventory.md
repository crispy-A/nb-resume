---
title: 功能盘点与重构影响地图
updated: 2026-12-22
status: inventory
---

# ResuMate 功能盘点与重构影响地图

> **语义基线（2026-12-22）**：ResuMate 是自部署、自管理的私有简历编辑平台，默认不对外开放；全站只有一个权限级别：**持有项目密钥＝拥有全部权限**。不存在公开 / 发布 / 访客 / 只读角色，也没有发布状态；`/r/[slug]` 是简历的 HTML 展示页，打开条件就是项目密钥鉴权。
>
> **后续变更（2026-12-21）**：本盘点记录的是 R-001 ~ R-005 实施前的旧模型功能。已执行：删除打印功能（PDF 保留并改用内部模板）、删除 JSON 导入导出、编辑器 A4 多页分页预览、首页重做为 LOGO + 功能简介 + START 入口、项目密钥改为启动时生成并在 START 流程领取、移除旧的内容状态模型（保存即生效；展示页 / PDF / 上传图片读取都需要项目密钥鉴权）。**当前功能与语义以根 README 和 [重构记录与实施结果](refactor-plan.md) 为准**；下面保留原盘点作为影响分析底稿，文中的「公开」「发布」「草稿」「访客」「只读」等词只描述旧模型。

> 盘点依据：`master @ cf5c876` 的源码、README、`docs/product-uiux-optimization.md` 与测试。
> 目的：在做「删功能 / 加功能」的产品决策前，先看清**已有功能、代码落点、互相牵连**。
> 本文只做盘点，不是改造方案；「疑似问题」一节是盘点时顺手发现、尚未修复的点。

## 0. 一页速览

**产品闭环**：新建简历 → 模块化编辑 → 800ms 自动保存 → A4 / 展示页草稿预览 → 发布 → 公开展示页 → 下载 PDF。

**主干架构**

- Next.js 16 App Router（`cacheComponents`、`partialPrefetching`、standalone）+ React 19 + TypeScript
- SQLite（better-sqlite3 + Drizzle，1 张 `resumes` 表）+ Zod
- CSS Modules；只有 `app/globals.css` 走 Tailwind 的 Turbopack loader
- 无状态库、无账号体系、无埋点、无外部 AI 服务

**最重要的两个模型**

1. **草稿 / 发布两态**：`resumes.content` 是编辑中的草稿，`resumes.published_content` 是最近一次发布快照。访客只读快照；标题（`title`）、主题（`theme`）、版式（`layout`）属于外观，即时生效。
2. **可保存 ≠ 可展示**：编辑期允许空字段、半截链接（自动保存不被打断）；`isComplete()` / `toBlocks()` 会把必填为空的条目和危险链接过滤掉，再进入渲染。

**完成度**：P0 十项已实现并验收（见 `p0-verification-report.md`）；P1 / P2 仍是提案，个别有代码雏形（见 §5）。

---

## 1. 公开访客侧

| 功能 | 当前行为 | 主要代码 |
|---|---|---|
| 首页分发 | 只有 1 份已发布简历 → 直接跳到 `/r/<slug>`；多份 → 档案卡片索引；0 份 → 空状态 + 后台入口。「巨构档案库」背景、卡片轻微倾斜 | `app/page.tsx`、`app/home-stage.tsx`、`components/megastructure/*` |
| 公开展示页 | 内容只读 `published_content`（标题、主题、版式读即时生效的当前值）；按编辑器模块顺序渲染；隐藏模块、空模块不渲染；标题用模块自己的标题 | `app/r/[slug]/page.tsx`、`components/showcase/showcase.tsx` |
| 展示页主题 | 4 套：`editorial` 编辑部 / `midnight` 午夜 / `mint` 薄荷 / `sakura` 樱花；CSS 变量换肤。右上「样式」菜单可切换，但只在当前页面临时生效，刷新回到简历保存的主题 | `app/globals.css`、`lib/resume/render.ts` 的 `THEMES`、`showcase.tsx` 的 `Toolbar` |
| 展示页版式 | 3 套：`classic` 经典单栏 / `twoColumn` 双栏经典（技能、证书、语言 + 联系方式进右栏）/ `academic` 学术 CV（原 `minimal` 极简单栏已删除，迁移 `0005_drop_minimal_layout` 回退为 `classic`；纸面侧更明显，展示页主要是 `data-layout` 样式差异） | `lib/resume/schema.ts` 的 `LAYOUT_IDS/META`、`showcase.module.css`、`components/resume/sheet.tsx` |
| Hero 首屏 | 姓名逐字、职位打字机轮播（`headlines`，无则回落 `headline`）、一句话简介、城市、开放机会徽章、头像或姓名首字、右侧身份卡；行动按 **简历 PDF > 联系我 > 看项目** 排序 | `showcase.tsx` 的 `Hero`、`Typewriter` |
| 区块渲染 | 教育 / 证书 / 语言 / 自定义 → 紧凑行；技能 → 分组列表（说明、可选星级）；自我评价 → 正文 + 性格标签；作品集 → 懒加载图片网格；经历 → 时间轴（含子项目）；项目 → 轮播 | `showcase.tsx` 的 `SectionView`、`Timeline`、`Row`、`ProjectCarousel` |
| 展示页精选 | 经历 / 项目勾了 `featured` 的排在前面（全选或全不选时保持原序） | `showcase.tsx` 的 `featuredFirst` |
| 项目轮播 | 桌面（>760px）手动切换：箭头、圆点、键盘左右键，无自动播放；≤760px 降级为垂直列表；「查看详情」展开同地 `role=dialog aria-modal` 面板：带子项目、要点、链接、封面，Esc / 点外关闭、焦点陷阱与焦点归还 | `showcase.tsx` 的 `ProjectCarousel`、`showcase.module.css` |
| 阅读辅助 | 顶部阅读进度条；桌面右侧章节 TOC（当前章节高亮，窄屏没有固定入口）；区块 reveal、技能 stagger、经历时间轴点亮、打字机；`prefers-reduced-motion` 下全部停用，核心信息默认静态可读 | `showcase.tsx` 的 `Toc`、`ProgressBar`、`Timeline`、`StaggerGroup`、`Animations` |
| 展示页页脚 | 文案由 `openToWork` / 邮箱推导：找机会 / 欢迎联系；邮箱、社交链接、电话、版权 | `showcase.tsx` 的 `Footer` |
| 草稿预览 | `/r/<slug>?draft=1` 需登录；读草稿内容，底部固定提示条 + 返回编辑；Hero 的 PDF 主按钮变为「打印草稿页」；`noindex`、不输出结构化数据 | `app/r/[slug]/page.tsx`、`showcase.tsx` |
| 404 / 错误兜底 | `not-found`、`error`、`global-error`；流式渲染下未发布 slug 可能是 200 + 404 界面（已知限制） | `app/not-found.tsx`、`app/error.tsx`、`app/global-error.tsx` |
| 打印页 | `/r/<slug>/print`（`?draft=1` 需登录）：工具栏（打印按钮、下载 PDF、背景图形提示）+ 与 A4 预览同一 `Sheet`；草稿模式显示草稿标识 / 返回编辑 | `app/r/[slug]/print/page.tsx`、`components/resume/sheet.tsx`、`print.module.css` |
| PDF 下载 | `/r/<slug>/resume.pdf`：GET 返回附件、HEAD 探活；文件缺失或落后于 `max(publishedAt, updatedAt)` 就懒生成；同 slug 并发只渲染一次；失败 503；发布时用 `after()` 后台先生成一次 | `app/r/[slug]/resume.pdf/route.ts`、`lib/resume/pdf.ts`、`app/api/resumes/[id]/publish/route.ts` |
| SEO | 展示页标题 / description / canonical / OpenGraph / Twitter；schema.org `Person` JSON-LD；草稿 `noindex`；`robots.txt` 屏蔽后台和 API；`sitemap.xml` 只列首页与已发布简历；`SITE_URL` 决定绝对地址 | `app/r/[slug]/page.tsx` 的 `generateMetadata`、`lib/resume/seo.ts`、`app/robots.ts`、`app/sitemap.ts`、`lib/site.ts`、`app/layout.tsx` |
| 探活 | `GET /api/health`：不登录可用，返回 `ok`、DB 是否可读、是否需要登录 / 口令是否配置 | `app/api/health/route.ts` |

---

## 2. 后台、鉴权与简历生命周期

| 功能 | 当前行为 | 主要代码 |
|---|---|---|
| 登录页 / 会话 | 单管理口令 `ADMIN_PASSWORD`；HttpOnly、SameSite=Strict、HMAC 签名 cookie，7 天；HTTPS 终止时自动 Secure；改口令使所有会话失效 | `app/login/*`、`app/api/auth/*`、`lib/auth/session.ts` |
| 登录限速 | 进程内桶：每 IP 15 分钟 10 次失败 + 全局 15 分钟 50 次；重启清零 | `lib/auth/throttle.ts`、`app/api/auth/login/route.ts` |
| 访问控制 | `proxy.ts` 乐观拦截（未登录页面跳登录、接口 401、跨站写请求 403、未登录 draft 预览 307）；每个后台页面与 Route Handler 再用 `requireAdminPage` / `requireAdminApi` 校验一次 | `proxy.ts`、`lib/auth/guard.ts`、各页面与 API |
| 生产安全默认 | 生产环境没设 `ADMIN_PASSWORD` 时失败即关闭；开发环境未设口令则免登录、隐藏退出登录 | `lib/auth/session.ts`、`lib/auth/guard.ts` |
| 首启引导 | 库里 0 份简历时，`/admin` 显示三选一：用示例开始 / 新建空白简历 / 导入 JSON | `app/admin/onboarding.tsx`、`app/admin/page.tsx` |
| 新建简历 | 顶部「新建简历」→ `POST /api/resumes`，默认 `sample` 模板；`blank` 模板是 5 个常用空模块。slug 自动生成、创建后直接进编辑器 | `app/admin/new-button.tsx`、`app/api/resumes/route.ts`、`lib/resume/default-content.ts` |
| 简历列表 | 卡片：标题、slug、更新时间、发布状态、整卡可点、主按钮「继续编辑」 | `app/admin/library.tsx` |
| 搜索 / 筛选 / 排序 | 搜索标题或 slug（不区分大小写、空格分词 AND）；状态筛选全部 / 已发布 / 有未发布修改 / 未发布并带数量；排序最近更新 / 最近创建 / 标题；无结果空状态 + 清除 | `lib/resume/library.ts`、`app/admin/library.tsx` |
| 卡片「更多」菜单 | 打开展示页或草稿预览、打印 / PDF 预览、导出 JSON、复制为新简历…、删除简历 | `app/admin/library.tsx` |
| 复制为新简历 | 对话框填新标题、新 slug（实时格式 / 占用校验）、是否沿用外观；复制**草稿内容**、不带发布状态；slug 自动 `-copy` / `-copy-2`；创建后进编辑器；API 撞 slug 返回 409 | `app/api/resumes/[id]/duplicate/route.ts`、`lib/resume/repo.ts` 的 `duplicateResume`、`app/admin/library.tsx`、`lib/resume/library.ts` |
| 导入 JSON | 后台按钮选文件，同源 `POST /api/resumes/import`；≤2MB；接受导出文件或裸 Resume 对象；永不覆盖已有简历；slug 撞名自动换；带发布快照则保持已发布；旧 `bullets` 自动升级为子项目 | `app/admin/import-button.tsx`、`app/api/resumes/import/route.ts`、`lib/resume/portable.ts` |
| 导出 JSON | 编辑器「更多」与后台卡片菜单都可下载 `<slug>.resumate.json`：`{ format, version, exportedAt, resume, published }`，含发布快照 | `app/api/resumes/[id]/export/route.ts`、`lib/resume/portable.ts` |
| 删除简历 | 后台卡片菜单 / 编辑器「更多」，确认后 DELETE；编辑器里删除后整页跳回 `/admin` | `app/admin/library.tsx`、`components/editor/editor.tsx`、`app/api/resumes/[id]/route.ts` |
| 展示时间 | 后台列表的更新时间 / 发布时间由服务端按 `TZ` 格式化后传入客户端 | `app/admin/page.tsx` |

**其余后台 API**：`GET /api/resumes`（列表）、`POST /api/resumes`（新建）、`GET/PATCH/DELETE /api/resumes/:id`、`POST /api/resumes/:id/publish`、`POST /api/resumes/:id/duplicate`、`GET /api/resumes/:id/export`、`POST /api/resumes/import`、`POST /api/uploads`。除登录、退出、health 外全部需要登录。

---

## 3. 编辑器

### 3.1 外壳与状态

| 功能 | 当前行为 | 主要代码 |
|---|---|---|
| 三栏布局 | 左栏模块 / 体检共用标签；中栏模块表单 + 外观；右栏 A4 实时预览。窄屏左栏 / 右栏变浮层（≤1200 预览浮层、≤760 侧栏抽屉） | `components/editor/editor.tsx`、`editor.module.css` |
| 顶部操作 | 桌面：返回后台、标题输入、未完善徽标、统一保存状态、撤销 / 重做、A4 预览、预览、更多、发布。移动端只留 `☰ 当前模块 状态 预览 发布`，其他工具收进抽屉底部 `data-mobile-bar` | `editor.tsx` |
| 自动保存 | 内容 / 标题 / 主题 / 版式变化后 800ms 防抖；PATCH `/api/resumes/:id`；请求串行（in-flight + rerun），组件卸载时补存；`beforeunload` 提示未保存 | `lib/resume/editor.ts` 的 `useEditor`、`editor.tsx` |
| 保存状态位 | 单状态位 `data-phase`：保存中 / 已保存·草稿 / 已保存·有未发布修改 / 已发布·一致 / 保存失败可点 / 发布中 / 发布失败可重试；旧 `data-status` 保留给冒烟 | `editor.tsx` 的 `StatusPhase` 计算 |
| 撤销 / 重做 | 对**内容**（模块 / 条目 / 结构操作）有效；50 步上限，同一模块 1 秒内连续输入合并为一步；**标题、主题、版式不在撤销栈**；Ctrl/Cmd+Z、Ctrl/Cmd+Shift+Z（输入框内交给浏览器） | `lib/resume/editor.ts` 的 `editorReducer`、`withHistory` |
| 发布语义 | 点击发布把编辑器当前内容带上去（不读库），在保存队列里排在在途 PATCH 之后；无姓名 / 无任何可展示内容时先 `confirm`，确认后仍可发布；必填为空只提醒不拦截 | `editor.ts` 的 `publish`/`save`、`editor.tsx` 的 `handlePublish`、`lib/resume/readiness.ts` |
| 首次发布任务条 | 首次发布且未发布前显示 5 步：姓名 / 联系方式 / 至少一段经历或项目 / 检查预览 / 发布；完成度 x/5、可直达、可收起（localStorage）；发布成功后消失 | `editor.tsx` 的 `FirstPublishTasks`、`lib/resume/readiness.ts` |
| 发布成功面板 | 右下角：公开链接 + 复制（clipboard 失败退回 execCommand）、PDF 状态（轮询 HEAD 最多 10 次 × 1.5s：生成中 / 已可下载 / 失败给打印页按钮）、关系说明、打开公开页 | `editor.tsx` 的 `PublishSuccessPanel` |
| 预览关系 | 有未发布修改时「预览」指向 `?draft=1`、打印指向 `?draft=1`；右栏有纸面预览 / 展示页分工说明；外观区说明「外观即时生效、内容需发布、PDF 按已发布内容生成」 | `editor.tsx` 的 `viewHref`、`printHref`、`data-preview-note`、`appearanceNote` |
| 更多菜单 | 打印 / PDF 预览、下载 PDF（发布过才有）、导出 JSON、退出登录（需要鉴权时）、删除简历 | `editor.tsx` |

### 3.2 模块系统

- 10 种模块类型，共用一个 `Module` 判别联合；除 `custom` 外都是单例，`custom` 可多个；整份简历最多 16 个模块。
- 模块级操作：左侧导航拖拽排序、显示 / 隐藏、重命名（双击标题或「重命名」按钮，`contentEditable`）、删除（确认；可撤销）、添加模块菜单（已存在的单例隐藏 / 返回 null）；滚轮滚动时用 IntersectionObserver 同步 `activeId`。
- 模块状态：`lib/resume/module-status.ts` → `✓ 完整`、`! 未完善`、`N 条`、`! N 条未完善`、`空`、`N 组 · M 项`、`N 字` / `N 个标签`、`已隐藏`。

| 模块 | 单例 | 可编辑字段（编辑器） | 展示要点 |
|---|---|---|---|
| `basics` 个人信息 | ✓ | 姓名、求职头衔、一句话简介（仅展示页）、城市、个人照片（`avatarUrl` 竖版矩形 + 上传）、邮箱、电话、社交链接 ≤10、Hero 轮播头衔 ≤6、开放机会开关 | Hero + 页脚；姓名 / 联系信息进纸面页眉 |
| `about` 自我评价 | ✓ | 正文 ≤1000、性格标签 ≤8 | 正文 + 标签云 |
| `education` 教育经历 | ✓ | 学校（必填）、学位下拉、专业、起止日期（可至今）、GPA、主修课程标签、荣誉、校徽（弹窗：校徽库搜索 / 本地上传 ≤1MB） | 紧凑行；必填缺失不展示 |
| `experience` 实习 / 工作经历 | ✓ | 公司（必填）、职位、地点、起止、公司链接、标签、子项目、展示页精选 | 时间轴 + 子项目 |
| `projects` 项目经历 | ✓ | 项目名（必填）、角色、起止、封面 URL + 上传、一句话介绍、标签、子项目、链接 ≤5、展示页精选 | 桌面轮播 / 移动列表 / 详情面板；精选优先 |
| `skills` 专业技能 | ✓ | 「显示熟练度等级」开关、分组（名称、删除）、技能（名称、说明、1–5 星） | 分组列表，可选星级 |
| `credentials` 证书与荣誉 | ✓ | 名称（必填）、颁发机构、获得时间、链接、说明 | 紧凑行 |
| `languages` 语言能力 | ✓ | 语言（必填）、水平说明、等级 1–5 | 紧凑行 + 星级 |
| `portfolio` 作品集 | ✓ | 标题（必填）、图片 URL + 上传（必填）、外链、说明 | 图片网格（懒加载） |
| `custom` 自定义模块 | ✗（可多个） | 标题（必填）、副标题、可选起止、正文 | 紧凑行；可命名成校园经历 / 开源贡献等 |

**子项目 / 要点结构**（`experience`、`projects` 共用）：

- 子项目字段：名称、角色、摘要、标签、要点、链接 ≤3；可添加、删除、上移 / 下移。
- 要点：`BULLET_MAX = 300`；每行一个 textarea，Enter 添加新要点、删除按钮；实时 `analyzeBullet` 检测并显示提示（弱动词开头、非动作动词开头、缺少数字、超过 70 字），不阻止保存。
- 兼容：旧格式 `{ bullets: string[] }` 在 Zod `preprocess` 中自动升级成单个子项目。
- 渲染：没填名称的子项目会被拍平成条目自身的要点；只有命名的子项目才展示为二级块。
- 必填为空的条目保存后仍可见于编辑，但不进 `toBlocks()` 输出的预览 / 展示 / 打印。

**通用编辑控件**

- 字段标签 / 帮助 / 必填未填提示（`Field`）、`TagsInput`（回车添加）、`SwitchRow`、`Select`。
- 自定义 `DatePicker`：月 / 日精度推断、可选「至今」、可选空。
- `LinksEditor`：标签 + URL，配上限与 compact 版本。
- `ImageUrlField`：URL 手填 + 文件上传，成功回填站内 `/api/uploads/...`；失败 toast。
- 折叠式列表条目：标题摘要、展开编辑、上移 / 下移 / 删除、添加一条、定位到字段 / 条目 / 要点（体检用）。

### 3.3 简历体检

- `buildCheckup(content, { published, hasUnpublishedChanges })` 纯函数，面板在左栏「体检」标签，顶部徽标处也显示未完善数并可跳转。
- 状态行：身份信息、联系方式、经历类模块、要点质量、空白条目、链接检查、公开可见性；文字符号 + 颜色双通道（✓ / ! / × / ○）。
- 问题列表：默认前 5 条，可「查看全部」；每条可「定位」——字段聚焦、条目展开、子项目 / 要点聚焦、发布问题触发发布；无目标的不可定位问题不显示按钮。
- 检查来源：`hasName` / `hasContact` / `missingRequired` / `analyzeBullet` / `normalizeUrl` 不安全链接 / 未发布、未发布修改。
- 规则按语言策略组织：`ZH_BULLET_STRATEGY` 启用，`EN_BULLET_STRATEGY` 已定义但未被任何 UI 引用。

### 3.4 外观与 A4 预览

- 外观区：版式选择器（3 套，带说明；极简单栏已删除）+ 主题选择器（4 套，带色块 / 示例姓名）。
- 外观改动立即保存并影响公开页与 PDF，不进入发布快照；PDF 的新鲜度用 `max(publishedAt, updatedAt)` 判断，因此换外观会让旧 PDF 过期重生成。
- 右栏 `Sheet` 与打印页共用组件：`classic` / `twoColumn` / `academic`；缩放 70%–140%（真实 CSS `zoom`）、纸面预览说明（不绘制当前模块聚焦标记）。
- 纸面样式全部用 `calc(Npx * var(--s))`，预览 `--s: 1`，打印 `--s: 1.7`、`@page A4 / 12mm`。

---

## 4. 数据、存储与基础设施

| 功能 | 当前行为 | 主要代码 |
|---|---|---|
| 数据表 | 仅 `resumes`：`id`、`title`、`slug`（唯一）、`theme`、`layout`、`content`(JSON 草稿)、`published_content`(JSON 快照)、`published_at`、`created_at`、`updated_at` | `db/schema.ts` |
| 读取视图 | 后台读草稿 + `publication`（`publishedAt`、`hasUnpublishedChanges`）；公开读 `publishedView`（当前标题 / 主题 / 版式 + 已发布内容）；所有读操作先 `await io()` 避免构建期预渲染烤数据 | `lib/resume/repo.ts` |
| 迁移 | 3 个 Drizzle 迁移；`instrumentation.ts` 启动时幂等执行（build 阶段跳过）；`db:generate` / `db:seed` / `db:studio` 脚本；旧库回填已发布 | `db/migrations/*`、`db/migrate.ts`、`instrumentation.ts`、`scripts/seed.ts` |
| Zod 校验 | 所有类型 / API 入参 / 导入 / 导出共用 schema；字段长度、数量上限、日期格式、slug 规则、`ResumeContentSchema.parse` 在读写时执行 | `lib/resume/schema.ts` |
| URL 安全 | `normalizeUrl`：只放行 http/https/mailto/tel 与站内相对路径；丢弃 `javascript:`、`data:`、协议相对地址；无协议自动补 `https://` | `lib/resume/schema.ts` |
| 上传 | `POST /api/uploads`（需登录）：≤4MB，按文件头识别 PNG/JPEG/WebP/GIF，拒绝 SVG 与伪装文件；随机 16 位 hex 文件名存 `data/uploads`；`GET /api/uploads/<name>` 公开长期缓存 | `app/api/uploads/*`、`lib/uploads.ts` |
| 乱码防线 | 写库前检测 UTF-8 → Latin-1 双重编码（`MojibakeDetected`，422）；配套 `check-encoding` / `fix-mojibake` / `verify-mojibake-guard` 脚本和事故记录 | `lib/resume/repo.ts`、`scripts/check-encoding.mjs`、`scripts/fix-mojibake.mjs`、`scripts/README.md` |
| 默认内容 | `buildDefaultContent()` 示例（8 个模块，含教育 / 2 段实习 / 3 个项目 / 技能等）；`buildBlankContent()` 5 个空模块；`seed.ts` 写示例（slug `kexin`） | `lib/resume/default-content.ts`、`scripts/seed.ts` |
| PDF 管线 | `pdf.ts`：`ensurePdf(slug, basis)` 新鲜度、同 slug 并发去重、`puppeteer-core` 启动本机 Edge/Chrome 或 `PUPPETEER_EXECUTABLE_PATH`；打开 `INTERNAL_BASE_URL`（默认 `http://127.0.0.1:PORT`）+ 打印页；拦截外站请求、等字体、`page.pdf`；文件 `data/pdf/<slug>.pdf` | `lib/resume/pdf.ts` |
| 部署 | 多阶段 Dockerfile（standalone + public + static + migrations，非 root、healthcheck、内置 Chromium + Noto CJK）；docker-compose 挂 `./data`；环境变量见 README | `Dockerfile`、`docker-compose.yml`、`next.config.ts` |
| 安全响应头 | `X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Accel-Buffering: no`；无 CSP | `next.config.ts` |
| 字体 | `next/font/google` 的 Inter / Noto Sans SC / Noto Serif SC / JetBrains Mono（仅内联 CSS，woff2 运行时拉取，境内可能回退系统字体） | `app/layout.tsx`、`app/globals.css` |
| 视觉资产 | `public/backgrounds/archive-bg-*.webp`、`public/icons/ink-*.png`（Dreamina 生成）、`components/megastructure/*` 视差 / 呼吸 / 雾 / 扫描线，`InkIcon` 遮罩着色；`prefers-reduced-motion` 停用 | `components/megastructure/*`、`components/ui/ink-icon.tsx`、`public/*` |
| 测试 | `npm test`：13 个 node:test 文件 / 77 tests（schema、render、editor reducer、session、portable、repo、upgrade、uploads、readiness、checkup、bullet-quality、module-status、library）；`npm run smoke`：52KB 的 headless Edge 端到端脚本（需运行实例，覆盖鉴权→新建→编辑→发布→PDF→上传→导出导入→后台→公开页→移动端）；CI：typecheck → lint → test → build | `tests/*`、`scripts/smoke.mjs`、`.github/workflows/ci.yml` |
| 文档 / 原型 | README、产品 UI/UX 方案、P0 验证报告；`prototypes/*.html` 与 `_shots` 是设计阶段静态原型 / 截图，不参与运行 | `docs/*`、`prototypes/*`、`README.md` |

---

## 5. 已实现的 P0 与仍为提案的 P1 / P2

- **P0 10/10 已实现**：统一保存 / 发布状态、首次发布任务条、简历体检、后台搜索筛选排序、复制简历、模块状态、编辑器移动端顶栏、公开页核心信息不依赖动效、项目轮播线性降级、预览关系说明。实施记录见 `docs/product-uiux-optimization.md` 13.1，真实环境验证见 `docs/p0-verification-report.md`。
- **P1 仍为提案**（有雏形的标注在括号中）：
  1. 技术岗 / 产品岗 / 学术版版本管理（仅「复制为新简历」手工变体）
  2. 中英文内容支持
  3. 中英文要点质量规则（英文策略已写好但未接入 UI）
  4. 公开链接复制和二维码（仅复制链接）
  5. PDF 下载状态和重试反馈（发布面板有状态轮询，无重试）
  6. PDF 失败时明确提供打印页替代方案（仅发布面板给打印页按钮）
  7. 图片预览、替换和失败提示（有上传 + toast，无缩略预览 / 加载失败 fallback）
  8. 表单分组与渐进式展示
  9. 键盘排序与完整无障碍支持（条目有上下按钮、模块仍只能拖拽、详情背景没有 `inert`）
  10. 移动端公开页目录入口
- **P2 仍为提案**：访问统计、PDF 下载次数、访问来源、模板库（只有 sample/blank 两个初始模板）、自定义域名（只有 `SITE_URL` 配置）、更完整中英双语、AI 润色。
- `docs/product-uiux-optimization.md` 头部 `status: p0-implemented` 与 13.1 已明确区分：P1 / P2 进入实现前需要确认范围。

---

## 6. 删除功能：影响地图（按拆除成本）

> 规律：**界面入口好删，数据兼容和跨层共用不好删**。删除模块类型、主题、版式时，数据库里已有的值可能让 `ResumeSchema.parse` 失败（`z.enum` / discriminated union），必须先做迁移或兼容兜底。测试与 smoke 大量依赖 `data-*` 钩子和文案，删功能后需要同步改断言。

| 候选删除 | 直接触点 | 连带影响 / 备注 | 成本 |
|---|---|---|---|
| 简历体检 | `lib/resume/checkup.ts`、`checkup-panel.tsx`、`checkup.module.css`；`editor.tsx` 的 `navMode` / `locateTarget` / 徽标 / `CheckupPanel`；`tests/checkup.test.ts`、smoke 体检段 | `checkup.ts` 复用了 `readiness.ts` 的 `getBasics` / `hasContact` / `hasName`，删体检时这几个函数要留下；左侧栏只剩模块导航；`data-checkup*` 钩子消失 | 中低 |
| 首次发布任务条 | `readiness.ts`、`FirstPublishTasks`、`previewed` / `taskCollapsed` / localStorage 键、`tests/readiness.test.ts`、smoke | `publishBlockers` 仍是发布前确认的依赖；`checkup.ts` 也导入 `readiness.ts` 的基础函数，所以删任务条时应保留这些函数，只删任务条组件与相关状态；`incomplete` 徽标与模块状态独立 | 中低 |
| 服务端 PDF 管线 | `lib/resume/pdf.ts`、`app/r/[slug]/resume.pdf/route.ts`、publish route 的 `after(ensurePdf)`、`PublishSuccessPanel` 的 PDF 轮询 / 下载、编辑器 / 后台的下载链接、Dockerfile 的 Chromium + Noto CJK、`PUPPETEER_EXECUTABLE_PATH` / `INTERNAL_BASE_URL`、smoke PDF 段 | **打印页 `/print` 可以保留**（浏览器手动打印 / 另存 PDF）；删后镜像可从 ~900MB 大幅缩小；`pdfDir` 下旧文件留在数据卷；本机开发与部署不再需要 Chromium | 中高（但边界清晰） |
| 4 套纸面版式（改为固定 classic） | `schema.ts` 的 `LAYOUT_IDS/LAYOUT_META`、`Sheet` 各分支、`showcase.module.css` 的 `data-layout`、`LayoutPicker`、`tests`、`seed`、PDF 新鲜度逻辑 | **已有数据迁移**：现有数据的 `layout` 可能为 twoColumn 等，schema enum 会拒绝；同时删 `LayoutPicker`、`data.layout` API 入参、外观区说明；展示页双栏 rail 相关样式可一起删 | 中高 |
| 4 套主题（改为固定一套） | `THEME_IDS`、`THEMES`、`app/globals.css` 主题块、`Toolbar` 样式菜单、`ThemePicker`、`globals` / showcase 变量 | 同样要处理现有 `theme` 值；可以只保留 `editorial` 与对应 CSS 变量；展示页「样式」菜单可整个删 | 中 |
| 项目轮播 + 详情 + 时间轴动效（改简单列表） | `showcase.tsx` 的 `ProjectCarousel` / `Timeline` / `StaggerGroup` / `Animations`、`showcase.module.css` 一大块、smoke 相关段 | 可保留 `projectList` 线性列表作主展示；只影响展示层；PDF / 编辑器不受影响；公开页 JS 明显减小 | 中 |
| 巨构档案库视觉 / 墨线图标 | `components/megastructure/*`、`public/backgrounds/*`、`public/icons/ink-*.png`、`app/home.module.css`、`app/admin/admin.module.css`、`home-stage.tsx`、`admin/stage.tsx`、`InkIcon` 使用处 | 纯品牌表现层，功能零影响；但首页 / 后台 / 登录页的观感变化最大；可换成简化背景而不必改数据 | 低 |
| 导入 / 导出 JSON | `portable.ts`、两个 API route、`import-button.tsx`、onboarding 的导入入口、editor / admin 的导出链接、`tests/portable.test.ts`、smoke | 备份 / 迁移能力会失去；若只想简化，可保留导出、删导入或反之 | 中低 |
| 复制为新简历 | `repo.duplicateResume`、duplicate route、`library.tsx` 对话框、`lib/resume/library.ts` 的 copy 工具、`DuplicateResumeInputSchema`、tests / smoke | 「多版本」唯一的手工基础；删后只能靠导出 / 新建替代；接口 409 等断言需删 | 中低 |
| 图片上传（保留手填 URL） | `app/api/uploads/*`、`lib/uploads.ts`、`ImageUrlField` 的上传按钮 / 接口（可改为纯 URL 输入）、`tests/uploads.test.ts`、smoke 上传段 | 已有 `data/uploads` 文件与 `avatarUrl/coverUrl/imageUrl` 字段仍要能渲染；Docker 数据卷保留；工作量小 | 中低 |
| 裁掉某些模块类型（portfolio / custom / credentials / languages 等） | `schema.ts` 的 `ItemsSchemas`、`MODULE_META`、`ModuleSchema` 判别联合、`createModule`、`toBlocks` 的各分支、`module-editors.tsx` 各表单、`Sheet` / `Showcase` 分支、`default-content.ts`、必填表、tests / seed | **高耦合**：旧简历若仍含被删类型，`ResumeContentSchema.parse` 会失败；需数据迁移或读时丢弃。`checkup.ts`、模块状态、`readiness` 的 `HISTORY_TYPES` 都枚举类型 | 高 |
| 草稿 / 发布两态（改为即时公开） | DB `published_content` / `published_at`、`repo` 的 `publishedView` / `publishResume` / `publicationOf`、`useEditor` 的发布队列、状态位、任务条、`?draft=1`、SEO / PDF 读快照逻辑、相关测试和 smoke | **这不是普通功能点，是数据模型级改动**；会简化心智但失去“访客不看到未完成内容”的安全边界；不建议在没有替代方案时删 | 很高（产品级） |
| 登录 / 鉴权（改公开后台） | `proxy.ts`、`lib/auth/*`、login 页面 / auth API、所有 `requireAdmin*` 调用、logout 按钮、`ADMIN_PASSWORD`、smoke 鉴权段 | 自托管公网部署风险很高；如果仅本机自用可去掉，但需要同步去掉后台保护与限速 | 高（安全影响） |
| SEO（metadata / JSON-LD / robots / sitemap） | `generateMetadata`、`lib/resume/seo.ts`、`robots.ts`、`sitemap.ts`、`lib/site.ts`、`app/layout.tsx` metadata | 纯附加层；保留展示页不影响；需要删/改 smoke 中 SEO 断言；`SITE_URL` 可不再需要 | 低 |
| 编码事故防线 / 工具 | `repo.ts` 的 `assertNoMojibake` / `MojibakeDetected`、PATCH / publish 的 422 分支、`scripts/*encoding*`、相关文档 | 删除会使二次编码损坏静默落库；如认为维护负担大于收益再动 | 低（但建议保留） |
| 套件 / 文档中的功能断言 | `scripts/smoke.mjs` 各段、`tests/*`、`docs/p0-verification-report.md`、README 对应章节 | 删功能后必须同步更新，否则 CI / smoke / 文档会说谎；smoke 对 `data-*` 选择器依赖强 | 必须跟随 |

### 6.1 耦合分级（决定先动哪里）

- **核心骨架（动它 = 大重构）**：`schema.ts` → `render.ts` → `editor.ts`（useEditor/reducer）→ `repo.ts` → 展示页 / 打印页；草稿 / 发布两态贯穿其中。
- **可拆的中层能力**：体检、首次发布任务条、PDF、导入导出、复制、上传、SEO、后台搜索等，边界相对清晰，但都连着测试 / smoke / 文档。
- **表现层（相对独立）**：主题、版式、巨构视觉、动效、轮播 / 列表切换、TOC、打字机、时间轴动画。
- **没有强耦合的附加物**：`prototypes/`、生成图片、编码脚本、P0 报告。

---

## 7. 新增功能：自然落点

| 想加的东西 | 需要动的地方 |
|---|---|
| 给已有模块加一个字段 | `schema.ts`（类型 + zod，如需默认值 / 长度）→ `lib/resume/render.ts`（Block / Entry IR）→ `Sheet`（纸面）→ `showcase.tsx`（展示页）→ `module-editors.tsx`（编辑表单）→ 如需体检在 `checkup.ts` / `readiness.ts` 注册必填 → tests / default-content / seed。导入导出不用单独改，schema 自动带上。 |
| 新增一种模块类型 | 至少 7 处：`ModuleTypeSchema`、`ItemsSchemas`、`MODULE_META` + `ModuleSchema` 判别联合、`createModule`、`toBlocks` 的 switch、`module-editors.tsx` 的 `ModuleEditor` / `ListEditor`、`Sheet` 与 `showcase.tsx` 的渲染分支；另加 `MODULE_ICON`、`MODULE_ORDER`、默认内容、必填规则、跳转类型列表（`HISTORY_TYPES` 等）、测试。 |
| 新主题 | `schema.ts` 的 `THEME_IDS`；`app/globals.css` 新增 `[data-theme="xxx"]` 变量块（`--fg-3` 对比度需达标）；`render.ts` 的 `THEMES` 元信息（名称 / 色块）；`ThemePicker` 与展示页「样式」菜单会自动列出。 |
| 新版式 | `LAYOUT_IDS` / `LAYOUT_META`；`Sheet` 的版式分支 + `sheet.module.css`；`showcase.tsx` 的 `data-layout` / 分区规则 + CSS；编辑器 `LayoutPicker` 自动列出；如需侧栏在 `showcase.tsx` 的 `RAIL_TYPES` 与 `Sheet` 的 `SIDE_TYPES` 同步；PDF 自动按版式重生成。 |
| 新主题之外的新外观选项（字体、圆角、密度等） | schema 增加字段并走 API / PATCH（属于外观时不要进 `publishedContent`）；`useEditor` 的保存依赖与 `hasUnpublishedChanges` 不需要改（比较的只是 content）；需要同步 `updateResume` 允许的字段、导出格式、主题 / 版式选择器。 |
| 新公开页面 / 区块 | `app/<route>/page.tsx`（注意 `Suspense` + `await io()` / `await params` 的 Next 16 用法）；展示页加区块则改 `showcase.tsx` + CSS；需鉴权的页面加 `requireAdminPage`，API 加 `requireAdminApi`。 |
| 新 API | `app/api/.../route.ts` + `requireAdminApi`；写请求经过 `proxy.ts` 同源检查；入参用 Zod schema；数据访问放 `repo.ts` 并 `await io()`；如需缓存 / PDF 之类跟上对应逻辑。 |
| 新后台页面 / 管理维度 | `app/admin/*` + `proxy.ts` matcher 覆盖（`/admin/:path*` 已覆盖子路径）；需要 `Suspense` 包 `cookies()` / 读库；列表操作在 `app/admin/library.tsx` 加菜单项。 |
| 新数据表 / 列 | `db/schema.ts` → `npm run db:generate` 生成迁移 → `instrumentation.ts` 启动自动迁移；旧库回填参考 `db/migrations/*` 与 `tests/upgrade.test.ts`。 |
| 新模块字段 / 类型涉及的旧数据兼容 | schema 用 `.default()` / `.optional()` / `preprocess`；模块判别类型不可直接凭空删，旧数据需迁移或容错（见 §6）。 |
| 导入导出扩展 | 改 `lib/resume/portable.ts` 的 `ExportFileSchema` / `PORTABLE_VERSION`；导入时若要保留版式，记得在 `createResume` 传入 `layout`（当前有遗漏，见 §8）。 |

### 7.1 现有提案（P1 / P2）在代码里的起点

| 提案 | 已有起点 | 缺什么 |
|---|---|---|
| 技术岗 / 产品岗 / 学术版版本管理 | 「复制为新简历」可复制草稿、可选外观，作为手工变体 | 版本分组、命名标签、切换、历史 / 回滚 |
| 中英文内容支持 | 所有正文字段是自由文本；`<html lang="zh-CN">` | 语言字段、双语内容结构、语言切换、界面 i18n |
| 中英文要点质量规则 | `bullet-quality.ts` 已定义 `ZH_BULLET_STRATEGY` 与 `EN_BULLET_STRATEGY`（正则、提示、标签都有） | 编辑器 / 体检目前只调默认中文策略；需暴露切换、按简历语言选策略 |
| 公开链接复制 / 二维码 | 发布成功面板的 `copyLink()`（含降级） | 二维码生成与展示；可放发布面板 / 后台卡片 |
| PDF 状态与失败重试 | 发布面板已有 HEAD 轮询与三态、失败给打印页 | 重试按钮、公开页下载失败反馈、失败原因细分 |
| 图片预览 / 替换 / 失败 fallback | `ImageUrlField` 上传 + URL 输入 + toast | 编辑器内缩略图、加载失败占位 / 移除、替换交互清晰化 |
| 键盘排序 / 完整无障碍 | 条目内上下按钮；P0 已加 `aria-modal`、焦点循环、`aria-live` 等 | 模块级键盘排序（上移 / 下移 / Alt+↑↓）、重命名单入口、`inert`、完整 a11y 审计 |
| 移动端公开页目录 | 桌面 `Toc` 组件及 IntersectionObserver 高亮 | 移动端固定目录按钮 / 抽屉 / 横向锚点 |
| 访问统计 / 下载次数 / 来源（P2） | 无 | 计数存储、展示、隐私策略；注意公开页 / PDF 路由埋点位置 |
| 模板库（P2） | `default-content.ts` 的 sample / blank；onboarding 三选一 | 模板数据结构、选择 UI、预览；属于 P2 |
| 自定义域名（P2） | `SITE_URL` 只影响 SEO 绝对地址 | 域名绑定 / 验证 / 证书 / 多租户均由外部代理层承担 |
| AI 润色（P2） | 无；要点检测是纯正则规则 | 接入 / 隐私 / 成本 / 编辑回写与撤销；P2 最后做 |

---

## 8. 盘点时顺手发现的两处「待确认」（未改代码）

1. **导入丢失版式**：`app/api/resumes/import/route.ts` 第 40–45 行（以及第 49 行 slug 冲突重试）调用 `createResume` 时没有传 `layout`，只传了 title / slug / theme / content，因此导入后版式回到默认 `classic`。`tests/repo.test.ts` 的「导出 → 导入保留版式」实际只断言了 `exportFile(updated).resume.layout === 'twoColumn'`，没有走 API 导入，所以没拦住。
2. **导入带发布快照的导出文件会覆盖草稿改动**：同一文件第 54–56 行在导入后直接 `publishResume(created.id, imported.published.content)`，而 `publishResume` 会同时写 `content` 和 `published_content`。如果导出时草稿与已发布快照不同，导入后未发布的草稿修改会丢失（只剩已发布快照）。导出文件同时包含两份内容，导入的处理策略需要在重构时明确：保留草稿？保留发布快照？还是只恢复发布状态？

另：`git worktree list` 里还有一个 `D:/crispy/nb-resume/.agents/worktrees/dsh-bebbf849-0188`（分支 `dsh-bebbf849-0188`，基于旧提交 `d8fe586`，落后 master 7 个提交且有未提交改动）；主工作区 master 在本次盘点前是干净的。是否清理由你决定。

---

## 9. 重构决策时最该先确认的 6 件事

1. **坚持“自托管单用户 + 单管理口令”吗？**（决定鉴权、首页多简历索引、后台是否保留）
2. **“草稿 / 发布两态”是否保留？**（决定是普通增删功能，还是数据模型级重写）
3. **“简历内容”的边界是否仍由这 10 种模块组成？**（决定哪些模块类型保留、旧数据是否迁移）
4. **交付形态保留哪些？**（公开展示页 / A4 打印 / 服务端 PDF / 导入导出，四者可以独立删减）
5. **外观是否保留四主题 × 四版式？**（删则先定旧数据回退规则）
6. **编辑端是否继续以桌面三栏 + 移动端精简顶栏为目标？**（移动端 P0 改造牵连大量 CSS 与 smoke）

把「要删除的功能」「要新增的功能」「必须保留的体验」三张清单发我，我可以按上面的影响地图给出具体改动范围、乱序风险和分阶段方案。
