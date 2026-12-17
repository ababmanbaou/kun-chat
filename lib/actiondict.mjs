// 动作词典：把「动作描写」翻成关键帧
// 三层：本地词典 → 鲸语 AI 生成 → 预制情态
// 字典命中就走本地，没命中才问 AI，AI 生成的自动落回来
import fs from 'node:fs'
import { matchByMeaning, composeFrames } from './gesture.mjs'
import { composeByAI } from './compose-ai.mjs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const DICT_FILE = path.join(ROOT, 'web', 'actions-dict.json')
// 外部动作服务是可选的，本程序默认独立运行。
// 想开：设环境变量 JINGYU_ENABLED=1，再给 JINGYU_URL。
const JINGYU_ENABLED = process.env.JINGYU_ENABLED === '1'
const JINGYU = process.env.JINGYU_URL || 'http://127.0.0.1:61942'

let dict = { version: 1, entries: [] }
let dirty = false

export function loadDict() {
  try {
    const raw = fs.readFileSync(DICT_FILE, 'utf8')
    const j = JSON.parse(raw)
    if (j && Array.isArray(j.entries)) dict = j
  } catch (e) { /* 文件不存在就用空字典 */ }
  return dict
}

/**
 * 追加/替换一条（读-改-写，每次都从磁盘重读）。
 * 以前这里直接写内存里那份 dict，那是启动时的旧副本，
 * 会把用户在编辑器里保存的东西整份覆盖掉——丢过「大害羞」「揉着奶子」「基准_高挥手」。
 */
export function appendEntry(entry) {
  let cur = { version: 1, entries: [] }
  try {
    const raw = fs.readFileSync(DICT_FILE, 'utf8')
    const j = JSON.parse(raw)
    if (j && Array.isArray(j.entries)) cur = j
  } catch (e) { }
  if (!Array.isArray(cur.entries)) cur.entries = []
  const key = (entry.keywords || [''])[0]
  cur.entries = cur.entries.filter(e => !(e.keywords || []).includes(key))
  cur.entries.push(entry)
  fs.writeFileSync(DICT_FILE, JSON.stringify(cur, null, 2), 'utf8')
  dict = cur
  dirty = false
  return true
}

export function dictSize() { return dict.entries.length }

/** 在词典里按关键词找 */
export function lookupDict(text) {
  const t = String(text || '')
  if (!t) return null
  let best = null
  let bestLen = 0
  for (const e of dict.entries) {
    for (const kw of (e.keywords || [])) {
      if (kw && t.includes(kw) && kw.length > bestLen) {
        best = e
        bestLen = kw.length
      }
    }
  }
  return best
}

/** 把鲸语 plan 转成本程序的 frames（一个动作 → 一条轨迹） */
export function convertJingyuPlan(plan, durationMs) {
  const frames = []
  const acts = (plan && plan.actions) || []
  const durSec = (durationMs || 2000) / 1000

  const push = (time, values) => {
    const t = Math.max(0, Math.min(durSec, time))
    let f = frames.find(x => Math.abs(x.time - t) < 0.001)
    if (!f) { f = { time: t, values: {} }; frames.push(f) }
    Object.assign(f.values, values)
  }

  // 轨迹类：直接搬
  for (const a of acts) {
    if (a.kind === 'trajectory' && Array.isArray(a.frames)) {
      for (const fr of a.frames) {
        const vals = {}
        for (const [k, v] of Object.entries(fr.values || {})) {
          if (typeof v === 'number') vals[k] = v
        }
        push((a.at || 0) + fr.time, vals)
      }
    }
    // 微笑：嘴角 + 眼笑
    if (a.kind === 'smile') {
      const s = Math.max(0, Math.min(1, a.strength ?? 0.6))
      push(a.at || 0, { ParamMouthForm: s, EyeSmile: s * 0.5 })
      push((a.at || 0) + (a.duration || 2), { ParamMouthForm: 0, EyeSmile: 0 })
    }
    // 点头：上下两下
    if (a.kind === 'nod') {
      const n = Math.max(1, Math.min(4, a.count || 1))
      const st = Math.max(0.2, Math.min(1, a.strength ?? 0.5))
      const span = (a.duration || 1.2) / n
      for (let i = 0; i < n; i++) {
        const base = (a.at || 0) + i * span
        push(base, { ParamAngleY: 0 })
        push(base + span * 0.35, { ParamAngleY: -14 * st })
        push(base + span * 0.75, { ParamAngleY: 3 * st })
      }
      push((a.at || 0) + (a.duration || 1.2), { ParamAngleY: 0 })
    }
    // 摇头
    if (a.kind === 'shake_head') {
      const n = Math.max(1, Math.min(4, a.count || 1))
      const st = Math.max(0.2, Math.min(1, a.strength ?? 0.5))
      const span = (a.duration || 1.2) / n
      for (let i = 0; i < n; i++) {
        const base = (a.at || 0) + i * span
        push(base + span * 0.25, { ParamAngleX: 12 * st })
        push(base + span * 0.75, { ParamAngleX: -12 * st })
      }
      push((a.at || 0) + (a.duration || 1.2), { ParamAngleX: 0 })
    }
    // 视线
    if (a.kind === 'look') {
      const d = a.direction || 'center'
      const st = Math.max(0.2, Math.min(1, a.strength ?? 0.6))
      const map = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1], center: [0, 0] }
      const [ex, ey] = map[d] || [0, 0]
      push(a.at || 0, { ParamEyeBallX: ex * st, ParamEyeBallY: ey * st })
      push((a.at || 0) + (a.duration || 1), { ParamEyeBallX: 0, ParamEyeBallY: 0 })
    }
    // 侧倾
    if (a.kind === 'tilt') {
      const sign = a.direction === 'right' ? 1 : -1
      const st = Math.max(0.2, Math.min(1, a.strength ?? 0.5))
      push(a.at || 0, { ParamAngleZ: 0 })
      push((a.at || 0) + 0.3, { ParamAngleZ: 12 * st * sign })
      push((a.at || 0) + (a.duration || 1.2), { ParamAngleZ: 0 })
    }
  }

  if (!frames.length) return null
  frames.sort((a, b) => a.time - b.time)
  // 首尾补零，保证回正
  if (frames[0].time > 0.001) frames.unshift({ time: 0, values: {} })
  const lastT = frames[frames.length - 1].time
  if (lastT < durSec - 0.05) frames.push({ time: durSec, values: {} })
  return { duration: durSec, frames }
}

/** 问鲸语要一个动作计划。成功返回 {duration, frames}，失败返回 null */
export async function askJingyu(prompt, durationMs, timeoutMs = 8000) {
  if (!JINGYU_ENABLED) return null        // 没开就立刻返回，一个字符都不阻塞
  const started = Date.now()
  try {
    const ac = new AbortController()
    const timer = setTimeout(() => { try { ac.abort() } catch { } }, 3000)
    let r
    try {
      r = await fetch(JINGYU + '/api/planner/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: String(prompt).slice(0, 300), backend: 'web' }),
        signal: ac.signal,
      })
    } finally { clearTimeout(timer) }
    if (!r.ok) return null
    const job = await r.json()
    const id = job && job.id
    if (!id) return null
    // 轮询
    while (Date.now() - started < timeoutMs) {
      await new Promise(res => setTimeout(res, 700))
      const s = await fetch(JINGYU + '/api/planner/state')
      if (!s.ok) continue
      const st = await s.json()
      const t = (st.tasks || []).find(x => x.id === id)
      if (!t) continue
      if (t.status === 'error' || t.status === 'failed') return null
      if (t.plan) {
        const conv = convertJingyuPlan(t.plan, durationMs)
        if (conv) return conv
        return null
      }
      if (t.status === 'done' || t.status === 'completed') return null
    }
  } catch (e) { }
  return null
}

/** 主入口：描写 → 帧。命中词典 / 问 AI / 都没有就 null */
export async function resolveAction(text, durationMs, opts = {}) {
  const raw = String(text || '').trim()
  const bare = raw.replace(/[\s，、；;,。！？!?]/g, '')
  const hit = lookupDict(raw)

  // 短句（<=6 字）优先用词典：手调的东西比合成的干净
  if (hit && bare.length <= 6 && Array.isArray(hit.frames) && hit.frames.length) {
    return useEntry(hit, durationMs, 'dict')
  }

  // 长句先合成：一句话里往往有好几个动作，词典只会挑一个，剩下的全丢
  try {
    const made = composeFrames(raw, durationMs)
    if (made && made.frames && made.frames.length) {
      return { duration: made.duration, frames: made.frames, gesture: null, from: 'compose' }
    }
  } catch (e) { }

  // 合成不出来，退回词典
  if (hit && Array.isArray(hit.frames) && hit.frames.length) {
    return useEntry(hit, durationMs, 'dict')
  }

  // 再退回同义词
  const alias = matchByMeaning(raw)
  if (alias) {
    const base = dict.entries.find(e => (e.keywords || []).includes(alias))
    if (base && Array.isArray(base.frames) && base.frames.length) {
      return useEntry(base, durationMs, 'alias:' + alias)
    }
  }

  // 规则合成不出来 → 让模型现编（要配了 actionAI 才算开，且调用方没关 AI）
  // 第一轮（纯本地、allowAI=false）绝不外发：以前这里只查 opts.aiCfg，
  // 结果未命中词典时动作描写照样 POST 到了 baseUrl，即使界面写着“未启用”。
  if (opts.allowAI !== false && opts.aiCfg) {
    const made = await composeByAI(raw, durationMs, opts.aiCfg)
    if (made && made.frames && made.frames.length) {
      // 编出来就落库，同一句下次不用再问
      try {
        appendEntry({
          keywords: [raw.slice(0, 24)],
          prompt: raw.slice(0, 120),
          duration: made.duration,
          frames: made.frames,
          source: 'ai',
          createdAt: new Date().toISOString(),
        })
      } catch (e) { }
      return { duration: made.duration, frames: made.frames, gesture: null, from: 'ai' }
    }
  }

  // 最后才是外部服务（鲸语那条，默认关着）
  if (opts.allowAI === false) return null
  const made2 = await askJingyu(raw, durationMs)
  if (made2) return { ...made2, from: 'jingyu' }
  return null
}

/** 把一条库内动作按时长伸缩后返回 */
function useEntry(entry, durationMs, from) {
  const srcDur = entry.duration || entry.frames[entry.frames.length - 1].time || 1
  const scale = (durationMs / 1000) / srcDur
  const frames = entry.frames.map(f => ({
    time: +(f.time * scale).toFixed(3),
    values: f.values || {},
  }))
  return { duration: durationMs / 1000, frames, gesture: entry.gesture || null, from, keywords: entry.keywords }
}

export function getDict() { return dict }
