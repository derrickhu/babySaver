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

function hapticMedium() {
  try {
    if (wx.vibrateShort) wx.vibrateShort({ type: 'medium' })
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
    activeFocus: 'campaigns',
    platformFilter: 'all',
    gameFilter: 'all',
    statusFilter: 'all',
    hourlyExpanded: false,
    actingCampaignId: 0,
    emergencyStopping: false,
    launchModal: {
      visible: false,
      camp: null,
      pin: '',
      submitting: false,
      error: '',
    },
    windowOptions: [
      { days: 7, label: '近 7 天' },
      { days: 14, label: '近 14 天' },
      { days: 30, label: '近 30 天' },
    ],
    focusTabs: [
      { key: 'campaigns', label: '计划管控' },
      { key: 'overview', label: '多游总盘' },
      { key: 'accounts', label: '账户余额' },
      { key: 'race', label: '素材赛马' },
    ],
    hero: {},
    platformTabs: [],
    gameChips: [],
    statusTabs: [],
    activeCampaignsGlobal: [],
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

    _findCampaignById(id) {
      const targetId = Number(id)
      const list = this.data.campaigns || []
      for (let i = 0; i < list.length; i += 1) {
        if (Number(list[i].id) === targetId) return list[i]
      }
      return null
    },

    _applyViewModel(opts) {
      if (!this._rawOverview) return
      const keepHour = opts && opts.keepHour
      const nextPlat = (opts && opts.platformFilter !== undefined) ? opts.platformFilter : this.data.platformFilter
      const nextGame = (opts && opts.gameFilter !== undefined) ? opts.gameFilter : this.data.gameFilter
      const nextStatus = (opts && opts.statusFilter !== undefined) ? opts.statusFilter : this.data.statusFilter
      const vm = buildUaCockpitViewModel(this._rawOverview, {
        icons: icons,
        findGame: findGame,
        platformFilter: nextPlat,
        gameFilter: nextGame,
        statusFilter: nextStatus,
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
        statusFilter: nextStatus,
        hourlyExpanded: nextHourlyExpanded,
        hero: vm.hero,
        platformTabs: vm.platformTabs,
        gameChips: vm.gameChips,
        statusTabs: vm.statusTabs || [],
        activeCampaignsGlobal: vm.activeCampaignsGlobal || [],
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
      this._applyViewModel({ gameFilter: next, statusFilter: 'all', keepHour: false })
    },

    onSelectStatus(event) {
      const key = event.currentTarget.dataset.key
      if (!key || key === this.data.statusFilter) return
      hapticLight()
      this._applyViewModel({ statusFilter: key, keepHour: true })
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

    // =========================================================================
    // 核心资金控制操作：单条关停（零口令秒停）、全局一键急停、单条安全启投（带口令校验）
    // =========================================================================
    onTapPauseCampaign(event) {
      const id = Number(event.currentTarget.dataset.id)
      if (!id || this.data.actingCampaignId) return
      const camp = this._findCampaignById(id)
      if (!camp) return
      hapticMedium()
      const lines = [
        camp.gameName + ' · ' + camp.platformFullLabel,
        '计划：' + camp.campaignName,
        '当前实耗 ' + camp.spendText + ' / 日顶 ' + camp.dailyBudgetText,
        '确认后立即远端双锁暂停（零延迟止血，不产生后续消耗）。',
      ]
      wx.showModal({
        title: '确认立即关停止血？',
        content: lines.join('\n'),
        confirmText: '立即关停',
        confirmColor: '#DC2626',
        cancelText: '取消',
        success: (res) => {
          if (!res.confirm) return
          this.setData({ actingCampaignId: id })
          api
            .post(
              '/api/ua/campaigns/' + id + '/transition',
              {
                action: 'pause',
                confirmed: true,
                actor: '老板(小程序关停)',
                note: '小程序一键紧急关停',
              },
              undefined,
              { timeout: 25000 },
            )
            .then((resp) => {
              if (resp && resp.ok === false) {
                throw new Error(resp.error || '远端暂停止血失败')
              }
              this.setData({ actingCampaignId: 0 })
              const note = (resp && resp.remote_sync && resp.remote_sync.note) || '远端已暂停'
              wx.showToast({ title: '已关停 · ' + note.slice(0, 14), icon: 'success', duration: 2000 })
              this.refresh(false, true)
            })
            .catch((err) => {
              this.setData({ actingCampaignId: 0 })
              wx.showModal({
                title: '关停失败，请重试',
                content: (err && err.message) || '远端暂停止血失败，请检查网络或重试',
                showCancel: false,
              })
            })
        },
      })
    },

    onTapEmergencyPauseAll() {
      const list = this.data.activeCampaignsGlobal || []
      if (!list.length || this.data.emergencyStopping) return
      hapticMedium()
      const names = []
      for (let i = 0; i < list.length && i < 6; i += 1) {
        names.push((i + 1) + '. ' + list[i].gameName + '（' + list[i].platformLabel + ' · 耗' + list[i].spendText + '）')
      }
      wx.showModal({
        title: '🚨 确认一键全部关停？',
        content: '将立即关停全部 ' + list.length + ' 条在投计划：\n' + names.join('\n') + '\n确认后并发下发远端停投（含巨量父项目双关）。',
        confirmText: '全部关停',
        confirmColor: '#DC2626',
        cancelText: '取消',
        success: (res) => {
          if (!res.confirm) return
          this.setData({ emergencyStopping: true })
          const tasks = []
          for (let i = 0; i < list.length; i += 1) {
            const cid = list[i].id
            tasks.push(
              api
                .post(
                  '/api/ua/campaigns/' + cid + '/transition',
                  {
                    action: 'pause',
                    confirmed: true,
                    actor: '老板(小程序一键急停)',
                    note: '小程序全局紧急全部关停',
                  },
                  undefined,
                  { timeout: 25000 },
                )
                .then(function (resp) {
                  if (resp && resp.ok === false) {
                    return { ok: false, id: cid, error: resp.error || '失败' }
                  }
                  return { ok: true, id: cid }
                })
                .catch(function (err) {
                  return { ok: false, id: cid, error: (err && err.message) || '失败' }
                }),
            )
          }
          Promise.all(tasks).then((results) => {
            this.setData({ emergencyStopping: false })
            let okCnt = 0
            const errs = []
            for (let i = 0; i < results.length; i += 1) {
              if (results[i].ok) okCnt += 1
              else errs.push('#' + results[i].id + ': ' + results[i].error)
            }
            if (errs.length === 0) {
              wx.showToast({ title: '已全部关停 ' + okCnt + ' 条计划', icon: 'success', duration: 2200 })
            } else {
              wx.showModal({
                title: '部分关停完成（' + okCnt + '/' + results.length + '）',
                content: '失败项请立即重试：\n' + errs.join('\n'),
                showCancel: false,
              })
            }
            this.refresh(false, true)
          })
        },
      })
    },

    onTapLaunchCampaign(event) {
      const id = Number(event.currentTarget.dataset.id)
      if (!id || this.data.actingCampaignId) return
      const camp = this._findCampaignById(id)
      if (!camp) return
      if (!camp.remoteId) {
        wx.showToast({ title: '该计划尚未推远端，请先在电脑端建组', icon: 'none', duration: 2200 })
        return
      }
      hapticLight()
      this.setData({
        launchModal: {
          visible: true,
          camp: camp,
          pin: '',
          submitting: false,
          error: '',
        },
      })
    },

    onLaunchPinInput(event) {
      const val = (event && event.detail && event.detail.value) ? String(event.detail.value) : ''
      this.setData({
        'launchModal.pin': val,
        'launchModal.error': '',
      })
    },

    onCloseLaunchModal() {
      if (this.data.launchModal && this.data.launchModal.submitting) return
      this.setData({
        launchModal: {
          visible: false,
          camp: null,
          pin: '',
          submitting: false,
          error: '',
        },
      })
    },

    onNoop() {},

    onConfirmLaunch() {
      const modal = this.data.launchModal || {}
      const camp = modal.camp
      if (!camp || modal.submitting) return
      const pinRequired = Boolean(this.data.hero && this.data.hero.pinProtected)
      const pin = String(modal.pin || '').trim()
      if (pinRequired && !pin) {
        this.setData({ 'launchModal.error': '请输入管理员审批口令后再开启投放' })
        return
      }
      hapticMedium()
      this.setData({
        'launchModal.submitting': true,
        'launchModal.error': '',
        actingCampaignId: camp.id,
      })
      api
        .post(
          '/api/ua/campaigns/' + camp.id + '/transition',
          {
            action: 'approve_launch',
            confirmed: true,
            approval_pin: pin,
            actor: '老板(小程序启投)',
            note: '小程序核对参数后手动开启投放',
          },
          undefined,
          { timeout: 25000 },
        )
        .then((resp) => {
          if (resp && resp.ok === false) {
            throw new Error(resp.error || '开启投放失败')
          }
          this.setData({
            actingCampaignId: 0,
            launchModal: {
              visible: false,
              camp: null,
              pin: '',
              submitting: false,
              error: '',
            },
          })
          const note = (resp && resp.remote_sync && resp.remote_sync.note) || '远端已开启'
          wx.showToast({ title: '已开启 · ' + note.slice(0, 14), icon: 'success', duration: 2200 })
          this.refresh(false, true)
        })
        .catch((err) => {
          this.setData({
            actingCampaignId: 0,
            'launchModal.submitting': false,
            'launchModal.error': (err && err.message) || '开启投放失败，请检查口令与账户余额',
          })
        })
    },

    onSyncAccount(event) {
      const id = Number(event.currentTarget.dataset.id)
      if (!id) return
      hapticLight()
      wx.showLoading({ title: '刷新余额中' })
      api
        .post('/api/ua/accounts/' + id + '/sync', {}, undefined, { timeout: 20000 })
        .then((res) => {
          wx.hideLoading()
          const msg = (res && res.probe && res.probe.message) || '余额已刷新'
          wx.showToast({ title: msg.slice(0, 16), icon: 'none', duration: 1600 })
          this.refresh(false, true)
        })
        .catch((err) => {
          wx.hideLoading()
          wx.showToast({ title: (err && err.message) || '刷新失败', icon: 'none', duration: 1800 })
        })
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
