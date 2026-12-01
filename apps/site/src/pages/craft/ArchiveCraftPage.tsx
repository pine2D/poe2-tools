// /craft/ 轻量归档引导页（DESIGN §6.1）：装备工坊已退出主导航，保留此地址引导前往首页黑曜展台与 CoE。
import type { ReactElement } from 'react'
import { Icon } from '../../shared/components/Icon'
import { SiteFooter } from '../../shared/components/SiteFooter'
import { SiteHeader } from '../../shared/components/SiteHeader'

const COE_BETA = 'https://beta.craftofexile.com/?game=poe2'

export function ArchiveCraftPage(): ReactElement {
  return (
    <div className="pt-backdrop portal">
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      <SiteHeader active="craft" />
      <main id="main" tabIndex={-1} className="portal-main craft-archive">
        <section className="pt-altar craft-archive__panel" aria-labelledby="craft-archive-title">
          <header className="craft-archive__head">
            <p className="craft-archive__eyebrow">PoE2 Tools · 入口归档</p>
            <h1 id="craft-archive-title" className="pt-hero-title">
              装备工坊
            </h1>
            <p className="craft-archive__lead">
              独立制作模拟工坊已退出本站主入口。现在可以直接在首页粘贴游戏内装备文本进行中英对照、查看通货与预兆确定性规则，并一键带进{' '}
              <span className="nw">Craft of Exile</span> 测算词缀池权重。
            </p>
          </header>
          <div className="craft-archive__actions">
            <a className="pt-btn pt-btn--primary" href="/">
              前往首页黑曜展台
              <Icon name="arrow-right" />
            </a>
            <a className="pt-btn" href={COE_BETA} target="_blank" rel="noopener noreferrer">
              打开 Craft of Exile Beta
              <Icon name="external" size={15} />
            </a>
            <a className="pt-btn" href="/extension/">
              安装中文助手
              <Icon name="arrow-right" />
            </a>
          </div>
          <ul className="pt-forge-well craft-archive__list">
            <li>
              <strong>装备鉴装与通货预兆透视 → 首页（/）</strong>
              <span>
                直接按 Ctrl+V 粘贴游戏内 Ctrl+Alt+C 装备文本，查看中英对照、总秒伤、Roll
                进度条与混沌／崇高／剥离／神圣／破裂预兆规则。
              </span>
            </li>
            <li>
              <strong>完整词缀池权重与做装模拟 → Craft of Exile Beta + 中文助手</strong>
              <span>
                搭配本站 Chrome 扩展可在 CoE Beta
                英文界面显示国服简体术语、支持中文搜索与高级装备文本转换。
              </span>
            </li>
            <li>
              <strong>.build 构筑汉化与阶段比较 → 构筑汉化（/build/）</strong>
              <span>导入官方 Build Planner 文件，在浏览器本机生成国服简体或台服繁体中文版。</span>
            </li>
          </ul>
          <p className="craft-archive__note">
            历史数据目录与回归覆盖保留在代码仓库中，供扩展名称对照与离线验证使用；此页面不再加载重型制作目录。
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
