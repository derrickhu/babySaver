const api = require('../../utils/api')
const { buildJobModalState, openWxHelper, releaseText } = require('../../utils/release-quick')

// 三个页面只共享本次使用期间的写任务，不落盘，也不缓存二维码和截图。
const writes = new Map()
const closed = new Set()
const isWrite = (m) => m && m.jobId && m.action !== 'sync_status'
const active = (m) => m && m.jobId && (!m.finished || m.needsReview)

function remember(m) {
  if (!isWrite(m)) return
  const id = String(m.jobId)
  if (active(m)) {
    if (!closed.has(id)) writes.set(id, Object.assign({}, m, { visible: false, qrDataUrl: '', proofImageUrl: '' }))
  } else {
    writes.delete(id)
    closed.add(id)
  }
}

Component({
  data: {
    busy: false,
    checking: false,
    jobModal: {
      visible: false,
      jobId: 0,
      gameName: '',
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
  },

  lifetimes: {
    attached() {
      this._pollSeq = 0
      this._onAppShow = () => {
        // 全局回前台通知早于页面 show 时，仅唤醒栈顶页，隐藏的 tab 不重复轮询。
        if (typeof getCurrentPages === 'function') {
          const pages = getCurrentPages()
          const page = pages[pages.length - 1]
          if (!page || !page.selectComponent || page.selectComponent('#jobModal') !== this) return
        }
        this._hidden = false
        this.resumePolling()
      }
      if (wx.onAppShow) {
        wx.onAppShow(this._onAppShow)
      }
    },
    ready() {
      if (!this._hidden) this.resumePolling()
    },
    detached() {
      this._hidden = true
      this.stopPolling()
      if (this._onAppShow && wx.offAppShow) {
        wx.offAppShow(this._onAppShow)
        this._onAppShow = null
      }
    },
  },

  pageLifetimes: {
    hide() {
      this._hidden = true
      this.stopPolling()
    },
    show() {
      this._hidden = false
      this.resumePolling()
    },
  },

  methods: {
    noop() {},

    stopPolling() {
      this._pollSeq = (this._pollSeq || 0) + 1
      this._pollingId = null
      if (this._timer) {
        clearTimeout(this._timer)
        this._timer = null
      }
    },

    resumePolling() {
      this._hidden = false
      this.restoreJobs()
      const m = this.data.jobModal
      if (active(m) && !m.finished && this._pollingId !== m.jobId) {
        this.startPolling(m.jobId, true)
      }
    },

    restoreJobs(jobs) {
      const current = this.data.jobModal
      let sync = null
      ;(jobs || []).forEach((job) => {
        if (!job || !job.id || closed.has(String(job.id)) ||
            !['pending', 'running', 'awaiting_scan', 'needs_review'].includes(job.status)) return
        const m = buildJobModalState(job, false)
        if (!isWrite(m)) {
          if (!sync) sync = m
          return
        }
        if (!writes.has(String(job.id)) || m.needsReview) remember(m)
      })
      const pending = Array.from(writes.values())
      const next = writes.get(String(current.jobId)) || pending.find((m) => m.needsReview) || pending[0] ||
        (current.visible && current.finished ? null : sync)
      if (next && (next.jobId !== current.jobId || next.needsReview !== current.needsReview)) {
        this.stopPolling()
        const modal = Object.assign({}, next, { visible: next.jobId === current.jobId && current.visible })
        this.setData({ jobModal: modal, checking: false })
        this.emitBanner(modal)
        if (!modal.finished && !this._hidden) this.startPolling(modal.jobId, true)
      } else if (!next && active(current) && isWrite(current)) {
        this.stopPolling()
        this.setData({ jobModal: buildJobModalState(null, false) })
        this.emitBanner(null)
      }
    },

    blockWrite(gameKey, platform) {
      const existing = Array.from(writes.values()).find((m) =>
        (!gameKey || !m.gameKey || m.gameKey === gameKey) && m.platform === platform)
      if (!existing) return false
      this.reopenBanner(existing)
      return true
    },

    checkNow() {
      const m = this.data.jobModal
      if (!m || !m.jobId || m.finished) return
      this.setData({ checking: true })
      this.startPolling(m.jobId, true)
    },

    emitBanner(modal) {
      this.triggerEvent('bannerchange', {
        banner: active(modal) ? modal : null,
      })
    },

    startPolling(jobId, immediate) {
      this.stopPolling()
      if (!jobId || this._hidden || this.data.jobModal.finished) return
      this._pollingId = jobId
      const seq = this._pollSeq
      const schedule = (delayMs) => {
        if (seq !== this._pollSeq) return
        if (this._timer) clearTimeout(this._timer)
        this._timer = setTimeout(poll, delayMs)
      }
      const poll = () => {
        if (seq !== this._pollSeq) return
        api
          .get(
            `/api/manage/releases/jobs/${encodeURIComponent(String(jobId))}`,
            { _t: Date.now() },
            { timeout: 8000 },
          )
          .then((res) => {
            if (seq !== this._pollSeq) return
            if (this.data.checking) this.setData({ checking: false })
            if (!res || !res.job || (res.ok === false && res.job.status !== 'needs_review') ||
                String(res.job.id) !== String(jobId)) {
              if (this.data.jobModal && !this.data.jobModal.finished) {
                schedule(2000)
              }
              return
            }
            const prev = this.data.jobModal
            const job = Object.assign({
              action: prev.action, game_key: prev.gameKey, display_name: prev.gameName,
              platform: prev.platform, version: prev.version,
            }, res.job)
            const nextModal = buildJobModalState(job, this.data.jobModal.visible)
            remember(nextModal)
            this.setData({ jobModal: nextModal })
            if (nextModal.finished) {
              this.stopPolling()
              this.emitBanner(nextModal)
              if (nextModal.needsReview) return
              if (job.status === 'succeeded') {
                const doneToast =
                  job.action === 'submit_audit'
                    ? '已提交审核'
                    : job.action === 'publish_full'
                      ? '已发布外网'
                      : job.action === 'sync_status'
                        ? '进度已刷新'
                        : '操作已完成'
                wx.showToast({ title: doneToast, icon: 'success' })
              }
              this.triggerEvent('done', { job })
            } else {
              this.emitBanner(nextModal)
              schedule(1500)
            }
          })
          .catch(() => {
            if (seq !== this._pollSeq) return
            if (this.data.checking) this.setData({ checking: false })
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

    openJob(job) {
      if (!job || !job.id || closed.has(String(job.id))) return
      const modal = buildJobModalState(job, true)
      if (!isWrite(modal) && writes.size) return this.restoreJobs()
      this.stopPolling()
      remember(modal)
      this.setData({ jobModal: modal, checking: false })
      this.emitBanner(modal)
      if (!modal.finished) {
        this.startPolling(job.id, false)
      }
    },

    reopenBanner(banner) {
      if (!banner || !banner.jobId || closed.has(String(banner.jobId))) return this.restoreJobs()
      this.stopPolling()
      this.setData({
        jobModal: Object.assign({}, banner, { visible: true }),
        checking: false,
      })
      this.emitBanner(banner)
      if (!banner.finished) {
        this.startPolling(banner.jobId, true)
      }
    },

    closeModal() {
      const finished = Boolean(this.data.jobModal && this.data.jobModal.finished)
      this.setData({ 'jobModal.visible': false })
      if (finished && !this.data.jobModal.needsReview) {
        this.stopPolling()
        this.emitBanner(null)
        this.triggerEvent('done', {})
      }
    },

    cancelJob() {
      const { jobId, needsReview, version, gameName, actionLabel, finished } = this.data.jobModal
      if (!jobId || this.data.busy || (finished && !needsReview)) return
      const target = `${gameName} ${version ? 'v' + version : ''} ${actionLabel}`
      const confirmCancel = () => wx.showModal({
        title: needsReview ? '再次确认未执行？' : '取消当前任务？',
        content: needsReview ? `${target}：只有已核实未执行才能解除。解除不会撤销官方操作，也不会自动重试。` : target,
        confirmText: needsReview ? '确认解除' : '确认取消',
        confirmColor: '#E11D48',
        success: (m) => {
          const current = this.data.jobModal
          if (!m.confirm || this.data.busy || current.jobId !== jobId ||
              current.needsReview !== needsReview || (current.finished && !needsReview)) return
          this.setData({ busy: true })
          api.post(`/api/manage/releases/jobs/${encodeURIComponent(String(jobId))}/cancel`, {
            confirm_not_executed: needsReview === true,
          }).then((res) => {
            if (!res || res.ok === false || (res.job && (res.job.status !== 'cancelled' ||
                String(res.job.id) !== String(jobId))) || (!res.job && res.ok !== true)) throw new Error()
            remember(Object.assign({}, current, { finished: true, needsReview: false }))
            if (this.data.jobModal.jobId !== jobId) return
            this.stopPolling()
            this.emitBanner(null)
            this.setData({ jobModal: buildJobModalState(res.job, Boolean(res.job)) })
            this.triggerEvent('done', {})
          }).catch(() => {
            wx.showToast({ title: '未能解除，请核对任务状态', icon: 'none' })
          }).finally(() => this.setData({ busy: false }))
        },
      })
      if (!needsReview) return confirmCancel()
      wx.showModal({
        title: '已在官方平台核实？',
        content: `${target}：若已执行或结果不明，请保留任务，不要再次提交。`,
        confirmText: '未执行',
        cancelText: '保留任务',
        success: (m) => {
          if (m.confirm) confirmCancel()
        },
      })
    },

    openWxHelper,

    previewImage(e) {
      const dataUrl = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.src) || ''
      if (!dataUrl || dataUrl.indexOf('base64,') < 0) return
      const base64Body = dataUrl.split('base64,')[1]
      const ext = dataUrl.indexOf('image/jpeg') >= 0 || dataUrl.indexOf('image/jpg') >= 0 ? 'jpg' : 'png'
      const filePath = `${wx.env.USER_DATA_PATH}/quick_rel_${Date.now()}.${ext}`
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

    refreshProgress(gameKey, platform, capability, interactive) {
      if (!gameKey || this.data.busy) return
      if (writes.size || (platform === 'wechat' && (!capability || capability.blocked))) {
        this.restoreJobs()
        this.triggerEvent('done', {})
        return
      }
      return this.executeAction('查询进度…', () =>
        api.post(`/api/manage/releases/${encodeURIComponent(gameKey)}/runner-sync`, {
          platform, source: 'miniprogram', force_mp_login: platform === 'wechat' && interactive === true,
        }), '进度已刷新')
    },

    publishFull(opts) {
      const isWx = opts.platform !== 'douyin'
      const platform = isWx ? 'wechat' : 'douyin'
      if (this.data.busy || this.blockWrite(opts.gameKey, platform)) return
      if (isWx && (!opts.capability || opts.capability.blocked)) return openWxHelper()
      if (isWx && opts.capability.state !== 'confirm') {
        return wx.showModal({
          title: '需先核验微信过审状态',
          content: `${opts.displayName || '该游戏'}尚未读取到近期微信版本管理审核结果，是否立即核验后再发布？`,
          confirmText: '立即核验',
          confirmColor: '#2563EB',
          success: (m) => {
            if (m.confirm) {
              this.refreshProgress(opts.gameKey, 'wechat', { state: 'verify', blocked: false }, true)
            }
          },
        })
      }
      if (!opts.releaseId || !opts.version) return wx.showToast({ title: '请先核对版本', icon: 'none' })
      const lines = [
        `${opts.displayName} v${opts.version}${opts.onlineVersion ? `（当前线上 v${opts.onlineVersion}）` : ''} 将面向全部用户发布。`,
      ]
      if (opts.hasNewerTrial && opts.latestVersion) {
        lines.push(`提示：体验服另有更新包 v${opts.latestVersion}，本次发布的是已过审的 v${opts.version}。`)
      }
      if (isWx && opts.needsQaOnPublish) {
        lines.push(`确认本人已完成 v${opts.version} 体验验收，并将按微信提示完成发布验证。`)
      } else if (isWx) {
        lines.push('请本人确认版本，并按微信提示完成验证。')
      }
      wx.showModal({
        title: isWx ? '本人确认发布微信外网？' : '确认发布抖音外网？',
        content: lines.join('\n'),
        confirmText: '确认发布',
        confirmColor: '#059669',
        success: (m) => {
          if (!m.confirm || this.blockWrite(opts.gameKey, platform)) return
          const body = {
            mode: 'full',
            sync_runtime_control: !isWx,
            source: 'miniprogram',
            confirm_publish: isWx,
            build_id: opts.buildId,
          }
          if (isWx && opts.needsQaOnPublish) body.auto_approve_qa = true
          this.executeAction('申请发布…', () => api.post(`/api/manage/releases/${opts.releaseId}/publish`, body), '已请求发布，请核对进度')
        },
      })
    },

    registerWechat(opts) {
      if (this.data.busy || !opts.releaseId || !opts.version || this.blockWrite(opts.gameKey, 'wechat')) return
      wx.showModal({
        title: '登记待核验？',
        content: `仅当本人已在微信办理 ${opts.displayName} v${opts.version} 发布时登记。此操作不会发布、改变线上配置或确认发布结果。`,
        confirmText: '仅登记',
        success: (m) => {
          if (!m.confirm || this.blockWrite(opts.gameKey, 'wechat')) return
          this.executeAction('登记中…', () => api.post(`/api/manage/releases/${opts.releaseId}/publish`, {
            mode: 'full', confirm_wx_released: true, sync_runtime_control: false,
            actor: '胡毅(小程序)', source: 'miniprogram',
          }), '已登记，待核验', true)
        },
      })
    },

    submitQuickAudit(opts) {
      if (this.data.busy || !opts) return
      const releaseId = Number(opts && opts.releaseId)
      const displayName = (opts && opts.displayName) || '小游戏'
      const version = (opts && opts.version) || ''
      const platform = (opts && opts.platform) === 'douyin' ? 'douyin' : 'wechat'
      const rawDesc = String((opts && opts.description) || '').trim()
      const desc = rawDesc || (version ? `v${version} 版本更新` : '版本更新')
      if (this.blockWrite(opts.gameKey, platform)) return
      if (platform === 'wechat' && (!opts.capability || opts.capability.blocked)) return openWxHelper()
      if (!releaseId || !version) {
        wx.showToast({ title: '暂无可提审版本', icon: 'none' })
        return
      }
      const platLabel = platform === 'douyin' ? '抖音' : '微信'
      const shortDesc = desc.length > 46 ? `${desc.slice(0, 46)}…` : desc
      const modeTip = platform === 'douyin' ? '（过审自动发外网）' : '（按微信提示完成验证）'

      wx.showModal({
        title: '验收并提审？',
        content: `${displayName} · ${platLabel} v${version}${modeTip}\n${shortDesc}\n确认本人已完成体验验收并同意提审。`,
        confirmText: '确认提审',
        confirmColor: '#2563EB',
        success: (m) => {
          if (!m.confirm) return
          this.submitAcceptedAudit({
            gameKey: opts.gameKey, releaseId, platform, desc, accepted: m.confirm, buildId: opts.buildId,
            autoPublish: platform === 'douyin', capability: opts.capability,
          })
        },
      })
    },

    submitAcceptedAudit(opts) {
      if (opts.accepted !== true || !opts.releaseId || this.blockWrite(opts.gameKey, opts.platform)) return
      if (opts.platform === 'wechat' && (!opts.capability || opts.capability.blocked)) return openWxHelper()
      return this.executeAction('提交审核…', () =>
        api.post(`/api/manage/releases/${opts.releaseId}/submit-audit`, {
          build_id: opts.buildId, version_desc: opts.desc,
          auto_approve_qa: opts.accepted, auto_publish: opts.platform === 'douyin' && Boolean(opts.autoPublish),
          source: 'miniprogram',
        }), '已提交审核')
    },

    executeAction(loadingTitle, fn, successToast, registration) {
      if (this.data.busy) return Promise.resolve(false)
      this.setData({ busy: true })
      wx.showLoading({ title: loadingTitle || '处理中…', mask: true })
      return fn()
        .then((res) => {
          wx.hideLoading()
          if (!registration && res && res.job && res.job.id && res.job.status === 'needs_review') {
            this.openJob(res.job)
            return false
          }
          if (!res || res.ok === false) {
            throw new Error((res && (res.message || res.error)) || '操作未成功')
          }
          if (res.job && res.job.id && !registration) {
            this.openJob(res.job)
            return true
          }
          wx.showToast({ title: successToast || '操作已完成', icon: registration ? 'none' : 'success' })
          this.triggerEvent('done', { res })
          return true
        })
        .catch((err) => {
          wx.hideLoading()
          wx.showModal({
            title: '未能完成',
            content: releaseText(err && err.message, '请刷新进度并核实结果，避免重复操作。'),
            showCancel: false,
          })
          return false
        })
        .finally(() => {
          this.setData({ busy: false })
        })
    },
  },
})
