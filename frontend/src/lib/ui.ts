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

export interface ConfirmOptions {
  title: string
  message: string
  okText?: string
  /** 危险操作（撤回、删除）把确认按钮做成红色 */
  danger?: boolean
}

/**
 * 项目内确认弹窗，替代 window.confirm。
 *
 * 为什么不用原生 confirm：
 * - 它阻塞页面渲染，自动化/内置浏览器会直接卡住；
 * - 样式无法定制，和整套 UI 割裂；
 * - 键盘操作、遮罩点击关闭都得自己实现才可控。
 *
 * 这里做成 Promise<boolean>，调用方写 `if (!(await confirmDialog(...))) return` 即可。
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const mask = document.createElement('div')
    mask.className = 'mask'
    mask.innerHTML = `
      <div class="dialog dialog-sm" role="dialog" aria-modal="true">
        <div class="dialog-head">
          <h3>${escapeHtml(options.title)}</h3>
          <button class="close-btn" data-confirm="cancel">✕</button>
        </div>
        <div class="dialog-body">
          <p class="ui-confirm-text">${escapeHtml(options.message)}</p>
        </div>
        <div class="dialog-foot">
          <button class="btn btn-secondary" data-confirm="cancel">取消</button>
          <button class="btn ${options.danger ? 'btn-danger' : 'btn-primary'}"
            data-confirm="ok">${escapeHtml(options.okText ?? '确定')}</button>
        </div>
      </div>`

    document.body.appendChild(mask)
    // 加一帧再显示，保证 transition 生效
    window.requestAnimationFrame(() => mask.classList.add('show'))

    const finish = (result: boolean): void => {
      document.removeEventListener('keydown', onKey)
      mask.classList.remove('show')
      window.setTimeout(() => mask.remove(), 180)
      resolve(result)
    }

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') finish(false)
      if (e.key === 'Enter') finish(true)
    }

    mask.addEventListener('click', (e) => {
      const target = e.target as HTMLElement
      if (target === mask) {
        finish(false)
        return
      }
      const btn = target.closest<HTMLElement>('[data-confirm]')
      if (!btn) return
      finish(btn.dataset.confirm === 'ok')
    })

    document.addEventListener('keydown', onKey)
    mask.querySelector<HTMLButtonElement>('[data-confirm="ok"]')?.focus()
  })
}
