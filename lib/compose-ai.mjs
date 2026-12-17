// AI 动作合成：规则表覆盖不到的描写，交给模型现编。
//
// 为什么要它：「事后」那 250 帧是 AI 一根曲线一根曲线写出来的，证明模型能干这个活。
// 规则表只能覆盖我事先想到的说法，剩下的一律呆站着。
//
// 三条硬约束（不给模型留发挥空间）：
//   1. 只能用给定的参数名和范围，别的不许编
//   2. 脸先起来、最后收；身体慢半拍
//   3. 首尾回本位，时长跟给定的一致
//
// 配置放在 .data/config.json 的 actionAI 里：
//   { "baseUrl": "https://api.deepseek.com", "apiKey": "sk-...", "model": "deepseek-chat" }
// 没配就返回 null，交给规则合成。

const ALLOWED = {
  ParamAngleX: [-30, 30], ParamAngleY: [-30, 30], ParamAngleZ: [-20, 20],
  ParamBodyAngleX: [-10, 10], ParamBodyAngleY: [-10, 10], ParamBodyAngleZ: [-10, 10],
  ParamEyeBallX: [-1, 1], ParamEyeBallY: [-1, 1],
  ParamEyeLOpen: [0, 2], ParamEyeROpen: [0, 2],
  ParamBrowLY: [-1, 1], ParamBrowRY: [-1, 1], BrowInnerUp: [0, 1],
  ParamMouthForm: [-1, 1], ParamMouthOpenY: [0, 1], EyeSmile: [0, 1],
  MouthSmile_L: [0, 1], MouthSmile_R: [0, 1], key7: [-1, 1], CheeckPuff: [0, 1],
  PositionX: [-30, 30], PositionY: [-30, 30], PositionZ: [-30, 30],
  LeanInput: [-1, 1],
}
const HOME = { ParamEyeLOpen: 1, ParamEyeROpen: 1 }

const SYSTEM = `你在给一个 Live2D 模型写动作关键帧。
只输出 JSON，不要解释。

【能用的参数】（只能用这些，别的一个都不许出现）
ParamAngleX/Y/Z       头 左右/上下/歪  ±30/±30/±20（Y 负=低头，Z 正=往右歪）
ParamBodyAngleX/Y/Z   身体 前后/上下/歪  ±10
ParamEyeBallX/Y       眼珠            ±1（Y 负=看下）
ParamEyeLOpen/ROpen   眼皮            0~2（1=正常，0=闭，1.5=睁大）
ParamBrowLY/RY        眉              ±1（负=压下来，正=扬起）
BrowInnerUp           眉心上挑         0~1
ParamMouthForm        嘴形            ±1（正=笑，负=撇嘴）
ParamMouthOpenY       张嘴            0~1
EyeSmile              笑眼            0~1
MouthSmile_L/R        嘴角左右         0~1
key7                  脸红            -1~1
CheeckPuff            鼓腮            0~1
PositionX/Y/Z         整体位移        ±30
LeanInput             前倾后仰        -1(凑近) ~ 1(后退)

【规矩】
- 眼皮的本位是 1，其余参数本位是 0。第一帧和最后一帧必须全部回到本位。
- 表情先起来（0.1 秒内），头其次，身体最后；收尾时表情最后松。
- 一只手够不到脸、手掌朝向、迈腿：这些做不到，别写。
- 尾巴不能直接写，靠身体摆动带出来。
- 帧数控制在 12~40 帧之间，时间戳从 0 到最后，递增。

【输出格式】
{"frames":[{"time":0,"values":{...}},{"time":0.4,"values":{...}}]}`

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v }
const homeOf = (p) => (p in HOME ? HOME[p] : 0)

/** 校验 + 归一，不合格就返回 null */
function validate(raw, durationSec) {
  let obj = raw
  if (typeof raw === 'string') {
    const m = raw.match(/\{[\s\S]*\}/)
    if (!m) return null
    try { obj = JSON.parse(m[0]) } catch { return null }
  }
  const list = Array.isArray(obj) ? obj : obj && obj.frames
  if (!Array.isArray(list) || list.length < 3) return null

  const frames = list
    .filter((f) => f && typeof f.time === 'number' && f.values && typeof f.values === 'object')
    .map((f) => ({ time: Math.max(0, Math.min(durationSec, f.time)), values: { ...f.values } }))
  if (frames.length < 3) return null
  frames.sort((a, b) => a.time - b.time)

  // 只留合法参数，并夹到范围内
  const used = new Set()
  for (const f of frames) {
    for (const k of Object.keys(f.values)) {
      if (!(k in ALLOWED)) { delete f.values[k]; continue }
      used.add(k)
    }
  }
  if (!used.size) return null
  for (const f of frames) {
    for (const p of used) {
      const v = typeof f.values[p] === 'number' ? f.values[p] : homeOf(p)
      f.values[p] = +clamp(v, ALLOWED[p][0], ALLOWED[p][1]).toFixed(3)
    }
  }
  // 首尾回本位
  for (const p of used) {
    frames[0].values[p] = homeOf(p)
    frames[frames.length - 1].values[p] = homeOf(p)
  }
  return { duration: durationSec, frames }
}

/**
 * 让模型编一条动作。
 * @param {string} text （）里的原文
 * @param {number} durationMs 时长（跟着后面那段话走）
 * @param {object} cfg actionAI 配置
 * @returns {Promise<{duration:number,frames:Array}|null>}
 */
export async function composeByAI(text, durationMs, cfg) {
  const ai = cfg || {}
  if (!ai.baseUrl || !ai.apiKey || !ai.model) return null
  const durationSec = Math.max(0.6, Math.min(8, (Number(durationMs) || 1500) / 1000))

  const ac = new AbortController()
  const timer = setTimeout(() => { try { ac.abort() } catch { } }, 20000)
  try {
    const r = await fetch(String(ai.baseUrl).replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ai.apiKey },
      body: JSON.stringify({
        model: ai.model,
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: '动作描写：' + String(text).slice(0, 200) + '\n这段要演 ' + durationSec.toFixed(2) + ' 秒。' },
        ],
      }),
      signal: ac.signal,
    })
    if (!r.ok) return null
    const j = await r.json()
    const content = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content
    if (!content) return null
    const ok = validate(content, durationSec)
    return ok
  } catch (e) {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 连通性探针：只问一句「你是谁能回就行」，专门用来在界面上告诉用户
 * 钥匙对不对、地址通不通。返回 {ok, status, detail}，不抛异常。
 */
export async function probeAI(cfg) {
  const ai = cfg || {}
  if (!ai.baseUrl) return { ok: false, detail: '没填接口地址' }
  if (!ai.apiKey) return { ok: false, detail: '没填密钥' }
  if (String(ai.apiKey).length > 200) return { ok: false, detail: '密钥栏里像是贴了一大段文本（' + String(ai.apiKey).length + ' 个字符），不是 key' }
  if (!ai.model) return { ok: false, detail: '没填模型名' }
  const ac = new AbortController()
  const timer = setTimeout(() => { try { ac.abort() } catch { } }, 15000)
  try {
    const r = await fetch(String(ai.baseUrl).replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ai.apiKey },
      body: JSON.stringify({ model: ai.model, max_tokens: 4, messages: [{ role: 'user', content: '回一个字：好' }] }),
      signal: ac.signal,
    })
    if (r.ok) return { ok: true, status: r.status, detail: '接口通了' }
    let t = ''
    try { t = (await r.text()).slice(0, 300) } catch { }
    if (r.status === 401) return { ok: false, status: 401, detail: '密钥被拒（401）—— 这把不是有效的 key' }
    if (r.status === 402) return { ok: false, status: 402, detail: '余额不足（402）' }
    if (r.status === 404) return { ok: false, status: 404, detail: '地址或模型名不对（404）：' + t }
    return { ok: false, status: r.status, detail: '接口报错 ' + r.status + '：' + t }
  } catch (e) {
    return { ok: false, detail: '连不上：' + (e && e.message ? e.message : String(e)) }
  } finally { clearTimeout(timer) }
}
