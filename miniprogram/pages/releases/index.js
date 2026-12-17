const api = require('../../utils/api')
const auth = require('../../utils/auth')
const icons = require('../../utils/game-icon')
const { findGame } = require('../../utils/games')
const { resolvePlatformReleaseState, runQuickAction, restoreOverviewJobs, releaseText } = require('../../utils/release-quick')
const diag = require('../../utils/diag')

const STAGE_META = {
  trial_uploaded: { text: '待提审', tone: 'blue' },
  trial_verified: { text: '待提审', tone: 'blue' },
  audit_submitted: { text: '审核中', tone: 'amber' },
  audit_approved: { text: '待发外网', tone: 'green' },
  gray_releasing: { text: '灰度中', tone: 'purple' },
  released: { text: '已发外网', tone: 'muted' },
  rejected: { text: '待重提', tone: 'red' },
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

function getActionRank(state) {
  if (state.isReadyPublish) return 0
  if (state.isInAudit) return 1
  if (state.isRejected) return 2
  if (state.canQuickSubmit) return 3
  if (state.stage === 'released') return 4
  return 5
}

function mapPlatformRow(row, platform) {
  const isDy = platform === 'douyin'
  const local = findGame(row.game_key)
  const displayName = row.display_name || (local && local.displayName) || row.game_key
  const st = resolvePlatformReleaseState(row, platform)
  const live = st.live || {}
  const updatedAt = Number((st.effective && st.effective.updated_at) || live.exp_commit_time || 0)
  const expTime = shortDate(updatedAt)

  let badgeText = '暂无版本'
  let badgeTone = 'muted'
  if (st.isReadyPublish) {
    badgeText = '待发外网'
    badgeTone = 'green'
  } else if (st.isInAudit) {
    badgeText = '审核中'
    badgeTone = 'amber'
  } else if (st.isRejected) {
    badgeText = '未通过'
    badgeTone = 'red'
  } else if (st.effective && STAGE_META[st.stage]) {
    badgeText = STAGE_META[st.stage].text
    badgeTone = STAGE_META[st.stage].tone
  } else if (st.onlineVersion) {
    badgeText = '已发外网'
    badgeTone = 'muted'
  } else if (st.latestVersion) {
    badgeText = '待提审'
    badgeTone = 'blue'
  }

  const onlineTag = st.onlineVersion
    ? `线上 v${st.onlineVersion}`
    : !isDy && live.last_rollback_version
      ? `历史 v${live.last_rollback_version}`
      : ''

  let subText = ''
  if (st.isReadyPublish) {
    subText = [
      st.auditVersion ? `过审 v${st.auditVersion}` : '已过审待发',
      onlineTag ? `→ ${onlineTag}` : '',
      st.hasNewerTrial ? `新体验 v${st.latestVersion}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
  } else if (st.isInAudit) {
    const auditSeg = st.auditVersion
      ? `v${st.auditVersion} 审核中${st.elapsedText ? ` ${st.elapsedText}` : ''}`
      : `审核中${st.elapsedText ? ` ${st.elapsedText}` : ''}`
    subText = [
      auditSeg,
      st.hasNewerTrial ? `新包 v${st.latestVersion}` : '',
      onlineTag,
    ]
      .filter(Boolean)
      .join(' · ')
  } else if (st.stage === 'released') {
    subText = [
      st.onlineVersion ? `线上 v${st.onlineVersion}` : st.latestVersion ? `线上 v${st.latestVersion}` : '',
      expTime,
    ]
      .filter(Boolean)
      .join(' · ')
  } else {
    subText = [
      st.latestVersion && st.latestVersion !== st.onlineVersion ? `待审 v${st.latestVersion}` : st.latestVersion ? `v${st.latestVersion}` : '',
      onlineTag,
      !isDy && st.mpDraftCount > 0 ? `草稿${st.mpDraftCount}` : '',
      expTime,
    ]
      .filter(Boolean)
      .join(' · ')
  }
  if (!subText) subText = row.game_key

  const qrShortUrl = isDy
    ? live.exp_qr_short_url || (st.latest && st.latest.qr_short_url) || ''
    : ''

  const capBlocked = Boolean(st.capability && st.capability.blocked)
  const capVerify = Boolean(!isDy && st.capability && st.capability.state === 'verify')
  let publishBtnText = '发外网'
  if (!isDy) {
    if (capBlocked) publishBtnText = '去办理'
    else if (capVerify) publishBtnText = '核验后发'
    else if (!st.activeReleaseId) publishBtnText = '去微信发'
    else if (st.hasNewerTrial && st.activeVersion) publishBtnText = `发 v${st.activeVersion}`
    else publishBtnText = '本人发布'
  }

  let statusBucket = 'other'
  if (st.isReadyPublish) statusBucket = 'ready'
  else if (st.isInAudit) statusBucket = 'audit'
  else if (st.canQuickSubmit || st.isRejected) statusBucket = 'submit'
  else if (st.stage === 'released' || st.onlineVersion) statusBucket = 'live'

  return {
    game_key: row.game_key,
    display_name: displayName,
    mark: String(displayName || '?').slice(0, 1),
    wechat_app_id: row.wechat_app_id || (!isDy && live.app_id) || (local && local.wechatAppId) || '',
    douyin_app_id: row.douyin_app_id || (isDy && live.app_id) || (local && local.douyinAppId) || '',
    icon: icons.displaySrc(row.game_key),
    version: st.auditVersion || st.latestVersion,
    auditVersion: st.auditVersion,
    latestVersion: st.latestVersion,
    onlineVersion: st.onlineVersion,
    hasNewerTrial: st.hasNewerTrial,
    stage: st.stage,
    statusBucket,
    updatedAt,
    elapsedText: st.elapsedText,
    isReadyPublish: st.isReadyPublish,
    isInAudit: st.isInAudit,
    canQuickSubmit: st.canQuickSubmit,
    submitReleaseId: st.submitReleaseId,
    submitVersion: st.submitVersion,
    submitDesc: st.submitDesc,
    activeReleaseId: st.activeReleaseId,
    activeVersion: st.activeVersion,
    needsQaOnPublish: st.needsQaOnPublish,
    capability: st.capability,
    capabilityText: st.capabilityText,
    canPublish: Boolean(st.isReadyPublish),
    publishBtnText,
    actionRank: getActionRank(st),
    badgeText,
    badgeTone,
    subText,
    qrShortUrl,
  }
}

Page({
  data: {
    tabMode: 'release',
    uaSummary: {
      activeCount: 0,
      pendingReviewCount: 0,
      rejectedReviewCount: 0,
      p0Count: 0,
    },
    platform: 'wechat',
    loading: true,
    refreshing: false,
    error: '',
    keyword: '',
    statusFilter: 'all',
    filterChips: [],
    douyinOnline: false,
    wechatCount: 0,
    douyinCount: 0,
    availableAuditCount: 0,
    wechatReadyCount: 0,
    wechatAuditCount: 0,
    douyinReadyCount: 0,
    douyinAuditCount: 0,
    readyPublishList: [],
    inAuditList: [],
    activeJobBanner: null,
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
    if (this.data.tabMode === 'ua') {
      const ua = this.getUaCockpit()
      if (ua && ua.refresh) ua.refresh(false)
      return
    }
    const modal = this.getJobModal && this.getJobModal()
    if (modal && modal.resumePolling) modal.resumePolling()
    this.load(Boolean(this._rawGames))
    this.peekUaBadge()
  },

  peekUaBadge() {
    api
      .get('/api/ua/overview', { days: 7 }, { timeout: 12000 })
      .then((res) => {
        if (!res || !res.ok) return
        const sum = res.summary || {}
        const camps = Array.isArray(res.campaigns) ? res.campaigns : []
        let pending = 0
        let rejected = 0
        for (let i = 0; i < camps.length; i += 1) {
          const c = camps[i]
          if (c && c.status === 'active' && c.remote_delivery) {
            if (c.remote_delivery.delivery_badge === 'pending') pending += 1
            if (c.remote_delivery.delivery_badge === 'rejected') rejected += 1
          }
        }
        this.setData({
          uaSummary: {
            activeCount: Number(sum.active_campaigns_count) || 0,
            pendingReviewCount: pending,
            rejectedReviewCount: rejected,
            p0Count: Number(sum.p0_alerts_count) || 0,
          },
        })
      })
      .catch(() => {})
  },

  onReady() {
    diag.log('releases-onReady')
  },

  onPullDownRefresh() {
    if (this.data.tabMode === 'ua') {
      const ua = this.getUaCockpit()
      if (ua && ua.refresh) {
        ua.refresh(true).finally(() => wx.stopPullDownRefresh())
        return
      }
      wx.stopPullDownRefresh()
      return
    }
    this.load(true).finally(() => wx.stopPullDownRefresh())
  },

  getUaCockpit() {
    return this.selectComponent ? this.selectComponent('#uaCockpit') : null
  },

  onSwitchTabMode(event) {
    const next = (event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.mode) || 'release'
    if (next === this.data.tabMode) return
    try {
      if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
    } catch (e) {
      // ignore
    }
    this.setData({ tabMode: next }, () => {
      if (next === 'release' && !this._rawGames) {
        this.load(false)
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

  applyFilter(items, keyword, statusFilter) {
    const kw = String(keyword || '').trim().toLowerCase()
    const sf = statusFilter || 'all'
    return (items || []).filter((x) => {
      if (sf !== 'all' && x.statusBucket !== sf) return false
      if (!kw) return true
      const hitName = String(x.display_name || '').toLowerCase().indexOf(kw) >= 0
      const hitKey = String(x.game_key || '').toLowerCase().indexOf(kw) >= 0
      const hitId = String(x.douyin_app_id || x.wechat_app_id || '').toLowerCase().indexOf(kw) >= 0
      return hitName || hitKey || hitId
    })
  },

  rebuildView(platform, rawGames, runnerStatus, keyword, statusFilterInput) {
    const isDy = platform === 'douyin'
    const rs = runnerStatus || {}
    this._rawGames = rawGames
    this._runnerStatus = rs
    const wxItems = (rawGames || []).map((r) => mapPlatformRow(r, 'wechat'))
    const dyRaw = (rawGames || []).filter((r) =>
      Boolean(r.douyin_app_id || r.latest_douyin_release || r.active_douyin_audit_release),
    )
    const dyItems = dyRaw.map((r) => mapPlatformRow(r, 'douyin'))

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
        mark: x.mark,
        icon: x.icon,
        version: x.auditVersion || x.version,
        onlineVersion: x.onlineVersion,
        hasNewerTrial: x.hasNewerTrial,
        latestVersion: x.latestVersion,
        activeReleaseId: x.activeReleaseId,
        activeVersion: x.activeVersion,
        needsQaOnPublish: x.needsQaOnPublish,
        btnText: isDy ? '发外网' : (x.capability && x.capability.blocked ? '去办理' : x.capability && x.capability.state === 'verify' ? '核验' : x.activeReleaseId ? '发外网' : '去微信发'),
      }))
    const inAuditList = items
      .filter((x) => x.isInAudit)
      .map((x) => ({
        game_key: x.game_key,
        display_name: x.display_name,
        version: x.auditVersion || x.version,
        elapsedText: x.elapsedText,
      }))

    const readyCnt = readyPublishList.length
    const auditCnt = inAuditList.length
    const submitCnt = items.filter((x) => x.statusBucket === 'submit').length
    const liveCnt = items.filter((x) => x.statusBucket === 'live').length
    const filterChips = [
      { key: 'all', label: '全部', count: items.length, tone: 'dark' },
    ]
    if (readyCnt > 0) filterChips.push({ key: 'ready', label: '待发外网', count: readyCnt, tone: 'green' })
    if (auditCnt > 0) filterChips.push({ key: 'audit', label: '审核中', count: auditCnt, tone: 'amber' })
    if (submitCnt > 0) filterChips.push({ key: 'submit', label: '待提审', count: submitCnt, tone: 'blue' })
    if (liveCnt > 0) filterChips.push({ key: 'live', label: '已上线', count: liveCnt, tone: 'muted' })

    let statusFilter = statusFilterInput !== undefined ? statusFilterInput : (this.data.statusFilter || 'all')
    if (statusFilter !== 'all' && !filterChips.some((c) => c.key === statusFilter)) {
      statusFilter = 'all'
    }

    const wechatReadyCount = wxItems.filter((x) => x.isReadyPublish).length
    const wechatAuditCount = wxItems.filter((x) => x.isInAudit).length
    const douyinReadyCount = dyItems.filter((x) => x.isReadyPublish).length
    const douyinAuditCount = dyItems.filter((x) => x.isInAudit).length
    if (auth.setReleaseBadge) {
      auth.setReleaseBadge(this, wechatReadyCount + douyinReadyCount, wechatAuditCount + douyinAuditCount)
    }

    this.setData({
      platform,
      loading: false,
      refreshing: false,
      statusFilter,
      filterChips,
      douyinOnline: Boolean(rs.douyin_online || rs.douyinOnline),
      wechatCount: wxItems.length,
      douyinCount: dyItems.length,
      availableAuditCount: wxItems.filter((x) => x.isInAudit && x.capability.state === 'available').length,
      wechatReadyCount,
      wechatAuditCount,
      douyinReadyCount,
      douyinAuditCount,
      readyPublishList,
      inAuditList,
      items,
      filteredItems: this.applyFilter(items, keyword, statusFilter),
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
        restoreOverviewJobs(this.getJobModal(), res)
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
          error: releaseText(err && err.message, '网络异常'),
        })
      })
  },

  onSwitchPlatform(event) {
    const next = event.currentTarget.dataset.p || 'wechat'
    if (next === this.data.platform) return
    this.rebuildView(next, this._rawGames || [], this._runnerStatus, this.data.keyword, 'all')
  },

  onSelectStatusFilter(event) {
    const next = (event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.f) || 'all'
    if (next === this.data.statusFilter) return
    this.setData({
      statusFilter: next,
      filteredItems: this.applyFilter(this.data.items, this.data.keyword, next),
    })
  },

  onRefresh() {
    if (this.data.refreshing) return
    this.load(true)
  },

  onSearch(e) {
    const keyword = e.detail.value || ''
    this.setData({
      keyword,
      filteredItems: this.applyFilter(this.data.items, keyword, this.data.statusFilter),
    })
  },

  clearSearch() {
    this.setData({
      keyword: '',
      filteredItems: this.applyFilter(this.data.items, '', this.data.statusFilter),
    })
  },

  getJobModal() {
    return this.selectComponent ? this.selectComponent('#jobModal') : null
  },

  onJobBannerChange(e) {
    const banner = (e && e.detail && e.detail.banner) || null
    this.setData({ activeJobBanner: banner })
  },

  reopenActiveJob() {
    const modal = this.getJobModal()
    if (modal && this.data.activeJobBanner) {
      modal.reopenBanner(this.data.activeJobBanner)
    }
  },

  onQuickJobDone() {
    this.load(true)
  },

  onQuickSubmitAudit(event) {
    this.quickAction(event, 'submit')
  },

  onQuickCheck(event) {
    this.quickAction(event, 'audit')
  },

  onQuickPublish(event) {
    this.quickAction(event, 'publish')
  },

  quickAction(event, action) {
    const ds = event.currentTarget.dataset
    const row = (this._rawGames || []).find((item) => item.game_key === ds.key)
    runQuickAction(this.getJobModal(), row, ds, this.data.platform, action)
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
