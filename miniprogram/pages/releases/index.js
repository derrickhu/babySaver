const api = require('../../utils/api')
const auth = require('../../utils/auth')
const icons = require('../../utils/game-icon')
const { findGame } = require('../../utils/games')
const diag = require('../../utils/diag')

const DOUYIN_STAGE = {
  trial_uploaded: { text: '待提审', tone: 'blue' },
  trial_verified: { text: '待提审', tone: 'blue' },
  audit_submitted: { text: '抖音审核中', tone: 'blue' },
  audit_approved: { text: '已过审 · 待发布', tone: 'purple' },
  released: { text: '已发外网', tone: 'green' },
  rejected: { text: '审核未通过', tone: 'red' },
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

function mapWechatRow(row) {
  const wl = row.wechat_live || {}
  const rel = row.latest_release || null
  const local = findGame(row.game_key)
  const displayName = row.display_name || (local && local.displayName) || row.game_key
  const expVer = wl.exp_version || (rel && rel.version) || ''
  const expTime = shortDate((rel && rel.updated_at) || wl.exp_commit_time)

  return {
    game_key: row.game_key,
    display_name: displayName,
    mark: String(displayName || '?').slice(0, 1),
    wechat_app_id: row.wechat_app_id || wl.app_id || (local && local.wechatAppId) || '',
    douyin_app_id: row.douyin_app_id || (local && local.douyinAppId) || '',
    icon: icons.displaySrc(row.game_key),
    badgeText: expVer ? `开发版 v${expVer}` : '待传包',
    badgeTone: expVer ? 'blue' : 'muted',
    subText: expVer
      ? [expTime ? `更新 ${expTime}` : '', row.wechat_app_id || wl.app_id || row.game_key].filter(Boolean).join(' · ')
      : row.wechat_app_id || wl.app_id || row.game_key,
    qrShortUrl: '',
  }
}

function mapDouyinRow(row) {
  const dl = row.douyin_live || {}
  const rel = row.latest_douyin_release || null
  const local = findGame(row.game_key)
  const displayName = row.display_name || (local && local.displayName) || row.game_key
  const douyinAppId = row.douyin_app_id || dl.app_id || (local && local.douyinAppId) || ''
  const expVer = dl.exp_version || (rel && rel.version) || ''
  const expTime = shortDate((rel && rel.updated_at) || dl.exp_commit_time)
  const qrShortUrl = dl.exp_qr_short_url || (rel && rel.qr_short_url) || ''

  let badgeText = '待传包'
  let badgeTone = 'muted'
  if (dl.audit_status && dl.audit_status.status_label) {
    badgeText = dl.audit_status.status_label
    badgeTone = dl.audit_status.status === 1 ? 'red' : 'blue'
  } else if (rel && DOUYIN_STAGE[rel.stage]) {
    badgeText = DOUYIN_STAGE[rel.stage].text
    badgeTone = DOUYIN_STAGE[rel.stage].tone
  } else if (dl.online_version) {
    badgeText = `外网 v${dl.online_version}`
    badgeTone = 'green'
  } else if (expVer) {
    badgeText = `测试版 v${expVer}`
    badgeTone = 'blue'
  }

  return {
    game_key: row.game_key,
    display_name: displayName,
    mark: String(displayName || '?').slice(0, 1),
    wechat_app_id: row.wechat_app_id || '',
    douyin_app_id: douyinAppId,
    icon: icons.displaySrc(row.game_key),
    badgeText,
    badgeTone,
    subText: [
      dl.online_version ? `线上 v${dl.online_version}` : '',
      expVer ? `测试 v${expVer}` : '',
      expTime,
    ]
      .filter(Boolean)
      .join(' · ') || douyinAppId || row.game_key,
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
    runnerActiveForPlatform: false,
    wechatCount: 0,
    douyinCount: 0,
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
    const dyRaw = (rawGames || []).filter((r) => Boolean(r.douyin_app_id || r.latest_douyin_release))
    const items = isDy ? dyRaw.map(mapDouyinRow) : (rawGames || []).map(mapWechatRow)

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
      wechatCount: (rawGames || []).length,
      douyinCount: dyRaw.length,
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
        if (!res || res.ok === false) throw new Error((res && res.error) || '版本数据加载失败')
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
        'qrModal.error':
          !(trial && trial.ok) && !(rel && rel.ok)
            ? '暂无抖音测试码与正式码'
            : '',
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
      wx.showToast({ title: '暂无测试短链', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: url,
      success: () => wx.showToast({ title: '已复制抖音测试短链', icon: 'success' }),
    })
  },

  saveQrImage(event) {
    const dataUrl = event.currentTarget.dataset.src || ''
    if (!dataUrl || dataUrl.indexOf('base64,') < 0) return
    const base64Body = dataUrl.split('base64,')[1]
    const filePath = `${wx.env.USER_DATA_PATH}/dy_qr_${Date.now()}.png`
    wx.getFileSystemManager().writeFile({
      filePath,
      data: base64Body,
      encoding: 'base64',
      success: () => {
        wx.previewImage({ urls: [filePath], current: filePath })
      },
      fail: () => {
        wx.showToast({ title: '请长按图片保存', icon: 'none' })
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
