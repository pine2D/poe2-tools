import { createGameLexicon, type Term } from '@poe2-tools/l10n-core'
import { afterEach, expect, it } from 'vitest'
import { contextualText } from '../src/adapters/coe-beta/regions'
import { attachAttributeLayer } from '../src/content/attribute-layer'
import { realmTerms } from '../src/content/locale'
import { attachStatLayer } from '../src/content/stat-layer'
import { attachTextLayer } from '../src/content/text-layer'

function term(en: string, zh: string, domain: Term['domain'] = 'ui', source = 'zh-TW'): Term {
  return { id: source + en, en, zh, domain, version: '1.0', source, inputOnly: source === 'zh-TW' }
}
const lex = createGameLexicon(
  realmTerms(
    [
      term('Armour', '护甲', 'ui', 'zh-CN'),
      term('Armour', '護甲值'),
      term('Add', '新增'),
      term('Base', '基底'),
      term('Paste', '貼上'),
      term('Battle Axe', '戰斧', 'base'),
      term('Battle Axe', '鏖战之斧', 'base', 'zh-CN'),
      term('#% increased Armour', '增加 #% 護甲', 'stat'),
    ],
    'zh-TW',
  ),
)
const stops: (() => void)[] = []
afterEach(() => {
  for (const stop of stops.splice(0).reverse()) stop()
  document.body.replaceChildren()
})

it('台服按领域翻译标签和属性，保留整行未知词缀和原站英文节点', () => {
  document.body.innerHTML = `<main><span class="tag">Armour</span><span id="base">Battle Axe</span>
 <div id="instructions"><span>Add</span></div><div id="searchInput"><input></div>
 <div class="item"><div class="property"><span>Armour</span><span>123</span></div>
 <div id="partial" class="property"><span>Armour</span><span>Unlisted</span></div>
 <div class="header"><span class="name">New Item</span></div>
 <div class="modifierDetails">Prefix Modifier "Unknown" (Tier: 1) —<span class="tags">Armour</span></div>
 <div class="stat">10% increased Armour</div></div></main>`
  stops.push(
    attachTextLayer(document, lex, false, true),
    attachAttributeLayer(document, lex, false, true),
    attachStatLayer(document, lex, false, true),
  )
  const get = (selector: string) => document.querySelector(selector)
  expect(get('.tag')?.textContent).toBe('護甲值')
  expect(get('#base')?.textContent).toBe('戰斧')
  expect(get('#instructions')?.textContent).toBe('Add')
  expect(get('input')?.getAttribute('aria-label')).toBe('搜尋詞綴')
  expect(get('.property')?.textContent).toBe('Armour123')
  expect(get('.property')?.nextElementSibling?.shadowRoot?.textContent).toBe('護甲值 123')
  expect(get('.stat')?.nextElementSibling?.shadowRoot?.textContent).toBe('增加 10% 護甲')
  for (const selector of ['.modifierDetails', '#partial', '.name'])
    expect(get(selector)?.hasAttribute('data-poe2-l10n-original')).toBe(false)
  expect(lex.search('鏖战', 'base')).toHaveLength(0)
  expect(lex.search('戰斧', 'base')).toHaveLength(1)
})
it('台服不对上下文敏感词、导出操作或自定义名套用通用译名', () => {
  for (const [original, context] of [
    ['Base', 'compare'],
    ['Add', 'instructions'],
    ['Paste', 'item-export'],
    ['Battle Axe', 'item-name'],
    ['Armour, Unknown', 'modifier-tags'],
  ] as const) {
    expect(contextualText(original, context, lex, true)).toBe(original)
  }
  expect(contextualText('Armour', 'tag', lex, true)).toBe('護甲值')
  expect(contextualText('Armour', 'tag', lex)).toBe('护甲')
})
