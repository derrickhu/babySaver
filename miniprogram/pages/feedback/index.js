const api = require('../../utils/api')
const auth = require('../../utils/auth')
const icons = require('../../utils/game-icon')
const diag = require('../../utils/diag')
const {
  buildClassificationChips,
  buildRoadmapCopyText,
  formatDateTime,
  mapFeedbackCard,
} = require('../../utils/feedback-view')

const WINDOW_OPTIONS = [
  { days: 7, label: '近7天' },
  { days: 30, label: '近30天' },
  { days: 90, label: '近90天' },
  { days: 0, label: '全部历史' },
]

const STATUS_OPTIONS = [
  { key: 'all', label: '全部状态' },
  { key: 'new', label: '待处理' },
  { key: 'planned', label: '已入规划' },
  { key: 'resolved', label: '已解决' },
]

Page({
  data: {
    loading: true,
    syncing: false,
    generatingRoadmap: false,
    error: '',
    activeTab: 'feed',
    windowDays: 30,
    windowOptions: WINDOW_OPTIONS,
    statusOptions: STATUS_OPTIONS,
    selectedGame: 'all',
    selectedGameName: '全部游戏',
    selectedNeedsBind: false,
    sourceFilter: 'all',
    categoryFilter: 'all',
    statusFilter: 'all',
    valuableOnly: true,
    hasActiveFilter: false,
    summary: {
      total_items: 0,
      player_items: 0,
      valuable_count: 0,
      p0_bug_count: 0,
      planned_count: 0,
      connected_games: 0,
      archive_player_items: 0,
      archive_valuable_count: 0,
    },
    viewStats: {
      player_items: 0,
      valuable_count: 0,
      p0_bug_count: 0,
      planned_count: 0,
      archive_player_items: 0,
    },
    gameChips: [],
    channelChips: [],
    categoryChips: [],
    items: [],
    roadmap: null,
    roadmapTimeText: '',
  },

  onLoad(options) {
    const game = options && options.game ? decodeURIComponent(options.game) : 'all'
    const tab = options && options.tab === 'roadmap' ? 'roadmap' : 'feed'
    const days = options && options.days !== undefined ? Number(options.days) : 30
    this._loadedOnce = true
    this.setData({
      selectedGame: game,
      activeTab: tab,
      windowDays: Number.isFinite(days) ? days : 30,
    })
    this.load()
  },

  onShow() {
    diag.log('feedback-onShow')
    auth.selectTab(this, 3)
    if (this._loadedOnce) {
      this._loadedOnce = false
      return
    }
    this.load()
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  onRefresh() {
    this.load()
  },

  buildQuery() {
    const q = {
      limit: 100,
      days: this.data.windowDays,
      sort: 'latest',
    }
    if (this.data.selectedGame && this.data.selectedGame !== 'all') {
      q.game = this.data.selectedGame
    }
    if (this.data.sourceFilter && this.data.sourceFilter !== 'all') {
      q.source = this.data.sourceFilter
    }
    if (this.data.categoryFilter && this.data.categoryFilter !== 'all') {
      q.category = this.data.categoryFilter
    }
    if (this.data.statusFilter && this.data.statusFilter !== 'all') {
      q.status = this.data.statusFilter
    }
    if (this.data.valuableOnly) {
      q.valuable_only = '1'
    }
    return q
  },

  load() {
    const seq = (this._seq || 0) + 1
    this._seq = seq
    this.setData({ loading: true, error: '' })
    const gameParam = this.data.selectedGame || 'all'
    const daysParam = this.data.windowDays
    const overviewQuery = { days: daysParam }
    if (gameParam !== 'all') overviewQuery.game = gameParam

    return Promise.all([
      api.get('/api/manage/feedback/overview', overviewQuery),
      api.get('/api/manage/feedback/items', this.buildQuery()),
      api.get('/api/manage/feedback/roadmap', { game: gameParam }),
    ])
      .then((triple) => {
        if (seq !== this._seq) return
        const ov = triple[0] || {}
        const list = triple[1] || {}
        const rm = triple[2] || {}

        const rawGames = Array.isArray(ov.games) ? ov.games : []
        const activeGames = rawGames.filter(
          (g) =>
            g &&
            (g.mp_session_alive ||
              g.total_items > 0 ||
              g.archive_player_items > 0 ||
              (g.channels && g.channels.length > 0)),
        )
        const gameChips = activeGames.map((g) => {
          const chs = Array.isArray(g.channels) ? g.channels : []
          const needsBind = chs.some((c) => c && c.status === 'needs_bind')
          return {
            game_key: g.game_key,
            display_name: g.display_name || g.game_key,
            icon: icons.displaySrc(g.game_key),
            player_items: Number(g.player_items || 0),
            valuable_count: Number(g.valuable_count || 0),
            p0_bug_count: Number(g.p0_bug_count || 0),
            planned_count: Number(g.planned_count || 0),
            archive_player_items: Number(g.archive_player_items || 0),
            needsBind,
          }
        })

        const selChip = gameChips.find((c) => c.game_key === gameParam)
        const selectedGameName =
          gameParam === 'all' ? '全部游戏' : (selChip && selChip.display_name) || gameParam
        const selectedNeedsBind = Boolean(selChip && selChip.needsBind)

        const ovSum = Object.assign(
          {
            total_items: 0,
            player_items: 0,
            valuable_count: 0,
            p0_bug_count: 0,
            planned_count: 0,
            connected_games: 0,
            archive_player_items: 0,
            archive_valuable_count: 0,
          },
          ov.summary || {},
        )

        const viewStats =
          gameParam === 'all' || !selChip
            ? {
                player_items: Number(ovSum.player_items || 0),
                valuable_count: Number(ovSum.valuable_count || 0),
                p0_bug_count: Number(ovSum.p0_bug_count || 0),
                planned_count: Number(ovSum.planned_count || 0),
                archive_player_items: Number(ovSum.archive_player_items || 0),
              }
            : {
                player_items: selChip.player_items,
                valuable_count: selChip.valuable_count,
                p0_bug_count: selChip.p0_bug_count,
                planned_count: selChip.planned_count,
                archive_player_items: selChip.archive_player_items,
              }

        const chips = buildClassificationChips(ov)
        const rawItems = Array.isArray(list.items) ? list.items : []
        const nowMs = Date.now()
        const items = rawItems.map((it) => mapFeedbackCard(it, (gk) => icons.displaySrc(gk), nowMs))
        const digest = rm && rm.digest ? rm.digest : null

        const hasActiveFilter =
          this.data.sourceFilter !== 'all' ||
          this.data.categoryFilter !== 'all' ||
          this.data.statusFilter !== 'all' ||
          this.data.valuableOnly

        this.setData({
          loading: false,
          summary: ovSum,
          viewStats,
          gameChips,
          channelChips: chips.channelChips,
          categoryChips: chips.categoryChips,
          selectedGameName,
          selectedNeedsBind,
          hasActiveFilter,
          items,
          roadmap: digest,
          roadmapTimeText: digest ? formatDateTime(digest.created_at, nowMs) : '',
        })
        diag.log(`feedback-load-ok days=${daysParam} items=${items.length} game=${gameParam}`)
      })
      .catch((err) => {
        if (seq !== this._seq) return
        this.setData({
          loading: false,
          error: (err && err.message) || '加载失败',
        })
      })
  },

  onSelectWindow(e) {
    const raw = e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.days : 30
    const days = Number(raw)
    if (!Number.isFinite(days) || days === this.data.windowDays) return
    this.setData({ windowDays: days })
    this.load()
  },

  onSelectGame(e) {
    const key = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key) || 'all'
    if (key === this.data.selectedGame) return
    this.setData({ selectedGame: key })
    this.load()
  },

  onSwitchTab(e) {
    const tab = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.tab) || 'feed'
    if (tab === this.data.activeTab) return
    this.setData({ activeTab: tab })
  },

  onSelectSource(e) {
    const src = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key) || 'all'
    if (src === this.data.sourceFilter) return
    this.setData({ sourceFilter: src })
    this.load()
  },

  onSelectCategory(e) {
    const cat = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key) || 'all'
    if (cat === this.data.categoryFilter) return
    this.setData({ categoryFilter: cat })
    this.load()
  },

  onSelectStatus(e) {
    const st = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key) || 'all'
    if (st === this.data.statusFilter) return
    this.setData({ statusFilter: st })
    this.load()
  },

  onToggleValuable() {
    this.setData({ valuableOnly: !this.data.valuableOnly })
    this.load()
  },

  onResetFilters() {
    this.setData({
      sourceFilter: 'all',
      categoryFilter: 'all',
      statusFilter: 'all',
      valuableOnly: false,
    })
    this.load()
  },

  onPreviewMedia(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {}
    const current = ds.url || ''
    const urls = Array.isArray(ds.urls) && ds.urls.length ? ds.urls : current ? [current] : []
    if (!urls.length) return
    wx.previewImage({ current: current || urls[0], urls })
  },

  onSyncNow() {
    if (this.data.syncing) return
    this.setData({ syncing: true })
    api
      .post('/api/manage/feedback/sync-now', {
        game_key: this.data.selectedGame || 'all',
        actor: '胡毅(小程序)',
      })
      .then((res) => {
        if (!res || res.ok === false) throw new Error((res && res.error) || '派发拉取失败')
        wx.showToast({ title: '已触发同步，稍候刷新', icon: 'none', duration: 2200 })
        const jobId = res.job && res.job.id
        if (!jobId) {
          setTimeout(() => {
            this.setData({ syncing: false })
            this.load()
          }, 5000)
          return
        }
        let tries = 0
        const poll = () => {
          tries += 1
          api
            .get(`/api/manage/releases/jobs/${encodeURIComponent(String(jobId))}`, { _t: Date.now() }, { timeout: 8000 })
            .then((jr) => {
              const st = jr && jr.job && jr.job.status
              if (st === 'succeeded') {
                this.setData({ syncing: false })
                wx.showToast({ title: '舆情已更新', icon: 'success' })
                this.load()
              } else if (st === 'failed' || tries >= 10) {
                this.setData({ syncing: false })
                this.load()
              } else {
                setTimeout(poll, 2000)
              }
            })
            .catch(() => {
              this.setData({ syncing: false })
              this.load()
            })
        }
        setTimeout(poll, 2000)
      })
      .catch((err) => {
        this.setData({ syncing: false })
        wx.showToast({ title: (err && err.message) || '同步失败', icon: 'none' })
      })
  },

  onGenerateRoadmap() {
    if (this.data.generatingRoadmap) return
    this.setData({ generatingRoadmap: true })
    wx.showLoading({ title: 'AI 提炼规划中…', mask: true })
    api
      .post(
        '/api/manage/feedback/roadmap',
        {
          game_key: this.data.selectedGame || 'all',
          window_days: this.data.windowDays,
        },
        undefined,
        { timeout: 60000 },
      )
      .then((res) => {
        wx.hideLoading()
        this.setData({ generatingRoadmap: false })
        const digest = res && res.digest ? res.digest : null
        if (digest) {
          this.setData({
            roadmap: digest,
            roadmapTimeText: formatDateTime(digest.created_at),
          })
          wx.showToast({ title: '规划已更新', icon: 'success' })
        }
      })
      .catch((err) => {
        wx.hideLoading()
        this.setData({ generatingRoadmap: false })
        wx.showToast({ title: (err && err.message) || '生成失败', icon: 'none' })
      })
  },

  onCopyRoadmap() {
    const text = buildRoadmapCopyText(this.data.selectedGameName, this.data.roadmap)
    if (!text) return
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '已复制规划文本', icon: 'success' }),
    })
  },

  onTriageItem(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {}
    const id = Number(ds.id || 0)
    if (!id) return
    wx.showActionSheet({
      itemList: ['🚀 纳入下版本规划', '✅ 标记已解决', '↩ 退回待处理', '🙈 忽略此条'],
      success: (res) => {
        const statusByIdx = ['planned', 'resolved', 'new', 'ignored']
        const nextStatus = statusByIdx[res.tapIndex]
        if (!nextStatus) return
        api
          .post(`/api/manage/feedback/items/${id}/triage`, {
            triage_status: nextStatus,
            ai_is_valuable: nextStatus === 'planned' ? true : undefined,
          })
          .then(() => {
            wx.showToast({ title: '状态已更新', icon: 'success' })
            this.load()
          })
          .catch((err) => {
            wx.showToast({ title: (err && err.message) || '更新失败', icon: 'none' })
          })
      },
    })
  },
})
