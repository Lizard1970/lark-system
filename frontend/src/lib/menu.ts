/** 侧边栏菜单定义：有新模块往数组后面加即可 */

export type PageId = 'user' | 'ticket'

export interface MenuChild {
  id: string
  title: string
  /** 有 page 才能打开页签，没有就是待开发 */
  page?: PageId
}

export interface MenuGroup {
  id: string
  title: string
  icon: string
  children: MenuChild[]
}

const icon = (paths: string): string =>
  `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`

export const ICONS: Record<string, string> = {
  grid: icon(
    '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>',
  ),
  doc: icon(
    '<path d="M4 2.5h5l3 3v8h-8z"/><path d="M9 2.5v3h3"/><path d="M6 8.5h4M6 11h2.5"/>',
  ),
  alert: icon(
    '<path d="M8 2.5l6 10h-12z"/><path d="M8 6.5v3"/><circle cx="8" cy="11.6" r="0.7" fill="currentColor" stroke="none"/>',
  ),
  chart: icon(
    '<path d="M2.5 13.5h11"/><path d="M5 13.5V8"/><path d="M8 13.5V5"/><path d="M11 13.5V9.5"/>',
  ),
  swap: icon(
    '<path d="M8 2.5v11"/><path d="M5.5 5L8 2.5l2.5 2.5"/><path d="M5.5 11L8 13.5l2.5-2.5"/>',
  ),
  bell: icon(
    '<path d="M4 11h8l-1-1.5V7a3 3 0 0 0-6 0v2.5L4 11z"/><path d="M6.5 12.6a1.5 1.5 0 0 0 3 0"/>',
  ),
  gauge: icon(
    '<path d="M2.5 12a5.5 5.5 0 0 1 11 0"/><path d="M8 12l2.6-3.2"/><path d="M2 12h12"/>',
  ),
  gear: icon(
    '<circle cx="8" cy="8" r="2.6"/><path d="M8 2v2M8 12v2M2 8h2M12 8h2M3.8 3.8l1.4 1.4M10.8 10.8l1.4 1.4M12.2 3.8l-1.4 1.4M5.2 10.8l-1.4 1.4"/>',
  ),
}

export const ARROW =
  '<svg class="arrow" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 2l3 3-3 3"/></svg>'

export const MENUS: MenuGroup[] = [
  {
    id: 'base',
    title: '基础数据',
    icon: ICONS.grid,
    children: [
      { id: 'user', title: '用户管理', page: 'user' },
      { id: 'role', title: '角色管理' },
      { id: 'org', title: '组织架构' },
    ],
  },
  {
    id: 'ticket',
    title: '工单管理',
    icon: ICONS.doc,
    children: [
      { id: 'ticket-list', title: '工单列表', page: 'ticket' },
      { id: 'ticket-todo', title: '待办工单', page: 'ticket' },
      { id: 'ticket-type', title: '工单分类' },
    ],
  },
  {
    id: 'fault',
    title: '故障管理',
    icon: ICONS.alert,
    children: [
      { id: 'fault-list', title: '故障记录' },
      { id: 'fault-rule', title: '告警规则' },
    ],
  },
  {
    id: 'report',
    title: '报表统计',
    icon: ICONS.chart,
    children: [{ id: 'report-ticket', title: '工单统计' }],
  },
  {
    id: 'io',
    title: '导入导出',
    icon: ICONS.swap,
    children: [{ id: 'io-user', title: '用户数据', page: 'user' }],
  },
  {
    id: 'notify',
    title: '消息通知',
    icon: ICONS.bell,
    children: [{ id: 'notify-list', title: '通知记录' }],
  },
  {
    id: 'monitor',
    title: '系统监控',
    icon: ICONS.gauge,
    children: [{ id: 'monitor-svc', title: '服务状态' }],
  },
  {
    id: 'setting',
    title: '系统设置',
    icon: ICONS.gear,
    children: [{ id: 'setting-param', title: '系统参数' }],
  },
]

export const PAGE_TITLES: Record<PageId, string> = {
  user: '用户管理',
  ticket: '工单列表',
}
