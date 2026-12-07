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

const GRAY_PRESETS = [0, 10, 25, 50, 100]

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
    icon: '',
    mark: '游',
    activeTab: 'pipeline',
    grayPresets: GRAY_PRESETS,
    loading: true,
    refreshing: false,
    busy: false,
    error: '',
    detail: null,
    slots: {
      onlineVer: '未上线',
      onlineSub: '暂无外网包',
      auditText: '无在审',
      auditSub: '可随时提审',
      expVer: '暂无体验版',
      expSub: 'AI 上传自动同步',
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
    diag.log(`release-detail-onLoad key=${gameKey}`)
    this.setData({ gameKey, icon: icons.displaySrc(gameKey) })
    this.load(false)
  },

  onReady() {
    diag.log('release-detail-onReady')
  },

  onPullDownRefresh() {
    this.load(true).finally(() => wx.stopPullDownRefresh())
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.t || 'pipeline'
    this.setData({ activeTab: tab })
  },

  copyAppId() {
    const appId = this.data.detail && this.data.detail.game && this.data.detail.game.wechat_app_id
    if (!appId) return
    wx.setClipboardData({ data: appId })
  },

  load(refreshWechat) {
    const { gameKey } = this.data
    if (!gameKey) return Promise.resolve()
    this.setData({ refreshing: true, error: '' })
    return api
      .get(`/api/manage/releases/${encodeURIComponent(gameKey)}`, refreshWechat ? { refresh: '1' } : undefined)
      .then((res) => {
        if (!res || res.ok === false) throw new Error((res && res.error) || '加载失败')
        const displayName = (res.game && res.game.display_name) || gameKey
        wx.setNavigationBarTitle({ title: displayName })

        const wl = res.wechat_live || {}
        const releases = (res.releases || []).map((item) => {
          const st = STAGE_META[item.stage] || { text: item.stage, tone: 'muted', step: 1, rejected: false }
          return Object.assign({}, item, {
            stageText: st.text,
            stageTone: st.tone,
            step: st.step,
            rejected: st.rejected,
            timeText: fmtTime(item.updated_at),
          })
        })
        const historyVersions = (wl.history_versions || []).map((h) =>
          Object.assign({}, h, { timeText: fmtTime(h.commit_time) }),
        )
        const logs = (res.logs || []).slice(0, 20).map((l) =>
          Object.assign({}, l, { timeText: fmtTime(l.created_at) }),
        )

        const firstRel = releases[0] || null
        const expVer = wl.exp_version || (firstRel && firstRel.version) || ''
        const slots = {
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
          auditText: wl.audit_status ? (wl.audit_status.status_label || '审核中') : '无在审',
          auditSub: wl.audit_status && wl.audit_status.reason
            ? wl.audit_status.reason
            : wl.third_party_authorized
              ? '第三方直连已通'
              : '待第三方授权同步',
          expVer: expVer ? `v${expVer}` : '待上传',
          expSub: firstRel
            ? `${firstRel.stageText} · ${firstRel.timeText}`
            : wl.exp_commit_time
              ? fmtTime(wl.exp_commit_time)
              : 'AI 上传自动登记',
        }

        const c = res.control || {}
        this.setData({
          loading: false,
          refreshing: false,
          mark: String(displayName).slice(0, 1),
          detail: res,
          slots,
          releases,
          historyVersions,
          logs,
          ctrl: {
            latest_version: c.latest_version || wl.online_version || '',
            min_version: c.min_version || '',
            force_update: Boolean(c.force_update),
            maintenance_mode: Boolean(c.maintenance_mode),
            gray_percent: Number(c.gray_percent || 0),
            notice: c.notice || '',
          },
        })
        diag.log(`release-detail-load-ok rels=${releases.length} hist=${historyVersions.length}`)
      })
      .catch((err) => {
        this.setData({
          loading: false,
          refreshing: false,
          error: (err && err.message) || '加载失败',
        })
      })
  },

  syncWechat() {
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
        if (res.executed_via === 'guided_only') {
          if (extraOnGuided) {
            extraOnGuided(res)
          } else {
            wx.showModal({
              title: '自主台账已同步',
              content: res.message || '已完成记录，请按引导在微信侧确认',
              confirmText: res.copy_text ? '复制说明' : '知道了',
              cancelText: '关闭',
              showCancel: Boolean(res.copy_text),
              success: (m) => {
                if (m.confirm && res.copy_text) {
                  wx.setClipboardData({ data: res.copy_text })
                }
              },
            })
          }
        } else {
          wx.showToast({ title: '操作成功', icon: 'success' })
        }
        this.load(false)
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
    wx.showModal({
      title: `验收通过 v${ver}？`,
      content: '确认已在体验服验证玩法、广告与存档正常，通过后将解锁提审与外网发布。',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('验收中…', () =>
          api.post(`/api/manage/releases/${id}/review`, {
            decision: 'approved',
            reviewer: '胡毅(小程序)',
            notes: '经分小程序体验验收通过',
            source: 'miniprogram',
          }),
        )
      },
    })
  },

  onReject(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    wx.showModal({
      title: `打回体验版 v${ver}？`,
      content: '打回后将标记为未通过，需重新上传体验包再验收。',
      confirmColor: '#E11D48',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('打回中…', () =>
          api.post(`/api/manage/releases/${id}/review`, {
            decision: 'rejected',
            reviewer: '胡毅(小程序)',
            notes: '体验服验收未通过，打回修复',
            source: 'miniprogram',
          }),
        )
      },
    })
  },

  onSubmitAudit(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    wx.showModal({
      title: `提交审核 v${ver}？`,
      content: '已授权第三方平台将直接提审微信；未授权则同步台账并复制提审摘要。',
      success: (m) => {
        if (!m.confirm) return
        this.runAction('提审中…', () =>
          api.post(`/api/manage/releases/${id}/submit-audit`, {
            actor: '胡毅(小程序)',
            source: 'miniprogram',
          }),
        )
      },
    })
  },

  onUndoAudit(e) {
    const id = e.currentTarget.dataset.id
    const ver = e.currentTarget.dataset.ver
    wx.showModal({
      title: `撤回 v${ver} 审核？`,
      content: '撤回后版本将退回「体验已验收」状态。',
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
    const isTp = Boolean(this.data.detail && this.data.detail.wechat_live && this.data.detail.wechat_live.third_party_authorized)
    wx.showModal({
      title: `全量发外网 v${ver}？`,
      content: isTp
        ? '将直调微信 /wxa/release 全量发外网，并同步更新小游戏端最新版本闸门。'
        : '将立即更新小游戏端最新版本号；若已在微信 MP 点发布，可紧接着确认闭环。',
      success: (m) => {
        if (!m.confirm) return
        this.runAction(
          '发布中…',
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
              confirmText: '确认MP已发',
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
})
