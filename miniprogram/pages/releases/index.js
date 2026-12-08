const api = require('../../utils/api')
const auth = require('../../utils/auth')
const icons = require('../../utils/game-icon')
const { GAMES, findGame } = require('../../utils/games')
const diag = require('../../utils/diag')

const STAGE_LABEL = {
  trial_uploaded: { text: '体验待验收', tone: 'amber' },
  trial_verified: { text: '已验收可发', tone: 'blue' },
  audit_submitted: { text: '审核中', tone: 'blue' },
  audit_approved: { text: '过审待发外网', tone: 'purple' },
  gray_releasing: { text: '外网灰度中', tone: 'purple' },
  released: { text: '已发外网', tone: 'green' },
  rejected: { text: '已打回', tone: 'red' },
  rolled_back: { text: '已回滚', tone: 'muted' },
}

function stageLabel(stage, platform) {
  if (stage === 'audit_submitted') {
    return { text: platform === 'douyin' ? '抖音审核中' : '微信审核中', tone: 'blue' }
  }
  if (stage === 'trial_uploaded' && platform === 'douyin') {
    return { text: '测试待验收', tone: 'amber' }
  }
  return STAGE_LABEL[stage] || { text: stage || '—', tone: 'muted' }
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
  const ctrl = row.control || {}
  const local = findGame(row.game_key)
  const displayName = row.display_name || (local && local.displayName) || row.game_key
  const hasOnline = Boolean(wl.online_version || wl.last_rollback_version)
  let stageText = wl.online_version
    ? `外网 v${wl.online_version}`
    : wl.last_rollback_version
      ? '已上线'
      : '未发外网'
  let stageTone = wl.online_version ? 'green' : wl.last_rollback_version ? 'blue' : 'muted'

  if (ctrl.maintenance_mode) {
    stageText = '维护熔断中'
    stageTone = 'red'
  } else if (wl.audit_status) {
    stageText = wl.audit_status.status_label || '微信审核中'
    stageTone = wl.audit_status.status === 0 ? 'blue' : wl.audit_status.status === 1 ? 'red' : 'purple'
  } else if (rel) {
    const st = stageLabel(rel.stage, 'wechat')
    stageText = st.text
    stageTone = st.tone
  }

  const wxGrayPct = wl.gray_plan && wl.gray_plan.status === 1 ? Number(wl.gray_plan.gray_percentage || 0) : 0
  const expVer = wl.exp_version || (rel && rel.version) || ''
  const expStage = rel ? stageLabel(rel.stage, 'wechat').text : ''
  const expTime = shortDate((rel && rel.updated_at) || wl.exp_commit_time)

  let onlinePrimary = '未发外网'
  let onlineSub = '尚无外网版本'
  if (wl.online_version) {
    onlinePrimary = `v${wl.online_version}`
    onlineSub = shortDate(wl.online_commit_time) || '第三方直连同步'
  } else if (wl.last_rollback_version) {
    onlinePrimary = '已上线'
    onlineSub = `上一回滚版 v${wl.last_rollback_version}`
  }

  return {
    game_key: row.game_key,
    display_name: displayName,
    mark: String(displayName || '?').slice(0, 1),
    wechat_app_id: row.wechat_app_id || wl.app_id || (local && local.wechatAppId) || '',
    douyin_app_id: row.douyin_app_id || (local && local.douyinAppId) || '',
    icon: icons.displaySrc(row.game_key),
    hasOnline,
    hasTrial: Boolean(expVer),
    onlinePrimary,
    onlineSub,
    trialPrimary: expVer ? `v${expVer}` : '待自动上传',
    trialSub: expVer ? [expStage, expTime].filter(Boolean).join(' · ') : 'AI 上传后自动同步',
    experiencerCount: wl.experiencer_count,
    thirdPartyAuth: Boolean(wl.third_party_authorized),
    authBadgeText: wl.third_party_authorized ? '第三方直发' : '',
    testChannel: '',
    qrShortUrl: '',
    qrExpired: false,
    stageText,
    stageTone,
    wxGrayPct,
    controlGrayPct: Number(ctrl.gray_percent || 0),
    minVersion: ctrl.min_version || '',
    forceUpdate: Boolean(ctrl.force_update),
    maintenanceMode: Boolean(ctrl.maintenance_mode),
    pendingQa: Number(row.pending_qa_count || 0),
    readyRelease: Number(row.ready_to_release_count || 0),
  }
}

function mapDouyinRow(row) {
  const dl = row.douyin_live || {}
  const rel = row.latest_douyin_release || null
  const ctrl = row.control || {}
  const local = findGame(row.game_key)
  const displayName = row.display_name || (local && local.displayName) || row.game_key
  const douyinAppId = row.douyin_app_id || dl.app_id || (local && local.douyinAppId) || ''
  const hasOnline = Boolean(dl.online_version || (rel && rel.stage === 'released'))

  let stageText = dl.online_version
    ? `外网 v${dl.online_version}`
    : rel && rel.stage === 'released'
      ? `外网 v${rel.version}`
      : '待上传测试'
  let stageTone = hasOnline ? 'green' : 'muted'

  if (ctrl.maintenance_mode) {
    stageText = '维护熔断中'
    stageTone = 'red'
  } else if (dl.audit_status) {
    stageText = dl.audit_status.status_label || '抖音审核中'
    stageTone = dl.audit_status.status === 0 ? 'blue' : dl.audit_status.status === 1 ? 'red' : 'purple'
  } else if (rel) {
    const st = stageLabel(rel.stage, 'douyin')
    stageText = st.text
    stageTone = st.tone
  }

  const expVer = dl.exp_version || (rel && rel.version) || ''
  const expChannel = dl.exp_channel || (rel && rel.test_channel) || ''
  const expStage = rel ? stageLabel(rel.stage, 'douyin').text : ''
  const expTime = shortDate((rel && rel.updated_at) || dl.exp_commit_time)
  const qrShortUrl = dl.exp_qr_short_url || (rel && rel.qr_short_url) || ''
  const qrExpireAt = dl.exp_qr_expire_at || (rel && rel.qr_expire_at) || null
  const qrExpired = Boolean(qrExpireAt && Number(qrExpireAt) < Date.now())

  let onlinePrimary = '未发外网'
  let onlineSub = dl.third_party_authorized ? '尚无外网版本' : '待服务商授权拉取'
  if (dl.online_version) {
    onlinePrimary = `v${dl.online_version}`
    onlineSub = shortDate(dl.online_commit_time) || '服务商直连同步'
  } else if (rel && rel.stage === 'released') {
    onlinePrimary = `v${rel.version}`
    onlineSub = shortDate(rel.released_at) || '台账已发布'
  }

  return {
    game_key: row.game_key,
    display_name: displayName,
    mark: String(displayName || '?').slice(0, 1),
    wechat_app_id: row.wechat_app_id || '',
    douyin_app_id: douyinAppId,
    icon: icons.displaySrc(row.game_key),
    hasOnline,
    hasTrial: Boolean(expVer),
    onlinePrimary,
    onlineSub,
    trialPrimary: expVer ? `v${expVer}` : '待自动上传',
    trialSub: expVer
      ? [expChannel ? `通道${expChannel}` : '', expStage, expTime].filter(Boolean).join(' · ')
      : 'CLI 上传后自动回传码',
    experiencerCount: null,
    thirdPartyAuth: Boolean(dl.third_party_authorized),
    authBadgeText: dl.third_party_authorized ? '服务商直发' : dl.configured ? '直连+CLI' : '',
    testChannel: expChannel,
    qrShortUrl,
    qrExpired,
    stageText,
    stageTone,
    wxGrayPct: 0,
    controlGrayPct: Number(ctrl.gray_percent || 0),
    minVersion: ctrl.min_version || '',
    forceUpdate: Boolean(ctrl.force_update),
    maintenanceMode: Boolean(ctrl.maintenance_mode),
    pendingQa: Number(row.douyin_pending_qa_count || 0),
    readyRelease: Number(row.douyin_ready_to_release_count || 0),
  }
}

Page({
  data: {
    platform: 'wechat',
    loading: true,
    refreshing: false,
    error: '',
    filter: 'all',
    keyword: '',
    rawGames: [],
    openPlatform: {},
    douyinOpenPlatform: {},
    runnerStatus: {
      online: false,
      wechatOnline: false,
      douyinOnline: false,
      activeHostCount: 0,
      hostName: '',
    },
    runnerActiveForPlatform: false,
    douyinCount: 0,
    douyinPendingTotal: 0,
    items: [],
    skelItems: [1, 2, 3, 4],
    filteredItems: [],
    stats: {
      total: 15,
      onlineCount: 0,
      trialCount: 0,
      pendingQa: 0,
      authCount: 0,
      maintCount: 0,
    },
    qrModal: {
      visible: false,
      loading: false,
      gameName: '',
      platform: 'douyin',
      trialUrl: '',
      releaseUrl: '',
      shortUrl: '',
      version: '',
      testChannel: '',
      expireText: '',
      expired: false,
      error: '',
    },
    wxOpenModal: {
      visible: false,
      busy: false,
      editing: false,
      ticketTimeText: '',
      lastCbText: '',
      lastCbError: '',
      triggerMsg: '',
      triggerIp: '',
      pcAuthUrl: '',
      mobileAuthUrl: '',
      editToken: '',
      editAesKey: '',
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

  applyFilter(items, filter, keyword) {
    const kw = String(keyword || '').trim().toLowerCase()
    return (items || []).filter((x) => {
      if (filter === 'trial' && !x.hasTrial) return false
      if (filter === 'pending_qa' && !(x.pendingQa > 0)) return false
      if (filter === 'online' && !x.hasOnline) return false
      if (filter === 'maint' && !x.maintenanceMode) return false
      if (kw) {
        const hitName = String(x.display_name || '').toLowerCase().indexOf(kw) >= 0
        const hitKey = String(x.game_key || '').toLowerCase().indexOf(kw) >= 0
        const hitId = String(x.douyin_app_id || x.wechat_app_id || '').toLowerCase().indexOf(kw) >= 0
        if (!hitName && !hitKey && !hitId) return false
      }
      return true
    })
  },

  rebuildView(platform, rawGames, openPlatform, douyinOpenPlatform, runnerStatus, filter, keyword) {
    const isDy = platform === 'douyin'
    const rs = runnerStatus || {}
    const runnerActiveForPlatform = Boolean(isDy ? rs.douyin_online || rs.douyinOnline : rs.wechat_online || rs.wechatOnline)
    const dyRaw = (rawGames || []).filter((r) => Boolean(r.douyin_app_id || r.latest_douyin_release))
    const items = (isDy ? dyRaw.map(mapDouyinRow) : (rawGames || []).map(mapWechatRow)).map((item) => {
      if (!item.thirdPartyAuth && runnerActiveForPlatform) {
        return Object.assign({}, item, { authBadgeText: '执行器直发' })
      }
      return item
    })
    const op = openPlatform || {}
    const authCount = isDy
      ? Number((douyinOpenPlatform && douyinOpenPlatform.authorized_count) || 0)
      : Number(op.authorized_count || 0)

    const stats = {
      total: items.length,
      onlineCount: items.filter((x) => x.hasOnline).length,
      trialCount: items.filter((x) => x.hasTrial).length,
      pendingQa: items.reduce((s, x) => s + x.pendingQa, 0),
      authCount,
      maintCount: items.filter((x) => x.maintenanceMode).length,
    }
    const douyinPendingTotal = (rawGames || []).reduce(
      (s, r) => s + Number(r.douyin_pending_qa_count || 0),
      0,
    )
    const firstHost = (rs.runners && rs.runners[0]) || null

    this.setData({
      platform,
      loading: false,
      refreshing: false,
      rawGames,
      openPlatform: op,
      douyinOpenPlatform: douyinOpenPlatform || {},
      runnerStatus: {
        online: Boolean(rs.online),
        wechatOnline: Boolean(rs.wechat_online || rs.wechatOnline),
        douyinOnline: Boolean(rs.douyin_online || rs.douyinOnline),
        activeHostCount: Number(rs.runner_count || rs.activeHostCount || 0),
        hostName: (firstHost && (firstHost.hostname || firstHost.runner_id)) || rs.hostName || '',
      },
      runnerActiveForPlatform,
      douyinCount: dyRaw.length,
      douyinPendingTotal,
      items,
      stats,
      filteredItems: this.applyFilter(items, filter, keyword),
      'wxOpenModal.ticketTimeText': op.ticket_updated_at ? shortDate(op.ticket_updated_at) : '',
      'wxOpenModal.lastCbText': op.last_callback_at
        ? `${shortDate(op.last_callback_at)} · ${op.last_callback_info_type || '-'}`
        : '',
      'wxOpenModal.lastCbError': op.last_callback_error || '',
      'wxOpenModal.editToken': op.token || '',
      'wxOpenModal.editAesKey': op.encoding_aes_key || '',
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
          res.open_platform || {},
          res.douyin_open_platform || {},
          res.runner_status || {},
          this.data.filter,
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
    this.rebuildView(
      next,
      this.data.rawGames,
      this.data.openPlatform,
      this.data.douyinOpenPlatform,
      this.data.runnerStatus,
      'all',
      this.data.keyword,
    )
    this.setData({ filter: 'all' })
  },

  onRefreshWechat() {
    if (this.data.refreshing) return
    this.load(true)
  },

  onSearch(e) {
    const keyword = e.detail.value || ''
    this.setData({
      keyword,
      filteredItems: this.applyFilter(this.data.items, this.data.filter, keyword),
    })
  },

  clearSearch() {
    this.setData({
      keyword: '',
      filteredItems: this.applyFilter(this.data.items, this.data.filter, ''),
    })
  },

  onFilter(event) {
    const filter = event.currentTarget.dataset.f || 'all'
    this.setData({
      filter,
      filteredItems: this.applyFilter(this.data.items, filter, this.data.keyword),
    })
  },

  openWxPlatformSheet() {
    if (this.data.platform !== 'wechat') return
    this.setData({
      'wxOpenModal.visible': true,
      'wxOpenModal.triggerMsg': '',
      'wxOpenModal.triggerIp': '',
    })
  },

  closeWxPlatformSheet() {
    this.setData({ 'wxOpenModal.visible': false })
  },

  toggleWxOpenEdit() {
    this.setData({ 'wxOpenModal.editing': !this.data.wxOpenModal.editing })
  },

  onWxOpenInput(e) {
    const field = e.currentTarget.dataset.k
    if (!field) return
    const patch = {}
    patch[`wxOpenModal.${field}`] = e.detail.value || ''
    this.setData(patch)
  },

  saveWxOpenConfig() {
    if (this.data.wxOpenModal.busy) return
    this.setData({ 'wxOpenModal.busy': true })
    wx.showLoading({ title: '保存配置中…', mask: true })
    api
      .post('/api/manage/releases/open-platform/config', {
        token: String(this.data.wxOpenModal.editToken || '').trim(),
        encoding_aes_key: String(this.data.wxOpenModal.editAesKey || '').trim(),
      })
      .then((res) => {
        wx.hideLoading()
        if (!res || res.ok === false) throw new Error((res && res.error) || '保存失败')
        wx.showToast({ title: '配置已秒级生效', icon: 'success' })
        this.setData({ 'wxOpenModal.editing': false })
        this.load(false)
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({
          title: '保存失败',
          content: (err && err.message) || '请检查 43 位加解密 Key 格式',
          showCancel: false,
        })
      })
      .finally(() => {
        this.setData({ 'wxOpenModal.busy': false })
      })
  },

  triggerWxTicket() {
    if (this.data.wxOpenModal.busy) return
    this.setData({ 'wxOpenModal.busy': true, 'wxOpenModal.triggerMsg': '', 'wxOpenModal.triggerIp': '' })
    wx.showLoading({ title: '触发微信推 Ticket…', mask: true })
    api
      .post('/api/manage/releases/open-platform/trigger-ticket', {})
      .then((res) => {
        wx.hideLoading()
        this.setData({
          'wxOpenModal.triggerMsg': (res && res.message) || '请求完成',
          'wxOpenModal.triggerIp': (res && res.request_ip) || '',
        })
        if (res && res.ok) {
          wx.showToast({ title: '已触发推送', icon: 'success' })
          setTimeout(() => this.load(false), 3500)
        }
      })
      .catch((err) => {
        wx.hideLoading()
        this.setData({
          'wxOpenModal.triggerMsg': (err && err.message) || '触发失败',
        })
      })
      .finally(() => {
        this.setData({ 'wxOpenModal.busy': false })
      })
  },

  generateWxAuthUrl(event) {
    const mode = (event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.mode) || 'mobile'
    if (this.data.wxOpenModal.busy) return
    this.setData({ 'wxOpenModal.busy': true })
    wx.showLoading({ title: '生成授权链接…', mask: true })
    api
      .post('/api/manage/releases/open-platform/auth-url', {})
      .then((res) => {
        wx.hideLoading()
        if (!res || !res.ok) throw new Error((res && res.error) || '生成失败')
        const target = mode === 'pc' ? res.pc_auth_url : res.mobile_auth_url
        this.setData({
          'wxOpenModal.pcAuthUrl': res.pc_auth_url || '',
          'wxOpenModal.mobileAuthUrl': res.mobile_auth_url || '',
        })
        if (target) {
          wx.setClipboardData({
            data: target,
            success: () => {
              wx.showModal({
                title: mode === 'pc' ? '已复制 PC 扫码授权链接' : '已复制微信内授权链接',
                content:
                  mode === 'pc'
                    ? '请在电脑浏览器粘贴打开，用小游戏管理员微信扫码授权（10 分钟内有效）。'
                    : '直接粘贴发给微信「文件传输助手」并点开，选择要授权的小游戏点确认即可完成授权！',
                showCancel: false,
              })
            },
          })
        }
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({
          title: '暂未获取到 Ticket',
          content: (err && err.message) || '请先点击上方「立即触发微信推 Ticket」并确认开放平台开发资料已保存。',
          showCancel: false,
        })
      })
      .finally(() => {
        this.setData({ 'wxOpenModal.busy': false })
      })
  },

  copyTextData(event) {
    const val = event.currentTarget.dataset.val || ''
    const label = event.currentTarget.dataset.label || '内容'
    if (!val) {
      wx.showToast({ title: `暂无${label}`, icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: String(val),
      success: () => wx.showToast({ title: `已复制${label}`, icon: 'success' }),
    })
  },

  copyAllWechatAppIds() {
    const ids = (GAMES || []).map((g) => g.wechatAppId).filter(Boolean).join(';')
    wx.setClipboardData({
      data: ids,
      success: () => wx.showToast({ title: '已复制全部小游戏 AppID', icon: 'success' }),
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
        platform: 'douyin',
        trialUrl: '',
        releaseUrl: '',
        shortUrl: '',
        version: '',
        testChannel: '',
        expireText: '',
        expired: false,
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
      const expireAt = trial && trial.expire_at ? Number(trial.expire_at) : null
      this.setData({
        'qrModal.loading': false,
        'qrModal.trialUrl': (trial && trial.ok && trial.data_url) || '',
        'qrModal.releaseUrl': (rel && rel.ok && rel.data_url) || '',
        'qrModal.shortUrl': (trial && trial.short_url) || '',
        'qrModal.version': (trial && trial.version) || '',
        'qrModal.testChannel': (trial && trial.test_channel) || '',
        'qrModal.expireText': expireAt ? shortDate(expireAt) : '',
        'qrModal.expired': Boolean(expireAt && expireAt < Date.now()),
        'qrModal.error':
          !(trial && trial.ok) && !(rel && rel.ok)
            ? '暂无抖音测试码与正式码（请先执行 release_minigame.mjs --platform dy 上传）'
            : '',
      })
    })
  },

  closeQrModal() {
    this.setData({ 'qrModal.visible': false })
  },

  noop() {},

  copyShortUrl(event) {
    const url = (event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.url) || this.data.qrModal.shortUrl
    if (!url) {
      wx.showToast({ title: '暂无测试短链，请点击测试码查看', icon: 'none' })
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
    const fs = wx.getFileSystemManager()
    fs.writeFile({
      filePath,
      data: base64Body,
      encoding: 'base64',
      success: () => {
        wx.previewImage({ urls: [filePath], current: filePath })
      },
      fail: () => {
        wx.showToast({ title: '图片生成失败，请直接长按识别', icon: 'none' })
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
