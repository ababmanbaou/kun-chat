// main.cjs —— 鲲chat 主进程
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, dialog, globalShortcut } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { spawn } = require('node:child_process')
const { randomBytes } = require('node:crypto')

const ROOT = __dirname
const DATA = path.join(ROOT, '.data')
const CONFIG = path.join(DATA, 'config.json')
fs.mkdirSync(DATA, { recursive: true })

app.setName('鲲chat')
// 所有窗口统一用应用图标：桌面快捷方式用的是 exe 图标，这里的图标负责任务栏/窗口和托盘
const APP_ICON = path.join(ROOT, 'web', 'icon.png')
app.on('browser-window-created', (_event, win) => {
  try { if (fs.existsSync(APP_ICON)) win.setIcon(APP_ICON) } catch { }
})
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
if (process.env.WHALE_PET_GPU !== 'default') app.commandLine.appendSwitch('force_high_performance_gpu')

// 兜底：主进程异常只写日志，不弹红框
process.on('uncaughtException', (err) => {
  try {
    const dir = path.join(ROOT, 'logs')
    fs.mkdirSync(dir, { recursive: true })
    fs.appendFileSync(path.join(dir, 'main.err.log'), new Date().toISOString() + ' ' + ((err && err.stack) || err) + '\n')
  } catch { }
})
process.on('unhandledRejection', (err) => {
  try {
    const dir = path.join(ROOT, 'logs')
    fs.mkdirSync(dir, { recursive: true })
    fs.appendFileSync(path.join(dir, 'main.err.log'), new Date().toISOString() + ' [reject] ' + ((err && err.stack) || err) + '\n')
  } catch { }
})
let cfg = {
  port: 61952,
  unitChars: 10,
  unitTime: 1.2,
  followCursor: true,
  clickThrough: false,
  showOnDesktop: true,
  framing: 'full',
  fps: 30,
  track: { eyeX: 0.4, eyeY: 0.35, headX: 22, headY: 29, headZ: 16, bodyZ: 16, bodyX: 14 },
  petBounds: null,
  orbBounds: null,
  historyBounds: null,
  lang: 'zh',
}
try { Object.assign(cfg, JSON.parse(fs.readFileSync(CONFIG, 'utf8'))) } catch { }
function saveCfg(patch = {}) {
  Object.assign(cfg, patch)
  // 写之前先把磁盘上的读回来合一次。
  // 服务端也会写这份配置（设置窗口里填的 API 密钥就是它写的），
  // 拿内存里的旧快照整份覆盖，会把人家刚写的抹掉——丢过 actionAI。
  try {
    let disk = {}
    try { disk = JSON.parse(fs.readFileSync(CONFIG, 'utf8')) } catch { }
    const merged = { ...disk, ...cfg }
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'actionAI')) merged.actionAI = patch.actionAI
    // 动作 AI 的配置由本地服务写（设置页 POST /api/config）；主进程内存里那份可能是旧的，
    // 除非这次 patch 明确改了 actionAI，否则一律以磁盘上的为准，避免把刚换的密钥盖回去。
    else if (disk && Object.prototype.hasOwnProperty.call(disk, 'actionAI')) merged.actionAI = disk.actionAI
    Object.assign(cfg, merged)
    fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2), 'utf8')
  } catch { }
}

let pet, orb, main, tray, serverReady = false
const base = () => `http://127.0.0.1:${cfg.port}`
// 给渲染层看的配置：密钥永远只给掩码，明文只留在主进程的内存里
const maskKey = k => (k && String(k).length > 8) ? (String(k).slice(0, 4) + '…' + String(k).slice(-4)) : (k ? '已保存' : '')
function publicCfg() {
  const out = { ...cfg }
  if (out.actionAI && typeof out.actionAI === 'object') {
    out.actionAI = { ...out.actionAI, apiKey: maskKey(out.actionAI.apiKey) }
  }
  return out
}
// 拖动结束或窗口停稳后延迟落盘，别每帧同步写 config.json
let savePetTimer = null
function savePetBoundsSoon() {
  if (savePetTimer) clearTimeout(savePetTimer)
  savePetTimer = setTimeout(() => {
    savePetTimer = null
    if (pet && !pet.isDestroyed()) {
      const b = pet.getBounds()
      saveCfg({ petBounds: { x: b.x, y: b.y, width: PET_W, height: PET_H } })
    }
  }, 200)
}

// 定时把人重新抬到最前面：别的窗口一切换，置顶等级会被系统降级
let keepOnTop = null
function startKeepOnTop() {
  if (keepOnTop) return
  // 只在掉下去的时候补一下，别每两秒强推，强推会让画面闪
  let wasTop = true
  keepOnTop = setInterval(() => {
    for (const w of [pet, orb]) {
      if (!w || w.isDestroyed() || !w.isVisible()) continue
      try {
        if (!w.isAlwaysOnTop()) w.setAlwaysOnTop(true, 'screen-saver')
        if (!wasTop) w.moveTop?.()
      } catch { }
    }
    wasTop = true
  }, 6000)
}
// 把当前显示相关配置推给桌宠页面
function pushToPet() {
  if (!pet || pet.isDestroyed()) return
  try {
    pet.webContents.send('whale-config', {
      fps: cfg.fps || 30,
      framing: cfg.framing || 'full',
      track: cfg.track || {},
      zoom: cfg.zoom || 1,
      follow: cfg.followCursor !== false,
    })
  } catch { }
}

// 鼠标全屏追踪：每 50ms 采一次光标，换算成相对角色眼睛的偏移（-1..1）
let cursorTimer = null
function startCursorFeed() {
  if (cursorTimer) return
  cursorTimer = setInterval(() => {
    if (!pet || pet.isDestroyed()) return
    if (cfg.followCursor === false) return
    if (!pet.isVisible()) return
    try {
      const pt = screen.getCursorScreenPoint()
      const b = pet.getBounds()
      const wa = workAreaDip()
      // 只把原始坐标发过去，原点由页面按模型实际位置算（取景/大小变了也不会错）
      pet.webContents.send('whale-cursor', {
        cx: pt.x, cy: pt.y,
        wx: b.x, wy: b.y, ww: b.width, wh: b.height,
        sw: wa.width, sh: wa.height,
      })
      return
    } catch { }
  }, 16)
}
function ensureInside(win) {
  if (!win || win.isDestroyed()) return
  // 按窗口所在的那块显示器算，别一律用主屏——多屏 / 负坐标会被拽回主屏。
  const b = win.getBounds()
  const wa = workAreaFor(b)
  let x = b.x, y = b.y
  if (x + b.width > wa.x + wa.width) x = Math.max(wa.x, wa.x + wa.width - b.width)
  if (y + b.height > wa.y + wa.height) y = Math.max(wa.y, wa.y + wa.height - b.height)
  if (x < wa.x) x = wa.x
  if (y < wa.y) y = wa.y
  if (x !== b.x || y !== b.y) win.setBounds({ ...b, x: Math.round(x), y: Math.round(y) })
}

// ---------- 桌宠窗口 ----------
function workAreaDip() {
  const d = screen.getPrimaryDisplay()
  const a = d.workArea || d.bounds
  // 实测：这个进程里 bounds/workArea 与 getBounds() 是同一个坐标空间，不能再除 scaleFactor
  return { x: a.x, y: a.y, width: a.width, height: a.height, sf: d.scaleFactor || 1 }
}
// 按矩形所在位置找显示器；找不到就退回主屏
function workAreaFor(b) {
  try {
    const d = screen.getDisplayMatching(b)
    const a = d.workArea || d.bounds
    return { x: a.x, y: a.y, width: a.width, height: a.height, sf: d.scaleFactor || 1 }
  } catch { return workAreaDip() }
}

// 桌宠与悬浮条尺寸写死。窗口宽高不跟着“上次存下来的值”走，
// 否则 125% 缩放下 setPosition 带来的 +1px 累积会被一直存进 config。
const PET_W = 420
const PET_H = 640
function createPet() {
  if (pet && !pet.isDestroyed()) return pet
  const wa = workAreaDip()
  const savedPet = cfg.petBounds || {}
const petX = Number.isFinite(savedPet.x) ? savedPet.x : Math.max(0, wa.width - PET_W - 30)
const petY = Number.isFinite(savedPet.y) ? savedPet.y : Math.max(0, wa.height - PET_H - 40)
const petWin = new BrowserWindow({
  x: petX, y: petY, width: PET_W, height: PET_H,
  transparent: true,
  frame: false,
  resizable: false,
  hasShadow: false,
  skipTaskbar: true,
  alwaysOnTop: true,
  focusable: false,
  webPreferences: { preload: path.join(ROOT, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
})
pet = petWin
petWin.setAlwaysOnTop(true, 'screen-saver')
try { petWin.webContents.setZoomFactor(1) } catch { }
petWin.loadURL(base() + '/pet')
petWin.webContents.on('did-finish-load', () => {
  if (petWin.isDestroyed()) return
  petWin.showInactive(); petWin.setAlwaysOnTop(true, 'screen-saver'); petWin.moveTop?.(); ensureInside(petWin); pushToPet(); setTimeout(pushToPet, 1500); setTimeout(pushToPet, 4000)
})
petWin.on('moved', () => { if (!suppressBounds && !petWin.isDestroyed() && !dragState) savePetBoundsSoon() })
petWin.on('resized', () => {
  if (petWin.isDestroyed()) return
  const b = petWin.getBounds()
  if (b.width !== PET_W || b.height !== PET_H) {
    try { petWin.setBounds({ x: b.x, y: b.y, width: PET_W, height: PET_H }) } catch { }
  }
  if (!dragState) savePetBoundsSoon()
})
// 只有仍然是“当前 pet”的那扇窗关闭时才清空引用；
// 否则 resetPosition 里先 close 再 create 时，旧窗口迟到的 closed 会把新窗口的引用清掉。
petWin.on('closed', () => { if (pet === petWin) pet = null })
if (cfg.clickThrough) petWin.setIgnoreMouseEvents(true, { forward: true })
if (!cfg.showOnDesktop) petWin.hide()
return petWin
}

// ---------- 悬浮球 + 输入栏 ----------
// 尺寸写死：以前用 cfg.orbBounds 里存下来的宽高，拖动时窗口被系统缩放（125% DPI 下每拖一次
// 长一点），每次又把变大的尺寸存回去，于是越拖越大（300x64 一路长到 370x132）。
const ORB_W = 300
const ORB_H = 64
let orbMoveTimer = null
function createOrb() {
  if (orb && !orb.isDestroyed()) return orb
  const wa = workAreaDip()
  const saved = cfg.orbBounds || {}
  const x = Number.isFinite(saved.x) ? saved.x : 18
  const y = Number.isFinite(saved.y) ? saved.y : Math.max(0, wa.height - ORB_H - 14)
  const orbWin = new BrowserWindow({
    x, y, width: ORB_W, height: ORB_H,
    transparent: true,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: { preload: path.join(ROOT, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  })
  orb = orbWin
  orbWin.setAlwaysOnTop(true, 'screen-saver')
  orbWin.loadURL(base() + '/web/orb.html')
  // 只做“确保在屏幕内”，不再每次加载都把它搬到右下角——那会让它和桌宠错位
  orbWin.webContents.on('did-finish-load', () => { if (!orbWin.isDestroyed()) ensureInside(orbWin) })
  // 系统若把尺寸改了（比如跨屏拖动触发 DPI 缩放），立刻按写死的尺寸纠正
  orbWin.on('resized', () => {
    if (orbWin.isDestroyed()) return
    const b = orbWin.getBounds()
    if (b.width !== ORB_W || b.height !== ORB_H) {
      try { orbWin.setBounds({ x: b.x, y: b.y, width: ORB_W, height: ORB_H }) } catch { }
    }
  })
  orbWin.on('moved', () => {
    if (suppressBounds || orbWin.isDestroyed()) return
    // 拖动过程中 moved 每帧都会触发，别每帧写盘：攒一下再落
    if (orbMoveTimer) clearTimeout(orbMoveTimer)
    orbMoveTimer = setTimeout(() => {
      orbMoveTimer = null
      if (orbWin.isDestroyed()) return
      const b = orbWin.getBounds()
      saveCfg({ orbBounds: { x: b.x, y: b.y, width: ORB_W, height: ORB_H } })
    }, 200)
  })
  orbWin.on('closed', () => { if (orb === orbWin) orb = null })
  return orbWin
}

// ---------- 设置窗口 ----------
let actionsWin = null
function openActions() {
  if (actionsWin && !actionsWin.isDestroyed()) { actionsWin.show(); actionsWin.focus(); return }
  const w = new BrowserWindow({
    width: 720, height: 640, resizable: true, maximizable: false,
    x: 60, y: 60, alwaysOnTop: true,
    title: '鲲chat · 动作编排', backgroundColor: '#0f141b', autoHideMenuBar: true,
    webPreferences: { preload: path.join(ROOT, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  })
  actionsWin = w
  try { w.setMenuBarVisibility(false) } catch { }
  w.loadURL(base() + '/web/actions.html')
  w.setPosition(60, 60)
  w.setAlwaysOnTop(true, 'screen-saver')
  w.on('closed', () => { if (actionsWin === w) actionsWin = null })
}

let trackWin = null
function openTrack() {
  if (trackWin && !trackWin.isDestroyed()) { trackWin.show(); trackWin.focus(); return }
  const w = new BrowserWindow({
    width: 420, height: 560, resizable: true, minimizable: true, maximizable: false,
    x: 60, y: 60, alwaysOnTop: true,
    title: '鲲chat · 鼠标追踪', backgroundColor: '#0f141b', autoHideMenuBar: true,
    webPreferences: { preload: path.join(ROOT, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  })
  trackWin = w
  try { w.setMenuBarVisibility(false) } catch { }
  w.loadURL(base() + '/web/track.html')
  w.setPosition(60, 60)
  w.setAlwaysOnTop(true, 'screen-saver')
  w.on('closed', () => { if (trackWin === w) trackWin = null })
}


// ---------- 动作制作（Blender 式）----------
let animatorWin = null
function openAnimator() {
  if (animatorWin && !animatorWin.isDestroyed()) { animatorWin.show(); animatorWin.focus(); return }
  const w = new BrowserWindow({
    width: 1180, height: 760, resizable: true, maximizable: true,
    x: 40, y: 40, alwaysOnTop: true,
    title: '鲲chat · 动作制作', backgroundColor: '#1a1a1a', autoHideMenuBar: true,
    webPreferences: { preload: path.join(ROOT, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  })
  animatorWin = w
  try { w.setMenuBarVisibility(false) } catch { }
  w.loadURL(base() + '/web/animator.html')
  w.setPosition(40, 40)
  w.setAlwaysOnTop(true, 'screen-saver')
  w.on('closed', () => { if (animatorWin === w) animatorWin = null })
}
// ---------- 动作库（看 AI 生成的动作）----------
let dictWin = null
function openDict() {
  if (dictWin && !dictWin.isDestroyed()) { dictWin.show(); dictWin.focus(); return }
  const w = new BrowserWindow({
    width: 880, height: 700, resizable: true, maximizable: true,
    x: 80, y: 60, alwaysOnTop: true,
    title: '鲲chat · 动作库', backgroundColor: '#0f141b', autoHideMenuBar: true,
    webPreferences: { preload: path.join(ROOT, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  })
  dictWin = w
  try { w.setMenuBarVisibility(false) } catch { }
  w.loadURL(base() + '/web/dict.html')
  w.setPosition(80, 60)
  w.setAlwaysOnTop(true, 'screen-saver')
  w.on('closed', () => { if (dictWin === w) dictWin = null })
}

function createMain() {
  if (main && !main.isDestroyed()) { main.show(); main.focus(); return main }
  const w = new BrowserWindow({
    width: 760, height: 720, minWidth: 620, minHeight: 520,
    backgroundColor: '#141b24',
    title: '鲲chat · 设置',
    webPreferences: { preload: path.join(ROOT, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  })
  main = w
  w.loadURL(base() + '/')
  w.on('closed', () => { if (main === w) main = null })
  return w
}

// ---------- 聊天历史窗口 ----------
// 16:9 透明无边框窗，可自由缩放；尺寸/位置记到配置里下次沿用
let historyWin = null
let historySaveTimer = null
function saveHistoryBoundsSoon() {
  if (historySaveTimer) clearTimeout(historySaveTimer)
  historySaveTimer = setTimeout(() => {
    historySaveTimer = null
    if (historyWin && !historyWin.isDestroyed()) {
      const b = historyWin.getBounds()
      saveCfg({ historyBounds: { x: b.x, y: b.y, width: b.width, height: b.height } })
    }
  }, 200)
}
function openHistory() {
  if (historyWin && !historyWin.isDestroyed()) { historyWin.show(); historyWin.focus(); return historyWin }
  const saved = cfg.historyBounds || {}
  const ask = screen.getPrimaryDisplay().workAreaSize
  const dw = Math.min(1120, Math.round(ask.width * 0.72))
  const dh = Math.round(dw * 9 / 16)
  const w = Number.isFinite(saved.width) ? saved.width : dw
  const h = Number.isFinite(saved.height) ? saved.height : dh
  const x = Number.isFinite(saved.x) ? saved.x : Math.round((ask.width - w) / 2)
  const y = Number.isFinite(saved.y) ? saved.y : Math.round((ask.height - h) / 2)
  const win = new BrowserWindow({
    x, y, width: w, height: h, minWidth: 480, minHeight: 270,
    transparent: true, frame: false, resizable: true, maximizable: true,
    hasShadow: false, alwaysOnTop: true, backgroundColor: '#00000000',
    title: '鲲chat · 聊天历史',
    webPreferences: { preload: path.join(ROOT, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  })
  historyWin = win
  win.setAlwaysOnTop(true, 'screen-saver')
  win.loadURL(base() + '/web/history.html')
  win.once('ready-to-show', () => { if (!win.isDestroyed()) win.show() })
  win.on('resized', () => saveHistoryBoundsSoon())
  win.on('moved', () => saveHistoryBoundsSoon())
  win.on('closed', () => { if (historyWin === win) historyWin = null })
  return win
}

// ---------- 悬浮条的 ⋯ 弹出菜单（独立小窗，浮在悬浮条上方） ----------
let orbMenuWin = null
function openOrbMenu() {
  if (!orb || orb.isDestroyed()) return
  const ob = orb.getBounds()
  const w = 150, h = 196
  const wa = workAreaFor(ob)
  let x = ob.x + ob.width - w
  let y = ob.y - h - 8          // 优先放在悬浮条上方
  if (y < wa.y) y = ob.y + ob.height + 8   // 上面放不下就放下方
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - w))
  y = Math.max(wa.y, Math.min(y, wa.y + wa.height - h))
  if (!orbMenuWin || orbMenuWin.isDestroyed()) {
    const mw = new BrowserWindow({
      x, y, width: w, height: h,
      transparent: true, frame: false, resizable: false, movable: false,
      hasShadow: false, skipTaskbar: true, alwaysOnTop: true, focusable: true,
      webPreferences: { preload: path.join(ROOT, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
    })
    orbMenuWin = mw
    mw.setAlwaysOnTop(true, 'pop-up-menu')
    mw.loadURL(base() + '/web/orb-menu.html')
    mw.once('ready-to-show', () => {
      if (mw.isDestroyed()) return
      mw.show()
      mw.focus()
    })
    mw.on('closed', () => { if (orbMenuWin === mw) orbMenuWin = null })
  } else {
    orbMenuWin.setBounds({ x, y, width: w, height: h })
    orbMenuWin.show()
    orbMenuWin.focus()
  }
}
function closeOrbMenu() {
  const w = orbMenuWin
  orbMenuWin = null
  if (w && !w.isDestroyed()) w.close()
}

function refreshTray() {
  if (!tray) return
  const TL = (zh, en) => (cfg.lang === 'en' ? en : zh)
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '鲲chat', enabled: false },
    { type: 'separator' },
    { label: TL('打开设置', 'Open Settings'), click: () => createMain() },
    { label: TL('聊天历史', 'Chat History'), click: () => openHistory() },
    { label: TL('显示角色', 'Show Character'), type: 'checkbox', checked: cfg.showOnDesktop, click: i => setPetVisible(i.checked) },
    { label: TL('鼠标穿透', 'Click-through'), type: 'checkbox', checked: cfg.clickThrough, click: i => setClickThrough(i.checked) },
    { type: 'separator' },
    { label: TL('动作编排', 'Action Composer'), click: () => openActions() },
    { label: TL('动作库', 'Action Library'), click: () => openDict() },
    { label: TL('动作制作（关键帧）', 'Action Studio (Keyframes)'), click: () => openAnimator() },
    { label: TL('重置位置', 'Reset Position'), click: () => resetPosition(false) },
    { label: TL('重置位置和配置', 'Reset Position and Config'), click: () => resetPosition(true) },
    { type: 'separator' },
    { label: TL('退出', 'Quit'), click: () => { app.isQuitting = true; app.quit() } },
  ]))
}

function setClickThrough(on) {
  saveCfg({ clickThrough: !!on })
  if (pet && !pet.isDestroyed()) pet.setIgnoreMouseEvents(!!on, { forward: true })
  refreshTray()
  broadcast('config', publicCfg())
}

function setPetVisible(on) {
  saveCfg({ showOnDesktop: !!on })
  if (!pet) createPet()
  if (on) pet.showInactive(); else pet.hide()
  refreshTray()
  broadcast('config', publicCfg())
}

function resetPosition(alsoConfig) {
  suppressBounds = true
  saveCfg({ petBounds: null, orbBounds: null })
  // 先取旧引用、置空，再关闭；旧窗口的 closed 回调里有身份判断，不会误清新窗口
  const oldPet = pet, oldOrb = orb
  pet = null; orb = null
  if (oldPet && !oldPet.isDestroyed()) oldPet.close()
  if (oldOrb && !oldOrb.isDestroyed()) oldOrb.close()
  if (alsoConfig) {
    saveCfg({ clickThrough: false, showOnDesktop: true, framing: 'full', unitChars: 10, unitTime: 1.2 })
    try { fs.unlinkSync(CONFIG) } catch { }
  }
  createPet(); createOrb()
  setTimeout(() => { suppressBounds = false }, 1500)
  refreshTray()
  broadcast('config', publicCfg())
}

function broadcast(channel, payload) {
  for (const w of [main, orb, pet]) {
    if (w && !w.isDestroyed()) { try { w.webContents.send(channel, payload) } catch { } }
  }
}

// ---------- 启动 ----------
let serverProc = null
// 每个主进程实例一个随机 nonce：只认“带着它”的 /api/ping 响应。
// 端口被别的本地程序占着时，不能只凭 200 就把我们带 preload 的窗口开过去。
let serverNonce = randomBytes(16).toString('hex')
function startServer() {
  if (serverProc) return
  const entry = path.join(ROOT, 'server.mjs')
  serverProc = spawn(process.execPath, [entry], {
    cwd: ROOT,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', WHALE_SERVER_NONCE: serverNonce },
    stdio: 'ignore',
    windowsHide: true,
    detached: false,
  })
  serverProc.on('exit', () => { serverProc = null })
}
function killServer() {
  if (!serverProc) return
  try { serverProc.kill() } catch { }
  serverProc = null
}
function pingIsOurs() {
  return fetch(base() + '/api/ping').then(async (r) => {
    if (!r.ok) return false
    try { const j = await r.json(); return !!(j && j.nonce && j.nonce === serverNonce) } catch { return false }
  }).catch(() => false)
}

// 只允许开一个：双开会出现"关了一个还剩一个"的幽灵窗口
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => { try { createMain && createMain() } catch { } })
}

app.whenReady().then(async () => {
  try { Menu.setApplicationMenu(null) } catch { }
  // 桌宠窗口是 focusable:false，收不到键盘事件，F12 走不通。
  // 挂一个全局快捷键开关布料物理，调试用。
  try {
    const ACC = 'Control+Shift+F12'
    const ok = globalShortcut.register(ACC, () => {
      try { if (pet && !pet.isDestroyed()) pet.webContents.send('phys-toggle') } catch (e) { }
    })
    if (!ok) console.warn('[hotkey] ' + ACC + ' 注册失败，可能被别的程序占了')
  } catch (e) { console.warn('[hotkey] 注册异常: ' + e.message) }
  // 服务没在跑（或端口上是别人的）就自己拉一个
  if (!(await pingIsOurs())) startServer()

  // 等它就绪，并核对 nonce
  for (let i = 0; i < 80; i++) {
    if (await pingIsOurs()) { serverReady = true; break }
    await new Promise(r => setTimeout(r, 300))
  }
  if (!serverReady) {
    try { fs.appendFileSync(path.join(ROOT, 'logs', 'main.err.log'), new Date().toISOString() + ' 端口 ' + cfg.port + ' 上的服务没有通过 nonce 校验（可能被其它程序占用，或启动失败）\n') } catch { }
    try { dialog.showErrorBox('鲲chat', cfg.lang === 'en' ? ('The local service port ' + cfg.port + ' is in use by another program, or the service failed to start.\nClose the program using it, or change "port" in .data/config.json and restart.') : ('本地服务端口 ' + cfg.port + ' 被其它程序占用，或服务没能启动。\n可以关掉占用者，或在 .data/config.json 里改写 port 后再启动。')) } catch { }
    app.quit()
    return
  }

  // DIAG：把屏幕与窗口坐标写进日志，方便核对
  try {
    const d = screen.getPrimaryDisplay()
    const line = JSON.stringify({
      scaleFactor: d.scaleFactor,
      bounds: d.bounds,
      workArea: d.workArea,
      workAreaSize: d.workAreaSize,
      size: d.size,
      petBounds: pet && !pet.isDestroyed() ? pet.getBounds() : null,
      orbBounds: orb && !orb.isDestroyed() ? orb.getBounds() : null,
    })
    fs.appendFileSync(path.join(ROOT, 'logs', 'diag.log'), new Date().toISOString() + ' ' + line + '\n')
  } catch { }
  createPet()
  createOrb()
  createMain()
  startCursorFeed()
  startKeepOnTop()
  setTimeout(() => { try {
    const d = screen.getPrimaryDisplay()
    fs.appendFileSync(path.join(ROOT, 'logs', 'diag.log'), new Date().toISOString() + ' AFTER ' + JSON.stringify({ sf: d.scaleFactor, wa: d.workArea, pet: pet && !pet.isDestroyed() ? pet.getBounds() : null, orb: orb && !orb.isDestroyed() ? orb.getBounds() : null, petDip: pet && !pet.isDestroyed() ? { x: pet.getBounds().x, y: pet.getBounds().y, w: pet.getBounds().width, h: pet.getBounds().height } : null }) + '\n')
  } catch { } }, 4000)

  try {
    const icon = nativeImage.createFromPath(path.join(ROOT, 'web', 'icon.png'))
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon)
    tray.setToolTip('鲲chat')
    refreshTray()
    tray.on('double-click', () => createMain())
  } catch { }
})

app.on('window-all-closed', () => { })
app.on('before-quit', () => { app.isQuitting = true; killServer() })
app.on('will-quit', () => { killServer() })

// ---------- IPC ----------
ipcMain.handle('open-actions', () => { openActions(); return true })
ipcMain.handle('save-performance', async (_e, file, data) => {
  if (!file || !/^[A-Za-z0-9_.-]+\.json$/.test(file)) return false
  const p = path.join(ROOT, 'web', 'performances', file)
  try { await fs.promises.writeFile(p, JSON.stringify(data, null, 2), 'utf8'); return true } catch { return false }
})
ipcMain.handle('get-actions', async () => {
  const A = path.join(ROOT, 'web', 'actions.json')
  const P = path.join(ROOT, 'web', 'presets.json')
  let acts = { map: {}, presets: {}, fallback: {} }
  let pres = { presets: {} }
  try { acts = JSON.parse(await fs.promises.readFile(A, 'utf8')) } catch { }
  try {
    const raw = JSON.parse(await fs.promises.readFile(P, 'utf8'))
    pres = { presets: raw.presets || {} }
    if (!acts.presets || !Object.keys(acts.presets).length) acts.presets = pres.presets
  } catch { }
  return { actions: acts, presets: pres.presets }
})
ipcMain.handle('get-performances', async () => {
  const dir = path.join(ROOT, 'web', 'performances')
  const out = []
  try {
    for (const name of await fs.promises.readdir(dir)) {
      if (!name.endsWith('.json')) continue
      try { const j = JSON.parse(await fs.promises.readFile(path.join(dir, name), 'utf8')); j.file = name; out.push(j) } catch { }
    }
  } catch { }
  return out
})
ipcMain.handle('save-actions', async (_e, data) => {
  const A = path.join(ROOT, 'web', 'actions.json')
  try { await fs.promises.writeFile(A, JSON.stringify(data, null, 2), 'utf8') } catch { }
  if (pet && !pet.isDestroyed()) pet.webContents.send('whale-actions-reload')
  return true
})
ipcMain.handle('preview-action', (_e, item) => {
  try { fs.appendFileSync(path.join(ROOT, 'logs', 'pet-diag.log'), new Date().toISOString() + ' PREVIEW ' + JSON.stringify(item) + '\n') } catch { }
  // 广播给所有窗口，别赌哪个才是桌宠
  for (const w of BrowserWindow.getAllWindows()) {
    try { w.webContents.send('whale-preview', item || {}) } catch { }
  }
  return true
})
ipcMain.handle('probe-param', (_e, vals) => {
  for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send('whale-probe', vals || {}) } catch { } }
  return true
})
ipcMain.handle('open-track', () => { openTrack(); return true })
ipcMain.handle('open-dict', () => { openDict(); return true })
ipcMain.handle('open-animator', () => { openAnimator(); return true })
ipcMain.handle('open-history', () => { openHistory(); return true })
ipcMain.handle('close-self', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w && !w.isDestroyed()) w.close(); return true })
ipcMain.on('resize-self', (e, w2, h2) => {
  const w = BrowserWindow.fromWebContents(e.sender)
  if (!w || w.isDestroyed()) return
  const nw = Math.max(480, Math.round(Number(w2) || 480))
  const nh = Math.max(270, Math.round(Number(h2) || 270))
  const b = w.getBounds()
  w.setBounds({ x: b.x, y: b.y, width: nw, height: nh })
})
ipcMain.handle('open-orb-menu', () => { openOrbMenu(); return true })
ipcMain.handle('close-orb-menu', () => { closeOrbMenu(); return true })
ipcMain.handle('get-dict', () => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'actions-dict.json'), 'utf8')) }
  catch (e) { return { version: 1, entries: [] } }
})
ipcMain.handle('save-dict', (_e, data) => {
  try {
    // 每次写入前留一份备份
    try {
      const src = path.join(ROOT, 'web', 'actions-dict.json')
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(ROOT, 'web', 'actions-dict.bak.json'))
        // 历史快照：每次写盘前留一份，丢了能捞回来，还能看出是哪一次覆盖的
        try {
          const histDir = path.join(DATA, 'dict-history')
          fs.mkdirSync(histDir, { recursive: true })
          const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
          fs.copyFileSync(src, path.join(histDir, ts + '.json'))
          const files = fs.readdirSync(histDir).filter((f) => f.endsWith('.json')).sort()
          for (const f of files.slice(0, Math.max(0, files.length - 80))) {
            try { fs.unlinkSync(path.join(histDir, f)) } catch { }
          }
          const keyOf = (e) => ((e && e.keywords) || [''])[0]
          const before = JSON.parse(fs.readFileSync(src, 'utf8')).entries.map(keyOf)
          const after = ((data && data.entries) || []).map(keyOf)
          const add = after.filter((n) => !before.includes(n))
          const del = before.filter((n) => !after.includes(n))
          fs.appendFileSync(path.join(DATA, 'dict-history.log'),
            new Date().toISOString() + '  ' + after.length + '条' +
            (add.length ? '  +' + add.join(',') : '') +
            (del.length ? '  -' + del.join(',') : '') + '\n')
        } catch { }
      }
    } catch (e2) { }
    fs.writeFileSync(path.join(ROOT, 'web', 'actions-dict.json'), JSON.stringify(data, null, 2), 'utf8')
    return { ok: true }
  } catch (e) { return { ok: false, error: String(e && e.message || e) } }
})
ipcMain.handle('get-config', () => publicCfg())
ipcMain.handle('set-config', (_e, patch) => {
  const hadLang = !!(patch && Object.prototype.hasOwnProperty.call(patch, 'lang'))
  saveCfg(patch); refreshTray(); broadcast('config', publicCfg()); pushToPet()
  if (hadLang) {
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed()) continue
      try { w.webContents.send('lang-changed', cfg.lang) } catch { }
    }
  }
  return publicCfg()
})
ipcMain.handle('set-click-through', (_e, on) => { setClickThrough(on); return publicCfg() })
ipcMain.handle('set-visible', (_e, on) => { setPetVisible(on); return publicCfg() })
ipcMain.handle('reset', (_e, alsoConfig) => { resetPosition(!!alsoConfig); return publicCfg() })
ipcMain.handle('set-fps', (_e, fps) => { saveCfg({ fps: Number(fps) || 30 }); broadcast('fps', cfg.fps); pushToPet(); return publicCfg() })
ipcMain.handle('set-track', (_e, patch) => { cfg.track = { ...(cfg.track || {}), ...(patch || {}) }; saveCfg({}); pushToPet(); broadcast('config', publicCfg()); return publicCfg() })
ipcMain.handle('set-framing', (_e, framing) => { saveCfg({ framing }); broadcast('framing', framing); pushToPet(); return publicCfg() })
ipcMain.handle('set-zoom', (_e, zoom) => { saveCfg({ zoom }); broadcast('zoom', zoom); pushToPet(); return publicCfg() })

// 拖动：按住悬浮球移动窗口；Alt 时只动悬浮球。
// 位置由主进程按光标屏幕坐标直接算（锚点 = 按下时光标 - 窗口左上角），
// 不采用渲染层的 screenX —— 高 DPI / 125% 缩放下两者坐标系不同，会漂移并连带错位。
let dragState = null
let dragTimer = null
let altHeld = false
let skipPetOnce = false
let suppressBounds = false
ipcMain.on('alt-state', (_e, down) => { altHeld = !!down })
function stopDragTimer() {
  if (dragTimer) { clearInterval(dragTimer); dragTimer = null }
}
ipcMain.on('drag-start', (e, pos) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  if (!win || win.isDestroyed()) return
  // 默认联动：拖悬浮条时桌宠跟着走；按 Alt 只动自己
  const onlySelf = !!(pos && pos.onlySelf) || altHeld
  const isOrb = !!(orb && !orb.isDestroyed() && win.id === orb.id)
  const cur = screen.getCursorScreenPoint()
  dragState = {
    win,
    anchorX: cur.x - win.getBounds().x,
    anchorY: cur.y - win.getBounds().y,
    both: !onlySelf && isOrb && !!pet && !pet.isDestroyed(),
    // 桌宠与悬浮条的相对位置在按下时就固定，拖动过程中只加同一个位移
    petOffset: (pet && !pet.isDestroyed()) ? { x: pet.getBounds().x - win.getBounds().x, y: pet.getBounds().y - win.getBounds().y } : null,
    // 记录上一次写入的坐标，避免每帧都调用 setBounds
    lastX: win.getBounds().x, lastY: win.getBounds().y,
    lastPetX: pet && !pet.isDestroyed() ? pet.getBounds().x : 0,
    lastPetY: pet && !pet.isDestroyed() ? pet.getBounds().y : 0,
  }
  stopDragTimer()
  dragTimer = setInterval(() => {
    const st = dragState
    if (!st || !st.win || st.win.isDestroyed()) { dragState = null; stopDragTimer(); return }
    const cur2 = screen.getCursorScreenPoint()
    const isOrbWin = !!orb && !orb.isDestroyed() && st.win === orb
    const width = isOrbWin ? ORB_W : PET_W
    const height = isOrbWin ? ORB_H : PET_H
    const wa = workAreaFor({ x: cur2.x, y: cur2.y, width: 1, height: 1 })
    const tx = Math.round(Math.max(wa.x, Math.min(cur2.x - st.anchorX, wa.x + wa.width - width)))
    const ty = Math.round(Math.max(wa.y, Math.min(cur2.y - st.anchorY, wa.y + wa.height - height)))
    if (tx !== st.lastX || ty !== st.lastY) {
      // 拖动必须带完整宽高：实测 125% 缩放下 setPosition（或不带宽高的 setBounds）每帧会让窗口 +1px
      st.win.setBounds({ x: tx, y: ty, width, height })
      st.lastX = tx; st.lastY = ty
    }
    if (st.both && pet && !pet.isDestroyed()) {
      const pwa = workAreaFor({ x: tx, y: ty, width: PET_W, height: PET_H })
      const px = Math.round(Math.max(pwa.x, Math.min(tx + (st.petOffset ? st.petOffset.x : 0), pwa.x + pwa.width - PET_W)))
      const py = Math.round(Math.max(pwa.y, Math.min(ty + (st.petOffset ? st.petOffset.y : 0), pwa.y + pwa.height - PET_H)))
      if (px !== st.lastPetX || py !== st.lastPetY) {
        pet.setBounds({ x: px, y: py, width: PET_W, height: PET_H })
        st.lastPetX = px; st.lastPetY = py
      }
    }
  }, 16)
})
app.on('before-quit', stopDragTimer)
ipcMain.on('drag-end', () => {
  stopDragTimer()
  if (dragState) {
    const w = dragState.win
    if (w && !w.isDestroyed()) {
      if (w === pet) saveCfg({ petBounds: { x: w.getBounds().x, y: w.getBounds().y, width: PET_W, height: PET_H } })
      if (w === orb) {
        const b = w.getBounds()
        // 只保存位置，尺寸恒为 ORB_W x ORB_H —— 绝不能把拖动过程中被系统改大的尺寸存回去
        saveCfg({ orbBounds: { x: b.x, y: b.y, width: ORB_W, height: ORB_H } })
      }
    }
    // 拖动时桌宠跟着动，它自己的 moved 被 dragState 跳过了，这里补存一次
    if (dragState.both && pet && !pet.isDestroyed()) savePetBoundsSoon()
  }
  dragState = null
})
ipcMain.on('quit', () => { app.isQuitting = true; app.quit() })
ipcMain.on('open-main', () => createMain())