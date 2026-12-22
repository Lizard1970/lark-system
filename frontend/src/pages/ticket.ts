/**
 * 工单工作台
 *
 * 四个页签：
 * - pool    待接单：还没有处理人的待处理工单，可「接单」
 * - active  处理中：当前登录人名下未关闭的工单，可「转派」「关闭」
 * - done    已关闭：当前登录人处理完的工单
 * - created 我提交的：登录人自己提的工单，还没人接时可「撤回」
 *
 * 与 user.ts 的协作：
 * - 菜单 / 页签 / 布局仍由 user.ts 管，切换面板时它会派发
 *   window 事件 `lark:page-activate`，本文件只负责工单面板。
 * - 顶部全局搜索框在工单页回车时，user.ts 派发 `lark:ticket-search`。
 *
 * 数据来源：
 * - 类型/优先级/状态的中文名和配色全部来自 /ticket/dict，
 *   本地常量只在字典接口失败时兜底，避免页面直接空白。
 */
import { request, UnauthorizedError } from '../lib/http'
import { closeMask, confirmDialog, el, escapeHtml, openMask, toast } from '../lib/ui'
import type {
  HandlerOption,
  PageData,
  TicketComment,
  TicketDetail,
  TicketDictMap,
  TicketRow,
  TicketStats,
} from '../lib/types'

/* ============================ 字典（接口失败时的兜底） ============================ */

interface BadgeItem {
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

const STATUS_DICT: Record<string, BadgeItem> = {
  PENDING: { text: '待处理', cls: 'st-pending' },
  PROCESSING: { text: '处理中', cls: 'st-processing' },
  CLOSED: { text: '已关闭', cls: 'st-closed' },
  CANCELED: { text: '已撤回', cls: 'st-canceled' },
}

const PRIORITY_DICT: Record<string, BadgeItem> = {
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
  CANCEL: '撤回',
}

type TabKey = 'pool' | 'active' | 'done' | 'created'

const TAB_TIP: Record<TabKey, string> = {
  pool: '工单池：所有尚未分配处理人的待处理工单，接单后进入「处理中」。',
  active: '我正在处理的工单，可转派给其他同事，或填写处理结果后直接关闭。',
  done: '我已关闭的工单，可查看处理记录。',
  created: '我提交的工单。还没人接单时可以撤回，处理进度和回复都在详情里。',
}
/* ============================ 状态 ============================ */

let tab: TabKey = 'pool'
let pageNum = 1
let pageSize = 10
let total = 0
let rows: TicketRow[] = []
let loading = false
let handlers: HandlerOption[] = []
/** 转派 / 关闭 / 详情 / 评论弹窗当前操作的工单 id */
let currentId: number | null = null
/** 字典只需拉一次；失败也不重试，直接用本地兜底常量 */
let dictLoaded = false

/* ============================ 元素 ============================ */

const statsBar = el<HTMLDivElement>('#tkStats')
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

const createMask = el<HTMLDivElement>('#tkCreateMask')
const createTitle = el<HTMLInputElement>('#tkCreateTitle')
const createType = el<HTMLSelectElement>('#tkCreateType')
const createPriority = el<HTMLSelectElement>('#tkCreatePriority')
const createDesc = el<HTMLTextAreaElement>('#tkCreateDesc')
const createCounter = el<HTMLDivElement>('#tkCreateCounter')
const createSubmit = el<HTMLButtonElement>('#tkCreateSubmit')

/* ============================ 小工具 ============================ */

function badge(dict: Record<string, BadgeItem>, code: string | null | undefined): string {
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

/* ============================ 字典 & 概览 ============================ */

/**
 * 把后端字典灌进本地映射，同时填三处下拉框：
 * 列表筛选、提交工单的类型/优先级。
 * 这样"新增一个工单类型"只改后端 TicketDict，前端不用动。
 */
function applyDict(map: TicketDictMap): void {
  for (const item of map.type) {
    TYPE_TEXT[item.value] = item.label
  }
  for (const item of map.status) {
    STATUS_DICT[item.value] = { text: item.label, cls: item.tone }
  }
  for (const item of map.priority) {
    PRIORITY_DICT[item.value] = { text: item.label, cls: item.tone }
  }

  typeSelect.innerHTML =
    '<option value="">全部类型</option>' +
    map.type.map((i) => `<option value="${i.value}">${escapeHtml(i.label)}</option>`).join('')

  // 提交表单不带"全部"选项，默认落在第一项 / NORMAL 上
  createType.innerHTML = map.type
    .map((i) => `<option value="${i.value}">${escapeHtml(i.label)}</option>`)
    .join('')
  createPriority.innerHTML = map.priority
    .map(
      (i) =>
        `<option value="${i.value}"${i.value === 'NORMAL' ? ' selected' : ''}>${escapeHtml(i.label)}</option>`,
    )
    .join('')
}

async function ensureDict(): Promise<void> {
  if (dictLoaded) return
  dictLoaded = true
  try {
    applyDict(await request<TicketDictMap>('/ticket/dict'))
  } catch (err) {
    // 字典挂了也要能用：本地常量继续兜底，只提示一句
    if (!(err instanceof UnauthorizedError)) {
      toast('字典加载失败，已使用内置文案', 'err')
    }
  }
}

const STAT_CARDS: Array<{ key: keyof TicketStats; label: string; tone?: string }> = [
  { key: 'pending', label: '待接单' },
  { key: 'processing', label: '处理中' },
  { key: 'todayCreated', label: '今日新增' },
  { key: 'mineProcessing', label: '我处理中', tone: 'brand' },
  { key: 'mineOpen', label: '我未关闭' },
]

function renderStats(s: TicketStats): void {
  statsBar.innerHTML = STAT_CARDS.map((card) => {
    const value = Number(s[card.key]) || 0
    const cls = card.tone ? ` ${card.tone}` : ''
    return `<div class="tk-stat${cls}">
      <span class="tk-stat-num">${value}</span>
      <span class="tk-stat-label">${escapeHtml(card.label)}</span>
    </div>`
  }).join('')
}

async function loadStats(): Promise<void> {
  try {
    renderStats(await request<TicketStats>('/ticket/stats/summary'))
  } catch (err) {
    if (err instanceof UnauthorizedError) return
    statsBar.innerHTML = ''
  }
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

  // 列表和概览一起刷，切页签时数字不会停在旧值
  void ensureDict()
  void loadStats()

  const params = buildParams()
  let url = '/ticket/pool/page'
  if (tab === 'active') {
    url = '/ticket/mine/page'
    params.set('group', 'active')
  } else if (tab === 'done') {
    url = '/ticket/mine/page'
    params.set('group', 'done')
  } else if (tab === 'created') {
    url = '/ticket/created/page'
    params.set('group', 'all')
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
    const EMPTY_TEXT: Record<TabKey, string> = {
      pool: '工单池暂时没有待接单的工单',
      active: '没有处理中的工单',
      done: '没有已关闭的工单',
      created: '你还没有提交过工单，点左上角「+ 提交工单」试试',
    }
    tbody.innerHTML = `<tr><td colspan="9" class="empty">${EMPTY_TEXT[tab]}</td></tr>`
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
      } else if (tab === 'created') {
        // 已经被人接单或已关闭/撤回的，不给撤回按钮，避免点了必然报错
        if (row.status === 'PENDING' && row.handlerId === null) {
          actions.push(
            `<button class="btn btn-text danger" data-act="cancel" data-id="${row.id}">撤回</button>`,
          )
        }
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

/* ============================ 提交工单 ============================ */

function openCreate(): void {
  createTitle.value = ''
  createDesc.value = ''
  createCounter.textContent = '0 / 1000'

  // 字典没拉成功时用本地常量兜底渲染，保证弹窗永远能用
  if (createType.options.length === 0) {
    createType.innerHTML = Object.entries(TYPE_TEXT)
      .map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`)
      .join('')
    createPriority.innerHTML = Object.entries(PRIORITY_DICT)
      .map(
        ([value, item]) =>
          `<option value="${value}"${value === 'NORMAL' ? ' selected' : ''}>${escapeHtml(item.text)}</option>`,
      )
      .join('')
  }

  void ensureDict()
  openMask(createMask)
  createTitle.focus()
}

createDesc.addEventListener('input', () => {
  createCounter.textContent = `${createDesc.value.length} / 1000`
})

async function submitCreate(): Promise<void> {
  const title = createTitle.value.trim()
  if (!title) {
    toast('请填写工单标题', 'err')
    createTitle.focus()
    return
  }
  if (!createType.value || !createPriority.value) {
    toast('请选择工单类型和优先级', 'err')
    return
  }

  // 生产页面必须防连点：按钮一按就禁用，回包再放开，否则会重复建单
  createSubmit.disabled = true
  const label = createSubmit.textContent
  createSubmit.textContent = '提交中…'

  try {
    const created = await request<TicketRow>('/ticket/add', {
      method: 'POST',
      body: JSON.stringify({
        title,
        description: createDesc.value.trim() || null,
        type: createType.value,
        priority: createPriority.value,
      }),
    })
    toast(`已提交，工单号 ${created.ticketNo}`, 'ok')
    closeMask(createMask)
    // 提交完直接跳到「我提交的」，不用用户自己找
    switchTab('created')
  } catch (err) {
    showError(err, '提交失败')
  } finally {
    createSubmit.disabled = false
    createSubmit.textContent = label ?? '提交'
  }
}

el<HTMLButtonElement>('#tkCreateBtn').addEventListener('click', openCreate)
el<HTMLButtonElement>('#tkCreateCancel').addEventListener('click', () => closeMask(createMask))
el<HTMLButtonElement>('#tkCreateClose').addEventListener('click', () => closeMask(createMask))
createSubmit.addEventListener('click', () => void submitCreate())

/* ============================ 接单 ============================ */

async function claimTicket(id: number): Promise<void> {
  const ok = await confirmDialog({
    title: '确认接单',
    message: '接单后工单会分配给你，并进入「处理中」。',
    okText: '接单',
  })
  if (!ok) return

  try {
    await request<unknown>(`/ticket/${id}/claim`, { method: 'POST' })
    toast('接单成功', 'ok')
    await loadList()
  } catch (err) {
    showError(err, '接单失败')
  }
}

/* ============================ 撤回 ============================ */

async function cancelTicket(id: number): Promise<void> {
  const row = rows.find((r) => r.id === id)
  const ok = await confirmDialog({
    title: '确认撤回',
    message: `${row ? row.ticketNo : `#${id}`} 撤回后不再进入工单池，记录仍保留可查。`,
    okText: '撤回',
    danger: true,
  })
  if (!ok) return

  try {
    await request<unknown>(`/ticket/${id}/cancel`, { method: 'POST' })
    toast('已撤回', 'ok')
    await loadList()
  } catch (err) {
    showError(err, '撤回失败')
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
  currentId = id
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

  const comments = t.comments ?? []
  const commentHtml =
    comments.length > 0
      ? `<ul class="tk-comments">${comments
          .map(
            (c) => `<li class="comment-item">
              <div class="comment-head">
                <span class="comment-author">${escapeHtml(c.authorName ?? '匿名')}</span>
                <span class="comment-time">${escapeHtml(c.createTime ?? '')}</span>
              </div>
              <div class="comment-body">${escapeHtml(c.content)}</div>
            </li>`,
          )
          .join('')}</ul>`
      : '<p class="tk-muted" style="font-size:12px;">还没有人留言</p>'

  const closeBlock = t.closeRemark
    ? `<div class="full">
         <dt>关闭说明</dt>
         <dd>${escapeHtml(t.closeRemark)}</dd>
       </div>`
    : ''

  // 按钮由后端下发的权限位决定：点不到就不显示，避免"点了必然报错"
  const actionButtons = [
    t.canClaim
      ? `<button class="btn btn-primary" data-act="claim" data-id="${t.id}">接单</button>`
      : '',
    t.canTransfer
      ? `<button class="btn btn-secondary" data-act="transfer" data-id="${t.id}">转派</button>`
      : '',
    t.canCancel
      ? `<button class="btn btn-secondary danger" data-act="cancel" data-id="${t.id}">撤回</button>`
      : '',
    t.canClose
      ? `<button class="btn btn-primary" data-act="close" data-id="${t.id}">关闭工单</button>`
      : '',
  ]
    .filter(Boolean)
    .join('')
  const actionRow = actionButtons
    ? `<div class="tk-detail-actions">${actionButtons}</div>`
    : ''

  const composer = t.canComment
    ? `<div class="tk-composer">
        <textarea id="tkCommentInput" class="textarea" rows="2" maxlength="500"
          placeholder="补充说明或追问（最多 500 字）"></textarea>
        <div class="tk-composer-foot">
          <span class="tk-muted">评论会记下作者和时间，处理人可见</span>
          <button class="btn btn-primary" id="tkCommentBtn">发送</button>
        </div>
      </div>`
    : `<p class="tk-muted" style="font-size:12px;">该工单已撤回，不能再评论</p>`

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
    ${actionRow}
    <div class="tk-flow-title">处理记录</div>
    ${flowHtml}
    <div class="tk-flow-title">评论 <span class="tk-muted">${comments.length}</span></div>
    ${commentHtml}
    ${composer}
  `
}

/** 在详情弹窗里发评论；成功后重拉详情，保证评论区和权限位都是最新的 */
async function submitComment(): Promise<void> {
  if (currentId === null) return

  const input = detailBody.querySelector<HTMLTextAreaElement>('#tkCommentInput')
  if (!input) return

  const content = input.value.trim()
  if (!content) {
    toast('请输入评论内容', 'err')
    input.focus()
    return
  }

  const btn = detailBody.querySelector<HTMLButtonElement>('#tkCommentBtn')
  if (btn) {
    btn.disabled = true
    btn.textContent = '发送中…'
  }

  try {
    await request<TicketComment>(`/ticket/${currentId}/comment`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    })
    toast('已发送', 'ok')
    await openDetail(currentId)
  } catch (err) {
    showError(err, '评论失败')
    if (btn) {
      btn.disabled = false
      btn.textContent = '发送'
    }
  }
}

el<HTMLButtonElement>('#tkDetailOk').addEventListener('click', () => closeMask(detailMask))
el<HTMLButtonElement>('#tkDetailClose').addEventListener('click', () => closeMask(detailMask))

/**
 * 详情弹窗内容是每次重渲染的，所以按钮只能挂委托，不能直接 addEventListener。
 * 在这里点动作按钮，先把弹窗关掉再走原来的流程，避免两个弹窗叠在一起。
 */
detailBody.addEventListener('click', (e) => {
  const target = e.target as HTMLElement

  if (target.closest('#tkCommentBtn')) {
    void submitComment()
    return
  }

  const btn = target.closest<HTMLButtonElement>('button[data-act]')
  if (!btn) return

  const id = Number(btn.dataset.id)
  const act = btn.dataset.act

  closeMask(detailMask)
  if (act === 'claim') void claimTicket(id)
  else if (act === 'transfer') void openTransfer(id)
  else if (act === 'close') openClose(id)
  else if (act === 'cancel') void cancelTicket(id)
})

/* ============================ 表格事件委托 ============================ */

tbody.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]')
  if (!btn) return

  const id = Number(btn.dataset.id)
  const act = btn.dataset.act

  if (act === 'claim') void claimTicket(id)
  else if (act === 'transfer') void openTransfer(id)
  else if (act === 'close') openClose(id)
  else if (act === 'cancel') void cancelTicket(id)
  else if (act === 'detail') void openDetail(id)
})

/* 点遮罩空白处关闭弹窗（和 user.ts 一致） */
for (const mask of [createMask, transferMask, closeDlg, detailMask]) {
  mask.addEventListener('mousedown', (e) => {
    if (e.target === mask) closeMask(mask)
  })
}

/* 初始提示；列表等第一次切到工单菜单时再加载（此时可能还没登录） */
syncTabs()
