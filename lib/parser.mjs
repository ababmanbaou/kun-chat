// parser.mjs —— 把一条回复切成"动作 / 文字"两路，并算出每段该停多久
// 规则来自 live2d控制.txt：
//   单位 = unitChars 个字对应 unitTime 秒（默认 10 字 / 1.2 秒）
//   句子以 。！？ 和换行切；一段文字要累加到超过一个单位才收
//   段落 = 两段动作描写之间的文字
//   动作时长跟着它后面那段文字的总时长走

const ACTION_RE = /[（(]([^（()）]{1,120})[)）]/g;

/** 切句子：按 。！？!? 和换行，保留标点 */
export function splitSentences(text) {
  const out = [];
  const lines = String(text || '').split(/\r?\n/);
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    // 按句末标点切，标点跟在句尾
    const parts = t.match(/[^。！？!?；;]+[。！？!?；;]?/g) || [t];
    for (const p of parts) {
      const s = p.trim();
      if (s) out.push(s);
    }
  }
  return out;
}

/** 可见字数（不算空格和标点，标点算半个，向上取整） */
export function charCost(s) {
  let n = 0;
  for (const ch of String(s)) {
    if (/\s/.test(ch)) continue;
    if (/[。，、！？；：…—"'（）()《》【】.,!?;:]/.test(ch)) n += 0.5;
    else n += 1;
  }
  return Math.ceil(n);
}

/**
 * 把一串句子合并成若干"输出单元组"
 * 规则：一句超过 1 单位 → 单独成组，占 ceil(len/unitChars) 个单位
 *       不满 1 单位 → 接下一句，再看总数
 */
export function groupSentences(sentences, unitChars = 10) {
  const groups = [];
  let buf = [];
  let bufLen = 0;

  const flush = () => {
    if (!buf.length) return;
    const text = buf.join('');
    const units = Math.max(1, Math.ceil(bufLen / unitChars));
    groups.push({ text, chars: bufLen, units });
    buf = [];
    bufLen = 0;
  };

  for (const s of sentences) {
    const len = charCost(s);
    if (len >= unitChars) {
      // 这一句自己就够长了，先把之前的收掉
      flush();
      const units = Math.max(1, Math.ceil(len / unitChars));
      groups.push({ text: s, chars: len, units });
      continue;
    }
    buf.push(s);
    bufLen += len;
    if (bufLen >= unitChars) flush();
  }
  flush();
  return groups;
}

/**
 * 主函数：返回按顺序播放的步骤
 * steps: {kind:'action'|'say', text, duration, emphasis?}
 */
export function planReply(raw, options = {}) {
  const unitChars = Number(options.unitChars) || 10;
  const unitTime = Number(options.unitTime) || 1.2;
  const minActionMs = Number(options.minActionMs) || 900;
  const maxActionMs = Number(options.maxActionMs) || 8000;

  const text = String(raw || '');
  // 1. 先切出动作块和文字块
  const blocks = [];
  let last = 0;
  let m;
  ACTION_RE.lastIndex = 0;
  while ((m = ACTION_RE.exec(text)) !== null) {
    const before = text.slice(last, m.index);
    if (before.trim()) blocks.push({ type: 'text', raw: before });
    blocks.push({ type: 'action', raw: m[1].trim() });
    last = m.index + m[0].length;
  }
  const tail = text.slice(last);
  if (tail.trim()) blocks.push({ type: 'text', raw: tail });

  // 2. 文字块 → 句子组；同时算出每块总时长
  const textPlans = new Map();
  for (const b of blocks) {
    if (b.type !== 'text') continue;
    const sentences = splitSentences(b.raw);
    const groups = groupSentences(sentences, unitChars);
    b.groups = groups;
    b.totalSec = groups.reduce((a, g) => a + g.units * unitTime, 0);
    textPlans.set(b, b.totalSec);
  }

  // 3. 组装步骤：动作时长 = 它后面那段文字的总时长（没有就取前面那段）
  const steps = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'action') {
      // 往后找第一个文字块
      let sec = 0;
      for (let j = i + 1; j < blocks.length; j++) {
        if (blocks[j].type === 'text') { sec = blocks[j].totalSec; break; }
      }
      if (!sec) {
        for (let j = i - 1; j >= 0; j--) {
          if (blocks[j].type === 'text') { sec = blocks[j].totalSec; break; }
        }
      }
      const ms = Math.min(maxActionMs, Math.max(minActionMs, Math.round((sec || unitTime) * 1000)));
      steps.push({ kind: 'action', text: b.raw, duration: ms });
    } else {
      for (const g of b.groups) {
        steps.push({ kind: 'say', text: g.text, duration: Math.max(400, Math.round(g.units * unitTime * 1000)), units: g.units });
      }
    }
  }

  return {
    steps,
    totalSec: steps.reduce((a, s) => a + (s.kind === 'say' ? s.duration : 0), 0) / 1000,
    unitChars,
    unitTime,
  };
}

/** 从动作描写里猜情态关键词，给动作表用 */
export function detectEmotion(text) {
  const t = String(text || '');
  const table = [
    [['脸红', '害羞', '别过脸', '不好意思'], 'shy'],
    [['白眼', '哼', '撇嘴', '生气', '瞪'], 'tsun'],
    [['笑', '弯起', '眉眼弯'], 'smile'],
    [['低头', '垂眼', '叹气', '蔫'], 'down'],
    [['歪头', '疑惑', '不解', '皱眉'], 'confused'],
    [['凑近', '靠过来', '贴近'], 'approach'],
    [['后退', '退开', '躲'], 'backstep'],
    [['愣', '怔', '一僵', '顿住'], 'shock'],
    [['抬手', '举手', '伸手'], 'hand'],
    [['尾巴', '扫'], 'sway'],
  ];
  for (const [words, key] of table) {
    if (words.some(w => t.includes(w))) return key;
  }
  return null;
}
