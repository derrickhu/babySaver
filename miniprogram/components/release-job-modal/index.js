const api = require('../../utils/api')
const { buildJobModalState } = require('../../utils/release-quick')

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
        this.resumePolling()
      }
      if (wx.onAppShow) {
        wx.onAppShow(this._onAppShow)
      }
    },
    detached() {
      this.stopPolling()
      if (this._onAppShow && wx.offAppShow) {
        wx.offAppShow(this._onAppShow)
        this._onAppShow = null
      }
    },
  },

  pageLifetimes: {
    hide() {
      this.stopPolling()
    },
    show() {
      this.resumePolling()
    },
  },

  methods: {
    noop() {},

    stopPolling() {
      this._pollSeq = (this._pollSeq || 0) + 1
      if (this._timer) {
        clearTimeout(this._timer)
        this._timer = null
      }
    },

    resumePolling() {
      const m = this.data.jobModal
      if (m && !m.finished && m.jobId) {
        this.startPolling(m.jobId, true)
      }
    },

    checkNow() {
      const m = this.data.jobModal
      if (!m || !m.jobId || m.finished) return
      this.setData({ checking: true })
      this.startPolling(m.jobId, true)
    },

    emitBanner(modal) {
      this.triggerEvent('bannerchange', {
        banner: modal && !modal.finished ? modal : null,
      })
    },

    startPolling(jobId, immediate) {
      this.stopPolling()
      if (!jobId) return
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
            if (!res || res.ok === false || !res.job) {
              if (this.data.jobModal && !this.data.jobModal.finished) {
                schedule(2000)
              }
              return
            }
            const job = res.job
            const nextModal = buildJobModalState(job, this.data.jobModal.visible)
            this.setData({ jobModal: nextModal })
            if (nextModal.finished) {
              this.stopPolling()
              this.emitBanner(null)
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
      if (!job || !job.id) return
      const modal = buildJobModalState(job, true)
      this.setData({ jobModal: modal, checking: false })
      this.emitBanner(modal)
      if (!modal.finished) {
        this.startPolling(job.id, false)
      }
    },

    reopenBanner(banner) {
      if (!banner || !banner.jobId) return
      this.setData({
        jobModal: Object.assign({}, banner, { visible: true }),
        checking: false,
      })
      if (!banner.finished) {
        this.startPolling(banner.jobId, true)
      }
    },

    closeModal() {
      const finished = Boolean(this.data.jobModal && this.data.jobModal.finished)
      this.setData({ 'jobModal.visible': false })
      if (finished) {
        this.stopPolling()
        this.emitBanner(null)
        this.triggerEvent('done', {})
      }
    },

    cancelJob() {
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
              this.stopPolling()
              this.emitBanner(null)
              if (res && res.job) {
                this.setData({ jobModal: buildJobModalState(res.job, true) })
              } else {
                this.setData({ 'jobModal.visible': false })
              }
              this.triggerEvent('done', {})
            })
            .catch((err) => {
              wx.showToast({ title: (err && err.message) || '取消失败', icon: 'none' })
            })
        },
      })
    },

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

    /**
     * 一键快速提审入口：1 次原生确认弹窗后直接触发 submit-audit，
     * 返回 runner_queued 时原地弹出进度/扫码窗，无需跳转 release-detail。
     */
    submitQuickAudit(opts) {
      if (this.data.busy) return
      const releaseId = Number(opts && opts.releaseId)
      const displayName = (opts && opts.displayName) || '小游戏'
      const version = (opts && opts.version) || ''
      const platform = (opts && opts.platform) === 'douyin' ? 'douyin' : 'wechat'
      const rawDesc = String((opts && opts.description) || '').trim()
      const desc = rawDesc || (version ? `v${version} 版本更新` : '版本更新')
      if (!releaseId) {
        wx.showToast({ title: '暂无可提审版本', icon: 'none' })
        return
      }
      const platLabel = platform === 'douyin' ? '抖音' : '微信'
      const shortDesc = desc.length > 46 ? `${desc.slice(0, 46)}…` : desc
      const modeTip = platform === 'douyin' ? '（过审自动发外网）' : '（如需扫码将自动亮码）'

      wx.showModal({
        title: `快速提审 · ${displayName}`,
        content: `${platLabel} v${version}${modeTip}\n${shortDesc}`,
        confirmText: '立即提审',
        confirmColor: '#2563EB',
        success: (m) => {
          if (!m.confirm) return
          this.executeAction(
            '提交审核…',
            () =>
              api.post(`/api/manage/releases/${releaseId}/submit-audit`, {
                actor: '胡毅(小程序)',
                version_desc: desc,
                auto_approve_qa: true,
                auto_publish: platform === 'douyin',
                source: 'miniprogram',
              }),
            '已提交审核',
          )
        },
      })
    },

    executeAction(loadingTitle, fn, successToast) {
      if (this.data.busy) return Promise.resolve(false)
      this.setData({ busy: true })
      wx.showLoading({ title: loadingTitle || '处理中…', mask: true })
      return fn()
        .then((res) => {
          wx.hideLoading()
          if (!res || res.ok === false) {
            throw new Error((res && (res.message || res.error)) || '操作未成功')
          }
          if (res.executed_via === 'runner_queued' && res.job) {
            this.openJob(res.job)
            return true
          }
          wx.showToast({ title: successToast || '操作已完成', icon: 'success' })
          this.triggerEvent('done', { res })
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
  },
})
