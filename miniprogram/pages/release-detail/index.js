const api = require('../../utils/api')
const icons = require('../../utils/game-icon')
const diag = require('../../utils/diag')

const STAGE_META = {
  trial_uploaded: { text: '体验待验收', tone: 'amber', step: 1, rejected: false },
  trial_verified: { text: '体验已验收', tone: 'blue', step: 2, rejected: false },
  audit_submitted: { text: '微信审核中', tone: 'blue', step: 3, rejected: false },
  audit_approved: { text: '过审待发外网', tone: 'purple', step: 3, rejected: false },
  gray_releasing: { text: '外网灰度中', tone: 'purple', step: 4, rejected: false },
  released: { text: '已发外网', tone: 'green', step: 4, rejected: false },
  rejected: { text: '已打回', tone: 'red', step: 2, rejected: true },
  rolled_back: { text: '已回滚', tone: 'muted', step: 4, rejected: false },
}

function getStageMeta(stage, platform) {
  const base = STAGE_META[stage] || { text: stage || '—', tone: 'muted', step: 1, rejected: false }
  if (platform === 'douyin' && stage === 'audit_submitted') {
    return Object.assign({}, base, { text: '抖音审核中' })
  }
  if (platform === 'douyin' && stage === 'trial_uploaded') {
    return Object.assign({}, base, { text: '测试待验收' })
  }
  return base
}

const GRAY_PRESETS = [0, 10, 25, 50, 100]

const JOB_ACTION_LABELS = {
  submit_audit: '提交审核',
  undo_audit: '撤回审核',
  publish_full: '全量发外网',
  publish_gray: '灰度发外网',
  rollback: '线上版本回滚',
  sync_status: '抓取真实后台状态',
}

const JOB_STATUS_META = {
  pending: { label: '等待执行器接单', tone: 'blue', finished: false },
  running: { label: '执行器操作中', tone: 'blue', finished: false },
  awaiting_scan: { label: '等待官方扫码确认', tone: 'amber', finished: false },
  succeeded: { label: '已完成', tone: 'green', finished: true },
  failed: { label: '执行失败', tone: 'red', finished: true },
  cancelled: { label: '已取消', tone: 'muted', finished: true },
}

function buildJobModalState(job, visible) {
  const j = job || {}
  const st = JOB_STATUS_META[j.status] || { label: j.status || '处理中', tone: 'blue', finished: false }
  const actionLabel = JOB_ACTION_LABELS[j.action] || j.action || '自动化发布'
  const platName = j.platform === 'douyin' ? '抖音' : '微信'
  const snap = j.live_snapshot || null
  let snapSummary = ''
  if (snap) {
    const parts = []
    if (snap.online_version) parts.push(`线上 v${snap.online_version}`)
    if (snap.audit_status_label) {
      parts.push(`审核 ${snap.audit_status_label}${snap.audit_version ? ' v' + snap.audit_version : ''}`)
    }
    if (snap.exp_version) parts.push(`测试/体验 v${snap.exp_version}`)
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
    stepText: j.step_text || '正在排入双端发版执行器队列…',
    scanHint:
      j.scan_hint ||
      (j.platform === 'douyin'
        ? '点击二维码放大并保存到相册，再用抖音/飞书扫一扫确认登录/操作'
        : '长按下方二维码识别，或用微信扫码确认官方登录/发布操作'),
    qrDataUrl: j.qr_image_data_url || '',
    proofImageUrl: j.result_screenshot_data_url || '',
    snapSummary,
    errorMessage: j.error_message || '',
    autoPublish: Boolean(j.options && j.options.auto_publish),
  }
}

function fmtTime(ts) {
  if (!ts) return '—'
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return '—'
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const h = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${m}-${day} ${h}:${min}`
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
    runnerHostName: '',
    authTagText: '稳定Token',
    consoleUrl: '',
    activeJobBanner: null,
    jobModal: {
      visible: false,
      jobId: 0,
      action: '',
      actionLabel: '',
      platform: 'wechat',
      version: '',
      status: 'pending',
      statusLabel: '等待执行器接单',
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
    slots: {
      onlineVer: '未上线',
      onlineSub: '暂无外网包',
      auditText: '无在审',
      auditSub: '可随时提审',
      expVer: '暂无体验版',
      expSub: 'AI 上传自动同步',
    },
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
      autoApproveQa: false,
      autoPublish: true,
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
              wx.showToast({ title: '后台执行完成', icon: 'success' })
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
    }
  },

  cancelActiveJob() {
    const jobId = this.data.jobModal && this.data.jobModal.jobId
    if (!jobId) return
    wx.showModal({
      title: '取消当前执行任务？',
      content: '取消后执行器将停止后续点击操作，可随时重新发起。',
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
            wx.showToast({ title: '任务已取消', icon: 'none' })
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
      wx.showModal({
        title: '双端执行器未连线',
        content: '请先在本机 Mac 终端启动 game-analysis 的 npm run runner:start，连线后即可手机一键抓取官方后台状态、提审与发外网。',
        showCancel: false,
      })
      return
    }
    this.runAction('连接执行器…', () =>
      api.post(`/api/manage/releases/${encodeURIComponent(gameKey)}/runner-sync`, {
        platform,
        actor: '胡毅(小程序)',
        source: 'miniprogram',
      }),
    )
  },

  switchPlatform(e) {
    const next = e.currentTarget.dataset.p || 'wechat'
    if (next === this.data.platform) return
    this.setData({ platform: next, loading: true })
    this.load(false)
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.t || 'pipeline'
    this.setData({ activeTab: tab })
  },

  copyAppId() {
    const appId = this.data.activeAppId
    if (!appId) return
    wx.setClipboardData({
      data: appId,
      success: () => wx.showToast({ title: '已复制 AppID', icon: 'success' }),
    })
  },

  copyConsoleUrl() {
    const url = this.data.consoleUrl
    if (!url) return
    wx.setClipboardData({
      data: url,
      success: () => wx.showToast({ title: '已复制抖音后台链接', icon: 'success' }),
    })
  },

  copyShortUrl(e) {
    const url =
      (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.url) ||
      this.data.qr.shortUrl
    if (!url) {
      wx.showToast({ title: '暂无测试短链，请使用下方二维码', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: url,
      success: () => wx.showToast({ title: '已复制抖音测试短链', icon: 'success' }),
    })
  },

  previewQrImage(e) {
    const dataUrl = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.src) || ''
    if (!dataUrl || dataUrl.indexOf('base64,') < 0) return
    const base64Body = dataUrl.split('base64,')[1]
    const ext = dataUrl.indexOf('image/jpeg') >= 0 || dataUrl.indexOf('image/jpg') >= 0 ? 'jpg' : 'png'
    const filePath = `${wx.env.USER_DATA_PATH}/dy_detail_qr_${Date.now()}.${ext}`
    wx.getFileSystemManager().writeFile({
      filePath,
      data: base64Body,
      encoding: 'base64',
      success: () => {
        wx.previewImage({ urls: [filePath], current: filePath })
      },
      fail: () => {
        wx.showToast({ title: '请直接长按二维码保存/识别', icon: 'none' })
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
        if (!res || !res.ok || !res.mobile_auth_url) {
          throw new Error((res && res.error) || '暂未收到微信 Ticket，请先在版本中心顶部点「授权管理 → 触发推 Ticket」')
        }
        wx.setClipboardData({
          data: res.mobile_auth_url,
          success: () => {
            wx.showModal({
              title: '已复制微信内一键授权链接',
              content: '粘贴发送给微信「文件传输助手」并点开，选择本小游戏确认授权后，回来点「同步微信」即可一键直连提审与发外网！',
              showCancel: false,
            })
          },
        })
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({
          title: '无法生成授权链接',
          content: (err && err.message) || '请先检查第三方平台 Ticket 状态',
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
        wx.setNavigationBarTitle({ title: `${displayName}${isDy ? ' · 抖音' : ''}` })

        const wl = res.wechat_live || {}
        const dl = res.douyin_live || {}
        const op = res.open_platform || {}
        const releases = (res.releases || []).map((item) => {
          const st = getStageMeta(item.stage, platform)
          return Object.assign({}, item, {
            stageText: st.text,
            stageTone: st.tone,
            step: st.step,
            rejected: st.rejected,
            timeText: fmtTime(item.updated_at),
            uploaderText: item.uploaded_by || item.uploader || 'AI 发版流水线',
            reviewerText: item.qa_reviewer || item.reviewer || '',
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

        const firstRel = releases[0] || null
        const rs = res.runner_status || {}
        const runnerOnline = Boolean(isDy ? rs.douyin_online : rs.wechat_online)
        const firstRunner = (rs.runners && rs.runners[0]) || null
        const runnerHostName = (firstRunner && (firstRunner.hostname || firstRunner.runner_id)) || ''
        const activeJobs = (res.active_jobs || []).filter(
          (j) =>
            j &&
            j.platform === platform &&
            (j.status === 'pending' || j.status === 'running' || j.status === 'awaiting_scan'),
        )
        const latestActiveJob = activeJobs[0] || null

        let slots
        let activeAppId
        let thirdPartyAuthorized
        let authTagText
        let consoleUrl = ''

        if (isDy) {
          const expVer = dl.exp_version || (firstRel && firstRel.version) || ''
          const expChan = dl.exp_channel || (firstRel && firstRel.test_channel) || ''
          activeAppId = (res.game && res.game.douyin_app_id) || dl.app_id || ''
          thirdPartyAuthorized = Boolean(dl.third_party_authorized)
          authTagText = thirdPartyAuthorized
            ? '服务商直发'
            : runnerOnline
              ? '执行器直发'
              : dl.configured
                ? '直连+CLI'
                : '未配密钥'
          consoleUrl = dl.console_url || ''
          slots = {
            onlineVer: dl.online_version
              ? `v${dl.online_version}`
              : firstRel && firstRel.stage === 'released'
                ? `v${firstRel.version}`
                : '未上线',
            onlineSub: dl.online_version
              ? fmtTime(dl.online_commit_time)
              : thirdPartyAuthorized
                ? '尚无外网包'
                : runnerOnline
                  ? '可点抓取后台同步'
                  : '待执行器/授权拉取',
            auditText: dl.audit_status ? dl.audit_status.status_label || '审核中' : '无在审',
            auditSub:
              dl.audit_status && dl.audit_status.reason
                ? dl.audit_status.reason
                : thirdPartyAuthorized
                  ? '服务商直连已通'
                  : runnerOnline
                    ? '执行器已就绪'
                    : '待执行器连接',
            expVer: expVer ? `v${expVer}` : '待上传',
            expSub: firstRel
              ? [expChan ? `通道${expChan}` : '', firstRel.stageText].filter(Boolean).join(' · ')
              : dl.exp_commit_time
                ? fmtTime(dl.exp_commit_time)
                : 'CLI 上传自动回传',
          }
        } else {
          const expVer = wl.exp_version || (firstRel && firstRel.version) || ''
          activeAppId = (res.game && res.game.wechat_app_id) || wl.app_id || ''
          thirdPartyAuthorized = Boolean(wl.third_party_authorized)
          authTagText = thirdPartyAuthorized ? '第三方直发' : runnerOnline ? '执行器直发' : '稳定Token'
          slots = {
            onlineVer: wl.online_version
              ? `v${wl.online_version}`
              : wl.last_rollback_version
                ? '已上线'
                : '未上线',
            onlineSub: wl.online_version
              ? fmtTime(wl.online_commit_time)
              : wl.last_rollback_version
                ? `上一版 v${wl.last_rollback_version}`
                : '尚无外网包',
            auditText: wl.audit_status ? wl.audit_status.status_label || '审核中' : '无在审',
            auditSub:
              wl.audit_status && wl.audit_status.reason
                ? wl.audit_status.reason
                : thirdPartyAuthorized
                  ? '第三方直连已通'
                  : runnerOnline
                    ? '执行器已就绪'
                    : '待授权直连同步',
            expVer: expVer ? `v${expVer}` : '待上传',
            expSub: firstRel
              ? `${firstRel.stageText} · ${firstRel.timeText}`
              : wl.exp_commit_time
                ? fmtTime(wl.exp_commit_time)
                : 'AI 上传自动登记',
          }
        }

        const c = res.control || {}
        const liveOnline = isDy ? dl.online_version : wl.online_version
        this.setData({
          loading: false,
          refreshing: false,
          mark: String(displayName).slice(0, 1),
          detail: res,
          activeAppId,
          thirdPartyAuthorized,
          wxOpenReady: Boolean(op.configured && op.has_verify_ticket),
          runnerOnline,
          runnerHostName,
          authTagText,
          consoleUrl,
          slots,
          releases,
          historyVersions,
          logs,
          activeJobBanner: latestActiveJob ? buildJobModalState(latestActiveJob, false) : null,
          ctrl: {
            latest_version: c.latest_version || liveOnline || '',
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

  runAction(loadingTitle, fn, extraOnGuided) {
    if (this.data.busy) return Promise.resolve(false)
    this.setData({ busy: true })
    wx.showLoading({ title: loadingTitle, mask: true })
    return fn()
      .then((res) => {
        wx.hideLoading()
        if (!res || res.ok === false) {
          throw new Error((res && (res.message || res.error)) || '操作失败')
        }
        if (res.executed_via === 'runner_queued' && res.job) {
          this.openJobModal(res.job)
          return true
        }
        if (res.executed_via === 'guided_only') {
          if (extraOnGuided) {
            extraOnGuided(res)
          } else {
            const copyVal = res.copy_text || res.mp_url || ''
            const platName = this.data.platform === 'douyin' ? '抖音开放平台' : '微信侧'
            wx.showModal({
              title: '自主台账已同步',
              content: res.message || `已完成记录，请按引导在${platName}确认`,
              confirmText: res.copy_text ? '复制说明' : res.mp_url ? '复制后台链' : '知道了',
              cancelText: '关闭',
              showCancel: Boolean(copyVal),
              success: (m) => {
                if (m.confirm && copyVal) {
                  wx.setClipboardData({ data: copyVal })
                }
              },
            })
          }
        } else {
          wx.showToast({ title: '操作成功', icon: 'success' })
        }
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

  onApprove(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    const envName = this.data.platform === 'douyin' ? '抖音测试版' : '体验服'
    wx.showModal({
      title: `验收通过 v${ver}？`,
      content: `确认已在${envName}验证玩法、广告与存档正常，通过后将解锁提审与外网发布。`,
      success: (m) => {
        if (!m.confirm) return
        this.runAction('验收中…', () =>
          api.post(`/api/manage/releases/${id}/review`, {
            decision: 'approved',
            reviewer: '胡毅(小程序)',
            notes: `经分小程序${envName}验收通过`,
            source: 'miniprogram',
          }),
        )
      },
    })
  },

  onReject(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    const envName = this.data.platform === 'douyin' ? '抖音测试版' : '体验版'
    wx.showModal({
      title: `打回${envName} v${ver}？`,
      content: '打回后将标记为未通过，需重新上传测试包再验收。',
      confirmColor: '#E11D48',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('打回中…', () =>
          api.post(`/api/manage/releases/${id}/review`, {
            decision: 'rejected',
            reviewer: '胡毅(小程序)',
            notes: `${envName}验收未通过，打回修复`,
            source: 'miniprogram',
          }),
        )
      },
    })
  },

  openAuditModal(e) {
    const id = Number(e.currentTarget.dataset.id || 0)
    const ver = e.currentTarget.dataset.ver || ''
    const desc = e.currentTarget.dataset.desc || `v${ver} 版本优化与体验升级`
    const autoApproveQa = e.currentTarget.dataset.auto === '1'
    this.setData({
      auditModal: {
        visible: true,
        releaseId: id,
        version: ver,
        desc,
        autoApproveQa,
        autoPublish: this.data.platform === 'douyin',
      },
    })
  },

  closeAuditModal() {
    this.setData({ 'auditModal.visible': false })
  },

  noop() {},

  onAuditDescInput(e) {
    this.setData({ 'auditModal.desc': e.detail.value || '' })
  },

  onAuditAutoPublishSwitch(e) {
    this.setData({ 'auditModal.autoPublish': Boolean(e.detail.value) })
  },

  confirmSubmitAudit() {
    const modal = this.data.auditModal
    if (!modal.releaseId) return
    this.setData({ 'auditModal.visible': false })
    this.runAction('正在提交审核…', () =>
      api.post(`/api/manage/releases/${modal.releaseId}/submit-audit`, {
        actor: '胡毅(小程序)',
        version_desc: String(modal.desc || '').trim() || `v${modal.version} 版本更新`,
        auto_approve_qa: Boolean(modal.autoApproveQa),
        auto_publish: this.data.platform === 'douyin' ? Boolean(modal.autoPublish) : false,
        source: 'miniprogram',
      }),
    )
  },

  onUndoAudit(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    wx.showModal({
      title: `撤回 v${ver} 审核？`,
      content: '撤回后版本将退回「已验收」状态。',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('撤回中…', () =>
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
    const isTp = Boolean(this.data.thirdPartyAuthorized)
    const isRunner = Boolean(this.data.runnerOnline)
    wx.showModal({
      title: `全量发外网 v${ver}？`,
      content: isTp
        ? isDy
          ? '将直调抖音 /openapi/v1/microapp/package/release 全量发外网，并同步更新小游戏端最新版本闸门。'
          : '将直调微信 /wxa/release 立即全量发外网，并同步更新小游戏端最新版本闸门。'
        : isRunner
          ? isDy
            ? '双端执行器已连线：将自动操作抖音开放平台点击全量发布，官方扫码/确认与回执截图实时推到本页。'
            : '双端执行器已连线：将自动操作微信公众平台点击全量发布，官方扫码确认实时推到本页。'
          : isDy
            ? '将立即更新小游戏端最新版本号；若已在抖音开放平台点发布，可紧接着确认闭环。'
            : '当前小游戏尚未授权第三方平台，将先更新端内闸门；授权第三方平台或启动执行器后此处可一键直发外网。',
      success: (m) => {
        if (!m.confirm) return
        this.runAction(
          '发布外网中…',
          () =>
            api.post(`/api/manage/releases/${id}/publish`, {
              mode: 'full',
              sync_runtime_control: true,
              actor: '胡毅(小程序)',
              source: 'miniprogram',
            }),
          (res) => {
            wx.showModal({
              title: '端内闸门已生效',
              content: res.message,
              confirmText: isDy ? '确认抖音已发' : '确认MP已发',
              cancelText: '稍后确认',
              success: (m2) => {
                if (!m2.confirm) return
                this.runAction('确认外网状态…', () =>
                  api.post(`/api/manage/releases/${id}/publish`, {
                    mode: 'full',
                    confirm_wx_released: true,
                    sync_runtime_control: true,
                    actor: '胡毅(小程序)',
                    source: 'miniprogram',
                  }),
                )
              },
            })
          },
        )
      },
    })
  },

  onPublishGray(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    const choices = [5, 10, 25, 50, 80]
    wx.showActionSheet({
      itemList: choices.map((p) => `开启 ${p}% 灰度放量 (v${ver})`),
      success: (res) => {
        const pct = choices[res.tapIndex]
        if (!pct) return
        this.runAction('灰度发布中…', () =>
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
    this.runAction('下发闸门中…', () =>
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
      content: '将把小游戏端灰度归零、最新版本回退，并在第三方授权模式下直调微信回滚线上包。',
      confirmColor: '#E11D48',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('回滚中…', () =>
          api.post(`/api/manage/releases/${encodeURIComponent(this.data.gameKey)}/rollback`, {
            platform: 'wechat',
            target_version: ver,
            target_app_version: appVer,
            reason: `经分小程序回滚至 v${ver}`,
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
      content: '将把小游戏端灰度归零，并在抖音第三方服务商授权模式下直调 package/rollback 回退至上一线上稳定版本（N-1）。',
      confirmColor: '#E11D48',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('抖音回滚中…', () =>
          api.post(`/api/manage/releases/${encodeURIComponent(this.data.gameKey)}/rollback`, {
            platform: 'douyin',
            reason: '经分小程序触发抖音线上版本回滚至上一稳定版',
            actor: '胡毅(小程序)',
            source: 'miniprogram',
          }),
        )
      },
    })
  },
})
