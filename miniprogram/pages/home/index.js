const api = require('../../utils/api')
const icons = require('../../utils/game-icon')
const auth = require('../../utils/auth')
const filterStore = require('../../utils/filter')
const { drawTrend } = require('../../utils/curve')
const { createGestureTracker } = require('../../utils/chart-touch')
const { formatNum, formatYuan } = require('../../utils/format')
const session = require('../../utils/session')
const scroll = require('../../utils/scroll')
const diag = require('../../utils/diag')
const { resolvePlatformReleaseState } = require('../../utils/release-quick')
const {
  dayLabel,
  dayLong,
  dayWithWeekday,
  sum,
  average,
  resolveDateTarget,
  stepDateTarget,
  canStepDate,
  computeDeltaPill,
  resolveChartGrain,
  seriesBundle,
  activityBundle,
  lookupGameDayRevenue,
  lookupGameDayActivity,
  lookupTotalDayRevenue,
  lookupTotalDayActivity,
  formatShortSignedPct,
  buildInspectorRevenueSummary,
  buildInspectorActivitySummary,
} = require('../../utils/home-logic')

const COLORS = {
  total: '#2563EB',
  wechat: '#059669',
  douyin: '#E11D48',
}

const RANGE_NAME = { mtd: '当月', month30: '近30天', year: '近一年' }

function clockOf(label) {
  const text = String(label || '')
  const time = text.indexOf(' ') >= 0 ? text.split(' ').pop() : text
  return time || text
}

function findRevenue(games, gameKey) {
  const found = (games || []).find((item) => item.game_key === gameKey)
  return (found && found.revenue) || []
}

function channelSeries(daily, channel) {
  if (!daily) return []
  if (channel === 'wechat') return (daily.wechat && daily.wechat.total) || []
  if (channel === 'douyin') return (daily.douyin && daily.douyin.total) || []
  return daily.total || []
}

function latestDayTrendNote(data, channel) {
  const daily = data.daily_trend
  const days = (daily && daily.days) || []
  const t1 = data.month_t1_date
  const index = t1 ? days.indexOf(t1) : days.length - 1
  if (index < 0) return { text: '', up: true }
  const series = channelSeries(daily, channel)
  const curr = Number(series[index]) || 0
  const prev = index > 0 ? Number(series[index - 1]) || 0 : 0
  if (!prev) return { text: `昨日 ¥${formatYuan(curr)}`, up: curr >= 0 }
  const pct = ((curr - prev) / prev) * 100
  const sign = pct > 0 ? '+' : ''
  return {
    text: `昨日 ¥${formatYuan(curr)} · 较前日 ${sign}${pct.toFixed(1)}%`,
    up: pct >= 0,
  }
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
  const adUsers = Number(data && data.today_total_ad_users)
  const ads = Number(data && data.today_total_ad_show)
  const finalDau = Number.isFinite(dau) ? dau : games.reduce((acc, g) => acc + (Number(g.total_dau) || 0), 0)
  const finalAdUsers = Number.isFinite(adUsers)
    ? adUsers
    : games.reduce((acc, g) => acc + (Number(g.total_ad_users) || 0), 0)
  return {
    dau: finalDau,
    adUsers: finalAdUsers,
    adPen: finalDau > 0 ? Math.round((finalAdUsers / finalDau) * 1000) / 10 : 0,
    ads: Number.isFinite(ads) ? ads : games.reduce((acc, g) => acc + (Number(g.total_ad_show) || 0), 0),
  }
}

function penToneOf(pen) {
  if (pen >= 60) return 'good'
  if (pen >= 40) return 'warn'
  return 'bad'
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

function hapticLight() {
  try {
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
  } catch (e) {
    // ignore unsupported environments
  }
}

function buildHomeReleaseAlerts(rows, runnerStatus) {
  const rs = runnerStatus || {}
  const wxRunnerOn = Boolean(rs.wechat_online)
  const dyRunnerOn = Boolean(rs.douyin_online)
  const alerts = []
  ;(rows || []).forEach((row) => {
    if (!row || !row.game_key) return
    const name = row.display_name || row.game_key
    ;['wechat', 'douyin'].forEach((platform) => {
      const st = resolvePlatformReleaseState(row, platform)
      const platLabel = platform === 'douyin' ? '抖音' : '微信'
      const platRunnerOn = platform === 'douyin' ? dyRunnerOn : wxRunnerOn
      if (st.isReadyPublish) {
        alerts.push({
          key: `${row.game_key}:${platform}`,
          gameKey: row.game_key,
          name,
          platform,
          platLabel,
          releaseId: st.activeReleaseId || 0,
          version: st.auditVersion || st.latestVersion,
          statusText: '待发外网',
          elapsedText: '',
          tone: 'green',
          canMarkApproved: false,
          canMarkReleased: Boolean(st.activeReleaseId && (platform === 'wechat' || dyRunnerOn)),
          releaseBtnText: platRunnerOn ? '发外网' : '标已发',
          mpSessionAlive: st.mpSessionAlive,
          rank: 0,
        })
      } else if (st.isInAudit) {
        alerts.push({
          key: `${row.game_key}:${platform}`,
          gameKey: row.game_key,
          name,
          platform,
          platLabel,
          releaseId: st.activeReleaseId || 0,
          version: st.auditVersion || st.latestVersion,
          statusText: '审核中',
          elapsedText: st.elapsedText,
          tone: 'amber',
          canMarkApproved: Boolean(st.activeReleaseId && (platform === 'wechat' || dyRunnerOn)),
          approveBtnText: platRunnerOn ? '查进度' : '标过审',
          canMarkReleased: false,
          mpSessionAlive: st.mpSessionAlive,
          rank: 1,
        })
      }
    })
  })
  return alerts.sort((a, b) => (a.rank - b.rank) || a.name.localeCompare(b.name, 'zh-CN'))
}

function buildGameReleaseMeta(row, runnerStatus) {
  const rs = runnerStatus || {}
  const wxRunnerOn = Boolean(rs.wechat_online)
  const dyRunnerOn = Boolean(rs.douyin_online)
  const base = {
    relBadgeText: '',
    relBadgeTone: '',
    relSubNote: '',
    relPlatform: 'wechat',
    isInAudit: false,
    isReadyPublish: false,
    canQuickSubmit: false,
    canQuickApprove: false,
    canQuickRelease: false,
    approveBtnText: '✓ 标过审',
    releaseBtnText: '✓ 标已发',
    mpSessionAlive: false,
    activeReleaseId: 0,
    activeVersion: '',
    submitReleaseId: 0,
    submitVersion: '',
    submitDesc: '',
    submitPlatform: 'wechat',
    submitBtnText: '快速提审',
  }
  if (!row) return base
  const wx = resolvePlatformReleaseState(row, 'wechat')
  const dy = resolvePlatformReleaseState(row, 'douyin')

  if (wx.isReadyPublish) {
    const ver = wx.auditVersion || wx.latestVersion
    return Object.assign(base, {
      relBadgeText: '待发外网',
      relBadgeTone: 'green',
      relSubNote: `微信${ver ? ` v${ver}` : ''} 已过审 · ${wxRunnerOn ? '可直接发外网' : '待去电脑发外网'}${wx.hasNewerTrial ? ` · 新包 v${wx.latestVersion}` : ''}`,
      relPlatform: 'wechat',
      isReadyPublish: true,
      canQuickRelease: Boolean(wx.activeReleaseId),
      releaseBtnText: wxRunnerOn ? '发外网' : '✓ 标已发',
      mpSessionAlive: wx.mpSessionAlive,
      activeReleaseId: wx.activeReleaseId || 0,
      activeVersion: ver,
    })
  }
  if (dy.isReadyPublish) {
    const ver = dy.auditVersion || dy.latestVersion
    return Object.assign(base, {
      relBadgeText: '抖音待发',
      relBadgeTone: 'green',
      relSubNote: `抖音${ver ? ` v${ver}` : ''} 已过审待发外网${dy.hasNewerTrial ? ` · 新包 v${dy.latestVersion}` : ''}`,
      relPlatform: 'douyin',
      isReadyPublish: true,
      canQuickRelease: Boolean(dy.activeReleaseId && dyRunnerOn),
      releaseBtnText: '发外网',
      activeReleaseId: dy.activeReleaseId || 0,
      activeVersion: ver,
    })
  }
  if (wx.isInAudit) {
    const ver = wx.auditVersion || wx.latestVersion
    return Object.assign(base, {
      relBadgeText: '审核中',
      relBadgeTone: 'amber',
      relSubNote: `微信${ver ? ` v${ver}` : ''} 审核中${wx.elapsedText ? ` · 已等${wx.elapsedText}` : ''}${wx.mpSessionAlive ? ' · MP自动监控中' : ''}${wx.hasNewerTrial ? ` · 新包 v${wx.latestVersion}` : ''}`,
      relPlatform: 'wechat',
      isInAudit: true,
      canQuickApprove: Boolean(wx.activeReleaseId),
      approveBtnText: wxRunnerOn ? '查进度' : '✓ 标过审',
      mpSessionAlive: wx.mpSessionAlive,
      activeReleaseId: wx.activeReleaseId || 0,
      activeVersion: ver,
    })
  }
  if (dy.isInAudit) {
    const ver = dy.auditVersion || dy.latestVersion
    return Object.assign(base, {
      relBadgeText: '抖音审核中',
      relBadgeTone: 'amber',
      relSubNote: `抖音${ver ? ` v${ver}` : ''} 审核中${dy.elapsedText ? ` · 已等${dy.elapsedText}` : ''}${dy.hasNewerTrial ? ` · 新包 v${dy.latestVersion}` : ''}`,
      relPlatform: 'douyin',
      isInAudit: true,
      canQuickApprove: Boolean(dy.activeReleaseId && dyRunnerOn),
      approveBtnText: '查进度',
      activeReleaseId: dy.activeReleaseId || 0,
      activeVersion: ver,
    })
  }
  if (wx.canQuickSubmit) {
    return Object.assign(base, {
      relBadgeText: '待提审',
      relBadgeTone: 'blue',
      relPlatform: 'wechat',
      canQuickSubmit: true,
      submitReleaseId: wx.submitReleaseId,
      submitVersion: wx.submitVersion,
      submitDesc: wx.submitDesc,
      submitPlatform: 'wechat',
      submitBtnText: '快速提审',
    })
  }
  if (dy.canQuickSubmit) {
    return Object.assign(base, {
      relBadgeText: '抖音待审',
      relBadgeTone: 'blue',
      relPlatform: 'douyin',
      canQuickSubmit: true,
      submitReleaseId: dy.submitReleaseId,
      submitVersion: dy.submitVersion,
      submitDesc: dy.submitDesc,
      submitPlatform: 'douyin',
      submitBtnText: '抖音提审',
    })
  }
  if (wx.isRejected || dy.isRejected) {
    return Object.assign(base, {
      relBadgeText: '未通过',
      relBadgeTone: 'red',
      relPlatform: wx.isRejected ? 'wechat' : 'douyin',
    })
  }
  return base
}

Page({
  data: {
    loading: true,
    refreshing: false,
    error: '',
    empty: false,
    isToday: true,
    isYesterday: false,
    yesterdayShort: '',
    focusDate: '',
    focusDateChip: '今日',
    canStepPrev: false,
    canStepNext: false,
    heroLabel: '当月收入',
    heroValue: '-',
    heroWx: '-',
    heroDy: '-',
    heroDelta: { text: '', up: true },
    trendNote: '',
    trendUp: true,
    channel: 'total',
    grain: 'mtd',
    sortKey: 'dau',
    byMonth: false,
    gamesHeadline: '旗下游戏',
    gamesNote: '今日实时',
    gameDashBtnText: '核心大盘 ›',
    chartTitle: '当月收入',
    scrubHint: '左右轻划查某天 · 不会误改下方列表',
    rangeText: '-',
    sparkColor: COLORS.total,
    sparkPinnedIndex: -1,
    buckets: [],
    labels: [],
    longLabels: [],
    games: [],
    activityMetric: 'dau',
    dauKpiLabel: '今日总日活',
    adUsersKpiLabel: '看广 / 渗透',
    adsKpiLabel: '今日总曝光',
    dauDelta: { text: '', up: true },
    adsDelta: { text: '', up: true },
    todayDau: '-',
    todayAdUsers: '-',
    todayAdPenText: '',
    todayAdPenTone: 'neutral',
    todayAds: '-',
    activityCurveText: '',
    activityEmpty: false,
    activityHint: '左右轻划查某天 · 点「看该日全游」可锁定',
    onlineNow: '-',
    onlinePeak: '',
    onlinePeakAt: '',
    onlineEmpty: false,
    onlineHint: '左右轻划查某一时刻',
    trendLockScroll: false,
    activityLockScroll: false,
    onlineLockScroll: false,
    trendInspect: { show: false },
    activityInspect: { show: false },
    onlineInspect: { show: false },
    releaseAlerts: [],
    hasReadyPublishAlert: false,
    activeJobBanner: null,
    feedbackSummary: null,
    feedbackBrief: '',
  },

  onLoad() {
    this._viewMode = this._viewMode || 'today'
    this._customDate = this._customDate || ''
    this._sortKey = this._sortKey || 'dau'
    this._initTrackers()
  },

  _initTrackers() {
    if (this._trendTracker) return
    this._trendTracker = createGestureTracker({
      padLeft: 16,
      padRight: 16,
      yMargin: 18,
      onScrollLock: (trendLockScroll) => {
        if (this.data.trendLockScroll !== trendLockScroll) this.setData({ trendLockScroll })
      },
      onScrub: (index) => this.inspectTrend(index),
      onTap: (index, current) => this.inspectTrend(index === current ? null : index),
    })
    this._activityTracker = createGestureTracker({
      padLeft: 16,
      padRight: 16,
      yMargin: 18,
      onScrollLock: (activityLockScroll) => {
        if (this.data.activityLockScroll !== activityLockScroll) this.setData({ activityLockScroll })
      },
      onScrub: (index) => this.inspectActivity(index),
      onTap: (index, current) => this.inspectActivity(index === current ? null : index),
    })
    this._onlineTracker = createGestureTracker({
      padLeft: 16,
      padRight: 16,
      yMargin: 18,
      onScrollLock: (onlineLockScroll) => {
        if (this.data.onlineLockScroll !== onlineLockScroll) this.setData({ onlineLockScroll })
      },
      onScrub: (index) => this.inspectOnline(index),
      onTap: (index, current) => this.inspectOnline(index === current ? null : index),
    })
  },

  onShow() {
    diag.log('home-onShow')
    auth.selectTab(this, 0)
    wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })
    const modal = this.selectComponent && this.selectComponent('#jobModal')
    if (modal && modal.resumePolling) modal.resumePolling()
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
    this.load(true).finally(() => wx.stopPullDownRefresh())
  },

  onPageScroll(event) {
    scroll.set(event.scrollTop)
  },

  /* ---------- Sticky Top Date Switcher Actions ---------- */

  onPickToday() {
    if (this._viewMode === 'today') return
    this._viewMode = 'today'
    this._customDate = ''
    this._trendInspectIdx = null
    this._activityInspectIdx = null
    hapticLight()
    this.refreshView()
  },

  onPickYesterday() {
    const yesterdayKey = this._raw && this._raw.month_t1_date
    if (!yesterdayKey) return
    if (this._viewMode === 'yesterday') return
    this._viewMode = 'yesterday'
    this._customDate = yesterdayKey
    this._trendInspectIdx = null
    this._activityInspectIdx = null
    hapticLight()
    this.refreshView()
  },

  onStepPrev() {
    if (!this._raw) return
    const next = stepDateTarget(this._raw, this._viewMode, this._customDate, -1)
    if (!next) return
    this._viewMode = next.viewMode
    this._customDate = next.customDate
    this._trendInspectIdx = null
    this._activityInspectIdx = null
    hapticLight()
    this.refreshView()
  },

  onStepNext() {
    if (!this._raw) return
    const next = stepDateTarget(this._raw, this._viewMode, this._customDate, 1)
    if (!next) return
    this._viewMode = next.viewMode
    this._customDate = next.customDate
    this._trendInspectIdx = null
    this._activityInspectIdx = null
    hapticLight()
    this.refreshView()
  },

  onLockInspectDay(event) {
    const bucket = event.currentTarget.dataset.bucket
    if (!bucket) return
    this.applyLockedDate(bucket)
  },

  onSparkPickDay(event) {
    const bucket = event.detail && event.detail.bucket
    if (!bucket) return
    this.applyLockedDate(bucket)
  },

  applyLockedDate(bucket) {
    const data = this._raw
    if (!data) return
    if (bucket === data.date_key) {
      this._viewMode = 'today'
      this._customDate = ''
    } else if (bucket === data.month_t1_date) {
      this._viewMode = 'yesterday'
      this._customDate = bucket
    } else {
      this._viewMode = 'day'
      this._customDate = bucket
    }
    this._trendInspectIdx = null
    this._activityInspectIdx = null
    hapticLight()
    this.refreshView()
  },

  /* ---------- Chart Window / Metric / Sort Toggles ---------- */

  onChannel(event) {
    const next = event.currentTarget.dataset.v
    if (!next || next === this._channel) return
    this._channel = next
    this.refreshView()
  },

  onGrain(event) {
    const next = event.currentTarget.dataset.v
    if (!next || next === this._grain) return
    this._grain = next
    this._trendInspectIdx = null
    this._activityInspectIdx = null
    this.refreshView()
  },

  onActivity(event) {
    const next = event.currentTarget.dataset.v
    if (!next || next === this._activityMetric) return
    this._activityMetric = next
    this._activityInspectIdx = null
    this.refreshView()
  },

  onSortMode(event) {
    const next = event.currentTarget.dataset.v
    if (!next || next === this._sortKey) return
    this._sortKey = next
    hapticLight()
    this.refreshView()
  },

  /* ---------- Non-Destructive In-Chart Inspection ---------- */

  inspectTrend(index) {
    const bundle = this._bundle
    if (index == null || index < 0 || !bundle || !bundle.buckets.length) {
      if (this._trendInspectIdx != null) {
        this._trendInspectIdx = null
        this.setData({ trendInspect: { show: false } })
        this.drawChart()
      }
      return
    }
    if (this._trendInspectIdx === index) return
    this._trendInspectIdx = index
    const summary = buildInspectorRevenueSummary(bundle, index, this._channel || 'total')
    this.setData({ trendInspect: summary })
    this.drawChart()
  },

  onClearTrendInspect() {
    this.inspectTrend(null)
  },

  inspectActivity(index) {
    const bundle = this._activityBundle
    if (index == null || index < 0 || !bundle || !bundle.buckets.length) {
      if (this._activityInspectIdx != null) {
        this._activityInspectIdx = null
        this.setData({ activityInspect: { show: false } })
        this.drawActivityChart()
      }
      return
    }
    if (this._activityInspectIdx === index) return
    this._activityInspectIdx = index
    const summary = buildInspectorActivitySummary(bundle, index, this._activityMetric || 'dau')
    this.setData({ activityInspect: summary })
    this.drawActivityChart()
  },

  onClearActivityInspect() {
    this.inspectActivity(null)
  },

  inspectOnline(index) {
    const bundle = this._onlineBundle
    if (index == null || index < 0 || !bundle || !bundle.primary.length) {
      if (this._onlineInspectIdx != null) {
        this._onlineInspectIdx = null
        this.setData({ onlineInspect: { show: false } })
        this.drawOnlineChart()
      }
      return
    }
    if (this._onlineInspectIdx === index) return
    this._onlineInspectIdx = index
    const timeText = bundle.longLabels[index] || bundle.labels[index] || ''
    const val = Number(bundle.primary[index]) || 0
    this.setData({
      onlineInspect: {
        show: true,
        index,
        title: `${timeText} · 同时在线 ${formatNum(val)} 人`,
        sub: '全游最近 5 分钟活跃窗口去重汇总',
        pillValue: `${formatNum(val)}人`,
      },
    })
    this.drawOnlineChart()
  },

  onClearOnlineInspect() {
    this.inspectOnline(null)
  },

  onScrub(event) {
    this._initTrackers()
    this._trendTracker.handle(event, this._trendRect, this._plot, this._trendInspectIdx)
  },

  onActivityScrub(event) {
    this._initTrackers()
    this._activityTracker.handle(event, this._activityRect, this._activityPlot, this._activityInspectIdx)
  },

  onOnlineScrub(event) {
    this._initTrackers()
    this._onlineTracker.handle(event, this._onlineRect, this._onlinePlot, this._onlineInspectIdx)
  },

  /* ---------- Navigation ---------- */

  _dashWindowKey() {
    return this.data.isYesterday ? 'yesterday' : 'today'
  },

  onGame(event) {
    const key = event.currentTarget.dataset.key
    const game = (this.data.games || []).find((item) => item.key === key)
    filterStore.write({
      gameKey: key,
      platform: (game && game.leadPlatform) || 'wechat',
      windowKey: this._dashWindowKey(),
    })
    wx.switchTab({ url: '/pages/dashboard/index' })
  },

  onPlatform(event) {
    const key = event.currentTarget.dataset.key
    const platform = event.currentTarget.dataset.platform
    filterStore.write({
      gameKey: key,
      platform,
      windowKey: this._dashWindowKey(),
    })
    wx.switchTab({ url: '/pages/dashboard/index' })
  },

  onRelease(event) {
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const key = ds.key
    if (!key) return
    const platform = ds.platform || 'wechat'
    wx.navigateTo({
      url: `/pages/release-detail/index?gameKey=${encodeURIComponent(key)}&platform=${encodeURIComponent(platform)}`,
    })
  },

  onGoReleasesTab() {
    wx.switchTab({ url: '/pages/releases/index' })
  },

  onOpenFeedback() {
    wx.switchTab({ url: '/pages/feedback/index' })
  },

  onQuickSubmitAudit(event) {
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const modal = this.selectComponent && this.selectComponent('#jobModal')
    if (!modal || !modal.submitQuickAudit) return
    modal.submitQuickAudit({
      releaseId: Number(ds.id || 0),
      displayName: ds.name || ds.key || '小游戏',
      platform: ds.platform || 'wechat',
      version: ds.ver || '',
      description: ds.desc || '',
    })
  },

  onQuickMarkApproved(event) {
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const id = Number(ds.id || 0)
    const ver = ds.ver || ''
    const name = ds.name || '小游戏'
    const gameKey = ds.key || ''
    const platform = ds.platform === 'douyin' ? 'douyin' : 'wechat'
    const modal = this.selectComponent && this.selectComponent('#jobModal')
    if (!modal || !modal.executeAction) return
    const rs = this._runnerStatus || {}
    const platRunnerOn = Boolean(platform === 'douyin' ? rs.douyin_online : rs.wechat_online)
    hapticLight()
    if (platform === 'douyin' && gameKey && platRunnerOn) {
      modal.executeAction('查抖音实时进度…', () =>
        api.post(`/api/manage/releases/${encodeURIComponent(gameKey)}/runner-sync`, {
          platform: 'douyin',
          actor: '胡毅(小程序)',
          source: 'miniprogram',
        }),
      )
      return
    }
    if (!id) return
    if (platRunnerOn && gameKey) {
      wx.showActionSheet({
        alertText: `${name}${ver ? ` v${ver}` : ''} 微信审核进度`,
        itemList: [
          '🔄 查微信实时进度（复用Cookie/扫码）',
          '✅ 手动标为待发外网',
          '❌ 审核未通过（退回待提审）',
        ],
        success: (res) => {
          if (res.tapIndex === 0) {
            modal.executeAction('查微信实时进度…', () =>
              api.post(`/api/manage/releases/${encodeURIComponent(gameKey)}/runner-sync`, {
                platform: 'wechat',
                actor: '胡毅(小程序)',
                source: 'miniprogram',
              }),
            )
          } else if (res.tapIndex === 1) {
            modal.executeAction(
              '更新为待发外网…',
              () =>
                api.post(`/api/manage/releases/${id}/sync-stage`, {
                  stage: 'audit_approved',
                  note: `v${ver} 微信已过审，待发外网`,
                  actor: '胡毅(小程序)',
                  source: 'miniprogram',
                }),
              '已标待发外网',
            )
          } else if (res.tapIndex === 2) {
            modal.executeAction(
              '退回待提审…',
              () =>
                api.post(`/api/manage/releases/${id}/sync-stage`, {
                  stage: 'trial_verified',
                  note: `v${ver} 审核未通过，退回待提审`,
                  actor: '胡毅(小程序)',
                  source: 'miniprogram',
                }),
              '已退回待提审',
            )
          }
        },
      })
      return
    }
    wx.showActionSheet({
      alertText: `${name}${ver ? ` v${ver}` : ''} 微信审核结果`,
      itemList: ['✅ 审核已通过（标为待发外网）', '❌ 审核未通过（退回待提审）'],
      success: (res) => {
        if (res.tapIndex === 0) {
          modal.executeAction(
            '更新为待发外网…',
            () =>
              api.post(`/api/manage/releases/${id}/sync-stage`, {
                stage: 'audit_approved',
                note: `v${ver} 微信已过审，待去电脑发外网`,
                actor: '胡毅(小程序)',
                source: 'miniprogram',
              }),
            '已标待发外网',
          )
        } else if (res.tapIndex === 1) {
          modal.executeAction(
            '退回待提审…',
            () =>
              api.post(`/api/manage/releases/${id}/sync-stage`, {
                stage: 'trial_verified',
                note: `v${ver} 审核未通过，退回待提审`,
                actor: '胡毅(小程序)',
                source: 'miniprogram',
              }),
            '已退回待提审',
          )
        }
      },
    })
  },

  onQuickMarkReleased(event) {
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const id = Number(ds.id || 0)
    const ver = ds.ver || ''
    const name = ds.name || '小游戏'
    const platform = ds.platform === 'douyin' ? 'douyin' : 'wechat'
    const modal = this.selectComponent && this.selectComponent('#jobModal')
    if (!id || !modal || !modal.executeAction) return
    const rs = this._runnerStatus || {}
    const platRunnerOn = Boolean(platform === 'douyin' ? rs.douyin_online : rs.wechat_online)
    const platLabel = platform === 'douyin' ? '抖音' : '微信'
    hapticLight()
    if (platRunnerOn) {
      wx.showActionSheet({
        alertText: `${name}${ver ? ` v${ver}` : ''} ${platLabel}发外网`,
        itemList: [
          `🚀 立即发布${platLabel}外网（复用Cookie/扫码确认）`,
          '✅ 仅标记已发外网（已在后台手动发过）',
        ],
        success: (res) => {
          if (res.tapIndex === 0) {
            modal.executeAction(`发布${platLabel}外网…`, () =>
              api.post(`/api/manage/releases/${id}/publish`, {
                mode: 'full',
                sync_runtime_control: true,
                actor: '胡毅(小程序)',
                source: 'miniprogram',
              }),
            )
          } else if (res.tapIndex === 1) {
            modal.executeAction(
              '更新为已发外网…',
              () =>
                api.post(`/api/manage/releases/${id}/publish`, {
                  mode: 'full',
                  confirm_wx_released: true,
                  sync_runtime_control: true,
                  actor: '胡毅(小程序)',
                  source: 'miniprogram',
                }),
              '已标发外网',
            )
          }
        },
      })
      return
    }
    wx.showModal({
      title: `确认 ${name} 已发外网？`,
      content: `v${ver} 发完外网后系统通常也会自动感知；点确认立即清掉绿色「待发外网」提醒。`,
      confirmText: '确认已发',
      confirmColor: '#059669',
      success: (m) => {
        if (!m.confirm) return
        modal.executeAction(
          '更新为已发外网…',
          () =>
            api.post(`/api/manage/releases/${id}/publish`, {
              mode: 'full',
              confirm_wx_released: true,
              sync_runtime_control: true,
              actor: '胡毅(小程序)',
              source: 'miniprogram',
            }),
          '已标发外网',
        )
      },
    })
  },

  onJobBannerChange(event) {
    const banner = (event && event.detail && event.detail.banner) || null
    this.setData({ activeJobBanner: banner })
  },

  reopenActiveJob() {
    const modal = this.selectComponent && this.selectComponent('#jobModal')
    if (modal && modal.reopenBanner && this.data.activeJobBanner) {
      modal.reopenBanner(this.data.activeJobBanner)
    }
  },

  onQuickJobDone() {
    this.loadReleaseOverview(true)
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

  /* ---------- View Model Builder ---------- */

  refreshView() {
    const data = this._raw
    if (!data) return

    const channel = this._channel || 'total'
    const rawGrain = this._grain === 'yesterday' ? 'mtd' : (this._grain || 'mtd')
    const target = resolveDateTarget(data, this._viewMode || 'today', this._customDate || '')
    this._viewMode = target.viewMode
    this._customDate = target.isToday ? '' : target.focusDate

    const effectiveGrain = resolveChartGrain(rawGrain, target)
    const bundle = seriesBundle(data, channel, effectiveGrain)
    this._bundle = bundle

    const activityMetric = this._activityMetric || 'dau'
    const activity = activityBundle(data, effectiveGrain, activityMetric)
    this._activityBundle = activity

    const today = todayTotals(data)
    const online = onlineBundle(data)
    this._onlineBundle = online

    if (this._trendInspectIdx != null && this._trendInspectIdx >= bundle.buckets.length) {
      this._trendInspectIdx = null
    }
    if (this._activityInspectIdx != null && this._activityInspectIdx >= activity.buckets.length) {
      this._activityInspectIdx = null
    }
    if (this._onlineInspectIdx != null && this._onlineInspectIdx >= online.primary.length) {
      this._onlineInspectIdx = null
    }

    const pinnedRevenueIdx = !target.isToday && !bundle.byMonth
      ? bundle.buckets.indexOf(target.focusDate)
      : -1
    const pinnedActivityIdx = !target.isToday && !activity.byMonth
      ? activity.buckets.indexOf(target.focusDate)
      : -1
    this._pinnedRevenueIdx = pinnedRevenueIdx >= 0 ? pinnedRevenueIdx : null
    this._pinnedActivityIdx = pinnedActivityIdx >= 0 ? pinnedActivityIdx : null

    const hero = this.buildHero(data, bundle, rawGrain, channel, target)
    const dayRevNote = latestDayTrendNote(data, channel)
    const stepState = canStepDate(data, this._viewMode, this._customDate)

    // Activity KPIs match target date (Today vs Yesterday/Historical)
    let dauKpi = today.dau
    let adUsersKpi = today.adUsers
    let adsKpi = today.ads
    let dauDelta = { text: '', up: true }
    let adsDelta = { text: '', up: true }
    let dauKpiLabel = '今日总日活'
    let adUsersKpiLabel = '看广 / 渗透'
    let adsKpiLabel = '今日总曝光'

    if (target.isToday) {
      const yAct = target.yesterdayKey
        ? lookupTotalDayActivity(data.activity_daily, target.yesterdayKey)
        : null
      if (yAct) {
        dauDelta = computeDeltaPill(today.dau, yAct.dau, '较昨日 ')
        adsDelta = computeDeltaPill(today.ads, yAct.ads, '较昨日 ')
      }
    } else {
      const dayAct = lookupTotalDayActivity(data.activity_daily, target.focusDate)
      const short = dayLabel(target.focusDate)
      dauKpiLabel = target.isYesterday ? `昨日总日活 (${short})` : `${short} 总日活`
      adUsersKpiLabel = target.isYesterday ? '昨日看广 / 渗透' : `${short} 看广`
      adsKpiLabel = target.isYesterday ? `昨日总曝光 (${short})` : `${short} 总曝光`
      if (dayAct) {
        dauKpi = dayAct.dau
        adUsersKpi = dayAct.adUsers || 0
        adsKpi = dayAct.ads
        dauDelta = computeDeltaPill(dayAct.dau, dayAct.prevDau, '较前日 ')
        adsDelta = computeDeltaPill(dayAct.ads, dayAct.prevAds, '较前日 ')
      } else {
        dauKpi = 0
        adUsersKpi = 0
        adsKpi = 0
      }
    }
    const adPenKpi = dauKpi > 0 ? Math.round((adUsersKpi / dauKpi) * 1000) / 10 : 0

    const sortKey = this._sortKey || 'dau'
    const dayPrefix = target.isYesterday ? '昨日' : dayLabel(target.focusDate)
    const games = (data.games || []).map((game) => {
      const revenueSeries = findRevenue(bundle.games, game.game_key)
      const wxSeries = findRevenue(bundle.wechatGames, game.game_key)
      const dySeries = findRevenue(bundle.douyinGames, game.game_key)

      let dauNum = Number(game.total_dau) || 0
      let adUsersNum = Number(game.total_ad_users) || 0
      let adsNum = Number(game.total_ad_show) || 0
      let revenueNum = sum(revenueSeries)
      let revLabel = RANGE_NAME[effectiveGrain] || '当月'
      let dayWx = 0
      let dayDy = 0
      let dauDeltaInfo = null

      if (!target.isToday) {
        const gAct = lookupGameDayActivity(data.activity_daily, game.game_key, target.focusDate)
        const gRev = lookupGameDayRevenue(data.daily_trend, game.game_key, target.focusDate)
        dauNum = gAct ? gAct.dau : 0
        adUsersNum = gAct ? (gAct.adUsers || 0) : 0
        adsNum = gAct ? gAct.ads : 0
        if (gAct && gAct.prevDau != null) dauDeltaInfo = formatShortSignedPct(gAct.dau, gAct.prevDau)
        if (gRev) {
          revenueNum = gRev.total
          dayWx = gRev.wechat
          dayDy = gRev.douyin
          revLabel = `${dayPrefix}收入`
        } else {
          revenueNum = null
          revLabel = target.focusDate === target.todayKey ? '今日未结算' : '暂无结算'
        }
      }

      const adPenVal = dauNum > 0 ? Math.round((adUsersNum / dauNum) * 1000) / 10 : null
      const adPenChipText = adPenVal !== null ? `看广 ${formatNum(adUsersNum)}/${formatNum(dauNum)} · ${adPenVal.toFixed(0)}%` : ''
      const adPenChipTone = adPenVal !== null ? penToneOf(adPenVal) : 'neutral'
      const meta = target.isToday
        ? `日活 ${formatNum(dauNum)} · 曝光 ${formatNum(adsNum)}${dauNum > 0 ? ` (${(adsNum / dauNum).toFixed(1)}次/人)` : ''}`
        : `${dayPrefix}日活 ${formatNum(dauNum)} · 曝光 ${formatNum(adsNum)}${dauNum > 0 ? ` (${(adsNum / dauNum).toFixed(1)}次/人)` : ''}`

      const platforms = target.isToday
        ? (game.platforms || []).map((item) => {
          const pDau = Number(item.dau) || 0
          const pAdUsers = Number(item.ad_users) || 0
          const pAds = Number(item.ad_show_cnt) || 0
          let pRev = null
          if (item.platform === 'wechat' || item.platform === 'douyin') {
            const pSeries = item.platform === 'wechat' ? wxSeries : dySeries
            pRev = sum(pSeries)
          }
          if (!(pDau > 0 || pAds > 0 || (pRev != null && pRev > 0))) return null
          const pPen = pDau > 0 ? Math.round((pAdUsers / pDau) * 100) : null
          return {
            platform: item.platform,
            label: item.label === 'TapTap' ? '塔普' : item.label,
            dau: formatNum(pDau),
            adPenText: pPen !== null ? `${formatNum(pAdUsers)}人·${pPen}%` : '—',
            adPenTone: pPen !== null ? penToneOf(pPen) : 'neutral',
            ads: formatNum(pAds),
            revenueText: pRev == null ? '—' : `¥${formatYuan(pRev)}`,
          }
        }).filter(Boolean)
        : []

      const relMeta = buildGameReleaseMeta(
        this._releaseByGame && this._releaseByGame[game.game_key],
        this._runnerStatus,
      )

      return Object.assign({
        key: game.game_key,
        name: game.display_name,
        mark: String(game.display_name || '?').slice(0, 1),
        icon: icons.displaySrc(game.game_key),
        meta,
        adPenChipText,
        adPenChipTone,
        dauDeltaText: dauDeltaInfo ? dauDeltaInfo.text : '',
        dauDeltaUp: dauDeltaInfo ? dauDeltaInfo.up : true,
        revenueText: revenueNum == null ? '—' : `¥${formatYuan(revenueNum)}`,
        revLabel,
        dayWxText: revenueNum == null ? '—' : `¥${formatYuan(dayWx)}`,
        dayDyText: revenueNum == null ? '—' : `¥${formatYuan(dayDy)}`,
        dayDauText: formatNum(dauNum),
        dayAdUsersText: dauNum > 0 ? `${formatNum(adUsersNum)} (${adPenVal.toFixed(0)}%)` : '—',
        dayAdsText: formatNum(adsNum),
        spark: revenueSeries,
        platforms,
        leadPlatform: leadPlatform(game.platforms || []),
        sortDau: dauNum,
        sortPen: adPenVal === null ? -1 : adPenVal,
        sortRevenue: revenueNum == null ? -1 : revenueNum,
      }, relMeta)
    }).sort((a, b) => {
      if (sortKey === 'revenue') {
        return (b.sortRevenue - a.sortRevenue) || (b.sortDau - a.sortDau) || a.name.localeCompare(b.name, 'zh-CN')
      }
      if (sortKey === 'penetration') {
        return (b.sortPen - a.sortPen) || (b.sortDau - a.sortDau) || a.name.localeCompare(b.name, 'zh-CN')
      }
      return (b.sortDau - a.sortDau) || (b.sortRevenue - a.sortRevenue) || a.name.localeCompare(b.name, 'zh-CN')
    }).map((game, index) => Object.assign(game, { delay: `${Math.min(index, 8) * 30}ms` }))

    const rangeName = RANGE_NAME[effectiveGrain] || '当月'
    const activityCurveText = activity.buckets.length === 0
      ? ''
      : activityMetric === 'ads'
        ? `曲线区间合计 ${formatNum(sum(activity.primary))} 次`
        : activity.byMonth
          ? `最新月活 ${formatNum(activity.primary[activity.primary.length - 1] || 0)} 人`
          : `曲线日均 ${formatNum(average(activity.primary))} 人`

    const trendInspect = this._trendInspectIdx != null
      ? buildInspectorRevenueSummary(bundle, this._trendInspectIdx, channel)
      : { show: false }
    const activityInspect = this._activityInspectIdx != null
      ? buildInspectorActivitySummary(activity, this._activityInspectIdx, activityMetric)
      : { show: false }

    const focusDateChip = target.isToday
      ? `今日 ${dayLabel(target.todayKey)}`
      : target.isYesterday
        ? `昨日 ${dayLabel(target.focusDate)}`
        : dayLabel(target.focusDate)

    this.setData(Object.assign({
      channel,
      grain: effectiveGrain,
      sortKey,
      byMonth: bundle.byMonth,
      isToday: target.isToday,
      isYesterday: target.isYesterday,
      yesterdayShort: target.yesterdayKey ? dayLabel(target.yesterdayKey) : '',
      focusDate: target.focusDate,
      focusDateChip,
      canStepPrev: stepState.canPrev,
      canStepNext: stepState.canNext,
      chartTitle: `${rangeName}收入走势`,
      scrubHint: bundle.buckets.length <= 1 ? '' : '左右轻划或轻点可查单日 · 不会误改列表',
      buckets: bundle.buckets,
      labels: bundle.labels,
      longLabels: bundle.longLabels,
      sparkPinnedIndex: pinnedRevenueIdx,
      rangeText: formatYuan(sum(bundle.primary)),
      trendNote: dayRevNote.text,
      trendUp: dayRevNote.up,
      sparkColor: COLORS[channel] || COLORS.total,
      empty: bundle.buckets.length === 0,
      gamesHeadline: target.isToday
        ? '旗下游戏'
        : target.isYesterday
          ? `昨日各游表现 (${dayLabel(target.focusDate)})`
          : `${dayLong(target.focusDate)} 各游表现`,
      gamesNote: target.isToday ? '今日实时' : '单日结算+活跃',
      gameDashBtnText: target.isYesterday ? '昨日大盘 ›' : '核心大盘 ›',
      games,
      activityMetric,
      dauKpiLabel,
      adUsersKpiLabel,
      adsKpiLabel,
      dauDelta,
      adsDelta,
      todayDau: formatNum(dauKpi),
      todayAdUsers: formatNum(adUsersKpi),
      todayAdPenText: dauKpi > 0 ? `${adPenKpi.toFixed(1)}%` : '',
      todayAdPenTone: dauKpi > 0 ? penToneOf(adPenKpi) : 'neutral',
      todayAds: formatNum(adsKpi),
      activityCurveText,
      activityEmpty: activity.buckets.length === 0,
      activityHint: activity.buckets.length <= 1
        ? ''
        : '左右轻划可查每天 · 需点「看该日全游」才切换',
      onlineNow: formatNum(online.now),
      onlinePeak: online.primary.length ? formatNum(online.peak) : '',
      onlinePeakAt: online.peakLabel ? clockOf(online.peakLabel) : '',
      onlineEmpty: online.primary.length === 0,
      onlineHint: online.primary.length <= 1 ? '' : '左右轻划查某一时刻',
      trendInspect,
      activityInspect,
      onlineInspect: this._onlineInspectIdx != null ? this.data.onlineInspect : { show: false },
    }, hero), () => {
      this.drawChart()
      this.drawActivityChart()
      this.drawOnlineChart()
      this.syncIcons()
    })
  },

  buildHero(data, bundle, grain, channel, target) {
    if (target.isToday) {
      const rangeName = RANGE_NAME[grain] || '当月'
      const scope = channel === 'wechat' ? '微信' : channel === 'douyin' ? '抖音' : ''
      const until = grain === 'mtd' && data.month_t1_date
        ? ` · 截至 ${dayLabel(data.month_t1_date)}`
        : ''
      return {
        heroLabel: `${rangeName}${scope}累计收入${until}`,
        heroValue: formatYuan(sum(bundle.primary)),
        heroWx: formatYuan(sum(bundle.wechat)),
        heroDy: formatYuan(sum(bundle.douyin)),
        heroDelta: { text: '', up: true },
      }
    }

    const dayRev = lookupTotalDayRevenue(data.daily_trend, channel, target.focusDate)
    const scope = channel === 'wechat' ? '微信' : channel === 'douyin' ? '抖音' : ''
    const titlePrefix = target.isYesterday ? '昨日复盘' : dayWithWeekday(target.focusDate)
    if (!dayRev) {
      return {
        heroLabel: `${titlePrefix}${scope ? ` · ${scope}` : ''} · 收入待结算`,
        heroValue: '-',
        heroWx: '-',
        heroDy: '-',
        heroDelta: { text: '', up: true },
      }
    }
    return {
      heroLabel: target.isYesterday
        ? `昨日${scope}收入 · ${dayWithWeekday(target.focusDate)}`
        : `${dayWithWeekday(target.focusDate)}${scope ? ` · ${scope}` : ''}收入`,
      heroValue: formatYuan(dayRev.primary),
      heroWx: formatYuan(dayRev.wechat),
      heroDy: formatYuan(dayRev.douyin),
      heroDelta: computeDeltaPill(dayRev.primary, dayRev.prevPrimary, '较前日 '),
    }
  },

  /* ---------- Canvas Rendering ---------- */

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
      const activeText = this._trendInspectIdx != null
        ? `¥${formatYuan(bundle.primary[this._trendInspectIdx] || 0)}`
        : ''
      this._plot = drawTrend(this._ctx, this._cssWidth, this._cssHeight, {
        primary: bundle.primary,
        overlays,
        labels: bundle.labels,
        active: this._trendInspectIdx,
        activeText,
        pinned: this._pinnedRevenueIdx,
        color: COLORS[channel] || COLORS.total,
      })
      this.rememberRect('#trend', '_trendRect')
    })
  },

  rememberRect(selector, field) {
    wx.createSelectorQuery().in(this).select(selector).boundingClientRect((rect) => {
      if (!rect || !rect.width) return
      rect.scrollTop = scroll.get()
      this[field] = rect
    }).exec()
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
      const activeText = this._activityInspectIdx != null
        ? `${formatNum(bundle.primary[this._activityInspectIdx] || 0)}${metric === 'ads' ? '次' : '人'}`
        : ''
      this._activityPlot = drawTrend(this._activityCtx, this._activityWidth, this._activityHeight, {
        primary: bundle.primary,
        labels: bundle.labels,
        active: this._activityInspectIdx,
        activeText,
        pinned: this._pinnedActivityIdx,
        color: metric === 'ads' ? '#EA580C' : '#059669',
        axis: 'count',
      })
      this.rememberRect('#activity', '_activityRect')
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
      const activeText = this._onlineInspectIdx != null
        ? `${formatNum(bundle.primary[this._onlineInspectIdx] || 0)}人`
        : ''
      this._onlinePlot = drawTrend(this._onlineCtx, this._onlineWidth, this._onlineHeight, {
        primary: bundle.primary,
        labels: bundle.labels,
        active: this._onlineInspectIdx,
        activeText,
        color: '#2563EB',
        axis: 'count',
      })
      this.rememberRect('#online', '_onlineRect')
    })
  },

  /* ---------- Network Load ---------- */

  applyReleaseOverview(rows, runnerStatus) {
    const byGame = {}
    ;(rows || []).forEach((row) => {
      if (row && row.game_key) byGame[row.game_key] = row
    })
    this._releaseByGame = byGame
    if (runnerStatus) this._runnerStatus = runnerStatus
    const releaseAlerts = buildHomeReleaseAlerts(rows, this._runnerStatus)
    const hasReadyPublishAlert = releaseAlerts.some((a) => a.tone === 'green')
    if (this._raw) {
      this.setData({ releaseAlerts, hasReadyPublishAlert })
      this.refreshView()
    } else {
      this.setData({ releaseAlerts, hasReadyPublishAlert })
    }
  },

  loadReleaseOverview(refreshRemote) {
    const rSeq = (this._relSeq || 0) + 1
    this._relSeq = rSeq
    const query = refreshRemote ? { refresh: '1' } : undefined
    return api
      .get('/api/manage/releases/overview', query)
      .then((res) => {
        if (rSeq !== this._relSeq) return
        if (!res || res.ok === false || !Array.isArray(res.games)) return
        session.save('home_releases', { games: res.games, runner_status: res.runner_status || {} })
        this.applyReleaseOverview(res.games, res.runner_status || {})
      })
      .catch(() => {
        // release status is auxiliary on home; never block KPI dashboard
      })
  },

  loadFeedbackSummary() {
    const fSeq = (this._fbSeq || 0) + 1
    this._fbSeq = fSeq
    return api
      .get('/api/manage/feedback/overview', { days: 30 })
      .then((res) => {
        if (fSeq !== this._fbSeq) return
        if (!res || res.ok === false || !res.summary) return
        const parts = []
        ;(res.games || []).forEach((g) => {
          if (!g) return
          if (g.p0_bug_count > 0) {
            parts.push(`${g.display_name} ${g.p0_bug_count}条P0`)
          } else if (g.valuable_count > 0) {
            parts.push(`${g.display_name} ${g.valuable_count}条高价值`)
          }
        })
        const brief = parts.length
          ? `${parts.slice(0, 2).join(' · ')} · 点入「舆情」看规划`
          : '近30天暂无新增异常'
        this.setData({
          feedbackSummary: res.summary,
          feedbackBrief: brief,
        })
      })
      .catch(() => {})
  },

  load(refreshRemote) {
    const seq = (this._seq || 0) + 1
    this._seq = seq
    this._iconMark = ''
    icons.resetFailed()
    this._channel = this._channel || 'total'
    this._grain = this._grain || 'mtd'
    this._activityMetric = this._activityMetric || 'dau'
    if (!this._releaseByGame) {
      const cachedRel = session.take('home_releases')
      if (cachedRel && Array.isArray(cachedRel.games)) {
        const byGame = {}
        cachedRel.games.forEach((row) => {
          if (row && row.game_key) byGame[row.game_key] = row
        })
        this._releaseByGame = byGame
        if (cachedRel.runner_status) this._runnerStatus = cachedRel.runner_status
        const cachedAlerts = buildHomeReleaseAlerts(cachedRel.games, this._runnerStatus)
        this.setData({
          releaseAlerts: cachedAlerts,
          hasReadyPublishAlert: cachedAlerts.some((a) => a.tone === 'green'),
        })
      }
    }
    const cached = !this._raw && session.take('home')
    if (cached && cached.raw) {
      this._raw = cached.raw
      this.refreshView()
    }
    this.setData(this._raw
      ? { refreshing: true, error: '' }
      : { loading: true, refreshing: true, error: '' })
    this.loadReleaseOverview(Boolean(refreshRemote))
    this.loadFeedbackSummary()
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
