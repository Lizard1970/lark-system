import type { ApiResult } from './types'

export const TOKEN_KEY = 'token'
export const NAME_KEY = 'username'

/** 业务错误：后端 code != 200 */
export class BizError extends Error {}

/** 未登录或被拦截：已经跳转，调用方不必再提示 */
export class UnauthorizedError extends Error {}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setSession(token: string, username: string): void {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(NAME_KEY, username)
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(NAME_KEY)
}

export function toLogin(): void {
  clearSession()
  window.location.href = '/login.html'
}

/**
 * 统一请求封装：
 * - 自动补 Authorization 头（后端取的是裸 token，不带 Bearer）
 * - 只有字符串 body 才设 Content-Type，FormData 交给浏览器自己加 boundary
 * - 统一解包 Result，401 直接踢回登录页
 */
export async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  }

  const token = getToken()
  if (token) headers.Authorization = token

  if (typeof init.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }

  let res: Response
  try {
    res = await fetch(url, { ...init, headers })
  } catch {
    throw new BizError('网络异常，请检查后端是否启动')
  }

  if (!res.ok) throw new BizError(`服务异常（HTTP ${res.status}）`)

  const body = (await res.json()) as ApiResult<T>
  if (body.code === 401) {
    toLogin()
    throw new UnauthorizedError('登录已过期')
  }
  if (body.code !== 200) throw new BizError(body.msg || '请求失败')

  return body.data
}

/**
 * 带鉴权的文件下载。
 * 不能用 a[href] 直接下：浏览器不会带自定义 Authorization 头。
 */
export async function download(url: string, fallbackName: string): Promise<void> {
  const token = getToken()
  const headers: Record<string, string> = token ? { Authorization: token } : {}

  let res: Response
  try {
    res = await fetch(url, { headers })
  } catch {
    throw new BizError('网络异常，请检查后端是否启动')
  }

  const contentType = res.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    // 后端导出失败时会回滚成 JSON
    const body = (await res.json()) as ApiResult<unknown>
    if (body.code === 401) {
      toLogin()
      throw new UnauthorizedError('登录已过期')
    }
    throw new BizError(body.msg || '下载失败')
  }

  if (!res.ok) throw new BizError(`下载失败（HTTP ${res.status}）`)

  const blob = await res.blob()
  const disposition = res.headers.get('content-disposition') ?? ''
  const matched = disposition.match(/filename\*=utf-8''([^;]+)/i)

  let fileName = fallbackName
  if (matched) {
    try {
      fileName = decodeURIComponent(matched[1])
    } catch {
      // 解析失败就用兜底文件名
    }
  }

  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}
