import test from 'node:test'
import assert from 'node:assert/strict'
import { cropBox, dragArea, validArea, windowBounds } from './region.mjs'
import { defaultKeys, keyLabel, readKeys, validKeys } from './keys.mjs'

const view = { width: 1720, height: 720 }

test('an area dragged in any direction crops the same native pixels', () => {
  const a = dragArea({ x: 172, y: 72 }, { x: 860, y: 360 }, view)
  const b = dragArea({ x: 860, y: 360 }, { x: 172, y: 72 }, view)
  assert.deepEqual(a, b)
  assert.deepEqual(cropBox(a, { width: 3440, height: 1440 }), { x: 344, y: 144, width: 1376, height: 576 })
})

test('dragging near or past a screen edge selects right up to it', () => {
  const area = dragArea({ x: 12, y: -5 }, { x: 1709, y: 800 }, view)
  assert.deepEqual(area, { x: 0, y: 0, width: 1, height: 1 })
  assert.deepEqual(cropBox(area, { width: 3440, height: 1440 }), { x: 0, y: 0, width: 3440, height: 1440 })
})

test('a click or sliver is not a selection', () => {
  assert.equal(dragArea({ x: 400, y: 400 }, { x: 400, y: 400 }, view), null)
  assert.equal(dragArea({ x: 400, y: 100 }, { x: 420, y: 600 }, view), null)
})

test('a crop never leaves the image', () => {
  const size = { width: 1921, height: 1081 }
  const box = cropBox({ x: 1 / 3, y: 2 / 3, width: 2 / 3, height: 1 / 3 }, size)
  assert.equal(box.x + box.width, size.width)
  assert.equal(box.y + box.height, size.height)
})

test('damaged saved areas are ignored', () => {
  assert.equal(validArea({ x: 0.1, y: 0.1, width: 0.9, height: 0.5 }), true)
  for (const bad of [
    null,
    'full',
    {},
    { x: 0, y: 0, width: 0, height: 1 },
    { x: 0.5, y: 0, width: 0.6, height: 1 },
    { x: NaN, y: 0, width: 1, height: 1 },
  ])
    assert.equal(validArea(bad), false)
})

test('the window returns to a connected monitor when its own is gone', () => {
  const home = { workArea: { x: 0, y: 0, width: 3440, height: 1400 } }
  const side = { workArea: { x: 3440, y: 0, width: 1920, height: 1040 } }
  const saved = { x: 4000, y: 100, width: 600, height: 800 }
  assert.deepEqual(windowBounds(saved, [home, side], home), saved)
  assert.deepEqual(windowBounds(saved, [home], home), { x: 2900, y: 50, width: 540, height: 1300 })
  assert.deepEqual(windowBounds(undefined, [home], home), { x: 2900, y: 50, width: 540, height: 1300 })
})

test('keybinds are read by key position and need a real modifier', () => {
  const press = (code, held = {}) => readKeys({ code, ...held })
  assert.equal(press('ControlLeft', { ctrlKey: true }), null)
  assert.deepEqual(press('KeyT', { ctrlKey: true, altKey: true }), { keys: 'Control+Alt+T' })
  assert.deepEqual(press('Digit4', { altKey: true, shiftKey: true }), { keys: 'Alt+Shift+4' })
  assert.deepEqual(press('F7'), { keys: 'F7' })
  assert.deepEqual(press('Numpad3', { ctrlKey: true }), { keys: 'Control+num3' })
  assert.ok(press('KeyT').error)
  assert.ok(press('KeyT', { shiftKey: true }).error)
  assert.equal(keyLabel('Control+Alt+T'), 'Ctrl + Alt + T')
})

test('only keybinds the recorder can produce are accepted from disk', () => {
  for (const keys of [...Object.values(defaultKeys), 'F7', 'Shift+F2', 'Alt+`', 'Control+num3'])
    assert.equal(validKeys(keys), true, keys)
  for (const keys of ['T', 'Shift+T', 'Control', 'Control+Control+T', 'Super+T', '', null, 7, 'Control+F25'])
    assert.equal(validKeys(keys), false, String(keys))
})
