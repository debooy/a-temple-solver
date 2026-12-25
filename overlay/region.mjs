// A selected area is stored as fractions of the display, so it survives a resolution or scale change.

const clamp = (n, low, high) => Math.min(high, Math.max(low, n))

// The parser reads the medallion list only when the image ends where the console does.
// Snapping makes "drag to the edge of the screen" exact.
function snapped(n, length, distance) {
  if (n <= distance) return 0
  return n >= length - distance ? length : n
}

export function dragArea(from, to, view, { snap = 24, minimum = 80 } = {}) {
  const x = [from.x, to.x].map((n) => snapped(clamp(n, 0, view.width), view.width, snap)).sort((a, b) => a - b)
  const y = [from.y, to.y]
    .map((n) => snapped(clamp(n, 0, view.height), view.height, snap))
    .sort((a, b) => a - b)
  if (x[1] - x[0] < minimum || y[1] - y[0] < minimum) return null
  return {
    x: x[0] / view.width,
    y: y[0] / view.height,
    width: (x[1] - x[0]) / view.width,
    height: (y[1] - y[0]) / view.height,
  }
}

export function validArea(area) {
  if (!area || typeof area !== 'object') return false
  const { x, y, width, height } = area
  return (
    [x, y, width, height].every(Number.isFinite) &&
    x >= 0 &&
    y >= 0 &&
    width > 0 &&
    height > 0 &&
    x + width <= 1.000001 &&
    y + height <= 1.000001
  )
}

export function cropBox(area, size) {
  const left = clamp(Math.round(area.x * size.width), 0, size.width - 1)
  const top = clamp(Math.round(area.y * size.height), 0, size.height - 1)
  const right = clamp(Math.round((area.x + area.width) * size.width), left + 1, size.width)
  const bottom = clamp(Math.round((area.y + area.height) * size.height), top + 1, size.height)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

// Keep the saved position unless its monitor is gone. Otherwise dock to the right.
export function windowBounds(saved, displays, home) {
  const reachable =
    saved &&
    ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(saved[k])) &&
    displays.some(({ workArea: a }) => {
      const across = Math.min(saved.x + saved.width, a.x + a.width) - Math.max(saved.x, a.x)
      return across >= 120 && saved.y >= a.y - 8 && saved.y <= a.y + a.height - 60
    })
  if (reachable) return { x: saved.x, y: saved.y, width: saved.width, height: saved.height }
  const { x, y, width, height } = home.workArea
  const w = Math.min(540, width)
  const h = Math.min(1300, height)
  return { x: x + width - w, y: y + Math.round((height - h) / 2), width: w, height: h }
}
