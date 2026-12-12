const api = require('../../utils/api')
const { formatElapsed, resolveWxCapabilities, openWxHelper, releaseText } = require('../../utils/release-quick')
const icons = require('../../utils/game-icon')
const diag = require('../../utils/diag')

function getStageMeta(item, platform) {
  const stage = (item && item.stage) || ''
  const auditStatus = String((item && item.wx_audit_status) || '')
  const isDy = platform === 'douyin'
  const isAutoPub = isDy && auditStatus === 'submitted_auto_publish'

  if (stage === 'trial_uploaded' || stage === 'trial_verified') {
    return { text: '待提审', tone: 'blue' }
  }
  if (stage === 'rejected') {
    return { text: '未通过', tone: 'red' }
  }
  if (stage === 'audit_submitted') {
    if (isDy) {
      return { text: isAutoPub ? '审核中 · 自动发' : '审核中', tone: 'amber' }
    }
    return { text: '审核中', tone: 'amber' }
  }
  if (stage === 'audit_approved') {
    return { text: '待发外网', tone: 'purple' }
  }
  if (stage === 'gray_releasing') {
    return { text: '灰度中', tone: 'purple' }
  }
  if (stage === 'released') {
    return { text: '已发外网', tone: 'green' }
  }
  return { text: stage || '—', tone: 'muted' }
}

function fmtTime(ts) {
  if (!ts) return ''
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return ''
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const h = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${m}-${day} ${h}:${min}`
}

function latestWechatRelease(items) {
  return items.filter((item) => item && item.id && item.version).sort((a, b) => {
    const left = String(a.version).replace(/^v/, '').split('.').map(Number)
    const right = String(b.version).replace(/^v/, '').split('.').map(Number)
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      const diff = (right[i] || 0) - (left[i] || 0)
      if (diff) return diff
    }
    return Number(b.created_at || b.id) - Number(a.created_at || a.id)
  })[0]
}

Page({
  data: {
    gameKey: '',
    platform: 'wechat',
    icon: '',
    mark: '游',
    activeTab: 'pipeline',
    loading: true,
    refreshing: false,
    error: '',
    detail: null,
    activeAppId: '',
    onlineVersion: '',
    channelReady: false,
    capabilities: resolveWxCapabilities(),
    capabilityList: [],
    drafts: [],
    qrModalVisible: false,
    qr: {
      loading: false,
      trialUrl: '',
      releaseUrl: '',
      shortUrl: '',
      version: '',
    },
    auditModal: {
      visible: false,
      releaseId: 0,
      version: '',
      desc: '',
      autoPublish: true,
    },
    activeJobBanner: null,
    releases: [],
    logs: [],
  },

  onLoad(options) {
    const gameKey = decodeURIComponent((options && options.gameKey) || 'petTower')
    const rawPlat = String((options && options.platform) || 'wechat').toLowerCase()
    const platform = rawPlat === 'douyin' || rawPlat === 'dy' ? 'douyin' : 'wechat'
    diag.log(`release-detail-onLoad key=${gameKey} platform=${platform}`)
    this.setData({ gameKey, platform, icon: icons.displaySrc(gameKey) })
  },

  onReady() {
    diag.log('release-detail-onReady')
  },

  onShow() {
    const modal = this.getJobModal()
    if (modal) modal.resumePolling()
    this.load(Boolean(this.data.detail))
  },

  onPullDownRefresh() {
    this.load(true).finally(() => wx.stopPullDownRefresh())
  },

  switchPlatform(e) {
    const next = e.currentTarget.dataset.p || 'wechat'
    if (next === this.data.platform) return
    this.setData({
      platform: next,
      loading: true,
      detail: null,
      qrModalVisible: false,
      'auditModal.visible': false,
    })
    this.load(false)
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.t || 'pipeline'
    this.setData({ activeTab: tab })
  },

  noop() {},

  onRefresh() {
    this.load(true)
  },

  getJobModal() {
    return this.selectComponent && this.selectComponent('#jobModal')
  },

  onJobBannerChange(e) {
    this.setData({ activeJobBanner: e.detail.banner })
  },

  reopenActiveJob() {
    const modal = this.getJobModal()
    if (modal) modal.reopenBanner(this.data.activeJobBanner)
  },

  openWxHelperDirect: openWxHelper,

  onVerifyAudit() {
    const { gameKey, platform, capabilities } = this.data
    if (platform !== 'wechat' || capabilities.audit.state !== 'verify') return
    wx.showModal({
      title: '核验微信审核状态？',
      content: '微信可能要求管理员本人确认。只查状态，不会提交或发布。',
      success: ({ confirm }) => {
        const modal = this.getJobModal()
        if (confirm && modal && this.data.gameKey === gameKey) modal.refreshProgress(gameKey, platform, capabilities.audit, true)
      },
    })
  },

  onRunnerSync() {
    const modal = this.getJobModal()
    const { gameKey, platform, channelReady, capabilities } = this.data
    if (!modal || (platform === 'douyin' && !channelReady)) return this.load(true)
    modal.refreshProgress(gameKey, platform, capabilities.audit)
  },

  openQrModal() {
    this.setData({ qrModalVisible: true })
    if (!this.data.qr.trialUrl && !this.data.qr.loading) {
      this.loadQrCodes(this.data.gameKey, 'douyin')
    }
  },

  closeQrModal() {
    this.setData({ qrModalVisible: false })
  },

  copyAppId() {
    const appId = this.data.activeAppId
    if (!appId) return
    wx.setClipboardData({
      data: appId,
      success: () => wx.showToast({ title: '已复制 AppID', icon: 'success' }),
    })
  },

  copyShortUrl(e) {
    const url =
      (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.url) ||
      this.data.qr.shortUrl
    if (!url) {
      wx.showToast({ title: '暂无短链', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: url,
      success: () => wx.showToast({ title: '已复制短链', icon: 'success' }),
    })
  },

  previewQrImage(e) {
    const dataUrl = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.src) || ''
    if (!dataUrl || dataUrl.indexOf('base64,') < 0) return
    const base64Body = dataUrl.split('base64,')[1]
    const ext = dataUrl.indexOf('image/jpeg') >= 0 || dataUrl.indexOf('image/jpg') >= 0 ? 'jpg' : 'png'
    const filePath = `${wx.env.USER_DATA_PATH}/rel_img_${Date.now()}.${ext}`
    wx.getFileSystemManager().writeFile({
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

  loadQrCodes(gameKey, platform) {
    if (!gameKey) return Promise.resolve()
    this.setData({ 'qr.loading': true })
    return Promise.all([
      api
        .get(`/api/manage/releases/${encodeURIComponent(gameKey)}/qrcode`, {
          platform,
          env: 'trial',
          format: 'base64',
        })
        .catch(() => ({ ok: false })),
      api
        .get(`/api/manage/releases/${encodeURIComponent(gameKey)}/qrcode`, {
          platform,
          env: 'release',
          format: 'base64',
        })
        .catch(() => ({ ok: false })),
    ]).then((pair) => {
      const trial = pair[0]
      const rel = pair[1]
      if (this.data.platform !== platform || this.data.gameKey !== gameKey) return
      this.setData({
        qr: {
          loading: false,
          trialUrl: (trial && trial.ok && trial.data_url) || '',
          releaseUrl: (rel && rel.ok && rel.data_url) || '',
          shortUrl: (trial && trial.short_url) || '',
          version: (trial && trial.version) || '',
        },
      })
    })
  },

  load(refreshRemote) {
    const { gameKey, platform } = this.data
    if (!gameKey) return Promise.resolve()
    const seq = (this._seq || 0) + 1
    this._seq = seq
    this.setData({ refreshing: true, error: '' })
    const query = { platform }
    if (refreshRemote) query.refresh = '1'
    return api
      .get(`/api/manage/releases/${encodeURIComponent(gameKey)}`, query)
      .then((res) => {
        if (seq !== this._seq) return
        if (!res || res.ok === false) throw new Error((res && res.error) || '加载失败')
        const displayName = (res.game && res.game.display_name) || gameKey
        const isDy = platform === 'douyin'
        wx.setNavigationBarTitle({ title: displayName })

        const wl = res.wechat_live || {}
        const dl = res.douyin_live || {}
        const rs = res.runner_status || {}
        const channelReady = Boolean(isDy && (rs.douyin_online || dl.third_party_authorized))
        const capabilities = resolveWxCapabilities(res.wx_capabilities)
        const capabilityList = Object.keys(capabilities).map((key) => {
          const cap = capabilities[key]
          return Object.assign({}, cap, { time: fmtTime(cap.checkedAt) })
        })

        const rawReleases = res.releases || []
        // 永远保留所有处于审核中/待发外网的在途记录，避免被后续新上传的开发版挤出前 6 条
        const seenIds = {}
        const pinnedReleases = []
        rawReleases.slice(0, 6).forEach((item) => {
          if (item && item.id && !seenIds[item.id]) {
            seenIds[item.id] = true
            pinnedReleases.push(item)
          }
        })
        rawReleases.forEach((item) => {
          if (
            item &&
            item.id &&
            !seenIds[item.id] &&
            (item.stage === 'audit_submitted' || item.stage === 'audit_approved' || item.stage === 'gray_releasing')
          ) {
            seenIds[item.id] = true
            pinnedReleases.push(item)
          }
        })
        const latest = !isDy && latestWechatRelease(rawReleases)
        if (latest && !seenIds[latest.id]) pinnedReleases.unshift(latest)
        const releases = pinnedReleases.map((item) => {
          const st = getStageMeta(item, platform)
          const stage = item.stage || ''
          const autoPublishOnApprove = isDy && item.wx_audit_status === 'submitted_auto_publish'
          const current = isDy || (latest && latest.id === item.id)
          const canSubmit = current && !item.wx_build_conflict &&
            (stage === 'trial_uploaded' || stage === 'trial_verified' || (isDy && stage === 'rejected'))
          const inAudit = stage === 'audit_submitted'
          const auditVersion = wl.audit_status && wl.audit_status.audit_version
          const canPublish = !item.wx_build_conflict && stage === 'audit_approved' &&
            (isDy || (auditVersion ? auditVersion === item.version && wl.audit_status.status === 0 : current))
          return Object.assign({}, item, {
            stageText: st.text,
            stageTone: st.tone,
            timeText: fmtTime(item.updated_at),
            elapsedText: inAudit ? formatElapsed(item.updated_at) : '',
            historical: !isDy && !current,
            wx_audit_reason: releaseText(item.wx_audit_reason, ''),
            autoPublishOnApprove,
            canSubmit,
            inAudit,
            canPublish,
            isReleased: stage === 'released',
          })
        })

        const logs = (res.logs || []).slice(0, 30).map((l) => {
          const summary =
            l.summary ||
            [l.action, l.version ? `v${l.version}` : '', l.detail].filter(Boolean).join(' · ')
          return Object.assign({}, l, {
            summary: isDy ? summary : releaseText(summary, '版本状态更新'),
            actor: isDy ? l.actor : releaseText(l.actor, '系统'),
            timeText: fmtTime(l.created_at),
          })
        })

        const activeAppId = isDy
          ? (res.game && res.game.douyin_app_id) || dl.app_id || ''
          : (res.game && res.game.wechat_app_id) || wl.app_id || ''
        const onlineVersion = isDy ? dl.online_version || '' : wl.online_version || ''
        const rawMp = !isDy ? res.wx_mp_session || null : null
        const drafts = Array.isArray(rawMp && rawMp.draft_versions) ? rawMp.draft_versions.slice(0, 6) : []

        this.setData({
          loading: false,
          refreshing: false,
          mark: String(displayName).slice(0, 1),
          detail: { game: res.game || { display_name: displayName } },
          activeAppId,
          onlineVersion,
          channelReady,
          capabilities,
          capabilityList,
          drafts,
          releases,
          logs,
        })
        const modal = this.getJobModal()
        if (modal) modal.restoreJobs((res.active_jobs || [])
          .filter((job) => job && job.platform === platform)
          .map((job) => Object.assign({ game_key: gameKey, display_name: displayName }, job)))
        if (isDy) {
          this.loadQrCodes(gameKey, 'douyin')
        }
        diag.log(`release-detail-load-ok platform=${platform} rels=${releases.length}`)
      })
      .catch((err) => {
        if (seq !== this._seq) return
        this.setData({
          loading: false,
          refreshing: false,
          error: releaseText(err && err.message, '加载失败'),
        })
      })
  },

  launchEnv(envVersion) {
    const detail = this.data.detail
    const appId = detail && detail.game && detail.game.wechat_app_id
    if (!appId) {
      wx.showToast({ title: '缺少 AppID', icon: 'none' })
      return
    }
    wx.navigateToMiniProgram({
      appId,
      envVersion,
      fail: (err) => {
        if (err && /cancel/i.test(err.errMsg || '')) return
        wx.showModal({
          title: '跳转失败',
          content: (err && err.errMsg) || '请确认已加入该小游戏体验成员',
          showCancel: false,
        })
      },
    })
  },

  launchTrial() {
    this.launchEnv('trial')
  },

  launchRelease() {
    this.launchEnv('release')
  },

  openAuditModal(e) {
    const id = Number(e.currentTarget.dataset.id || 0)
    const ver = e.currentTarget.dataset.ver || ''
    const modal = this.getJobModal()
    if (!modal || modal.blockWrite(this.data.gameKey, this.data.platform)) return
    if (this.data.platform === 'wechat' && this.data.capabilities.submit.blocked) return openWxHelper()
    if (!this.data.releases.some((r) => r.canSubmit && Number(r.id) === id && r.version === ver)) return
    const desc = e.currentTarget.dataset.desc || `v${ver} 版本更新`
    this.setData({
      auditModal: {
        visible: true,
        releaseId: id,
        version: ver,
        desc,
        autoPublish: this.data.platform === 'douyin',
      },
    })
  },

  closeAuditModal() {
    this.setData({ 'auditModal.visible': false })
  },

  onAuditDescInput(e) {
    this.setData({ 'auditModal.desc': e.detail.value || '' })
  },

  onAuditAutoPublishSwitch(e) {
    this.setData({ 'auditModal.autoPublish': Boolean(e.detail.value) })
  },

  confirmSubmitAudit(e) {
    const { auditModal, gameKey, platform, releases, capabilities } = this.data
    const modal = this.getJobModal()
    const accepted = e && e.currentTarget.dataset.intent === 'accept-and-submit'
    if (!modal || !accepted || !auditModal.visible) return
    this.closeAuditModal()
    if (!releases.some((r) => r.canSubmit && Number(r.id) === auditModal.releaseId && r.version === auditModal.version)) {
      return wx.showToast({ title: '请重新核对版本', icon: 'none' })
    }
    modal.submitAcceptedAudit({
      gameKey, platform, accepted, releaseId: auditModal.releaseId, capability: capabilities.submit,
      buildId: releases.find(r => Number(r.id) === auditModal.releaseId).build_id,
      desc: String(auditModal.desc || '').trim() || `v${auditModal.version} 版本更新`,
      autoPublish: auditModal.autoPublish,
    })
  },

  onPublishFull(e) {
    const { gameKey, platform, detail, releases, capabilities } = this.data
    const { id, ver, intent } = e.currentTarget.dataset
    const modal = this.getJobModal()
    if (!modal || !releases.some((r) => r.canPublish && Number(r.id) === Number(id) && r.version === ver)) return
    const opts = {
      gameKey, platform, displayName: detail.game.display_name || gameKey,
      releaseId: Number(id), version: ver, capability: capabilities.publish,
      buildId: releases.find(r => Number(r.id) === Number(id)).build_id,
    }
    if (intent === 'register' && platform === 'wechat') return modal.registerWechat(opts)
    modal.publishFull(opts)
  },
})
