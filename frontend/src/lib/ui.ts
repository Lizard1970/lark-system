/** 取元素，找不到直接报错（页面结构固定，宁可早点炸） */
export function el<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`找不到元素：${selector}`)
  return node
}

/** 拼 HTML 前先转义，避免用户名里的 < > & 破坏结构 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export type ToastType = 'ok' | 'err' | 'info'

/** 右上角轻提示，2.6s 自动消失 */
export function toast(message: string, type: ToastType = 'info'): void {
  let wrap = document.querySelector<HTMLDivElement>('.toast-wrap')
  if (!wrap) {
    wrap = document.createElement('div')
    wrap.className = 'toast-wrap'
    document.body.appendChild(wrap)
  }

  const node = document.createElement('div')
  node.className = `toast ${type}`
  node.textContent = message
  wrap.appendChild(node)

  window.setTimeout(() => {
    node.style.opacity = '0'
    node.style.transform = 'translateY(-4px)'
    window.setTimeout(() => node.remove(), 200)
  }, 2600)
}

export function openMask(mask: HTMLElement): void {
  mask.classList.add('show')
}

export function closeMask(mask: HTMLElement): void {
  mask.classList.remove('show')
}
