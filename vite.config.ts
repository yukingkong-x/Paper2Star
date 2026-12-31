import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 纯静态产物，部署到阿里云 OSS + CDN；用相对路径避免子目录部署踩坑
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173 },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three')) return 'three'
          if (id.includes('node_modules/@react-three')) return 'r3f'
          if (id.includes('node_modules/postprocessing')) return 'postfx'
          return undefined
        },
      },
    },
  },
  // Rapier 是 wasm，dev 下需要正确排除
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat'] },
})
