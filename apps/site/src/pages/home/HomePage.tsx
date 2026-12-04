// 《锻铁展台》首页（1:1 对齐 Phase 0 v4.5 封板原型）：
// 1) 居中仪式顶冠（少查译名，多研究构筑与做装。+ 绯红铸金菱钉主 CTA + 锻铁构筑入口 + 诚实精简事实）
// 2) 全宽双翼「黑曜装备检视与预兆透视台」（全页 Ctrl+V 自动分流装备与 .build）
// 3) 下方单一两栏「CoE 真实词典中文搜索体验带」（接入真实运行时词条计数、缺表与空池诚实提示及无缓存重试）
import { type ReactElement, useCallback, useEffect, useMemo, useState } from 'react'
import { CoeSearchBand, countSearchPool } from '../../features/item-altar/CoeSearchBand'
import { ItemAltar } from '../../features/item-altar/ItemAltar'
import { Icon } from '../../shared/components/Icon'
import { SiteFooter } from '../../shared/components/SiteFooter'
import { SiteHeader } from '../../shared/components/SiteHeader'
import {
  type FetchJson,
  HOME_DICT_TABLES,
  type LoadedDict,
  loadDict,
} from '../../shared/dict/loadDict'
import { ForgeAtmosphere } from '../../shared/vfx/ForgeAtmosphere'

export interface HomePageProps {
  /** 测试注入；生产用全局 fetch 读取本站 /dict/zh-CN/ 静态词典 */
  fetchImpl?: FetchJson
  /** 测试注入导航回调；默认通过 window.location.assign 跳转 */
  onNavigateBuild?: (href: string) => void
}

interface HomeDictState {
  status: 'loading' | 'ready' | 'error'
  dict: LoadedDict | null
  reloading: boolean
  retryFailed: boolean
}

const BASE = import.meta.env.BASE_URL

export function HomePage({ fetchImpl, onNavigateBuild }: HomePageProps = {}): ReactElement {
  const [dictState, setDictState] = useState<HomeDictState>({
    status: 'loading',
    dict: null,
    reloading: false,
    retryFailed: false,
  })
  const [reloadKey, setReloadKey] = useState(0)
  const [twRequested, setTwRequested] = useState(false)
  const [twReloadKey, setTwReloadKey] = useState(0)
  const [twDictState, setTwDictState] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error'
    dict: LoadedDict | null
  }>({ status: 'idle', dict: null })

  const requestTwDict = useCallback(() => {
    setTwRequested(true)
  }, [])
  const retryTwDict = useCallback(() => {
    setTwRequested(true)
    setTwReloadKey((n) => n + 1)
  }, [])

  // 按需懒加载台服繁體词典：仅当玩家实际粘贴台服装备文本时才拉取 /dict/zh-TW/，首屏零额外请求
  // biome-ignore lint/correctness/useExhaustiveDependencies: twReloadKey 用于触发台服词典失败重试
  useEffect(() => {
    if (!twRequested) return
    let cancelled = false
    setTwDictState((prev) => (prev.dict ? prev : { status: 'loading', dict: null }))
    loadDict('zh-TW', BASE, fetchImpl, { tables: HOME_DICT_TABLES, skipIndex: true }).then(
      (result) => {
        if (cancelled) return
        if (result.ok) {
          setTwDictState({ status: 'ready', dict: result.dict })
        } else {
          setTwDictState((prev) => (prev.dict ? prev : { status: 'error', dict: null }))
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [twRequested, fetchImpl, twReloadKey])

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey 用于触发无缓存重试加载本站词典（含缺表/空池重试）
  useEffect(() => {
    let cancelled = false
    // 已有可用（哪怕部分缺失）词典时，重试期间与重试失败均保留旧词典，避免丢掉已可用词条与装备 CoE 入口
    setDictState((prev) =>
      prev.dict
        ? { ...prev, reloading: true, retryFailed: false }
        : { status: 'loading', dict: null, reloading: false, retryFailed: false },
    )
    loadDict('zh-CN', BASE, fetchImpl, { tables: HOME_DICT_TABLES, skipIndex: true }).then(
      (result) => {
        if (cancelled) return
        if (result.ok) {
          setDictState({ status: 'ready', dict: result.dict, reloading: false, retryFailed: false })
          return
        }
        setDictState((prev) =>
          prev.dict
            ? { ...prev, reloading: false, retryFailed: true }
            : { status: 'error', dict: null, reloading: false, retryFailed: false },
        )
      },
    )
    return () => {
      cancelled = true
    }
  }, [fetchImpl, reloadKey])

  const bundle = dictState.dict ? dictState.dict.bundle : null
  const missingTables = dictState.dict ? dictState.dict.missing : []
  const searchableCount = useMemo(() => countSearchPool(bundle), [bundle])
  const hasSearchMissing = missingTables.some((t) => t === 'items' || t === 'gems' || t === 'stats')
  const retryDict = () => setReloadKey((n) => n + 1)

  const dictMetaText =
    dictState.status === 'loading'
      ? '正在载入站内国服简体词典 · 支持方向键与 Enter 选中'
      : dictState.status === 'error'
        ? '国服词典加载失败，当前为离线示意 · 支持方向键与 Enter 选中'
        : searchableCount === 0
          ? '当前词典无可搜词条，可点击重试加载'
          : hasSearchMissing
            ? `已载入 ${searchableCount.toLocaleString('en-US')} 条站内国服简体词条（部分词典表缺失） · 支持方向键与 Enter 选中`
            : `已接入 ${searchableCount.toLocaleString('en-US')} 条站内国服简体词条 · 支持方向键与 Enter 选中`

  return (
    <div className="pt-backdrop portal home-page">
      <ForgeAtmosphere />
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      <SiteHeader active="home" />
      <main id="main" tabIndex={-1} className="portal-main home-main">
        <section className="home-hero" aria-labelledby="home-title">
          <h1 id="home-title" className="pt-hero-title">
            <span>少查译名，</span>
            <em className="pt-hero-title__gold hero-clause">多研究构筑与做装。</em>
          </h1>
          <p className="home-lead">
            在 <span lang="en">Craft of Exile</span> 原地用国服术语搜索、预览与
            <span className="nw">导入装备</span>；粘贴半成品透视通货风险并核对英文导入{' '}
            <span lang="en">CoE</span>，或把英文 <code className="home-code">.build</code>{' '}
            转为角色配装盘与中文文件。
          </p>
          <div className="home-actions">
            <a className="pt-forge-btn home-hero__primary" href="/extension/">
              <span className="pt-forge-btn__cap pt-forge-btn__cap--l" aria-hidden="true" />
              <span className="pt-forge-btn__cap pt-forge-btn__cap--r" aria-hidden="true" />
              <Icon name="download" size={18} />
              <span>安装中文助手</span>
            </a>
            <a className="pt-btn home-hero__secondary" href="/build/">
              <span>打开构筑汉化</span>
              <Icon name="arrow-right" />
            </a>
          </div>
          <div className="home-facts">
            <span>国服 / 台服装备免装鉴装与英文导出</span>
            <span aria-hidden="true">·</span>
            <span>构筑与检视纯本机处理</span>
            <span aria-hidden="true">·</span>
            <span>扩展整段翻译自备 Key 主动发送</span>
          </div>
        </section>

        <ItemAltar
          bundle={bundle}
          dictStatus={dictState.status}
          twBundle={twDictState.dict ? twDictState.dict.bundle : null}
          twDictStatus={twDictState.status}
          onRetryDict={retryDict}
          onRequestTwDict={requestTwDict}
          onRetryTwDict={retryTwDict}
          onNavigateBuild={onNavigateBuild}
        />

        <section className="home-demo" aria-labelledby="demo-coe-title">
          <header className="home-demo__head">
            <h2 id="demo-coe-title" className="pt-subhead pt-subhead--lg home-demo__title">
              在 <span className="nw">Craft of Exile</span> 用中文搜装备与术语
            </h2>
          </header>
          <div className="home-demo__split">
            <div className="home-demo__copy">
              <p className="home-demo__desc">
                安装 Chrome 中文助手后，在 <code className="home-code">beta.craftofexile.com</code>{' '}
                的 PoE2
                英文界面原地显示国服简体术语。搜索框输入中文或简称，选定后自动回填英文模板，原站照常计算真实概率权重。
              </p>
              <div className="home-demo__acts">
                <a className="pt-btn pt-btn--gold" href="/extension/">
                  安装中文助手
                  <Icon name="arrow-right" />
                </a>
                <a className="pt-btn" href="/build/">
                  打开构筑汉化
                  <Icon name="arrow-right" />
                </a>
              </div>
              <p className="home-demo__meta pt-num">{dictMetaText}</p>
            </div>
            <div className="home-demo__search">
              <CoeSearchBand
                bundle={bundle}
                dictStatus={dictState.status}
                missingTables={missingTables}
                reloading={dictState.reloading}
                retryFailed={dictState.retryFailed}
                onRetryDict={retryDict}
              />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
