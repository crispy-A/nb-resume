# ResuMate · 模块化简历

面向互联网行业的简历编辑与展示工具，**自部署、自管理**：部署者把实例跑在自己的服务器上，数据也在自己的服务器上。一份 JSON 数据源，三种呈现：编辑器 A4 分页预览、简历展示页（HTML）、服务端 PDF 导出。

> **语义约定（2026-12-22）**：本项目是自部署、自管理的私有简历编辑平台，默认不对外开放。全站只有一个权限级别：**持有项目密钥＝拥有全部权限**（查看、编辑、删除所有简历，下载 PDF、上传图片等）。不存在公开 / 发布 / 访客 / 只读角色，也没有发布状态；`/r/[slug]` 是简历的 HTML 展示页，打开条件就是项目密钥鉴权。界面文案目前把项目密钥写作「管理密钥」，本文统一称「项目密钥」。历史文档中出现的「公开」「发布」「草稿」「访客」「只读」等词只用于描述旧模型。

产品与前端 UI/UX 的系统性优化方案见 [`docs/product-uiux-optimization.md`](docs/product-uiux-optimization.md)，其中的 P0/P1/P2 是后续产品提案。P0 的 10 项曾全部实现；**2026-12-21 重构后，旧内容状态模型及相关 UI 已整体移除**（见 [重构记录与实施结果](docs/refactor-plan.md)）；**2026-12-22 起简历体检功能已整体删除**。保留的能力包括：后台搜索 / 排序 / 复制简历、左栏模块状态提示、移动端顶栏、展示页核心信息不依赖动效、项目轮播线性降级、A4 分页预览等。P1/P2 仍为提案。

## 快速开始（本地开发）

```bash
npm install
cp .env.example .env        # 按需改 DATABASE_PATH / SITE_URL；无需配置管理口令
npm run db:seed             # 可选：写入一份示例简历（slug=kexin）。表结构不用管，服务启动时自动迁移
npm run dev                 # http://localhost:3000
```

启动时会在 `data/auth-key.json` 生成唯一的项目密钥（重启沿用）。打开首页点 **START**：第一次会展示密钥并要求你复制保存，确认后直接进入后台；之后点 START 只显示密钥输入框。需要让他人使用这个实例时，由部署者自行把项目密钥交给对方——持有密钥即拥有全部权限。第一次打开且库里没有简历时，后台 `/admin` 是首启引导：从示例模板开始 / 从空白开始。装依赖时如果本机没有 Python 和 C++ 工具链而报 `node-gyp` 错误，加 `--ignore-scripts` 即可（better-sqlite3 自带预编译二进制，npm ≥ 11 会多此一举地触发源码编译，见 Dockerfile 里的说明）。

| 路由 | 说明 | 访问条件 |
|---|---|---|
| `/` | 一屏一页的产品展示（6 屏）：首屏 Logo + 描述 + Start，底部「产品展示」进入后面 5 屏；Start 打开项目密钥入口（首次展示密钥，之后输入密钥） | 无需密钥的入口页 |
| `/admin` | 后台「我的简历」页：左侧页面导航（「我的简历」当前页高亮 / 底部返回首页），右侧简历列表（搜索 / 排序、卡片「继续编辑」+「更多」菜单：打开展示页 / 重命名 / 复制为新简历 / 删除；工具行最右端是圆形 `+` 新建按钮）；一份简历都没有时是首启引导 | 项目密钥鉴权 |
| `/edit/[id]` | 编辑器（左栏可收起的模块导航 / 中栏编辑 / 右栏 A4 分页预览），顶栏保存状态、「更多」菜单与「预览」 | 项目密钥鉴权 |
| `/r/[slug]` | 简历展示页（HTML 网页版，可切换主题），读取**当前已保存**的内容 | 项目密钥鉴权 |
| `/r/[slug]/resume.pdf` | 当前简历的 PDF（按需生成），点一下直接下载 | 项目密钥鉴权 |
| `/api/uploads/<name>` | 上传的图片（个人照片 / 校徽 / 项目封面 / 作品图） | 项目密钥鉴权 |
| `/api/school-logos?q=` | 校徽库搜索（按学校名 / 别名模糊匹配，当前收录东北大学）→ `{ items: [{ id, name, width, height, url }] }` | 项目密钥鉴权 |
| `/api/school-logos/<id>/image` | 校徽库图片（从 SQLite `school_logos` 表的 BLOB 读出，PNG） | 项目密钥鉴权 |
| `/robots.txt` · `/sitemap.xml` | 搜索引擎用 | 无需密钥 |
| `/login` | 旧地址：重定向到 `/?start=1` | 无需密钥（仅重定向） |
| `/api/health` | 探活与部署自检（含数据库、鉴权是否已领取密钥） | 无需密钥 |

不需要密钥即可访问的只有入口与自检：站点首页 `/`、`/login` 重定向、`/robots.txt`、`/sitemap.xml`、`/api/health`，以及 START 流程的 `/api/auth/start|claim|login|logout`。它们不承载任何简历内容。`/admin`、`/edit/*`、`/r/*`（展示页与 PDF）、`/api/uploads/<name>`、`/internal/*` 以及其余全部 `/api/*` 都需要有效的项目密钥鉴权会话。**任何持钥人都拥有全部权限**，可以查看、编辑、删除所有简历；没有访客、只读或按简历分配的权限。项目默认不对外开放；需要让别人使用时，由部署者自行把项目密钥交给对方。

## 保存与展示

- 编辑器改动在停止输入 800ms 后自动保存（内容 / 标题 / 主题 / 版式 / 文字排版统一走这一条），请求串行、不会乱序覆盖；站内跳转卸载时立即补存。顶栏只有 `保存中` / `已保存` / `保存失败 · 点击查看原因` 三个状态。
- **保存即当前版本**：保存的内容就是 `/r/[slug]` 展示页与 PDF 读取的内容，不需要额外的确认步骤，也没有快照或历史版本。`?draft=1` 只是普通查询参数，没有特殊含义。
- 每次保存刷新 `updated_at`；PDF 缓存按内容指纹（正文 + 版式 + 文字排版）判定——只改标题或只换展示页主题不会触发重生成，正文 / 版式 / 排版变化后下次下载自动重生成（见「PDF 导出」）。内容、标题、主题、版式、文字排版保存后立即生效。
- 所有简历内容都需要项目密钥鉴权：`/r/[slug]`、`/r/[slug]/resume.pdf`、`/api/uploads/<name>`、`/internal/pdf/[slug]` 都需要有效的鉴权会话。顶栏「预览」直接打开 `/r/[slug]`；持钥人看到的就是当前保存的内容。
- 必填为空的条目不进预览 / 展示 / PDF；字段下会提示未填写，补全后即出现。
- 数据表只有一份 `content`；迁移 `0003_drop_publish_state` 删除旧的快照字段 `published_content` / `published_at`（旧库升级保留当前 `content`）。
- 迁移后**没有历史版本 / 回滚**；复制为新简历得到一份独立副本。

## PDF 导出

- **真 PDF，不是浏览器对话框**：下载时用无头 Chromium 打开内部纸面模板（`/internal/pdf/[slug]`，没有用户入口、需要项目密钥鉴权），按模板里 SSR 注入的 `@page A4 / 页边距（该简历的 typography.pageMargin，默认 8mm）` 与 `--s: 1.7` 直接出纸；模板与编辑器预览共用 `Sheet` 结构。打印功能已删除，这个路由只给服务端 PDF 生成器使用。
- 通过项目密钥鉴权后，在展示页点「简历 PDF」或编辑器「更多 → 下载 PDF」拿到 `/r/[slug]/resume.pdf`（`Content-Disposition: attachment`）；未通过鉴权会被 307 重定向到 START 入口。左键点击会立即在右下角显示「正在生成 PDF…」进度提示（带已等待秒数），`fetch` 拿到文件后自动触发保存并收起提示；生成失败会提示并可重试。中键 / 右键仍可直接打开直链（直链本身在生成期间没有任何响应，会空白等待）。
- **按需生成 + 内容指纹缓存**：缓存文件是 `data/pdf/<slug>.pdf`，旁边配 `data/pdf/<slug>.meta.json`（`fingerprint` = `content + layout + typography` 的稳定哈希、`rendererVersion`、`bytes`、`renderedAt`、`slug`）。命中条件：meta 匹配当前指纹与渲染器版本，PDF 文件存在、大小一致且以 `%PDF-` 开头；否则就地重生成（先写临时文件校验后原子替换，再原子写 meta）。渲染器模板 / 纸面 CSS / 字体变更时把 `lib/resume/pdf-cache.ts` 的 `PDF_RENDERER_VERSION` +1 统一失效旧缓存。同一份简历并发请求只渲染一次；渲染期间内容又保存了，下次请求指纹不匹配会自动重生成（meta 记录渲染开始时的指纹，修掉竞态）。删除简历 / 改 slug 会同时清理旧 PDF 与 meta。PDF 不在保存时预生成；生成失败返回 503 并提示稍后重试。
- **生成性能**：进程内复用常驻无头浏览器（懒启动，空闲 60s 自动关闭，可用 `PDF_BROWSER_IDLE_MS` 调整；断开自动重建）；PDF 模板不需要客户端 JS 水合，请求拦截里跳过外部 JS chunk（只保留本页 HTML / CSS / 字体与内联脚本）；同时只渲染 1 份（其余排队），避免 2 核小机多个 Chrome 互相拖慢。
- 文件落在 `data/pdf/`（和数据库同一个数据卷），丢了能重新生成。
- 中文依赖字体：Docker 镜像里装了 `fonts-noto-cjk` 与系统 `chromium`（`PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium`）；本机开发不设这个变量时自动找 Edge / Chrome。
- 代价：镜像是 ~900MB（Chromium + 中文字体）；容器里 Chromium 以 `--no-sandbox` 运行（非 root、无 user namespace）。

## SEO

- 展示页需要项目密钥鉴权，统一 `noindex`，只保留基础 `<title>` / description；规范链接、OpenGraph、Twitter Card 与 schema.org Person 结构化数据已移除。
- `/robots.txt` 放行站点入口、屏蔽 `/admin`、`/edit/`、`/api/`、`/internal/`、`/r/`，并指向 sitemap；`/sitemap.xml` 只列站点首页（不列需要项目密钥鉴权的展示页）。
- 部署到正式域名时设置 `SITE_URL=https://your.domain`，robots / sitemap 使用它；不设则按 `http://localhost:3000` 处理。
- 没有生成 OpenGraph 缩略图：satori 需要一份完整的中文 TTF（~16MB）内置进仓库，暂不做；社交平台会退回到页面标题与摘要。

## 图片上传

- 编辑器里个人照片、项目封面、作品图仍然可以直接上传 / 手填 URL；**校徽不再提供 URL 输入**：教育经历里的校徽字段只显示当前校徽预览 +「更换校徽 / 选择校徽」与「清除」按钮，点开「添加校徽」弹窗后可以**搜索校徽库**（数据库表 `school_logos`，当前收录东北大学）或**本地上传**（≤1MB，PNG / JPEG / WebP / GIF）；选中后在校徽预览区显示，点「确定」才写回字段并自动保存，取消 / Esc 不修改原值。弹窗内打开时不预填学校名，搜索框按输入的关键词在下方列出匹配学校（空输入列出全部）。
- 服务端按文件头识别 PNG / JPEG / WebP / GIF，**明确不支持 SVG**（可能夹带脚本）；单张上限 4MB；文件名是随机十六进制，不含用户输入，没有路径穿越面。校徽本地文件在弹窗前端按 1MB 校验。
- 文件存在 `data/uploads/`（同一个数据卷），通过 `/api/uploads/<name>` 读取（需要密钥鉴权会话、浏览器私有缓存）。服务端生成 PDF 时也会带上密钥鉴权会话读取这些图片。
- 注意：简历里存的是站内相对地址（`/api/uploads/...`）；备份 / 迁移实例时要连 `data/uploads/` 一起搬，否则图片链接会断。JSON 导入 / 导出已删除。

## 编辑器界面

- **左栏模块导航**：左栏只有模块导航（没有「体检」标签）。每项显示状态（纯函数在 `lib/resume/module-status.ts`，文案自带 ✓ / ! 符号，不单靠颜色）：个人信息 `✓ 完整` / `! 未完善`；列表类 `N 条` / `! N 条未完善` / `空`；专业技能 `N 组 · M 项`；自我评价 `N 字` 或 `N 个标签`；隐藏模块 `已隐藏`。顶部一行显示「简历模块 / N/M 显示」。
- **左栏收起 / 展开**：顶栏左侧有侧栏开关（`aria-controls="editor-nav"`、`aria-expanded`，`aria-label` 在「收起模块导航 / 展开模块导航」间切换）。桌面端点一下把左栏收成 **56px 的图标栏**（保留每个模块的图标，当前模块高亮、有警告的模块带小圆点，悬停 / `aria-label` 显示「模块名 · 状态」），三栏 `232px / 主编辑区 / 460px` 变为 `56px / 主编辑区 / 460px`，中间编辑区变宽；图标可点击定位模块，添加 / 拖拽排序 / 隐藏模块需展开后进行；再点顶栏按钮恢复完整左栏。偏好写入浏览器 `localStorage` 的 `resumate.editor.nav-collapsed`（默认展开，刷新保持，不进数据库）。≤760px 时该按钮仍是 `☰` 抽屉开关，行为不变、不受桌面折叠状态影响。
- **A4 分页预览**：右栏把简历按 A4（420×594 的设计尺寸；版心随该简历的页边距变化，默认 8mm → 留白 16px、版心 388×562）逐页展示——内容超过一页自动续页，页间有间距和「第 x / N 页」页码，顶部显示总页数；缩放 70%–140% 仍可用。经典 / 学术用 CSS 多栏切页（标题和条目尽量不跨页）；双栏经典因 grid 不能直接参与多栏，改为连续纸面纵向切片，侧栏跟随内容自然结束，后续页只有主栏；切片边界按文本行 / 图片区间做吸附（`lib/resume/pagination.ts`），不会把一行切成两半。切换版式、增删内容或图片 / 字体加载后页数会自动重算。
- **外观下拉框**：顶栏「外观」按钮（`[data-appearance-trigger]`，位于标题 / 文字样式之后）展开下拉面板，里面是**纸面版式**（3 张版式预览卡横向排列，只显示示意图与名称）与**展示页主题**（三套纸面版式通用）；点外面、按 Esc 或再点按钮收起。原编辑区底部的外观区和 slug 路径已删除。
- **文字排版**：桌面端直接内联在顶栏中间（`[data-typography-picker]`），**四个下拉预设**：**字号**（正文字号 10–18pt，0.5pt 一档，默认 11.5pt；`--font-scale = pt / 11.5`，默认 1 与旧 100% 一致）、**行距**（1.10–2.60 倍，0.10 一档，默认 1.50）、**模块间距**（2 / 4 / 6 / 8mm 四档，默认 4mm；模块之间的垂直留白）与 **页边距**（4–20mm，1mm 一档，默认 8mm；上下左右统一，作用于 A4 预览版心与 PDF），再加 **正文加粗** 与「恢复默认」。四个下拉始终带 2 字标签（字号 / 行距 / 间距 / 边距）；1280px 以下收紧下拉宽度与标签字号，「恢复默认」只留图标，≤760px 顶栏放不下时改为收进「外观」下拉框（同一套下拉 + 加粗）。设置按简历保存（`typography: { fontSizePt, lineHeight, bodyBold, moduleGap, pageMargin }`；旧数据只有 `fontScale` 时读入换算：1 → 11.5pt、1.15 → 13pt、1.2 → 14pt）；改动自动落库并同时作用于 A4 分页预览、下载的 PDF 与展示页，页数会自动重算。行业调研与取舍见 [docs/editor-typography-research.md](docs/editor-typography-research.md)。
- **通用富文本编辑框**：实习 / 工作经历、项目经历及其子模块的最后一项都是同一个受控富文本编辑器（`components/editor/rich-text-editor.tsx`，不依赖第三方编辑器）。选中文字可用工具栏：**撤销 / 重做、加粗、斜体、左对齐 / 居中 / 右对齐 / 两端对齐、无序 / 有序列表、减少 / 增加缩进、插入链接、清除格式**；占位提示随字段变化。撤销 / 重做是**每个编辑框自己的历史**（连续键入 800ms 合并一步、最多 100 步、格式命令单独成步；编辑框聚焦时也支持 Ctrl/Cmd+Z / Ctrl+Shift+Z / Ctrl+Y），不再是全编辑器历史。链接用内联地址输入，只放行 `http` / `https` / `mailto` / `tel`；粘贴只保留纯文本；内容存为清洗后的轻量 HTML（加粗 / 斜体 / 对齐 / 列表 / 引用缩进 / 链接），A4 预览、PDF 与展示页共用同一份清洗与 `.rich-text` 排版。详见 [docs/rich-text-editor.md](docs/rich-text-editor.md)。
- **预览与导出**：右栏纸面预览是 A4 分页视图，与服务端 PDF 共用排版；顶栏「预览」打开简历展示页，查看当前已保存的内容（需要项目密钥鉴权）。分页预览由浏览器多栏排版计算，与服务端 Chromium 打印分页在字体 / 版式边界处可能略有差异；编辑页的说明性注释（保存生效说明、预览关系说明、文字排版提示 / 预览样例、固定样式说明、版式标签）已移除。
- **桌面顶栏**：三栏布局——左：返回后台（仅图标，悬停显示「返回后台」）/ 侧栏开关 / 标题输入；中：文字排版胶囊（字号 / 行距 / 模块间距 / 页边距四个下拉 + 加粗 + 恢复默认）；右：保存状态 ─ 图标操作组（A4 预览（≤1200）/ 外观 / 预览（蓝色主按钮）/ 更多）。**返回后台 / 外观 / 预览 / 更多都只保留图标**，文案收进悬停提示（`title`）与 `aria-label`；「更多」菜单里仍是下载 PDF、退出登录、删除简历。不再显示 `/r/<slug>` 路径。**全局撤销 / 重做入口已删除**（顶栏与移动端抽屉都不再有；模块 / 结构 / 标题 / 版式 / 排版改动保存后不可回退）。
- **移动端（≤760px）顶栏**：只保留 `☰ 菜单 | 当前模块 | 保存状态 | 外观 | 预览` 五个控件（外观 / 预览是 44px 图标按钮，提示走 `title` / `aria-label`；核心按钮触控高度 ≥44px）。简历标题输入、返回后台、A4 预览、下载 PDF、退出登录、删除简历都收进侧栏抽屉底部的移动工具区（`[data-mobile-bar]`，桌面端不显示，行高 ≥44px）；外观下拉框在窄屏是两列版式卡片 + 单列排版控件（四个下拉 + 加粗），可滚动。
- 编辑器卡片与按钮的键盘可达性、`prefers-reduced-motion` 均已覆盖；模块排序仍只有拖拽（键盘上移 / 下移属于提案 P1）。

## 站点首页（一屏一页的产品展示）

- `/` 是按页上下滚动的产品展示首页：每屏 `100svh`，`scroll-snap-type: y mandatory` + `scroll-snap-stop: always`，滚轮 / 触控 / 键盘一次停在一屏。原生 mandatory snap 下滚轮一格（约 100px）越不过半屏会弹回本页，所以 `landing.tsx` 把纵向滚轮手势翻译成「上一页 / 下一页」（620ms 锁定 + 220ms 惯性安静窗口）；横向滚轮与 Ctrl+滚轮缩放不拦截，触控和 PageUp / PageDown 走原生滚动 + snap。**打开或刷新永远回到第 1 页**：页面内联脚本先把 `history.scrollRestoration` 设为 `manual`，客户端 layout effect 在绘制前 `scrollTo(0, 0)`。
- 第 1 页只有 ResuMate Logo、一句话标题 + 简短描述、**Start**，以及水平居中靠下的「产品展示」入口（→ 第 2 页）。Start 打开项目密钥弹层：已有会话直接进 `/admin`，否则首次展示唯一密钥要求复制保存，之后只接受输入密钥（`?start=1` 被保护页重定向来时自动打开）。原导航栏不再存在。
- 第 2–5 页分别是：一份内容 → 四种呈现（编辑预览 / 展示页 / A4 分页 / PDF）；模块化编辑器（模块 / A4 分页预览 / 通用富文本 / 外观主题）；三套版式（校招蓝 / 双栏经典 / 学术 CV）与四套主题；自动保存 / 真 PDF / 多份简历 / 自托管。第 6 页是收尾 CTA（进入工作台 → 项目密钥弹层，「再看一次产品展示」→ 第 2 页，「回到第一页」）。
- 实现：`app/page.tsx`（metadata + 首屏复位内联脚本）→ `app/landing.tsx`（客户端舞台：IntersectionObserver 标记当前屏、进入显影、锚点平滑滚动、滚轮翻页）→ `app/landing.module.css`；`app/start-gate.tsx` + `app/start-gate.module.css` 是从 master 的 START 弹层逻辑抽出的项目密钥入口（首次领取 / 输入密钥 / `?start=1` 自动打开 / 焦点陷阱 / 锁背景滚动）。产品展示图是真实界面截图：`app/home-shots/*.webp`（校招蓝、双栏经典、学术 CV、编辑器、后台），由 `next/image` 优化。
- 动效仅在 `prefers-reduced-motion: no-preference` 且 JS 就绪时启用（非当前屏内容先隐藏、滚到时再显影）；无 JS / 减少动效时所有屏内容直接可见。底部「产品展示」在无 JS 时保留 `#source` 原生锚点。
- 原简历索引与 `/resumes` 已移除：项目密钥模型上线后 `/r/*`、PDF、上传图片都需要项目密钥鉴权，简历列表只在 `/admin`。首页是构建期静态预渲染（`○ /`），带自己的 title / description / OpenGraph 标题，但不输出依赖构建期 `SITE_URL` 的 canonical / og:url；sitemap 只列首页。

## 视觉风格：流光玻璃（Luminous Glass）

首页 `/` 与后台 `/admin` 共用**玻璃拟态**视觉：浅色极光渐变背景上漂浮半透明磨砂面板，配细白高光描边、顶部 inset 反光和柔和投影；蓝紫 → 青是主强调渐变，信息层级用深墨色文字保持清晰。全部由 CSS 实现，不再依赖位图插画或墨线图标。

- **共享层 `components/glass/`**：
  - `glass.module.css`：主题 token（`--glass-panel`、`--glass-border`、`--glass-blur`、`--glass-shadow` 等；`.theme` 同时重绑 `--bg / --fg / --accent` 等全站 token，让 Toast、共享按钮跟随）、极光背景各层、玻璃顶栏 `.nav`、品牌字标与 `.eyebrow` 胶囊标签。
  - `backdrop.tsx`：柔光底 → 紫 / 青 / 桃 / 玫瑰四团大色光 → 两块透明玻璃棱镜 → 细网格 → 指针柔光 → 颗粒。
  - `brand.tsx`：`.nav` 里的 ResuMate 字标（渐变玻璃方块 + 名称）；`use-glass-pointer.ts`：把指针位置写进 `--gx / --gy`，背景 `.sheen` 的柔光跟随指针，不触发 React 渲染。
- **页面版式**：`app/landing.module.css`（一屏一页的产品展示：封面、浏览器玻璃框里的真实界面截图、三套版式预览卡片、浮动小卡、收尾 CTA）、`app/start-gate.module.css`（START 项目密钥弹层）与 `app/admin.module.css`（页面导航侧栏与窄屏顶栏、玻璃列表面板、与列表头同行的搜索 / 排序 / 圆形新建按钮、更多菜单、复制对话框、首启引导）。三处共用 `Icon`（`components/ui/icon.tsx`）线性图标。首页不展示简历列表；简历列表只在 `/admin` 中，卡片「更多」菜单在下方空间不足时自动向上展开。
- **动效与降级**：背景色团漂移 / 棱镜慢转（28–70s）、产品展示页的浮动小卡 / 滚动提示 / 进入当前屏的显影、加载指示等；`prefers-reduced-motion: reduce` 下全部停用，JS 指针柔光也会跳过。玻璃面板依赖 `backdrop-filter` 与 `color-mix()`（现代 Chrome / Edge / Safari / Firefox）。
- **对比度**：正文与底色的对比度沿用 `--fg / --fg-2 / --fg-3` 深墨色系，辅助小字在磨砂浅底上仍需 ≥ 4.5:1；改玻璃透明度或背景色时请复测。

## 纸面版式

纸面版式（A4 预览 / PDF 的文档结构）、展示页主题（网页的配色 / 字体）与文字排版（正文字号 / 行间距 / 正文字重 / 模块间距 / 页边距）解耦。3 套纸面版式可自由选择，默认是 **校招蓝**（`classic` id），参考一页式蓝白校招简历：

| 版式 | 特点 |
|---|---|
| `classic` 校招蓝 | **默认**；左照片 + 姓名 / 联系方式 / 求职方向 + 右上校徽页眉；蓝色小节标题与整宽分隔线；宋体正文，适合校招投递 |
| `twoColumn` 双栏经典 | 主栏写教育 / 经历 / 项目，侧栏放联系方式、技能、证书、语言 |
| `academic` 学术 CV | 衬线字体、小节编号、居中页眉 + 顶部正中照片，间距收紧更紧凑，适合科研与教职 |

- **页眉不留分隔线 / 学术 CV 更紧凑**：`Sheet` 通用页眉（双栏经典 / 学术 CV）已去掉底部 `border-bottom` 分隔线；学术 CV 收紧页眉下间距、章节上下 padding（7→4px）、章节标题 margin/padding、条目间距（6→4px）与标签 / 要点上边距，名字字号 18→17px，整页更紧凑。

- **模板删减**：原「极简单栏（`minimal`）」已删除；数据库迁移 `0005_drop_minimal_layout` 会把历史简历的 `minimal` 版式统一回退为 `classic`。
- **个人照片**：纸面 / PDF 里 4 个旧样式全部改为**纯矩形照片**（5:7 比例、`object-fit: cover`、无圆角 / 边框 / 底色 / 首字占位），没有照片时整块不渲染、页眉文字靠左；学术 CV 的照片放在页眉顶部正中央；展示页 Hero 仍保留原来的装饰相框与首字占位。字段沿用 `basics.avatarUrl`。
- **校徽**：每条教育经历新增 `logoUrl`，默认值 `https://www.neu.edu.cn/images/libpic/logo.png`（老数据没有该字段时由 Zod 默认补上，空串表示不显示）。校徽库存在数据库新表 `school_logos`（迁移 `0006_school_logos` 建表并把东北大学 309×83 PNG 以 BLOB 写入种子行，别名支持 `东大 / NEU / 東北大學 / Northeastern University`）；`GET /api/school-logos?q=` 做模糊搜索，`GET /api/school-logos/<id>/image` 从数据库读出图片。`lib/resume/school-logo.ts` 的 `resolveSchoolLogo` 把默认外链、旧静态路径 `/school-logos/neu.png` 与校徽库接口统一归一化成 `withBase('/api/school-logos/<id>/image')`（PDF 渲染同源带会话可读）；本地上传的 `/api/uploads/...` 与旧自定义外链原样保留。旧的 `public/school-logos/neu.png` 仅作历史兜底。
  - 校徽**只放页眉顶部**，不再出现在教育经历条目前：`classic` 页眉右上角用第一段教育经历的横版校徽替换原文字圆章（无校徽时回落学校名文字）；`twoColumn` 与 `academic` 都在页眉右上角显示（`academic` 的个人照片仍居中于顶部正中）。
- **一句话简介**：`basics.summary` 只用于展示页 Hero，A4 分页预览与 PDF 的 `Sheet` 不再渲染。
- 「校招蓝」沿用原来的 `classic` id，所以既有默认简历自动变成新版式；旧名「经典单栏」不再使用。学校名、专业 / 学位 / GPA / 主修课程、经历的职位 / 部门 / 城市、项目的角色 / 部门 / 城市与通用富文本（含链接）、技能分组与语言都会映射到对应区块；技能备注在该版式中省略以保持紧凑（切回其他版式仍显示）。版式分析与字段映射见 [docs/campus-layout.md](docs/campus-layout.md)。
- 编辑器的 A4 分页预览、服务端内部 PDF 模板用的是**同一个 `Sheet` 组件**，不会出现三套模板对不上；分页预览的切页方式见「编辑器界面」与下方「纸面尺寸与分页」。
- **展示页不是纸面版式的复刻**：三套版式（含校招蓝）的 `/r/[slug]` 都使用同一套主题化 HTML 网页（Hero、TOC、时间轴、项目轮播，见「展示页」），由 `theme` 换肤；双栏版式只额外把技能 / 证书 / 语言放进网页右侧栏。纸面版式只影响 A4 分页预览与 PDF；个人照片装饰相框与一句话简介只出现在展示页。
- 版式、主题、文字排版、内容、标题都在自动保存后立即生效；每次更新都会刷新 `updatedAt`，但 PDF 缓存只按 `content + layout + typography` 指纹判定（改标题 / 主题不作废缓存），纸面内容变化后下次下载自动重生成。文字排版通过 `--font-scale`、`--line-height`、`--body-weight`、`--module-gap` 四个 CSS 变量传给 `Sheet`、分页预览与展示页（`--module-gap` 只被纸面 `.section` 使用）。

## 后台列表与复制简历

- 后台是「左侧页面导航 + 右侧页面」的结构：宽屏下左侧是吸顶的流光玻璃侧栏——ResuMate 品牌、页面导航「我的简历」（当前页高亮，`aria-current="page"`）、底部「返回首页」；右侧就是「我的简历」页面（原列表面板，`h1` 为「我的简历」）。侧栏不再是操作区，原来的 `新建简历` 按钮已移除；原 `RESUME STUDIO` / `简历管理` / 副标题、`查看站点首页` 与 `退出登录` 也都不在管理页。内容区最大宽度 1600，卡片最小列宽 280，1920 宽可排 4 列。≤1120px 侧栏折回顶部横栏（品牌 + 「我的简历」导航 + 返回首页图标）；≤840px 工具行整体换到标题下一行；≤720px 搜索占一行、排序与圆形 `+` 同一行（触控高度 ≥44px）；≤380px 导航项让出图标宽度。退出登录入口目前仍在编辑器「更多」菜单中。
- 「新建简历」是页面级操作：列表工具行最右端的圆形 `+` 按钮（44×44，蓝紫渐变圆，默认没有可见文字；悬停 / 键盘聚焦时提示「新建简历」，`aria-label="新建简历"`，创建中显示 spinner 并禁用）。点击后与原来的按钮一样 `POST /api/resumes` 创建示例简历并进入编辑器。一份简历都没有时右侧是首启引导（仍是「用示例开始 / 新建空白简历」两条文字按钮），不显示圆形 `+`。
- 列表工具栏：搜索（标题或 slug，不区分大小写，空格分词按 AND 匹配）、排序（最近更新 / 最近创建 / 标题 A→Z，默认最近更新）、圆形 `+` 新建按钮。搜索无结果时给出空状态与「清除搜索」。搜索与排序在客户端组件 `app/admin/library.tsx` 里做（纯函数在 `lib/resume/library.ts`）；时间标签由服务端页面按 `TZ` 格式化后传入。
- 卡片动作收敛：整卡点击或主按钮「继续编辑」进入编辑器；打开展示页、重命名、复制为新简历、删除简历都收在「更多」菜单里；卡片显示 slug `/r/<slug>` 与更新时间。
- 重命名：卡片「更多 → 重命名…」打开对话框（预填当前标题并全选；空标题 / 超过 60 字 / 未修改时禁用保存），提交 `PATCH /api/resumes/:id { title }` 后刷新列表与更新时间。只改标题，内容、slug 与外观不变。
- 复制为新简历（`POST /api/resumes/:id/duplicate`，对话框填新标题与新 slug）：
  - 复制的是**当前保存的完整内容**，生成一份独立新简历（拥有自己的 slug，后续改动互不影响）；
- 默认沿用源简历的主题、版式与文字排版，可取消勾选改用默认外观（暖白主题 + 校招蓝 + 标准字号与行距）；
  - slug 默认 `原slug-copy`（撞名自动 `-copy-2`…），对话框里实时校验格式与占用情况，服务端撞车返回 409；
  - 创建后直接进入新简历的编辑器。
- 删除简历：卡片「更多 → 删除简历」（确认后删除并刷新列表），编辑器顶栏「更多」里也有同一入口。

## 访问控制（唯一项目密钥 + 首页 START）

这个实例是自部署、自管理的私有工作台：默认不对外开放。**持有项目密钥就是拥有全部权限**——可以查看、编辑、删除所有简历，操作外观，下载 PDF，上传图片。需要让别人使用时，由部署者自行把项目密钥交给对方。这里没有「公开 / 只读 / 访客」这样的权限角色；简历展示页只是通过项目密钥鉴权后的简历 HTML 视图，不是另一级访问权限。没有账号体系：不引入用户名 / 多用户 / 角色 / 注册 / 第三方登录，只有**项目启动时生成、持久化的项目密钥**。

- **启动生成**：`instrumentation.ts` 在服务开始处理请求前调用 `ensureAuthRecord()`。密钥文件默认是 `data/auth-key.json`（与数据库、上传、PDF 同一个数据卷；可用 `AUTH_KEY_PATH` 改路径）。文件不存在时才生成：24 字节密码学随机数 → 32 位 base64url 字符；写盘权限 0600，`data/` 已在 `.gitignore`。之后重启沿用同一密钥；文件损坏不会被静默换钥。删除该文件并重启会生成新密钥（所有旧会话失效）。
- **首次 START**：首页的 START 按钮调用 `POST /api/auth/start`。如果密钥还没被确认保存过，返回 `{ state: 'setup', key }`；页面展示唯一密钥，要求用户复制并勾选“我已保存” → `POST /api/auth/claim` 校验后把 `claimedAt` 写入文件、直接设置密钥鉴权会话并进入 `/admin`。
- **之后的 START**：`/api/auth/start` 只返回 `{ state: 'locked' }`，首页弹层显示密钥输入框；`POST /api/auth/login` 校验 `{ key }` 成功后设置会话。已有有效会话时点 START 直接进入管理页；访问受保护页面被重定向到 `/?start=1&next=…` 时会自动打开对应弹层，成功后回原地址（只接受站内路径，默认 `/admin`）。
- **会话**：仍是 HttpOnly、`SameSite=Strict` 的签名 Cookie `resumate_session`（`<过期时间>.<HMAC>`，7 天），签名 key 由当前项目密钥派生（`SHA-256("resumate-session:" + key)`）；反向代理传 `x-forwarded-proto: https` 时加 `Secure`。服务端不存会话表；删除密钥文件并重启会让所有旧会话失效。退出登录只是清浏览器 Cookie。
- **两道闸**：`proxy.ts` 做乐观拦截——未解锁的后台页面、`/r/*`（展示页与 PDF）与 `/internal/*` 307 到 `/?start=1&next=…`，接口回 401，跨站 Origin 的写请求回 403；每个后台页面、展示页、内部 PDF 模板与 Route Handler 在贴近数据处再用 `requireAdminPage` / `requireAdminApi` 校验（`lib/auth/guard.ts`）。不再有开发免登录或“未配置口令”状态。
- **限速**：登录接口 `/api/auth/login` 按来源 IP 15 分钟 10 次失败，另有全局 15 分钟 50 次兜底，状态在进程内存里、重启清零、多实例不共享。真正防爆破建议放在反向代理层（nginx `limit_req` / fail2ban）。`/api/auth/claim` 依赖只有未领取时才返回的密钥。
- **无需密钥的入口**：只有站点首页 `/`、`/login`（仅为重定向到 `/?start=1`）、`/robots.txt`、`/sitemap.xml`、`/api/health`，以及 START 流程的 `/api/auth/start|claim|login|logout`。它们只提供入口与自检，不含简历内容。`/admin`、`/edit/[id]`、展示页 `/r/[slug]` 与 `/r/[slug]/resume.pdf`、上传图片读取（`/api/uploads/<name>`）、`/internal/pdf/[slug]` 与所有数据读写 API 都需要有效的项目密钥鉴权会话——**任何持钥人对所有简历都有完整权限**。
- **首次部署提醒**：密钥在未被确认保存前，任何能打开首页并点 START 的人都会看到它。公网部署请先在可信环境完成第一次 START 并保存密钥（或先在本机启动领取），完成后界面只接受输入。`/api/health` 的 `auth.claimed` 可用来判断是否已领取。

## 备份与迁移

- 备份整个 `data/` 目录：`resumes.db`（以及 `-wal` / `-shm`）、`uploads/` 图片、`pdf/` 里生成的 PDF、`auth-key.json` 项目密钥。所有文件都在同一个数据卷里。
- `auth-key.json` 是项目密钥凭证，也是全部权限的凭证：不要提交、不要打进镜像、不要发给不可信的人。丢失后删除它并重启可重新生成密钥（旧会话全部失效）。
- 原来的 JSON 导入 / 导出功能已删除；编辑器与后台菜单里不再有「导入 JSON / 导出 JSON」入口，对应的两个 API 也已移除。

## 部署（Docker + SQLite）

```bash
docker compose up -d --build     # http://localhost:3000；数据卷挂在 ./data
```

- 镜像是多阶段构建的 standalone 产物（`.next/standalone` + `.next/static` + `db/migrations`），以非 root 用户运行，内置健康检查；运行镜像里另装了 chromium 与 Noto CJK 字体用于 PDF 导出（约 900MB）。
- **校徽库表**：SQLite 除 `resumes` 外还有 `school_logos`（`id`、`name`、`aliases`、`mime`、`image BLOB`、`width`、`height`、`sort`、`created_at`）；当前只收录东北大学，种子在迁移 `0006_school_logos` 里，新增学校往表里追加行即可被搜索到。
- **启动即迁移并确保密钥**：`instrumentation.ts` 在服务开始处理请求前把 `db/migrations` 里未应用的迁移跑一遍（幂等），并生成 / 加载 `data/auth-key.json`（首次启动生成，重启沿用）；`next build` 阶段不碰数据库也不生成密钥，所以构建机不需要数据卷或密钥。
- 环境变量：`DATABASE_PATH`（默认 `/app/data/resumes.db`）、`AUTH_KEY_PATH`（可选，默认 `data/auth-key.json`）、`PORT` / `HOSTNAME`、`TZ`（后台里"更新于"按时区显示，compose 默认 `Asia/Shanghai`）、`SITE_URL`（正式域名，见 SEO）。镜像里已设 `PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium`；PDF 与上传的图片固定落在数据卷的 `data/pdf`、`data/uploads`。不再需要 `ADMIN_PASSWORD`。
- 前面建议挂一层反向代理（nginx / Caddy）做 TLS 与请求限制。应用已带 `X-Accel-Buffering: no`，nginx 不用额外关缓冲；展示页是流式渲染的。
- 备份：`data/` 目录（`resumes.db` 及其 `-wal` / `-shm`，`uploads/` 图片、`pdf/` 里生成的 PDF，以及 `auth-key.json` 项目密钥——注意后者是凭证）。升级镜像后首次启动会自动跑迁移。
- 首次部署：容器起来后在浏览器打开首页点 START，复制并保存界面展示的项目密钥；请先在本机或可信网络下完成这一步，再对公网开放。

不用 Docker 时等价的三步：`npm run build`，把 `.next/static/`、`db/migrations/` 拷进 `.next/standalone/`，然后 `node .next/standalone/server.js`（或直接 `next start`）；同样首次点首页 START 领取密钥。

**运维脚本**（仓库根目录；线上服务器用 systemd 单元 `nb-resume` 管理，不是容器）：

```bash
./start.sh            # 仅启动（使用已有构建产物）
./start.sh --build    # 先构建（npm ci --ignore-scripts → next build → 组装 standalone）再启动
./stop.sh             # 停止服务
./stop.sh --status    # 查看运行状态（systemd 服务状态 / MainPID / 端口 / 健康检查）
```

存在 systemd 单元 `nb-resume` 时脚本交给 `systemctl` 管理；没有 systemd 的环境（如本地 git-bash）改为 nohup 后台运行 `.next/standalone/server.js`，PID / 日志 / 环境记录在 `.run/`（可用 `BIND_HOST`、`PORT`、`NEXT_PUBLIC_BASE_PATH` 覆盖）。内存小的服务器（如 1.6GB）不要在线 `--build`，请在本地构建后上传产物。

非 Docker 的 Linux 服务器要导出 PDF，还需安装 Chrome / Chromium 与中文字体（如 `google-noto-sans-cjk-sc-fonts`、`google-noto-serif-cjk-sc-fonts`），并用 `PUPPETEER_EXECUTABLE_PATH` 指向浏览器；缺任一项时 PDF 接口返回 503，其余功能不受影响。

线上实例（`http://121.199.58.143/nbResume`）的完整发版流程（部署形态、本地构建上传步骤、改动类型对照、备份回滚与已知坑）见 [docs/release-process.md](docs/release-process.md)。

**子路径部署**（例如挂在 `http://host/nbResume/`）：构建与运行时都设 `NEXT_PUBLIC_BASE_PATH=/nbResume`（`next.config.ts` 的 `basePath` 跟随它；静态资源、链接、redirect、上传地址、PDF 内部模板都会带上前缀，默认空串＝根路径）。反向代理要把**完整前缀**原样转给应用：nginx 用 `location /nbResume/ { proxy_pass http://127.0.0.1:3100; }`（`proxy_pass` 末尾不要带 `/`，否则前缀会被剥掉）。

## 技术栈

Next.js 16（App Router · Cache Components · Turbopack）· React 19 · TypeScript · SQLite（better-sqlite3 + Drizzle）· Zod · CSS Modules · 字体 @fontsource-variable 自托管（Inter / Noto Sans SC / Noto Serif SC / JetBrains Mono，woff2 打包在本地、按 unicode-range 分片，构建与运行都不访问 Google Fonts）

## 模块类型

| 类型 | 说明 | 单例 |
|---|---|---|
| `basics` | 姓名、头衔、一句话简介（仅展示页）、个人照片、联系方式、求职状态、Hero 轮播头衔 | ✓ |
| `about` | 自我评价 + 性格标签 | ✓ |
| `education` | 学校、校徽、学位、专业、GPA、课程 | ✓ |
| `experience` | 实习 / 工作经历：公司 / 职位 / 部门 / 城市 / 月份起止 + 通用富文本；可选子模块模式 | ✓ |
| `projects` | 项目经历：经历名称 / 角色 / 部门 / 城市 / 月份起止 + 通用富文本；可选子模块模式 | ✓ |
| `skills` | 分组技能，可选 1–5 星等级 | ✓ |
| `credentials` | 证书与荣誉 | ✓ |
| `languages` | 语言能力 | ✓ |
| `portfolio` | 作品集图片 | ✓ |
| `custom` | 自由命名，可多个（校园经历 / 开源贡献等） | ✗ |

模块级操作：拖拽排序、显示 / 隐藏、重命名、删除，改动即时生效并自动保存（请求串行，不会乱序覆盖）；全局撤销 / 重做已删除（富文本编辑框内有自己的局部撤销 / 重做）。

实习 / 工作经历与项目经历的表单只保留：名称 → 角色 → 所在部门 / 所在城市 → 工作时间（月份粒度日历，起止可分别选；结束可「至今」）→ 内容（通用富文本编辑框）→「子模块模式」开关。**默认不启用子模块模式**；开启后，每个子模块只保留 **名称 / 角色 / 通用编辑框** 三项（父条目字段仍在）。子模块数据在关闭时保留但不展示；旧数据有具名子项目时迁移后会自动开启，旧数据里只有扁平要点时则转为非子模块模式并把要点写进主富文本。

必填字段为空的条目（如刚点「添加一条」还没填公司名）**可以正常保存**，字段下会提示未填写；这些条目不进预览 / 展示页 / PDF，填好即自动出现。链接没写协议头（`github.com/me`）会在展示时自动补 `https://`；协议头只放行 `http` / `https` / `mailto` / `tel`，其余（如 `javascript:`）不渲染。

## 目录

```
proxy.ts                后台访问控制（乐观拦截：页面跳转 / 接口 401 / 跨站写请求 403）
instrumentation.ts      服务启动钩子：跑迁移、生成 / 加载项目密钥
app/
  page.tsx              站点首页（一屏一页的产品展示；metadata + 首屏复位）
  landing.tsx · landing.module.css   产品展示内容与版式（滚动吸附、进入显影、滚轮翻页）
  start-gate.tsx · start-gate.module.css  首页 START 的项目密钥弹层（首次领取 / 输入 / ?start=1 自动打开）
  home-shots/           首页产品展示用的真实界面 WebP 截图（校招蓝 / 双栏 / 学术 / 编辑器 / 后台）
  school-logos/         旧校徽静态资源（neu.png，仅作历史兼容兜底；现行校徽库存于数据库 school_logos 表）
  admin/                后台：简历列表（library.tsx：搜索 / 排序 / 复制对话框）、新建、首启引导（onboarding.tsx）
  （/login 旧地址由 next.config.ts 的 redirects 跳到 /?start=1）
  edit/[id]/            编辑器页
  r/[slug]/             展示页（需登录）+ resume.pdf 下载（需登录）
  internal/pdf/[slug]/  仅服务端 PDF 生成器使用的内部纸面模板（需登录、无用户入口、noindex）
  error.tsx · global-error.tsx · not-found.tsx   错误 / 404 兜底
  api/resumes/          需会话：GET 列表 / POST 新建；[id] GET / PATCH / DELETE；[id]/duplicate 复制为新简历
  api/uploads/          图片上传与读取（GET / POST 都需会话）
  r/[slug]/resume.pdf/  当前简历的 PDF 下载（服务端 Chromium 按需生成）
  robots.ts · sitemap.ts  搜索引擎入口（SITE_URL 决定绝对地址）
  api/auth/             start（首次展示 / 判断）· claim（确认保存）· login（输入密钥）· logout
  api/health/           探活（无需密钥）
components/
  editor/               编辑器（保存状态区、可收起的模块导航含状态、10 种编辑器、通用富文本编辑框 rich-text-editor）
  resume/sheet.tsx      Sheet / SheetFlow（A4 纸面与分栏内容流）
  resume/paginated-sheet.tsx  A4 多页分页预览（量栏数、逐页裁切、页码）
  showcase/             展示页（Hero、项目轮播 / 移动端列表、详情面板、样式菜单）
  auth/                 退出登录
  glass/                玻璃拟态共享层：主题 token、极光背景、品牌字标、指针柔光
  ui/                   Icon（线性图标）、表单控件、Toast
lib/auth/               key-store（启动生成 / 持久化 / 领取密钥）· session（令牌、密钥校验）· cookie · throttle · guard
lib/resume/
  schema.ts             所有类型、Zod schema、模块元信息、旧数据 → 富文本迁移
  render.ts             ResumeContent → Block IR（三种视图共用）
  rich-text.ts          富文本白名单清洗、纯文本 / 列表提取、安全链接归一化
  editor.ts             useEditor：reducer、自动保存（串行队列）；全局 undo/redo 已移除
  typography.ts         文字排版的预设夹取 / 旧 fontScale 换算 / CSS 变量映射 / 预览版心几何
  repo.ts               数据访问（当前内容、复制；读操作经 io() 排除出构建期预渲染）
  readiness.ts          个人信息检查辅助（getBasics / hasName / hasContact；左栏模块状态用）
  module-status.ts      左栏模块状态（✓ 完整 / N 条 / ! N 条未完善 / 空 / 已隐藏）
  library.ts            后台列表的搜索 / 排序纯函数
  pdf.ts                服务端生成 PDF（无头浏览器 + 内部 /internal/pdf/[slug] 模板）
  uploads.ts            图片上传：文件头识别、文件名规则
  default-content.ts    新建简历的模板（示例 sample / 空白 blank）
db/                     Drizzle schema + migrations + migrate.ts
tests/                  node:test 单元 / 集成测试（npm test）
scripts/
  seed.ts               写入示例简历
  smoke.mjs             端到端冒烟（headless 浏览器，含文字排版自动保存与展示页验证，见下）
  check-encoding / fix-mojibake / README.md   编码事故相关工具与约定
Dockerfile · docker-compose.yml · .github/workflows/ci.yml
data/resumes.db         SQLite（已 gitignore）
```

## 数据库

SQLite 文件位于 `data/resumes.db`，路径由 `.env` 的 `DATABASE_PATH` 控制（复制 `.env.example`）。

```bash
npm run db:generate    # 修改 db/schema.ts 后生成迁移
npm run db:seed        # 执行迁移（幂等）+ 无简历时写入示例
npm run db:studio      # Drizzle Studio 查看数据
```

迁移在服务启动时自动应用（开发与生产都是），不需要手动跑。Schema 用 Drizzle 定义，迁移到 PostgreSQL 只需换 driver 和 `drizzle.config.ts` 的 dialect。

## 测试与 CI

```bash
npm run typecheck
npm run lint           # eslint（next core-web-vitals + typescript）
npm test               # node:test：schema / 文字排版 / 富文本清洗与旧数据迁移 / IR / reducer（无全局历史）/ 会话与密钥文件 / 数据访问 / 升级迁移（含删除旧快照两列 + typography 列）/ 上传与 URL 规范化 / 个人信息检查 / 模块状态 / 后台列表（临时 SQLite）
npm run smoke          # 端到端：需要一个正在运行的实例
```

`npm run smoke` 用 headless Edge（其它系统用 `SMOKE_BROWSER` 指定浏览器）对一个运行中的实例走一遍：START 入口与健康检查、未解锁 401 / 跳首页 START、首次密钥领取（`/api/auth/claim`）、错误密钥 401、正确密钥登录并下发 Cookie、跨站 403、已有会话识别 → 新建 → 未通过鉴权访问展示页 / PDF 被 307 拦下，鉴权后立即能看到 → 简化表单（字段 / 旧字段移除 / 默认非子模块模式 / 月份日历 / 子模块三字段）→ 通用富文本（工具栏、选区加粗、编辑器内撤销重做）→ 自动保存落库 → 检查无旧内容状态 UI → 「更多」菜单（下载 PDF、无打印 / 导出）→ 体检入口已全部移除 → 左栏模块状态 → 桌面左栏收起为 56px 图标栏 / 展开与 localStorage 偏好 → A4 分页预览（页数、420×594、页码与标题、四种版式切换）→ 文字排版（字号 / 行间距 / 模块间距 / 页边距四个下拉、纸面计算样式、预览版心随页边距变化、自动保存、展示页 CSS 变量、恢复默认）→ 保存后展示页立即读到新内容 → 真 PDF 下载（未鉴权不可下载）→ 防抖窗口内跳走不丢字 → 上传图片（未鉴权 401）→ 已删除的旧内容状态 / 导入 / 导出 API → 后台列表（搜索 / 排序，无状态筛选、卡片动作、重命名、「复制为新简历」对话框、菜单删除）→ 新首页（6 屏滚动展示、无导航栏、首屏 Start + 底部产品展示入口、滚动吸附、刷新回第一页、已有会话 START 直达管理页）→ robots / sitemap 不再索引展示页 → 展示页可访问性 → 移动端编辑器（390px 顶栏、抽屉工具区含「无全局撤销重做」、A4 预览浮层）→ 移动端展示页（项目垂直列表、富文本内容、查看详情、Esc 还焦点）→ 退出。它只新建和删除自己创建的 `smoke-*` 简历，需要一个没有其他简历的测试库（列表数量断言）；目标不是本机地址时要求显式 `SMOKE_ALLOW_REMOTE=1`。

```bash
SMOKE_BASE=http://localhost:3000 npm run smoke          # 同目录实例：默认读 data/auth-key.json（或 AUTH_KEY_PATH）
SMOKE_BASE=http://localhost:3000 SMOKE_KEY=… npm run smoke   # 远程 / 独立测试库：显式给密钥；若尚未领取会先 /api/auth/claim
SMOKE_SERVER_LOG=/path/to/server.log npm run smoke     # 可选：顺带断言服务端日志里没有 Error
```

浏览器侧完全看不到的错误（比如 Cache Components 下预渲染期读到不稳定值）只会出现在服务端日志里，所以把日志交给 `SMOKE_SERVER_LOG` 一起检查更可靠。

GitHub Actions（`.github/workflows/ci.yml`）在 push / PR 时跑 typecheck → lint → test → build，构建不需要数据库。

改 Next 相关代码前先读 `node_modules/next/dist/docs/`（见 `AGENTS.md`），这一版和旧认知有不少出入（proxy 取代 middleware、错误边界用 `retry()`、`io()` 等）。

## 提交与推送约定

- 每次功能修改完成后都要在本地做一次提交（`git commit`），保持工作区干净、改动可追溯；较大的改动建议按功能拆成多次提交。
- 提交只保存在本地，**不要推送**；只有用户明确要求推送时才执行 `git push`。

## 主题

4 套主题通过 `<html data-theme>` 切换，所有颜色 / 字体 / 阴影走 `app/globals.css` 的 CSS 变量：

| id | 名称 | 风格 |
|---|---|---|
| `editorial` | 编辑部 | 暖白纸感 · 衬线标题 |
| `midnight` | 午夜 | 深色 · 无衬线 |
| `mint` | 薄荷 | 清爽浅绿 · 无衬线 |
| `sakura` | 樱花 | 柔和粉 · 衬线标题 |

> 四套主题只作用于**展示页**（`<html data-theme>`），三套纸面版式通用，可在编辑器「外观 → 展示页主题」里随时切换。A4 纸面预览与 PDF 不套用主题换肤：校招蓝纸面固定蓝白宋体，其余两套纸面版式也保持各自的纸面样式。

新增主题：在 `globals.css` 加 `[data-theme="xxx"]` 块，在 `lib/resume/render.ts` 的 `THEMES` 加一项，`schema.ts` 的 `THEME_IDS` 加 id。

约束：`--fg-3` 用于日期 / 帮助文字等小字，对 `--bg` 与 `--bg-elev` 的对比度都要 ≥ 4.5:1（WCAG AA）。

## 展示页

- **三套版式（含校招蓝 classic）的 `/r/[slug]` 都是同一套主题化 HTML 网页**：Hero 首屏、右侧 TOC、阅读进度条、经历时间轴、项目轮播 / 移动端列表与详情弹层，由该简历保存的 `theme` 换肤；主题可在右上角「样式」菜单里临时切换。展示页不再复用 A4 分页纸面（纸面只用于编辑器预览与 PDF，`CampusShowcase` 已删除）。双栏版式仍会把技能 / 证书 / 语言放进网页右侧栏。
- 区块**按编辑器里的模块顺序**渲染，标题用模块自己的标题；隐藏或内容为空的模块不渲染。右侧 TOC 同步。
- **首屏静态成立**：姓名、职位、摘要、行动按钮和头像是默认可读的静态内容；入场动画、逐字上升、打字机等只在 `prefers-reduced-motion: no-preference` 下叠加，区块 reveal 也以「默认可见 + 进场时播动画」实现，没有 JS / 禁用动效时内容完整可读。打字机去掉了 `aria-live`，读障层用 `srOnly` 提供完整静态职位文本。
- 行动优先级：**简历 PDF（主按钮）> 联系我 > 看项目**；主题切换收进右上角「样式」次级菜单（`details[data-style-menu]`，点选后自动收起）。顶部不再有打印按钮。
- 项目经历：桌面端（>760px）是**手动切换的卡片轮播**（方向键 / 圆点 / 左右按钮，已取消自动轮播）；**移动端（≤760px）降级为垂直列表**，同一批项目逐条呈现时间 / 角色 / 标题 / **通用富文本内容**与「查看详情」，内容始终在线性 DOM 中；卡片摘要取富文本纯文本前 110 字。
- 项目详情面板：点桌面中间卡片或列表「查看详情」在原位展开（`role=dialog` + `aria-modal`），显示部门 / 城市、富文本内容、启用子模块模式时的子模块（名称 / 角色 / 富文本）；打开时滚进视口并把焦点放到 44px 关闭按钮，Tab 焦点不出面板，Esc / 点击外部收起后焦点回到触发元素。
- 经历时间轴与项目卡片同样优先渲染通用富文本（`detail`）；旧标签 / 要点 / 链接行在新模式下隐藏。原「展示页精选」开关已从简化表单移除，但 `featured` 数据保留，开启过的旧条目仍会排在前面。
- 展示页与 PDF 都需要项目密钥鉴权：未通过鉴权访问 `/r/[slug]` 或 `/r/[slug]/resume.pdf` 会被 307 重定向到首页 START 入口。`?draft=1` 只是普通查询参数，没有特殊含义。
- 窄屏（≤1200px）预览改为顶栏按钮唤出的浮层；≤760px 模块导航改为顶栏 ☰ 唤出的抽屉。可点击的卡片头 / 导航项都是键盘可达的按钮。

## 纸面尺寸与分页

- 编辑器 A4 分页预览：页面 420×594（A4 比例 210 / 297，2px = 1mm），版心 = 页面 − 2×留白，留白 = 该简历的页边距 mm × 2（默认 8mm → 留白 16px、版心 388×562；由 `previewPageBox` 算出，经 `--flow-w / --flow-h / --col-gap` 传给 CSS）。经典 / 学术用 CSS 多栏把同一份 `SheetFlow` 放进固定高度的版心栏，溢出栏偏移「版心宽 + 40」；`PaginatedSheet` 量出总栏数后逐页裁切、平移展示并标注「第 x / N 页」。`break-inside: avoid` 让条目 / 子项目 / 页眉尽量完整，`break-after: avoid` 避免章节标题孤悬页尾。双栏经典因 grid 不能直接参与多栏，改为连续两栏纸面的纵向切片（每页最多一个版心高的一段），侧栏自然结束后后续页只有主栏；切片边界用 `computeVerticalBands` 按文本行 / 图片的纵向区间吸附——切线落在某一行中间时上移到该行顶部，把整行留到下一页（CSS zoom 缩放时坐标会先换算回未缩放布局 px）。条目全被必填过滤掉的空区块（空标题）在纸面 / PDF / 展示页都不渲染（`blockHasContent`）。
- 纸面内所有字号写成 `calc(Npx * var(--s) * var(--font-scale, 1))`（`--font-scale` = 该简历正文字号 pt ÷ 11.5），间距写成 `calc(Npx * var(--s))`；模块之间的垂直留白写成 `calc(var(--module-gap, 8.89px) * var(--s))`（`.section` 上下 padding 各一半，校招蓝只有上 padding）。分页预览 `--s: 1`；服务端内部 PDF 模板在打印媒体下用 `--s: 1.7`、`@page A4` + 该简历的页边距（默认 8mm，≈ 正文 11.5pt）。改纸面样式时不要写死 px，并同时确认分页预览与 PDF 模板没有溢出。
- 打印功能已删除：`/r/[slug]/print` 不再存在，展示页 / 编辑器 / 后台不再有「打印」入口。PDF 由内部 `/internal/pdf/[slug]` 模板在服务端生成，仍可从展示页 Hero 与编辑器「更多 → 下载 PDF」访问（都需要登录）。

## 已知限制

- 上传的是图片文件本身（存在数据卷里），简历里只存站内地址：备份 / 换实例要连 `data/uploads/` 一起搬（JSON 导入导出已删除）。
- 字体已改为 `@fontsource-variable` 自托管（`app/layout.tsx` 引入，家族名在 `globals.css` 绑定到 `--font-*` 变量），构建与运行不再依赖 fonts.gstatic.com；`next/font` 下的字体度量回退（size-adjust）不再生效，首屏字体切换可能有轻微位移。
- PDF 由服务端 Chromium 生成：容器里必须以 `--no-sandbox` 运行；如果哪天镜像里的 chromium 与字体缺失，下载接口会返回 503，请稍后重试或检查部署。
- A4 分页预览由浏览器多栏排版计算（双栏是纵向切片，切线已吸附到文本行 / 图片边界，不会切半行；极端布局下找不到安全切线才退回硬切），与服务端 Chromium 打印分页的断点可能略有差异；页数实时更新但不等同于服务端 PDF 的页数保证。服务端 PDF 的双栏版式依赖 Chromium 的 grid 跨页拆分：条目 / 子项目 / 页眉 `break-inside: avoid`（尽量整块换页），章节标题 `break-after: avoid`；不要再给整个 `.columns` 加 `break-inside: avoid`（会因整块放不下被推到下一页，导致第 1 页只剩页眉、后面多出几乎空白的一页）。打印时背景统一由 `html/body` 铺白、`.sheetWrap` 背景透明，避免跨页色块拼接。
- 没有生成 OpenGraph 缩略图（需要内置完整中文字体，~16MB）。
- 没有设置 CSP（Next 的内联脚本与行内样式需要 nonce 或放行）。
- 展示页对不存在的 slug 在流式渲染开始后才判定 404，因此可能返回 HTTP 200 + 404 页面（Next.js Cache Components 的预期行为）；404 文案由浏览器渲染，禁用 JS 的爬虫看到的是空壳。未登录访问会在 proxy 层先被 307 重定向到 START 入口。
- 后台里的日期按服务端时区显示，浏览器时区不同时可能差一天（容器用 `TZ` 指定）。
- Turbopack 偶发缓存污染导致 CSS Modules 解析为 `undefined`，删 `.next` 重启即可。
- 展示页项目详情面板是 `aria-modal` + 面板内 Tab 焦点循环，但没有给背景内容加 `inert`；「样式」菜单切换的主题只在当前页面临时生效（刷新后回到简历保存的主题）。
- 富文本目前只支持加粗 / 斜体 / 下划线 / 对齐 / 列表 / 缩进 / 链接等轻量格式（不支持图片、表格、标题层级、字体颜色与字号）；粘贴外部内容只保留纯文本。编辑器基于 `contenteditable` + `document.execCommand`，主要面向 Chromium / Edge（服务端 PDF 也用 Chromium）；其它浏览器的行为可能略有差异。链接只放行 `http` / `https` / `mailto` / `tel`。
- 文字排版仍是文档级控制（整份简历的正文字号 pt、行间距、正文加粗、模块间距与页边距），与选区级富文本格式叠加；字号上限 18pt 时展示页也跟着 `--font-scale` 放大；见 [编辑器文字排版调研](docs/editor-typography-research.md) 与 [富文本编辑框说明](docs/rich-text-editor.md)。
- 编辑器的模块排序仍只有拖拽；重命名同时支持双击和「重命名」按钮，尚未收敛为单一明确入口（均为提案 P1 项）。
- 展示页右侧 TOC 的文字仍只在悬停 / 激活时显示，移动端没有固定目录入口（提案 P1 项）。
