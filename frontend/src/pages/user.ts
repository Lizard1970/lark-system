import {
  BizError,
  NAME_KEY,
  UnauthorizedError,
  clearSession,
  download,
  getToken,
  request,
  toLogin,
} from '../lib/http'
import type { ImportResult, PageData, UserRow } from '../lib/types'
import { ARROW, MENUS, PAGE_TITLES, type MenuChild, type PageId } from '../lib/menu'
import { closeMask, el, escapeHtml, openMask, toast } from '../lib/ui'

/* ============================ 常量 ============================ */

interface TypeInfo {
  text: string
  cls: string
}

const TYPE_MAP: Record<string, TypeInfo> = {
  '0': { text: '管理员', cls: 'admin' },
  '1': { text: '普通用户', cls: 'user' },
  '2': { text: '访客', cls: 'guest' },
}

const DEFAULT_SORT = 'createTime:desc'

/* ============================ 状态 ============================ */

let pageNum = 1
let pageSize = 10
let loading = false
let editingId: number | null = null
let rows: UserRow[] = []
const selected = new Set<number>()
const openGroups = new Set<string>(['base', 'ticket'])

let tabs: { id: PageId; title: string; closable: boolean }[] = [
  { id: 'user', title: PAGE_TITLES.user, closable: false },
]
let activePage: PageId = 'user'
/** 当前高亮的菜单节点（同一个页面可能挂在多个菜单下） */
let activeMenuId = 'user'

/* ============================ 元素 ============================ */

const menu = el<HTMLElement>('#menu')
const menuSearch = el<HTMLInputElement>('#menuSearch')
const tabsBar = el<HTMLDivElement>('#tabsBar')
const pagePath = el<HTMLDivElement>('#pagePath')

const panelUser = el<HTMLElement>('#panel-user')
const panelTicket = el<HTMLElement>('#panel-ticket')
const panels: Record<PageId, HTMLElement> = { user: panelUser, ticket: panelTicket }

const content = el<HTMLDivElement>('.content')

const tbody = el<HTMLTableSectionElement>('#tbody')
const pager = el<HTMLDivElement>('#pager')
const checkAll = el<HTMLInputElement>('#checkAll')

const searchName = el<HTMLInputElement>('#searchName')
const searchType = el<HTMLSelectElement>('#searchType')
const sortSel = el<HTMLSelectElement>('#sortSel')
const pageSizeSel = el<HTMLSelectElement>('#pageSizeSel')
const topSearch = el<HTMLInputElement>('#topSearch')

const editBtn = el<HTMLButtonElement>('#editBtn')
const delBtn = el<HTMLButtonElement>('#delBtn')
const importFile = el<HTMLInputElement>('#importFile')

const formMask = el<HTMLDivElement>('#formMask')
const formTitle = el<HTMLHeadingElement>('#formTitle')
const formUsername = el<HTMLInputElement>('#formUsername')
const formPwd = el<HTMLInputElement>('#formPwd')
const formAge = el<HTMLInputElement>('#formAge')
const formUserType = el<HTMLSelectElement>('#formUserType')
const formSubmit = el<HTMLButtonElement>('#formSubmit')
const pwdHint = el<HTMLSpanElement>('#pwdHint')

const resultMask = el<HTMLDivElement>('#resultMask')
const resultBody = el<HTMLDivElement>('#resultBody')

/* ============================ 菜单 ============================ */

function findChild(id: string): MenuChild | null {
  for (const group of MENUS) {
    const hit = group.children.find((c) => c.id === id)
    if (hit) return hit
  }
  return null
}

function renderMenu(keyword = ''): void {
  const q = keyword.trim()

  const html = MENUS.map((group) => {
    const children = group.children.filter(
      (c) => !q || c.title.includes(q) || group.title.includes(q),
    )
    if (children.length === 0) return ''

    const open = q ? true : openGroups.has(group.id)

    return `<div class="menu-group">
      <div class="menu-item ${open ? 'open' : ''}" data-group="${group.id}">
        ${group.icon}
        <span>${escapeHtml(group.title)}</span>
        ${ARROW}
      </div>
      <div class="submenu ${open ? 'open' : ''}">
        ${children
          .map(
            (c) => `<div class="submenu-item ${c.id === activeMenuId ? 'active' : ''}" data-child="${c.id}">
              <i class="dot"></i>
              <span>${escapeHtml(c.title)}</span>
            </div>`,
          )
          .join('')}
      </div>
    </div>`
  }).join('')

  menu.innerHTML = html || '<div class="menu-empty">没有匹配的菜单</div>'
}

/** 只切换高亮，不重建 DOM —— 重建会让点击目标消失，导致同一次点击被重试 */
function refreshMenuActive(): void {
  menu.querySelectorAll<HTMLElement>('.submenu-item').forEach((item) => {
    item.classList.toggle('active', item.dataset.child === activeMenuId)
  })
}

menu.addEventListener('click', (e) => {
  const target = e.target as HTMLElement

  const groupEl = target.closest<HTMLElement>('[data-group]')
  if (groupEl) {
    const id = groupEl.dataset.group
    if (!id) return

    const sub = groupEl.parentElement?.querySelector<HTMLElement>('.submenu')

    if (openGroups.has(id)) {
      openGroups.delete(id)
      groupEl.classList.remove('open')
      sub?.classList.remove('open')
    } else {
      openGroups.add(id)
      groupEl.classList.add('open')
      sub?.classList.add('open')
    }
    return
  }

  const childEl = target.closest<HTMLElement>('[data-child]')
  if (!childEl) return

  const child = findChild(childEl.dataset.child ?? '')
  if (!child) return

  if (child.page) {
    activatePage(child.page, child.id)
    return
  }

  activeMenuId = child.id
  refreshMenuActive()
  toast(`「${child.title}」还没开发`, 'info')
})

menuSearch.addEventListener('input', () => renderMenu(menuSearch.value))

/* ============================ 页签 ============================ */

function renderTabs(): void {
  tabsBar.innerHTML = tabs
    .map(
      (t) => `<div class="page-tab ${t.id === activePage ? 'active' : ''}" data-tab="${t.id}">
        <span>${escapeHtml(t.title)}</span>
        ${t.closable ? `<button class="close" data-close="${t.id}" aria-label="关闭">✕</button>` : ''}
      </div>`,
    )
    .join('')
}

/** 切换页签只改 class，避免重建 DOM */
function refreshTabsActive(): void {
  tabsBar.querySelectorAll<HTMLElement>('.page-tab').forEach((item) => {
    item.classList.toggle('active', item.dataset.tab === activePage)
  })
}

const DEFAULT_MENU: Record<PageId, string> = { user: 'user', ticket: 'ticket-list' }

function activatePage(id: PageId, menuId?: string): void {
  const known = tabs.some((t) => t.id === id)

  activePage = id
  activeMenuId = menuId ?? DEFAULT_MENU[id]
  pagePath.textContent = PAGE_TITLES[id]

  if (known) {
    refreshTabsActive()
  } else {
    tabs.push({ id, title: PAGE_TITLES[id], closable: true })
    renderTabs()
  }

  for (const key of Object.keys(panels) as PageId[]) {
    panels[key].hidden = key !== id
  }

  if (id === 'user') void loadList()

  topSearch.placeholder = id === 'ticket' ? '搜索标题 / 工单号' : '搜索用户名'

  refreshMenuActive()
  content.scrollTop = 0

  // 工单面板由 ticket.ts 自己监听激活事件并加载，避免 user.ts 越写越胖
  window.dispatchEvent(
    new CustomEvent('lark:page-activate', { detail: { id, menuId: menuId ?? null } }),
  )
}

function closeTab(id: PageId): void {
  if (id === 'user') return // 用户管理是主页面，不允许关

  tabs = tabs.filter((t) => t.id !== id)
  tabsBar.querySelector<HTMLElement>(`.page-tab[data-tab="${id}"]`)?.remove()

  if (activePage === id) {
    const last = tabs[tabs.length - 1]
    activatePage(last ? last.id : 'user')
    return
  }

  refreshTabsActive()
}

tabsBar.addEventListener('click', (e) => {
  const target = e.target as HTMLElement

  const closeEl = target.closest<HTMLElement>('[data-close]')
  if (closeEl) {
    e.stopPropagation()
    closeTab(closeEl.dataset.close as PageId)
    return
  }

  const tabEl = target.closest<HTMLElement>('[data-tab]')
  if (!tabEl) return
  activatePage(tabEl.dataset.tab as PageId)
})

/* ============================ 列表 ============================ */

function buildFilter(): URLSearchParams {
  const params = new URLSearchParams()
  const name = searchName.value.trim()

  if (name) params.set('username', name)
  if (searchType.value) params.set('userType', searchType.value)

  return params
}

function showLoading(): void {
  selected.clear()
  tbody.innerHTML = '<tr><td colspan="9" class="empty">加载中…</td></tr>'
  applySelection()
}

async function loadList(): Promise<void> {
  if (!getToken()) {
    toLogin()
    return
  }
  if (loading) return

  loading = true
  showLoading()

  const params = buildFilter()
  params.set('pageNum', String(pageNum))
  params.set('pageSize', String(pageSize))

  const [sortFile, sortOrder] = sortSel.value.split(':')
  params.set('sortFile', sortFile ?? 'createTime')
  params.set('sortOrder', sortOrder ?? 'desc')

  try {
    const data = await request<PageData<UserRow>>(`/user/page?${params.toString()}`)

    if (data.records.length === 0 && pageNum > 1 && data.pages > 0) {
      pageNum = data.pages
      loading = false
      await loadList()
      return
    }

    renderTable(data.records)
    renderPagination(data)
  } catch (err) {
    if (err instanceof UnauthorizedError) return

    tbody.innerHTML = '<tr><td colspan="9" class="empty">查询失败</td></tr>'
    toast(err instanceof Error ? err.message : '查询失败', 'err')
  } finally {
    loading = false
  }
}

function renderTable(list: UserRow[]): void {
  rows = list
  selected.clear()

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="empty">没有匹配的用户</td></tr>'
    applySelection()
    return
  }

  const start = (pageNum - 1) * pageSize

  tbody.innerHTML = list
    .map((row, i) => {
      const type = TYPE_MAP[String(row.userType ?? '')] ?? { text: '未知', cls: 'guest' }

      return `<tr data-id="${row.id}">
        <td class="col-check"><input type="checkbox" data-check="${row.id}" aria-label="选择该行"></td>
        <td class="num">${start + i + 1}</td>
        <td class="num">${row.id}</td>
        <td class="name">${escapeHtml(row.username)}</td>
        <td>${row.age ?? '-'}</td>
        <td><span class="badge ${type.cls}"><i class="dot"></i>${type.text}</span></td>
        <td class="num">${escapeHtml(row.createTime ?? '-')}</td>
        <td class="num">${escapeHtml(row.updateTime ?? '-')}</td>
        <td class="right">
          <button class="btn btn-text" data-act="edit" data-id="${row.id}">编辑</button>
          <button class="btn btn-text danger" data-act="del" data-id="${row.id}">删除</button>
        </td>
      </tr>`
    })
    .join('')

  applySelection()
}

/** 同步勾选状态、行底色和工具栏按钮可用性 */
function applySelection(): void {
  tbody.querySelectorAll<HTMLTableRowElement>('tr[data-id]').forEach((tr) => {
    const id = Number(tr.dataset.id)
    const checked = selected.has(id)
    tr.classList.toggle('selected', checked)

    const box = tr.querySelector<HTMLInputElement>('input[data-check]')
    if (box) box.checked = checked
  })

  checkAll.checked = rows.length > 0 && selected.size === rows.length
  editBtn.disabled = selected.size !== 1
  delBtn.disabled = selected.size === 0
}

tbody.addEventListener('change', (e) => {
  const box = (e.target as HTMLElement).closest<HTMLInputElement>('input[data-check]')
  if (!box) return

  const id = Number(box.dataset.check)
  if (box.checked) selected.add(id)
  else selected.delete(id)

  applySelection()
})

tbody.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]')
  if (!btn) return

  const id = Number(btn.dataset.id)
  if (btn.dataset.act === 'edit') void openEdit(id)
  else if (btn.dataset.act === 'del') void removeOne(id)
})

checkAll.addEventListener('change', () => {
  if (checkAll.checked) rows.forEach((r) => selected.add(r.id))
  else selected.clear()
  applySelection()
})

/* ============================ 分页 ============================ */

function pageBtn(label: string, target: number, disabled: boolean, current: boolean): HTMLButtonElement {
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

function dots(): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = 'dots'
  span.textContent = '…'
  return span
}

function renderPagination(data: PageData<UserRow>): void {
  pager.innerHTML = ''

  const pages = Math.max(1, Number(data.pages) || 1)
  const current = Math.max(1, Number(data.current) || 1)

  if (pages > 1) {
    pager.appendChild(pageBtn('上一页', current - 1, current <= 1, false))

    const size = 5
    let start = Math.max(1, current - Math.floor(size / 2))
    let end = start + size - 1

    if (end > pages) {
      end = pages
      start = Math.max(1, end - size + 1)
    }

    if (start > 1) {
      pager.appendChild(pageBtn('1', 1, false, current === 1))
      if (start > 2) pager.appendChild(dots())
    }

    for (let p = start; p <= end; p += 1) {
      pager.appendChild(pageBtn(String(p), p, false, p === current))
    }

    if (end < pages) {
      if (end < pages - 1) pager.appendChild(dots())
      pager.appendChild(pageBtn(String(pages), pages, false, current === pages))
    }

    pager.appendChild(pageBtn('下一页', current + 1, current >= pages, false))
  }

  const total = document.createElement('span')
  total.className = 'total'
  total.textContent = `共 ${data.total} 条`
  pager.appendChild(total)
}

/* ============================ 新增 / 编辑 ============================ */

function openForm(row: UserRow | null): void {
  editingId = row?.id ?? null
  formTitle.textContent = row ? '编辑用户' : '新增用户'

  formUsername.value = row?.username ?? ''
  formPwd.value = ''
  formAge.value = row?.age == null ? '' : String(row.age)
  formUserType.value = String(row?.userType ?? 1)
  pwdHint.hidden = row === null

  openMask(formMask)
  formUsername.focus()
}

async function openEdit(id: number): Promise<void> {
  const cached = rows.find((r) => r.id === id)
  if (cached) {
    openForm(cached)
    return
  }

  try {
    const row = await request<UserRow>(`/user/${id}`)
    if (!row) {
      toast('用户不存在', 'err')
      return
    }
    openForm(row)
  } catch (err) {
    if (err instanceof UnauthorizedError) return
    toast(err instanceof Error ? err.message : '查询详情失败', 'err')
  }
}

async function submitForm(): Promise<void> {
  const username = formUsername.value.trim()
  const password = formPwd.value

  if (!username) {
    toast('用户名不能为空', 'err')
    return
  }

  const ageText = formAge.value.trim()
  const age = ageText ? Number(ageText) : null

  if (editingId === null) {
    if (!password) {
      toast('新增时必须填写密码', 'err')
      return
    }
    if (age === null || !Number.isInteger(age) || age < 1) {
      toast('年龄必须填写且大于 0', 'err')
      return
    }
  }

  if (password && password.trim().length < 6) {
    toast('密码至少 6 位', 'err')
    return
  }

  const payload: Record<string, unknown> = {
    username,
    age,
    userType: Number(formUserType.value) || 0,
  }
  if (password.trim()) payload.password = password.trim()

  formSubmit.disabled = true
  const isEdit = editingId !== null

  try {
    if (isEdit) {
      payload.id = editingId
      await request<unknown>('/user/update', { method: 'PUT', body: JSON.stringify(payload) })
      toast('修改成功', 'ok')
    } else {
      await request<unknown>('/user/add', { method: 'POST', body: JSON.stringify(payload) })
      toast('新增成功', 'ok')
    }

    closeMask(formMask)
    await loadList()
  } catch (err) {
    if (err instanceof UnauthorizedError) return
    toast(err instanceof Error ? err.message : '提交失败', 'err')
  } finally {
    formSubmit.disabled = false
  }
}

/* ============================ 删除 ============================ */

async function removeOne(id: number): Promise<void> {
  if (!window.confirm(`确定删除 ID 为 ${id} 的用户？`)) return

  try {
    await request<unknown>(`/user/del/${id}`, { method: 'DELETE' })
    toast('删除成功', 'ok')
    await loadList()
  } catch (err) {
    if (err instanceof UnauthorizedError) return
    toast(err instanceof Error ? err.message : '删除失败', 'err')
  }
}

/** 后端只有单条删除接口，批量就逐个删 */
async function removeSelected(): Promise<void> {
  const ids = [...selected]
  if (ids.length === 0) return
  if (!window.confirm(`确定删除选中的 ${ids.length} 个用户？`)) return

  delBtn.disabled = true
  let ok = 0

  for (const id of ids) {
    try {
      await request<unknown>(`/user/del/${id}`, { method: 'DELETE' })
      ok += 1
    } catch (err) {
      if (err instanceof UnauthorizedError) return
    }
  }

  const type = ok === ids.length ? 'ok' : 'err'
  toast(ok === ids.length ? `已删除 ${ok} 条` : `删除 ${ok}/${ids.length} 条，其余失败`, type)
  await loadList()
}

/* ============================ Excel ============================ */

function showImportResult(data: ImportResult): void {
  const total = data['总行数'] ?? 0
  const okCount = data['成功条数'] ?? 0
  const failCount = data['失败条数'] ?? 0
  const errors = data['错误明细'] ?? []

  const errorBlock = errors.length
    ? `<ul class="err-list">${errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`
    : '<p style="margin: 0; font-size: 12px; color: #86909c">没有失败行</p>'

  resultBody.innerHTML = `
    <div class="stats">
      <div class="stat"><div class="k">总行数</div><div class="v">${total}</div></div>
      <div class="stat"><div class="k">成功</div><div class="v good">${okCount}</div></div>
      <div class="stat"><div class="k">失败</div><div class="v ${failCount > 0 ? 'bad' : ''}">${failCount}</div></div>
    </div>
    ${errorBlock}
  `

  openMask(resultMask)
}

async function doImport(): Promise<void> {
  const file = importFile.files?.[0]
  if (!file) return

  const form = new FormData()
  form.append('file', file)

  try {
    const data = await request<ImportResult>('/user/import', { method: 'POST', body: form })
    showImportResult(data)
    await loadList()
  } catch (err) {
    if (err instanceof UnauthorizedError) return
    toast(err instanceof Error ? err.message : '导入失败', 'err')
  } finally {
    importFile.value = ''
  }
}

async function exportExcel(): Promise<void> {
  const query = buildFilter().toString()

  try {
    await download(`/user/export${query ? `?${query}` : ''}`, '用户数据.xlsx')
    toast('已开始下载', 'ok')
  } catch (err) {
    if (err instanceof UnauthorizedError) return
    toast(err instanceof BizError ? err.message : '导出失败', 'err')
  }
}

async function downloadTemplate(): Promise<void> {
  try {
    await download('/user/import-template', '用户导入模板.xlsx')
    toast('已开始下载', 'ok')
  } catch (err) {
    if (err instanceof UnauthorizedError) return
    toast(err instanceof BizError ? err.message : '下载失败', 'err')
  }
}

/* ============================ 事件 ============================ */

el<HTMLButtonElement>('#queryBtn').addEventListener('click', () => {
  pageNum = 1
  void loadList()
})

searchName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    pageNum = 1
    void loadList()
  }
})

topSearch.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return

  // 工单页的全局搜索交给 ticket.ts 处理
  if (activePage === 'ticket') {
    window.dispatchEvent(
      new CustomEvent('lark:ticket-search', { detail: topSearch.value.trim() }),
    )
    return
  }

  searchName.value = topSearch.value.trim()
  pageNum = 1
  void loadList()
})

searchType.addEventListener('change', () => {
  pageNum = 1
  void loadList()
})

pageSizeSel.addEventListener('change', () => {
  pageSize = Number(pageSizeSel.value) || 10
  pageNum = 1
  void loadList()
})

el<HTMLButtonElement>('#addBtn').addEventListener('click', () => openForm(null))

editBtn.addEventListener('click', () => {
  const id = [...selected][0]
  if (id === undefined) return
  void openEdit(id)
})

delBtn.addEventListener('click', () => void removeSelected())

el<HTMLButtonElement>('#importBtn').addEventListener('click', () => importFile.click())
importFile.addEventListener('change', () => void doImport())
el<HTMLButtonElement>('#exportBtn').addEventListener('click', () => void exportExcel())
el<HTMLButtonElement>('#tmplBtn').addEventListener('click', () => void downloadTemplate())

el<HTMLButtonElement>('#formCancel').addEventListener('click', () => closeMask(formMask))
el<HTMLButtonElement>('#formClose').addEventListener('click', () => closeMask(formMask))
formSubmit.addEventListener('click', () => void submitForm())

el<HTMLButtonElement>('#resultOk').addEventListener('click', () => closeMask(resultMask))
el<HTMLButtonElement>('#resultClose').addEventListener('click', () => closeMask(resultMask))

el<HTMLButtonElement>('#logoutBtn').addEventListener('click', () => {
  clearSession()
  window.location.href = '/login.html'
})

for (const mask of [formMask, resultMask]) {
  mask.addEventListener('mousedown', (e) => {
    if (e.target === mask) closeMask(mask)
  })
}

/* ============================ 初始化 ============================ */

function init(): void {
  if (!getToken()) {
    toLogin()
    return
  }

  const name = localStorage.getItem(NAME_KEY) ?? 'user'
  el<HTMLSpanElement>('#userName').textContent = name
  el<HTMLSpanElement>('#avatar').textContent = name.slice(0, 1) || 'U'

  sortSel.value = DEFAULT_SORT
  pageSize = Number(pageSizeSel.value) || 10

  renderTabs()
  renderMenu()
  void loadList()
}

init()
