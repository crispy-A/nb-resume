import { HomeLanding } from './home-landing';
import { HomeStage } from './home-stage';

/**
 * 首页：品牌 LOGO + 功能简介 + START 入口。
 * 不再展示已发布简历列表；管理入口统一通过 START 解锁（首次展示密钥，之后输入密钥）。
 */
export default function HomePage() {
  return (
    <HomeStage>
      <HomeLanding />
    </HomeStage>
  );
}
