const api = require('../../utils/api')
const icons = require('../../utils/game-icon')
const filterStore = require('../../utils/filter')
const { findGame } = require('../../utils/games')
const { buildUaCockpitViewModel } = require('../../utils/ua-view')

const AUTO_SYNC_INTERVAL_MS = 60 * 1000

function hapticLight() {
  try {
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
  } catch (e) {
    // ignore
  }
}

Component({
  properties: {
    embedded: {
      type: Boolean,
      value: false,
    },
    showOrganicEntry: {
      type: Boolean,
      value: true,
    },
  },

  data: {
    loading: true,
    refreshing: false,
    loaded: false,
    error: '',
    windowDays: 14,
    activeFocus: 'overview',
    platformFilter: 'all',
    gameFilter: 'all',
    hourlyExpanded: false,
    windowOptions: [
      { days: 7, label: '近 7 天' },
      { days: 14, label: '近 14 天' },
      { days: 30, label: '近 30 天' },
    ],
    focusTabs: [
      { key: 'overview', label: '多游总盘' },
      { key: 'campaigns', label: '计划明细' },
      { key: 'race', label: '素材赛马' },
      { key: 'accounts', label: '账户风控' },
    ],
    hero: {},
    platformTabs: [],
    gameChips: [],
    gameMatrix: [],
    focusedGame: null,
    attentionBanner: null,
    livePulse: { hourlyBars: [], defaultHourIdx: -1, hasAnyHourlyData: false },
    selectedHourIdx: -1,
    selectedHour: null,
    platformCompare: [],
    auditAlerts: [],
    pendingDecisions: [],
    campaigns: [],
    dailyTrend: [],
    creativeRace: [],
    postback: {},
    operators: [],
    accounts: [],
    accountGroups: [],
    auditLogs: [],
  },

  lifetimes: {
    attached() {
      this._lastLiveSyncAt = 0
      this._rawOverview = null
      this._expandedCampaignIds = {}
      this.refreshIfStale()
    },
  },

  methods: {
    refreshIfStale() {
      const now = Date.now()
      const stale = !this._lastLiveSyncAt || now - this._lastLiveSyncAt > AUTO_SYNC_INTERVAL_MS
      return this.refresh(stale, true)
    },

    _applyViewModel(opts) {
      if (!this._rawOverview) return
      const keepHour = opts && opts.keepHour
      const nextPlat = (opts && opts.platformFilter !== undefined) ? opts.platformFilter : this.data.platformFilter
      const nextGame = (opts && opts.gameFilter !== undefined) ? opts.gameFilter : this.data.gameFilter
      const vm = buildUaCockpitViewModel(this._rawOverview, {
        icons: icons,
        findGame: findGame,
        platformFilter: nextPlat,
        gameFilter: nextGame,
        expandedCampaignIds: this._expandedCampaignIds || {},
      })
      const bars = (vm.livePulse && vm.livePulse.hourlyBars) || []
      const pickIdx =
        keepHour && this.data.selectedHourIdx >= 0 && this.data.selectedHourIdx < bars.length
          ? this.data.selectedHourIdx
          : (vm.livePulse ? vm.livePulse.defaultHourIdx : -1)
      const selectedHour = pickIdx >= 0 && bars[pickIdx] ? bars[pickIdx] : null

      const nextHourlyExpanded = opts && opts.initHourly
        ? Boolean(vm.livePulse && vm.livePulse.hasAnyHourlyData)
        : this.data.hourlyExpanded

      this.setData({
        loading: false,
        refreshing: false,
        loaded: true,
        error: '',
        platformFilter: nextPlat,
        gameFilter: nextGame,
        hourlyExpanded: nextHourlyExpanded,
        hero: vm.hero,
        platformTabs: vm.platformTabs,
        gameChips: vm.gameChips,
        gameMatrix: vm.gameMatrix,
        focusedGame: vm.focusedGame,
        attentionBanner: vm.attentionBanner,
        livePulse: vm.livePulse,
        selectedHourIdx: pickIdx,
        selectedHour: selectedHour,
        platformCompare: vm.platformCompare,
        auditAlerts: vm.auditAlerts,
        pendingDecisions: vm.pendingDecisions,
        campaigns: vm.campaigns,
        dailyTrend: vm.dailyTrend,
        creativeRace: vm.creativeRace,
        postback: vm.postback,
        operators: vm.operators,
        accounts: vm.accounts,
        accountGroups: vm.accountGroups,
        auditLogs: vm.auditLogs,
      })

      if (opts && opts.emitSummary) {
        this.triggerEvent('summary', {
          activeCount: vm.hero.activeCount,
          pendingReviewCount: vm.hero.pendingReviewCount,
          rejectedReviewCount: vm.hero.rejectedReviewCount,
          p0Count: vm.hero.p0Count,
        })
      }
    },

    refresh(syncLive, silent) {
      const seq = (this._seq || 0) + 1
      this._seq = seq
      const doSync = Boolean(syncLive)
      const isSilent = Boolean(silent)
      this.setData({
        loading: !this.data.loaded,
        refreshing: doSync || this.data.loaded,
        error: '',
      })

      const syncPromise = doSync
        ? api.post('/api/ua/metrics/sync-live', { days: 2 }, undefined, { timeout: 25000 }).catch(function () {
            return null
          })
        : Promise.resolve(null)

      return syncPromise
        .then(() => {
          return api.get(
            '/api/ua/overview',
            { days: this.data.windowDays, refresh_remote: '1' },
            { timeout: 25000 },
          )
        })
        .then((res) => {
          if (seq !== this._seq) return
          if (!res || res.ok === false) {
            throw new Error((res && res.error) || '加载实时投放数据失败')
          }
          if (doSync) this._lastLiveSyncAt = Date.now()
          const isFirst = !this._rawOverview
          this._rawOverview = res
          this._applyViewModel({
            keepHour: !isFirst,
            initHourly: isFirst,
            emitSummary: true,
          })
          if (doSync && !isSilent) {
            wx.showToast({ title: '已同步最新双端实时数据', icon: 'none', duration: 1400 })
          }
        })
        .catch((err) => {
          if (seq !== this._seq) return
          this.setData({
            loading: false,
            refreshing: false,
            error: (err && err.message) || '实时投放数据拉取失败',
          })
        })
    },

    onTapRefresh() {
      hapticLight()
      this.refresh(true, false)
    },

    onSelectWindow(event) {
      const days = Number(event.currentTarget.dataset.days)
      if (!days || days === this.data.windowDays) return
      hapticLight()
      this.setData({ windowDays: days })
      this.refresh(false, true)
    },

    onSelectPlatform(event) {
      const key = event.currentTarget.dataset.key
      if (!key || key === this.data.platformFilter) return
      hapticLight()
      this._applyViewModel({ platformFilter: key, keepHour: false })
    },

    onSelectGame(event) {
      const key = event.currentTarget.dataset.key
      if (!key) return
      const next = key === this.data.gameFilter && key !== 'all' ? 'all' : key
      hapticLight()
      this._applyViewModel({ gameFilter: next, keepHour: false })
    },

    onClearGameFilter() {
      if (this.data.gameFilter === 'all') return
      hapticLight()
      this._applyViewModel({ gameFilter: 'all', keepHour: false })
    },

    onSelectFocus(event) {
      const key = event.currentTarget.dataset.key
      if (!key || key === this.data.activeFocus) return
      hapticLight()
      this.setData({ activeFocus: key })
    },

    onJumpToAlerts() {
      hapticLight()
      this.setData({ activeFocus: 'campaigns' })
    },

    onToggleCampaign(event) {
      const id = event.currentTarget.dataset.id
      if (!id) return
      hapticLight()
      const map = this._expandedCampaignIds || {}
      map[id] = !map[id]
      this._expandedCampaignIds = map
      this._applyViewModel({ keepHour: true })
    },

    onToggleHourly() {
      hapticLight()
      this.setData({ hourlyExpanded: !this.data.hourlyExpanded })
    },

    onSelectHour(event) {
      const idx = Number(event.currentTarget.dataset.idx)
      const bars = (this.data.livePulse && this.data.livePulse.hourlyBars) || []
      if (Number.isNaN(idx) || idx < 0 || idx >= bars.length) return
      hapticLight()
      this.setData({
        selectedHourIdx: idx,
        selectedHour: bars[idx],
      })
    },

    onOpenGameDash(event) {
      const key = event.currentTarget.dataset.key || this.data.gameFilter
      if (!key || key === 'all') return
      hapticLight()
      const plat = this.data.platformFilter === 'douyin' ? 'douyin' : 'wechat'
      filterStore.save({ game: key, platform: plat })
      wx.switchTab({ url: '/pages/dashboard/index' })
    },

    onOpenOrganic() {
      hapticLight()
      wx.switchTab({ url: '/pages/publishing/index' })
    },
  },
})
