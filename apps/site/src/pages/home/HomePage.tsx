// 《锻铁展台》首页（DESIGN §6.1）：
// 首屏精收标语 + 黑曜装备检视与预兆透视台（全页 Ctrl+V 自动分流装备与 .build）；
// 下方为真实词典驱动的 CoE 双语中文搜索体验带与构筑汉化入口区（/craft/ 已退出主导航）。
import { type ReactElement, useEffect, useState } from 'react'
import { CoeSearchBand } from '../../features/item-altar/CoeSearchBand'
import { ItemAltar } from '../../features/item-altar/ItemAltar'
import { Icon } from '../../shared/components/Icon'
import { L1DemoCaption } from '../../shared/components/L1Demo'
import { SiteFooter } from '../../shared/components/SiteFooter'
import { SiteHeader } from '../../shared/components/SiteHeader'
import { createDictLoader, type FetchJson, type LoadedDict } from '../../shared/dict/loadDict'

export interface HomePageProps {
  /** 测试注入；生产用全局 fetch 读取本站 /dict/zh-CN/ 静态词典 */
  fetchImpl?: FetchJson
  /** 测试注入导航回调；默认通过 window.location.assign 跳转 */
  onNavigateBuild?: (href: string) => void
}

type HomeDictState =
  | { status: 'loading' }
  | { status: 'ready'; dict: LoadedDict }
  | { status: 'error' }

const BASE = import.meta.env.BASE_URL

export function HomePage({ fetchImpl, onNavigateBuild }: HomePageProps = {}): ReactElement {
  const [loader] = useState(() => createDictLoader(BASE, fetchImpl))
  const [dictState, setDictState] = useState<HomeDictState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey 用于重试加载本站词典
  useEffect(() => {
    let cancelled = false
    setDictState({ status: 'loading' })
    loader('zh-CN').then((result) => {
      if (cancelled) return
      setDictState(result.ok ? { status: 'ready', dict: result.dict } : { status: 'error' })
    })
    return () => {
      cancelled = true
    }
  }, [loader, reloadKey])

  const bundle = dictState.status === 'ready' ? dictState.dict.bundle : null

  return (
    <div className="pt-backdrop portal">
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      <SiteHeader active="home" />
      <main id="main" tabIndex={-1} className="portal-main home-main">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero__bar">
            <div className="home-hero__copy">
              <p className="home-eyebrow">PoE2 · 锻铁展台</p>
              <h1 id="home-title" className="pt-hero-title">
                少查译名，多研究构筑。
              </h1>
              <p className="home-lead">
                在任意处按 Ctrl+V 粘贴游戏内装备文本（Ctrl+Alt+C）或官方 .build
                构筑，直接核对中英词缀、预兆确定性规则，或一键带进 Craft of Exile。
              </p>
            </div>
            <div className="home-hero__side">
              <div className="home-actions">
                <a className="pt-btn pt-btn--primary" href="/build/">
                  打开构筑汉化
                  <Icon name="arrow-right" />
                </a>
                <a className="pt-btn" href="/extension/">
                  安装中文助手
                  <Icon name="arrow-right" />
                </a>
              </div>
              <p className="home-hero__note">装备与构筑文件全在本机处理 · 扩展整段翻译需自备 Key</p>
            </div>
          </div>
          <ItemAltar
            bundle={bundle}
            dictStatus={dictState.status}
            onRetryDict={() => setReloadKey((n) => n + 1)}
            onNavigateBuild={onNavigateBuild}
          />
        </section>

        <section className="entry entry--coe" aria-labelledby="entry-coe">
          <header className="entry__head">
            <h2 id="entry-coe" className="pt-subhead pt-subhead--lg">
              我在 <span className="nw">Craft of Exile</span> 做装
            </h2>
            <p>
              在 CoE 英文界面上直接看国服术语，用中文搜基底和词缀；
              <span className="nw">部分装备的国服文本可转成英文导入。</span>
            </p>
          </header>
          <div className="entry__act">
            <a className="pt-btn" href="/extension/" aria-describedby="facts-coe">
              安装中文助手 <Icon name="arrow-right" />
            </a>
            <p className="entry__facts" id="facts-coe">
              <span className="nw">Chrome 扩展</span>
              {' · '}
              <span className="nw">CoE Beta 的 PoE2 英文界面</span>
              {' · '}
              <span className="nw">国服简体</span>
              {' · '}
              <span className="nw">本站下载</span>
            </p>
          </div>
          <div className="strip__side strip__side--coe">
            <CoeSearchBand bundle={bundle} />
          </div>
        </section>

        <section className="entry entry--build" aria-labelledby="entry-build">
          <header className="entry__head">
            <h2 id="entry-build" className="pt-subhead pt-subhead--lg">
              <span className="hero-clause">我拿到了一份英文</span>{' '}
              <span className="pt-ext">.build</span>
            </h2>
            <p>导入攻略文件，先看处理结果并下载中文版；按需核对装备、词缀和技能，或比较阶段。</p>
          </header>
          <div className="entry__act">
            <a className="pt-btn" href="/build/" aria-describedby="facts-build">
              打开构筑汉化 <Icon name="arrow-right" />
            </a>
            <p className="entry__facts" id="facts-build">
              <span className="nw">网页工具</span>
              {' · '}
              <span className="nw">国服简体／台服繁体</span>
            </p>
            <p className="entry__facts">尚未在游戏里实测加载。</p>
          </div>
          <figure className="strip__side strip__side--build" aria-labelledby="demo-build-cap">
            <L1DemoCaption id="demo-build-cap">
              构筑汉化的阶段比较 · 按需进入 · 示例构筑（自造）
            </L1DemoCaption>
            <div className="strip__above">
              <table className="mini-board">
                <caption className="visually-hidden">
                  两个阶段的装备对照；“新”表示本阶段新增，“换”表示换了另一件
                </caption>
                <colgroup>
                  <col className="mini-board__slot" />
                  <col />
                  <col />
                </colgroup>
                <thead>
                  <tr>
                    <td />
                    <th scope="col" className="pt-stagehead">
                      31–60 级
                    </th>
                    <th scope="col" className="pt-stagehead">
                      终局
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">戒指2</th>
                    <td>
                      <span className="mini-cell">
                        <span className="mini-cell__title">
                          <span className="mini-cell__zh">红玉戒指</span>
                        </span>
                        <span className="mini-cell__en">
                          <span lang="en">Ruby Ring</span> · 词缀 1
                        </span>
                      </span>
                    </td>
                    <td>
                      <span className="mini-cell mini-cell--changed mini-cell--open">
                        <span className="mini-cell__title">
                          <span className="mini-cell__mark">换</span>
                          <span className="mini-cell__zh">蓝玉戒指</span>
                        </span>
                        <span className="mini-cell__en">
                          <span lang="en">Sapphire Ring</span> · 词缀 2
                        </span>
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="mini-detail mini-detail--top">
                <div className="mini-detail__head">
                  <b>终局 · 戒指2</b>
                  <span>
                    适用等级 <span className="pt-num">60–100</span>
                  </span>
                  <span className="mini-detail__ok">
                    <Icon name="check" size={14} />
                    词缀 <span className="pt-num">2/2</span>
                  </span>
                </div>
              </div>
            </div>
            <div className="mini-detail mini-detail--mid">
              <ol className="pt-pairs">
                <li className="pt-pair demo__spot">
                  <span className="pt-pair__no">1</span>
                  <span className="pt-pair__en" lang="en">
                    <span className="pt-num">+60</span> to maximum Life
                  </span>
                  <span className="pt-pair__zh">
                    <span className="pt-num">+60</span> 生命上限
                  </span>
                </li>
              </ol>
            </div>
            <div className="strip__below">
              <div className="mini-detail mini-detail--bottom">
                <ol className="pt-pairs" start={2}>
                  <li className="pt-pair">
                    <span className="pt-pair__no">2</span>
                    <span className="pt-pair__en" lang="en">
                      <span className="pt-num">+30%</span> to Fire Resistance
                    </span>
                    <span className="pt-pair__zh">
                      火焰抗性 <span className="pt-num">+30%</span>
                    </span>
                  </li>
                </ol>
              </div>
              <table className="mini-board mini-board--cont">
                <caption className="visually-hidden">看板续行</caption>
                <colgroup>
                  <col className="mini-board__slot" />
                  <col />
                  <col />
                </colgroup>
                <tbody>
                  <tr>
                    <th scope="row">腰带</th>
                    <td>
                      <span className="mini-cell mini-cell--added">
                        <span className="mini-cell__title">
                          <span className="mini-cell__mark">新</span>
                          <span className="mini-cell__zh">稳步法印</span>
                        </span>
                        <span className="mini-cell__en">
                          <span lang="en">Surefooted Sigil</span>
                        </span>
                      </span>
                    </td>
                    <td>
                      <span className="mini-cell">
                        <span className="mini-cell__title">
                          <span className="mini-cell__zh">稳步法印</span>
                        </span>
                        <span className="mini-cell__en">
                          <span lang="en">Surefooted Sigil</span>
                        </span>
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="l1demo__foot">未收录词条保留英文原文并标出。</p>
          </figure>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
