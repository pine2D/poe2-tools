import { expect, it } from 'vitest'
import { createPageSession } from '../src/extract/session'

it('快速翻译只读取当前可见阶段，并能原位显示', () => {
  document.body.innerHTML =
    '<main><p>Use Cyclone for clearing packs in the campaign.</p><section hidden><p>Other stage</p></section><p contenteditable="true">Private text</p><div class="comments"><p>Private comment</p></div></main>'
  const session = createPageSession(document, new URL('https://mobalytics.gg/poe-2/builds/test'))
  try {
    const r = session.read({ scope: 'full', visibleOnly: true })
    if (!r.ok) throw Error(r.reason)
    expect(r.doc.blocks).toHaveLength(1)
    expect(
      session.render(r.doc.source.snapshotId ?? '', {
        id: r.doc.blocks[0]?.id ?? '',
        text: '使用旋风斩。',
        origin: 'engine',
        issues: [],
      }).state,
    ).toBe('inline')
  } finally {
    session.clear()
  }
})

it('无 main 时只跟随构筑章节的共同容器，不读取页外内容', () => {
  document.body.innerHTML =
    '<p>Private account</p><div><h2>Build Overview</h2><p>Read the instructions carefully.</p><h2>Skill Gems</h2></div>'
  const session = createPageSession(document, new URL('https://mobalytics.gg/poe-2/builds/test'))
  try {
    const result = session.read({ scope: 'full', visibleOnly: true })
    if (!result.ok) throw Error(result.reason)
    expect(result.doc.blocks.map((b) => b.text)).toEqual([
      'Build Overview',
      'Read the instructions carefully.',
      'Skill Gems',
    ])
  } finally {
    session.clear()
  }
})
