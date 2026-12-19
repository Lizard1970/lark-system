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
