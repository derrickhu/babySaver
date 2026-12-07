const api = require('../../utils/api')
const icons = require('../../utils/game-icon')
const auth = require('../../utils/auth')
const filterStore = require('../../utils/filter')
const { drawTrend, nearestOnCurve } = require('../../utils/curve')
const { formatNum, formatYuan } = require('../../utils/format')
const session = require('../../utils/session')
const scroll = require('../../utils/scroll')
const diag = require('../../utils/diag')

const COLORS = {
  total: '#2563EB',
  wechat: '#059669',
  douyin: '#E11D48',
}

function dayLabel(value) {
  const parts = String(value || '').split('-')
  if (parts.length < 3) return value
  return `${Number(parts[1])}/${Number(parts[2])}`
}

function dayLong(value) {
  const parts = String(value || '').split('-')
  if (parts.length < 3) return value
  return `${Number(parts[1])}月${Number(parts[2])}日`
}

function monthLabel(value) {
  const parts = String(value || '').split('-')
  if (parts.length < 2) return value
  return `${parts[0].slice(2)}年${Number(parts[1])}月`
}

function monthLong(value) {
  const parts = String(value || '').split('-')
  if (parts.length < 2) return value
  return `${parts[0]}年${Number(parts[1])}月`
}

function pickAt(values, indexes) {
  return indexes.map((index) => (values || [])[index] || 0)
}

function pickGames(games, indexes) {
  return (games || []).map((game) => ({
    game_key: game.game_key,
    display_name: game.display_name,
    revenue: pickAt(game.revenue, indexes),
  }))
}

function sliceDaily(daily, indexes) {
  const days = (daily && daily.days) || []
  return {
    days: indexes.map((index) => days[index]),
    total: pickAt(daily && daily.total, indexes),
    games: pickGames(daily && daily.games, indexes),
    wechat: {
      total: pickAt(daily && daily.wechat && daily.wechat.total, indexes),
      games: pickGames(daily && daily.wechat && daily.wechat.games, indexes),
    },
    douyin: {
      total: pickAt(daily && daily.douyin && daily.douyin.total, indexes),
      games: pickGames(daily && daily.douyin && daily.douyin.games, indexes),
    },
  }
}

function zeroGames(list) {
  return (list || []).map((game) => ({
    game_key: game.game_key,
    display_name: game.display_name,
    revenue: [0],
  }))
}

function oneDay(data, dateKey) {
  const daily = data.daily_trend
  const days = (daily && daily.days) || []
  const index = dateKey ? days.indexOf(dateKey) : -1
  if (index >= 0) return sliceDaily(daily, [index])
  const games = zeroGames((daily && daily.games) || data.games)
  return {
    days: dateKey ? [dateKey] : [],
    total: [0],
    games,
    wechat: {
      total: [0],
      games: zeroGames(daily && daily.wechat && daily.wechat.games),
    },
    douyin: {
      total: [0],
      games: zeroGames(daily && daily.douyin && daily.douyin.games),
    },
  }
}

function trendSource(data, grain) {
  if (grain === 'year') return { source: data.monthly_trend, byMonth: true }
  const daily = data.daily_trend
  if (grain === 'month30') return { source: daily, byMonth: false }
  if (grain === 'yesterday') return { source: oneDay(data, data.month_t1_date), byMonth: false }
  const days = (daily && daily.days) || []
  const monthKey = String(data.month_from_date || '').slice(0, 7)
  const indexes = []
  days.forEach((day, index) => {
    if (monthKey && String(day).slice(0, 7) === monthKey) indexes.push(index)
  })
  return { source: sliceDaily(daily, indexes), byMonth: false }
}

function seriesBundle(data, channel, grain) {
  const empty = {
    buckets: [], labels: [], longLabels: [], primary: [], total: [], wechat: [], douyin: [],
    games: [], wechatGames: [], douyinGames: [], byMonth: false,
  }
  const picked = trendSource(data, grain)
  const source = picked.source
  if (!source) return empty
  const byMonth = picked.byMonth
  const buckets = (byMonth ? source.months : source.days) || []
  const total = source.total || []
  const wechat = (source.wechat && source.wechat.total) || []
  const douyin = (source.douyin && source.douyin.total) || []
  const wechatGames = (source.wechat && source.wechat.games) || []
  const douyinGames = (source.douyin && source.douyin.games) || []
  const games = channel === 'wechat' ? wechatGames : channel === 'douyin' ? douyinGames : (source.games || [])
  const primary = channel === 'wechat' ? wechat : channel === 'douyin' ? douyin : total
  return {
    buckets,
    labels: buckets.map((bucket) => (byMonth ? monthLabel(bucket) : dayLabel(bucket))),
    longLabels: buckets.map((bucket) => (byMonth ? monthLong(bucket) : dayLong(bucket))),
    primary,
    total,
    wechat,
    douyin,
    games,
    wechatGames,
    douyinGames,
    byMonth,
  }
}

function findRevenue(games, gameKey) {
  const found = (games || []).find((item) => item.game_key === gameKey)
  return (found && found.revenue) || []
}

function atSeries(games, gameKey, index) {
  const found = (games || []).find((item) => item.game_key === gameKey)
  const values = (found && (found.values || found.revenue)) || []
  const n = Number(values[index])
  return Number.isFinite(n) ? n : 0
}

const RANGE_NAME = { yesterday: '昨日', mtd: '当月', month30: '近一月', year: '近一年' }

function channelSeries(daily, channel) {
  if (!daily) return []
  if (channel === 'wechat') return (daily.wechat && daily.wechat.total) || []
  if (channel === 'douyin') return (daily.douyin && daily.douyin.total) || []
  return daily.total || []
}

function dayNote(data, channel, dateKey, missingText) {
  const daily = data.daily_trend
  const days = (daily && daily.days) || []
  const index = dateKey ? days.indexOf(dateKey) : -1
  if (index < 0) return { text: missingText, up: true }
  const series = channelSeries(daily, channel)
  const curr = Number(series[index]) || 0
  const prev = index > 0 ? Number(series[index - 1]) || 0 : 0
  if (!prev) return { text: `¥${formatYuan(curr)}`, up: curr >= 0 }
  const pct = ((curr - prev) / prev) * 100
  const sign = pct > 0 ? '+' : ''
  return {
    text: `¥${formatYuan(curr)} · 较前一日 ${sign}${pct.toFixed(1)}%`,
    up: pct >= 0,
  }
}

function endNote(values, byMonth) {
  if (!values || values.length < 2) return { text: '', up: true }
  const curr = Number(values[values.length - 1]) || 0
  const prev = Number(values[values.length - 2]) || 0
  const word = byMonth ? '较上月' : '较前一日'
  if (!prev) return { text: `最新 ¥${formatYuan(curr)}`, up: curr >= 0 }
  const pct = ((curr - prev) / prev) * 100
  const sign = pct > 0 ? '+' : ''
  return {
    text: `最新 ¥${formatYuan(curr)} · ${word} ${sign}${pct.toFixed(1)}%`,
    up: pct >= 0,
  }
}

function sum(values) {
  return (values || []).reduce((total, value) => total + (Number(value) || 0), 0)
}

function average(values) {
  if (!values || !values.length) return 0
  return Math.round(sum(values) / values.length)
}

function sliceMetric(metric, indexes) {
  if (!metric) return { total: [], games: [] }
  return {
    total: pickAt(metric.total, indexes),
    games: (metric.games || []).map((game) => ({
      game_key: game.game_key,
      display_name: game.display_name,
      values: pickAt(game.values, indexes),
    })),
  }
}

function sliceActivity(source, indexes) {
  const buckets = (source && source.buckets) || []
  return {
    buckets: indexes.map((index) => buckets[index]),
    dau: sliceMetric(source && source.dau, indexes),
    ad_show: sliceMetric(source && source.ad_show, indexes),
  }
}

function activitySource(data, grain) {
  if (grain === 'year') return { source: data.activity_monthly, byMonth: true }
  const daily = data.activity_daily
  if (grain === 'month30') return { source: daily, byMonth: false }
  if (grain === 'yesterday') {
    const buckets = (daily && daily.buckets) || []
    const index = data.month_t1_date ? buckets.indexOf(data.month_t1_date) : -1
    return { source: sliceActivity(daily, index >= 0 ? [index] : []), byMonth: false }
  }
  const buckets = (daily && daily.buckets) || []
  const monthKey = String(data.month_from_date || '').slice(0, 7)
  const indexes = []
  buckets.forEach((day, index) => {
    if (monthKey && String(day).slice(0, 7) === monthKey) indexes.push(index)
  })
  return { source: sliceActivity(daily, indexes), byMonth: false }
}

function activityBundle(data, grain, metric) {
  const empty = { buckets: [], labels: [], longLabels: [], primary: [], byMonth: false }
  if (!data) return empty
  const picked = activitySource(data, grain)
  const source = picked.source
  if (!source) return empty
  const branch = metric === 'ads' ? source.ad_show : source.dau
  const buckets = source.buckets || []
  const byMonth = picked.byMonth
  return {
    buckets,
    labels: buckets.map((bucket) => (byMonth ? monthLabel(bucket) : dayLabel(bucket))),
    longLabels: buckets.map((bucket) => (byMonth ? monthLong(bucket) : dayLong(bucket))),
    primary: (branch && branch.total) || [],
    dauGames: (source.dau && source.dau.games) || [],
    adsGames: (source.ad_show && source.ad_show.games) || [],
    dauTotal: (source.dau && source.dau.total) || [],
    adsTotal: (source.ad_show && source.ad_show.total) || [],
    byMonth,
  }
}

function clockOf(label) {
  const text = String(label || '')
  const time = text.indexOf(' ') >= 0 ? text.split(' ').pop() : text
  return time || text
}

function onlineBundle(data) {
  const online = data && data.online_today
  const buckets = (online && online.buckets) || []
  const total = (online && online.total) || []
  let peak = 0
  let peakLabel = ''
  total.forEach((value, index) => {
    const n = Number(value) || 0
    if (n >= peak) {
      peak = n
      peakLabel = buckets[index] || ''
    }
  })
  const now = Number(data && data.online_now)
  return {
    labels: buckets.map(clockOf),
    longLabels: buckets,
    primary: total,
    games: (online && online.games) || [],
    peak,
    peakLabel,
    now: Number.isFinite(now) ? now : (total.length ? Number(total[total.length - 1]) || 0 : 0),
  }
}

function todayTotals(data) {
  const games = (data && data.games) || []
  const dau = Number(data && data.today_total_dau)
  const ads = Number(data && data.today_total_ad_show)
  return {
    dau: Number.isFinite(dau) ? dau : games.reduce((total, game) => total + (Number(game.total_dau) || 0), 0),
    ads: Number.isFinite(ads) ? ads : games.reduce((total, game) => total + (Number(game.total_ad_show) || 0), 0),
  }
}

function sizeCanvas(canvas, cssWidth, cssHeight, dpr) {
  const width = Math.round(cssWidth * dpr)
  const height = Math.round(cssHeight * dpr)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
}

function leadPlatform(platforms) {
  let best = platforms[0]
  platforms.forEach((item) => {
    if (!best || item.dau > best.dau) best = item
  })
  return (best && best.platform) || 'wechat'
}

Page({
  data: {
    loading: true,
    refreshing: false,
    error: '',
    empty: false,
    pinned: false,
    heroLabel: '当月收入',
    heroValue: '-',
    heroWx: '-',
    heroDy: '-',
    trendNote: '',
    trendUp: true,
    channel: 'total',
    grain: 'mtd',
    gamesNote: '按当日日活',
    chartTitle: '当月收入',
    focused: false,
    scrubHint: '点曲线看某一天',
    rangeText: '-',
    sparkColor: COLORS.total,
    tip: { show: false, left: 0, top: 0, date: '', value: '' },
    labels: [],
    sparkKey: '',
    sparkIndex: -1,
    games: [],
    activityMetric: 'dau',
    dauKpiLabel: '今日总日活',
    adsKpiLabel: '今日总曝光',
    todayDau: '-',
    todayAds: '-',
    activityCurveText: '',
    activityEmpty: false,
    activityHint: '点曲线看某一天',
    activityTip: { show: false, left: 0, top: 0, date: '', value: '' },
    onlineNow: '-',
    onlinePeak: '',
    onlinePeakAt: '',
    onlineEmpty: false,
    onlineHint: '点曲线看某一时刻，点空白取消',
    onlineTip: { show: false, left: 0, top: 0, date: '', value: '' },
  },

  onShow() {
    diag.log('home-onShow')
    auth.selectTab(this, 0)
    wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })
    this.load()
  },

  onReady() {
    diag.log('home-onReady')
  },

  onShareAppMessage() {
    const value = this.data.heroValue
    return {
      title: value && value !== '-' ? `经分 ¥${value}` : '经分',
      path: '/pages/home/index',
    }
  },

  onShareTimeline() {
    const value = this.data.heroValue
    return { title: value && value !== '-' ? `经分 ¥${value}` : '经分' }
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  onPageScroll(event) {
    scroll.set(event.scrollTop)
  },

  onChannel(event) {
    this._channel = event.currentTarget.dataset.v
    this.refreshView()
  },

  onGrain(event) {
    const next = event.currentTarget.dataset.v
    if (!next || next === this._grain) return
    this._grain = next
    this._focusBucket = ''
    this._active = null
    this._activityActive = null
    this._onlineActive = null
    this._sparkKey = ''
    this._sparkIndex = -1
    this.refreshView()
  },

  onHold() {},

  onBlank() {
    if (this._pickedAt && Date.now() - this._pickedAt < 350) return
    if (!this._focusBucket && this._active == null && !this._sparkKey && this._activityActive == null && this._onlineActive == null) return
    this._focusBucket = ''
    this._active = null
    this._sparkKey = ''
    this._sparkIndex = -1
    this._activityActive = null
    this._onlineActive = null
    this.refreshView()
  },

  localTouch(event, rect) {
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0])
    return scroll.pointIn(touch, rect)
  },

  hitIndex(plot, point) {
    if (!point || !plot || !plot.xs || !plot.xs.length) return -1
    return nearestOnCurve(plot.xs, plot.lines || plot.ys, point.x, point.y, 36)
  },

  trackScrub(event, rect, plot, onHit) {
    const point = this.localTouch(event, rect)
    const index = this.hitIndex(plot, point)
    if (event.type === 'touchstart') {
      this._originX = point ? point.x : 0
      this._originY = point ? point.y : 0
      this._moved = false
      this._scrollGesture = false
      this._tracking = index >= 0
      this._pendingIndex = index
      return
    }
    if (event.type === 'touchmove') {
      if (point) {
        const dx = Math.abs(point.x - this._originX)
        const dy = Math.abs(point.y - this._originY)
        if (dx > 8 || dy > 8) this._moved = true
        if (dy > 10 && dy > dx) this._scrollGesture = true
      }
      if (this._scrollGesture || !this._tracking || index < 0) return
      this._pendingIndex = index
      onHit(index)
      return
    }
    const tracking = this._tracking
    const moved = this._moved
    const scrollGesture = this._scrollGesture
    const pending = this._pendingIndex
    this._tracking = false
    this._moved = false
    this._scrollGesture = false
    if (event.type === 'touchcancel' || scrollGesture) return
    if (tracking && pending >= 0) onHit(pending)
    else if (!tracking && !moved) this.onBlank()
  },

  selectDay(bucket, spark) {
    const sameDay = this._focusBucket === bucket && this._onlineActive == null
    const sameSpark = !spark
      ? !this._sparkKey
      : this._sparkKey === spark.key && this._sparkIndex === spark.index
    if (!bucket || (sameDay && sameSpark)) return
    this._focusBucket = bucket
    this._onlineActive = null
    this._sparkKey = spark ? spark.key : ''
    this._sparkIndex = spark ? spark.index : -1
    this._pickedAt = Date.now()
    try { wx.vibrateShort({ type: 'light' }) } catch (error) { /* 模拟器可能没有振动 */ }
    this.refreshView()
  },

  selectOnline(index) {
    if (this._onlineActive === index && !this._focusBucket) return
    this._focusBucket = ''
    this._active = null
    this._activityActive = null
    this._onlineActive = index
    this._sparkKey = ''
    this._sparkIndex = -1
    this._pickedAt = Date.now()
    try { wx.vibrateShort({ type: 'light' }) } catch (error) { /* 模拟器可能没有振动 */ }
    this.refreshView()
  },

  onActivity(event) {
    const next = event.currentTarget.dataset.v
    if (!next || next === this._activityMetric) return
    this._activityMetric = next
    this._activityActive = null
    this.refreshView()
  },

  onActivityScrub(event) {
    this.trackScrub(event, this._activityRect, this._activityPlot, (index) => {
      const bucket = this._activityBundle && this._activityBundle.buckets[index]
      if (bucket) this.selectDay(bucket)
    })
  },

  onOnlineScrub(event) {
    this.trackScrub(event, this._onlineRect, this._onlinePlot, (index) => {
      this.selectOnline(index)
    })
  },

  onScrub(event) {
    this.trackScrub(event, this._trendRect, this._plot, (index) => {
      const bucket = this._bundle && this._bundle.buckets[index]
      if (bucket) this.selectDay(bucket)
    })
  },

  onSpark(event) {
    const key = event.currentTarget.dataset.key
    const index = Number(event.detail.index)
    const bucket = this._bundle && this._bundle.buckets[index]
    if (!key || !bucket || !Number.isInteger(index)) return
    this.selectDay(bucket, { key, index })
  },

  onGame(event) {
    const key = event.currentTarget.dataset.key
    const game = (this.data.games || []).find((item) => item.key === key)
    filterStore.write({
      gameKey: key,
      platform: (game && game.leadPlatform) || 'wechat',
      windowKey: 'today',
    })
    wx.switchTab({ url: '/pages/dashboard/index' })
  },

  onPlatform(event) {
    const key = event.currentTarget.dataset.key
    const platform = event.currentTarget.dataset.platform
    filterStore.write({ gameKey: key, platform, windowKey: 'today' })
    wx.switchTab({ url: '/pages/dashboard/index' })
  },

  onRelease(event) {
    const key = event.currentTarget.dataset.key
    if (!key) return
    wx.navigateTo({ url: `/pages/release-detail/index?gameKey=${encodeURIComponent(key)}` })
  },

  onIconError(event) {
    const key = event.currentTarget.dataset.key
    if (!key) return
    const current = ((this.data.games || []).find((item) => item.key === key) || {}).icon || ''
    icons.ensure([key]).then(() => {
      let src = icons.savedSrc(key)
      if (!src || src === current) src = icons.markBroken(key)
      const games = (this.data.games || []).map((item) => (
        item.key === key ? Object.assign({}, item, { icon: src }) : item
      ))
      this.setData({ games })
    })
  },

  syncIcons() {
    const keys = ((this._raw && this._raw.games) || []).map((game) => game.game_key).filter(Boolean)
    const mark = keys.join(',')
    if (!mark || this._iconMark === mark) return
    this._iconMark = mark
    icons.ensure(keys).then(() => {
      if (this._iconMark !== mark) return
      const current = this.data.games || []
      let changed = false
      const games = current.map((item) => {
        const src = icons.displaySrc(item.key)
        if (!src || src === item.icon) return item
        changed = true
        return Object.assign({}, item, { icon: src })
      })
      if (changed) this.setData({ games })
    })
  },

  refreshView() {
    const data = this._raw
    if (!data) return
    const channel = this._channel || 'total'
    const grain = this._grain || 'mtd'
    const bundle = seriesBundle(data, channel, grain)
    this._bundle = bundle
    const note = grain === 'yesterday'
      ? dayNote(data, channel, data.month_t1_date, '还没有昨日结算')
      : endNote(bundle.primary, bundle.byMonth)
    const rangeName = RANGE_NAME[grain] || '当月'
    const dayWord = bundle.byMonth ? '月' : '天'
    const activityMetric = this._activityMetric || 'dau'
    const activity = activityBundle(data, grain, activityMetric)
    this._activityBundle = activity
    const today = todayTotals(data)
    const online = onlineBundle(data)
    this._onlineBundle = online
    if (!online.primary.length) this._onlineActive = null
    else if (this._onlineActive != null && this._onlineActive >= online.primary.length) {
      this._onlineActive = online.primary.length - 1
    }
    let focusBucket = this._onlineActive != null ? '' : (this._focusBucket || '')
    let revenueIndex = focusBucket ? bundle.buckets.indexOf(focusBucket) : -1
    let activityIndex = focusBucket ? activity.buckets.indexOf(focusBucket) : -1
    if (focusBucket && revenueIndex < 0 && activityIndex < 0) {
      focusBucket = ''
      revenueIndex = -1
      activityIndex = -1
    }
    this._focusBucket = focusBucket
    this._active = revenueIndex >= 0 ? revenueIndex : null
    this._activityActive = activityIndex >= 0 ? activityIndex : null
    const focused = !!focusBucket
    const pinned = this._active != null
    const activityCurveText = activity.buckets.length === 0
      ? ''
      : activityMetric === 'ads'
        ? `曲线区间合计 ${formatNum(sum(activity.primary))} 次`
        : activity.byMonth
          ? `曲线最新月活 ${formatNum(activity.primary[activity.primary.length - 1] || 0)} 人`
          : activity.primary.length <= 1
            ? `曲线 ${formatNum(activity.primary[0] || 0)} 人`
            : `曲线日均 ${formatNum(average(activity.primary))} 人`
    const hero = pinned
      ? this.pointHero(bundle, revenueIndex, channel)
      : focused
        ? {
          heroLabel: `${activity.longLabels[activityIndex] || focusBucket} · 收入未结算`,
          heroValue: '-',
          heroWx: '-',
          heroDy: '-',
        }
        : this.rangeHero(data, bundle, grain, channel)
    const dayName = focused
      ? (revenueIndex >= 0 ? bundle.longLabels[revenueIndex] : activity.longLabels[activityIndex])
      : ''
    const games = (data.games || []).map((game) => {
      const revenueSeries = findRevenue(bundle.games, game.game_key)
      const wxSeries = findRevenue(bundle.wechatGames, game.game_key)
      const dySeries = findRevenue(bundle.douyinGames, game.game_key)
      let revenueNum = sum(revenueSeries)
      let revLabel = rangeName
      let dauNum = Number(game.total_dau) || 0
      let adsNum = Number(game.total_ad_show) || 0
      let meta = `今日日活 ${formatNum(dauNum)} · 曝光 ${formatNum(adsNum)}`
      const sortOrder = Number(game.total_dau) || 0
      let sortRevenue = revenueNum
      let sortDau = dauNum
      if (focused) {
        if (revenueIndex >= 0) {
          revenueNum = Number(revenueSeries[revenueIndex]) || 0
          revLabel = bundle.labels[revenueIndex] || dayName
          sortRevenue = revenueNum
        } else {
          revenueNum = null
          revLabel = '当天未结算'
          sortRevenue = -1
        }
        if (activityIndex >= 0 && !this._sparkKey) {
          dauNum = atSeries(activity.dauGames, game.game_key, activityIndex)
          adsNum = atSeries(activity.adsGames, game.game_key, activityIndex)
          sortDau = dauNum
          meta = `${dayName} 日活 ${formatNum(dauNum)} · 曝光 ${formatNum(adsNum)}`
        } else if (!this._sparkKey) {
          meta = dayName
        }
      }
      if (this._onlineActive != null) {
        const onlineNum = atSeries(online.games, game.game_key, this._onlineActive)
        meta = `${online.longLabels[this._onlineActive] || online.labels[this._onlineActive] || ''} 在线 ${formatNum(onlineNum)}`
        sortDau = onlineNum
      }
      const platforms = (game.platforms || []).map((item) => {
        const dau = Number(item.dau) || 0
        const ads = Number(item.ad_show_cnt) || 0
        let revenueNum = null
        if (item.platform === 'wechat' || item.platform === 'douyin') {
          const series = item.platform === 'wechat' ? wxSeries : dySeries
          if (focused && revenueIndex < 0) revenueNum = null
          else revenueNum = revenueIndex >= 0 ? Number(series[revenueIndex]) || 0 : sum(series)
        }
        if (!(dau > 0 || ads > 0 || (revenueNum != null && revenueNum > 0))) return null
        return {
          platform: item.platform,
          label: item.label === 'TapTap' ? '塔普' : item.label,
          dau: formatNum(dau),
          ads: formatNum(ads),
          revenueText: revenueNum == null ? '—' : `¥${formatYuan(revenueNum)}`,
        }
      }).filter(Boolean)
      return {
        key: game.game_key,
        name: game.display_name,
        mark: String(game.display_name || '?').slice(0, 1),
        icon: icons.displaySrc(game.game_key),
        meta,
        revenueText: revenueNum == null ? '—' : `¥${formatYuan(revenueNum)}`,
        revLabel,
        spark: revenueSeries,
        platforms,
        leadPlatform: leadPlatform(game.platforms || []),
        sortOrder,
        sortRevenue,
        sortDau,
      }
    }).sort((a, b) => (
      (b.sortOrder - a.sortOrder) || a.name.localeCompare(b.name, 'zh-CN')
    )).map((game, index) => Object.assign(game, { delay: `${index * 40}ms` }))
    const dauKpi = focused && activityIndex >= 0 ? Number(activity.dauTotal[activityIndex]) || 0 : today.dau
    const adsKpi = focused && activityIndex >= 0 ? Number(activity.adsTotal[activityIndex]) || 0 : today.ads
    this.setData(Object.assign({
      channel,
      grain,
      pinned,
      focused: focused || this._onlineActive != null,
      chartTitle: `${rangeName}收入`,
      scrubHint: bundle.buckets.length <= 1 ? '' : `点曲线看这一${dayWord}，点空白取消`,
      labels: bundle.labels,
      longLabels: bundle.longLabels,
      sparkKey: this._sparkKey || '',
      sparkIndex: this._sparkIndex == null ? -1 : this._sparkIndex,
      rangeText: formatYuan(sum(bundle.primary)),
      trendNote: pinned ? '' : note.text,
      trendUp: note.up,
      sparkColor: COLORS[channel] || COLORS.total,
      empty: bundle.buckets.length === 0,
      gamesNote: '按当日日活',
      games,
      tip: pinned ? this.data.tip : { show: false, left: 0, top: 0, date: '', value: '', extra: '' },
      activityMetric,
      dauKpiLabel: focused && activityIndex >= 0 ? `${activity.longLabels[activityIndex]}日活` : '今日总日活',
      adsKpiLabel: focused && activityIndex >= 0 ? `${activity.longLabels[activityIndex]}曝光` : '今日总曝光',
      todayDau: formatNum(dauKpi),
      todayAds: formatNum(adsKpi),
      activityCurveText,
      activityEmpty: activity.buckets.length === 0,
      activityHint: activity.buckets.length <= 1
        ? '时间跟上面的昨日、当月一致'
        : `点曲线看这一${activity.byMonth ? '月' : '天'}，点空白取消`,
      activityTip: this._activityActive != null ? this.data.activityTip : { show: false, left: 0, top: 0, date: '', value: '' },
      onlineNow: formatNum(online.now),
      onlinePeak: online.primary.length ? formatNum(online.peak) : '',
      onlinePeakAt: online.peakLabel ? clockOf(online.peakLabel) : '',
      onlineEmpty: online.primary.length === 0,
      onlineHint: online.primary.length <= 1 ? '' : '点曲线看某一时刻，点空白取消',
      onlineTip: this._onlineActive != null ? this.data.onlineTip : { show: false, left: 0, top: 0, date: '', value: '' },
    }, hero), () => {
      this.drawChart()
      this.drawActivityChart()
      this.drawOnlineChart()
      this.syncIcons()
    })
  },

  rangeHero(data, bundle, grain, channel) {
    const rangeName = RANGE_NAME[grain] || '当月'
    const scope = channel === 'wechat' ? '微信' : channel === 'douyin' ? '抖音' : ''
    const until = grain === 'mtd' && data.month_t1_date
      ? ` · 截至 ${data.month_t1_date}`
      : grain === 'yesterday' && data.month_t1_date
        ? ` · ${data.month_t1_date}`
        : ''
    return {
      heroLabel: `${rangeName}${scope}收入${until}`,
      heroValue: formatYuan(sum(bundle.primary)),
      heroWx: formatYuan(sum(bundle.wechat)),
      heroDy: formatYuan(sum(bundle.douyin)),
    }
  },

  pointHero(bundle, index, channel) {
    const channelName = channel === 'wechat' ? '微信' : channel === 'douyin' ? '抖音' : '收入'
    return {
      heroLabel: `${bundle.longLabels[index] || ''} · ${channelName}`,
      heroValue: formatYuan(bundle.primary[index] || 0),
      heroWx: formatYuan(bundle.wechat[index] || 0),
      heroDy: formatYuan(bundle.douyin[index] || 0),
    }
  },

  ensureCanvas() {
    if (this._ctx && this._cssWidth) return Promise.resolve()
    return new Promise((resolve) => {
      wx.createSelectorQuery().in(this).select('#trend').fields({ node: true, size: true }).exec((res) => {
        const info = res && res[0]
        if (!info || !info.node || !info.width) {
          resolve()
          return
        }
        this._canvas = info.node
        this._ctx = info.node.getContext('2d')
        this._cssWidth = info.width
        this._cssHeight = info.height
        resolve()
      })
    })
  },

  drawChart() {
    const seq = (this._drawSeq || 0) + 1
    this._drawSeq = seq
    const bundle = this._bundle
    return this.ensureCanvas().then(() => {
      if (seq !== this._drawSeq || !this._ctx || !bundle || !this._cssWidth) return
      const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2
      sizeCanvas(this._canvas, this._cssWidth, this._cssHeight, dpr)
      this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const channel = this._channel || 'total'
      const overlays = channel === 'total'
        ? [
          { values: bundle.wechat, color: COLORS.wechat, width: 1.5 },
          { values: bundle.douyin, color: COLORS.douyin, width: 1.5 },
        ]
        : []
      this._plot = drawTrend(this._ctx, this._cssWidth, this._cssHeight, {
        primary: bundle.primary,
        overlays,
        labels: bundle.labels,
        active: this._active,
        color: COLORS[channel] || COLORS.total,
      })
      this.rememberRect('#trend', '_trendRect')
      this.placeTip()
    })
  },

  rememberRect(selector, field) {
    wx.createSelectorQuery().in(this).select(selector).boundingClientRect((rect) => {
      if (!rect || !rect.width) return
      rect.scrollTop = scroll.get()
      this[field] = rect
    }).exec()
  },

  placeTip() {
    if (this._active == null || !this._plot || !this._bundle) return
    const index = this._active
    const x = this._plot.xs[index]
    const y = this._plot.ys[index]
    if (x == null) return
    const bundle = this._bundle
    const channel = this._channel || 'total'
    const tipW = channel === 'total' ? 168 : 120
    const width = this._cssWidth || 300
    let left = x - tipW / 2
    left = Math.max(8, Math.min(left, width - tipW - 8))
    let top = y - (channel === 'total' ? 72 : 54)
    if (top < 4) top = y + 16
    const value = formatYuan(bundle.primary[index] || 0)
    this.setData({
      tip: {
        show: true,
        left,
        top,
        date: bundle.longLabels[index] || '',
        value,
        extra: channel === 'total'
          ? `微信 ¥${formatYuan(bundle.wechat[index] || 0)}  抖音 ¥${formatYuan(bundle.douyin[index] || 0)}`
          : '',
      },
    })
  },

  ensureActivityCanvas() {
    if (this._activityCtx && this._activityWidth) return Promise.resolve()
    return new Promise((resolve) => {
      wx.createSelectorQuery().in(this).select('#activity').fields({ node: true, size: true }).exec((res) => {
        const info = res && res[0]
        if (!info || !info.node || !info.width) {
          resolve()
          return
        }
        this._activityCanvas = info.node
        this._activityCtx = info.node.getContext('2d')
        this._activityWidth = info.width
        this._activityHeight = info.height
        resolve()
      })
    })
  },

  drawActivityChart() {
    const seq = (this._activityDrawSeq || 0) + 1
    this._activityDrawSeq = seq
    const bundle = this._activityBundle
    return this.ensureActivityCanvas().then(() => {
      if (seq !== this._activityDrawSeq || !this._activityCtx || !bundle || !this._activityWidth) return
      const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2
      sizeCanvas(this._activityCanvas, this._activityWidth, this._activityHeight, dpr)
      this._activityCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const metric = this._activityMetric || 'dau'
      this._activityPlot = drawTrend(this._activityCtx, this._activityWidth, this._activityHeight, {
        primary: bundle.primary,
        labels: bundle.labels,
        active: this._activityActive,
        color: metric === 'ads' ? '#EA580C' : '#059669',
        axis: 'count',
      })
      this.rememberRect('#activity', '_activityRect')
      this.placeActivityTip()
    })
  },

  placeActivityTip() {
    if (this._activityActive == null || !this._activityPlot || !this._activityBundle) return
    const index = this._activityActive
    const x = this._activityPlot.xs[index]
    const y = this._activityPlot.ys[index]
    if (x == null) return
    const tipW = 120
    const width = this._activityWidth || 300
    let left = x - tipW / 2
    left = Math.max(8, Math.min(left, width - tipW - 8))
    let top = y - 54
    if (top < 4) top = y + 16
    const metric = this._activityMetric || 'dau'
    const bundle = this._activityBundle
    const value = formatNum(bundle.primary[index] || 0)
    const other = metric === 'ads'
      ? `日活 ${formatNum(bundle.dauTotal[index] || 0)} 人`
      : `曝光 ${formatNum(bundle.adsTotal[index] || 0)} 次`
    this.setData({
      activityTip: {
        show: true,
        left,
        top,
        date: bundle.longLabels[index] || '',
        value: metric === 'ads' ? `${value} 次` : `${value} 人`,
        extra: other,
      },
    })
  },

  ensureOnlineCanvas() {
    if (this._onlineCtx && this._onlineWidth) return Promise.resolve()
    return new Promise((resolve) => {
      wx.createSelectorQuery().in(this).select('#online').fields({ node: true, size: true }).exec((res) => {
        const info = res && res[0]
        if (!info || !info.node || !info.width) {
          resolve()
          return
        }
        this._onlineCanvas = info.node
        this._onlineCtx = info.node.getContext('2d')
        this._onlineWidth = info.width
        this._onlineHeight = info.height
        resolve()
      })
    })
  },

  drawOnlineChart() {
    const seq = (this._onlineDrawSeq || 0) + 1
    this._onlineDrawSeq = seq
    const bundle = this._onlineBundle
    return this.ensureOnlineCanvas().then(() => {
      if (seq !== this._onlineDrawSeq || !this._onlineCtx || !bundle || !this._onlineWidth) return
      const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2
      sizeCanvas(this._onlineCanvas, this._onlineWidth, this._onlineHeight, dpr)
      this._onlineCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      this._onlinePlot = drawTrend(this._onlineCtx, this._onlineWidth, this._onlineHeight, {
        primary: bundle.primary,
        labels: bundle.labels,
        active: this._onlineActive,
        color: '#2563EB',
        axis: 'count',
      })
      this.rememberRect('#online', '_onlineRect')
      this.placeOnlineTip()
    })
  },

  placeOnlineTip() {
    if (this._onlineActive == null || !this._onlinePlot || !this._onlineBundle) return
    const index = this._onlineActive
    const x = this._onlinePlot.xs[index]
    const y = this._onlinePlot.ys[index]
    if (x == null) return
    const tipW = 108
    const width = this._onlineWidth || 300
    let left = x - tipW / 2
    left = Math.max(8, Math.min(left, width - tipW - 8))
    let top = y - 54
    if (top < 4) top = y + 16
    this.setData({
      onlineTip: {
        show: true,
        left,
        top,
        date: this._onlineBundle.longLabels[index] || this._onlineBundle.labels[index] || '',
        value: `${formatNum(this._onlineBundle.primary[index] || 0)} 人`,
      },
    })
  },

  load() {
    const seq = (this._seq || 0) + 1
    this._seq = seq
    this._iconMark = ''
    icons.resetFailed()
    this._channel = this._channel || 'total'
    this._grain = this._grain || 'mtd'
    this._activityMetric = this._activityMetric || 'dau'
    const cached = !this._raw && session.take('home')
    if (cached && cached.raw) {
      this._raw = cached.raw
      this.refreshView()
    }
    this.setData(this._raw
      ? { refreshing: true, error: '' }
      : { loading: true, refreshing: true, error: '' })
    return api.get('/api/realtime/home-dau').then((data) => {
      if (seq !== this._seq) return
      if (!data || data.ok === false) throw new Error((data && data.error) || '总览加载失败')
      this._raw = data
      session.save('home', { raw: data })
      this.setData({ loading: false, refreshing: false, error: '' })
      this.refreshView()
      diag.log(`home-load-ok games=${(data.games || []).length} boot-ok`)
    }).catch((error) => {
      if (seq !== this._seq) return
      diag.log(`home-load-err: ${(error && error.message) || error}`)
      this.setData({ loading: false, refreshing: false, error: this._raw ? '' : (error.message || '加载失败') })
      if (this._raw) wx.showToast({ title: (error.message || '加载失败').slice(0, 18), icon: 'none' })
    })
  },
})
