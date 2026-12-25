import { icon } from '../icons.mjs'
import { keyLabel, readKeys } from './keys.mjs'

const labels = { capture: 'Select area', toggle: 'Show or hide' }

export async function connect({ capture, dialog, modal, notify }) {
  const { overlay } = globalThis
  const $ = (s) => document.querySelector(s)
  let keys = await overlay.keys()
  let recording = null

  document.documentElement.classList.add('overlay')
  const sheet = document.createElement('link')
  sheet.rel = 'stylesheet'
  sheet.href = new URL('./overlay.css', import.meta.url)
  document.head.append(sheet)

  const nav = $('#nav')
  const control = (action, html, cls, label) =>
    `<button type="button" class="${cls}" data-overlay="${action}" aria-label="${label}">${html}</button>`
  nav.insertAdjacentHTML(
    'afterbegin',
    control('select', icon('camera') + '<span>Select area</span>', 'navbtn', labels.capture),
  )
  nav.insertAdjacentHTML(
    'beforeend',
    control('settings', icon('keyboard'), 'tool', 'Overlay settings') +
      control('hide', icon('close'), 'tool', 'Hide overlay'),
  )
  function titles() {
    nav.querySelector('[data-overlay="select"]').title = `Select area (${keyLabel(keys.capture)})`
    nav.querySelector('[data-overlay="settings"]').title = 'Overlay settings'
    nav.querySelector('[data-overlay="hide"]').title = `Hide overlay (${keyLabel(keys.toggle)})`
  }
  titles()

  function settings(message = '') {
    dialog(
      'Overlay settings',
      `<div class="overlay-keys">${Object.entries(labels)
        .map(
          ([name, label]) =>
            `<span>${label}</span>${control('key:' + name, recording === name ? 'Press keys…' : keyLabel(keys[name]), 'secondary' + (recording === name ? ' active' : ''), 'Change keybind for ' + label)}`,
        )
        .join('')}</div>
      <p class="${message ? 'warning' : 'capture-note'}">${message || 'Select a keybind, then press the new keys. Esc cancels.'}</p>`,
    )
    modal.querySelector(`[data-overlay="key:${recording}"]`)?.focus()
  }
  function record(name, message) {
    recording = name
    overlay.record(!!name)
    settings(message)
  }

  document.addEventListener('click', (event) => {
    const [action, name] = event.target.closest('[data-overlay]')?.dataset.overlay.split(':') ?? []
    if (action === 'select') overlay.select()
    else if (action === 'hide') overlay.hide()
    else if (action === 'settings') settings()
    else if (action === 'key') record(recording === name ? null : name)
  })
  modal.addEventListener('close', () => {
    if (modal.open || !recording) return
    recording = null
    overlay.record(false)
  })
  // The main process frees the keybinds while recording and takes them back when this window loses focus.
  addEventListener('blur', () => recording && record(null))

  addEventListener(
    'keydown',
    async (event) => {
      if (!recording) return
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') return record(null)
      const pressed = readKeys(event)
      if (!pressed) return
      if (pressed.error) return settings(pressed.error)
      const name = recording
      recording = null
      const result = await overlay.setKey(name, pressed.keys)
      if (result.keys) {
        keys = result.keys
        titles()
      }
      settings(result.error)
    },
    true,
  )
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.open && !event.defaultPrevented) overlay.hide()
  })

  overlay.onNotice(notify)
  overlay.onShot((image) => {
    if ($('[data-act="capture"]').hidden) return notify('Finish the boss steps first, then select the area again.')
    if (modal.open && !modal.querySelector('.capture')) modal.close()
    capture(new Blob([image], { type: 'image/png' }), { auto: true, reselect: overlay.select })
  })
  overlay.ready()
}
