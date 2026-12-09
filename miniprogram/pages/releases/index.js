const api = require('../../utils/api')
const auth = require('../../utils/auth')
const icons = require('../../utils/game-icon')
const { findGame } = require('../../utils/games')
const diag = require('../../utils/diag')

const STAGE_META = {
  trial_uploaded: { text: '待提审', tone: 'blue' },
  trial_verified: { text: '待提审', tone: 'blue' },
  audit_submitted: { text: '已提审', tone: 'amber' },
  audit_approved: { text: '待发外网', tone: 'purple' },
  released: { text: '已发外网', tone: 'green' },
  rejected: { text: '待提审', tone: 'red' },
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

function formatElapsed(ts) {
  if (!ts) return ''
  const diffMin = Math.max(0, Math.floor((Date.now() - Number(ts)) / 60000))
  if (diffMin < 1) return '刚刚'
  if (diffMin < 60) return `${diffMin}分钟`
  const hours = Math.floor(diffMin / 60)
  if (hours < 24) return `${hours}小时`
  const days = Math.floor(hours / 24)
  const rem = hours % 24
  return rem > 0 ? `${days}天${rem}小时` : `${days}天`
}

function getActionRank(stage, dyAuditStatus) {
  if (stage === 'audit_approved' || dyAuditStatus === 0) return 0
  if (stage === 'audit_submitted' || dyAuditStatus === 2) return 1
  if (stage === 'rejected' || dyAuditStatus === 1) return 2
  if (stage === 'trial_uploaded' || stage === 'trial_verified') return 3
  if (stage === 'released') return 4
  return 5
}

function mapWechatRow(row) {
  const wl = row.wechat_live || {}
  const rel = row.latest_release || null
  const local = findGame(row.game_key)
  const displayName = row.display_name || (local && local.displayName) || row.game_key
  const stage = (rel && rel.stage) || ''
  const expVer = (rel && rel.version) || wl.exp_version || ''
  const onlineVer = wl.online_version || ''
  const rollbackVer = wl.last_rollback_version || ''
  const updatedAt = Number((rel && rel.updated_at) || wl.exp_commit_time || 0)
  const expTime = shortDate(updatedAt)
  const elapsedText = stage === 'audit_submitted' ? formatElapsed(updatedAt) : ''
  const meta = rel && STAGE_META[stage] ? STAGE_META[stage] : null
  const isReadyPublish = stage === 'audit_approved'
  const isInAudit = stage === 'audit_submitted'

  const onlineTag = onlineVer ? `线上 v${onlineVer}` : rollbackVer ? `历史 v${rollbackVer}` : ''
  let subText = ''
  if (isReadyPublish) {
    subText = [onlineTag, expVer ? `v${expVer} 待发外网` : '待发外网'].filter(Boolean).join(' · ')
  } else if (isInAudit && elapsedText) {
    subText = [onlineTag, expVer ? `v${expVer}` : '', `已提审 ${elapsedText}`].filter(Boolean).join(' · ')
  } else if (stage === 'released') {
    subText = [onlineVer ? `线上 v${onlineVer}` : expVer ? `线上 v${expVer}` : '', expTime].filter(Boolean).join(' · ')
  } else {
    subText = [onlineTag, expVer && expVer !== onlineVer ? `最新 v${expVer}` : '', expTime].filter(Boolean).join(' · ')
  }
  if (!subText) subText = row.game_key

  return {
    game_key: row.game_key,
    display_name: displayName,
    mark: String(displayName || '?').slice(0, 1),
    wechat_app_id: row.wechat_app_id || wl.app_id || (local && local.wechatAppId) || '',
    douyin_app_id: row.douyin_app_id || (local && local.douyinAppId) || '',
    icon: icons.displaySrc(row.game_key),
    version: expVer,
    onlineVersion: onlineVer,
    stage,
    updatedAt,
    elapsedText,
    isReadyPublish,
    isInAudit,
    actionRank: getActionRank(stage, null),
    badgeText: meta ? meta.text : onlineVer ? '已发外网' : expVer ? '待提审' : '暂无版本',
    badgeTone: meta ? meta.tone : onlineVer ? 'green' : expVer ? 'blue' : 'muted',
    subText,
    qrShortUrl: '',
  }
}

function mapDouyinRow(row) {
  const dl = row.douyin_live || {}
  const rel = row.latest_douyin_release || null
  const local = findGame(row.game_key)
  const displayName = row.display_name || (local && local.displayName) || row.game_key
  const douyinAppId = row.douyin_app_id || dl.app_id || (local && local.douyinAppId) || ''
  const stage = (rel && rel.stage) || ''
  const expVer = (rel && rel.version) || dl.exp_version || ''
  const updatedAt = Number((rel && rel.updated_at) || dl.exp_commit_time || 0)
  const expTime = shortDate(updatedAt)
  const qrShortUrl = dl.exp_qr_short_url || (rel && rel.qr_short_url) || ''
  const dyStatus = dl.audit_status && typeof dl.audit_status.status === 'number' ? dl.audit_status.status : null
  const isReadyPublish = stage === 'audit_approved' || dyStatus === 0
  const isInAudit = !isReadyPublish && (stage === 'audit_submitted' || dyStatus === 2)
  const elapsedText = isInAudit ? formatElapsed(updatedAt) : ''

  let badgeText = '暂无版本'
  let badgeTone = 'muted'
  if (isReadyPublish) {
    badgeText = '待发外网'
    badgeTone = 'purple'
  } else if (dl.audit_status && dl.audit_status.status_label) {
    badgeText = dl.audit_status.status_label
    badgeTone = dyStatus === 1 ? 'red' : 'amber'
  } else if (rel && STAGE_META[stage]) {
    badgeText = STAGE_META[stage].text
    badgeTone = STAGE_META[stage].tone
  } else if (dl.online_version) {
    badgeText = '已发外网'
    badgeTone = 'green'
  } else if (expVer) {
    badgeText = '待提审'
    badgeTone = 'blue'
  }

  return {
    game_key: row.game_key,
    display_name: displayName,
    mark: String(displayName || '?').slice(0, 1),
    wechat_app_id: row.wechat_app_id || '',
    douyin_app_id: douyinAppId,
    icon: icons.displaySrc(row.game_key),
    version: expVer,
    stage,
    updatedAt,
    elapsedText,
    isReadyPublish,
    isInAudit,
    actionRank: getActionRank(stage, dyStatus),
    badgeText,
    badgeTone,
    subText:
      [
        dl.online_version ? `线上 v${dl.online_version}` : '',
        expVer ? `v${expVer}` : '',
        isInAudit && elapsedText ? `审核中 ${elapsedText}` : expTime,
      ]
        .filter(Boolean)
        .join(' · ') || row.game_key,
    qrShortUrl,
  }
}

Page({
  data: {
    platform: 'wechat',
    loading: true,
    refreshing: false,
    error: '',
    keyword: '',
    rawGames: [],
    runnerStatus: {
      online: false,
      wechatOnline: false,
      douyinOnline: false,
    },
    runnerActiveForPlatform: true,
    wechatCount: 0,
    douyinCount: 0,
    wechatReadyCount: 0,
    douyinReadyCount: 0,
    readyPublishList: [],
    inAuditList: [],
    items: [],
    skelItems: [1, 2, 3, 4],
    filteredItems: [],
    qrModal: {
      visible: false,
      loading: false,
      gameName: '',
      trialUrl: '',
      releaseUrl: '',
      shortUrl: '',
      version: '',
      error: '',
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

  applyFilter(items, keyword) {
    const kw = String(keyword || '').trim().toLowerCase()
    if (!kw) return items || []
    return (items || []).filter((x) => {
      const hitName = String(x.display_name || '').toLowerCase().indexOf(kw) >= 0
      const hitKey = String(x.game_key || '').toLowerCase().indexOf(kw) >= 0
      const hitId = String(x.douyin_app_id || x.wechat_app_id || '').toLowerCase().indexOf(kw) >= 0
      return hitName || hitKey || hitId
    })
  },

  rebuildView(platform, rawGames, runnerStatus, keyword) {
    const isDy = platform === 'douyin'
    const rs = runnerStatus || {}
    const runnerActiveForPlatform = Boolean(
      isDy ? rs.douyin_online || rs.douyinOnline : rs.wechat_online || rs.wechatOnline,
    )
    const wxItems = (rawGames || []).map(mapWechatRow)
    const dyRaw = (rawGames || []).filter((r) => Boolean(r.douyin_app_id || r.latest_douyin_release))
    const dyItems = dyRaw.map(mapDouyinRow)

    const sortByAction = (arr) =>
      arr.slice().sort((a, b) => {
        if (a.actionRank !== b.actionRank) return a.actionRank - b.actionRank
        return (b.updatedAt || 0) - (a.updatedAt || 0)
      })

    const items = sortByAction(isDy ? dyItems : wxItems)
    const readyPublishList = items
      .filter((x) => x.isReadyPublish)
      .map((x) => ({
        game_key: x.game_key,
        display_name: x.display_name,
        version: x.version,
      }))
    const inAuditList = items
      .filter((x) => x.isInAudit)
      .map((x) => ({
        game_key: x.game_key,
        display_name: x.display_name,
        version: x.version,
        elapsedText: x.elapsedText,
      }))

    this.setData({
      platform,
      loading: false,
      refreshing: false,
      rawGames,
      runnerStatus: {
        online: Boolean(rs.online),
        wechatOnline: Boolean(rs.wechat_online || rs.wechatOnline),
        douyinOnline: Boolean(rs.douyin_online || rs.douyinOnline),
      },
      runnerActiveForPlatform,
      wechatCount: wxItems.length,
      douyinCount: dyItems.length,
      wechatReadyCount: wxItems.filter((x) => x.isReadyPublish).length,
      douyinReadyCount: dyItems.filter((x) => x.isReadyPublish).length,
      readyPublishList,
      inAuditList,
      items,
      filteredItems: this.applyFilter(items, keyword),
    })
  },

  load(refreshRemote) {
    const seq = (this._seq || 0) + 1
    this._seq = seq
    this.setData({ refreshing: true, error: '' })
    return api
      .get('/api/manage/releases/overview', refreshRemote ? { refresh: '1' } : undefined)
      .then((res) => {
        if (seq !== this._seq) return
        if (!res || res.ok === false) throw new Error((res && res.error) || '加载失败')
        this.rebuildView(
          this.data.platform,
          res.games || [],
          res.runner_status || {},
          this.data.keyword,
        )
        diag.log(`releases-load-ok items=${(res.games || []).length} platform=${this.data.platform}`)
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

  onSwitchPlatform(event) {
    const next = event.currentTarget.dataset.p || 'wechat'
    if (next === this.data.platform) return
    this.rebuildView(next, this.data.rawGames, this.data.runnerStatus, this.data.keyword)
  },

  onRefresh() {
    if (this.data.refreshing) return
    this.load(true)
  },

  onSearch(e) {
    const keyword = e.detail.value || ''
    this.setData({
      keyword,
      filteredItems: this.applyFilter(this.data.items, keyword),
    })
  },

  clearSearch() {
    this.setData({
      keyword: '',
      filteredItems: this.applyFilter(this.data.items, ''),
    })
  },

  launchGame(event) {
    const appId = event.currentTarget.dataset.appid
    const envVersion = event.currentTarget.dataset.env || 'trial'
    const name = event.currentTarget.dataset.name || '小游戏'
    if (!appId) {
      wx.showToast({ title: '缺少 AppID', icon: 'none' })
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
          content: msg || '请确认已加入该小游戏体验成员',
          showCancel: false,
        })
      },
    })
  },

  openDouyinQr(event) {
    const gameKey = event.currentTarget.dataset.key
    const name = event.currentTarget.dataset.name || gameKey
    if (!gameKey) return
    this.setData({
      qrModal: {
        visible: true,
        loading: true,
        gameName: name,
        trialUrl: '',
        releaseUrl: '',
        shortUrl: '',
        version: '',
        error: '',
      },
    })
    Promise.all([
      api
        .get(`/api/manage/releases/${encodeURIComponent(gameKey)}/qrcode`, {
          platform: 'douyin',
          env: 'trial',
          format: 'base64',
        })
        .catch(() => ({ ok: false })),
      api
        .get(`/api/manage/releases/${encodeURIComponent(gameKey)}/qrcode`, {
          platform: 'douyin',
          env: 'release',
          format: 'base64',
        })
        .catch(() => ({ ok: false })),
    ]).then((pair) => {
      const trial = pair[0]
      const rel = pair[1]
      this.setData({
        'qrModal.loading': false,
        'qrModal.trialUrl': (trial && trial.ok && trial.data_url) || '',
        'qrModal.releaseUrl': (rel && rel.ok && rel.data_url) || '',
        'qrModal.shortUrl': (trial && trial.short_url) || '',
        'qrModal.version': (trial && trial.version) || '',
        'qrModal.error': !(trial && trial.ok) && !(rel && rel.ok) ? '暂无二维码' : '',
      })
    })
  },

  closeQrModal() {
    this.setData({ 'qrModal.visible': false })
  },

  noop() {},

  copyShortUrl(event) {
    const url =
      (event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.url) ||
      this.data.qrModal.shortUrl
    if (!url) {
      wx.showToast({ title: '暂无短链', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: url,
      success: () => wx.showToast({ title: '已复制短链', icon: 'success' }),
    })
  },

  saveQrImage(event) {
    const dataUrl = event.currentTarget.dataset.src || ''
    if (!dataUrl || dataUrl.indexOf('base64,') < 0) return
    const base64Body = dataUrl.split('base64,')[1]
    const filePath = `${wx.env.USER_DATA_PATH}/dy_qr_${Date.now()}.png`
    const fs = wx.getFileSystemManager()
    fs.writeFile({
      filePath,
      data: base64Body,
      encoding: 'base64',
      success: () => {
        wx.previewImage({ urls: [filePath], current: filePath })
      },
      fail: () => {
        wx.showToast({ title: '请长按保存', icon: 'none' })
      },
    })
  },

  openDetail(event) {
    const gameKey = event.currentTarget.dataset.key
    if (!gameKey) return
    const platform = this.data.platform || 'wechat'
    wx.navigateTo({
      url: `/pages/release-detail/index?gameKey=${encodeURIComponent(gameKey)}&platform=${platform}`,
    })
  },
})
