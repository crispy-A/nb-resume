import { createModule, DEFAULT_SCHOOL_LOGO_URL, type ResumeContent } from './schema';

/**
 * 空白起点：最常用的几个模块都在、字段留空，第一次用的人照着填即可。
 * basics 的 name 留空 → 编辑器立刻提示"1 处未完善"，顺带教会用户"必填项"这件事。
 */
export function buildBlankContent(): ResumeContent {
  const basics = createModule('basics');
  basics.items.name = '';
  return { modules: [basics, createModule('education'), createModule('experience'), createModule('projects'), createModule('skills')] };
}

/**
 * 默认模板：新建简历时预填的结构（含示例内容，用户可改可删）。
 * 也用于 seed 脚本初始化数据库。
 */
export function buildDefaultContent(): ResumeContent {
  const basics = createModule('basics');
  basics.items = {
    name: '陈可欣',
    headline: '前端工程师 · React / TypeScript',
    summary: '三年前端经验，专注 React 生态与工程化。做过日活百万的 B 端产品，也写过从 0 到 1 的设计系统。正在寻找能够深入业务的团队。',
    location: '上海 · 可远程',
    email: 'kexin@example.com',
    phone: '138-0000-0000',
    avatarUrl: '',
    openToWork: true,
    links: [
      { label: 'GitHub', url: 'https://github.com/kexin' },
      { label: '掘金', url: 'https://juejin.cn/user/kexin' },
    ],
    headlines: ['前端工程师 · React / TypeScript', '做过日活百万的 B 端产品', '从 0 到 1 的设计系统作者', '正在寻找能深入业务的团队'],
  };

  const education = {
    ...createModule('education'),
    items: [
      {
        id: 'edu_1',
        school: '华东师范大学',
        degree: '本科',
        major: '软件工程',
        period: { start: '2021-09', end: '2025-06' },
        gpa: '3.7 / 4.0',
        courses: ['数据结构', '操作系统', '分布式系统', '人机交互'],
        honors: '',
        logoUrl: DEFAULT_SCHOOL_LOGO_URL,
      },
    ],
  };

  const experience = {
    ...createModule('experience'),
    title: '实习经历',
    items: [
      {
        id: 'exp_1',
        org: '字节跳动',
        role: '前端开发实习生',
        department: '飞书',
        location: '上海',
        period: { start: '2024-06', end: '2024-09' },
        detail: '<p>负责飞书审批流前端模块重构与设计系统组件库建设：</p><ul><li>负责飞书审批流前端模块重构，将 12 个遗留 Class 组件迁移到 Hooks，包体积减少 <strong>38%</strong></li><li>参与设计系统组件库建设，封装 8 个基础组件，被 5 个业务线接入</li><li>协助处理线上问题，跟进用户反馈</li></ul>',
        submoduleMode: false,
        url: '',
        tags: ['React', 'TypeScript', 'Semi Design'],
        subprojects: [
          {
            id: 'sub_1',
            name: '审批流前端模块重构',
            role: '核心开发',
            detail: '<ul><li>负责飞书审批流前端模块重构，将 12 个遗留 Class 组件迁移到 Hooks，包体积减少 38%</li></ul>',
            summary: '',
            tags: [],
            bullets: ['负责飞书审批流前端模块重构，将 12 个遗留 Class 组件迁移到 Hooks，包体积减少 38%'],
            links: [],
          },
          {
            id: 'sub_2',
            name: '设计系统组件库',
            role: '参与者',
            detail: '<ul><li>参与设计系统组件库建设，封装 8 个基础组件，被 5 个业务线接入</li><li>协助处理线上问题，跟进用户反馈</li></ul>',
            summary: '',
            tags: [],
            bullets: ['参与设计系统组件库建设，封装 8 个基础组件，被 5 个业务线接入', '协助处理线上问题，跟进用户反馈'],
            links: [],
          },
        ],
        featured: true,
      },
      {
        id: 'exp_2',
        org: '美团',
        role: '前端开发实习生',
        department: '到店事业群',
        location: '上海',
        period: { start: '2023-07', end: '2023-09' },
        detail: '<p>负责商家数据看板的前端开发与性能优化：</p><ul><li>主导商家数据看板前端开发，整合 12 张分散报表，日均访问 2000+</li><li>推动 ECharts 按需加载方案，首屏 JS 体积减少 41%</li></ul>',
        submoduleMode: false,
        url: '',
        tags: ['Vue 3', 'ECharts', 'Vite'],
        subprojects: [
          {
            id: 'sub_3',
            name: '商家数据看板',
            role: '前端开发',
            detail: '<ul><li>主导商家数据看板前端开发，整合 12 张分散报表，日均访问 2000+</li><li>推动 ECharts 按需加载方案，首屏 JS 体积减少 41%</li></ul>',
            summary: '',
            tags: [],
            bullets: ['主导商家数据看板前端开发，整合 12 张分散报表，日均访问 2000+', '推动 ECharts 按需加载方案，首屏 JS 体积减少 41%'],
            links: [],
          },
        ],
        featured: true,
      },
    ],
  };

  const projects = {
    ...createModule('projects'),
    items: [
      {
        id: 'prj_1',
        name: '低代码表单引擎',
        role: '核心开发者',
        department: '前端架构组',
        location: '上海',
        period: { start: '2024-10', end: null },
        detail: '<p>基于 JSON Schema 的表单描述协议，拖拽画布与属性面板。表单搭建时间从 2 小时缩短到 15 分钟。</p><ul><li>设计基于 JSON Schema 的表单描述协议，支持 30+ 控件类型与联动规则</li><li>实现了拖拽画布与属性面板，表单搭建时间从 2 小时缩短到 15 分钟</li></ul><p>项目地址：<a href="https://form.kexin.dev">form.kexin.dev</a></p>',
        submoduleMode: false,
        summary: '基于 JSON Schema 的表单描述协议，拖拽画布与属性面板。表单搭建时间从 2 小时缩短到 15 分钟。',
        tags: ['React', 'TypeScript', 'Zustand', 'Monaco', 'Vite'],
        subprojects: [
          {
            id: 'sub_4',
            name: 'Schema 协议与渲染引擎',
            role: '',
            detail: '<ul><li>设计基于 JSON Schema 的表单描述协议，支持 30+ 控件类型与联动规则</li></ul>',
            summary: '',
            tags: [],
            bullets: ['设计基于 JSON Schema 的表单描述协议，支持 30+ 控件类型与联动规则'],
            links: [],
          },
          {
            id: 'sub_5',
            name: '拖拽画布',
            role: '',
            detail: '<ul><li>实现了拖拽画布与属性面板，表单搭建时间从 2 小时缩短到 15 分钟</li></ul>',
            summary: '',
            tags: [],
            bullets: ['实现了拖拽画布与属性面板，表单搭建时间从 2 小时缩短到 15 分钟'],
            links: [],
          },
        ],
        links: [{ label: '线上地址', url: 'https://form.kexin.dev' }],
        coverUrl: '',
        featured: true,
      },
      {
        id: 'prj_2',
        name: '飞书设计系统组件库',
        role: '前端开发实习生',
        department: '设计系统组',
        location: '上海',
        period: { start: '2024-06', end: '2024-09' },
        detail: '<p>封装 8 个基础组件，统一 5 个业务线的交互与视觉规范。</p><ul><li>封装 Button、Modal、Table 等 8 个基础组件，单元测试覆盖率 90%+</li></ul>',
        submoduleMode: false,
        summary: '封装 8 个基础组件，统一 5 个业务线的交互与视觉规范。',
        tags: ['React', 'Semi Design', 'Storybook'],
        subprojects: [
          { id: 'sub_6', name: '', role: '', detail: '<ul><li>封装 Button、Modal、Table 等 8 个基础组件，单元测试覆盖率 90%+</li></ul>', summary: '', tags: [], bullets: ['封装 Button、Modal、Table 等 8 个基础组件，单元测试覆盖率 90%+'], links: [] },
        ],
        links: [],
        coverUrl: '',
        featured: true,
      },
      {
        id: 'prj_3',
        name: '商家数据看板',
        role: '前端开发实习生',
        department: '数据产品组',
        location: '上海',
        period: { start: '2023-07', end: '2023-09' },
        detail: '<p>把 12 张分散报表整合成一个可筛选的看板，日均访问 2000+。</p><ul><li>设计筛选器状态机，支持 20+ 维度组合筛选且 URL 可分享</li></ul>',
        submoduleMode: false,
        summary: '把 12 张分散报表整合成一个可筛选的看板，日均访问 2000+。',
        tags: ['Vue 3', 'ECharts', 'Pinia'],
        subprojects: [
          { id: 'sub_7', name: '', role: '', detail: '<ul><li>设计筛选器状态机，支持 20+ 维度组合筛选且 URL 可分享</li></ul>', summary: '', tags: [], bullets: ['设计筛选器状态机，支持 20+ 维度组合筛选且 URL 可分享'], links: [] },
        ],
        links: [],
        coverUrl: '',
        featured: true,
      },
    ],
  };

  const skills = {
    ...createModule('skills'),
    items: {
      showLevels: false,
      groups: [
        { id: 'sg_1', name: '前端基础', skills: [{ name: 'TypeScript', note: '类型体操 / 泛型设计' }, { name: 'React', note: 'Hooks / 并发特性 / RSC' }, { name: 'Next.js', note: 'App Router / ISR' }, { name: 'CSS', note: 'Tailwind / CSS 变量 / 动效' }] },
        { id: 'sg_2', name: '工程化', skills: [{ name: 'Vite', note: '插件开发 / 构建优化' }, { name: 'Node.js', note: 'CLI / 脚本 / BFF' }, { name: '测试', note: 'Vitest / Playwright' }, { name: 'CI / CD', note: 'GitHub Actions' }] },
        { id: 'sg_3', name: '协作', skills: [{ name: 'Figma', note: '设计稿到代码' }, { name: 'Code Review', note: '规范制定' }, { name: '技术文档', note: 'RFC / 教程' }] },
      ],
    },
  };

  const credentials = {
    ...createModule('credentials'),
    items: [
      { id: 'cred_1', title: '国家奖学金', issuer: '教育部', date: '2023-10', url: '', description: '前 1%' },
      { id: 'cred_2', title: 'ACM 区域赛铜奖', issuer: 'ACM-ICPC', date: '2022-11', url: '', description: '' },
    ],
  };

  const languages = {
    ...createModule('languages'),
    items: [
      { id: 'lang_1', name: '中文', proficiency: '母语', level: 5 },
      { id: 'lang_2', name: '英语', proficiency: 'CET-6 · 可流畅阅读文档', level: 4 },
    ],
  };

  const custom = {
    ...createModule('custom', '开源贡献'),
    visible: false,
    items: [
      {
        id: 'cus_1',
        title: 'ant-design · Contributor',
        subtitle: '',
        body: '提交 6 个 PR，修复 Table 虚拟滚动在 Safari 下的白屏问题。',
        period: undefined,
      },
    ],
  };

  return { modules: [basics, education, experience, projects, skills, credentials, languages, custom] };
}
