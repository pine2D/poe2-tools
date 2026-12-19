import { expect, it } from 'vitest'
import { readingState, reviewReason, waitLabel } from '../src/extract/reader-state'

it('疑似被意译的职业名提示核对对象', () => {
  expect(
    reviewReason({ origin: 'engine', value: '角斗者的技能。', unresolved: 'Duelist' }),
  ).toEqual({ preserved: false, detail: '请核对术语 Duelist' })
})

const input = { active: true, paused: false, ask: false, setup: false, original: false }
it('有部分译文时允许整篇重译，纯本地、原文、暂停、超限和忙碌时不允许', () => {
  const hit = { origin: 'cache', value: '已译。' }
  const rows = [hit, {}]
  const idle = { ...input, active: false }
  expect(readingState(rows, idle)).toMatchObject({ canRetranslate: true })
  expect(readingState([hit, { error: '失败' }], idle)).toMatchObject({ canRetranslate: true })
  for (const flags of [
    input,
    { ...idle, paused: true },
    { ...idle, ask: true },
    { ...idle, original: true },
    { ...idle, localOnly: true },
  ]) {
    expect(readingState(rows, flags)).toMatchObject({ canRetranslate: false })
  }
  expect(readingState([{ origin: 'dictionary', value: '火球' }], idle)).toMatchObject({
    canRetranslate: false,
  })
})
it('只剩失败时显示重试，服务配置问题优先引导设置', () => {
  const flags = { ...input, active: false, paused: true }
  expect(readingState([{ error: '超时' }], flags).action).toBe('issues')
  expect(readingState([{ error: 'Key 无效' }], { ...flags, setup: true }).action).toBe('settings')
})
it('原文状态先恢复显示，不自动续发。暂停期间最后一段完成后无需继续', () => {
  const paused = { ...input, active: false, paused: true }
  expect(readingState([{}], { ...paused, original: true }).action).toBe('toggle')
  expect(readingState([{}], paused).action).toBe('resume')
  expect(readingState([{ value: '已译', origin: 'engine' }], paused).action).toBe('toggle')
})
it('译文写入前不算最终交付，正文完成后跟随仍开启但不再显示暂停', () => {
  expect(readingState([{ value: '正文', pendingPaint: true }], input)).toMatchObject({
    done: 0,
    complete: false,
    action: 'pause',
  })
  expect(
    readingState(
      [
        { value: '未写入', pendingPaint: true },
        { value: '写入失败', error: '失效' },
      ],
      input,
    ).done,
  ).toBe(0)
  expect(readingState([{ value: '正文' }], input)).toMatchObject({
    done: 1,
    busy: false,
    action: 'toggle',
  })
  expect(readingState([{ value: '正文', error: '原文已变化' }], input)).toMatchObject({
    done: 0,
    action: 'issues',
  })
})
it('离线术语不冒充整篇缓存，回访已译页面切换语言不重新发送', () => {
  const idle = { ...input, active: false }
  expect(readingState([{ value: '名字', origin: 'dictionary' }, { skip: true }], idle).action).toBe(
    'start',
  )
  expect(readingState([{ value: '译文', origin: 'cache' }], idle).action).toBe('toggle')
  expect(readingState([{ value: '译文', origin: 'cache' }, {}], idle).action).toBe('toggle')
  expect(readingState([{}], { ...input, ask: true }).action).toBe('limit')
})
it('等待有真实事件依据，心跳不充当内容', () => {
  expect(waitLabel(7000, 'request')).toBe('')
  expect(waitLabel(9000, 'stream')).toBe('正在接收')
  expect(waitLabel(21000, 'request')).toBe('等待响应')
  expect(waitLabel(21000, 'queue')).toBe('排队中')
  expect(waitLabel(300, 'retry')).toBe('正在重试')
})

it('缓存到达但尚未落到当前节点时不能显示完成', () => {
  expect(
    readingState([{ value: '译文', origin: 'cache', pendingPaint: true }], input),
  ).toMatchObject({ done: 0, complete: false })
})

it('正文结束后仍区分保留原文、未识别游戏名与失败，切换无需重发', () => {
  const rows = [
    { value: '正文', origin: 'cache' },
    { skip: true, skippedInGuide: true },
    { skip: true, skippedInGuide: true, game: true },
    { skip: true },
    { value: '〚Gem〛 - Unknown Passive', origin: 'cache' },
  ]
  expect(readingState(rows, input)).toMatchObject({
    done: 2,
    retained: 1,
    unrecognized: 1,
    review: 1,
    preservedNames: 1,
    failed: 0,
    action: 'toggle',
    complete: false,
  })
  expect(readingState([...rows, { error: '失败' }], input)).toMatchObject({
    failed: 1,
    action: 'toggle',
  })
})

it('收藏计数和网址不当作缺词，返回的英文名留在总数中，可单独核对', () => {
  const rows = ['8.6 K', 'twitch.tv/ronarray'].map((text) => ({
    text,
    game: true,
    skip: true,
    skippedInGuide: true,
  }))
  expect(
    readingState([...rows, { value: 'Master of Arms', origin: 'cache' }, { value: '中文' }], input),
  ).toMatchObject({
    done: 2,
    total: 2,
    remaining: 0,
    retained: 2,
    unrecognized: 0,
    review: 1,
    action: 'toggle',
  })
})

it('段中连续保留的英文短语单独提示，排除代码和网址', () => {
  const rows = [
    { value: '已更新 charged flesh 配置。', text: 'Update charged flesh setup.' },
    {
      value: '查看 https://example.org/game 或 `keep code`。',
      text: 'https://example.org/game or `keep code`',
    },
  ]
  expect(readingState(rows, input)).toMatchObject({
    unrecognized: 0,
    review: 1,
    done: 2,
    failed: 0,
    remaining: 0,
  })
})
