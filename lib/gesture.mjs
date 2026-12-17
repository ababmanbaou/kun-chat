// 动作合成器：把（）里的一句话，直接算成一串帧。
//
// 为什么要它：词典只能覆盖写过的说法。阿言要的是「动作全由我做」——
// 词典里没有的描写，也得出得来动作，而不是退回按情绪瞎猜。
//
// 三个原则（来自 动作教科书.md 和今天的手调实测）：
//   1. 幅度照他手调的值来，不自己发明（点头 −13、叹气 −16、歪头 +14…）
//   2. 脸先到（0.05s 内起来），身体慢半拍，尾巴靠 physics 带走
//   3. 分句各自成一拍，最后一拍回到 0；脸最后收
//
// 造不出来的东西不要假装能造：手够不到脸、手掌朝向、迈腿——这些直接不出参数。

/** 每个原子动作 = 参数 → 峰值。数值全部取自他手调的库内动作。 */
const ATOMS = {
  nod:        { ParamAngleY: -13 },
  nodLight:   { ParamAngleY: -7 },
  shake:      { ParamAngleX: 14 },
  tilt:       { ParamAngleZ: 14, ParamAngleX: 4 },
  tiltLeft:   { ParamAngleZ: -14, ParamAngleX: -4 },
  lower:      { ParamAngleY: -16, ParamBrowLY: -0.7, ParamBrowRY: -0.7, ParamMouthForm: -0.5 },
  raise:      { ParamAngleY: 8, ParamEyeLOpen: 0.15, ParamEyeROpen: 0.15 },
  shy:        { ParamAngleY: -13, ParamAngleZ: -8, key7: 1, ParamEyeBallY: -0.3, ParamMouthForm: -0.45 },
  blush:      { key7: 1 },
  blushSmall: { key7: 0.6 },
  surprise:   { ParamBrowLY: 1, ParamBrowRY: 1, BrowInnerUp: 0.9, ParamEyeLOpen: 0.5, ParamEyeROpen: 0.5, ParamMouthOpenY: 0.75, ParamMouthForm: -0.3 },
  angry:      { ParamBrowLY: -0.8, ParamBrowRY: -0.8, ParamMouthForm: -0.6, CheeckPuff: 0.8 },
  happy:      { EyeSmile: 0.6, ParamMouthForm: 0.85, MouthSmile_L: 0.7, MouthSmile_R: 0.7, ParamAngleZ: 8 },
  blank:      { ParamBrowLY: -0.5, ParamBrowRY: -0.5, ParamEyeBallY: 1 },
  leanIn:     { LeanInput: -1, PositionZ: 6 },
  leanBack:   { LeanInput: 1, PositionZ: -3 },
  rise:       { PositionY: 6, ParamAngleY: 4 },
  bright:     { ParamEyeLOpen: 0.25, ParamEyeROpen: 0.25, EyeSmile: 0.35, ParamBrowLY: 0.3, ParamBrowRY: 0.3 },
  daze:       { ParamEyeLOpen: -0.2, ParamEyeROpen: -0.2, ParamBrowLY: -0.2, ParamBrowRY: -0.2 },
  lookAside:  { ParamEyeBallX: 0.9 },
  tailFlick:  { ParamBodyAngleZ: 10 },
  tailDroop:  { ParamBodyAngleY: -3, ParamAngleY: -6 },
  puff:       { CheeckPuff: 0.8 },
}

/** 分句 → 原子动作。顺序即优先级，前面命中就吃掉这一段。 */
const CLAUSE_RULES = [
  [/迷糊|迷蒙|睡眼|惺忪/, ['daze']],
  [/亮.{0,4}起来|眼神亮|眼睛一亮|来了精神|提起.{0,2}精神/, ['bright']],
  [/翻.{0,2}白眼/, ['blank']],
  [/白眼|无语|说不出话|沉默|不吭声/, ['blank']],
  [/愣|惊|吓|一震|一颤/, ['surprise']],
  [/炸毛|生气|凶|瞪|皱.{0,2}眉/, ['angry']],
  // 只脸红、不低头：耳朵有点热 / 脸发烫 / 红了红脸
  [/(耳朵|耳根|耳尖).{0,3}(热|红|烫)|(脸|脸颊|面颊).{0,3}(发烫|发热|红了|热)|红.{0,1}了?脸/, ['blush']],
  [/微微.{0,3}(脸红|发烫)/, ['blushSmall']],
  [/脸红|羞|窘|不好意思|害臊/, ['shy']],
  [/哼了一声|哼一声|没好气/, ['tilt', 'angry']],
  [/嘴角|笑|勾.{0,2}起来|弯.{0,2}眼/, ['happy']],
  [/点头|颔首|点了?了?下?头/, ['nod']],
  [/摇头|别过脸|撇开脸|扭开|不.{0,2}看你/, ['shake']],
  [/歪.{0,2}头|侧.{0,2}头|偏了偏|偏过/, ['tilt']],
  [/低.{0,2}头|垂.{0,2}头|垂.{0,2}眼|耷拉|埋进/, ['lower']],
  [/叹.{0,2}气|泄气|无奈|长长.{0,2}地?出了?口气/, ['lower']],
  [/抬.{0,2}头|抬.{0,2}眼|仰起|仰.{0,2}头/, ['raise']],
  [/撑起|直起身|坐直|挺直/, ['rise']],
  [/靠|瘫|仰过去|松下来|往椅背/, ['leanBack']],
  [/凑近|靠近|贴近|探.{0,2}头/, ['leanIn']],
  [/后退|退开|往.{0,2}后|缩回|躲开/, ['leanBack']],
  [/尾巴.{0,4}(扫|拍|甩|抽|敲)/, ['tailFlick']],
  [/尾巴.{0,6}(垂|松|搭|放下来|软|收起)/, ['tailDroop']],
  [/打量|扫了一眼|看了看/, ['lookAside']],
  [/鼓.{0,2}腮|气鼓鼓/, ['puff']],
]

/** 参数范围：叠加多个动作会累加出界，必须夹紧（范围取自模型实测） */
const RANGE = {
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
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

/** 本位不是 0 的参数：叠加要以本位为基数，否则「写 0」= 闭眼 */
const HOME = { ParamEyeLOpen: 1, ParamEyeROpen: 1 }
const homeOf = (p) => (p in HOME ? HOME[p] : 0)

/** 说完就散的小众词，先别让它抢镜 */
const IGNORE = /语气|口吻|表情|神情|样子|声音/

/** 平滑阶跃 */
function smooth(a, b, t) {
  if (b <= a) return t >= b ? 1 : 0
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

/** 一个原子动作在 [t0,t1] 里的包络：起 → 保持 → 落。落得比起慢一点，才不像抽筋。 */
function bump(t, t0, t1, attackFrac, releaseFrac) {
  if (t <= t0 || t >= t1) return 0
  const at = t0 + (t1 - t0) * attackFrac
  const rt = t1 - (t1 - t0) * releaseFrac
  if (t < at) return smooth(t0, at, t)
  if (t > rt) return 1 - smooth(rt, t1, t)
  return 1
}

/** 按逗号/顿号/分号切成分句 */
function splitClauses(text) {
  return String(text || '')
    .split(/[，、；;,]/)
    .map(s => s.trim())
    .filter(Boolean)
}

/** 一句分句 → 原子动作列表 */
function atomsOf(clause) {
  const out = []
  for (const [re, atoms] of CLAUSE_RULES) {
    if (re.test(clause)) out.push(...atoms)
  }
  return out
}

/**
 * 主入口：描写 → 帧
 * @param {string} text （）里的原文
 * @param {number} durationMs 这段动作该演多久（跟着它后面那段话走）
 * @returns {{duration:number, frames:Array}|null}
 */
export function composeFrames(text, durationMs) {
  const total = Math.max(600, Math.min(8000, Number(durationMs) || 1500)) / 1000
  // 先把整句里的原子动作摊平
  const clauses = splitClauses(text)
  const beats = []
  for (const c of clauses) {
    if (IGNORE.test(c)) continue
    const atoms = atomsOf(c)
    if (atoms.length) beats.push(atoms)
  }
  if (!beats.length) return null

  // 每一拍占一段：第一拍拿多一点，后面平分
  const n = beats.length
  const spans = []
  let cursor = 0.06
  for (let i = 0; i < n; i++) {
    const rest = total - cursor
    const share = (i === 0 && n > 1) ? rest * 0.45 : rest / (n - i)
    const dur = Math.max(0.28, Math.min(rest - 0.03, share))
    spans.push([cursor, cursor + dur])
    cursor += dur
    if (cursor > total - 0.05) break
  }

  // 这条动作会用到的全部参数：每一帧都要带齐。
  // 播放器遇到「这一帧没有这个参数」会保持上一帧的值，缺了会卡住或当 0 写（眼睛就闭上了）。
  const used = new Set()
  for (const beat of beats) for (const name of beat) {
    const atom = ATOMS[name]
    if (atom) for (const k of Object.keys(atom)) used.add(k)
  }
  const usedList = Array.from(used)

  // 采样：30fps 铺满整段
  const fps = 30
  const count = Math.max(6, Math.round(total * fps))
  const frames = []
  for (let i = 0; i <= count; i++) {
    const t = +(i / fps).toFixed(4)
    const values = {}
    for (let b = 0; b < beats.length && b < spans.length; b++) {
      const [t0, t1] = spans[b]
      for (const name of beats[b]) {
        const atom = ATOMS[name]
        if (!atom) continue
        // 脸先起来、身体慢半拍：靠 attackFrac 的差别做出来
        const isBody = /^(ParamBodyAngle|Position|LeanInput|CheeckPuff)/.test(Object.keys(atom)[0])
        const attackFrac = isBody ? 0.34 : 0.18
        const releaseFrac = isBody ? 0.30 : 0.42   // 脸收得最慢
        const w = bump(t, t0, t1, attackFrac, releaseFrac)
        if (w === 0) continue
        for (const [p, peak] of Object.entries(atom)) {
          const inc = peak * w
          // key7（脸红）和眼皮这类有上限的，多个动作撞一起时取绝对值大的那个，别叠爆
          if (p === 'key7' || p === 'CheeckPuff' || p === 'EyeSmile') {
            if (Math.abs(inc) > Math.abs(values[p] || 0)) values[p] = inc
          } else {
            values[p] = (values[p] || 0) + inc   // 其余做增量，最后再叠到本位上
          }
        }
      }
    }
    // 叠到本位 + 夹紧 + 圆一下
    for (const p of usedList) {
      const r = RANGE[p]
      let v = homeOf(p) + (values[p] || 0)
      if (r) v = clamp(v, r[0], r[1])
      values[p] = +v.toFixed(3)
    }
    frames.push({ time: t, values })
  }

  // 首尾归零（但参数名保留，别让播放器保持上一帧）
  for (const p of usedList) { frames[0].values[p] = homeOf(p); frames[frames.length - 1].values[p] = homeOf(p) }
  return { duration: total, frames }
}

// ---------- 老接口：给 actiondict 做同义词翻译 ----------
const RULES = [
  [/尾巴.{0,6}(炸|绷|竖|炸起来)/, '生气'],
  [/尾巴.{0,6}(翘|摇|摆|甩|晃|卷起)/, '开心'],
  [/尾巴.{0,8}(垂|松|搭|放下来|软|缩|收起|拍地)/, '叹气'],
  [/点头|颔首|点.{0,2}头/, '点头'],
  [/摇.{0,2}头|摇了?摇|别过脸|撇开脸|扭开|不.{0,2}看你/, '摇头'],
  [/歪.{0,2}头|侧.{0,2}头|偏了偏|偏过|歪着/, '歪头'],
  [/低.{0,2}头|垂.{0,2}头|垂.{0,2}眼|耷拉|缩.{0,2}脖子|埋进/, '叹气'],
  [/抬.{0,2}头|抬.{0,2}眼|仰起|仰.{0,2}头/, '惊讶'],
  [/凑近|靠近|贴近|凑过来|探.{0,2}头/, '凑近'],
  [/后退|退开|往.{0,2}后|缩回|躲开/, '后退'],
  [/靠|瘫|仰过去|松下来|往椅背/, '叹气'],
  [/脸红|耳根|发烫|羞|窘|不好意思|脸热/, '害羞'],
  [/嘴角|笑|勾.{0,2}起来|弯.{0,2}眼/, '笑'],
  [/瞪|皱.{0,2}眉|咬牙|凶|炸毛|生气/, '生气'],
  [/惊|愣|一颤|一震|吓/, '惊讶'],
  [/翻.{0,2}白眼|无语|不吭声|沉默|说不出话/, '无语'],
  [/开心|高兴|雀跃|蹦|欢/, '开心'],
]

export function matchByMeaning(text) {
  const t = String(text || '')
  if (!t) return null
  for (const [re, name] of RULES) if (re.test(t)) return name
  return null
}
