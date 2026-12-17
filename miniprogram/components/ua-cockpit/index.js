const api = require('../../utils/api')
const icons = require('../../utils/game-icon')
const { findGame } = require('../../utils/games')
const { buildUaCockpitViewModel } = require('../../utils/ua-view')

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
      { key: 'campaigns', label: '计划与审核' },
      { key: 'race', label: '素材赛马' },
      { key: 'accounts', label: '账户与风控' },
    ],
    hero: {},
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
      this.refresh(false)
    },
  },

  methods: {
    refresh(syncLive) {
      const seq = (this._seq || 0) + 1
      this._seq = seq
      const doSync = Boolean(syncLive)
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
          const vm = buildUaCockpitViewModel(res, { icons: icons, findGame: findGame })
          this.setData({
            loading: false,
            refreshing: false,
            loaded: true,
            error: '',
            hero: vm.hero,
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
          if (doSync) {
            wx.showToast({ title: '已拉取最新投放实况', icon: 'none', duration: 1400 })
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
      this.refresh(true)
    },

    onSelectWindow(event) {
      const days = Number(event.currentTarget.dataset.days)
      if (!days || days === this.data.windowDays) return
      hapticLight()
      this.setData({ windowDays: days })
      this.refresh(false)
    },

    onSelectFocus(event) {
      const key = event.currentTarget.dataset.key
      if (!key || key === this.data.activeFocus) return
      hapticLight()
      this.setData({ activeFocus: key })
    },

    onOpenOrganic() {
      hapticLight()
      wx.navigateTo({ url: '/pages/publishing/index?tab=all' })
    },
  },
})
