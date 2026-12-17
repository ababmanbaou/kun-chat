const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('whale', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  setAlt: (down) => ipcRenderer.send('alt-state', !!down),
  setFps: (fps) => ipcRenderer.invoke('set-fps', fps),
  setConfig: (p) => ipcRenderer.invoke('set-config', p),
  setClickThrough: (on) => ipcRenderer.invoke('set-click-through', on),
  setVisible: (on) => ipcRenderer.invoke('set-visible', on),
  reset: (alsoConfig) => ipcRenderer.invoke('reset', alsoConfig),
  setFraming: (f) => ipcRenderer.invoke('set-framing', f),
  setZoom: (z) => ipcRenderer.invoke('set-zoom', z),
  openActions: () => ipcRenderer.invoke('open-actions'),
  savePerformance: (file, data) => ipcRenderer.invoke('save-performance', file, data),
  probeParam: (v) => ipcRenderer.invoke('probe-param', v),
  getPerformances: () => ipcRenderer.invoke('get-performances'),
  getActions: () => ipcRenderer.invoke('get-actions'),
  saveActions: (d) => ipcRenderer.invoke('save-actions', d),
  previewAction: (i) => ipcRenderer.invoke('preview-action', i),
  openDict: () => ipcRenderer.invoke('open-dict'),
  openAnimator: () => ipcRenderer.invoke('open-animator'),
  getDict: () => ipcRenderer.invoke('get-dict'),
  saveDict: (d) => ipcRenderer.invoke('save-dict', d),
  openTrack: () => ipcRenderer.invoke('open-track'),
  setTrack: (patch) => ipcRenderer.invoke('set-track', patch),
  openMain: () => ipcRenderer.send('open-main'),
  openHistory: () => ipcRenderer.invoke('open-history'),
  closeSelf: () => ipcRenderer.invoke('close-self'),
  resizeSelf: (w, h) => ipcRenderer.send('resize-self', w, h),
  openOrbMenu: () => ipcRenderer.invoke('open-orb-menu'),
  closeOrbMenu: () => ipcRenderer.invoke('close-orb-menu'),
  quit: () => ipcRenderer.send('quit'),

  // 拖动：按下时的屏幕坐标交给主进程，之后持续发位移
  dragStart: (screenX, screenY, onlySelf) => ipcRenderer.send('drag-start', { x: Number(screenX) || 0, y: Number(screenY) || 0, onlySelf: !!onlySelf }),
  dragMove: (screenX, screenY) => ipcRenderer.send('drag-move', { x: Number(screenX) || 0, y: Number(screenY) || 0 }),
  dragEnd: () => ipcRenderer.send('drag-end'),
  startDrag: (screenX, screenY, onlySelf) => {
    ipcRenderer.send('drag-start', { x: Number(screenX) || 0, y: Number(screenY) || 0, onlySelf: !!onlySelf })
    const move = (e) => ipcRenderer.send('drag-move', { x: e.screenX, y: e.screenY })
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      window.removeEventListener('blur', up)
      ipcRenderer.send('drag-end')
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    window.addEventListener('blur', up)
  },

  on: (channel, cb) => {
    const handler = (_e, payload) => cb(payload)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.off(channel, handler)
  },
})
