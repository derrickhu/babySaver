const api = require('../../utils/api')
const config = require('../../utils/config')
const icons = require('../../utils/game-icon')
const diag = require('../../utils/diag')

const WX_HELPER_CODE_LOCAL = '/images/wx-mp-helper-code.jpg'
const WX_HELPER_CODE_CDN =
  config.wxMpHelperCodeUrl ||
  'https://res8.wxqcloud.qq.com.cn/wxdoc/bf41d6a9-ce95-475d-8857-21240dcca0c8.jpg'

const JOB_ACTION_LABELS = {
  submit_audit: '提交审核',
  publish_full: '发布外网',
  sync_status: '刷新进度',
}

const JOB_STATUS_META = {
  pending: { label: '排队中', tone: 'blue', finished: false },
  running: { label: '处理中', tone: 'blue', finished: false },
  awaiting_scan: { label: '请确认', tone: 'amber', finished: false },
  succeeded: { label: '已完成', tone: 'green', finished: true },
  failed: { label: '未完成', tone: 'red', finished: true },
  cancelled: { label: '已取消', tone: 'muted', finished: true },
}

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

function fmtElapsed(ts) {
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

function resolveWxHelperTarget() {
  const cfgShort = String(config.wxMpHelperShortLink || '').trim()
  const cfgAppId = String(config.wxMpHelperAppId || '').trim()
  if (cfgShort) return { shortLink: cfgShort }
  if (cfgAppId) return { appId: cfgAppId }
  return null
}

function buildJobModalState(job, visible) {
  const j = job || {}
  const st = JOB_STATUS_META[j.status] || { label: j.status || '处理中', tone: 'blue', finished: false }
  const actionLabel = JOB_ACTION_LABELS[j.action] || j.action || '发布'
  const snap = j.live_snapshot || null
  let snapSummary = ''
  if (snap) {
    const parts = []
    if (snap.online_version) parts.push(`线上 v${snap.online_version}`)
    if (snap.audit_status_label) {
      parts.push(`${snap.audit_status_label}${snap.audit_version ? ' v' + snap.audit_version : ''}`)
    }
    if (snap.exp_version) parts.push(`v${snap.exp_version}`)
    snapSummary = parts.join(' · ')
  }
  return {
    visible: Boolean(visible),
    jobId: j.id || 0,
    action: j.action || '',
    actionLabel,
    platform: j.platform || 'wechat',
    version: j.version || '',
    status: j.status || 'pending',
    statusLabel: st.label,
    statusTone: st.tone,
    finished: st.finished,
    stepText: j.step_text || '正在处理…',
    scanHint: j.scan_hint || '',
    qrDataUrl: j.qr_image_data_url || '',
    proofImageUrl: j.result_screenshot_data_url || '',
    snapSummary,
    errorMessage: j.error_message || '',
    autoPublish: Boolean(j.options && j.options.auto_publish),
  }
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
    busy: false,
    error: '',
    detail: null,
    activeAppId: '',
    onlineVersion: '',
    runnerOnline: false,
    channelReady: false,
    mpSession: {
      alive: false,
      hasRecord: false,
      syncedText: '',
      accountName: '',
      lastError: '',
      draftVersions: [],
    },
    qrModalVisible: false,
    wxHelperModal: {
      visible: false,
      qrSrc: WX_HELPER_CODE_CDN,
    },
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
    jobChecking: false,
    jobModal: {
      visible: false,
      jobId: 0,
      action: '',
      actionLabel: '',
      platform: 'wechat',
      version: '',
      status: 'pending',
      statusLabel: '排队中',
      statusTone: 'blue',
      finished: false,
      stepText: '',
      scanHint: '',
      qrDataUrl: '',
      proofImageUrl: '',
      snapSummary: '',
      errorMessage: '',
      autoPublish: false,
    },
    releases: [],
    logs: [],
  },

  onLoad(options) {
    const gameKey = decodeURIComponent((options && options.gameKey) || 'petTower')
    const rawPlat = String((options && options.platform) || 'wechat').toLowerCase()
    const platform = rawPlat === 'douyin' || rawPlat === 'dy' ? 'douyin' : 'wechat'
    diag.log(`release-detail-onLoad key=${gameKey} platform=${platform}`)
    this._jobPollSeq = 0
    this._onAppShow = () => {
      this.resumeJobPolling()
    }
    if (wx.onAppShow) {
      wx.onAppShow(this._onAppShow)
    }
    this.setData({ gameKey, platform, icon: icons.displaySrc(gameKey) })
    this.load(false)
  },

  onReady() {
    diag.log('release-detail-onReady')
  },

  onShow() {
    this.resumeJobPolling()
  },

  onHide() {
    this.stopJobPolling()
  },

  onUnload() {
    this.stopJobPolling()
    if (this._onAppShow && wx.offAppShow) {
      wx.offAppShow(this._onAppShow)
      this._onAppShow = null
    }
  },

  onPullDownRefresh() {
    this.load(true).finally(() => wx.stopPullDownRefresh())
  },

  switchPlatform(e) {
    const next = e.currentTarget.dataset.p || 'wechat'
    if (next === this.data.platform) return
    this.stopJobPolling()
    this._autoResumedJobId = 0
    this.setData({
      platform: next,
      loading: true,
      activeJobBanner: null,
      qrModalVisible: false,
      'wxHelperModal.visible': false,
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

  stopJobPolling() {
    this._jobPollSeq = (this._jobPollSeq || 0) + 1
    if (this._jobTimer) {
      clearTimeout(this._jobTimer)
      this._jobTimer = null
    }
  },

  resumeJobPolling() {
    const m = this.data.jobModal
    if (m && !m.finished && m.jobId) {
      this.startJobPolling(m.jobId, true)
    }
  },

  checkJobNow() {
    const m = this.data.jobModal
    if (!m || !m.jobId || m.finished) return
    this.setData({ jobChecking: true })
    this.startJobPolling(m.jobId, true)
  },

  startJobPolling(jobId, immediate) {
    this.stopJobPolling()
    if (!jobId) return
    const seq = this._jobPollSeq
    const schedule = (delayMs) => {
      if (seq !== this._jobPollSeq) return
      if (this._jobTimer) clearTimeout(this._jobTimer)
      this._jobTimer = setTimeout(poll, delayMs)
    }
    const poll = () => {
      if (seq !== this._jobPollSeq) return
      api
        .get(
          `/api/manage/releases/jobs/${encodeURIComponent(String(jobId))}`,
          { _t: Date.now() },
          { timeout: 8000 },
        )
        .then((res) => {
          if (seq !== this._jobPollSeq) return
          if (this.data.jobChecking) this.setData({ jobChecking: false })
          if (!res || res.ok === false || !res.job) {
            if (this.data.jobModal && !this.data.jobModal.finished) {
              schedule(2000)
            }
            return
          }
          const job = res.job
          const nextModal = buildJobModalState(job, this.data.jobModal.visible)
          const patch = { jobModal: nextModal }
          if (nextModal.finished) {
            patch.activeJobBanner = null
            this.setData(patch)
            this.stopJobPolling()
            this.load(true)
            if (job.status === 'succeeded') {
              const doneToast =
                job.action === 'submit_audit'
                  ? '已提交审核'
                  : job.action === 'publish_full'
                    ? '已发布外网'
                    : '已完成'
              wx.showToast({ title: doneToast, icon: 'success' })
            }
          } else {
            patch.activeJobBanner = nextModal
            this.setData(patch)
            schedule(1500)
          }
        })
        .catch(() => {
          if (seq !== this._jobPollSeq) return
          if (this.data.jobChecking) this.setData({ jobChecking: false })
          if (this.data.jobModal && !this.data.jobModal.finished) {
            schedule(2200)
          }
        })
    }
    if (immediate) {
      poll()
    } else {
      schedule(1000)
    }
  },

  openJobModal(job) {
    if (!job || !job.id) return
    const modal = buildJobModalState(job, true)
    this.setData({
      jobModal: modal,
      jobChecking: false,
      activeJobBanner: modal.finished ? null : modal,
    })
    if (!modal.finished) {
      this.startJobPolling(job.id, false)
    }
  },

  reopenActiveJob() {
    const banner = this.data.activeJobBanner
    if (!banner || !banner.jobId) return
    this.setData({
      jobModal: Object.assign({}, banner, { visible: true }),
      jobChecking: false,
    })
    if (!banner.finished) {
      this.startJobPolling(banner.jobId, true)
    }
  },

  closeJobModal() {
    const finished = Boolean(this.data.jobModal && this.data.jobModal.finished)
    this.setData({ 'jobModal.visible': false })
    if (finished) {
      this.stopJobPolling()
      this.setData({ activeJobBanner: null })
      this.load(false)
    }
  },

  cancelActiveJob() {
    const jobId = this.data.jobModal && this.data.jobModal.jobId
    if (!jobId) return
    wx.showModal({
      title: '取消当前任务？',
      content: '取消后可随时重试。',
      confirmColor: '#E11D48',
      success: (m) => {
        if (!m.confirm) return
        api
          .post(`/api/manage/releases/jobs/${encodeURIComponent(String(jobId))}/cancel`, {
            actor: '胡毅(小程序)',
          })
          .then((res) => {
            this.stopJobPolling()
            if (res && res.job) {
              this.setData({
                jobModal: buildJobModalState(res.job, true),
                activeJobBanner: null,
              })
            } else {
              this.setData({ 'jobModal.visible': false, activeJobBanner: null })
            }
          })
          .catch((err) => {
            wx.showToast({ title: (err && err.message) || '取消失败', icon: 'none' })
          })
      },
    })
  },

  onRunnerSync() {
    const { gameKey, platform, runnerOnline } = this.data
    if (!runnerOnline) {
      this.load(true)
      return
    }
    this.runAction('刷新进度…', () =>
      api.post(`/api/manage/releases/${encodeURIComponent(gameKey)}/runner-sync`, {
        platform,
        actor: '胡毅(小程序)',
        source: 'miniprogram',
      }),
    )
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
        const runnerOnline = Boolean(isDy ? rs.douyin_online : rs.wechat_online)
        const channelReady = Boolean(runnerOnline || (isDy && dl.third_party_authorized))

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
        const releases = pinnedReleases.map((item) => {
          const st = getStageMeta(item, platform)
          const stage = item.stage || ''
          const autoPublishOnApprove = isDy && item.wx_audit_status === 'submitted_auto_publish'
          const canSubmit = stage === 'trial_uploaded' || stage === 'trial_verified' || stage === 'rejected'
          const inAudit = stage === 'audit_submitted'
          const canPublish = stage === 'audit_approved'
          return Object.assign({}, item, {
            stageText: st.text,
            stageTone: st.tone,
            timeText: fmtTime(item.updated_at),
            elapsedText: inAudit ? fmtElapsed(item.updated_at) : '',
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
            summary,
            timeText: fmtTime(l.created_at),
          })
        })

        const activeJobs = (res.active_jobs || []).filter(
          (j) =>
            j &&
            j.platform === platform &&
            (j.status === 'pending' || j.status === 'running' || j.status === 'awaiting_scan'),
        )
        const latestActiveJob = activeJobs[0] || null

        const activeAppId = isDy
          ? (res.game && res.game.douyin_app_id) || dl.app_id || ''
          : (res.game && res.game.wechat_app_id) || wl.app_id || ''
        const onlineVersion = isDy ? dl.online_version || '' : wl.online_version || ''
        const rawMp = !isDy ? res.wx_mp_session || null : null
        const mpSession = {
          alive: Boolean(rawMp && rawMp.session_alive),
          hasRecord: Boolean(rawMp),
          syncedText: rawMp && rawMp.last_synced_at ? fmtElapsed(rawMp.last_synced_at) : '',
          accountName: (rawMp && rawMp.account_name) || '',
          lastError: (rawMp && rawMp.last_error) || '',
          draftVersions: Array.isArray(rawMp && rawMp.draft_versions)
            ? rawMp.draft_versions.slice(0, 6).map((d) => ({
                version: d.version || '',
                desc: d.desc || '',
                submitTime: d.submit_time || '',
              }))
            : [],
        }

        this.setData({
          loading: false,
          refreshing: false,
          mark: String(displayName).slice(0, 1),
          detail: res,
          activeAppId,
          onlineVersion,
          runnerOnline,
          channelReady,
          mpSession,
          releases,
          logs,
          activeJobBanner: latestActiveJob ? buildJobModalState(latestActiveJob, false) : null,
        })
        if (latestActiveJob && !this.data.jobModal.visible && !this._autoResumedJobId) {
          this._autoResumedJobId = latestActiveJob.id
          this.startJobPolling(latestActiveJob.id)
        }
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
          error: (err && err.message) || '加载失败',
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

  runAction(loadingTitle, fn) {
    if (this.data.busy) return Promise.resolve(false)
    this.setData({ busy: true })
    wx.showLoading({ title: loadingTitle, mask: true })
    return fn()
      .then((res) => {
        wx.hideLoading()
        if (!res || res.ok === false) {
          throw new Error((res && (res.message || res.error)) || '操作未成功')
        }
        if (res.executed_via === 'runner_queued' && res.job) {
          this.openJobModal(res.job)
          return true
        }
        wx.showToast({ title: '已完成', icon: 'success' })
        this.load(true)
        return true
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({
          title: '未能完成',
          content: (err && err.message) || '请求失败',
          showCancel: false,
        })
        return false
      })
      .finally(() => {
        this.setData({ busy: false })
      })
  },

  openAuditModal(e) {
    const id = Number(e.currentTarget.dataset.id || 0)
    const ver = e.currentTarget.dataset.ver || ''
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

  confirmSubmitAudit() {
    const modal = this.data.auditModal
    if (!modal.releaseId) return
    const isDy = this.data.platform === 'douyin'
    this.setData({ 'auditModal.visible': false })
    this.runAction('提交审核…', () =>
      api.post(`/api/manage/releases/${modal.releaseId}/submit-audit`, {
        actor: '胡毅(小程序)',
        version_desc: String(modal.desc || '').trim() || `v${modal.version} 版本更新`,
        auto_approve_qa: true,
        auto_publish: isDy ? Boolean(modal.autoPublish) : false,
        source: 'miniprogram',
      }),
    )
  },

  markReleased(releaseId) {
    this.runAction('更新状态…', () =>
      api.post(`/api/manage/releases/${releaseId}/publish`, {
        mode: 'full',
        confirm_wx_released: true,
        sync_runtime_control: true,
        actor: '胡毅(小程序)',
        source: 'miniprogram',
      }),
    )
  },

  onMarkWechatApproved(e) {
    const id = Number(e.currentTarget.dataset.id || 0)
    const ver = e.currentTarget.dataset.ver || ''
    if (!id) return
    this.runAction('更新状态…', () =>
      api.post(`/api/manage/releases/${id}/sync-stage`, {
        stage: 'audit_approved',
        note: `v${ver} 审核通过，待去微信公众平台发布外网`,
        actor: '胡毅(小程序)',
        source: 'miniprogram',
      }),
    )
  },

  onMarkWechatReleased(e) {
    const id = Number(e.currentTarget.dataset.id || 0)
    const ver = e.currentTarget.dataset.ver || ''
    if (!id) return
    wx.showModal({
      title: `标记 v${ver} 已发外网？`,
      content: '确认已在微信公众平台发布后点确定。',
      success: (m) => {
        if (!m.confirm) return
        this.markReleased(id)
      },
    })
  },

  openWxHelperDirect() {
    const target = resolveWxHelperTarget()
    if (target) {
      wx.navigateToMiniProgram(
        Object.assign({ envVersion: 'release' }, target, {
          fail: (err) => {
            if (err && /cancel/i.test(err.errMsg || '')) return
            this.setData({
              wxHelperModal: {
                visible: true,
                qrSrc: this._wxHelperUseLocal ? WX_HELPER_CODE_LOCAL : WX_HELPER_CODE_CDN,
              },
            })
          },
        }),
      )
      return
    }
    this.setData({
      wxHelperModal: {
        visible: true,
        qrSrc: this._wxHelperUseLocal ? WX_HELPER_CODE_LOCAL : WX_HELPER_CODE_CDN,
      },
    })
  },

  closeWxHelperModal() {
    this.setData({ 'wxHelperModal.visible': false })
  },

  onWxHelperImgError() {
    if (this.data.wxHelperModal.qrSrc === WX_HELPER_CODE_LOCAL) return
    this._wxHelperUseLocal = true
    this.setData({ 'wxHelperModal.qrSrc': WX_HELPER_CODE_LOCAL })
  },

  previewWxHelperCode() {
    const src = (this.data.wxHelperModal && this.data.wxHelperModal.qrSrc) || WX_HELPER_CODE_CDN
    if (src.indexOf('http://') === 0 || src.indexOf('https://') === 0) {
      wx.previewImage({ urls: [src], current: src })
      return
    }
    wx.getImageInfo({
      src,
      success: (info) => {
        if (info && info.path) {
          wx.previewImage({ urls: [info.path], current: info.path })
        }
      },
    })
  },

  onPublishFull(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    const isWx = this.data.platform === 'wechat'
    const mpAlive = Boolean(this.data.mpSession && this.data.mpSession.alive)
    const content = isWx
      ? mpAlive
        ? '将直接复用已保存的微信 MP Cookie 发起全量发布（如微信要求管理员扫码确认，弹窗会实时展示二维码）。'
        : '将通过发版服务打开微信公众平台执行全量发布（首次需扫码登录 MP，之后自动保存 Cookie 持续保活）。'
      : '确认后立即全量发布上线。'
    wx.showModal({
      title: `发布${isWx ? '微信' : '抖音'} v${ver} 外网？`,
      content,
      confirmText: '立即发布',
      confirmColor: '#059669',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('发布外网…', () =>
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
})
