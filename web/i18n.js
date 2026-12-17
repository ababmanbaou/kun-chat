/* 鲲chat i18n —— 轻量中英切换
 * 用法：页面引入本脚本即可；中文原文为 key，切到 en 时替换为英文。
 * 动态提示用规则（RULES）匹配；用户内容放在 [data-noi18n] 里不会被翻译。
 */
(function () {
  const KEY = 'kunchat.lang'
  let lang = 'zh'
  try { lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'zh' } catch { }

  const EN = {
    // ---- 标题 ----
    '鲲chat · 设置': '鲲chat · Settings',
    '鲲chat · 聊天历史': '鲲chat · Chat History',
    '鲲chat · 菜单': '鲲chat · Menu',
    '鲲chat · 悬浮条': '鲲chat · Floating Bar',
    '鲲chat · 鼠标追踪': '鲲chat · Mouse Tracking',
    '鲲chat · 动作库': '鲲chat · Action Library',
    '鲲chat · 动作编排': '鲲chat · Action Composer',
    '鲲chat · 动作制作': '鲲chat · Action Studio',
    '鲲chat · 桌面': '鲲chat',
    '鲲chat · 逐帧验证台': '鲲chat · Frame Inspector',

    // ---- 设置页 ----
    '01 · 角色': '01 · Character',
    '00 · 语言 / Language': '00 · Language',
    '界面语言': 'Interface language',
    '切换后所有窗口立即生效': 'Applies to all windows immediately',
    '在桌面上显示': 'Show on desktop',
    '鼠标追踪': 'Mouse tracking',
    '鼠标穿透': 'Click-through',
    '开启后无法通过点触与角色互动': "When on, you can't interact with the character by clicking",
    '取景': 'Framing',
    '全身': 'Full body',
    '半身': 'Half body',
    '近景': 'Close-up',
    '大小': 'Size',
    '画面帧率': 'Frame rate',
    '30 帧（省电）': '30 fps (power saving)',
    '60 帧（顺滑）': '60 fps (smooth)',
    '即时生效': 'Applies immediately',
    '打开调节页 →': 'Open tuning page →',
    '调整鼠标追踪时的角色动作幅度': 'Adjust how strongly the character follows the mouse',
    '动作编排': 'Action composer',
    '打开动作编排 →': 'Open action composer →',
    '给情态挑手势、试播': 'Assign gestures to moods and preview',
    '02 · 说话节奏': '02 · Speech pacing',
    '每单位字数': 'Characters per unit',
    '默认 10 个字算一个单位': 'Default: 10 characters per unit',
    '单位时长': 'Unit duration',
    '03 · 对话': '03 · Conversation',
    '目的会话': 'Target session',
    '说一句试试': 'Try saying something',
    '送到桌宠': 'Send to pet',
    '发到对话（走 DSH）': 'Send to chat (via DSH)',
    '04 · 动作 AI（规则合成不出来时，让它现编）': '04 · Action AI (improvise when rules fail)',
    '接口地址': 'API endpoint',
    '模型': 'Model',
    'API 密钥': 'API key',
    '贴进来，保存后不再显示': 'Paste here; hidden after saving',
    '保存': 'Save',
    '测试': 'Test',
    '清空（回到规则合成）': 'Clear (back to rule-based)',
    '不填也能用——那就只走我用词表写的规则合成。填了之后，规则对不上的描写会交给模型现编，编出来还会存进动作库。': 'Optional — without it only the rule-based composer is used. With it, descriptions that do not match the rules are sent to the model, and generated actions are saved to the action library.',
    '05 · 重置': '05 · Reset',
    '重置位置': 'Reset position',
    '重置位置和配置': 'Reset position and config',
    '退出': 'Quit',
    '连接中…': 'Connecting…',
    '服务没起来': 'Service is not running',
    '贴进来': 'Paste here',
    '（偏过头，又忍不住看回来）\n\n你真要试？\n\n（抬手理了下头发）\n\n行，那就试试。': "(turns her head away, then can't help looking back)\n\nDo you really want to try?\n\n(raises a hand to fix her hair)\n\nFine, let's try it.",
    '已清空，回到规则合成': 'Cleared; back to rule-based composition',
    '位置已重置': 'Position reset',
    '位置和配置已重置': 'Position and config reset',
    '✕ 这个不像密钥（只该有字母数字和 - _ .）': "✕ This doesn't look like an API key (letters, digits and - _ . only)",
    '动作 AI 已保存，但密钥是空的，等于没开': 'Action AI saved, but the key is empty, so it is off',
    '… 正在试：先看通不通，再让它编一条': '… Testing: checking connection, then asking for one action',
    '○ 未启用，只用规则合成': '○ Disabled; rule-based only',
    '文字样本': 'Sample text',

    // ---- 服务端错误 ----
    '路径不合法': 'Invalid path',
    '非法的 Host': 'Invalid Host',
    '不允许跨站来源': 'Cross-site origin not allowed',
    '不允许跨站请求': 'Cross-site request not allowed',
    '需要本机访问令牌': 'Local access token required',
    '文本为空': 'Empty text',
    '不支持的命令': 'Unsupported command',
    '不支持的方法': 'Unsupported method',
    '只接受 png/jpeg/webp/gif 图片': 'Only PNG/JPEG/WebP/GIF images are accepted',
    '空图片': 'Empty image',

    // ---- 悬浮条 / 菜单 ----
    '跟她说点什么…（Shift+Enter 换行）': 'Say something… (Shift+Enter for newline)',
    '发送': 'Send',
    '右键：聊天历史 · 拖我移动 · Alt+拖只动球': 'Right-click: chat history · Drag to move · Alt+drag moves ball only',
    '更多（聊天历史 / 鼠标穿透 / 隐藏角色 / 重置位置 / 退出）': 'More (Chat history / Click-through / Hide character / Reset position / Quit)',
    '聊天历史': 'Chat history',
    '隐藏角色': 'Hide character',
    '菜单': 'Menu',

    // ---- 聊天历史 ----
    '清空': 'Clear',
    '清空历史': 'Clear history',
    '样式设置': 'Appearance',
    '刷新': 'Refresh',
    '字体大小': 'Font size',
    '字体颜色': 'Font color',
    '面板透明度': 'Panel opacity',
    '背景图透明度': 'Background opacity',
    '换背景图': 'Change background',
    '去掉背景图': 'Remove background',
    '拖动调整窗口大小': 'Drag to resize',
    '只存在本机 .data/chat-history.json': 'Stored locally in .data/chat-history.json',
    '还没有记录': 'No messages yet',
    '清空全部聊天历史？': 'Clear all chat history?',
    '我': 'Me',
    '鲲': 'Kun',

    // ---- 鼠标追踪 ----
    '鼠标追踪 · 数值': 'Mouse tracking · Values',
    '保存到配置文件，即时生效': 'Saved to config file; applies immediately',
    '眼睛': 'Eyes',
    '眼球 X': 'Eye X',
    '眼球 Y': 'Eye Y',
    '头': 'Head',
    '左右 X': 'Left/right X',
    '上下 Y': 'Up/down Y',
    '歪头 Z': 'Tilt Z',
    '腰': 'Waist',
    '侧倾 Z': 'Side lean Z',
    '前后 X': 'Front/back X',
    '恢复默认': 'Restore defaults',
    '关闭': 'Close',

    // ---- 动作库 ----
    '动作库': 'Action library',
    '搜关键词 / 描写…': 'Search keywords / description…',
    '新建': 'New',
    '选一条动作': 'Select an action',
    '▶ 播放': '▶ Play',
    '删除': 'Delete',
    '关键词（英文逗号分隔，命中任意一个就用这套动作）': 'Keywords (comma-separated; matching any one triggers this action)',
    '挥手, 打招呼, 招手': 'wave, greet, beckon',
    '时长（秒）': 'Duration (s)',
    '关键帧 frames（JSON 数组，格式 [{ "time": 0, "values": { "参数名": 数值 } }]）': 'Keyframes (JSON array, format [{ "time": 0, "values": { "param": value } }])',
    '就绪': 'Ready',
    'AI生成': 'AI generated',
    '手写': 'Manual',
    '(未命名)': '(untitled)',
    '先选一条': 'Select an action first',
    '已保存': 'Saved',
    '已删除': 'Deleted',
    '已新建，记得点保存': 'Created; remember to save',
    '删除后写入失败': 'Write failed after deletion',
    'frames JSON 有错': 'Invalid frames JSON',
    'frames 必须是非空数组': 'frames must be a non-empty array',
    '每帧必须有数字 time': 'Each frame must have a numeric time',
    '每帧必须有 values 对象': 'Each frame must have a values object',
    '写入失败': 'Write failed',
    '没有匹配的动作': 'No matching actions',
    '左边点一个参数加进来': 'Click a parameter on the left to add it',
    '勾选加入通道；点名字只高亮': 'Check to add a channel; click the name to highlight only',
    '物理开': 'Physics on',
    '物理关': 'Physics off',

    // ---- 动作编排 ----
    '点手势就地试播；给每个情态挑一个手势，存回去即时生效。': 'Click a gesture to preview; assign one to each mood and save to apply immediately.',
    '手势（点一下试播）': 'Gestures (click to preview)',
    '预置动作': 'Preset actions',
    '编排动作（鲸语格式）': 'Compose actions (JSON format)',
    '编排动作（JSON 格式）': 'Compose actions (JSON format)',
    '情态 → 手势': 'Mood → Gesture',
    '撤销改动': 'Revert changes',
    '肢体探针（拖动找角度，找到后抄进关键帧 values）': 'Limb probe (drag to find angles, then copy into keyframe values)',
    '搜索参数名 / 中文名，例如：脸红、Arm、尾巴': 'Search parameter or label, e.g. blush, Arm, tail',
    '全展开': 'Expand all',
    '全折叠': 'Collapse all',
    '全部归零': 'Reset all to zero',
    '数值会实时写进模型。量程在 web/probe.json 里改。': 'Values are written to the model live. Ranges can be edited in web/probe.json.',
    '手势': 'Gesture',
    '表情': 'Expression',
    '表情名（可空）': 'Expression name (optional)',
    '（不选手势）': '(no gesture)',
    '没有手势': 'No gestures',
    '还没有情态': 'No moods yet',
    'web/performances/ 里还没有动作文件': 'No action files in web/performances/ yet',
    '新动作': 'New action',
    '▶ 试': '▶ Try',
    '已保存，即时生效': 'Saved; applies immediately',
    '已撤销到上次保存的状态': 'Reverted to the last saved state',
    'preload 没接上：window.whale 不存在': 'preload not connected: window.whale is missing',
    'preload 里没有 getActions': 'getActions missing in preload',
    'getActions 返回空': 'getActions returned empty',
    'frames 必须是数组': 'frames must be an array',

    // ---- 动作制作 ----
    '从动作库导入': 'Import from action library',
    '或从 JSON 导入（粘贴内容，或选文件）': 'Or import JSON (paste content or choose a file)',
    '选 JSON 文件…': 'Choose JSON file…',
    '导入这段 JSON': 'Import this JSON',
    '取消': 'Cancel',
    '动作': 'Action',
    '长度(帧)': 'Length (frames)',
    '■ 停止': '■ Stop',
    '▶ 播放': '▶ Play',
    '循环': 'Loop',
    '导入': 'Import',
    '保存到动作库': 'Save to library',
    '清空关键帧': 'Clear keyframes',
    '复制': 'Copy',
    '粘贴': 'Paste',
    '复制选中的关键帧（Ctrl+C）': 'Copy selected keyframes (Ctrl+C)',
    '粘到当前帧（Ctrl+V）': 'Paste at current frame (Ctrl+V)',
    '看到 v2 才是新代码': 'v2+ indicates new code',
    'v4·复制粘贴': 'v4 · copy/paste',
    '丢弃草稿，从空白开始': 'Discard draft and start blank',
    '清草稿': 'Clear draft',
    '搜参数 / 中文名': 'Search parameters / labels',
    '全选当前组': 'Select current group',
    '清空通道': 'Clear channels',
    '重置视图': 'Reset view',
    '预览': 'Preview',
    '当前帧数值（改数字=打关键帧）': 'Current frame values (edit to set keyframes)',
    '输入参数名或中文名，回车添加': 'Enter parameter name or label and press Enter',
    '时间轴': 'Timeline',
    '双击行内空白 = 加关键帧　右键关键帧 = 删除　拖菱形 = 移动　拖尺子/播放头 = 定位': 'Double-click empty area = add keyframe · Right-click keyframe = delete · Drag diamond = move · Drag ruler/playhead = seek',
    '空格 播放　←/→ 逐帧　I 插键　A 全选　X/Del 删选中　拖空白框选　Shift+点 加选　Ctrl+Z 撤销　Ctrl+滚轮 缩放': 'Space play · ←/→ step · I insert · A select all · X/Del delete · drag to box-select · Shift+click add · Ctrl+Z undo · Ctrl+wheel zoom',
    '未命名': 'Untitled',
    '左侧勾选参数，添加通道': 'Select parameters on the left to add channels',
    '通道': 'Channels',
    '汇总': 'Summary',
    '清空所有关键帧？': 'Clear all keyframes?',
    '导入的动作': 'Imported action',
    '动作库是空的': 'Action library is empty',
    '认不出格式：需要 {frames:[...]} 或直接是帧数组': 'Unrecognized format: expected {frames:[...]} or a frames array',
    'frames 是空的': 'frames is empty',
    'JSON 导入': 'JSON import',
    '没有关键帧': 'No keyframes',
    '保存失败：': 'Save failed: ',
    '导入失败：': 'Import failed: ',
    '丢弃当前草稿？未保存的进度会没。': 'Discard current draft? Unsaved progress will be lost.',
    '移除通道': 'Remove channel',
    '剪贴板空着': 'Clipboard is empty',
    '没选中关键帧': 'No keyframes selected',
    '读取中…': 'Loading…',
    '读取失败：': 'Load failed: ',
    '移除未命名': 'Remove untitled',

    // ---- 动作数据里显示的预设名 ----
    '害羞转头': 'Shyly turn away',
    '摇摇头': 'Shake head',
    '好奇歪头': 'Curious head tilt',
    '吃了一惊': 'Startled',
    '笑一个': 'Smile',
    '垂眼不说话': 'Look down silently',
    '靠近一点': 'Move closer',
    '退开半步': 'Step back',
    '鼓起腮帮': 'Puff cheeks',
    '别过脸去': 'Turn away',
    '别过头又偷看': 'Turn away, peek back',
    '困了': 'Sleepy',
    '凑近看你': 'Lean in closer',
    '抬眼思考': 'Look up and think',
    '连点两下头': 'Nod twice',
    '打招呼': 'Wave hello',
    '眨一只眼': 'Wink',
    '低头致谢': 'Bow in thanks',
    '开心庆祝': 'Happy celebration',
    '侧头偷看': 'Peek sideways',
    '害羞、别过脸': 'Shy, turns away',
    '白眼、哼、撇嘴': 'Eye-roll, hmph, pout',
    '笑、眉眼弯': 'Smile, narrowed eyes',
    '低头、垂眼、叹气': 'Head down, eyes down, sigh',
    '歪头、疑惑': 'Head tilt, puzzled',
    '凑近、靠过来': 'Lean in, come closer',
    '后退、躲开': 'Step back, dodge',
    '愣住、一僵': 'Frozen, startled',
    '抬手': 'Raise hand',

    // ---- 验证台 ----
    '逐帧验证台': 'Frame Inspector'
  }

  const RULES = [
    [/^服务在跑 · 桌宠 (\d+) 个连接$/, 'Service running · $1 pet connection(s)'],
    [/^推送成功：(\d+) 段，(\d+) 秒$/, 'Sent: $1 segments, $2s'],
    [/^推送失败：(.*)$/, (m, a) => 'Send failed: ' + translate(a)],
    [/^已进队列 id=(.+?)（等 DSH 那边来取）$/, 'Queued id=$1 (waiting for DSH)'],
    [/^发送失败：(.*)$/, (m, a) => 'Send failed: ' + translate(a)],
    [/^已保存 (.+)，要换就贴新的$/, 'Saved $1; paste a new one to replace'],
    [/^● 已启用 · 密钥 (.+)$/, '● Enabled · key $1'],
    [/^✕ 密钥栏里贴了一大段文本（(\d+) 个字符），不是 key$/, '✕ Long text pasted in key field ($1 chars), not a key'],
    [/^动作 AI 已保存 · 密钥 (.+) · 重启后仍在$/, 'Action AI saved · key $1 · persists after restart'],
    [/^● 能编 · (\d+) 帧 \/ (\d+) 个参数 \/ (\d+)ms$/, '● Works · $1 frames / $2 params / $3ms'],
    [/^测试通过：它现编出一条 (\d+) 帧的动作（(.*)）$/, 'Test passed: generated an action with $1 frames ($2)'],
    [/^✕ 连不上：(.*)$/, (m, a) => '✕ Cannot connect: ' + translate(a)],
    [/^✕ 编不出：(.*)$/, (m, a) => '✕ Cannot compose: ' + translate(a)],
    [/^测试失败：(.*)$/, (m, a) => 'Test failed: ' + translate(a)],
    [/^✕ 请求失败：(.*)$/, (m, a) => '✕ Request failed: ' + translate(a)],

    [/^匹配 (\d+) 个参数（清空搜索框恢复分组视图）$/, '$1 matching parameters (clear search to restore groups)'],
    [/^共 (\d+) 个参数。点组名折叠\/展开。$/, 'Total $1 parameters. Click a group to collapse/expand.'],
    [/^已载入 (\d+) 个手势 \/ (\d+) 个情态$/, 'Loaded $1 gestures / $2 moods'],
    [/^已载入：(.+)$/, 'Loaded: $1'],
    [/^播放：(.+)（手势）$/, 'Playing: $1 (gesture)'],
    [/^播放：(.+)$/, 'Playing: $1'],
    [/^试播：(.+)$/, 'Previewing: $1'],
    [/^⚠ JSON 有问题：(.*)$/, (m, a) => '⚠ Invalid JSON: ' + translate(a)],
    [/^⚠ probe.json 读取失败：(.*)$/, (m, a) => '⚠ Failed to read probe.json: ' + translate(a)],
    [/^⚠ frames 必须是数组$/, '⚠ frames must be an array'],
    [/^⚠ preload 没接上：window.whale 不存在$/, '⚠ preload not connected: window.whale is missing'],
    [/^⚠ preload 里没有 getActions$/, '⚠ getActions missing in preload'],
    [/^⚠ getActions 失败: (.*)$/, (m, a) => '⚠ getActions failed: ' + translate(a)],
    [/^⚠ getActions 返回空$/, '⚠ getActions returned empty'],

    [/^帧 (\d+) \/ (\d+)$/, 'Frame $1 / $2'],
    [/^草稿已存 (.*)$/, 'Draft saved $1'],
    [/^已恢复草稿（(.*)）$/, 'Draft restored ($1)'],
    [/^已复制 (\d+) 个关键帧（(\d+) 条通道）$/, 'Copied $1 keyframes ($2 channels)'],
    [/^粘了 (\d+) 个关键帧，(\d+) 个超出长度$/, 'Pasted $1 keyframes, $2 beyond the length'],
    [/^粘了 (\d+) 个关键帧$/, 'Pasted $1 keyframes'],
    [/^(\d+) 帧 \/ ([\d.]+)s$/, '$1 frames / $2s'],
    [/^已存入动作库：(.*)（(\d+) 帧 \/ ([\d.]+)s）$/, 'Saved to library: $1 ($2 frames / $3s)'],
    [/^已导入 (\d+) 帧$/, 'Imported $1 frames'],
    [/^条目(\d+)$/, 'Item $1'],
    [/^导入失败：(.*)$/, (m, a) => 'Import failed: ' + translate(a)],
    [/^读取失败：(.*)$/, (m, a) => 'Load failed: ' + translate(a)],
    [/^载入失败：(.*)$/, (m, a) => 'Load failed: ' + translate(a)],
    [/^保存失败：(.*)$/, (m, a) => 'Save failed: ' + translate(a)],
    [/^上传失败 (.*)$/, (m, a) => 'Upload failed: ' + translate(a)],

    [/^共 (\d+) 条 · AI 生成 (\d+) 条$/, '$1 actions · $2 AI-generated'],
    [/^已载入 (\d+) 条$/, 'Loaded $1 actions'],
    [/^(\d+) 条$/, '$1 entries'],
    [/^(\d+) 帧$/, '$1 frames'],
    [/^删除「(.*)」？$/, 'Delete "$1"?'],
    [/^播放中：(.*)$/, 'Playing: $1'],

    [/^我 · (.+)$/, 'Me · $1'],
    [/^鲲 · (.+)$/, 'Kun · $1'],
    [/^背景图设置失败：(.*)$/, (m, a) => 'Failed to set background: ' + translate(a)],

    [/^加载失败\s*\n\s*\n([\s\S]*)$/, (m, a) => 'Failed to load\n\n' + translate(a)],
    [/^拿不到令牌$/, 'Could not get token']
  ]

  function translate(raw) {
    if (lang !== 'en' || raw == null) return raw
    const text = String(raw)
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)
    if (!m) return raw
    const body = m[2]
    if (!body) return raw
    if (Object.prototype.hasOwnProperty.call(EN, body)) return m[1] + EN[body] + m[3]
    for (const [re, out] of RULES) {
      if (re.test(body)) return m[1] + body.replace(re, out) + m[3]
    }
    return raw
  }

  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT'])
  function isBlocked(el) {
    if (!el) return false
    const tag = el.tagName ? el.tagName.toUpperCase() : ''
    if (SKIP.has(tag)) return true
    return !!(el.closest && el.closest('[data-noi18n]'))
  }

  let scheduled = false
  function scheduleApply() {
    if (lang !== 'en' || scheduled) return
    scheduled = true
    setTimeout(() => { scheduled = false; try { apply(document.body) } catch { } }, 16)
  }

  function apply(root) {
    if (lang !== 'en' || !root) return
    // 文本节点
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !/[\u4e00-\u9fff]/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT
        if (isBlocked(node.parentElement)) return NodeFilter.FILTER_REJECT
        return NodeFilter.FILTER_ACCEPT
      }
    })
    const nodes = []
    let n
    while ((n = walker.nextNode())) nodes.push(n)
    for (const node of nodes) {
      const next = translate(node.nodeValue)
      if (next !== node.nodeValue) node.nodeValue = next
    }
    // 属性：placeholder / title / aria-label
    const els = root.querySelectorAll ? root.querySelectorAll('[placeholder],[title],[aria-label]') : []
    for (const el of els) {
      if (isBlocked(el)) continue
      for (const attr of ['placeholder', 'title', 'aria-label']) {
        if (!el.hasAttribute(attr)) continue
        const v = el.getAttribute(attr)
        if (!/[\u4e00-\u9fff]/.test(v)) continue
        const next = translate(v)
        if (next !== v) el.setAttribute(attr, next)
      }
      // 去掉翻译后不存在中文的重复处理成本
    }
  }

  function refresh() {
    if (lang !== 'en') return
    try { document.documentElement.lang = 'en' } catch { }
    if (document.title) {
      const t = translate(document.title)
      if (t !== document.title) document.title = t
    }
    apply(document.body)
  }

  function setLang(next) {
    const l = next === 'en' ? 'en' : 'zh'
    try { localStorage.setItem(KEY, l) } catch { }
    if (l !== lang) location.reload()
  }

  function init() {
    try { document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN' } catch { }
    if (lang === 'en') {
      refresh()
      try {
        const _a = window.alert.bind(window)
        const _c = window.confirm.bind(window)
        window.alert = (m) => _a(translate(m))
        window.confirm = (m) => _c(translate(m))
      } catch { }
    }
    // DOM 变了（动态文字）就自动补翻译
    try {
      new MutationObserver((mutations) => {
        if (lang !== 'en') return
        for (const mu of mutations) {
          if (mu.type === 'characterData' || mu.type === 'childList' || mu.type === 'attributes') { scheduleApply(); break }
        }
      }).observe(document.documentElement, {
        subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ['placeholder', 'title', 'aria-label']
      })
    } catch { }
    // 主进程广播语言切换
    try {
      if (window.whale && window.whale.on) {
        window.whale.on('lang-changed', (value) => {
          const l = value === 'en' ? 'en' : 'zh'
          try { localStorage.setItem(KEY, l) } catch { }
          if (l !== lang) location.reload()
        })
      }
    } catch { }
    // 同源窗口的 localStorage 变化
    window.addEventListener('storage', (e) => {
      if (e.key === KEY) {
        const l = e.newValue === 'en' ? 'en' : 'zh'
        if (l !== lang) location.reload()
      }
    })
  }

  window.i18n = {
    get lang() { return lang },
    t: translate,
    apply,
    refresh,
    setLang
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
  else init()
})()
