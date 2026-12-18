const api = require('../../utils/api')
const icons = require('../../utils/game-icon')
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
    activeFocus: 'all',
    windowOptions: [
      { days: 7, label: '近 7 天' },
      { days: 14, label: '近 14 天' },
      { days: 30, label: '近 30 天' },
    ],
    focusTabs: [
      { key: 'all', label: '全部明细' },
      { key: 'campaigns', label: '计划与漏斗' },
      { key: 'race', label: '素材赛马' },
      { key: 'accounts', label: '账户与风控' },
    ],
    hero: {},
    livePulse: { hourlyBars: [], defaultHourIdx: -1 },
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
    auditLogs: [],
  },

  lifetimes: {
    attached() {
      this._lastLiveSyncAt = 0
      this.refreshIfStale()
    },
  },

  methods: {
    refreshIfStale() {
      const now = Date.now()
      const stale = !this._lastLiveSyncAt || now - this._lastLiveSyncAt > AUTO_SYNC_INTERVAL_MS
      return this.refresh(stale, true)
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
          const vm = buildUaCockpitViewModel(res, { icons: icons, findGame: findGame })
          const bars = (vm.livePulse && vm.livePulse.hourlyBars) || []
          const pickIdx =
            this.data.selectedHourIdx >= 0 && this.data.selectedHourIdx < bars.length
              ? this.data.selectedHourIdx
              : (vm.livePulse ? vm.livePulse.defaultHourIdx : -1)
          const selectedHour = pickIdx >= 0 && bars[pickIdx] ? bars[pickIdx] : null

          this.setData({
            loading: false,
            refreshing: false,
            loaded: true,
            error: '',
            hero: vm.hero,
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
            auditLogs: vm.auditLogs,
          })
          this.triggerEvent('summary', {
            activeCount: vm.hero.activeCount,
            pendingReviewCount: vm.hero.pendingReviewCount,
            rejectedReviewCount: vm.hero.rejectedReviewCount,
            p0Count: vm.hero.p0Count,
          })
          if (doSync && !isSilent) {
            wx.showToast({ title: '已同步最新实时投放实况', icon: 'none', duration: 1400 })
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

    onSelectFocus(event) {
      const key = event.currentTarget.dataset.key
      if (!key || key === this.data.activeFocus) return
      hapticLight()
      this.setData({ activeFocus: key })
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

    onOpenOrganic() {
      hapticLight()
      wx.switchTab({ url: '/pages/publishing/index' })
    },
  },
})
