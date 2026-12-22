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

/** 工单状态：待处理 / 处理中 / 已关闭 / 已撤回（撤回只保留审计痕迹，不再出现在工单池） */
export type TicketStatus = 'PENDING' | 'PROCESSING' | 'CLOSED' | 'CANCELED'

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

/** 工单评论 t_ticket_comment：人说的话，和系统流转分开 */
export interface TicketComment {
  id: number
  ticketId: number
  content: string
  authorId: number | null
  authorName: string | null
  createTime: string | null
}

/** 字典项：value 存库、label 展示、tone 是徽标 class（st-pending / pr-high …） */
export interface DictItem {
  value: string
  label: string
  tone: string
}

/** /ticket/dict 返回的三组字典 */
export interface TicketDictMap {
  type: DictItem[]
  priority: DictItem[]
  status: DictItem[]
}

/** /ticket/stats/summary 返回的概览数字 */
export interface TicketStats {
  pending: number
  processing: number
  closed: number
  todayCreated: number
  mineProcessing: number
  mineOpen: number
  openByType: Record<string, number>
}

/** 工单详情：主表字段 + 流转时间线 + 评论 + 后端下发的操作权限 */
export interface TicketDetail extends TicketRow {
  flows: TicketFlow[]
  comments: TicketComment[]
  canClaim: boolean
  canTransfer: boolean
  canClose: boolean
  canCancel: boolean
  canComment: boolean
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
