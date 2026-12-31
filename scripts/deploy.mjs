/**
 * 阿里云 OSS + CDN 部署（纯静态 dist/）
 *
 * 用法：
 *   1. 安装 SDK：npm i -D ali-oss
 *   2. 配环境变量（不要写进代码库）：
 *        OSS_REGION=oss-cn-hangzhou
 *        OSS_BUCKET=paper2star
 *        OSS_ACCESS_KEY_ID=...
 *        OSS_ACCESS_KEY_SECRET=...
 *        OSS_PREFIX=            （可选，子目录部署时填，如 game/）
 *        CDN_REFRESH_PATHS=     （可选，逗号分隔，刷新 CDN 缓存）
 *   3. npm run build && npm run deploy
 *
 * 说明：
 *  - Vite 已设 base:'./'，所有资源用相对路径，子目录部署也不会挂
 *  - 服务器上**不需要装 Blender**：Blender 只在构建期产出 GLB
 *  - .glb 需正确 Content-Type: model/gltf-binary
 *  - .wasm 需 application/wasm（Rapier 物理引擎）
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DIST = path.join(ROOT, 'dist')

if (!fs.existsSync(DIST)) {
  console.error('✗ dist/ 不存在，请先运行 npm run build')
  process.exit(1)
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.ktx2': 'image/ktx2',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
}

function walk(dir, base = '') {
  const out = []
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const rel = base ? `${base}/${name}` : name
    if (fs.statSync(full).isDirectory()) out.push(...walk(full, rel))
    else out.push({ full, rel })
  }
  return out
}

const files = walk(DIST)
console.log(`dist/ 共 ${files.length} 个文件，${(files.reduce((s, f) => s + fs.statSync(f.full).size, 0) / 1048576).toFixed(2)} MB`)

// ---- 无 SDK 时的 dry-run：生成上传清单与 Nginx/OSS 配置建议 ----
const envKeys = ['OSS_REGION', 'OSS_BUCKET', 'OSS_ACCESS_KEY_ID', 'OSS_ACCESS_KEY_SECRET']
const hasCred = envKeys.every((k) => !!process.env[k])

if (!hasCred) {
  const manifest = files.map((f) => ({ key: f.rel, type: MIME[path.extname(f.rel).toLowerCase()] || 'application/octet-stream' }))
  fs.writeFileSync(path.join(ROOT, 'docs', 'deploy-manifest.json'), JSON.stringify(manifest, null, 2))
  console.log('\n未检测到 OSS 凭证，已生成 docs/deploy-manifest.json（dry-run）。')
  console.log('配置好环境变量后重跑即可真实上传。\n')
  console.log('OSS 控制台需设置：')
  console.log('  · 静态网站首页：index.html，404 页：index.html')
  console.log('  · .glb → model/gltf-binary；.wasm → application/wasm')
  console.log('  · 开启 CDN 加速域名 + HTTPS 证书')
  console.log('  · 跨域 CORS：允许 GET，来源 *（若音频/字体跨域）')
  process.exit(0)
}

// ---- 真实上传 ----
let OSS
try { OSS = (await import('ali-oss')).default } catch {
  console.error('✗ 缺少 ali-oss，请运行 npm i -D ali-oss')
  process.exit(1)
}
const client = new OSS({
  region: process.env.OSS_REGION,
  bucket: process.env.OSS_BUCKET,
  accessKeyId: process.env.OSS_ACCESS_KEY_ID,
  accessKeySecret: process.env.OSS_ACCESS_KEY_SECRET,
  secure: true,
})
const prefix = (process.env.OSS_PREFIX || '').replace(/^\/+|\/+$/g, '')
const headers = { 'Cache-Control': 'public, max-age=31536000, immutable' }

let ok = 0
for (const f of files) {
  const key = prefix ? `${prefix}/${f.rel}` : f.rel
  const isHtml = f.rel.endsWith('.html')
  const opts = {
    headers: isHtml
      ? { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' }
      : { 'Content-Type': MIME[path.extname(f.rel).toLowerCase()] || 'application/octet-stream', ...headers },
  }
  await client.put(key, f.full, opts)
  ok++
  if (ok % 20 === 0) console.log(`  uploaded ${ok}/${files.length}`)
}
console.log(`✓ 上传完成 ${ok}/${files.length}`)

if (process.env.CDN_REFRESH_PATHS) {
  console.log('CDN 刷新路径：', process.env.CDN_REFRESH_PATHS)
  console.log('（阿里云 CDN 刷新需另调 CDN OpenAPI 或在控制台操作）')
}
