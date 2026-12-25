const { contextBridge, ipcRenderer } = require('electron')

const listen = (channel) => (run) => ipcRenderer.on(channel, (_, data) => run(data))

if (location.pathname === '/overlay/select.html') {
  contextBridge.exposeInMainWorld('selector', {
    onStart: listen('select:start'),
    onShown: listen('select:shown'),
    onClear: listen('select:clear'),
    ready: () => ipcRenderer.send('select:ready'),
    painted: () => ipcRenderer.send('select:painted'),
    done: (area) => ipcRenderer.send('select:done', area),
  })
} else {
  contextBridge.exposeInMainWorld('overlay', {
    onShot: listen('overlay:shot'),
    onNotice: listen('overlay:notice'),
    ready: () => ipcRenderer.send('overlay:ready'),
    select: () => ipcRenderer.send('overlay:select'),
    hide: () => ipcRenderer.send('overlay:hide'),
    record: (on) => ipcRenderer.send('overlay:record', on),
    keys: () => ipcRenderer.invoke('overlay:keys'),
    setKey: (name, keys) => ipcRenderer.invoke('overlay:setKey', name, keys),
  })
}
