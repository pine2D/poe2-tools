import type { StatEntry } from '@poe2-tools/build-core'

export function isStatPlaceholder(en: string, text: string): boolean
export function guideStatEntries(entries: readonly StatEntry[]): StatEntry[]
export function statSignature(entry: {
  id: string
  en: string
  text: string
  order?: readonly number[]
}): string
