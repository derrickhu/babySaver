const api = require('../../utils/api')
const auth = require('../../utils/auth')
const icons = require('../../utils/game-icon')
const { findGame } = require('../../utils/games')
const { resolvePlatformReleaseState } = require('../../utils/release-quick')
const diag = require('../../utils/diag')

const STAGE_META = {
  trial_uploaded: { text: '待提审', tone: 'blue' },
  trial_verified: { text: '待提审', tone: 'blue' },
  audit_submitted: { text: '审核中', tone: 'amber' },
  audit_approved: { text: '待发外网', tone: 'purple' },
  gray_releasing: { text: '灰度中', tone: 'purple' },
  released: { text: '已发外网', tone: 'green' },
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
    badgeTone = 'purple'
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
    badgeTone = 'green'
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
      st.auditVersion ? `v${st.auditVersion} 待发外网` : '待发外网',
      st.hasNewerTrial ? `新包 v${st.latestVersion}` : '',
      onlineTag,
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
    mpSessionAlive: st.mpSessionAlive,
    mpSyncedElapsed: st.mpSyncedElapsed,
    mpDraftCount: st.mpDraftCount,
    actionRank: getActionRank(st),
    badgeText,
    badgeTone,
    subText,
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
    wechatMpAliveCount: 0,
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
    const modal = this.getJobModal && this.getJobModal()
    if (modal && modal.resumePolling) modal.resumePolling()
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
        version: x.auditVersion || x.version,
      }))
    const inAuditList = items
      .filter((x) => x.isInAudit)
      .map((x) => ({
        game_key: x.game_key,
        display_name: x.display_name,
        version: x.auditVersion || x.version,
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
      wechatMpAliveCount: wxItems.filter((x) => x.mpSessionAlive).length,
      wechatReadyCount: wxItems.filter((x) => x.isReadyPublish).length,
      wechatAuditCount: wxItems.filter((x) => x.isInAudit).length,
      douyinReadyCount: dyItems.filter((x) => x.isReadyPublish).length,
      douyinAuditCount: dyItems.filter((x) => x.isInAudit).length,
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
    const ds = event.currentTarget.dataset || {}
    const modal = this.getJobModal()
    if (!modal) return
    modal.submitQuickAudit({
      releaseId: Number(ds.id || 0),
      gameKey: ds.key || '',
      displayName: ds.name || ds.key || '小游戏',
      platform: this.data.platform || 'wechat',
      version: ds.ver || '',
      description: ds.desc || '',
    })
  },

  onQuickMarkApproved(event) {
    const ds = event.currentTarget.dataset || {}
    const id = Number(ds.id || 0)
    const ver = ds.ver || ''
    const name = ds.name || '小游戏'
    const modal = this.getJobModal()
    if (!id || !modal) return
    wx.showActionSheet({
      alertText: `${name}${ver ? ` v${ver}` : ''} 微信审核结果`,
      itemList: ['✅ 审核已通过（标为待发外网）', '❌ 审核未通过（退回待提审）'],
      success: (res) => {
        if (res.tapIndex === 0) {
          modal.executeAction(
            '更新状态…',
            () =>
              api.post(`/api/manage/releases/${id}/sync-stage`, {
                stage: 'audit_approved',
                note: `v${ver} 微信已过审，待去电脑发外网`,
                actor: '胡毅(小程序)',
                source: 'miniprogram',
              }),
            '已标待发外网',
          )
        } else if (res.tapIndex === 1) {
          modal.executeAction(
            '退回待提审…',
            () =>
              api.post(`/api/manage/releases/${id}/sync-stage`, {
                stage: 'trial_verified',
                note: `v${ver} 审核未通过，退回待提审`,
                actor: '胡毅(小程序)',
                source: 'miniprogram',
              }),
            '已退回待提审',
          )
        }
      },
    })
  },

  onQuickMarkReleased(event) {
    const ds = event.currentTarget.dataset || {}
    const id = Number(ds.id || 0)
    const ver = ds.ver || ''
    const name = ds.name || '小游戏'
    const modal = this.getJobModal()
    if (!id || !modal) return
    wx.showModal({
      title: `标记 ${name} 已发外网？`,
      content: `确认 v${ver} 已在微信公众平台发布上线。`,
      confirmText: '确认已发',
      confirmColor: '#059669',
      success: (m) => {
        if (!m.confirm) return
        modal.executeAction(
          '更新状态…',
          () =>
            api.post(`/api/manage/releases/${id}/publish`, {
              mode: 'full',
              confirm_wx_released: true,
              sync_runtime_control: true,
              actor: '胡毅(小程序)',
              source: 'miniprogram',
            }),
          '已标已发',
        )
      },
    })
  },

  onQuickWechatSync(event) {
    const ds = event.currentTarget.dataset || {}
    const gameKey = ds.key || ''
    const modal = this.getJobModal()
    if (!gameKey || !modal) return
    if (!this.data.runnerStatus.wechatOnline) {
      this.onQuickMarkApproved(event)
      return
    }
    modal.executeAction('查微信实时进度…', () =>
      api.post(`/api/manage/releases/${encodeURIComponent(gameKey)}/runner-sync`, {
        platform: 'wechat',
        actor: '胡毅(小程序)',
        source: 'miniprogram',
      }),
    )
  },

  onQuickWechatPublish(event) {
    const ds = event.currentTarget.dataset || {}
    const id = Number(ds.id || 0)
    const ver = ds.ver || ''
    const name = ds.name || '小游戏'
    const mpAlive = ds.mp === '1'
    const modal = this.getJobModal()
    if (!id || !modal) return
    if (!this.data.runnerStatus.wechatOnline) {
      this.onQuickMarkReleased(event)
      return
    }
    wx.showActionSheet({
      alertText: `${name}${ver ? ` v${ver}` : ''} 微信发外网${mpAlive ? '（已保存MP会话）' : ''}`,
      itemList: [
        mpAlive ? '🚀 立即发布微信外网（复用Cookie）' : '🚀 立即发布微信外网（扫码执行）',
        '✅ 仅标记已发外网（已在后台手动发过）',
      ],
      success: (res) => {
        if (res.tapIndex === 0) {
          modal.executeAction('发布微信外网…', () =>
            api.post(`/api/manage/releases/${id}/publish`, {
              mode: 'full',
              sync_runtime_control: true,
              actor: '胡毅(小程序)',
              source: 'miniprogram',
            }),
          )
        } else if (res.tapIndex === 1) {
          modal.executeAction(
            '更新状态…',
            () =>
              api.post(`/api/manage/releases/${id}/publish`, {
                mode: 'full',
                confirm_wx_released: true,
                sync_runtime_control: true,
                actor: '胡毅(小程序)',
                source: 'miniprogram',
              }),
            '已标已发',
          )
        }
      },
    })
  },

  onQuickDouyinSync(event) {
    const ds = event.currentTarget.dataset || {}
    const gameKey = ds.key || ''
    const modal = this.getJobModal()
    if (!gameKey || !modal) return
    modal.executeAction('刷新进度…', () =>
      api.post(`/api/manage/releases/${encodeURIComponent(gameKey)}/runner-sync`, {
        platform: 'douyin',
        actor: '胡毅(小程序)',
        source: 'miniprogram',
      }),
    )
  },

  onQuickDouyinPublish(event) {
    const ds = event.currentTarget.dataset || {}
    const id = Number(ds.id || 0)
    const ver = ds.ver || ''
    const name = ds.name || '小游戏'
    const modal = this.getJobModal()
    if (!id || !modal) return
    wx.showModal({
      title: `发布 ${name} 外网？`,
      content: `确认将抖音 v${ver} 全量发布上线。`,
      confirmText: '立即发布',
      confirmColor: '#059669',
      success: (m) => {
        if (!m.confirm) return
        modal.executeAction('发布外网…', () =>
          api.post(`/api/manage/releases/${id}/publish`, {
            mode: 'full',
            sync_runtime_control: true,
            actor: '胡毅(小程序)',
            source: 'miniprogram',
          }),
        )
      },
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
