import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  protocol,
  screen,
  shell,
} from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cropBox, validArea, windowBounds } from './region.mjs'
import { defaultKeys, keyLabel, validKeys } from './keys.mjs'
import { rememberWindow, returnFocus } from './foreground.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const home = 'temple://solver/'
const preload = path.join(root, 'overlay', 'preload.cjs')
const settingsFile = () => path.join(app.getPath('userData'), 'overlay.json')

let settings = { keys: { ...defaultKeys } }
let overlay, selector, tray, saveTimer, revealTimer
let session = null
let waiting = []
let pageReady = false
let recording = false
let quitting = false

// ES modules, workers and localStorage need a real origin, which file:// does not have.
protocol.registerSchemesAsPrivileged([
  { scheme: 'temple', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])
const types = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
}
const policy =
  "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:"

async function serve(request) {
  try {
    const file = path.join(root, decodeURIComponent(new URL(request.url).pathname))
    const type = types[path.extname(file)]
    if (!type || !file.startsWith(root)) throw new Error()
    return new Response(await readFile(file), {
      headers: { 'content-type': type, 'content-security-policy': policy },
    })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}

function loadSettings() {
  let stored
  try {
    stored = JSON.parse(readFileSync(settingsFile(), 'utf8'))
  } catch {
    return
  }
  for (const name of Object.keys(defaultKeys)) {
    if (validKeys(stored?.keys?.[name])) settings.keys[name] = stored.keys[name]
  }
  if (settings.keys.capture === settings.keys.toggle) settings.keys = { ...defaultKeys }
  if (validArea(stored?.area)) settings.area = stored.area
  settings.bounds = stored?.bounds
}
function saveSettings() {
  clearTimeout(saveTimer)
  try {
    writeFileSync(settingsFile(), JSON.stringify(settings, null, 2))
  } catch (error) {
    console.error('Could not save overlay settings:', error.message)
  }
}

const actions = { capture: () => select(), toggle: () => toggle() }
function bindKeys() {
  globalShortcut.unregisterAll()
  return Object.keys(actions).filter((name) => {
    try {
      return !globalShortcut.register(settings.keys[name], actions[name])
    } catch {
      return true
    }
  })
}

function tell(channel, data) {
  if (pageReady) overlay.webContents.send(channel, data)
  else waiting.push([channel, data])
}
const focused = () => BrowserWindow.getFocusedWindow() !== null
function remember() {
  if (!focused()) rememberWindow()
}
function hide(win) {
  // Leave focus alone when it is already in the game.
  if (focused()) returnFocus()
  win.hide()
}
function showOverlay() {
  if (session) return
  remember()
  overlay.setOpacity(1)
  overlay.show()
  overlay.moveTop()
  overlay.focus()
}
function toggle() {
  if (session) return finish()
  if (overlay.isVisible() && !overlay.isMinimized()) hide(overlay)
  else showOverlay()
}

// The game can keep keyboard focus while the selector is up. Claim these two keys so they
// cancel or repeat the selection instead of opening the game menu or chat.
function claimSelectorKeys() {
  globalShortcut.register('Escape', () => finish())
  if (settings.area) globalShortcut.register('Return', () => finish(settings.area))
}
function releaseSelectorKeys() {
  globalShortcut.unregister('Escape')
  globalShortcut.unregister('Return')
}

async function grab(display) {
  const { width, height } = display.size
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.round(width * display.scaleFactor),
      height: Math.round(height * display.scaleFactor),
    },
  })
  const source = sources.find((s) => s.display_id === String(display.id)) ?? (sources.length === 1 && sources[0])
  return source && !source.thumbnail.isEmpty() ? source.thumbnail : null
}

async function select() {
  if (session) return finish()
  remember()
  const current = (session = { restore: overlay.isVisible() })
  if (current.restore) {
    // Fading out would leave a ghost of this window in the screenshot. Give the game time to come forward.
    overlay.setOpacity(0)
    hide(overlay)
    await new Promise((done) => setTimeout(done, 120))
  }
  let image
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  try {
    image = await grab(display)
  } catch (error) {
    console.error('Screen capture failed:', error.message)
  }
  if (session !== current) return
  if (!image) {
    session = null
    showOverlay()
    return tell('overlay:notice', 'Couldn’t capture the screen. Set the game to Windowed Fullscreen and try again.')
  }
  current.image = image
  // The second call corrects the size after Windows moves the window to a monitor with another scale.
  selector.setBounds(display.bounds)
  selector.setBounds(display.bounds)
  selector.webContents.send('select:start', { image: image.toJPEG(92), area: settings.area })
}
function finish(area) {
  if (!session) return
  const { image, restore } = session
  session = null
  releaseSelectorKeys()
  selector.webContents.send('select:clear')
  if (area && image) {
    settings.area = area
    saveSettings()
    // Show first. With both windows hidden, another app could take focus and be remembered as the game.
    showOverlay()
    selector.hide()
    tell('overlay:shot', image.crop(cropBox(area, image.getSize())).toPNG())
    return
  }
  hide(selector)
  if (!restore) return
  overlay.setOpacity(1)
  overlay.showInactive()
}

function setKey(name, keys) {
  if (!Object.hasOwn(actions, name) || !validKeys(keys)) return { error: 'Choose another keybind.' }
  const other = Object.keys(actions).find((k) => k !== name && settings.keys[k] === keys)
  if (other) return { error: keyLabel(keys) + ' is already used by the overlay.' }
  const previous = settings.keys[name]
  settings.keys[name] = keys
  if (bindKeys().includes(name)) {
    settings.keys[name] = previous
    bindKeys()
    return { error: keyLabel(keys) + ' is taken by Windows or another app.' }
  }
  saveSettings()
  buildTray()
  return { keys: settings.keys }
}

function buildTray() {
  tray ??= new Tray(path.join(root, 'overlay', 'icon.png'))
  tray.setToolTip('Temple Solver · ' + keyLabel(settings.keys.capture))
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Select area\t' + keyLabel(settings.keys.capture), click: () => select() },
      { label: 'Show or hide\t' + keyLabel(settings.keys.toggle), click: () => toggle() },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  )
}

function createWindow(options, page) {
  const win = new BrowserWindow({
    show: false,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: '#100f10',
    icon: path.join(root, 'overlay', 'icon.png'),
    ...options,
    // Hidden windows must keep working: the selector decodes its image before it appears.
    webPreferences: { preload, backgroundThrottling: false },
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    if (win === selector) finish()
    else hide(win)
  })
  win.loadURL(home + page)
  return win
}

function start() {
  protocol.handle('temple', serve)
  loadSettings()
  Menu.setApplicationMenu(null)
  selector = createWindow({ resizable: false, movable: false, minimizable: false, thickFrame: false }, 'overlay/select.html')
  overlay = createWindow(
    {
      ...windowBounds(settings.bounds, screen.getAllDisplays(), screen.getPrimaryDisplay()),
      minWidth: 380,
      minHeight: 420,
      title: 'Temple Solver',
    },
    'index.html',
  )
  const moved = () => {
    settings.bounds = overlay.getBounds()
    clearTimeout(saveTimer)
    saveTimer = setTimeout(saveSettings, 500)
  }
  overlay.on('move', moved)
  overlay.on('resize', moved)
  overlay.on('blur', () => record(false))
  overlay.webContents.on('did-start-loading', () => (pageReady = false))
  overlay.once('ready-to-show', showOverlay)

  const failed = bindKeys()
  if (failed.length) {
    const taken = failed.map((name) => keyLabel(settings.keys[name])).join(' and ')
    tell('overlay:notice', taken + ' is taken by another app. Change it in Overlay settings.')
  }
  buildTray()
  tray.on('click', toggle)
}

// Free the current keybinds while a new one is recorded, so pressing one does not trigger it.
function record(on) {
  if (recording === on) return
  recording = on
  if (on) globalShortcut.unregisterAll()
  else bindKeys()
}

ipcMain.on('select:ready', () => {
  if (!session?.image) return
  claimSelectorKeys()
  // A hidden window keeps its last frame. Stay transparent until the new screenshot is painted.
  selector.setOpacity(0)
  selector.show()
  selector.moveTop()
  selector.focus()
  clearTimeout(revealTimer)
  revealTimer = setTimeout(() => selector.setOpacity(1), 250)
  selector.webContents.send('select:shown')
})
ipcMain.on('select:painted', () => {
  clearTimeout(revealTimer)
  selector.setOpacity(1)
})
ipcMain.on('select:done', (_, area) => finish(validArea(area) ? area : null))
ipcMain.on('overlay:ready', () => {
  pageReady = true
  for (const message of waiting.splice(0)) tell(...message)
})
ipcMain.on('overlay:select', () => select())
ipcMain.on('overlay:hide', () => hide(overlay))
ipcMain.on('overlay:record', (_, on) => record(!!on))
ipcMain.handle('overlay:keys', () => settings.keys)
ipcMain.handle('overlay:setKey', (_, name, keys) => {
  recording = false
  const result = setKey(name, keys)
  if (result.error) bindKeys()
  return result
})

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => overlay && showOverlay())
  app.on('before-quit', () => {
    quitting = true
    if (saveTimer) saveSettings()
  })
  app.on('will-quit', () => globalShortcut.unregisterAll())
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(start)
}
