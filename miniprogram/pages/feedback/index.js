const api = require('../../utils/api')
const icons = require('../../utils/game-icon')
const diag = require('../../utils/diag')
const {
  buildRoadmapCopyText,
  formatDateTime,
  mapFeedbackCard,
} = require('../../utils/feedback-view')

Page({
  data: {
    loading: true,
    syncing: false,
    generatingRoadmap: false,
    error: '',
    activeTab: 'feed',
    selectedGame: 'all',
    selectedGameName: '全部游戏',
    selectedNeedsBind: false,
    filterMode: 'valuable',
    summary: {
      total_items: 0,
      player_items: 0,
      valuable_count: 0,
      p0_bug_count: 0,
      planned_count: 0,
      connected_games: 0,
    },
    gameChips: [],
    items: [],
    roadmap: null,
    roadmapTimeText: '',
  },

  onLoad(options) {
    const game = options && options.game ? decodeURIComponent(options.game) : 'all'
    const tab = options && options.tab === 'roadmap' ? 'roadmap' : 'feed'
    this.setData({ selectedGame: game, activeTab: tab })
    this.load()
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  onRefresh() {
    this.load()
  },

  buildQuery() {
    const q = { limit: 80 }
    if (this.data.selectedGame && this.data.selectedGame !== 'all') {
      q.game = this.data.selectedGame
    }
    if (this.data.filterMode === 'valuable') {
      q.valuable_only = '1'
    } else if (this.data.filterMode === 'bug') {
      q.category = 'bug_crash'
    } else if (this.data.filterMode === 'planned') {
      q.status = 'planned'
    }
    return q
  },

  load() {
    const seq = (this._seq || 0) + 1
    this._seq = seq
    this.setData({ loading: true, error: '' })
    const gameParam = this.data.selectedGame || 'all'
    return Promise.all([
      api.get('/api/manage/feedback/overview'),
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
          (g) => g && (g.mp_session_alive || g.total_items > 0 || (g.channels && g.channels.length > 0)),
        )
        const gameChips = activeGames.map((g) => {
          const chs = Array.isArray(g.channels) ? g.channels : []
          const needsBind = chs.some((c) => c && c.status === 'needs_bind')
          return {
            game_key: g.game_key,
            display_name: g.display_name || g.game_key,
            icon: icons.displaySrc(g.game_key),
            valuable_count: Number(g.valuable_count || 0),
            p0_bug_count: Number(g.p0_bug_count || 0),
            needsBind,
          }
        })

        const selChip = gameChips.find((c) => c.game_key === gameParam)
        const selectedGameName =
          gameParam === 'all' ? '全部游戏' : (selChip && selChip.display_name) || gameParam
        const selectedNeedsBind = Boolean(selChip && selChip.needsBind)

        const rawItems = Array.isArray(list.items) ? list.items : []
        const items = rawItems.map((it) => mapFeedbackCard(it, (gk) => icons.displaySrc(gk)))
        const digest = rm && rm.digest ? rm.digest : null

        this.setData({
          loading: false,
          summary: ov.summary || this.data.summary,
          gameChips,
          selectedGameName,
          selectedNeedsBind,
          items,
          roadmap: digest,
          roadmapTimeText: digest ? formatDateTime(digest.created_at) : '',
        })
        diag.log(`feedback-load-ok items=${items.length} game=${gameParam}`)
      })
      .catch((err) => {
        if (seq !== this._seq) return
        this.setData({
          loading: false,
          error: (err && err.message) || '加载失败',
        })
      })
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

  onSelectFilter(e) {
    const mode = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.mode) || 'valuable'
    if (mode === this.data.filterMode) return
    this.setData({ filterMode: mode })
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
        { game_key: this.data.selectedGame || 'all', window_days: 180 },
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
