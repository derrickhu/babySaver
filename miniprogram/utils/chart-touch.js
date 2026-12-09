const scroll = require('./scroll')

function readTouch(event) {
  return (event && ((event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]))) || null
}

/**
 * 优先取 <canvas type="2d"> 自带的局部坐标 touch.x / touch.y，不受页面滚动偏移干扰；
 * 仅在缺失时回退到 scroll.pointIn。
 */
function canvasPoint(event, rect) {
  const touch = readTouch(event)
  if (!touch) return null
  if (Number.isFinite(touch.x) && Number.isFinite(touch.y)) {
    return { x: touch.x, y: touch.y }
  }
  return scroll.pointIn(touch, rect)
}

function inPlotY(plot, y, margin = 18) {
  if (!plot || !Number.isFinite(y)) return false
  if (!Number.isFinite(plot.top) || !Number.isFinite(plot.bottom)) return true
  return y >= plot.top - margin && y <= plot.bottom + margin
}

/**
 * 按 X 轴就近吸附数据点（手指不用死死按在折线像素上也能顺滑选中对应日期）。
 */
function nearestX(xs, x, padLeft = 18, padRight = 18) {
  if (!xs || !xs.length || !Number.isFinite(x)) return -1
  if (xs.length === 1) {
    return Math.abs(x - xs[0]) <= 52 ? 0 : -1
  }
  const minX = xs[0] - padLeft
  const maxX = xs[xs.length - 1] + padRight
  if (x < minX || x > maxX) return -1
  let best = -1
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

function vibrateLight() {
  try {
    if (typeof wx !== 'undefined' && wx.vibrateShort) {
      wx.vibrateShort({ type: 'light' })
    }
  } catch (e) {
    // ignore unsupported environments
  }
}

/**
 * 移动端图表防误触手势仲裁器：
 * 1. touchstart 绝不立即改动视图或锁死页面滚动；
 * 2. 纵向滑动优先（dy > 6 && dy >= dx * 1.05）→ 立刻让位给页面滚动；
 * 3. 横向滑动（dx > 10 && dx > dy * 1.35 且起手在绘图区）→ 锁定纵向滚动并顺滑横向浏览；
 * 4. 干净短按（位移 <= 6px）→ 仅切换本图表的非破坏性预览（再次点同一点可收起）。
 */
function createGestureTracker(options = {}) {
  const padLeft = options.padLeft != null ? options.padLeft : 18
  const padRight = options.padRight != null ? options.padRight : 18
  const yMargin = options.yMargin != null ? options.yMargin : 18
  const state = {
    mode: 'idle',
    originX: 0,
    originY: 0,
    lastX: 0,
    lastY: 0,
    startAt: 0,
    moved: false,
    lastIndex: -1,
    scrollLocked: false,
  }

  function setLock(locked) {
    if (state.scrollLocked === locked) return
    state.scrollLocked = locked
    if (typeof options.onScrollLock === 'function') options.onScrollLock(locked)
  }

  function handle(event, rect, plot, currentActive) {
    const type = event && event.type
    const point = canvasPoint(event, rect)
    if (type === 'touchstart') {
      state.mode = point ? 'pending' : 'idle'
      state.originX = point ? point.x : 0
      state.originY = point ? point.y : 0
      state.lastX = state.originX
      state.lastY = state.originY
      state.startAt = Date.now()
      state.moved = false
      state.lastIndex = currentActive != null ? currentActive : -1
      setLock(false)
      return { action: 'none' }
    }

    if (type === 'touchmove') {
      if (point) {
        state.lastX = point.x
        state.lastY = point.y
      }
      if (state.mode === 'scroll' || state.mode === 'idle' || !point || !plot || !plot.xs || !plot.xs.length) {
        return { action: 'none' }
      }
      const dx = Math.abs(point.x - state.originX)
      const dy = Math.abs(point.y - state.originY)
      if (dx > 6 || dy > 6) state.moved = true

      if (state.mode === 'pending') {
        if (dy > 6 && dy >= dx * 1.05) {
          state.mode = 'scroll'
          setLock(false)
          return { action: 'scroll' }
        }
        if (dx > 10 && dx > dy * 1.35) {
          if (!inPlotY(plot, state.originY, yMargin)) {
            state.mode = 'scroll'
            return { action: 'scroll' }
          }
          state.mode = 'scrub'
          setLock(true)
        } else {
          return { action: 'none' }
        }
      }

      if (state.mode === 'scrub') {
        const index = nearestX(plot.xs, point.x, padLeft, padRight)
        if (index >= 0 && index !== state.lastIndex) {
          state.lastIndex = index
          vibrateLight()
          if (typeof options.onScrub === 'function') options.onScrub(index)
          return { action: 'scrub', index }
        }
      }
      return { action: 'none' }
    }

    const mode = state.mode
    const moved = state.moved
    const elapsed = Date.now() - state.startAt
    const endPoint = point || { x: state.lastX, y: state.lastY }
    state.mode = 'idle'
    state.moved = false
    setLock(false)

    if (type !== 'touchend' || mode !== 'pending' || moved || elapsed >= 340) {
      return { action: 'none' }
    }
    if (!plot || !plot.xs || !plot.xs.length || !inPlotY(plot, endPoint.y, yMargin)) {
      return { action: 'none' }
    }
    const index = nearestX(plot.xs, endPoint.x, padLeft, padRight)
    if (index < 0) return { action: 'none' }

    vibrateLight()
    if (typeof options.onTap === 'function') options.onTap(index, currentActive)
    return { action: 'tap', index }
  }

  return { handle, state }
}

module.exports = {
  canvasPoint,
  inPlotY,
  nearestX,
  vibrateLight,
  createGestureTracker,
}
