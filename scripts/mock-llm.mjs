/**
 * 本地 mock SSE 服务（Node 内置 http，零依赖）
 *
 *   node scripts/mock-llm.mjs                 # 独立启动，默认 4188
 *   import { startMockLLM } from './mock-llm.mjs'   # 供 create_ai_check.mjs 进程内启动
 *
 * POST /llm
 *   - 整卡生成：按 meta → title → story1~3 → quiz1~3 → done 顺序逐条推 SSE
 *   - 带 rewrite：只回该 section + done
 *   - ?mode=nonstream  返回 application/json（验证「非流式降级」）
 *   - ?mode=badjson    推非法 JSON（验证「JSON 解析失败降级」）
 *   - ?mode=fail       返回 500（验证「非 200 降级」）
 *   - abstract 含 FORCE_FAIL 也返回 500，方便手工试
 *
 * 完整 CORS（含 OPTIONS 预检），因为静态预览站与 mock 不同端口。
 */
import http from 'node:http'
import { pathToFileURL } from 'node:url'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const SECTIONS = [
  { key: 'title', text: '月亮为什么跟着我走呀？' },
  { key: 'story1', text: '晚上走路的时候，月亮好像一直跟在身后。' },
  { key: 'story2', text: '其实呀，是因为月亮离我们特别特别远，走几步看不出变化。' },
  { key: 'story3', text: '所以它就像贴在天上，陪你一路回家啦。' },
  // 短形式：只有 2 个选项 + 正确序号，前端补第 3 个干扰项
  { key: 'quiz1', text: '月亮为什么会跟着我们？|它离得太远啦|它长了两只脚|1' },
  // 正确项是第 2 个，前端要把它旋转到 options[0]，验证与现有 schema 一致
  { key: 'quiz2', text: '离得远的东西看起来会怎样？|好像不太动|变得特别大|会变成星星|2' },
  { key: 'quiz3', text: '下次走路抬头看，会发现什么？|月亮还在老地方|月亮不见了|月亮变小了|1' },
]

const REWRITE_TEXT = {
  title: '换一种说法：月亮为什么总跟着我呀？',
  story1: '换一种说法：天黑了走路，一抬头月亮就在，走多久它都在。',
  story2: '换一种说法：原来月亮离我们远得不得了，你怎么走它都像没动。',
  story3: '换一种说法：所以它像挂在天上的小灯，一路送你回家。',
  quiz1: '换一种问法：月亮为啥甩不掉？|它太远啦|它会跑|都不是哦|1',
  quiz2: '换一种问法：很远的东西看着怎样？|好像不动|会变大|都不是哦|1',
  quiz3: '换一种问法：抬头会看见啥？|月亮还在|月亮没了|都不是哦|1',
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

export function startMockLLM(port = 0) {
  /** @type {Array<{ url: string, body: any }>} */
  const requests = []
  const server = http.createServer(async (req, res) => {
    cors(res)
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
    if (req.method !== 'POST') { res.writeHead(405); res.end('method not allowed'); return }

    let raw = ''
    try { for await (const chunk of req) raw += chunk } catch { /* ignore */ }
    let body = {}
    try { body = JSON.parse(raw || '{}') } catch { body = {} }
    requests.push({ url: req.url ?? '/', body })

    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const mode = url.searchParams.get('mode')
    const forceFail = mode === 'fail' || String(body.abstract ?? '').includes('FORCE_FAIL')
    if (forceFail) { res.writeHead(500, { 'Content-Type': 'text/plain' }); res.end('mock llm failure'); return }

    if (mode === 'nonstream') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, reason: 'not a stream' }))
      return
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`)

    if (mode === 'badjson') {
      res.write('data: {this-is-not-json}\n\n')
      res.end()
      return
    }

    send({ type: 'meta', cardId: 'starchar-001', starNumber: 17 })
    await sleep(45)

    if (body.rewrite && typeof body.rewrite.section === 'string') {
      const key = body.rewrite.section
      send({ type: 'section', key, text: REWRITE_TEXT[key] ?? `换一种说法：${String(body.rewrite.current ?? '').slice(0, 12)}…` })
      await sleep(45)
      send({ type: 'done' })
      res.end()
      return
    }

    for (const s of SECTIONS) {
      send({ type: 'section', key: s.key, text: s.text })
      await sleep(50)
    }
    send({ type: 'done' })
    res.end()
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      const address = server.address()
      resolve({
        port: typeof address === 'object' && address ? address.port : port,
        requests,
        close: () => new Promise((r) => server.close(() => r())),
      })
    })
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { port } = await startMockLLM(Number(process.env.PORT) || 4188)
  console.log(`mock-llm listening on http://127.0.0.1:${port}/llm`)
  console.log('modes: ?mode=nonstream | ?mode=badjson | ?mode=fail  (or abstract contains FORCE_FAIL)')
}
