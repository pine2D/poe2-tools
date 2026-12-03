// /craft/ 轻量归档引导页（DESIGN §6.1）：装备工坊已退出主导航，保留此地址引导前往首页黑曜展台与 CoE。
import type { ReactElement } from 'react'
import { Icon } from '../../shared/components/Icon'
import { SiteFooter } from '../../shared/components/SiteFooter'
import { SiteHeader } from '../../shared/components/SiteHeader'
import { ForgeAtmosphere } from '../../shared/vfx/ForgeAtmosphere'
import { TorchLayer } from '../../shared/vfx/TorchLayer'

const COE_BETA = 'https://beta.craftofexile.com/?game=poe2'

export function ArchiveCraftPage(): ReactElement {
  return (
    <div className="pt-backdrop portal">
      <ForgeAtmosphere />
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      <SiteHeader active="craft" />
      <main id="main" tabIndex={-1} className="portal-main craft-archive">
        <section
          className="pt-altar craft-archive__panel"
          data-vfx-torch=""
          aria-labelledby="craft-archive-title"
        >
          <TorchLayer />
          <header className="craft-archive__head">
            <span className="craft-archive__crest" aria-hidden="true">
              <svg width="42" height="42" viewBox="0 0 42 42" fill="none" aria-hidden="true">
                <polygon
                  points="21,3 38,21 21,39 4,21"
                  fill="rgba(204,158,79,0.1)"
                  stroke="#cc9e4f"
                  strokeWidth="1.4"
                />
                <polygon
                  points="21,9 32,21 21,33 10,21"
                  fill="rgba(18,17,16,0.88)"
                  stroke="#efd085"
                  strokeWidth="1.2"
                />
                <path
                  d="M14,20 H28 L25,24 H17 Z M18,24 H24 L26,28 H16 Z"
                  fill="#efd085"
                  opacity="0.86"
                />
                <circle cx="21" cy="15.5" r="1.8" fill="#fff0be" />
              </svg>
            </span>
            <p className="craft-archive__eyebrow">PoE2 Tools · 入口归档</p>
            <h1 id="craft-archive-title" className="pt-hero-title">
              装备工坊
            </h1>
            <p className="craft-archive__lead">
              旧版离线制作模拟工坊已下线。请按当前需要前往对应入口：
            </p>
          </header>
          <ul className="craft-archive__cards">
            <li
              className="pt-forge-card pt-forge-card--featured craft-archive__card"
              data-vfx-torch=""
            >
              <TorchLayer />
              <div className="craft-archive__card-body">
                <strong>装备鉴装与通货预兆透视</strong>
                <span>
                  在首页按 Ctrl+V 粘贴游戏内 Ctrl+Alt+C 装备文本，查看中英对照、总秒伤、Roll
                  进度条与常用通货及预兆规则。
                </span>
              </div>
              <div className="craft-archive__card-actions">
                <a className="pt-btn pt-btn--primary" href="/">
                  前往首页鉴装
                  <Icon name="arrow-right" />
                </a>
              </div>
            </li>
            <li className="pt-forge-card craft-archive__card" data-vfx-torch="">
              <TorchLayer />
              <div className="craft-archive__card-body">
                <strong>完整词缀池权重与做装模拟</strong>
                <span>
                  在 Craft of Exile Beta 测算真实概率；搭配本站 Chrome 中文助手可在 CoE
                  英文界面原地显示国服简体术语并中文搜索。
                </span>
              </div>
              <div className="craft-archive__card-actions">
                <a className="pt-btn" href={COE_BETA} target="_blank" rel="noopener noreferrer">
                  打开 Craft of Exile Beta
                  <Icon name="external" size={15} />
                </a>
                <a className="pt-btn pt-btn--quiet" href="/extension/">
                  安装中文助手
                  <Icon name="arrow-right" />
                </a>
              </div>
            </li>
            <li className="pt-forge-card craft-archive__card" data-vfx-torch="">
              <TorchLayer />
              <div className="craft-archive__card-body">
                <strong>.build 构筑汉化与阶段比较</strong>
                <span>
                  导入官方 Build Planner
                  文件，在浏览器本机生成角色配装盘与国服简体／台服繁体中文版。
                </span>
              </div>
              <div className="craft-archive__card-actions">
                <a className="pt-btn" href="/build/">
                  打开构筑汉化
                  <Icon name="arrow-right" />
                </a>
              </div>
            </li>
          </ul>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
