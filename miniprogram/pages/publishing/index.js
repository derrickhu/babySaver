const api = require('../../utils/api')
const auth = require('../../utils/auth')
const icons = require('../../utils/game-icon')
const filterStore = require('../../utils/filter')
const { drawTrend } = require('../../utils/curve')
const { createGestureTracker } = require('../../utils/chart-touch')
const {
  buildPublishingViewModel,
  buildTrendInspector,
} = require('../../utils/publishing-view')

function hapticLight() {
  try {
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
  } catch (e) {
    // ignore
  }
}

Page({
  data: {
    pubMode: 'ua',
    uaSummary: {
      activeCount: 0,
      pendingReviewCount: 0,
      rejectedReviewCount: 0,
      p0Count: 0,
    },
    loading: true,
    refreshing: false,
    loaded: false,
    error: '',
    windowDays: 14,
    activeSection: 'all',
    sortKey: 'returning',
    windowOptions: [
      { days: 7, label: '近 7 天' },
      { days: 14, label: '近 14 天' },
      { days: 30, label: '近 30 天' },
    ],
    sectionTabs: [
      { key: 'all', label: '全景' },
      { key: 'exposure', label: '内容曝光' },
      { key: 'backflow', label: '游戏回流' },
      { key: 'sources', label: '渠道/CPS' },
    ],
    sortOptions: [
      { key: 'returning', label: '回流' },
      { key: 'new', label: '新增' },
      { key: 'd1', label: '次留' },
      { key: 'rev', label: '收入' },
    ],
    hero: {},
    exposure: { platforms: [], topVideos: [] },
    backflow: { trendRows: [], channels: [], games: [] },
    trafficSources: [],
    creatorCps: { topCpsGames: [] },
    chartLockScroll: false,
    trendInspect: { show: false },
  },

  onLoad(options) {
    const initialTab = options && options.tab
    if (initialTab && ['all', 'exposure', 'backflow', 'sources'].includes(initialTab)) {
      this.setData({ pubMode: 'organic', activeSection: initialTab })
    }
    this._activeIndex = null
    this._tracker = createGestureTracker({
      padLeft: 44,
      padRight: 14,
      onLockChange: (locked) => {
        if (this.data.chartLockScroll !== locked) {
          this.setData({ chartLockScroll: locked })
        }
      },
      onIndexChange: (index) => {
        if (index === this._activeIndex) return
        this._activeIndex = index
        hapticLight()
        this._drawBackflowChart()
        this.setData({
          trendInspect: buildTrendInspector(this._trendRows || [], index),
        })
      },
    })
    if (this.data.pubMode === 'organic') {
      this.load()
    }
  },

  onShow() {
    auth.selectTab(this, 2)
    if (this.data.pubMode === 'ua') {
      const ua = this.selectComponent ? this.selectComponent('#pubUaCockpit') : null
      if (ua && ua.refreshIfStale) ua.refreshIfStale()
      else if (ua && ua.refresh) ua.refresh(false)
    } else if (!this.data.loaded) {
      this.load()
    }
  },

  onSwitchPubMode(event) {
    const next = (event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.mode) || 'ua'
    if (next === this.data.pubMode) return
    hapticLight()
    this.setData({ pubMode: next }, () => {
      if (next === 'organic') {
        if (!this.data.loaded) this.load()
        else if (this.data.activeSection === 'all' || this.data.activeSection === 'backflow') {
          this._scheduleDraw()
        }
      }
    })
  },

  onUaSummary(event) {
    const d = (event && event.detail) || {}
    this.setData({
      uaSummary: {
        activeCount: Number(d.activeCount) || 0,
        pendingReviewCount: Number(d.pendingReviewCount) || 0,
        rejectedReviewCount: Number(d.rejectedReviewCount) || 0,
        p0Count: Number(d.p0Count) || 0,
      },
    })
  },

  onPullDownRefresh() {
    if (this.data.pubMode === 'ua') {
      const ua = this.selectComponent ? this.selectComponent('#pubUaCockpit') : null
      if (ua && ua.refresh) {
        ua.refresh(true).finally(() => wx.stopPullDownRefresh())
        return
      }
      wx.stopPullDownRefresh()
      return
    }
    this.load(true).finally(() => wx.stopPullDownRefresh())
  },

  onRefresh() {
    hapticLight()
    this.load(true)
  },

  onSelectWindow(event) {
    const days = Number(event.currentTarget.dataset.days)
    if (!days || days === this.data.windowDays) return
    hapticLight()
    this._activeIndex = null
    this.setData({ windowDays: days, trendInspect: { show: false } })
    this.load(true)
  },

  onSwitchSection(event) {
    const tab = event.currentTarget.dataset.tab
    if (!tab || tab === this.data.activeSection) return
    hapticLight()
    this.setData({ activeSection: tab }, () => {
      if (tab === 'all' || tab === 'backflow') {
        this._scheduleDraw()
      }
    })
  },

  onSelectSort(event) {
    const next = event.currentTarget.dataset.sort
    if (!next || next === this.data.sortKey) return
    hapticLight()
    this.setData({ sortKey: next })
    if (this._raw) {
      const vm = buildPublishingViewModel(this._raw, { icons, sortKey: next })
      this.setData({ 'backflow.games': vm.backflow.games })
    }
  },

  onOpenGameDash(event) {
    const key = event.currentTarget.dataset.key
    if (!key) return
    hapticLight()
    filterStore.save({ game: key, platform: 'wechat' })
    wx.switchTab({ url: '/pages/dashboard/index' })
  },

  onClearInspect() {
    this._activeIndex = null
    this.setData({ trendInspect: { show: false } })
    this._drawBackflowChart()
  },

  onChartTouch(event) {
    if (!this._tracker || !this._chartRect || !(this._trendRows && this._trendRows.length)) return
    this._tracker.handle(event, this._chartRect, this._trendRows.length)
  },

  load(isRefresh) {
    const seq = (this._seq || 0) + 1
    this._seq = seq
    this.setData({
      loading: !this.data.loaded,
      refreshing: Boolean(isRefresh),
      error: '',
    })
    return api
      .get('/api/publishing/mobile-brief', { days: this.data.windowDays })
      .then((res) => {
        if (seq !== this._seq) return
        if (!res || res.ok === false) {
          throw new Error((res && res.error) || '加载发行数据失败')
        }
        this._raw = res
        const vm = buildPublishingViewModel(res, {
          icons,
          sortKey: this.data.sortKey,
        })
        this._trendRows = vm.backflow.trendRows
        this._trendLabels = vm.backflow.trendLabels
        this._returningSeries = vm.backflow.returningSeries
        this._newUsersSeries = vm.backflow.newUsersSeries
        this.setData(
          {
            loading: false,
            refreshing: false,
            loaded: true,
            error: '',
            hero: vm.hero,
            exposure: vm.exposure,
            backflow: vm.backflow,
            trafficSources: vm.trafficSources,
            creatorCps: vm.creatorCps,
          },
          () => {
            if (this.data.activeSection === 'all' || this.data.activeSection === 'backflow') {
              this._scheduleDraw()
            }
          },
        )
      })
      .catch((err) => {
        if (seq !== this._seq) return
        this.setData({
          loading: false,
          refreshing: false,
          error: (err && err.message) || '加载发行数据失败',
        })
      })
  },

  _scheduleDraw() {
    setTimeout(() => this._drawBackflowChart(), 60)
  },

  _drawBackflowChart() {
    if (!(this._trendRows && this._trendRows.length)) return
    const query = wx.createSelectorQuery().in(this)
    query
      .select('#backflowChart')
      .fields({ node: true, size: true, rect: true })
      .exec((res) => {
        const nodeInfo = res && res[0]
        if (!nodeInfo || !nodeInfo.node || !nodeInfo.width || !nodeInfo.height) return
        const canvas = nodeInfo.node
        const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2
        const w = nodeInfo.width
        const h = nodeInfo.height
        this._chartRect = { left: nodeInfo.left, width: w }
        const targetW = Math.round(w * dpr)
        const targetH = Math.round(h * dpr)
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW
          canvas.height = targetH
        }
        const ctx = canvas.getContext('2d')
        ctx.save()
        ctx.scale(dpr, dpr)
        drawTrend(ctx, w, h, {
          primary: this._returningSeries || [],
          overlays: [
            {
              values: this._newUsersSeries || [],
              color: '#2563EB',
              width: 2,
            },
          ],
          labels: this._trendLabels || [],
          active: this._activeIndex,
          color: '#059669',
          axis: 'count',
        })
        ctx.restore()
      })
  },
})
