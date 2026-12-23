import type { ReactElement } from 'react'
import { Icon } from '../../shared/components/Icon'
import {
  L1DemoBy,
  L1DemoCaption,
  L1DemoHelp,
  L1DemoOption,
  L1DemoSearch,
} from '../../shared/components/L1Demo'
import { PtPanel } from '../../shared/components/PtPanel'
import { SiteFooter } from '../../shared/components/SiteFooter'
import { SiteHeader } from '../../shared/components/SiteHeader'
import { L1_DEMO_CANDIDATES, L1_DEMO_CAPTION } from '../../shared/l1Demo'
import { ForgeAtmosphere } from '../../shared/vfx/ForgeAtmosphere'
import { TorchLayer } from '../../shared/vfx/TorchLayer'
import { PopupIllustration } from './PopupIllustration'
import { downloadHref, EXTENSION_RELEASE, formatSize } from './release'

const { version, date, bytes } = EXTENSION_RELEASE
const COE_BETA = 'https://beta.craftofexile.com/?game=poe2'

type StateKind = 'ok' | 'part' | 'off'

// 状态图标：“部分生效”的半填圆要用实心路径，Icon 只画描边，所以三种状态图标都在本页内联；颜色随 dt 的文字色
function StateIcon({ kind }: { kind: StateKind }): ReactElement {
  return (
    <svg
      className="ext-state__icon"
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      {kind === 'ok' && <path d="m8 12.5 2.8 2.8L16.5 9.5" />}
      {kind === 'part' && (
        <>
          <path d="M12 3v18" />
          <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none" />
        </>
      )}
      {kind === 'off' && <path d="m9 9 6 6M15 9l-6 6" />}
    </svg>
  )
}

// v4 入口：下载与适用环境紧邻，弹窗仅作示意；安装和支持范围保留真实产品事实。
export function ExtensionPage(): ReactElement {
  return (
    <div className="pt-backdrop portal">
      <ForgeAtmosphere />
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      <SiteHeader active="extension" />
      <main id="main" tabIndex={-1} className="portal-main ext-main">
        <div className="ext-gate">
          <div className="ext-gate__copy">
            <header className="ext-gate__hero">
              <h1 className="pt-hero-title pt-hero-title--extension">
                <span className="hero-clause">熟悉的术语，</span>
                <br className="mobile-break" />
                <span className="pt-hero-title__gold hero-clause">就在原来的工具里。</span>
              </h1>
              <p className="ext-gate__lead">
                PoE2 中文助手在 <span className="nw">Craft of Exile</span>
                {' 的英文界面上显示国服或台服术语，支持中文搜索词缀。'}
                <span className="nw">部分装备的中文文本</span>
                <span className="nw">可转成英文导入。</span>
              </p>
              <p className="ext-gate__reading">
                支持在攻略原页阅读译文、切回英文和划词查词。翻译正文需自备 API Key。
              </p>
            </header>
            <div className="ext-gate__split">
              <section className="ext-gate__col" id="download" aria-labelledby="download-title">
                <h2 className="visually-hidden" id="download-title">
                  下载扩展
                </h2>
                <p className="ext-gate__note">
                  适用于电脑上的 Chrome。扩展尚未上架 Chrome 应用商店，从本站下载
                  zip，按下面四步安装。
                </p>
                <div className="ext-download">
                  {/* ≤620px 时版本与大小换到第二行（extension.css），可访问名称仍是整句 */}
                  <a
                    href={downloadHref}
                    download
                    className="pt-btn pt-btn--primary ext-download__btn"
                  >
                    下载扩展
                    <span className="ext-download__meta">{`（v${version}，zip，${formatSize(bytes)}）`}</span>
                  </a>
                </div>
                <ul className="ext-facts">
                  <li>
                    发布于 <b>{date}</b>
                  </li>
                  {/* 权限逐项对应 manifest.json 的 permissions 与 optional_host_permissions */}
                  <li>使用本机存储、当前页访问和脚本注入权限（storage、activeTab、scripting）</li>
                  <li>
                    安装时可访问 CoE Beta、poe2.com 全站及另外四个攻略站的 PoE2
                    页面。其他站点的自动划词需单独授权。
                  </li>
                  <li>
                    <a className="text-link" href="#update">
                      已装旧版？看更新方法
                    </a>
                  </li>
                </ul>
                <p className="ext-gate__legal">
                  非官方工具，与 Grinding Gear Games、腾讯及{' '}
                  <span className="nw">Craft of Exile</span> <span className="nw">无关联</span>
                  ，也未获其认可。
                </p>
              </section>
              <section className="ext-gate__col" id="env" aria-labelledby="env-title">
                <h2 className="pt-subhead" id="env-title">
                  CoE 中文显示环境
                </h2>
                <dl className="ext-env">
                  <dt>站点</dt>
                  <dd>
                    beta.craftofexile.com <small>新版 Beta</small>
                  </dd>
                  <dt>原站设置</dt>
                  <dd>PoE2 → English</dd>
                  <dt>术语</dt>
                  <dd>国服简体或台服繁体</dd>
                </dl>
                <p className="ext-env__not">
                  不支持旧版 www 站和 PoE1，也不会翻译所有<span className="nw">英文段落</span>。
                </p>
                <a
                  className="text-link ext-env__link"
                  href={COE_BETA}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  打开 CoE Beta <Icon name="external" size={14} />
                </a>
              </section>
            </div>
          </div>
          <PopupIllustration version={version} />
          <nav className="ext-route" aria-label="安装与使用">
            <ol>
              <li>
                <a href="#download">下载</a>
              </li>
              <li>
                <a href="#install">安装（四步）</a>
              </li>
              <li>
                <a href="#verify">CoE 中文显示</a>
              </li>
              <li>
                <a href="#convert">装备文本转换</a>
              </li>
              <li>
                <a href="#guide">网页翻译与划词</a>
              </li>
            </ol>
          </nav>
        </div>

        <section id="install" className="ext-guide" aria-labelledby="install-title">
          <header className="ext-guide__head">
            <h2 className="pt-subhead pt-subhead--lg" id="install-title">
              安装
            </h2>
            <p>当前版本 v{version}。已装旧版时按“更新与恢复”操作。</p>
          </header>
          <ol className="ext-steps">
            <li className="ext-step pt-forge-card" data-vfx-torch="">
              <TorchLayer />
              <h3>解压到固定文件夹</h3>
              <p>把下载的 zip 解压到一个固定的文件夹，之后不要删除或移动它。</p>
            </li>
            <li className="ext-step pt-forge-card" data-vfx-torch="">
              <TorchLayer />
              <h3>打开开发者模式</h3>
              <p>
                在 Chrome 地址栏打开 <code>chrome://extensions</code>，打开右上角“
                <strong>开发者模式</strong>”。
              </p>
            </li>
            <li className="ext-step pt-forge-card" data-vfx-torch="">
              <TorchLayer />
              <h3>加载扩展</h3>
              <p>
                点“<strong>加载已解压的扩展程序</strong>”，选刚才解压的文件夹。
              </p>
            </li>
            <li className="ext-step pt-forge-card" data-vfx-torch="">
              <TorchLayer />
              <h3>打开中文助手</h3>
              {/* Chrome 的拼图图标先展开扩展列表，要再点一次扩展名才打开弹窗（样稿把两次点击写成了一次） */}
              <p>点工具栏的拼图图标，在展开的列表里点“PoE2 中文助手”打开弹窗。</p>
              <p>
                首次打开时选择游戏服。在 CoE Beta 选 <strong>PoE2 → English</strong>
                ，刷新后在弹窗选“中文”。
              </p>
            </li>
          </ol>
          <p className="ext-guide__note">
            Chrome 会提示扩展不是来自应用商店。开发者模式需要一直开着，关掉后扩展会停用；Chrome
            更新后如果扩展被停用，回到扩展页重新打开。
          </p>
        </section>

        <section id="verify" className="ext-verify" aria-labelledby="verify-title">
          <div className="ext-verify__head">
            <span className="ext-verify__mark" aria-hidden="true">
              <Icon name="check" />
            </span>
            <h2 className="pt-subhead pt-subhead--lg" id="verify-title">
              确认 CoE 中文显示
            </h2>
          </div>
          <p className="ext-verify__intro">装好后回到 CoE Beta 刷新页面，看下面两处。</p>
          <div className="ext-verify__grid">
            <div>
              <ul className="ext-see">
                <li>
                  <Icon name="check" />
                  <span>
                    导航、按钮等已收录的界面文字显示为中文
                    <small>未收录的词条保留英文。选“中英对照”可同时查看原文。</small>
                  </span>
                </li>
                <li>
                  <Icon name="check" />
                  <span>
                    在词缀搜索框输入“抗性”，出现中英对照的候选
                    <small>
                      选“冰霜抗性 #%”后搜索框填入 #% to Cold Resistance，原站照常用英文搜索。
                    </small>
                  </span>
                </li>
              </ul>
              {/* 自绘示意，不是 CoE 截图；不可交互。样式来自共用的 l1-demo.css，部件来自 shared/components/L1Demo.tsx，
                  标签、输入与候选来自 shared/l1Demo.ts（与首页对照带同一套部件与示例数据；标签是扩展对原站搜索框标签的译名，
                  候选名逐字取自正式词典，l1Demo.test.ts 核对）。这里用整框，选中项只靠类名 l1demo__opt--selected 表示外观 */}
              <PtPanel as="figure" variant="card" className="ext-demo" aria-labelledby="demo-cap">
                <L1DemoCaption id="demo-cap">{L1_DEMO_CAPTION}</L1DemoCaption>
                <L1DemoSearch />
                <div className="l1demo__box">
                  <L1DemoHelp />
                  {L1_DEMO_CANDIDATES.map(([zh, en], index) => (
                    <L1DemoOption key={en} zh={zh} en={en} selected={index === 0} />
                  ))}
                  <L1DemoBy />
                </div>
                <p className="l1demo__foot">候选框底部带有“PoE2 中文助手 · 非官方”署名。</p>
              </PtPanel>
            </div>
            <dl className="ext-states pt-forge-card">
              <div className="ext-state ext-state--ok">
                <dt>
                  <StateIcon kind="ok" />
                  <span className="ext-state__name">生效中</span>
                </dt>
                <dd>切到“英文”后仍能中文搜索和转换装备文本。新开或刷新页面会沿用最近一次选择。</dd>
              </div>
              <div className="ext-state ext-state--part">
                <dt>
                  <StateIcon kind="part" />
                  <span className="ext-state__name">部分生效</span>
                </dt>
                <dd>
                  如果弹窗提示搜索框暂不支持中文，可先用英文搜索。刷新后仍有问题，请反馈具体页面和搜索框。
                </dd>
              </div>
              <div className="ext-state ext-state--off">
                <dt>
                  <StateIcon kind="off" />
                  <span className="ext-state__name">未生效</span>
                </dt>
                <dd>
                  如果弹窗显示“已关闭”，点“启用 Craft of Exile 助手”。提示未连接时，先点“重新连接”。
                  <ul className="ext-causes">
                    <li className="ext-cause">
                      <span className="ext-cause__why">不是 CoE Beta 页面</span>
                      <p className="ext-cause__fix">
                        地址请用 beta.craftofexile.com（不支持旧版 www
                        站），安装或切换后请刷新页面。
                      </p>
                    </li>
                    <li className="ext-cause">
                      <span className="ext-cause__why">没切到 PoE2 + English</span>
                      <p className="ext-cause__fix">
                        在原站选 PoE2，右上角语言选 English，再刷新页面。
                      </p>
                    </li>
                    <li className="ext-cause">
                      <span className="ext-cause__why">扩展未启用</span>
                      <p className="ext-cause__fix">
                        在 <code>chrome://extensions</code>{' '}
                        确认开发者模式和这个扩展都开着，开启后刷新页面。
                      </p>
                    </li>
                  </ul>
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <div className="ext-details">
          <div className="ext-details__band">
            <p className="ext-details__label" id="ext-core-label">
              核心功能
            </p>
            <div className="ext-details__grid ext-details__grid--core">
              {/* 首页“支持范围见介绍页”的落点；按钮名逐字取自扩展实际渲染的文字与扩展对原站按钮的译名 */}
              <section
                id="convert"
                className="pt-forge-card pt-forge-card--featured ext-detail-card"
                data-vfx-torch=""
                aria-labelledby="convert-title"
              >
                <TorchLayer />
                <h2 className="pt-subhead" id="convert-title">
                  装备文本转换
                </h2>
                <ol className="ext-convert">
                  <li>
                    在 CoE Beta 点原站的“<strong>导入装备</strong>”，粘贴在游戏里按{' '}
                    <kbd>Ctrl+Alt+C</kbd> 复制的中文装备文本。请把基底名换成英文原名。
                  </li>
                  <li>
                    点“<strong>预览中文转换</strong>”，对照原文与英文两栏核对。
                  </li>
                  <li>
                    显示“可以填入”时，点“<strong>填入英文到原站导入框</strong>”；显示“需先核对 N
                    行”时，点“<strong>第 N 行</strong>”定位核对后再预览。
                  </li>
                  <li>
                    在原站点“<strong>继续</strong>”（Proceed）完成导入，结果以原站为准。
                  </li>
                </ol>
                <p>
                  咒符和传奇装备目前仅供对照；特殊标题、未收录的类别或属性格式可能无法转换，没转换的部分保持原文并标出提示。
                </p>
              </section>
              <section
                id="guide"
                className="pt-forge-card pt-forge-card--featured ext-detail-card"
                data-vfx-torch=""
                aria-labelledby="guide-title"
              >
                <TorchLayer />
                <h2 className="pt-subhead" id="guide-title">
                  攻略翻译
                </h2>
                <p>
                  在支持的攻略页打开扩展，点“翻译当前攻略”。当前屏幕的正文优先翻译。用原页星标切回英文、暂停或重试。
                </p>
                <p>
                  在设置的“翻译服务”中添加自己的 API
                  Key。没有配置服务时，已收录的游戏术语仍可在本机查到。
                </p>
                <p>
                  支持 Mobalytics、Maxroll、poe2.com、PoE Vault 和 Domistae 的指定 PoE2 攻略页。
                </p>
              </section>
              <section
                id="selection"
                className="pt-forge-card pt-forge-card--featured ext-detail-card"
                data-vfx-torch=""
                aria-labelledby="selection-title"
              >
                <TorchLayer />
                <h2 className="pt-subhead" id="selection-title">
                  划词翻译
                </h2>
                <p>
                  选中文字后点浮标查词。点“翻译选文”可翻译英文句子，选中译文可回查原文。未收录的专名保留英文，可按需点“AI
                  解释”。单次最多 6000 字符。
                </p>
                <p>
                  其他网页可点“启用本页划词”。点“始终启用…”可授权常用目录或整站。移除同一网站的最后一条规则时会撤回权限。Craft
                  of Exile 页面不启用划词。
                </p>
              </section>
            </div>
          </div>

          <div className="ext-details__band">
            <p className="ext-details__label" id="ext-support-label">
              更新、隐私与支持
            </p>
            <div className="ext-details__grid ext-details__grid--support">
              <section
                id="update"
                className="pt-forge-card ext-detail-card"
                aria-labelledby="update-title"
              >
                <h2 className="pt-subhead" id="update-title">
                  更新与恢复
                </h2>
                <p>
                  下载新版
                  zip，解压覆盖原文件夹里的文件，在扩展页点该扩展的“重新加载”（圆形箭头），再刷新
                  CoE 页面；设置页里的“检查更新”会打开本页对比版本。
                </p>
                <p>关闭汉化可恢复原文。禁用或卸载扩展后，也请刷新原站页面。</p>
              </section>
              <section
                id="privacy"
                className="pt-forge-card ext-detail-card"
                aria-labelledby="privacy-title"
              >
                <h2 className="pt-subhead" id="privacy-title">
                  文本处理与隐私
                </h2>
                <p>
                  查词和装备转换在本机完成。开始翻译或启用本站自动翻译后，扩展会将已展开的攻略正文、相关术语和必要语境发给你选的服务商。切换阶段或展开章节可能产生额外费用。
                </p>
                <p>划词翻译和 AI 解释只发送选文和相关术语。“测试连接”只发送一句测试消息。</p>
                <p>
                  API Key
                  未加密保存在本机。可在设置的“数据与隐私”中删除服务配置与缓存。装备需由你在原站确认导入。
                </p>
                <a
                  className="text-link"
                  href="https://github.com/pine2D/poe2-tools/blob/main/docs/chrome-extension/privacy.md"
                >
                  查看权限与隐私说明
                </a>
              </section>
              <section className="pt-forge-card ext-detail-card" aria-labelledby="scope-title">
                <h2 className="pt-subhead" id="scope-title">
                  支持范围与已知限制
                </h2>
                <p>
                  未收录、有歧义或损坏的数值会保留原文并提示核对。使用 Windows
                  自带中文输入法在搜索框连续输入时，如遇候选出错，可先切英文或提交反馈。
                </p>
              </section>
              <section className="pt-forge-card ext-detail-card" aria-labelledby="help-title">
                <h2 className="pt-subhead" id="help-title">
                  遇到问题？
                </h2>
                <p>
                  可以先关闭扩展，看看原站是否也有同样的问题。反馈时请说明页面、操作步骤和扩展版本；如果附上装备样本，请先删去私人信息。
                </p>
                <a className="text-link" href="https://github.com/pine2D/poe2-tools/issues">
                  反馈问题
                </a>
              </section>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
