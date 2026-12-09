function niceMax(max) {
  if (!(max > 0)) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(max)))
  const fraction = max / exp
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
  return nice * exp
}

function finite(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function shortAxis(value, axis) {
  if (!value) return '0'
  if (axis === 'rate') return `${Math.round(value * 100)}%`
  if (axis === 'pct') return `${Math.round(value)}%`
  if (axis === 'count') {
    if (value >= 10000) return `${(value / 10000).toFixed(value >= 100000 ? 0 : 1)}万`
    return String(Math.round(value))
  }
  if (value >= 10000) return `${(value / 10000).toFixed(value >= 100000 ? 0 : 1)}万`
  if (value >= 100) return String(Math.round(value))
  return value.toFixed(value >= 10 ? 0 : 1)
}

function segmentsOf(values, xAt, yAt) {
  const parts = []
  let current = []
  values.forEach((value, index) => {
    const n = finite(value)
    if (n === null) {
      if (current.length) parts.push(current)
      current = []
      return
    }
    current.push({ x: xAt(index), y: yAt(n), index })
  })
  if (current.length) parts.push(current)
  return parts
}

function hexAlpha(hex, alpha) {
  const raw = String(hex || '#2563EB').replace('#', '')
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function traceSmooth(ctx, pts) {
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const low = Math.min(p1.y, p2.y)
    const high = Math.max(p1.y, p2.y)
    const cp1y = Math.min(high, Math.max(low, p1.y + (p2.y - p0.y) / 6))
    const cp2y = Math.min(high, Math.max(low, p2.y - (p3.y - p1.y) / 6))
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y)
  }
}

function labelIndexes(count) {
  if (count <= 1) return [0]
  const want = count > 16 ? 5 : count > 8 ? 4 : Math.min(count, 4)
  const indexes = []
  for (let i = 0; i < want; i += 1) indexes.push(Math.round((i * (count - 1)) / (want - 1)))
  return Array.from(new Set(indexes))
}

function dot(ctx, x, y, color, radius) {
  ctx.beginPath()
  ctx.fillStyle = '#FFFFFF'
  ctx.arc(x, y, radius + 2.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.fillStyle = color
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function drawPill(ctx, x, y, text, color, width) {
  if (!text) return
  ctx.save()
  ctx.font = '600 13px -apple-system, "PingFang SC", sans-serif'
  const w = Math.ceil(ctx.measureText(String(text)).width) + 18
  const h = 24
  let left = x - w / 2
  left = Math.max(6, Math.min(left, width - w - 6))
  let top = y - h - 10
  if (top < 4) top = y + 12
  ctx.fillStyle = color
  roundRect(ctx, left, top, w, h, 8)
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(text), left + 8, top + h / 2 + 0.5)
  ctx.restore()
}

function drawTrend(ctx, width, height, spec) {
  const primary = spec.primary || []
  const overlays = spec.overlays || []
  const labels = spec.labels || []
  const active = spec.active
  const pinned = spec.pinned
  const color = spec.color || '#2563EB'
  const axis = spec.axis || 'yuan'
  const count = Math.max(labels.length, primary.length, 1)
  ctx.clearRect(0, 0, width, height)
  const pad = { l: 44, r: 14, t: 28, b: 32 }
  const plotW = Math.max(1, width - pad.l - pad.r)
  const plotH = Math.max(1, height - pad.t - pad.b)
  let max = 0
  const consider = (value) => {
    const n = finite(value)
    if (n !== null && n > max) max = n
  }
  primary.forEach(consider)
  overlays.forEach((layer) => { (layer.values || []).forEach(consider) })
  const yMax = niceMax(max)
  const xs = []
  const ys = []
  const xAt = (index) => (count <= 1 ? pad.l + plotW / 2 : pad.l + (index / (count - 1)) * plotW)
  const yAt = (value) => pad.t + plotH - (Math.max(0, value) / yMax) * plotH
  for (let i = 0; i < count; i += 1) {
    xs.push(xAt(i))
    const n = finite(primary[i])
    ys.push(n === null ? null : yAt(n))
  }

  ctx.save()
  ctx.strokeStyle = '#CBD5E1'
  ctx.lineWidth = 1
  ctx.fillStyle = '#475569'
  ctx.font = '600 12px -apple-system, "PingFang SC", sans-serif'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let tick = 0; tick <= 3; tick += 1) {
    const value = (yMax * tick) / 3
    const y = yAt(value)
    ctx.beginPath()
    ctx.moveTo(pad.l, y)
    ctx.lineTo(width - pad.r, y)
    ctx.stroke()
    ctx.fillText(shortAxis(value, axis), pad.l - 6, y)
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  labelIndexes(count).forEach((index) => {
    if (xs[index] == null) return
    ctx.fillText(labels[index] || '', xs[index], pad.t + plotH + 8)
  })
  ctx.restore()

  const primaryParts = segmentsOf(primary, xAt, yAt)
  primaryParts.forEach((pts) => {
    if (pts.length < 2) return
    const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + plotH)
    grad.addColorStop(0, hexAlpha(color, 0.3))
    grad.addColorStop(1, hexAlpha(color, 0))
    traceSmooth(ctx, pts)
    ctx.lineTo(pts[pts.length - 1].x, pad.t + plotH)
    ctx.lineTo(pts[0].x, pad.t + plotH)
    ctx.closePath()
    ctx.fillStyle = grad
    ctx.fill()
  })

  overlays.forEach((layer) => {
    segmentsOf(layer.values || [], xAt, yAt).forEach((pts) => {
      if (pts.length < 2) return
      ctx.save()
      ctx.strokeStyle = layer.color
      ctx.globalAlpha = 0.95
      ctx.lineWidth = layer.width || 1.5
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      traceSmooth(ctx, pts)
      ctx.stroke()
      ctx.restore()
    })
  })

  primaryParts.forEach((pts) => {
    if (pts.length < 2) return
    ctx.strokeStyle = color
    ctx.lineWidth = 2.6
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    traceSmooth(ctx, pts)
    ctx.stroke()
  })

  const lines = [ys]
  overlays.forEach((layer) => {
    const overlayYs = []
    const values = layer.values || []
    for (let i = 0; i < count; i += 1) {
      const n = finite(values[i])
      overlayYs.push(n === null ? null : yAt(n))
    }
    lines.push(overlayYs)
  })

  const lastPart = primaryParts[primaryParts.length - 1]
  const last = lastPart && lastPart[lastPart.length - 1]
  if (last && (active == null || active === last.index) && (pinned == null || pinned === last.index)) {
    dot(ctx, last.x, last.y, color, 3.5)
  }
  if (pinned != null && ys[pinned] != null && pinned !== active) {
    ctx.save()
    ctx.strokeStyle = hexAlpha(color, 0.36)
    ctx.lineWidth = 1.2
    if (ctx.setLineDash) ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(xs[pinned], pad.t)
    ctx.lineTo(xs[pinned], pad.t + plotH)
    ctx.stroke()
    ctx.restore()
    ctx.beginPath()
    ctx.fillStyle = hexAlpha(color, 0.18)
    ctx.arc(xs[pinned], ys[pinned], 9, 0, Math.PI * 2)
    ctx.fill()
    dot(ctx, xs[pinned], ys[pinned], color, 4.5)
  }
  if (active != null && ys[active] != null) {
    ctx.save()
    ctx.strokeStyle = hexAlpha(color, 0.55)
    ctx.lineWidth = 1.2
    if (ctx.setLineDash) ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(xs[active], pad.t)
    ctx.lineTo(xs[active], pad.t + plotH)
    ctx.stroke()
    ctx.restore()
    ctx.beginPath()
    ctx.fillStyle = hexAlpha(color, 0.16)
    ctx.arc(xs[active], ys[active], 10, 0, Math.PI * 2)
    ctx.fill()
    dot(ctx, xs[active], ys[active], color, 5.5)
    if (spec.activeText) drawPill(ctx, xs[active], ys[active], spec.activeText, color, width)
  }

  return { xs, ys, lines, top: pad.t, bottom: pad.t + plotH, left: pad.l, right: width - pad.r }
}

function distToSegment(x1, y1, x2, y2, x, y) {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy
  if (!(len2 > 0)) return { dist: Math.hypot(x - x1, y - y1), t: 0 }
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2))
  return { dist: Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t)), t }
}

/**
 * 点到折线的最近点。ys 可以是一条线，或同 x 的多条线（合计 / 微信 / 抖音）。
 * 命中落在两点之间时，归到更近的那个数据点，返回的就是这个点的真实下标。
 * 离所有线都超过 maxDist 时返回 -1，避免点到空白却显示邻近日。
 */
function nearestOnCurve(xs, ys, x, y, maxDist) {
  const lines = ys && ys.length && Array.isArray(ys[0]) ? ys : [ys || []]
  let best = -1
  let dist = maxDist
  const consider = (index, gap) => {
    if (index < 0 || !(gap <= dist)) return
    dist = gap
    best = index
  }
  lines.forEach((line) => {
    if (!line) return
    for (let i = 0; i < xs.length; i += 1) {
      if (line[i] == null || xs[i] == null) continue
      consider(i, Math.hypot(xs[i] - x, line[i] - y))
    }
    for (let i = 0; i < xs.length - 1; i += 1) {
      if (line[i] == null || line[i + 1] == null || xs[i] == null || xs[i + 1] == null) continue
      const proj = distToSegment(xs[i], line[i], xs[i + 1], line[i + 1], x, y)
      consider(proj.t < 0.5 ? i : i + 1, proj.dist)
    }
  })
  return best
}

function drawSpark(ctx, width, height, values, color, active, pinned) {
  ctx.clearRect(0, 0, width, height)
  const series = values || []
  if (!series.length || width < 4 || height < 4) return { xs: [], ys: [], top: 0, bottom: height }
  const pad = 5
  let max = 0
  series.forEach((value) => { if (value > max) max = value })
  if (!(max > 0)) max = 1
  const yAt = (value) => height - pad - (Math.max(0, value) / max) * (height - pad * 2)
  const xAt = (index) => (
    series.length <= 1 ? width / 2 : pad + (index / (series.length - 1)) * (width - pad * 2)
  )
  const pts = series.map((value, index) => ({ x: xAt(index), y: yAt(value || 0) }))
  if (pts.length >= 2) {
    const grad = ctx.createLinearGradient(0, pad, 0, height)
    grad.addColorStop(0, hexAlpha(color, 0.22))
    grad.addColorStop(1, hexAlpha(color, 0))
    traceSmooth(ctx, pts)
    ctx.lineTo(pts[pts.length - 1].x, height - 1)
    ctx.lineTo(pts[0].x, height - 1)
    ctx.closePath()
    ctx.fillStyle = grad
    ctx.fill()
    ctx.strokeStyle = color
    ctx.lineWidth = 1.6
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    traceSmooth(ctx, pts)
    ctx.stroke()
  }
  if (pinned != null && pinned >= 0 && pinned !== active && pts[pinned]) {
    const p = pts[pinned]
    ctx.save()
    ctx.strokeStyle = hexAlpha(color, 0.35)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(p.x, pad)
    ctx.lineTo(p.x, height - pad)
    ctx.stroke()
    ctx.restore()
    dot(ctx, p.x, p.y, color, 2.9)
  }
  const picked = active != null && active >= 0 ? pts[active] : pts[pts.length - 1]
  if (picked && active != null && active >= 0) {
    ctx.save()
    ctx.strokeStyle = hexAlpha(color, 0.5)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(picked.x, pad)
    ctx.lineTo(picked.x, height - pad)
    ctx.stroke()
    ctx.restore()
  }
  if (picked && (pinned == null || pinned < 0 || (active != null && active >= 0))) {
    dot(ctx, picked.x, picked.y, color, active != null && active >= 0 ? 3.2 : 2.2)
  }
  return { xs: pts.map((point) => point.x), ys: pts.map((point) => point.y), top: 0, bottom: height }
}

function nearest(xs, x) {
  let best = 0
  let dist = Infinity
  for (let i = 0; i < xs.length; i += 1) {
    const gap = Math.abs(xs[i] - x)
    if (gap < dist) {
      dist = gap
      best = i
    }
  }
  return best
}

module.exports = {
  niceMax,
  drawTrend,
  drawSpark,
  nearest,
  nearestOnCurve,
}
