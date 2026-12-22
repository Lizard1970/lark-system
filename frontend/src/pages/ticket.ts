/**
 * 工单处理工作台
 *
 * 三个页签：
 * - pool   待接单：还没有处理人的待处理工单，可「接单」
 * - active 处理中：当前登录人名下未关闭的工单，可「转派」「关闭」
 * - done   已关闭：当前登录人处理完的工单
 *
 * 与 user.ts 的协作：
 * - 菜单 / 页签 / 布局仍由 user.ts 管，切换面板时它会派发
 *   window 事件 `lark:page-activate`，本文件只负责工单面板。
 * - 顶部全局搜索框在工单页回车时，user.ts 派发 `lark:ticket-search`。
 */
import { request, UnauthorizedError } from '../lib/http'
import { closeMask, el, escapeHtml, openMask, toast } from '../lib/ui'
import type {
  HandlerOption,
  PageData,
  TicketDetail,
  TicketRow,
} from '../lib/types'

/* ============================ 字典 ============================ */

interface DictItem {
  text: string
  cls: string
}

const TYPE_TEXT: Record<string, string> = {
  IT: 'IT 运维',
  ACCOUNT: '账号权限',
  HR: '人事行政',
  FINANCE: '财务报销',
  OFFICE: '办公环境',
  OTHER: '其他',
}

const STATUS_DICT: Record<string, DictItem> = {
  PENDING: { text: '待处理', cls: 'st-pending' },
  PROCESSING: { text: '处理中', cls: 'st-processing' },
  CLOSED: { text: '已关闭', cls: 'st-closed' },
}

const PRIORITY_DICT: Record<string, DictItem> = {
  LOW: { text: '低', cls: 'pr-low' },
  NORMAL: { text: '普通', cls: 'pr-normal' },
  HIGH: { text: '高', cls: 'pr-high' },
  URGENT: { text: '紧急', cls: 'pr-urgent' },
}

const ACTION_TEXT: Record<string, string> = {
  CREATE: '提交工单',
  CLAIM: '接单',
  TRANSFER: '转派',
  CLOSE: '关闭工单',
}

type TabKey = 'pool' | 'active' | 'done'

const TAB_TIP: Record<TabKey, string> = {
  pool: '工单池：所有尚未分配处理人的待处理工单，接单后进入「处理中」。',
  active: '我正在处理的工单，可转派给其他同事，或填写处理结果后直接关闭。',
  done: '我已关闭的工单，可查看处理记录。',
}

/* ============================ 状态 ============================ */

let tab: TabKey = 'pool'
let pageNum = 1
let pageSize = 10
let total = 0
let rows: TicketRow[] = []
let loading = false
let handlers: HandlerOption[] = []
/** 转派 / 关闭 / 详情弹窗当前操作的工单 id */
let currentId: number | null = null

/* ============================ 元素 ============================ */

const tabsBar = el<HTMLDivElement>('#tkTabs')
const keywordInput = el<HTMLInputElement>('#tkKeyword')
const typeSelect = el<HTMLSelectElement>('#tkType')
const pageSizeSelect = el<HTMLSelectElement>('#tkPageSize')
const tip = el<HTMLSpanElement>('#tkTip')
const tbody = el<HTMLTableSectionElement>('#tkTbody')
const pager = el<HTMLDivElement>('#tkPager')

const transferMask = el<HTMLDivElement>('#tkTransferMask')
const transferNo = el<HTMLDivElement>('#tkTransferNo')
const transferHandler = el<HTMLSelectElement>('#tkTransferHandler')
const transferRemark = el<HTMLTextAreaElement>('#tkTransferRemark')
const transferSubmit = el<HTMLButtonElement>('#tkTransferSubmit')

const closeDlg = el<HTMLDivElement>('#tkCloseMask')
const closeNo = el<HTMLDivElement>('#tkCloseNo')
const closeRemark = el<HTMLTextAreaElement>('#tkCloseRemark')
const closeSubmit = el<HTMLButtonElement>('#tkCloseSubmit')

const detailMask = el<HTMLDivElement>('#tkDetailMask')
const detailTitle = el<HTMLHeadingElement>('#tkDetailTitle')
const detailBody = el<HTMLDivElement>('#tkDetailBody')

/* ============================ 小工具 ============================ */

function badge(dict: Record<string, DictItem>, code: string | null | undefined): string {
  const item = dict[String(code ?? '')] ?? { text: code || '未知', cls: '' }
  return `<span class="badge ${item.cls}"><i class="dot"></i>${escapeHtml(item.text)}</span>`
}

function showError(err: unknown, fallback: string): void {
  if (err instanceof UnauthorizedError) return
  toast(err instanceof Error ? err.message : fallback, 'err')
}

function ticketLabel(row: TicketRow): string {
  return `${row.ticketNo} · ${row.title}`
}

/* ============================ 列表加载 ============================ */

function buildParams(): URLSearchParams {
  const params = new URLSearchParams()
  params.set('pageNum', String(pageNum))
  params.set('pageSize', String(pageSize))

  const keyword = keywordInput.value.trim()
  if (keyword) params.set('keyword', keyword)
  if (typeSelect.value) params.set('type', typeSelect.value)

  return params
}

async function loadList(): Promise<void> {
  if (loading) return
  loading = true
  tbody.innerHTML = '<tr><td colspan="9" class="empty">加载中…</td></tr>'

  const params = buildParams()
  let url = '/ticket/pool/page'
  if (tab === 'active') {
    url = '/ticket/mine/page'
    params.set('group', 'active')
  } else if (tab === 'done') {
    url = '/ticket/mine/page'
    params.set('group', 'done')
  }

  try {
    const data = await request<PageData<TicketRow>>(`${url}?${params.toString()}`)

    // 删除/关闭最后一页最后一条时，后端页码可能越界，回退一页重查
    if (data.records.length === 0 && pageNum > 1 && data.pages > 0) {
      pageNum = data.pages
      loading = false
      await loadList()
      return
    }

    rows = data.records
    total = Number(data.total) || 0
    renderTable()
    renderPager(data)
  } catch (err) {
    if (err instanceof UnauthorizedError) return
    tbody.innerHTML = '<tr><td colspan="9" class="empty">工单查询失败，请确认后端接口已启动</td></tr>'
    pager.innerHTML = ''
    showError(err, '查询工单失败')
  } finally {
    loading = false
  }
}

function renderTable(): void {
  if (rows.length === 0) {
    const emptyText =
      tab === 'pool' ? '工单池暂时没有待接单的工单' : tab === 'active' ? '没有处理中的工单' : '没有已关闭的工单'
    tbody.innerHTML = `<tr><td colspan="9" class="empty">${emptyText}</td></tr>`
    return
  }

  tbody.innerHTML = rows
    .map((row) => {
      const handler = row.handlerName
        ? escapeHtml(row.handlerName)
        : '<span class="tk-muted">未分配</span>'

      const actions = [
        `<button class="btn btn-text" data-act="detail" data-id="${row.id}">详情</button>`,
      ]
      if (tab === 'pool') {
        actions.push(
          `<button class="btn btn-text" data-act="claim" data-id="${row.id}">接单</button>`,
        )
      } else if (tab === 'active') {
        actions.push(
          `<button class="btn btn-text" data-act="transfer" data-id="${row.id}">转派</button>`,
          `<button class="btn btn-text danger" data-act="close" data-id="${row.id}">关闭</button>`,
        )
      }

      return `<tr data-id="${row.id}">
        <td><span class="tk-no">${escapeHtml(row.ticketNo)}</span></td>
        <td><span class="tk-title">${escapeHtml(row.title)}</span></td>
        <td>${escapeHtml(TYPE_TEXT[String(row.type)] ?? String(row.type ?? '-'))}</td>
        <td>${badge(PRIORITY_DICT, row.priority)}</td>
        <td>${badge(STATUS_DICT, row.status)}</td>
        <td>${escapeHtml(row.creatorName ?? '-')}</td>
        <td>${handler}</td>
        <td class="num">${escapeHtml(row.createTime ?? '-')}</td>
        <td class="right">${actions.join('')}</td>
      </tr>`
    })
    .join('')
}

/* ============================ 分页 ============================ */

function pageButton(label: string, target: number, disabled: boolean, current: boolean): HTMLButtonElement {
  const btn = document.createElement('button')
  btn.textContent = label
  btn.disabled = disabled
  if (current) btn.className = 'current'
  if (!disabled && !current) {
    btn.addEventListener('click', () => {
      pageNum = target
      void loadList()
    })
  }
  return btn
}

function renderPager(data: PageData<TicketRow>): void {
  pager.innerHTML = ''

  const pages = Math.max(1, Number(data.pages) || 1)
  const current = Math.max(1, Number(data.current) || 1)

  if (pages > 1) {
    pager.appendChild(pageButton('上一页', current - 1, current <= 1, false))

    const size = 5
    let start = Math.max(1, current - Math.floor(size / 2))
    let end = start + size - 1
    if (end > pages) {
      end = pages
      start = Math.max(1, end - size + 1)
    }

    if (start > 1) {
      pager.appendChild(pageButton('1', 1, false, current === 1))
      if (start > 2) {
        const dots = document.createElement('span')
        dots.className = 'dots'
        dots.textContent = '…'
        pager.appendChild(dots)
      }
    }

    for (let p = start; p <= end; p += 1) {
      pager.appendChild(pageButton(String(p), p, false, p === current))
    }

    if (end < pages) {
      if (end < pages - 1) {
        const dots = document.createElement('span')
        dots.className = 'dots'
        dots.textContent = '…'
        pager.appendChild(dots)
      }
      pager.appendChild(pageButton(String(pages), pages, false, current === pages))
    }

    pager.appendChild(pageButton('下一页', current + 1, current >= pages, false))
  }

  const totalSpan = document.createElement('span')
  totalSpan.className = 'total'
  totalSpan.textContent = `共 ${total} 条`
  pager.appendChild(totalSpan)
}

/* ============================ 页签 / 筛选 ============================ */

function syncTabs(): void {
  tabsBar.querySelectorAll<HTMLElement>('.tk-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab)
  })
  tip.textContent = TAB_TIP[tab]
}

function switchTab(next: TabKey): void {
  tab = next
  pageNum = 1
  syncTabs()
  void loadList()
}

tabsBar.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')
  if (!btn) return
  switchTab((btn.dataset.tab as TabKey) ?? 'pool')
})

el<HTMLButtonElement>('#tkQueryBtn').addEventListener('click', () => {
  pageNum = 1
  void loadList()
})

el<HTMLButtonElement>('#tkResetBtn').addEventListener('click', () => {
  keywordInput.value = ''
  typeSelect.value = ''
  pageNum = 1
  void loadList()
})

keywordInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    pageNum = 1
    void loadList()
  }
})

typeSelect.addEventListener('change', () => {
  pageNum = 1
  void loadList()
})

pageSizeSelect.addEventListener('change', () => {
  pageSize = Number(pageSizeSelect.value) || 10
  pageNum = 1
  void loadList()
})

/* 顶部全局搜索框（user.ts 转发） */
window.addEventListener('lark:ticket-search', ((e: CustomEvent<string>) => {
  keywordInput.value = e.detail ?? ''
  pageNum = 1
  void loadList()
}) as EventListener)

/* 面板激活：点左侧菜单时按菜单决定页签，点页签切回时只刷新当前页 */
window.addEventListener('lark:page-activate', ((e: CustomEvent) => {
  const detail = (e.detail ?? {}) as { id?: string; menuId?: string | null }
  if (detail.id !== 'ticket') return

  if (detail.menuId === 'ticket-todo') {
    switchTab('active')
  } else if (detail.menuId === 'ticket-list') {
    switchTab('pool')
  } else {
    void loadList()
  }
}) as EventListener)

/* ============================ 接单 ============================ */

async function claimTicket(id: number): Promise<void> {
  if (!window.confirm('确认接单？接单后工单将分配给你，并进入「处理中」。')) return

  try {
    await request<unknown>(`/ticket/${id}/claim`, { method: 'POST' })
    toast('接单成功', 'ok')
    await loadList()
  } catch (err) {
    showError(err, '接单失败')
  }
}

/* ============================ 转派 ============================ */

async function ensureHandlers(): Promise<boolean> {
  if (handlers.length > 0) return true

  try {
    handlers = await request<HandlerOption[]>('/ticket/handlers')
  } catch (err) {
    showError(err, '处理人列表加载失败')
    return false
  }

  if (handlers.length === 0) {
    toast('系统中还没有可转派的用户', 'err')
    return false
  }

  transferHandler.innerHTML =
    '<option value="">请选择处理人</option>' +
    handlers
      .map((h) => `<option value="${h.id}">${escapeHtml(h.username)}</option>`)
      .join('')
  return true
}

async function openTransfer(id: number): Promise<void> {
  const row = rows.find((r) => r.id === id)
  if (!row) return

  currentId = id
  transferNo.textContent = ticketLabel(row)
  transferRemark.value = ''
  transferHandler.value = ''

  if (!(await ensureHandlers())) return
  openMask(transferMask)
}

async function submitTransfer(): Promise<void> {
  if (currentId === null) return

  const handlerId = Number(transferHandler.value)
  if (!handlerId) {
    toast('请选择处理人', 'err')
    return
  }

  transferSubmit.disabled = true
  try {
    await request<unknown>(`/ticket/${currentId}/transfer`, {
      method: 'POST',
      body: JSON.stringify({
        handlerId,
        remark: transferRemark.value.trim() || null,
      }),
    })
    toast('已转派', 'ok')
    closeMask(transferMask)
    await loadList()
  } catch (err) {
    showError(err, '转派失败')
  } finally {
    transferSubmit.disabled = false
  }
}

transferSubmit.addEventListener('click', () => void submitTransfer())
el<HTMLButtonElement>('#tkTransferCancel').addEventListener('click', () => closeMask(transferMask))
el<HTMLButtonElement>('#tkTransferClose').addEventListener('click', () => closeMask(transferMask))

/* ============================ 关闭 ============================ */

function openClose(id: number): void {
  const row = rows.find((r) => r.id === id)
  if (!row) return

  currentId = id
  closeNo.textContent = ticketLabel(row)
  closeRemark.value = ''
  openMask(closeDlg)
  closeRemark.focus()
}

async function submitClose(): Promise<void> {
  if (currentId === null) return

  const remark = closeRemark.value.trim()
  if (!remark) {
    toast('请填写处理结果 / 关闭说明', 'err')
    return
  }

  closeSubmit.disabled = true
  try {
    await request<unknown>(`/ticket/${currentId}/close`, {
      method: 'POST',
      body: JSON.stringify({ remark }),
    })
    toast('工单已关闭', 'ok')
    closeMask(closeDlg)
    await loadList()
  } catch (err) {
    showError(err, '关闭失败')
  } finally {
    closeSubmit.disabled = false
  }
}

closeSubmit.addEventListener('click', () => void submitClose())
el<HTMLButtonElement>('#tkCloseCancel').addEventListener('click', () => closeMask(closeDlg))
el<HTMLButtonElement>('#tkCloseClose').addEventListener('click', () => closeMask(closeDlg))

/* ============================ 详情 + 流转记录 ============================ */

async function openDetail(id: number): Promise<void> {
  detailTitle.textContent = '工单详情'
  detailBody.innerHTML = '<p class="tk-muted" style="padding: 20px 0; text-align: center;">加载中…</p>'
  openMask(detailMask)

  try {
    const detail = await request<TicketDetail>(`/ticket/${id}`)
    renderDetail(detail)
  } catch (err) {
    if (err instanceof UnauthorizedError) return
    detailBody.innerHTML =
      '<p class="tk-muted" style="padding: 20px 0; text-align: center;">详情加载失败</p>'
    showError(err, '详情加载失败')
  }
}

function renderDetail(t: TicketDetail): void {
  const flowHtml =
    t.flows && t.flows.length > 0
      ? `<ul class="tk-flow">${t.flows
          .map((f) => {
            const action = ACTION_TEXT[f.action] ?? f.action
            const remark = f.remark
              ? `<div class="flow-remark">${escapeHtml(f.remark)}</div>`
              : ''
            return `<li>
              <div class="flow-head">
                <span class="flow-action">${escapeHtml(action)}</span>
                <span class="flow-operator">${escapeHtml(f.operatorName ?? '')}</span>
                <span class="flow-time">${escapeHtml(f.createTime ?? '')}</span>
              </div>
              ${remark}
            </li>`
          })
          .join('')}</ul>`
      : '<p class="tk-muted" style="font-size:12px;">暂无处理记录</p>'

  const closeBlock = t.closeRemark
    ? `<div class="full">
         <dt>关闭说明</dt>
         <dd>${escapeHtml(t.closeRemark)}</dd>
       </div>`
    : ''

  detailBody.innerHTML = `
    <dl class="tk-desc">
      <dt>工单号</dt><dd class="tk-no">${escapeHtml(t.ticketNo)}</dd>
      <dt>状态</dt><dd>${badge(STATUS_DICT, t.status)}</dd>
      <dt>类型</dt><dd>${escapeHtml(TYPE_TEXT[String(t.type)] ?? String(t.type ?? '-'))}</dd>
      <dt>优先级</dt><dd>${badge(PRIORITY_DICT, t.priority)}</dd>
      <dt>提交人</dt><dd>${escapeHtml(t.creatorName ?? '-')}</dd>
      <dt>处理人</dt><dd>${t.handlerName ? escapeHtml(t.handlerName) : '<span class="tk-muted">未分配</span>'}</dd>
      <dt>提交时间</dt><dd>${escapeHtml(t.createTime ?? '-')}</dd>
      <dt>更新时间</dt><dd>${escapeHtml(t.updateTime ?? '-')}</dd>
      <div class="full">
        <dt>标题</dt>
        <dd>${escapeHtml(t.title)}</dd>
      </div>
      <div class="full">
        <dt>问题描述</dt>
        <dd>${t.description ? escapeHtml(t.description) : '无'}</dd>
      </div>
      ${closeBlock}
    </dl>
    <div class="tk-flow-title">处理记录</div>
    ${flowHtml}
  `
}

el<HTMLButtonElement>('#tkDetailOk').addEventListener('click', () => closeMask(detailMask))
el<HTMLButtonElement>('#tkDetailClose').addEventListener('click', () => closeMask(detailMask))

/* ============================ 表格事件委托 ============================ */

tbody.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]')
  if (!btn) return

  const id = Number(btn.dataset.id)
  const act = btn.dataset.act

  if (act === 'claim') void claimTicket(id)
  else if (act === 'transfer') void openTransfer(id)
  else if (act === 'close') openClose(id)
  else if (act === 'detail') void openDetail(id)
})

/* 点遮罩空白处关闭弹窗（和 user.ts 一致） */
for (const mask of [transferMask, closeDlg, detailMask]) {
  mask.addEventListener('mousedown', (e) => {
    if (e.target === mask) closeMask(mask)
  })
}

/* 初始提示；列表等第一次切到工单菜单时再加载（此时可能还没登录） */
syncTabs()
