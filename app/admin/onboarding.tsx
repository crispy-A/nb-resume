'use client';

import { NewResumeButton } from './new-button';
import g from '@/components/glass/glass.module.css';
import s from './admin.module.css';

/** 一份简历都没有时的首启引导：示例或空白两条路 */
export function Onboarding() {
  return (
    <section className={s.onboard}>
      <div className={s.onboardIntro}>
        <p className={g.eyebrow}>
          <span className={g.eyebrowDot} aria-hidden="true" />
          GET STARTED · 从这里开始
        </p>
        <h1 className={s.onboardTitle}>先建第一份简历</h1>
        <p className={s.onboardHint}>两种起点，之后都能随便改。保存后即可在展示页查看最新内容。</p>
      </div>
      <div className={s.onboardGrid}>
        <article className={s.choice}>
          <span className={s.choiceIndex}>01 <em className={s.choiceBadge}>推荐</em></span>
          <h3 className={s.choiceTitle}>从示例模板开始</h3>
          <p className={s.choiceText}>预填一份完整的示例简历，照着替换成自己的经历。第一次用推荐这个。</p>
          <NewResumeButton template="sample" className={s.primary} label="用示例开始" />
        </article>
        <article className={s.choice}>
          <span className={s.choiceIndex}>02</span>
          <h3 className={s.choiceTitle}>从空白开始</h3>
          <p className={s.choiceText}>基本信息、教育、经历、项目、技能五个模块已备好，逐项填写。</p>
          <NewResumeButton template="blank" className={s.secondary} label="新建空白简历" />
        </article>
      </div>
    </section>
  );
}
