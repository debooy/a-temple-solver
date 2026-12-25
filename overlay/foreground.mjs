import { createRequire } from 'node:module'

// Hiding a topmost window lets Windows pick what gets focus next, which is often not the game.
// Remember the window in front when the overlay opens and hand focus back to it.
let get, set
if (process.platform === 'win32') {
  try {
    const user32 = createRequire(import.meta.url)('koffi').load('user32.dll')
    get = user32.func('intptr_t __stdcall GetForegroundWindow()')
    set = user32.func('bool __stdcall SetForegroundWindow(intptr_t window)')
  } catch (error) {
    console.error('Focus will not return to the game by itself:', error.message)
  }
}

let previous = 0
export function rememberWindow() {
  previous = get?.() || previous
}
// Windows only allows this while the overlay itself has focus, so call it before hiding.
export function returnFocus() {
  if (previous) set?.(previous)
}
