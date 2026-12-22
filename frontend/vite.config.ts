import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

/**
 * 构建产物直接落到 Spring Boot 的 static 目录，
 * 这样镜像里只有一份 jar，K8s / Jenkins 都不用改。
 *
 * emptyOutDir 必须为 false：static 里还有手工放置的静态文件
 * （logo-128.png / logo-512.png 之外的其它资源），默认 true 会把整个目录清空。
 * 清理由 clean.mjs 负责，只删 assets 子目录。
 */
export default defineConfig({
  base: '/',
  server: {
    port: 5173,
    proxy: {
      // 注意：key 用 ^ 开头会被 Vite 当成正则。
      // 不能写 '/user'，否则连 /user.html 这个页面请求也会被转发到后端，
      // 结果拿到的是 static 目录里旧的构建版 HTML（样式和脚本全 404）。
      '^/user/': 'http://localhost:8080',
      // 工单处理模块（/ticket/pool/page、/ticket/mine/page、/ticket/{id}/claim 等）
      '^/ticket/': 'http://localhost:8080',
    },
  },
  build: {
    outDir: '../src/main/resources/static',
    emptyOutDir: false,
    rollupOptions: {
      input: {
        login: fileURLToPath(new URL('./login.html', import.meta.url)),
        user: fileURLToPath(new URL('./user.html', import.meta.url)),
      },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
})
