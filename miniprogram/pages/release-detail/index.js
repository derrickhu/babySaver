const api = require('../../utils/api')
const icons = require('../../utils/game-icon')
const diag = require('../../utils/diag')

const GRAY_PRESETS = [0, 10, 25, 50, 100]

const JOB_ACTION_LABELS = {
  submit_audit: '提交审核',
  undo_audit: '撤回审核',
  publish_full: '发布上线',
  publish_gray: '灰度发布',
  rollback: '版本回滚',
  sync_status: '同步后台状态',
}

const JOB_STATUS_META = {
  pending: { label: '排队中', tone: 'blue', finished: false },
  running: { label: '执行中', tone: 'blue', finished: false },
  awaiting_scan: { label: '请扫码确认', tone: 'amber', finished: false },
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
    return { text: '审核未通过', tone: 'red' }
  }
  if (stage === 'audit_submitted') {
    if (isDy) {
      return { text: isAutoPub ? '审核中 · 过审自动发' : '抖音审核中', tone: 'blue' }
    }
    return { text: '微信审核中', tone: 'blue' }
  }
  if (stage === 'audit_approved') {
    return { text: '已过审 · 待发布', tone: 'purple' }
  }
  if (stage === 'gray_releasing') {
    return { text: '灰度发布中', tone: 'purple' }
  }
  if (stage === 'released') {
    return { text: '已发外网', tone: 'green' }
  }
  if (stage === 'rolled_back') {
    return { text: '已回滚', tone: 'muted' }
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

function buildJobModalState(job, visible) {
  const j = job || {}
  const st = JOB_STATUS_META[j.status] || { label: j.status || '处理中', tone: 'blue', finished: false }
  const actionLabel = JOB_ACTION_LABELS[j.action] || j.action || '自动发布'
  const platName = j.platform === 'douyin' ? '抖音' : '微信'
  const snap = j.live_snapshot || null
  let snapSummary = ''
  if (snap) {
    const parts = []
    if (snap.online_version) parts.push(`线上 v${snap.online_version}`)
    if (snap.audit_status_label) {
      parts.push(`${snap.audit_status_label}${snap.audit_version ? ' v' + snap.audit_version : ''}`)
    }
    if (snap.exp_version) parts.push(`测试 v${snap.exp_version}`)
    snapSummary = parts.join(' · ')
  }
  return {
    visible: Boolean(visible),
    jobId: j.id || 0,
    action: j.action || '',
    actionLabel: `${platName} · ${actionLabel}`,
    platform: j.platform || 'wechat',
    version: j.version || '',
    status: j.status || 'pending',
    statusLabel: st.label,
    statusTone: st.tone,
    finished: st.finished,
    stepText: j.step_text || '正在连接发版执行器…',
    scanHint:
      j.scan_hint ||
      (j.platform === 'douyin'
        ? '点击二维码放大保存，打开抖音 App 扫一扫确认'
        : '微信官方禁止相册/长按识别：请用摄像头对准电脑屏幕扫码，或直接在微信「小程序助手」单手机操作'),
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
    grayPresets: GRAY_PRESETS,
    loading: true,
    refreshing: false,
    busy: false,
    error: '',
    detail: null,
    activeAppId: '',
    thirdPartyAuthorized: false,
    wxOpenReady: false,
    runnerOnline: false,
    channelReady: false,
    channelBadgeText: '未连线',
    summaryLine: {
      onlineVer: '未上线',
      currentState: '暂无版本',
    },
    qrModalVisible: false,
    qr: {
      loading: false,
      trialUrl: '',
      releaseUrl: '',
      shortUrl: '',
      version: '',
      testChannel: '',
      expireText: '',
      expired: false,
    },
    auditModal: {
      visible: false,
      releaseId: 0,
      version: '',
      desc: '',
      autoPublish: true,
    },
    activeJobBanner: null,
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
    historyVersions: [],
    logs: [],
    ctrl: {
      latest_version: '',
      min_version: '',
      force_update: false,
      maintenance_mode: false,
      gray_percent: 0,
      notice: '',
    },
  },

  onLoad(options) {
    const gameKey = decodeURIComponent((options && options.gameKey) || 'biehuang')
    const rawPlat = String((options && options.platform) || 'wechat').toLowerCase()
    const platform = rawPlat === 'douyin' || rawPlat === 'dy' ? 'douyin' : 'wechat'
    diag.log(`release-detail-onLoad key=${gameKey} platform=${platform}`)
    this.setData({ gameKey, platform, icon: icons.displaySrc(gameKey) })
    this.load(false)
  },

  onReady() {
    diag.log('release-detail-onReady')
  },

  onShow() {
    if (this.data.jobModal && this.data.jobModal.visible && !this.data.jobModal.finished && this.data.jobModal.jobId) {
      this.startJobPolling(this.data.jobModal.jobId)
    }
  },

  onHide() {
    this.stopJobPolling()
  },

  onUnload() {
    this.stopJobPolling()
  },

  onPullDownRefresh() {
    this.load(true).finally(() => wx.stopPullDownRefresh())
  },

  switchPlatform(e) {
    const next = e.currentTarget.dataset.p || 'wechat'
    if (next === this.data.platform) return
    this.stopJobPolling()
    this._autoResumedJobId = 0
    this.setData({ platform: next, loading: true, activeJobBanner: null, qrModalVisible: false })
    this.load(false)
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.t || 'pipeline'
    this.setData({ activeTab: tab })
  },

  noop() {},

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
      wx.showToast({ title: '暂无测试短链', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: url,
      success: () => wx.showToast({ title: '已复制测试短链', icon: 'success' }),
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
        wx.showToast({ title: '请直接长按图片识别/保存', icon: 'none' })
      },
    })
  },

  onQuickAuthorizeWechat() {
    if (this.data.busy) return
    this.setData({ busy: true })
    wx.showLoading({ title: '生成授权链接…', mask: true })
    api
      .post('/api/manage/releases/open-platform/auth-url', {})
      .then((res) => {
        wx.hideLoading()
        if (!res || res.ok === false) {
          throw new Error((res && (res.error || res.message)) || '生成失败')
        }
        const mobileUrl = res.mobile_auth_url || res.auth_url || ''
        wx.setClipboardData({
          data: mobileUrl,
          success: () => {
            wx.showModal({
              title: '已复制微信授权链接',
              content: '发到「文件传输助手」并在微信内点开确认授权后，即可零扫码一键提审与发外网。',
              showCancel: false,
            })
          },
        })
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({
          title: '无法生成授权链接',
          content: (err && err.message) || '请稍后重试',
          showCancel: false,
        })
      })
      .finally(() => {
        this.setData({ busy: false })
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
      const expireAt = trial && trial.expire_at ? Number(trial.expire_at) : null
      this.setData({
        qr: {
          loading: false,
          trialUrl: (trial && trial.ok && trial.data_url) || '',
          releaseUrl: (rel && rel.ok && rel.data_url) || '',
          shortUrl: (trial && trial.short_url) || '',
          version: (trial && trial.version) || '',
          testChannel: (trial && trial.test_channel) || '',
          expireText: expireAt ? fmtTime(expireAt) : '',
          expired: Boolean(expireAt && expireAt < Date.now()),
        },
      })
    })
  },

  stopJobPolling() {
    if (this._jobTimer) {
      clearTimeout(this._jobTimer)
      this._jobTimer = null
    }
  },

  startJobPolling(jobId) {
    this.stopJobPolling()
    if (!jobId) return
    const poll = () => {
      api
        .get(`/api/manage/releases/jobs/${encodeURIComponent(String(jobId))}`)
        .then((res) => {
          if (!res || res.ok === false || !res.job) return
          const job = res.job
          const nextModal = buildJobModalState(job, this.data.jobModal.visible)
          const patch = { jobModal: nextModal }
          if (nextModal.finished) {
            patch.activeJobBanner = null
            this.setData(patch)
            this.stopJobPolling()
            this.load(false)
            if (job.status === 'succeeded') {
              wx.showToast({ title: '已完成', icon: 'success' })
            }
          } else {
            patch.activeJobBanner = nextModal
            this.setData(patch)
            this._jobTimer = setTimeout(poll, 2200)
          }
        })
        .catch(() => {
          if (this.data.jobModal && !this.data.jobModal.finished) {
            this._jobTimer = setTimeout(poll, 3500)
          }
        })
    }
    this._jobTimer = setTimeout(poll, 1400)
  },

  openJobModal(job) {
    if (!job || !job.id) return
    const modal = buildJobModalState(job, true)
    this.setData({
      jobModal: modal,
      activeJobBanner: modal.finished ? null : modal,
    })
    if (!modal.finished) {
      this.startJobPolling(job.id)
    }
  },

  reopenActiveJob() {
    const banner = this.data.activeJobBanner
    if (!banner || !banner.jobId) return
    this.setData({
      jobModal: Object.assign({}, banner, { visible: true }),
    })
    if (!banner.finished) {
      this.startJobPolling(banner.jobId)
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
      content: '取消后可随时重新发起。',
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
            wx.showToast({ title: '已取消', icon: 'none' })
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
    this.runAction('同步官方后台…', () =>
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
        wx.setNavigationBarTitle({ title: `${displayName} · ${isDy ? '抖音' : '微信'}` })

        const wl = res.wechat_live || {}
        const dl = res.douyin_live || {}
        const op = res.open_platform || {}
        const rs = res.runner_status || {}
        const runnerOnline = Boolean(isDy ? rs.douyin_online : rs.wechat_online)
        const thirdPartyAuthorized = Boolean(isDy ? dl.third_party_authorized : wl.third_party_authorized)
        const channelReady = Boolean(thirdPartyAuthorized || runnerOnline)
        const channelBadgeText = thirdPartyAuthorized
          ? '官方直发'
          : runnerOnline
            ? '执行器在线'
            : '执行器离线'

        const wxLiveApproved = !isDy && wl.audit_status && Number(wl.audit_status.status) === 0
        const rawReleases = res.releases || []
        const releases = rawReleases.slice(0, 6).map((item, idx) => {
          const st = getStageMeta(item, platform)
          const stage = item.stage || ''
          const autoPublishOnApprove = isDy && item.wx_audit_status === 'submitted_auto_publish'
          const canSubmit = stage === 'trial_uploaded' || stage === 'trial_verified' || stage === 'rejected'
          const inAudit = stage === 'audit_submitted'
          // 抖音过审自动发外网时，审核中绝不出现「发外网」按钮；只有微信过审或抖音手动发布真过审才显示发布上线
          const canPublish =
            stage === 'audit_approved' ||
            stage === 'gray_releasing' ||
            (idx === 0 && inAudit && wxLiveApproved)
          return Object.assign({}, item, {
            stageText: canPublish && idx === 0 && wxLiveApproved ? '已过审 · 待发布' : st.text,
            stageTone: canPublish && idx === 0 && wxLiveApproved ? 'purple' : st.tone,
            timeText: fmtTime(item.updated_at),
            autoPublishOnApprove,
            canSubmit,
            inAudit: inAudit && !canPublish,
            canPublish,
            isReleased: stage === 'released',
          })
        })

        const historyVersions = (wl.history_versions || []).map((h) =>
          Object.assign({}, h, { timeText: fmtTime(h.commit_time) }),
        )
        const logs = (res.logs || []).slice(0, 20).map((l) => {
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

        const firstRel = releases[0] || null
        const liveOnlineVer = isDy
          ? dl.online_version || (firstRel && firstRel.isReleased ? firstRel.version : '')
          : wl.online_version || ''
        const onlineVer = liveOnlineVer
          ? `v${liveOnlineVer}`
          : !isDy && wl.last_rollback_version
            ? '已上线'
            : '未上线'
        const currentState = firstRel
          ? `v${firstRel.version} · ${firstRel.stageText}`
          : '暂无待发版本'

        const activeAppId = isDy
          ? (res.game && res.game.douyin_app_id) || dl.app_id || ''
          : (res.game && res.game.wechat_app_id) || wl.app_id || ''

        const c = res.control || {}
        this.setData({
          loading: false,
          refreshing: false,
          mark: String(displayName).slice(0, 1),
          detail: res,
          activeAppId,
          thirdPartyAuthorized,
          wxOpenReady: Boolean(op.configured && op.has_verify_ticket),
          runnerOnline,
          channelReady,
          channelBadgeText,
          summaryLine: {
            onlineVer,
            currentState,
          },
          releases,
          historyVersions,
          logs,
          activeJobBanner: latestActiveJob ? buildJobModalState(latestActiveJob, false) : null,
          ctrl: {
            latest_version: c.latest_version || liveOnlineVer || '',
            min_version: c.min_version || '',
            force_update: Boolean(c.force_update),
            maintenance_mode: Boolean(c.maintenance_mode),
            gray_percent: Number(c.gray_percent || 0),
            notice: c.notice || '',
          },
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

  syncPlatform() {
    this.load(true)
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
          content: (err && err.errMsg) || '请确认当前微信号已加入该小游戏体验成员',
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
        wx.showToast({ title: '操作成功', icon: 'success' })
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
    const desc = e.currentTarget.dataset.desc || `v${ver} 版本优化与体验升级`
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
    this.runAction(isDy ? '提交抖音审核…' : '提交微信审核…', () =>
      api.post(`/api/manage/releases/${modal.releaseId}/submit-audit`, {
        actor: '胡毅(小程序)',
        version_desc: String(modal.desc || '').trim() || `v${modal.version} 版本更新`,
        auto_approve_qa: true,
        auto_publish: isDy ? Boolean(modal.autoPublish) : false,
        source: 'miniprogram',
      }),
    )
  },

  onWechatSyncStage(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    wx.showActionSheet({
      itemList: [
        `微信后台已在审核中 → 同步为「微信审核中」`,
        `已在「小程序助手」发外网 → 同步为「已发外网」`,
      ],
      success: (res) => {
        const stage = res.tapIndex === 0 ? 'audit_submitted' : 'released'
        const note =
          res.tapIndex === 0
            ? `外部已提审 v${ver}，手动同步台账为「微信审核中」`
            : `已在微信「小程序助手」发布 v${ver}，同步上线并更新端内版本`
        this.runAction('同步状态…', () =>
          api.post(`/api/manage/releases/${id}/sync-stage`, {
            stage,
            note,
            actor: '胡毅(小程序)',
            source: 'miniprogram',
          }),
        )
      },
    })
  },

  onWechatAuditResult(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    wx.showActionSheet({
      itemList: [
        `已在「小程序助手」发外网 → 登记上线并同步版本`,
        `已收到过审通知 → 标记「已过审 · 待发布」`,
        `已在「小程序助手」撤回 → 退回「待提审」`,
      ],
      success: (res) => {
        if (res.tapIndex === 0) {
          this.runAction('登记上线…', () =>
            api.post(`/api/manage/releases/${id}/publish`, {
              mode: 'full',
              confirm_wx_released: true,
              sync_runtime_control: true,
              actor: '胡毅(小程序)',
              source: 'miniprogram',
            }),
          )
          return
        }
        if (res.tapIndex === 1) {
          this.runAction('更新进度…', () =>
            api.post(`/api/manage/releases/${id}/sync-stage`, {
              stage: 'audit_approved',
              note: `已收到微信 v${ver} 过审通知，待发外网`,
              actor: '胡毅(小程序)',
              source: 'miniprogram',
            }),
          )
          return
        }
        if (res.tapIndex === 2) {
          this.runAction('退回待提审…', () =>
            api.post(`/api/manage/releases/${id}/undo-audit`, {
              confirm_wx_recalled: true,
              actor: '胡毅(小程序)',
              source: 'miniprogram',
            }),
          )
        }
      },
    })
  },

  onUndoAudit(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    if (this.data.platform === 'wechat') {
      wx.showActionSheet({
        itemList: [
          `已在微信「小程序助手」撤回 → 退回待提审（单手机免扫码）`,
          `在电脑浏览器摄像头扫码撤回（需人在电脑旁）`,
        ],
        success: (res) => {
          if (res.tapIndex === 0) {
            wx.showModal({
              title: `确认将 v${ver} 退回待提审？`,
              content:
                '请先在微信搜索「小程序助手」→ 切到本游戏 → 版本管理点「撤回审核」。确认后此处立即变回「待提审」，随后可直接免扫码重新提审。',
              confirmText: '确认退回',
              success: (m) => {
                if (!m.confirm) return
                this.runAction('退回待提审…', () =>
                  api.post(`/api/manage/releases/${id}/undo-audit`, {
                    confirm_wx_recalled: true,
                    actor: '胡毅(小程序)',
                    source: 'miniprogram',
                  }),
                )
              },
            })
            return
          }
          this.runAction('撤回审核…', () =>
            api.post(`/api/manage/releases/${id}/undo-audit`, {
              actor: '胡毅(小程序)',
              source: 'miniprogram',
            }),
          )
        },
      })
      return
    }
    wx.showModal({
      title: `撤回 v${ver} 审核？`,
      content: '撤回后可重新提交审核。',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('撤回审核…', () =>
          api.post(`/api/manage/releases/${id}/undo-audit`, {
            actor: '胡毅(小程序)',
            source: 'miniprogram',
          }),
        )
      },
    })
  },

  onPublishFull(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    const isDy = this.data.platform === 'douyin'
    if (!isDy) {
      wx.showActionSheet({
        itemList: [
          `已在「小程序助手」发外网 → 登记上线并同步版本（免扫码）`,
          `在电脑浏览器摄像头扫码发布（需人在电脑旁）`,
        ],
        success: (res) => {
          const confirmWxReleased = res.tapIndex === 0
          this.runAction(confirmWxReleased ? '登记上线中…' : '派发发布指令…', () =>
            api.post(`/api/manage/releases/${id}/publish`, {
              mode: 'full',
              confirm_wx_released: confirmWxReleased,
              sync_runtime_control: true,
              actor: '胡毅(小程序)',
              source: 'miniprogram',
            }),
          )
        },
      })
      return
    }
    wx.showModal({
      title: `发布抖音 v${ver} 上线？`,
      content: '确认后立即全量发外网并同步最新版本配置。',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('发布上线中…', () =>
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

  onPublishGray(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    const choices = [10, 25, 50, 80]
    wx.showActionSheet({
      itemList: choices.map((p) => `灰度发布 ${p}% (v${ver})`),
      success: (res) => {
        const pct = choices[res.tapIndex]
        if (!pct) return
        this.runAction('开启灰度…', () =>
          api.post(`/api/manage/releases/${id}/publish`, {
            mode: 'gray',
            gray_percent: pct,
            sync_runtime_control: true,
            actor: '胡毅(小程序)',
            source: 'miniprogram',
          }),
        )
      },
    })
  },

  onCtrlInput(e) {
    const k = e.currentTarget.dataset.k
    const patch = {}
    patch[`ctrl.${k}`] = e.detail.value
    this.setData(patch)
  },

  onCtrlSwitch(e) {
    const k = e.currentTarget.dataset.k
    const patch = {}
    patch[`ctrl.${k}`] = Boolean(e.detail.value)
    this.setData(patch)
  },

  onCtrlGray(e) {
    this.setData({ 'ctrl.gray_percent': Number(e.detail.value || 0) })
  },

  pickGrayPreset(e) {
    const pct = Number(e.currentTarget.dataset.v || 0)
    this.setData({ 'ctrl.gray_percent': pct })
  },

  saveControl() {
    const { gameKey, ctrl } = this.data
    this.runAction('下发闸门…', () =>
      api.post(`/api/manage/releases/${encodeURIComponent(gameKey)}/control`, {
        latest_version: String(ctrl.latest_version || '').trim(),
        min_version: String(ctrl.min_version || '').trim(),
        force_update: Boolean(ctrl.force_update),
        maintenance_mode: Boolean(ctrl.maintenance_mode),
        gray_percent: Number(ctrl.gray_percent || 0),
        notice: String(ctrl.notice || '').trim(),
        actor: '胡毅(小程序)',
        source: 'miniprogram',
      }),
    )
  },

  onRollback(e) {
    const ver = e.currentTarget.dataset.ver
    const appVer = Number(e.currentTarget.dataset.appver || 0) || null
    wx.showModal({
      title: `回滚到 v${ver}？`,
      content: '确认回退线上版本至该历史版本？',
      confirmColor: '#E11D48',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('回滚中…', () =>
          api.post(`/api/manage/releases/${encodeURIComponent(this.data.gameKey)}/rollback`, {
            platform: 'wechat',
            target_version: ver,
            target_app_version: appVer,
            reason: `小程序回滚至 v${ver}`,
            actor: '胡毅(小程序)',
            source: 'miniprogram',
          }),
        )
      },
    })
  },

  onDouyinRollback() {
    wx.showModal({
      title: '回滚抖音线上版？',
      content: '将回退抖音线上包至上一稳定版（N-1）。',
      confirmColor: '#E11D48',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('抖音回滚中…', () =>
          api.post(`/api/manage/releases/${encodeURIComponent(this.data.gameKey)}/rollback`, {
            platform: 'douyin',
            reason: '小程序触发抖音回滚',
            actor: '胡毅(小程序)',
            source: 'miniprogram',
          }),
        )
      },
    })
  },
})
