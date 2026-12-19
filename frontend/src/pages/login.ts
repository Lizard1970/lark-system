import type { ApiResult } from '../lib/types'
import { setSession } from '../lib/http'
import { el } from '../lib/ui'

const username = el<HTMLInputElement>('#username')
const password = el<HTMLInputElement>('#password')
const submitBtn = el<HTMLButtonElement>('#loginBtn')
const alertBox = el<HTMLDivElement>('#alert')

function showAlert(message: string): void {
  alertBox.textContent = message
  alertBox.style.display = 'block'
}

function hideAlert(): void {
  alertBox.style.display = 'none'
}

async function login(): Promise<void> {
  hideAlert()

  const name = username.value.trim()
  const pwd = password.value.trim()

  if (!name || !pwd) {
    showAlert('用户名和密码都要填写')
    return
  }

  submitBtn.disabled = true
  submitBtn.textContent = '登录中…'

  try {
    const res = await fetch('/user/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: name, password: pwd }),
    })

    if (!res.ok) {
      showAlert(`服务异常（HTTP ${res.status}）`)
      return
    }

    const body = (await res.json()) as ApiResult<string>
    if (body.code !== 200) {
      showAlert(body.msg || '登录失败')
      return
    }

    setSession(body.data, name)
    window.location.href = '/user.html'
  } catch {
    showAlert('网络异常，请检查后端是否启动')
  } finally {
    submitBtn.disabled = false
    submitBtn.textContent = '登录'
  }
}

submitBtn.addEventListener('click', () => void login())
password.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') void login()
})
