import s from '@/app/status.module.css';

/** 访客打开的简历链接不存在：不暴露"后台首页"，只给出中性的说明 */
export default function ResumeNotFound() {
  return (
    <main className={s.page}>
      <div className={s.card}>
        <div className={s.code}>404</div>
        <h1 className={s.title}>这份简历不存在</h1>
        <p className={s.text}>链接可能有误，或者简历已被删除、下线。</p>
      </div>
    </main>
  );
}
