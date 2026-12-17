// server.mjs —— 鲲chat 的本地服务
// 一半给渲染层和界面用（/api/*），一半保持和 dsh-jingban 插件兼容（/v1/*）
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir, stat, rename, unlink } from 'node:fs/promises'
import { existsSync, readFileSync, mkdirSync } from 'node:fs'
import { randomUUID, randomBytes } from 'node:crypto'
import { extname, join, normalize, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { planReply, detectEmotion } from './lib/parser.mjs'
import { loadDict, resolveAction, dictSize } from './lib/actiondict.mjs'
import { composeByAI, probeAI } from './lib/compose-ai.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const DATA = join(ROOT, '.data')
const CONFIG_FILE = join(DATA, 'config.json')
const TOKEN_FILE = join(DATA, 'integration-token')
const HISTORY_FILE = join(DATA, 'chat-history.json')
const HISTORY_MAX = 200
let history = []
function loadHistory() {
  try {
    const j = JSON.parse(readFileSync(HISTORY_FILE, 'utf8'))
    if (Array.isArray(j)) history = j.slice(-HISTORY_MAX)
    else if (j && Array.isArray(j.messages)) history = j.messages.slice(-HISTORY_MAX)
  } catch { history = [] }
}
function addHistory(role, text, id) {
  const t = String(text || '').trim()
  if (!t) return
  if (id && history.some(x => x.id === id)) return
  const item = { id: id || randomUUID(), role: role === 'assistant' ? 'assistant' : 'user', text: t.slice(0, 8000), at: Date.now() }
  history.push(item)
  if (history.length > HISTORY_MAX) history = history.slice(-HISTORY_MAX)
  writeFile(HISTORY_FILE, JSON.stringify(history, null, 2), 'utf8').catch(() => { })
  for (const r of clients) emit(r, { kind: 'history', item })
}

const DEFAULTS = {
  port: 61952,
  lang: 'zh',
  sessionId: '',
  unitChars: 10,
  unitTime: 1.2,
  speed: 1.3,        // 全局速度倍率，1.3 = 快 30%
  minActionMs: 900,
  maxActionMs: 8000,
  followCursor: true,
  clickThrough: false,
  showOnDesktop: true,
  framing: 'full',
  zoom: 1,
  petBounds: null,
  orbBounds: null,
  allowAIAction: false,   // 词典没命中时是否问外部 AI 生成动作。默认关：本程序要能独立跑，不依赖鲸语
  actionAI: null,         // { baseUrl, apiKey, model } —— 填了就能让模型现编动作   // 词典没命中时是否问外部 AI 生成动作。默认关：本程序要能独立跑，不依赖鲸语
  physics: false,        // 布料物理（裙子/头发/尾巴自摆）。关掉她才是静止的   // 词典没命中时，是否问鲸语 AI 生成
  // 聊天历史 & 桌宠气泡的样式：字号、字色、面板透明度、背景图透明度
  chatStyle: { fontSize: 15, textColor: '#e6f0fa', panelAlpha: 0.55, bgImageAlpha: 0.4, bgMime: '', bgVer: 0 },
}

loadDict()
let cfg = { ...DEFAULTS }
let token = ''
const inbox = []
let pollCounter = 0
let lastPollAt = 0
let lastAfter = '(none)'
const MAIN_SESSION = ''
// 主进程启动时通过环境变量传入的随机 nonce：/api/ping 带回它，主进程用它确认
// “占用这个端口的是我们自己拉起的服务”，而不是别的本地程序。
const SERVER_NONCE = process.env.WHALE_SERVER_NONCE || ''
// 实际监听端口：loadState 读配置后确定。来源校验要用到它，默认先按 61952。
let LISTEN_PORT = 61952
const INSTANCE_ID = 'whale-' + Date.now()
let inboxCursor = Date.now()
const tasks = []
const clients = new Set()
const petClients = new Set()
let seq = 0
const generation = 1

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.css': 'text/css; charset=utf-8',
  '.moc3': 'application/octet-stream',
}

async function loadState() {
  await mkdir(DATA, { recursive: true })
  try { cfg = { ...DEFAULTS, ...JSON.parse(await readFile(CONFIG_FILE, 'utf8')) } } catch {}
  if (existsSync(TOKEN_FILE)) {
    token = (await readFile(TOKEN_FILE, 'utf8')).trim()
  }
  if (!token) {
    token = randomBytes(32).toString('hex')
    await writeFile(TOKEN_FILE, token, 'utf8')
  }
  await mkdir(DATA, { recursive: true })
  loadHistory()
}

const maskKey = (k) => (k && String(k).length > 8) ? (String(k).slice(0, 4) + '…' + String(k).slice(-4)) : (k ? '已保存' : '')
// 给界面看用：永远不带明文密钥
function publicCfg() {
  const out = { ...cfg }
  if (out.actionAI && typeof out.actionAI === 'object') {
    out.actionAI = { ...out.actionAI, apiKey: maskKey(out.actionAI.apiKey) }
  }
  return out
}

function cleanChatStyle(s) {
  const o = {}
  if (!s || typeof s !== 'object') return o
  if (Number.isFinite(+s.fontSize)) o.fontSize = Math.max(10, Math.min(40, +s.fontSize))
  if (typeof s.textColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.textColor)) o.textColor = s.textColor
  if (Number.isFinite(+s.panelAlpha)) o.panelAlpha = Math.max(0, Math.min(1, +s.panelAlpha))
  if (Number.isFinite(+s.bgImageAlpha)) o.bgImageAlpha = Math.max(0, Math.min(1, +s.bgImageAlpha))
  if (typeof s.bgMime === 'string' && (s.bgMime === '' || /^image\/(png|jpeg|webp|gif)$/.test(s.bgMime))) o.bgMime = s.bgMime
  if (Number.isFinite(+s.bgVer)) o.bgVer = +s.bgVer
  return o
}

async function saveConfig(patch = {}) {
  // 主进程也会写这份配置（historyBounds / petBounds 等），写前重读磁盘合并，避免互相覆盖
  let disk = {}
  try { disk = JSON.parse(await readFile(CONFIG_FILE, 'utf8')) } catch { }
  const next = { ...cfg, ...disk, ...patch }
  const prevAI = (disk && disk.actionAI) || cfg.actionAI || null
  if (patch && patch.chatStyle && typeof patch.chatStyle === 'object') {
    // 以磁盘上的现有样式为基底合并，只改传进来的那几项（保留 bgMime/bgVer 等）
    const base = (disk && disk.chatStyle) || cfg.chatStyle || {}
    next.chatStyle = { ...base, ...cleanChatStyle(patch.chatStyle) }
  }
  // 界面回传的 actionAI 里 key 是掩码；没填新 key 就沿用磁盘上那把，别把真钥匙覆盖掉
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'actionAI')) {
    if (patch.actionAI === null) next.actionAI = null
    else if (typeof patch.actionAI === 'object') {
      const prev = prevAI || {}
      const incoming = { ...patch.actionAI }
      if (!incoming.apiKey || incoming.apiKey === maskKey(prev.apiKey)) incoming.apiKey = prev.apiKey || ''
      next.actionAI = { ...prev, ...incoming }
    }
  }
  cfg = next
  await writeFile(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8')
  // 样式改动实时推给桌宠气泡和界面
  for (const r of petClients) emit(r, { kind: 'style', chatStyle: cfg.chatStyle })
  for (const r of clients) emit(r, { kind: 'style', chatStyle: cfg.chatStyle })
  return cfg
}

const json = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(obj))
}

// 日志有上限：单文件超过 2MB 就改名为 *.old.log 再写新的，别无限涨
const LOG_MAX = 2 * 1024 * 1024
async function appendCapped(file, text) {
  try {
    await mkdir(dirname(file), { recursive: true })
    const st = await stat(file).catch(() => null)
    if (st && st.size > LOG_MAX) {
      const old = file.replace(/\.log$/, '.old.log')
      // Windows 上 rename 不覆盖已存在的目标，先删掉上一份 old
      await unlink(old).catch(() => { })
      await rename(file, old).catch(() => { })
    }
    await writeFile(file, text + '\n', { flag: 'a' })
  } catch { }
}

async function body(req, limit = 4 * 1024 * 1024) {
  const chunks = []; let size = 0
  for await (const c of req) { size += c.length; if (size > limit) throw new Error('内容过大'); chunks.push(c) }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

function emit(res, payload) {
  const line = 'data: ' + JSON.stringify(payload) + '\n\n'
  try { res.write(line) } catch { }
}

// ---------- 回复 → 表演计划 ----------
function buildPlan(text) {
  const plan = planReply(text, {
    unitChars: cfg.unitChars,
    unitTime: cfg.unitTime / (Number(cfg.speed) > 0 ? Number(cfg.speed) : 1),
    minActionMs: cfg.minActionMs,
    maxActionMs: cfg.maxActionMs,
  })
  // 给每个动作步骤补上情态推断
  for (const s of plan.steps) {
    if (s.kind === 'action') {
      s.emotion = detectEmotion(s.text)
    }
  }
  return plan
}

/** 把动作步骤的描写翻成关键帧：词典 → 鲸语 AI → 都没有就留空走预制 */
/**
 * 填动作帧。allowAI=false 时只查本地词典（毫秒级）。
 * 返回「词典没命中的步骤」，调用方可丢给后台慢慢问 AI。
 */
async function fillActionFrames(plan, allowAI) {
  const acts = plan.steps.filter(s => s.kind === 'action')
  if (!acts.length) return []
  const miss = []
  await Promise.all(acts.map(async (s) => {
    try {
      s.frames = null
      const r = await resolveAction(s.text, s.duration, { allowAI: !!allowAI, aiCfg: cfg.actionAI })
      if (r && ((r.frames && r.frames.length) || r.gesture)) {
        s.frames = r.frames || null
        s.framesDur = r.duration
        s.framesFrom = r.from
        if (r.gesture) s.gesture = r.gesture
      } else {
        miss.push(s)
      }
    } catch (e) { miss.push(s) }
  }))
  return miss
}

async function pushPerformance(text, taskId) {
  const plan = buildPlan(text)
  const acts = plan.steps.filter(s => s.kind === 'action')
  const hasAction = acts.length > 0

  // 原稿 5.2.1.1 / 5.2.1.2：先把动作预备好，再输出语言。
  // 但同时要给人反馈 —— 立刻发「预备中」，别让画面死着。
  if (hasAction) {
    for (const res of petClients) emit(res, { kind: 'preparing', at: Date.now() })
  }

  let miss = []
  if (hasAction) {
    // 先查词典（毫秒级）
    miss = await fillActionFrames(plan, false)
    // 没命中的才去问 AI，并且限时；超时就先演能演的，剩下的后台学
    if (miss.length && cfg.allowAIAction !== false) {
      const capMs = Number(cfg.actionPrepMaxMs) > 0 ? Number(cfg.actionPrepMaxMs) : 2500
      const slow = miss.slice()
      const aiTask = (async () => {
        await Promise.all(slow.map(async (s) => {
          try {
            const r = await resolveAction(s.text, s.duration, { allowAI: true, aiCfg: cfg.actionAI })
            if (r && r.frames && r.frames.length) {
              s.frames = r.frames
              s.framesDur = r.duration
              s.framesFrom = r.from
            }
          } catch (e) { }
        }))
      })()
      await Promise.race([aiTask, new Promise(r => setTimeout(r, capMs))])
    }
  }

  const payload = { kind: 'perform', id: taskId, plan, at: Date.now() }
  for (const res of petClients) emit(res, payload)
  const t = tasks.find(x => x.id === taskId)
  if (t) { t.plan = plan }
  return plan
}

// ---------- 服务 ----------
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x')
    let route
    try { route = decodeURIComponent(url.pathname) } catch { return json(res, 400, { error: '路径不合法' }) }
    const method = req.method

  try {
    // ---- 来源校验：只认本机回环地址上的同源请求 ----
    // 服务只监听 127.0.0.1，但浏览器里的任意网页也能向 127.0.0.1 发请求；
    // 不校验 Host/Origin 就能被 DNS 重绑定 / 跨站请求利用。
    const host = String(req.headers.host || '')
    const allowedHosts = new Set([
      `127.0.0.1:${LISTEN_PORT}`, `localhost:${LISTEN_PORT}`, `[::1]:${LISTEN_PORT}`,
    ])
    if (!allowedHosts.has(host)) return json(res, 403, { error: '非法的 Host' })
    const origin = req.headers.origin
    const allowedOrigins = new Set([`http://127.0.0.1:${LISTEN_PORT}`, `http://localhost:${LISTEN_PORT}`, `http://[::1]:${LISTEN_PORT}`])
    if (origin && !allowedOrigins.has(origin)) return json(res, 403, { error: '不允许跨站来源' })
    const sfs = req.headers['sec-fetch-site']
    if (sfs && sfs !== 'same-origin' && sfs !== 'none') return json(res, 403, { error: '不允许跨站请求' })

    // 鉴权：/v1/* 和 /api/* 都要令牌；取令牌和 ping 等少量只读接口除外。
    // 两条 SSE 流走 ?token= 鉴权（EventSource 不能带 Header）。
    const OPEN = new Set(['/api/token', '/api/ping', '/api/diag', '/api/shot', '/api/pet-flags'])
    if (route === '/api/stream' || route === '/api/pet-stream' || route === '/api/chat-bg') {
      const qt = url.searchParams.get('token') || ''
      const auth = req.headers.authorization || ''
      if (qt !== token && auth !== 'Bearer ' + token) return json(res, 401, { error: '需要本机访问令牌' })
    }
    const isApi = route.startsWith('/v1/') || route.startsWith('/api/')
    if (isApi && !OPEN.has(route) && route !== '/api/stream' && route !== '/api/pet-stream' && route !== '/api/chat-bg') {
      const auth = req.headers.authorization || ''
      if (auth !== 'Bearer ' + token) return json(res, 401, { error: '需要本机访问令牌' })
    }

    // ===== 给 dsh-jingban 插件用 =====
    if (route === '/v1/capabilities') {
      return json(res, 200, {
        version: '0.1',
        commands: ['speak', 'show_message', 'perform', 'animate', 'stop'],
        connectionMode: 'external',
        tts: { configured: false, stream: false, buffered: false, cancelReception: true },
        asr: { configured: false, stream: false },
        chat: { configured: false, stream: false, vision: false },
        memory: { mode: 'external', externalOwner: 'caller' },
        inputs: { poll: '/v1/inputs', event: 'agent_input' },
        sharedMemory: { bindings: '/v1/memory/bindings', context: '/v1/memory/context', sync: '/v1/memory/sync' },
        avatar: {
          kind: 'live2d',
          configured: true,
          expressions: ['neutral', 'happy', 'thinking', 'surprised'],
          actions: {
            channels: ['turn', 'nod', 'tilt', 'lean', 'sway', 'lookX', 'lookY', 'eyeL', 'eyeR', 'smile', 'brow', 'posX', 'posY', 'posZ', 'cheek', 'squintL', 'squintR', 'innerUp'],
            presets: [],
            native: [
              { group: 'Idle', index: 0, name: 'IDLE' },
              { group: 'Hand', index: 0, name: '默认手切举手' },
              { group: 'Hand', index: 1, name: '举手切默认手' },
              { group: 'Point', index: 0, name: '竖手指切出来动画' },
              { group: 'Point', index: 1, name: '竖手指切回默认' },
              { group: 'Grass', index: 0, name: '狗尾草切换出来' },
              { group: 'Grass', index: 1, name: '狗尾草切回默认手' },
            ],
            modelVersion: 'whale-1',
          },
        },
        clients: petClients.size,
        players: petClients.size,
      })
    }

    if (route === '/v1/inputs') {
      pollCounter++; lastPollAt = Date.now()
      const afterRaw = url.searchParams.get('after')
      const after = Number(afterRaw || 0)
      lastAfter = afterRaw
      // 只返回 cursor 大于 after 的消息；不 splice，让插件靠 cursor 消费
      const items = inbox.filter(x => (x.cursor || 0) > after)
      const last = items.length ? items[items.length - 1].cursor : after
      return json(res, 200, {
        inputs: items, cursor: last, connectionMode: 'external',
        generation, instanceId: INSTANCE_ID, truncated: false,
      })
    }

    if (route === '/v1/poll-stats') { return json(res, 200, { pollCounter, lastPollAt, lastAfter, sinceMs: lastPollAt ? (Date.now() - lastPollAt) : -1 }) }

    if (route === '/v1/agent-status' && method === 'GET') {
  return json(res, 200, { status: 'idle', connected: true, sessionId: cfg.sessionId || null, activity: 'idle' })
}

if (route === '/v1/agent-status' && method === 'POST') {
      const b = await body(req)
      return json(res, 200, { ok: true, sessionId: b.sessionId, available: !!b.available })
    }

    if (route === '/v1/memory/bindings') {
      return json(res, 200, {
        connectionMode: 'external',
        generation,
        bindings: [
      { sessionId: MAIN_SESSION, main: true, title: '鲲chat · 主对话' },
      { sessionId: cfg.sessionId, main: false, title: '鲲chat · 桌宠专用' },
    ].filter((v, i, a) => v.sessionId && a.findIndex(x => x.sessionId === v.sessionId) === i),
        requests: [],
      })
    }

    if (route === '/v1/memory/bindings/request' && method === 'POST') {
      return json(res, 200, { id: randomUUID(), status: 'accepted' })
    }

    if (route === '/v1/memory/context' && method === 'POST') {
      const b = await body(req)
      return json(res, 200, {
        bound: b.sessionId === cfg.sessionId,
        notes: [], summary: '', facts: [], messages: [],
      })
    }

    if (route === '/v1/memory/sync' && method === 'POST') {
      const b = await body(req)
      // 插件期待 replies 数组：把本批里的 assistant 消息回传，它就会拿去 speak
      const msgs = Array.isArray(b.messages) ? b.messages : []
      const replies = []
      for (const m of msgs) {
        if (!m || !m.text || !String(m.text).trim()) continue
        if (m.role === 'assistant') {
          const rid = m.id || randomUUID()
          replies.push({ id: rid, text: String(m.text).slice(0, 8000) })
          addHistory('assistant', m.text, rid)
        } else if (m.role === 'user') {
          addHistory('user', m.text, m.id || null)
        }
      }
      return json(res, 200, { ok: true, replies })
    }

    if (route === '/api/actionai-test' && method === 'POST') {
    // 界面上那个「测试」按钮：先看通不通，再真的编一条
    const b = await body(req)
    const sample = String(b.text || '歪着头，把杯子往前推了推').slice(0, 120)
    const probe = await probeAI(cfg.actionAI)
    if (!probe.ok) return json(res, 200, { ok: false, stage: 'connect', detail: probe.detail })
    const t0 = Date.now()
    const made = await composeByAI(sample, 2400, cfg.actionAI)
    const ms = Date.now() - t0
    if (!made || !made.frames || !made.frames.length) {
      return json(res, 200, { ok: false, stage: 'compose', detail: '接口通了，但回来的东西不合格（帧数不够 / 参数越界 / 格式不对）', ms })
    }
    const ps = new Set()
    for (const f of made.frames) for (const k of Object.keys(f.values)) ps.add(k)
    return json(res, 200, {
      ok: true, stage: 'done', ms,
      frames: made.frames.length, params: [...ps],
      sample, duration: made.duration,
    })
  }

  if (route === '/v1/state') {
      return json(res, 200, { capabilities: { version: '0.1' }, tasks, speechBusy: false })
    }

    if (route === '/v1/commands' && method === 'POST') {
      const b = await body(req)
      const id = b.requestId || randomUUID()
      const task = { id, command: b.command, status: 'queued', createdAt: Date.now(), payload: {} }

      if (b.command === 'stop') {
        for (const r of petClients) emit(r, { kind: 'stop', at: Date.now() })
        tasks.unshift(task); task.status = 'completed'
        return json(res, 200, { stopped: true })
      }

      if (b.command === 'speak' || b.command === 'show_message') {
        const text = String(b.text || '').trim()
        if (!text) return json(res, 400, { error: '文本为空' })
        task.payload = { text }
        task.status = 'completed'
        tasks.unshift(task); if (tasks.length > 30) tasks.pop()
        addHistory('assistant', text, id)
        pushPerformance(text, id).catch(() => {})
        return json(res, 200, task)
      }

      if (b.command === 'animate') {
        task.payload = { action: b.action }
        for (const r of petClients) emit(r, { kind: 'animate', action: b.action, duration: b.duration, at: Date.now() })
        task.status = 'completed'
        tasks.unshift(task)
        return json(res, 200, task)
      }

      if (b.command === 'perform') {
        for (const r of petClients) emit(r, { kind: 'face', expression: b.expression, at: Date.now() })
        task.status = 'completed'
        tasks.unshift(task)
        return json(res, 200, task)
      }

      return json(res, 400, { error: '不支持的命令' })
    }

    // ===== 给界面用 =====
    if (route === '/api/token') {
      // 只给本机窗口取令牌用（服务只监听 127.0.0.1）
      return json(res, 200, { token })
    }
    if (route === '/api/agent-input' && method === 'POST') {
      const b = await body(req)
      const text = String(b.text || '').trim()
      if (!text) return json(res, 400, { error: '文本为空' })
      const item = { id: ++seq, generation, text, at: Date.now() }
      item.cursor = ++inboxCursor
  inbox.push(item)
      if (inbox.length > 10) inbox.shift()
      for (const r of clients) emit(r, { kind: 'agent_input', item })
      addHistory('user', text)
      return json(res, 200, item)
    }
    if (route === '/api/history') {
      if (method === 'GET') {
        const limit = Math.max(1, Math.min(HISTORY_MAX, Number(url.searchParams.get('limit')) || HISTORY_MAX))
        return json(res, 200, { items: history.slice(-limit), total: history.length })
      }
      if (method === 'DELETE') {
        history = []
        writeFile(HISTORY_FILE, '[]', 'utf8').catch(() => { })
        for (const r of clients) emit(r, { kind: 'history-clear' })
        return json(res, 200, { ok: true })
      }
      return json(res, 405, { error: '不支持的方法' })
    }

    if (route === '/api/pet-flags') {   // 桌宠页用：只读，不需要令牌
      return json(res, 200, { physics: cfg.physics === true, speed: cfg.speed, framing: cfg.framing, zoom: cfg.zoom, mouthSlow: cfg.mouthSlow, chatStyle: cfg.chatStyle || null })
    }

    // 聊天历史的背景图：存在 .data/chat-bg.<ext>，由 /api/chat-bg 读写
    if (route === '/api/chat-bg') {
      const bg = join(DATA, 'chat-bg.bin')
      const st = cfg.chatStyle || {}
      if (method === 'GET') {
        let buf
        try { buf = await readFile(bg) } catch { res.writeHead(404); return res.end('no bg') }
        res.writeHead(200, { 'Content-Type': st.bgMime || 'image/png', 'Cache-Control': 'no-cache' })
        return res.end(buf)
      }
      if (method === 'POST') {
        const b = await body(req, 12 * 1024 * 1024)
        const mime = String(b.mime || '')
        if (!/^image\/(png|jpeg|webp|gif)$/.test(mime)) return json(res, 400, { error: '只接受 png/jpeg/webp/gif 图片' })
        const raw = String(b.data || '').replace(/^data:[^;]+;base64,/, '')
        const buf = Buffer.from(raw, 'base64')
        if (!buf.length) return json(res, 400, { error: '空图片' })
        await mkdir(DATA, { recursive: true })
        await writeFile(bg, buf)
        await saveConfig({ chatStyle: { bgMime: mime, bgVer: Date.now() } })
        return json(res, 200, { ok: true, bytes: buf.length })
      }
      if (method === 'DELETE') {
        try { await unlink(bg) } catch { }
        await saveConfig({ chatStyle: { bgMime: '', bgVer: Date.now() } })
        return json(res, 200, { ok: true })
      }
      return json(res, 405, { error: '不支持的方法' })
    }

    if (route === '/api/config') {
      if (method === 'GET') return json(res, 200, publicCfg())
      const b = await body(req)
      return json(res, 200, publicCfg(await saveConfig(b)))
    }

    if (route === '/api/stream' && method === 'GET') {   // 界面订阅
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
      res.write('retry: 2000\n\n')
      clients.add(res)
      const keep = setInterval(() => { try { res.write(': ping\n\n') } catch { } }, 20000)
      req.on('close', () => { clearInterval(keep); clients.delete(res) })
      return
    }

    if (route === '/api/pet-stream' && method === 'GET') { // 桌宠订阅
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
      res.write('retry: 2000\n\n')
      petClients.add(res)
      const keep = setInterval(() => { try { res.write(': ping\n\n') } catch { } }, 20000)
      req.on('close', () => { clearInterval(keep); petClients.delete(res) })
      return
    }

    if (route === '/api/reload-dict' && method === 'POST') {   // 动作库改完，让 server 重读词典
      loadDict()
      return json(res, 200, { ok: true, entries: dictSize() })
    }

    if (route === '/api/say' && method === 'POST') {   // 直接让桌宠说（测试用）
      const b = await body(req)
      const t = String(b.text || '').trim()
      if (t) addHistory('assistant', t)
      const plan = await pushPerformance(t, randomUUID())
      return json(res, 200, plan)
    }

    if (route === '/api/diag' && method === 'POST') {
      const b = await body(req)
      await appendCapped(join(ROOT, 'logs', 'pet-diag.log'), new Date().toISOString() + ' ' + JSON.stringify(b))
      return json(res, 200, { ok: true })
    }

    if (route === '/api/shot' && method === 'POST') {
      const b = await body(req, 8 * 1024 * 1024)
      try {
        await mkdir(join(ROOT, 'logs'), { recursive: true })
        const raw = String(b.data || '').replace(/^data:image\/png;base64,/, '')
        await writeFile(join(ROOT, 'logs', 'petshot.png'), Buffer.from(raw, 'base64'))
        await writeFile(join(ROOT, 'logs', 'petshot.json'), JSON.stringify({ x: b.x, y: b.y, sx: b.sx, w: b.w, h: b.h, iw: b.iw, ih: b.ih, an: b.an, pv: b.pv }), 'utf8')
      } catch { }
      return json(res, 200, { ok: true })
    }

    if (route === '/api/ping') {
      return json(res, 200, { ok: true, nonce: SERVER_NONCE, petClients: petClients.size, uiClients: clients.size })
    }

    // ===== 静态 =====
    // 原来把 ROOT 下任何文件都当静态资源读，.data/config.json（含 API key）、
    // .data/integration-token、logs/ 全部无鉴权可取。改成白名单：只放行
    // web/、model/ 两个目录和根目录的 ./ 首页；其余一律 403。
    let p = route === '/' ? '/web/index.html' : route
    if (p === '/pet' || p === '/pet/') p = '/web/pet.html'
    const rel = normalize(p).replace(/\\/g, '/').replace(/^(\.\.(\/|\\|$))+/, '')
    const allowedPrefixes = ['/web/', '/model/']
    const allowed = allowedPrefixes.some(pre => rel.startsWith(pre))
    if (!allowed) { res.writeHead(403); return res.end('forbidden') }
    const full = normalize(join(ROOT, rel))
    // 双保险：解析后必须仍在 ROOT 内
    if (full !== ROOT && !full.startsWith(ROOT + sep)) { res.writeHead(403); return res.end('forbidden') }
    // 再禁一层敏感后缀（防止有人往 web/ 里放东西）
    const ext = extname(full).toLowerCase()
    if (ext === '.cjs' || ext === '.mjs' || ext === '.log' || ext === '.bak') { res.writeHead(403); return res.end('forbidden') }
    const buf = await readFile(full)
    res.writeHead(200, {
      'Content-Type': MIME[extname(full).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    res.end(buf)
  } catch (e) {
    if (String(e.message).includes('ENOENT')) { res.writeHead(404); return res.end('404') }
    json(res, 400, { error: e.message })
  }
  } catch (e) {
    // URL 构造失败等最外层错误：返回 400，别把异常抛成未处理的 rejection
    if (!res.headersSent) { try { json(res, 400, { error: String(e && e.message || e) }) } catch { } }
    else { try { res.end() } catch { } }
  }
})

await loadState()
LISTEN_PORT = Number(cfg.port) || 61952
server.listen(cfg.port, '127.0.0.1', () => {
  console.log('鲲chat 服务已就绪：http://127.0.0.1:' + cfg.port)
  console.log('令牌文件：' + TOKEN_FILE)
})
