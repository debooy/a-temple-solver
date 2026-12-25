export const defaultKeys = { capture: 'Control+Alt+T', toggle: 'Control+Alt+H' }

const named = {
  Space: 'Space',
  Insert: 'Insert',
  Delete: 'Delete',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Backquote: '`',
  NumpadAdd: 'numadd',
  NumpadSubtract: 'numsub',
  NumpadMultiply: 'nummult',
  NumpadDivide: 'numdiv',
  NumpadDecimal: 'numdec',
}

function mainKey(code = '') {
  const [, plain] = /^(?:Key|Digit)([A-Z0-9])$/.exec(code) ?? []
  if (plain) return plain
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code
  const [, digit] = /^Numpad(\d)$/.exec(code) ?? []
  return digit ? 'num' + digit : (named[code] ?? null)
}

// Returns a keybind for Electron, or null while only modifiers are held.
// A global keybind is taken from every other app, so bare letters are refused.
export function readKeys(event) {
  const key = mainKey(event.code)
  if (!key) return null
  const held = [event.ctrlKey && 'Control', event.altKey && 'Alt', event.shiftKey && 'Shift'].filter(Boolean)
  const typing = !/^F\d+$/.test(key) && !held.some((k) => k !== 'Shift')
  return typing ? { error: 'Add Ctrl or Alt, or use a function key.' } : { keys: [...held, key].join('+') }
}

export const keyLabel = (keys) => keys.replace('Control', 'Ctrl').replaceAll('+', ' + ')

export function validKeys(keys) {
  if (typeof keys !== 'string') return false
  const parts = keys.split('+')
  const key = parts.pop()
  return (
    parts.every((k, i) => ['Control', 'Alt', 'Shift'].includes(k) && parts.indexOf(k) === i) &&
    (/^([A-Z0-9]|F([1-9]|1\d|2[0-4])|num\d)$/.test(key) || Object.values(named).includes(key)) &&
    (/^F\d+$/.test(key) || parts.some((k) => k !== 'Shift'))
  )
}
