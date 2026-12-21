import type { ReaderScope, Site } from '../guide/sites'
import { excluded } from './visibility'

const ignore = [
  'script,style,noscript,template,form,input,textarea,select,option,svg,iframe,canvas,pre,code',
  '[hidden],[aria-hidden=true],.sr-only,[contenteditable]:not([contenteditable=false]),[role=textbox],[data-poe2-guide-owned]',
  'dialog,[role=dialog],[role=alertdialog],[aria-modal=true],[class*="comment" i],[id*="comment" i]',
  '[class*="username" i],[class*="author" i],[class*="profile" i],[class*="related" i],[class*="chat" i]',
  '[class*="recommend" i],[class*="ArticleCard_"],[class*="advert" i],[class*="sponsor" i],[data-ad],[data-ad-slot]',
  '.juice-box-enter,[class*="StrategyDiagram_legend"]',
].join(',')
export const tooltipRegion =
  '[data-tippy-root],[data-popper-placement],[data-floating-ui-portal],[role=tooltip],[class*="tooltip" i]'
const localRegion = `nav,footer,button,[role=button],[role=tab],[role=navigation],${tooltipRegion},[role=menu],aside,[class*="account" i],[class*="user-name" i]`
const articleControls =
  'header,time,[role=complementary],[class*="rating" i],[class*="share" i],.consent,.toc'
const inlineSkip = `${ignore.replace('svg,', '')},${localRegion},${articleControls}`
const innerBreak = 'br:not(:first-child):not(:last-child)'
const articleRoots = {
  maxroll: 'main article > #main-article,.entry-content,.post-content',
  poe2: '#main-content .juice-box-detail-enter,.entry-content',
  vault:
    'main#__main-content > article [class*="ArticleContent_article_content__"],.guide-content,.article-content',
  domistae: '.guide-content,body > .index-container,body > .container > main.main',
}
const articleText = 'p,li,blockquote,td,dd,figcaption,h2,h3,h4,h5,h6'
const levelingText = `${articleText},.step,.zone-header,.note,.quest-log-title,.section-title,.act-name,.act-meta,.reward,.features-title,.feature`

function visibleArticle(el: Element) {
  if (!el.isConnected || el.closest(`${localRegion},${articleControls}`)) return false
  for (let p: Element | null = el; p; p = p.parentElement) if (excluded(p, ignore)) return false
  return true
}

// 卡片可能先于正文挂载。单个 article、当前最长的容器都不能证明它是正文。
export function articleScope(doc: Document, site: Site, previous: Element | null = null) {
  if (site === 'mobalytics')
    return { root: doc.querySelector('main,article,[role=main]'), frozen: false }
  const candidates = Array.from(doc.querySelectorAll(articleRoots[site])).filter(visibleArticle)
  if (site === 'poe2' && !candidates.length) {
    // 旧版 Juice Box 的目录与正文并列，必须在同一栏同时看到标题和攻略图例。
    for (const column of doc.querySelectorAll('#main-content .grid > .min-w-0')) {
      if (
        column.querySelector(':scope > h1') &&
        column.querySelector('[class*="StrategyDiagram_legend"]') &&
        visibleArticle(column)
      )
        candidates.push(column)
    }
  }
  const inner = candidates.filter(
    (el) => !candidates.some((child) => child !== el && el.contains(child)),
  )
  if (inner.length === 1 && inner[0]) return { root: inner[0], frozen: false }
  // 范围暂时失效时，只允许保留仍在原节点的译文。
  if (previous && visibleArticle(previous)) return { root: previous, frozen: true }
  return { root: null, frozen: false }
}
// 只在原站接管文字后启用。保留链接及英文复制，避免触发 Lexical 的反复回写。
const label = 'data-poe2-link-label'
function showLabel(a: Element, value: string) {
  const doc = a.ownerDocument
  if (!doc.querySelector('style[data-poe2-link-style]')) {
    const style = doc.createElement('style')
    style.setAttribute('data-poe2-link-style', '')
    style.textContent = `a[${label}] > [data-lexical-text]:only-child { font-size: 0 !important }
      a[${label}]:has(> [data-lexical-text]:only-child)::after { content: attr(${label}) }
      a[${label}]:has(> strong:only-child)::after { font-weight: bold }`
    doc.head.append(style)
  }
  if (a.getAttribute(label) !== value) a.setAttribute(label, value)
}
export class Part {
  private controlled?: Element
  reconcileLink() {
    if (
      this.controlled ||
      this.written === null ||
      this.written === this.original ||
      this.node.data !== this.original
    )
      return
    this.written = null
    const leaf = this.node.parentElement
    const a = leaf?.parentElement
    if (
      leaf?.matches('[data-lexical-text]:only-child') &&
      leaf.childNodes.length === 1 &&
      a?.matches('a') &&
      a.childNodes.length === 1
    )
      this.controlled = a
  }

  scope: ReaderScope = ''
  pendingReward = false
  cardTitle = ''
  gem = false
  terms?: [string, string][]
  readonly original: string
  readonly text: string
  written: string | null = null
  constructor(
    readonly node: Text,
    readonly local: boolean,
    original = node.data,
  ) {
    this.original = original
    this.text = original.trim()
  }
  get english() {
    return this.original
  }
  intersects(range: Range) {
    return range.intersectsNode(this.node)
  }
  valid() {
    if (this.controlled)
      return (
        this.node.isConnected &&
        this.controlled.contains(this.node) &&
        this.node.data === this.original &&
        this.controlled.getAttribute(label) === this.written
      )
    return this.node.isConnected && this.node.data === (this.written ?? this.original)
  }
  write(value: string) {
    if (!this.valid()) return false
    if (this.controlled) {
      this.written = value
      showLabel(this.controlled, value)
      return true
    }
    this.written = this.original.replace(/\S[\s\S]*?(?=\s*$)/, () => value)
    if (this.node.data !== this.written) this.node.data = this.written
    return true
  }
  restore() {
    if (
      this.controlled &&
      this.written !== null &&
      this.controlled.getAttribute(label) === this.written
    )
      this.controlled.removeAttribute(label)
    if (this.written !== null && this.node.data === this.written) this.node.data = this.original
    this.written = null
  }
}
// 只有一个文字分支时，异步挂载的空图标不改变整句的边界。其他文字和控件仍要分开。
const inlineStyle = 'span,strong,b,i,em,mark'
function styleLeaf(wrapper: Element): Text | undefined {
  let el = wrapper
  for (;;) {
    if (
      !el.matches(inlineStyle) ||
      excluded(el, ignore) ||
      el.matches('[data-tooltip],[data-item],[data-gem],[role],[tabindex]')
    )
      return
    let next: ChildNode | undefined
    for (const child of el.childNodes) {
      if (
        child instanceof Element &&
        child.tagName === 'SPAN' &&
        !child.hasChildNodes() &&
        !child.matches(
          '[role],[tabindex],[data-tooltip],[data-item],[data-gem],[data-lexical-decorator]',
        )
      )
        continue
      if (next) return
      next = child
    }
    if (next instanceof Text) return next
    if (!(next instanceof Element)) return
    el = next
  }
}

// 只移动由裸文字和普通链接组成的段落。同名链接恢复后只剩名称，目标不同就不能换位。
function movableLinks(host: Element, source: ChildNode[], links: Map<Element, Part>) {
  if (links.size < 2 || host.closest('[data-lexical-editor],[contenteditable]')) return false
  const targets = new Map<string, string>()
  for (const n of source) {
    if (n.nodeType === 3) continue
    const link = links.get(n as Element)
    if (
      !link ||
      !(n instanceof HTMLAnchorElement) ||
      n.childNodes.length !== 1 ||
      n.firstChild !== link.node ||
      !n.getAttribute('href') ||
      n.getAttributeNames().some((k) => !['href', 'class', 'title', 'rel', 'target'].includes(k))
    )
      return false
    const target = targets.get(link.text)
    if (target !== undefined && target !== n.href) return false
    targets.set(link.text, n.href)
  }
  return true
}

// 临时标记只占原链接的位置，不清空段落，不重建节点，也不把已被宿主移走的节点拉回来。
function placeLinks(host: Element, from: Element[], to: Element[]) {
  if (from.some((el) => el.parentNode !== host)) return
  const slots = from.map((el, i) => {
    if (el === to[i]) return undefined
    const slot = host.ownerDocument.createTextNode('')
    el.replaceWith(slot)
    return slot
  })
  for (const [i, el] of to.entries()) slots[i]?.replaceWith(el)
}

export class Paragraph extends Part {
  private output = new Map<Text, string>()
  private order: ChildNode[]
  private readonly movable: boolean
  private moved?: Element[] | undefined
  get fixed() {
    return (
      !this.movable &&
      (this.portals.size > 0 || this.breaks.length > 0 || this.links.size + this.styles.size > 1)
    )
  }
  private breaks: Element[]
  private portals = new Map<Element, Element>()
  // 沿用强调标记的编号，只传角色，不附带属性或额外原文。
  get taskTags() {
    if (!this.host.matches('.step-content,.step')) return undefined
    const tags = Array.from(this.styles.keys(), (el): 'npc' | 'reward' | '' =>
      el.matches('.npc') ? 'npc' : el.matches('.reward-tag') ? 'reward' : '',
    )
    return tags.some(Boolean) ? tags : undefined
  }
  constructor(
    readonly host: Element,
    readonly source: ChildNode[],
    readonly prose: Map<Text, string>,
    readonly links: Map<Element, Part>,
    readonly styles: Map<Element, Text>,
    text: string,
    first: Text,
  ) {
    super(first, false, text)
    this.movable = movableLinks(host, source, links)
    this.breaks = Array.from(host.querySelectorAll(`:scope > ${innerBreak}`))
    this.order = source
    for (const el of links.keys()) {
      if (
        el.matches('[data-lexical-decorator]') &&
        el.childNodes.length === 1 &&
        el.firstElementChild
      )
        this.portals.set(el, el.firstElementChild)
    }
  }
  override get english() {
    return this.original
      .replaceAll('〚line break〛', '\n')
      .replace(/〚[+-]\d+〛/g, '')
      .replace(/〚([^〚〛]+)〛/g, '$1')
  }
  override intersects(range: Range) {
    return range.intersectsNode(this.host)
  }
  override valid() {
    return (
      this.host.isConnected &&
      !this.host.querySelector(inlineSkip) &&
      [...this.host.children].every((e) => !excluded(e, ignore)) &&
      this.host.childNodes.length === this.order.length &&
      this.order.every((n, i) => this.host.childNodes[i] === n) &&
      (!this.movable || movableLinks(this.host, this.source, this.links)) &&
      [...this.styles].every(([wrapper, text]) => styleLeaf(wrapper) === text) &&
      [...this.prose].every(
        ([n, t]) => this.host.contains(n) && n.data === (this.output.get(n) ?? t),
      ) &&
      [...this.links].every(([wrapper, p]) => {
        const e = this.portals.get(wrapper) ?? wrapper
        if (!this.host.contains(e)) return false
        if (!e.contains(p.node) || !p.valid() || e.textContent?.trim() !== p.node.data.trim())
          return false
        for (
          let parent = p.node.parentElement;
          parent && parent !== e;
          parent = parent.parentElement
        )
          if (excluded(parent, ignore)) return false
        return true
      }) &&
      [...this.output].every(([n, t]) => n.data === t)
    )
  }
  override write(value: string) {
    if (!this.valid()) return false
    if (this.written === value) return true
    const styled = new Map<Element, string>()
    const elements = [...this.styles.keys()]
    const plain = value.replace(
      /〚\+(\d+)〛([^〚〛]+)〚-\1〛/g,
      (whole, id: string, body: string) => {
        const el = elements[Number(id)]
        if (!el || styled.has(el)) return whole
        styled.set(el, body)
        return `〚+${id}〛`
      },
    )
    if (styled.size !== this.styles.size) return false
    const chunks = plain.split(/〚([^〚〛]+)〛/g)
    const remaining = new Map(this.links)
    const anchors: Element[] = []
    const breaks = [...this.breaks]
    for (let i = 1; i < chunks.length; i += 2) {
      const label = chunks[i] ?? ''
      if (label === 'line break') {
        const br = breaks.shift()
        if (!br) return false
        anchors.push(br)
        continue
      }
      if (/^\+\d+$/.test(label)) {
        const el = elements[Number(label.slice(1))]
        if (!el || anchors.includes(el)) return false
        anchors.push(el)
        continue
      }
      const found = [...remaining].find(([, p]) => p.text === chunks[i])
      if (!found) return false
      // 仅整理译文与本地已译链接之间的空格。英文、数字、样式边界和链接自身的文本保持原样。
      const link = found[1].written
      if (link && found[0].matches('a')) {
        if (/^[\u3400-\u9fff]/.test(link))
          chunks[i - 1] = (chunks[i - 1] ?? '').replace(/(?<=[\u3400-\u9fff]) +$/, '')
        if (/[\u3400-\u9fff]$/.test(link))
          chunks[i + 1] = (chunks[i + 1] ?? '').replace(/^ +(?=[\u3400-\u9fff])/, '')
      }
      anchors.push(found[0])
      remaining.delete(found[0])
    }
    if (breaks.length || remaining.size || chunks.some((s) => /[〚〛]/.test(s))) return false
    // 复用原来的文字槽位。仅在译文需要额外前后缀时补文本节点。
    let gap = 0
    const slots = new Map<number, Text>()
    for (const n of this.source) {
      if (
        this.links.has(n as Element) ||
        this.styles.has(n as Element) ||
        this.breaks.includes(n as Element)
      ) {
        if (!this.movable && anchors[gap] !== n) return false
        gap++
        continue
      }
      const t = n.nodeType === 3 ? (n as Text) : (n.firstChild as Text | null)
      if (t && this.prose.has(t)) {
        const prev = slots.get(gap)
        if (!prev || (!this.prose.get(prev)?.trim() && this.prose.get(t)?.trim())) slots.set(gap, t)
      }
    }
    this.restore()
    if (this.movable) {
      const original = [...this.links.keys()]
      if (anchors.some((a, i) => a !== original[i])) {
        placeLinks(this.host, original, anchors)
        this.moved = anchors
      }
    }
    for (const n of this.prose.keys()) this.output.set(n, '')
    for (const [el, node] of this.styles) this.output.set(node, styled.get(el) ?? '')
    for (let i = 0; i <= anchors.length; i++) {
      const segment = chunks[2 * i] ?? ''
      let slot = slots.get(i)
      if (!slot && segment) {
        slot = this.host.ownerDocument.createTextNode('')
        const end = this.host.lastChild
        const next = anchors[i]
        const last = anchors.at(-1)
        const wrapper = next && this.portals.get(next)?.parentElement
        if (wrapper) wrapper.prepend(slot)
        else if (!next && last && this.portals.has(last)) last.append(slot)
        else this.host.insertBefore(slot, next ?? (end?.nodeName === 'BR' ? end : null))
      }
      if (slot) this.output.set(slot, segment)
    }
    for (const [n, t] of this.output) {
      // Lexical 也会清理普通段落里的空文字容器。保留原节点，避免重扫把残句当成新正文。
      const keep =
        !t &&
        this.prose.has(n) &&
        (n.parentElement?.hasAttribute('data-lexical-text') ||
          ((this.portals.size || this.breaks.length) && n.parentElement?.matches('span')))
      const value = keep ? ' ' : t
      if (keep) this.output.set(n, value)
      if (n.data !== value) n.data = value
    }
    this.order = Array.from(this.host.childNodes)
    this.written = value
    // 只撤回仍由本次写入持有的文本，不覆盖宿主刚改过的内容。
    if (!this.valid()) {
      this.restore()
      return false
    }
    return true
  }
  override restore() {
    if (this.written === null) return
    if (this.moved) {
      // 宿主可能原地改写整段，也可能只在段尾追加文字。只还原连续且仍保留译文的原节点。
      const start = Array.from(this.host.childNodes).findIndex((child) => child === this.order[0])
      if (
        start >= 0 &&
        this.order.every((n, i) => this.host.childNodes[start + i] === n) &&
        [...this.output].every(([n, t]) => n.data === t) &&
        [...this.links].every(([el, p]) => el.firstChild === p.node && p.valid())
      )
        placeLinks(this.host, this.moved, [...this.links.keys()])
      this.moved = undefined
    }
    // 原站加图标时可能把当前译文复制到新文字节点。只在原容器、唯一文字且内容吻合时撤回。
    for (const [wrapper, previous] of this.styles) {
      if (wrapper.parentElement !== this.host || wrapper.contains(previous)) continue
      const leaf = styleLeaf(wrapper)
      const original = this.prose.get(previous)
      if (leaf && original !== undefined && leaf.data === this.output.get(previous))
        leaf.data = original
    }
    for (const [n, t] of this.output) {
      if (n.data !== t) continue
      const original = this.prose.get(n)
      if (original !== undefined) n.data = original
      else if (this.host.contains(n)) n.remove()
    }
    this.output.clear()
    this.order = this.source
    this.written = null
  }
}

function paragraphParts(host: Element, known: Map<Text, Part>, site: Site) {
  const source = Array.from(host.childNodes)
  // Lexical 会把整组技能问答放在同一个标题里。换行和游戏控件都必须原位保留。
  const question =
    host.matches('h4,h5,h6') && host.querySelector(':scope > [data-lexical-decorator]')
  if (!question && host.querySelector(innerBreak)) return
  if (source.length < 2 || host.querySelector(inlineSkip)) return
  const links = new Map<Element, Part>()
  const prose = new Map<Text, string>()
  const styles = new Map<Element, Text>()
  let text = ''
  for (const child of source) {
    if (child.nodeName === 'BR' && (child === host.firstChild || child === host.lastChild)) continue
    if (child.nodeName === 'BR' && question) {
      text += '〚line break〛'
      continue
    }
    const el = child.nodeType === 1 ? (child as Element) : null
    if (el && (!el.matches(`a,${inlineStyle}`) || excluded(el, ignore))) return
    const walker = host.ownerDocument.createTreeWalker(child, 4)
    const nodes: Text[] = []
    if (child.nodeType === 3) nodes.push(child as Text)
    while (walker.nextNode()) nodes.push(walker.currentNode as Text)
    const node = nodes.find((n) => n.data.trim())
    if (
      el &&
      (el.matches('a,[data-gem],[data-item],[data-tooltip]') ||
        el.querySelector('img,a,svg,[data-gem],[data-item]'))
    ) {
      if (!node || nodes.filter((n) => n.data.trim()).length !== 1 || !node.parentElement) return
      for (let p: Element | null = node.parentElement; p && p !== el; p = p.parentElement)
        if (excluded(p, ignore)) return
      const old = known.get(node)
      const part = old?.local && old.valid() ? old : new Part(node, true)
      if (part.text.length > 120 || /^[+-]\d+$/.test(part.text)) return
      links.set(el, part)
      text += `〚${part.text}〛`
    } else {
      // 编辑器会把链接间的空格包在独立的 strong 中，不应给空白生成强调标记。
      // 任务行用独立的 span 标记角色和奖励，保留这些标记并给出完整句子。
      const emphasis =
        node &&
        el &&
        (el.children.length ||
          !el.matches('span') ||
          host.matches('.step-content') ||
          (site === 'domistae' && el.matches('.npc,.reward-tag')))
      if (el && (el.children.length || emphasis) && (!node || styleLeaf(el) !== node)) return
      for (const n of nodes) {
        const old = known.get(n)
        // 已失效的整段在重新取文前恢复过各个节点。不能把带占位符的整段当成首句再拼一次。
        const original = !(old instanceof Paragraph) && old?.valid() ? old.original : n.data
        prose.set(n, original)
        if (emphasis && el) {
          const id = styles.size
          styles.set(el, n)
          text += `〚+${id}〛${original}〚-${id}〛`
        } else text += original
      }
    }
  }
  const first = [...prose.keys()].find((n) => /[a-z]/i.test(prose.get(n) ?? ''))
  if (
    !first ||
    (!links.size && /→/.test(text) && styles.size > 1) ||
    (!links.size && [...prose.values()].filter((t) => t.trim()).length < 2) ||
    text.length > 5000 ||
    /[〚〛]/.test(host.textContent ?? '')
  )
    return
  // 一段说明后只有一个明文网址时，正文可在原文本节点内独立替换，无需让模型重排样式和链接。
  const tail = host.lastElementChild
  const link = tail && links.get(tail)
  if (
    site === 'mobalytics' &&
    host.matches('p') &&
    source.length === 2 &&
    prose.size === 1 &&
    tail === host.lastChild &&
    tail?.matches('a') &&
    link &&
    /^(?:https?:\/\/)?[\w.-]+\.[a-z]{2,}\/\S+$/i.test(link.text)
  ) {
    const old = known.get(first)
    if (old && !(old instanceof Paragraph) && !old.local && old.valid()) return [old, link]
    old?.restore()
    return [new Part(first, false), link]
  }
  for (const n of prose.keys()) known.get(n)?.restore()
  // 先写回本地链接，整句排版才能按实际可见的链接文字判断两侧间距。
  return [...links.values(), new Paragraph(host, source, prose, links, styles, text, first)]
}

export function scanPage(
  doc: Document,
  site: Site,
  known: Map<Text, Part>,
  skills?: Set<string>,
  scope = articleScope(doc, site),
) {
  const parts: Part[] = []
  let { root } = scope
  const localOnly = site !== 'mobalytics' && !root
  const prose = site === 'domistae' ? levelingText : articleText
  if (localOnly) root = doc.querySelector('main,#main-content,[role=main],.container') ?? doc.body
  if (!root && site === 'mobalytics') {
    const headers = Array.from(doc.querySelectorAll('h2,h3,[role=heading]'))
    const overview = headers.find((h) =>
      /^(Build Overview|构筑概览|流派概覽)$/i.test(h.textContent?.trim() ?? ''),
    )
    const gems = headers.find((h) =>
      /^(Skill Gems|技能宝石|技能寶石)$/i.test(h.textContent?.trim() ?? ''),
    )
    if (overview && gems)
      for (let p = overview.parentElement; p && p !== doc.body; p = p.parentElement) {
        if (p.contains(gems)) {
          root = p
          break
        }
      }
  }
  // Mobalytics 同一个 main 下还包含玩家评论。只把已知攻略章节内的正文交给模型。
  // 章节以原始标题识别，站点随机类名和扩展刚写入的中文均不参与判断。
  const scopes = new Map<Element, 'quest' | 'passive'>()
  const pendingRewards = new Set<Element>()
  const gemSections = new Set<Element>()
  const chapters = new Map<Element, boolean>()
  const excludedSections = new Set<Element>()
  if (site === 'mobalytics' && root) {
    for (const h of root.querySelectorAll('h2,h3,[role=heading]')) {
      const section = h.closest('section')
      if (!section || !root.contains(section)) continue
      const title = Array.from(
        h.childNodes,
        (n) => known.get(n as Text)?.original ?? n.textContent ?? '',
      )
        .join('')
        .trim()
      if (/^(comments?|discussion|replies|related builds|评论|評論|留言)(?:\s|\d|$)/i.test(title)) {
        excludedSections.add(section)
        continue
      }
      if (/^(Quest Rewards|任务奖励|任務獎勵)$/i.test(title)) {
        scopes.set(section, 'quest')
        // 初始页面先列出所有任务，原站填入筛选值后才移除不属于当前选择的奖励。
        const filter = section.querySelector('button[aria-haspopup="listbox"]')
        if (
          filter &&
          !filter.textContent?.trim() &&
          !filter.closest(ignore) &&
          !excluded(filter, ignore)
        )
          pendingRewards.add(section)
      }
      if (/^(Passive Tree|Passives|天赋树|天賦樹)$/i.test(title)) scopes.set(section, 'passive')
      if (/^(Skill Gems|技能宝石|技能寶石)$/i.test(title)) gemSections.add(section)
      if (!chapters.has(section))
        chapters.set(
          section,
          /^(build overview|overview|pros and cons|strengths and weaknesses|build variants|equipment|gear|skill gems|skills|passive tree|passives|quest rewards|how it plays|how to play|gameplay|how it works|q & a|faq|changelog|change log|video guide|构筑概览|流派概覽|优缺点|優缺點|装备|裝備|技能宝石|技能寶石|天赋树|天賦樹|更新记录|更新紀錄|玩法|任務獎勵|任务奖励|常见问题|常見問題|流派變體|构筑变体)$/i.test(
            title,
          ),
        )
    }
  }
  const groups = new Map<Element, Paragraph>()
  for (const p of known.values())
    if (p instanceof Paragraph) {
      // 宿主重绘链接文字时，只有原节点恢复到同一原词才可继续复用整段。
      for (const link of p.links.values()) {
        link.reconcileLink()
      }
      if (p.valid()) groups.set(p.host, p)
      else p.restore()
    }
  function walk(el: Element, local: boolean, chapter = false) {
    if (excludedSections.has(el) || excluded(el, ignore)) return
    const accepted =
      site === 'mobalytics' ? (chapters.get(el) ?? chapter) : chapter || el.matches(prose)
    const only =
      local ||
      el.matches(localRegion) ||
      (site === 'domistae' && el.matches('.npc')) ||
      (site !== 'mobalytics' && el.matches(articleControls)) ||
      el.matches('a[data-tooltip],a[href*="poe2db"],a[href*="/skills/"],[data-gem],[data-item]')
    if (
      !only &&
      accepted &&
      (el.matches('p,li,dd,figcaption') ||
        // 列表序号与正文常分属两个容器。外层合并失败后，在真正包含动作和链接的行内层再试。
        (el.matches('span') &&
          el.closest('p,li,dd,figcaption') &&
          !el.closest('a,[data-tooltip],[data-lexical-decorator]') &&
          el.querySelector(':scope > a')) ||
        (site === 'domistae' && el.matches('.step-content,.step,.reward')) ||
        (site === 'mobalytics' &&
          el.matches('h4,h5,h6') &&
          el.querySelector(':scope > [data-lexical-decorator]')))
    ) {
      const group = groups.get(el)
      const line = group ? [...group.links.values(), group] : paragraphParts(el, known, site)
      if (line) {
        parts.push(...line)
        return
      }
    }
    groups.get(el)?.restore()
    for (const node of el.childNodes) {
      if (node.nodeType === 1) walk(node as Element, only, accepted)
      else if (node.nodeType === 3) {
        const text = node as Text
        const localOnly =
          only ||
          !accepted ||
          (site === 'mobalytics' && !el.closest('p,li,blockquote,td,dd,figcaption,h4,h5,h6'))
        const old = known.get(text)
        const linkLabel =
          !!el.closest('a') &&
          /^[A-Z][a-zA-Z’'-]*(?: [A-Z][a-zA-Z’'-]*){0,4}$/.test(
            old?.valid() ? old.text : text.data.trim(),
          )
        const gem =
          localOnly && el.tagName === 'DIV' && gemSections.has(el.closest('section') ?? el)
        if (
          !(old instanceof Paragraph) &&
          old?.valid() &&
          old.local === (localOnly || linkLabel) &&
          old.gem === gem
        ) {
          parts.push(old)
          continue
        }
        old?.restore()
        if (/[a-z]/i.test(text.data) && text.length <= 20000) {
          const part = new Part(text, localOnly || linkLabel)
          part.gem = gem
          parts.push(part)
        }
      }
    }
  }
  if (root && !root.parentElement?.closest(ignore)) walk(root, localOnly)
  const outside = `nav,header,[role=navigation],${tooltipRegion}`
  for (const nav of doc.querySelectorAll(outside)) {
    if (!root?.contains(nav) && !nav.parentElement?.closest(`${ignore},${outside}`)) walk(nav, true)
  }
  const masterAtArms =
    site === 'mobalytics' &&
    /\bMaster at Arms Duelist\b/i.test(root?.querySelector('h1')?.textContent ?? '')
  const cards = new Map<Element, Part[]>()
  for (const part of parts) {
    part.cardTitle = ''
    part.pendingReward = false
    // 技能栏的独立名称可以佐证正文句首的单词。只取当前阶段扫描到的原文，不读隐藏面板。
    if (skills && gemSections.size && /^[A-Z][a-z]+$/.test(part.text)) {
      const parent = part.node.parentElement
      if (
        parent?.tagName === 'P' &&
        parent.childNodes.length === 1 &&
        gemSections.has(parent.closest('section') ?? parent) &&
        !parent.closest(tooltipRegion)
      )
        skills.add(part.text)
    }
    if (!part.local) {
      if (part.text === 'Master of Arms') part.scope = masterAtArms ? 'ascendancy' : ''
      continue
    }
    if (site === 'domistae' && part.node.parentElement?.closest('.npc')) {
      part.scope = 'npc'
      continue
    }
    const card = part.node.parentElement?.closest(tooltipRegion)
    if (card) {
      part.scope = 'tooltip'
      if (site === 'mobalytics') {
        const group = cards.get(card)
        if (group) group.push(part)
        else cards.set(card, [part])
      }
      continue
    }
    const section = part.node.parentElement?.closest('section')
    part.scope = (section && scopes.get(section)) || ''
    part.pendingReward = !!section && pendingRewards.has(section)
  }
  // 浮窗会脱离章节并复用节点。每次用卡片原文和交易链接判断，不依赖写入后的中文或随机类名。
  for (const [card, group] of cards) {
    if (card.querySelector('a[href^="https://www.pathofexile.com/trade2/search/"]')) {
      if (!group.some((p) => /\brelics?\b/i.test(p.text)))
        for (const part of group) part.scope = 'equipment'
    } else {
      const support = /^Support(?:\s*·|$)/.test(group[1]?.text ?? '')
      const first = group[0]
      if (!first) continue
      // 天赋树章节也有装备、技能和机制卡。只对卡头中独立的标题使用类别词库。
      const title = first.node.parentElement
      const box = title?.parentElement
      if (!support && title?.matches('p:first-child') && box && card.contains(box)) {
        if (
          box.previousElementSibling?.matches('img[src*="/2DArt/SkillIcons/"]') &&
          title.nextElementSibling?.matches('p')
        )
          first.scope = 'gem-title'
        else if (
          box.childElementCount === 1 &&
          box.previousElementSibling?.matches('svg') &&
          box.nextElementSibling?.matches('svg') &&
          box.parentElement?.nextElementSibling?.querySelector(':scope > div > div > span')
        )
          first.scope = 'passive-title'
      }
      for (const part of group) {
        // 无上下文的辅助卡片段只允许是标题。过长的标题不作为说明的查找条件。
        if (part !== first && first.text.length > 120) continue
        if (support) part.scope = 'support'
        if (part !== first) part.cardTitle = first.text
      }
    }
  }
  return scope.frozen ? parts.filter((p) => p.local || known.get(p.node) === p) : parts
}
