const api = require('../../utils/api')
const auth = require('../../utils/auth')
const icons = require('../../utils/game-icon')
const { findGame } = require('../../utils/games')
const diag = require('../../utils/diag')

const STAGE_LABEL = {
  trial_uploaded: { text: '体验待验收', tone: 'amber' },
  trial_verified: { text: '已验收可发', tone: 'blue' },
  audit_submitted: { text: '微信审核中', tone: 'blue' },
  audit_approved: { text: '过审待发外网', tone: 'purple' },
  gray_releasing: { text: '外网灰度中', tone: 'purple' },
  released: { text: '已发外网', tone: 'green' },
  rejected: { text: '已打回', tone: 'red' },
  rolled_back: { text: '已回滚', tone: 'muted' },
}

function shortDate(ts) {
  if (!ts) return ''
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return ''
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const h = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${m}-${day} ${h}:${min}`
}

function mapGameRow(row) {
  const wl = row.wechat_live || {}
  const rel = row.latest_release || null
  const ctrl = row.control || {}
  const local = findGame(row.game_key)
  const displayName = row.display_name || (local && local.displayName) || row.game_key
  const hasOnline = Boolean(wl.online_version || wl.last_rollback_version)
  let stageText = wl.online_version
    ? `外网 v${wl.online_version}`
    : wl.last_rollback_version
      ? '已上线'
      : '未发外网'
  let stageTone = wl.online_version ? 'green' : wl.last_rollback_version ? 'blue' : 'muted'

  if (ctrl.maintenance_mode) {
    stageText = '维护熔断中'
    stageTone = 'red'
  } else if (wl.audit_status) {
    stageText = wl.audit_status.status_label || '微信审核中'
    stageTone = wl.audit_status.status === 0 ? 'blue' : wl.audit_status.status === 1 ? 'red' : 'purple'
  } else if (rel && STAGE_LABEL[rel.stage]) {
    stageText = STAGE_LABEL[rel.stage].text
    stageTone = STAGE_LABEL[rel.stage].tone
  }

  const wxGrayPct = wl.gray_plan && wl.gray_plan.status === 1 ? Number(wl.gray_plan.gray_percentage || 0) : 0
  const expVer = wl.exp_version || (rel && rel.version) || ''
  const expStage = rel && STAGE_LABEL[rel.stage] ? STAGE_LABEL[rel.stage].text : ''
  const expTime = shortDate((rel && rel.updated_at) || wl.exp_commit_time)

  let onlinePrimary = '未发外网'
  let onlineSub = '尚无外网版本'
  if (wl.online_version) {
    onlinePrimary = `v${wl.online_version}`
    onlineSub = shortDate(wl.online_commit_time) || '第三方直连同步'
  } else if (wl.last_rollback_version) {
    onlinePrimary = '已上线'
    onlineSub = `上一回滚版 v${wl.last_rollback_version}`
  }

  return {
    game_key: row.game_key,
    display_name: displayName,
    mark: String(displayName || '?').slice(0, 1),
    wechat_app_id: row.wechat_app_id || wl.app_id || (local && local.wechatAppId) || '',
    icon: icons.displaySrc(row.game_key),
    hasOnline,
    hasTrial: Boolean(expVer),
    onlinePrimary,
    onlineSub,
    trialPrimary: expVer ? `v${expVer}` : '待自动上传',
    trialSub: expVer ? [expStage, expTime].filter(Boolean).join(' · ') : 'AI 上传后自动同步',
    experiencerCount: wl.experiencer_count,
    thirdPartyAuth: Boolean(wl.third_party_authorized),
    stageText,
    stageTone,
    wxGrayPct,
    controlGrayPct: Number(ctrl.gray_percent || 0),
    minVersion: ctrl.min_version || '',
    forceUpdate: Boolean(ctrl.force_update),
    maintenanceMode: Boolean(ctrl.maintenance_mode),
    pendingQa: Number(row.pending_qa_count || 0),
    readyRelease: Number(row.ready_to_release_count || 0),
  }
}

Page({
  data: {
    loading: true,
    refreshing: false,
    error: '',
    filter: 'all',
    keyword: '',
    items: [],
    skelItems: [1, 2, 3, 4],
    filteredItems: [],
    stats: {
      total: 14,
      onlineCount: 0,
      trialCount: 0,
      pendingQa: 0,
      authCount: 0,
      maintCount: 0,
    },
  },

  onShow() {
    diag.log('releases-onShow')
    auth.selectTab(this, 2)
    this.load(false)
  },

  onReady() {
    diag.log('releases-onReady')
  },

  onPullDownRefresh() {
    this.load(true).finally(() => wx.stopPullDownRefresh())
  },

  applyFilter(items, filter, keyword) {
    const kw = String(keyword || '').trim().toLowerCase()
    return (items || []).filter((x) => {
      if (filter === 'trial' && !x.hasTrial) return false
      if (filter === 'pending_qa' && !(x.pendingQa > 0)) return false
      if (filter === 'online' && !x.hasOnline) return false
      if (filter === 'maint' && !x.maintenanceMode) return false
      if (kw) {
        const hitName = String(x.display_name || '').toLowerCase().indexOf(kw) >= 0
        const hitKey = String(x.game_key || '').toLowerCase().indexOf(kw) >= 0
        if (!hitName && !hitKey) return false
      }
      return true
    })
  },

  load(refreshWechat) {
    const seq = (this._seq || 0) + 1
    this._seq = seq
    this.setData({ refreshing: true, error: '' })
    return api
      .get('/api/manage/releases/overview', refreshWechat ? { refresh: '1' } : undefined)
      .then((res) => {
        if (seq !== this._seq) return
        if (!res || res.ok === false) throw new Error((res && res.error) || '版本数据加载失败')
        const items = (res.games || []).map(mapGameRow)
        const open = res.open_platform || {}
        const stats = {
          total: items.length,
          onlineCount: items.filter((x) => x.hasOnline).length,
          trialCount: items.filter((x) => x.hasTrial).length,
          pendingQa: items.reduce((s, x) => s + x.pendingQa, 0),
          authCount: Number(open.authorized_count || 0),
          maintCount: items.filter((x) => x.maintenanceMode).length,
        }
        this.setData({
          loading: false,
          refreshing: false,
          items,
          stats,
          filteredItems: this.applyFilter(items, this.data.filter, this.data.keyword),
        })
        diag.log(`releases-load-ok items=${items.length}`)
      })
      .catch((err) => {
        if (seq !== this._seq) return
        this.setData({
          loading: false,
          refreshing: false,
          error: (err && err.message) || '网络异常',
        })
      })
  },

  onRefreshWechat() {
    if (this.data.refreshing) return
    this.load(true)
  },

  onSearch(e) {
    const keyword = e.detail.value || ''
    this.setData({
      keyword,
      filteredItems: this.applyFilter(this.data.items, this.data.filter, keyword),
    })
  },

  clearSearch() {
    this.setData({
      keyword: '',
      filteredItems: this.applyFilter(this.data.items, this.data.filter, ''),
    })
  },

  onFilter(event) {
    const filter = event.currentTarget.dataset.f || 'all'
    this.setData({
      filter,
      filteredItems: this.applyFilter(this.data.items, filter, this.data.keyword),
    })
  },

  launchGame(event) {
    const appId = event.currentTarget.dataset.appid
    const envVersion = event.currentTarget.dataset.env || 'trial'
    const name = event.currentTarget.dataset.name || '小游戏'
    if (!appId) {
      wx.showToast({ title: '该游戏未配置 AppID', icon: 'none' })
      return
    }
    wx.navigateToMiniProgram({
      appId,
      envVersion,
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (/cancel/i.test(msg)) return
        wx.showModal({
          title: `无法打开 ${name}`,
          content: msg || '请确认当前微信号已加入该小游戏体验成员名单',
          showCancel: false,
        })
      },
    })
  },

  openDetail(event) {
    const gameKey = event.currentTarget.dataset.key
    if (!gameKey) return
    wx.navigateTo({ url: `/pages/release-detail/index?gameKey=${encodeURIComponent(gameKey)}` })
  },
})
