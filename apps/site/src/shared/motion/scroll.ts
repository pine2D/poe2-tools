// 统一滚动辅助：保持调用方在常规模式下的既有选项（不强加 smooth 破坏精确断言或高频方向键导航），
// 仅在 prefers-reduced-motion: reduce 下强制注入 behavior: 'instant'（DESIGN.md §八）。
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function scrollRespectingMotion(
  el: HTMLElement | null | undefined,
  options: ScrollIntoViewOptions,
): void {
  if (el === null || el === undefined || typeof el.scrollIntoView !== 'function') return
  el.scrollIntoView(prefersReducedMotion() ? { ...options, behavior: 'instant' } : options)
}
