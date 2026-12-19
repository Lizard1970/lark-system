import { rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

/**
 * 清理上一次构建的 assets。
 * Vite 的 emptyOutDir 被关掉了（要保护 static 下其它文件），
 * 所以带 hash 的旧 chunk 会一直堆积，构建前先手动删掉。
 */
const assetsDir = fileURLToPath(new URL('../src/main/resources/static/assets', import.meta.url))
await rm(assetsDir, { recursive: true, force: true })
