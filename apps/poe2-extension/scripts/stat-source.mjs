import { createHash } from 'node:crypto'

export {
  guideStatEntries,
  isStatPlaceholder,
} from '../../../packages/dict-builder/src/stat-signature.mjs'

// 构筑和攻略都使用交易站的原模板。不接受缺来源或指定默认译文的旧表。
export function validateStatSource(data, locale) {
  const meta = data._meta
  if (
    meta?.projection !== 'source-placeholders' ||
    meta.sources?.length !== 2 ||
    !['en', locale].every((l) =>
      meta.sources.some((s) => s.locale === l && /^[a-f0-9]{64}$/.test(s.sha256)),
    ) ||
    meta.tier !== 'primary' ||
    !Array.isArray(data.entries) ||
    data.entries.some((e) => e.preferred || e.inputOnly)
  )
    throw new Error('词缀原文或来源失效，请重新生成')
}

export function statTerm(stat, source, version, { inputOnly = false } = {}) {
  const suffix = createHash('sha256')
    .update(JSON.stringify([stat.en, stat.text, stat.order ?? null]))
    .digest('hex')
    .slice(0, 16)
  return {
    id: `${inputOnly ? 'input:zh-TW:' : ''}stat:${stat.id}:${suffix}`,
    en: stat.en,
    zh: stat.text,
    domain: 'stat',
    source,
    version,
    sourceId: stat.id,
    ...(stat.order ? { order: stat.order } : {}),
    ...(inputOnly ? { inputOnly: true } : {}),
  }
}
