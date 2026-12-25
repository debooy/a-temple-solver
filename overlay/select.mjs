import { dragArea } from './region.mjs'

const $ = (id) => document.getElementById(id)
const { selector } = globalThis
const shot = $('shot')
let url, start, last

const view = () => ({ width: innerWidth, height: innerHeight })
const point = (event) => ({ x: event.clientX, y: event.clientY })

function place(element, area) {
  element.hidden = !area
  if (!area) return
  for (const [side, n] of Object.entries({
    left: area.x,
    top: area.y,
    width: area.width,
    height: area.height,
  }))
    element.style[side] = n * 100 + '%'
}
function draw(event) {
  const area = dragArea(start, point(event), view())
  const box = $('box')
  box.classList.toggle('small', !area)
  // Show slivers unsnapped so the drag has feedback from its first pixel.
  place(box, area ?? raw(start, point(event)))
  return area
}
function raw(a, b) {
  const { width, height } = view()
  return {
    x: Math.min(a.x, b.x) / width,
    y: Math.min(a.y, b.y) / height,
    width: Math.abs(a.x - b.x) / width,
    height: Math.abs(a.y - b.y) / height,
  }
}
function stop() {
  start = null
  document.body.classList.remove('dragging')
  $('box').hidden = true
}

selector.onStart(async ({ image, area }) => {
  stop()
  last = area
  place($('last'), last)
  $('again').hidden = !last
  URL.revokeObjectURL(url)
  shot.src = url = URL.createObjectURL(new Blob([image], { type: 'image/jpeg' }))
  await shot.decode().catch(() => {})
  selector.ready()
})
selector.onShown(() => requestAnimationFrame(() => requestAnimationFrame(selector.painted)))
selector.onClear(() => {
  stop()
  shot.removeAttribute('src')
  URL.revokeObjectURL(url)
})

addEventListener('pointerdown', (event) => {
  if (event.button) return
  start = point(event)
  document.body.setPointerCapture(event.pointerId)
  document.body.classList.add('dragging')
})
addEventListener('pointermove', (event) => {
  if (start) draw(event)
})
addEventListener('pointerup', (event) => {
  if (!start || event.button) return
  const area = draw(event)
  stop()
  if (area) selector.done(area)
})
addEventListener('pointercancel', stop)
addEventListener('contextmenu', (event) => {
  event.preventDefault()
  selector.done(null)
})
addEventListener('keydown', (event) => {
  if (event.key === 'Escape') selector.done(null)
  else if (event.key === 'Enter' && last && !start) selector.done(last)
})
