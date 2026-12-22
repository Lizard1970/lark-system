/** 后端统一返回结构 */
export interface ApiResult<T> {
  code: number
  msg: string
  data: T
}

/** MyBatis-Plus IPage 序列化后的结构 */
export interface PageData<T> {
  records: T[]
  total: number
  size: number
  current: number
  pages: number
}

/** t_user 表行 */
export interface UserRow {
  id: number
  username: string
  age: number | null
  userType: number | null
  createTime: string | null
  updateTime: string | null
}

/** Excel 导入返回（后端用的中文 key） */
export interface ImportResult {
  '总行数': number
  '成功条数': number
  '失败条数': number
  '错误明细': string[] | null
}

/* ============================ 工单模块 ============================ */

/** 工单状态：待处理 / 处理中 / 已关闭（处理完直接关闭，不设"待确认"） */
export type TicketStatus = 'PENDING' | 'PROCESSING' | 'CLOSED'

/** 优先级 */
export type TicketPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'

/** 工单分类 */
export type TicketType = 'IT' | 'ACCOUNT' | 'HR' | 'FINANCE' | 'OFFICE' | 'OTHER'

/** t_ticket 表行（列表接口返回） */
export interface TicketRow {
  id: number
  ticketNo: string
  title: string
  description: string | null
  type: TicketType | string
  priority: TicketPriority | string
  status: TicketStatus | string
  creatorId: number | null
  creatorName: string | null
  handlerId: number | null
  handlerName: string | null
  closeRemark: string | null
  createTime: string | null
  updateTime: string | null
}

/** 工单流转记录 t_ticket_flow */
export interface TicketFlow {
  id: number
  ticketId: number
  /** CREATE 提交 / CLAIM 接单 / TRANSFER 转派 / CLOSE 关闭 */
  action: string
  operatorId: number | null
  operatorName: string | null
  remark: string | null
  createTime: string | null
}

/** 工单详情：主表字段 + 流转时间线 */
export interface TicketDetail extends TicketRow {
  flows: TicketFlow[]
}

/** 可转派的处理人（复用 t_user，只取这两个字段） */
export interface HandlerOption {
  id: number
  username: string
}

/** 处理工作台查询参数 */
export interface TicketQuery {
  pageNum: number
  pageSize: number
  keyword?: string
  type?: string
  /** mine 接口用：active=处理中，done=已关闭 */
  group?: 'active' | 'done'
}
