const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const { createGestureTracker, nearestX } = require('../miniprogram/utils/chart-touch')
const { drawTrend, drawSpark } = require('../miniprogram/utils/curve')
const logic = require('../miniprogram/utils/home-logic')

function fakeTouch(type, x, y) {
  return {
    type,
    touches: type === 'touchend' || type === 'touchcancel' ? [] : [{ x, y }],
    changedTouches: [{ x, y }],
  }
}

const samplePlot = {
  xs: [50, 100, 150, 200, 250],
  ys: [120, 90, 60, 80, 40],
  top: 28,
  bottom: 148,
}

test('nearestX snaps cleanly across full X columns and ignores outer axis margins', () => {
  assert.equal(nearestX(samplePlot.xs, 12, 16, 16), -1)
  assert.equal(nearestX(samplePlot.xs, 280, 16, 16), -1)
  assert.equal(nearestX(samplePlot.xs, 48, 16, 16), 0)
  assert.equal(nearestX(samplePlot.xs, 140, 16, 16), 2)
  assert.equal(nearestX(samplePlot.xs, 252, 16, 16), 4)
})

test('gesture tracker yields vertical scroll immediately without locking or selecting', () => {
  const events = []
  const tracker = createGestureTracker({
    onScrollLock: (v) => events.push(['lock', v]),
    onScrub: (idx) => events.push(['scrub', idx]),
    onTap: (idx) => events.push(['tap', idx]),
  })

  tracker.handle(fakeTouch('touchstart', 150, 120), null, samplePlot, null)
  assert.deepEqual(events, []) // touchstart must never mutate UI or lock scroll

  tracker.handle(fakeTouch('touchmove', 153, 134), null, samplePlot, null)
  tracker.handle(fakeTouch('touchmove', 156, 175), null, samplePlot, null)
  tracker.handle(fakeTouch('touchend', 156, 175), null, samplePlot, null)

  assert.equal(events.some(([kind]) => kind === 'scrub' || kind === 'tap'), false)
  assert.equal(events.some(([kind, val]) => kind === 'lock' && val === true), false)
})

test('gesture tracker locks scroll only during horizontal drag and scrubs smoothly across X', () => {
  const events = []
  const tracker = createGestureTracker({
    onScrollLock: (v) => events.push(['lock', v]),
    onScrub: (idx) => events.push(['scrub', idx]),
    onTap: (idx) => events.push(['tap', idx]),
  })

  tracker.handle(fakeTouch('touchstart', 100, 135), null, samplePlot, null)
  // Horizontal move well below curve y (40..90), still inside plot [28..148]
  tracker.handle(fakeTouch('touchmove', 122, 136), null, samplePlot, null)
  tracker.handle(fakeTouch('touchmove', 202, 137), null, samplePlot, null)
  tracker.handle(fakeTouch('touchend', 202, 137), null, samplePlot, null)

  assert.deepEqual(events, [
    ['lock', true],
    ['scrub', 1],
    ['scrub', 3],
    ['lock', false],
  ])
})

test('gesture tracker clean tap selects point for inspection and ignores outer axis margin', () => {
  const taps = []
  const tracker = createGestureTracker({
    onScrollLock: () => {},
    onScrub: () => {},
    onTap: (idx, cur) => taps.push([idx, cur]),
  })

  // Outside plot left margin (Y axis labels area)
  tracker.handle(fakeTouch('touchstart', 14, 80), null, samplePlot, null)
  tracker.handle(fakeTouch('touchend', 14, 80), null, samplePlot, null)
  assert.deepEqual(taps, [])

  // Clean tap inside plot column 2 (x=152)
  tracker.handle(fakeTouch('touchstart', 152, 100), null, samplePlot, null)
  tracker.handle(fakeTouch('touchend', 154, 101), null, samplePlot, null)
  assert.deepEqual(taps, [[2, null]])
})

test('home-logic resolves Today, Yesterday, 1st-of-month chart widening, and day stepping cleanly', () => {
  const sampleData = {
    date_key: '2026-12-09',
    month_from_date: '2026-12-01',
    month_t1_date: '2026-12-08',
    daily_trend: {
      days: ['2026-11-30', '2026-12-07', '2026-12-08'],
      total: [100, 200, 250],
      wechat: {
        total: [70, 120, 160],
        games: [{ game_key: 'duanju', display_name: '翻盘女王', revenue: [70, 120, 160] }],
      },
      douyin: {
        total: [30, 80, 90],
        games: [{ game_key: 'duanju', display_name: '翻盘女王', revenue: [30, 80, 90] }],
      },
      games: [{ game_key: 'duanju', display_name: '翻盘女王', revenue: [100, 200, 250] }],
    },
    activity_daily: {
      buckets: ['2026-11-30', '2026-12-07', '2026-12-08', '2026-12-09'],
      dau: {
        total: [500, 800, 1000, 600],
        games: [{ game_key: 'duanju', display_name: '翻盘女王', values: [500, 800, 1000, 600] }],
      },
      ad_show: {
        total: [2000, 3200, 4000, 2400],
        games: [{ game_key: 'duanju', display_name: '翻盘女王', values: [2000, 3200, 4000, 2400] }],
      },
      ad_users: {
        total: [300, 480, 620, 360],
        games: [{ game_key: 'duanju', display_name: '翻盘女王', values: [300, 480, 620, 360] }],
      },
    },
  }

  const tToday = logic.resolveDateTarget(sampleData, 'today', '')
  assert.equal(tToday.isToday, true)
  assert.equal(tToday.focusDate, '2026-12-09')

  const tYest = logic.resolveDateTarget(sampleData, 'yesterday', '')
  assert.equal(tYest.isYesterday, true)
  assert.equal(tYest.focusDate, '2026-12-08')
  assert.equal(logic.resolveChartGrain('mtd', tYest), 'mtd')

  // Stepping from Today -> Yesterday -> Day before Yesterday -> Back to Today
  const s1 = logic.stepDateTarget(sampleData, 'today', '', -1)
  assert.deepEqual(s1, { viewMode: 'yesterday', customDate: '2026-12-08' })
  const s2 = logic.stepDateTarget(sampleData, s1.viewMode, s1.customDate, -1)
  assert.deepEqual(s2, { viewMode: 'day', customDate: '2026-12-07' })
  const s3 = logic.stepDateTarget(sampleData, s2.viewMode, s2.customDate, 1)
  assert.deepEqual(s3, { viewMode: 'yesterday', customDate: '2026-12-08' })
  const s4 = logic.stepDateTarget(sampleData, s3.viewMode, s3.customDate, 1)
  assert.deepEqual(s4, { viewMode: 'today', customDate: '' })
  assert.equal(logic.stepDateTarget(sampleData, 'today', '', 1), null)

  // Yesterday revenue & activity lookup match 2026-12-08 and delta vs 2026-12-07
  const yRev = logic.lookupTotalDayRevenue(sampleData.daily_trend, 'total', '2026-12-08')
  assert.equal(yRev.primary, 250)
  assert.equal(yRev.prevPrimary, 200)
  assert.equal(yRev.wechat, 160)
  assert.equal(yRev.douyin, 90)
  assert.deepEqual(logic.computeDeltaPill(yRev.primary, yRev.prevPrimary, '较前日 '), {
    text: '较前日 +25.0%',
    up: true,
  })

  const gAct = logic.lookupGameDayActivity(sampleData.activity_daily, 'duanju', '2026-12-08')
  assert.deepEqual(gAct, { dau: 1000, ads: 4000, adUsers: 620, prevDau: 800 })
  const tAct = logic.lookupTotalDayActivity(sampleData.activity_daily, '2026-12-08')
  assert.deepEqual(tAct, { dau: 1000, ads: 4000, adUsers: 620, prevDau: 800, prevAds: 3200, prevAdUsers: 480 })

  // 1st-of-month edge case: yesterday is in previous month -> auto-widens mtd to month30
  const firstDayData = Object.assign({}, sampleData, {
    date_key: '2026-12-01',
    month_from_date: '2026-12-01',
    month_t1_date: '2026-11-30',
  })
  const firstYest = logic.resolveDateTarget(firstDayData, 'yesterday', '')
  assert.equal(logic.resolveChartGrain('mtd', firstYest), 'month30')
})

test('curve drawTrend & drawSpark run cleanly with pinned and active highlights', () => {
  const calls = []
  const ctx = {
    clearRect: () => {},
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    arcTo: () => {},
    bezierCurveTo: () => {},
    fill: () => {},
    stroke: () => {},
    fillText: (t) => calls.push(t),
    measureText: (t) => ({ width: String(t).length * 7 }),
    setTransform: () => {},
    setLineDash: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
  }

  const plot = drawTrend(ctx, 320, 180, {
    primary: [100, 150, 200],
    labels: ['12/7', '12/8', '12/9'],
    pinned: 1,
    active: 2,
    activeText: '200人',
    color: '#059669',
    axis: 'count',
  })
  assert.equal(plot.xs.length, 3)
  assert.ok(plot.left > 0 && plot.right > plot.left)
  assert.ok(calls.includes('200人'))

  const sp = drawSpark(ctx, 280, 44, [10, 20, 30], '#2563EB', -1, 1)
  assert.equal(sp.xs.length, 3)
})

test('home templates and scripts remove accidental onBlank trap and parse cleanly', () => {
  const homeJs = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/home/index.js'), 'utf8')
  const homeWxml = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/home/index.wxml'), 'utf8')
  assert.equal(homeWxml.includes('onBlank'), false, 'home/index.wxml must not bind onBlank tap trap')
  assert.equal(homeJs.includes('onBlank'), false, 'home/index.js must not have onBlank reset')
  assert.ok(homeWxml.includes('onPickYesterday'), 'home/index.wxml must expose 1-tap Yesterday')
  assert.ok(homeWxml.includes('onStepPrev'), 'home/index.wxml must expose day stepper')
  assert.ok(homeWxml.includes('onLockInspectDay'), 'home/index.wxml must expose explicit inspect lock action')
})
