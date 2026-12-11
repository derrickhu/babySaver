const api = require('../../utils/api')
const auth = require('../../utils/auth')
const { GAMES, findGame } = require('../../utils/games')
const diag = require('../../utils/diag')

const ROLE_LABELS = {
  qa: { text: '内部测试', tone: 'blue' },
  dev: { text: '研发策划', tone: 'purple' },
  partner: { text: '外部合作', tone: 'amber' },
}

const WECHAT_GAMES = GAMES.filter((g) => Boolean(g.wechatAppId))

function fmtTester(t) {
  const rm = ROLE_LABELS[t.role] || ROLE_LABELS.qa
  let statusText = '待授权同步'
  let statusTone = 'amber'
  if (t.synced_count > 0 && t.synced_count === t.target_count) {
    statusText = `全游生效 (${t.synced_count})`
    statusTone = 'green'
  } else if (t.synced_count > 0) {
    statusText = `已生效 ${t.synced_count}/${t.target_count}`
    statusTone = 'blue'
  } else if (t.failed_count > 0 && t.pending_count === 0) {
    statusText = `同步失败 (${t.failed_count})`
    statusTone = 'red'
  }
  const bindings = (t.bindings || []).map((b) => {
    const tone = b.status === 'synced' ? 'green' : b.status === 'failed' ? 'red' : 'amber'
    const tag = b.status === 'synced' ? '生效' : b.status === 'failed' ? '失败' : '待授权'
    return Object.assign({}, b, { statusTone: tone, statusTag: tag })
  })
  return Object.assign({}, t, {
    roleText: rm.text,
    roleTone: rm.tone,
    statusText,
    statusTone,
    scopeText: t.scope_mode === 'all' ? `全部 ${t.target_count} 款游戏` : `自选 ${t.target_count} 款游戏`,
    bindings,
  })
}

Page({
  data: {
    moduleTab: 'gm',
    loading: true,
    busy: false,
    error: '',
    // Stats
    stats: {
      gmTotal: 0,
      unionCount: 0,
      openCount: 0,
      pendingCount: 0,
      testerCount: 0,
      authCount: 0,
      totalGames: WECHAT_GAMES.length,
    },
    feedbackStats: {
      valuable: 0,
      p0: 0,
      total: 0,
    },
    // GM data
    unionAccounts: [],
    openAccounts: [],
    claimCodes: [],
    // Tester data
    testers: [],
    expandedTesterId: 0,
    // Modals: '' | 'claim' | 'addGm' | 'addTester'
    sheet: '',
    // Claim modal state
    manualCode: '',
    manualLabel: '',
    // Add GM modal state
    addType: 'unionid',
    gameNames: GAMES.map((g) => g.displayName),
    gamePickerIdx: 0,
    addAccountId: '',
    addLabel: '',
    // Add Tester modal state
    testerWechatId: '',
    testerLabel: '',
    testerRole: 'qa',
    testerScopeMode: 'all',
    selectableGames: WECHAT_GAMES.map((g) => ({
      gameKey: g.gameKey,
      displayName: g.displayName,
      checked: true,
    })),
  },

  onShow() {
    diag.log('manage-onShow')
    auth.selectTab(this, 3)
    this.load()
  },

  onHide() {
    auth.setTabHidden(this, false)
  },

  onReady() {
    diag.log('manage-onReady')
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  switchModule(e) {
    const tab = e.currentTarget.dataset.t || 'gm'
    this.setData({ moduleTab: tab })
  },

  openFeedback() {
    wx.navigateTo({ url: '/pages/feedback/index' })
  },

  openSheet(e) {
    const name = e.currentTarget.dataset.s || ''
    this.setData({ sheet: name })
    auth.setTabHidden(this, Boolean(name))
  },

  closeSheet() {
    this.setData({ sheet: '' })
    auth.setTabHidden(this, false)
  },

  noop() {},

  load() {
    this.setData({ loading: true, error: '' })
    return Promise.all([
      api.get('/api/manage/gm/accounts', { game: 'all', include_global: '1' }),
      api.get('/api/manage/gm/claim-codes').catch(() => ({ ok: true, claim_codes: [] })),
      api.get('/api/manage/testers').catch(() => ({ ok: true, testers: [], game_quotas: [], open_platform: null })),
      api.get('/api/manage/feedback/overview').catch(() => ({ ok: false })),
    ])
      .then((triple) => {
        const accRes = triple[0]
        const claimRes = triple[1]
        const testerRes = triple[2]
        const fbRes = triple[3] || {}
        const fbSum = fbRes.summary || {}

        const accounts = ((accRes && accRes.accounts) || []).map((a) => {
          const g = a.game_key === '*' ? null : findGame(a.game_key)
          return Object.assign({}, a, {
            scopeText: a.game_key === '*' ? '全游戏通行 (*)' : (g && g.displayName) || a.game_key,
          })
        })
        const unionAccounts = accounts.filter((a) => a.account_type === 'unionid')
        const openAccounts = accounts.filter((a) => a.account_type !== 'unionid')

        const claimCodes = ((claimRes && claimRes.claim_codes) || []).map((c) => {
          const g = findGame(c.game_key)
          return Object.assign({}, c, {
            gameName: (g && g.displayName) || c.game_key,
            deviceText: [c.device_model || c.device_brand || '真机', c.player_code ? `短码 ${c.player_code}` : '']
              .filter(Boolean)
              .join(' · '),
          })
        })

        const testers = ((testerRes && testerRes.testers) || []).map(fmtTester)
        const openPlat = (testerRes && testerRes.open_platform) || {}
        const quotas = (testerRes && testerRes.game_quotas) || []

        this.setData({
          loading: false,
          unionAccounts,
          openAccounts,
          claimCodes,
          testers,
          stats: {
            gmTotal: accounts.length,
            unionCount: unionAccounts.length,
            openCount: openAccounts.length,
            pendingCount: claimCodes.length,
            testerCount: testers.length,
            authCount: Number(openPlat.authorized_count || 0),
            totalGames: quotas.length || WECHAT_GAMES.length,
          },
          feedbackStats: {
            valuable: Number(fbSum.valuable_count || 0),
            p0: Number(fbSum.p0_bug_count || 0),
            total: Number(fbSum.player_items || 0),
          },
        })
        diag.log(`manage-load-ok gm=${accounts.length} testers=${testers.length}`)
      })
      .catch((err) => {
        this.setData({ loading: false, error: (err && err.message) || '加载失败' })
      })
  },

  // ── GM Claim Codes ───────────────────────────────────────────────────────
  onManualCode(e) {
    this.setData({ manualCode: e.detail.value })
  },

  onManualLabel(e) {
    this.setData({ manualLabel: e.detail.value })
  },

  approveCode(code, mode, label) {
    const clean = String(code || '').trim()
    if (!clean) {
      wx.showToast({ title: '请输入 6 位认领码', icon: 'none' })
      return
    }
    wx.showLoading({ title: '审批中…', mask: true })
    api
      .post(`/api/manage/gm/claim-codes/${encodeURIComponent(clean)}/approve`, {
        target_mode: mode,
        label: label || undefined,
        role: 'admin',
        permissions: ['*'],
      })
      .then((res) => {
        wx.hideLoading()
        if (!res || res.ok === false) throw new Error((res && res.error) || '认领失败')
        wx.showToast({
          title: mode === 'unionid_global' ? '已授全局 UnionID GM' : '已授本游 GM',
          icon: 'success',
        })
        this.setData({ manualCode: '', manualLabel: '', sheet: '' })
        auth.setTabHidden(this, false)
        this.load()
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({ title: '认领失败', content: (err && err.message) || '请重试', showCancel: false })
      })
  },

  approveManualUnion() {
    this.approveCode(this.data.manualCode, 'unionid_global', this.data.manualLabel)
  },

  approveManualOpen() {
    this.approveCode(this.data.manualCode, 'game_openid', this.data.manualLabel)
  },

  approveItem(e) {
    this.approveCode(e.currentTarget.dataset.code, e.currentTarget.dataset.mode, '')
  },

  // ── Add / Manage GM ──────────────────────────────────────────────────────
  onAddType(e) {
    this.setData({ addType: e.currentTarget.dataset.t || 'unionid' })
  },

  onGamePick(e) {
    this.setData({ gamePickerIdx: Number(e.detail.value || 0) })
  },

  onAddAccountId(e) {
    this.setData({ addAccountId: e.detail.value })
  },

  onAddLabel(e) {
    this.setData({ addLabel: e.detail.value })
  },

  submitAddGm() {
    const accountId = String(this.data.addAccountId || '').trim()
    if (!accountId) {
      wx.showToast({ title: '请粘贴 UnionID 或 OpenID', icon: 'none' })
      return
    }
    const isUnion = this.data.addType === 'unionid'
    const game = GAMES[this.data.gamePickerIdx] || GAMES[0]
    this.setData({ busy: true })
    api
      .post('/api/manage/gm/accounts', {
        game_key: isUnion ? '*' : game.gameKey,
        platform: isUnion ? 'wechat' : '*',
        account_type: isUnion ? 'unionid' : 'openid',
        account_id: accountId,
        label: String(this.data.addLabel || '').trim(),
        role: 'admin',
        permissions: ['*'],
        enabled: true,
      })
      .then((res) => {
        if (!res || res.ok === false) throw new Error((res && res.error) || '保存失败')
        wx.showToast({ title: 'GM 已生效', icon: 'success' })
        this.setData({ addAccountId: '', addLabel: '', sheet: '' })
        auth.setTabHidden(this, false)
        this.load()
      })
      .catch((err) => {
        wx.showModal({ title: '保存失败', content: (err && err.message) || '请重试', showCancel: false })
      })
      .finally(() => this.setData({ busy: false }))
  },

  toggleAccount(e) {
    const id = e.currentTarget.dataset.id
    const enabled = Boolean(e.detail.value)
    api
      .post(`/api/manage/gm/accounts/${id}`, { enabled })
      .then(() => {
        wx.showToast({ title: enabled ? '已启用' : '已停用', icon: 'none' })
        this.load()
      })
      .catch((err) => {
        wx.showToast({ title: (err && err.message) || '切换失败', icon: 'none' })
        this.load()
      })
  },

  deleteAccount(e) {
    const id = e.currentTarget.dataset.id
    const label = e.currentTarget.dataset.label
    wx.showModal({
      title: '删除 GM 账号？',
      content: `确认移除 ${label} 的 GM 权限？`,
      confirmColor: '#E11D48',
      success: (m) => {
        if (!m.confirm) return
        api
          .del(`/api/manage/gm/accounts/${id}`)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch((err) => {
            wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' })
          })
      },
    })
  },

  copyId(e) {
    const text = e.currentTarget.dataset.text
    if (!text) return
    wx.setClipboardData({ data: text })
  },

  convertToUnionId(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.showLoading({ title: '反查转换中…', mask: true })
    api
      .post(`/api/manage/gm/accounts/${id}/convert-to-unionid`, { replace_old: false })
      .then((res) => {
        wx.hideLoading()
        if (!res || res.ok === false) throw new Error((res && res.error) || '转换失败')
        if (res.converted && res.union_id) {
          wx.showModal({
            title: '已转全局 UnionID GM',
            content: res.hint || `UnionID: ${res.union_id}`,
            confirmText: '复制UnionID',
            cancelText: '知道了',
            success: (m) => {
              if (m.confirm) wx.setClipboardData({ data: res.union_id })
            },
          })
          this.load()
        } else {
          wx.showModal({
            title: '尚未上报 UnionID',
            content: res.hint || '请用该手机重进新版体验服（或设置页连点版本号 5 次）后重试。',
            showCancel: false,
          })
        }
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({ title: '转换失败', content: (err && err.message) || '请重试', showCancel: false })
      })
  },

  // ── Studio Experiencer Matrix (体验成员管理) ─────────────────────────────
  toggleExpandTester(e) {
    const id = Number(e.currentTarget.dataset.id || 0)
    this.setData({ expandedTesterId: this.data.expandedTesterId === id ? 0 : id })
  },

  onTesterWechatId(e) {
    this.setData({ testerWechatId: e.detail.value })
  },

  onTesterLabel(e) {
    this.setData({ testerLabel: e.detail.value })
  },

  onTesterRole(e) {
    this.setData({ testerRole: e.currentTarget.dataset.r || 'qa' })
  },

  onTesterScope(e) {
    this.setData({ testerScopeMode: e.currentTarget.dataset.m || 'all' })
  },

  toggleSelectGame(e) {
    const key = e.currentTarget.dataset.key
    const list = (this.data.selectableGames || []).map((g) => (
      g.gameKey === key ? Object.assign({}, g, { checked: !g.checked }) : g
    ))
    this.setData({ selectableGames: list })
  },

  submitAddTester() {
    const wechatId = String(this.data.testerWechatId || '').trim()
    if (!wechatId) {
      wx.showToast({ title: '请填写对方微信号', icon: 'none' })
      return
    }
    const mode = this.data.testerScopeMode || 'all'
    const selectedKeys = (this.data.selectableGames || [])
      .filter((g) => g.checked)
      .map((g) => g.gameKey)
    if (mode === 'selected' && !selectedKeys.length) {
      wx.showToast({ title: '请至少选择 1 款游戏', icon: 'none' })
      return
    }
    this.setData({ busy: true })
    wx.showLoading({ title: '保存并同步中…', mask: true })
    api
      .post('/api/manage/testers', {
        wechat_id: wechatId,
        label: String(this.data.testerLabel || '').trim(),
        role: this.data.testerRole || 'qa',
        scope_mode: mode,
        game_keys: mode === 'selected' ? selectedKeys : undefined,
      })
      .then((res) => {
        wx.hideLoading()
        if (!res || res.ok === false) throw new Error((res && res.error) || '保存失败')
        wx.showModal({
          title: '体验成员已保存',
          content: res.message || '已同步到工作室体验成员名单',
          showCancel: false,
        })
        this.setData({ testerWechatId: '', testerLabel: '', sheet: '', moduleTab: 'testers' })
        auth.setTabHidden(this, false)
        this.load()
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({ title: '添加失败', content: (err && err.message) || '请重试', showCancel: false })
      })
      .finally(() => this.setData({ busy: false }))
  },

  syncOneTester(e) {
    const id = Number(e.currentTarget.dataset.id || 0)
    if (!id) return
    wx.showLoading({ title: '同步微信中…', mask: true })
    api
      .post(`/api/manage/testers/${id}/sync`, {})
      .then((res) => {
        wx.hideLoading()
        if (!res || res.ok === false) throw new Error((res && res.error) || '同步失败')
        wx.showModal({ title: '同步结果', content: res.message || '同步完成', showCancel: false })
        this.load()
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({ title: '同步失败', content: (err && err.message) || '请重试', showCancel: false })
      })
  },

  syncAllTesters() {
    wx.showLoading({ title: '全游同步中…', mask: true })
    api
      .post('/api/manage/testers/sync-all', {})
      .then((res) => {
        wx.hideLoading()
        if (!res || res.ok === false) throw new Error((res && res.error) || '全游同步失败')
        wx.showModal({ title: '全游同步结果', content: res.message || '同步完成', showCancel: false })
        this.load()
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({ title: '同步失败', content: (err && err.message) || '请重试', showCancel: false })
      })
  },

  deleteTester(e) {
    const id = Number(e.currentTarget.dataset.id || 0)
    const label = e.currentTarget.dataset.label || ''
    if (!id) return
    wx.showModal({
      title: '全游移出体验成员？',
      content: `确认移除「${label}」？已授权的小游戏会自动调用微信解绑该成员体验资格。`,
      confirmColor: '#E11D48',
      success: (m) => {
        if (!m.confirm) return
        wx.showLoading({ title: '移出解绑中…', mask: true })
        api
          .del(`/api/manage/testers/${id}`)
          .then((res) => {
            wx.hideLoading()
            if (!res || res.ok === false) throw new Error((res && res.error) || '移出失败')
            wx.showToast({ title: '已全游移出', icon: 'success' })
            this.load()
          })
          .catch((err) => {
            wx.hideLoading()
            wx.showModal({ title: '移出失败', content: (err && err.message) || '请重试', showCancel: false })
          })
      },
    })
  },
})
