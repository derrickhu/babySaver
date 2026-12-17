const api = require('../../utils/api')
const { GAMES, findGame } = require('../../utils/games')
const diag = require('../../utils/diag')

const ROLE_LABELS = {
  qa: { text: '内部测试', tone: 'blue' },
  dev: { text: '研发策划', tone: 'purple' },
  partner: { text: '外部合作', tone: 'amber' },
}

const WECHAT_GAMES = GAMES.filter(function (g) {
  return Boolean(g.wechatAppId)
})

function fmtTester(t) {
  const rm = ROLE_LABELS[t.role] || ROLE_LABELS.qa
  let statusText = '待授权同步'
  let statusTone = 'amber'
  if (t.synced_count > 0 && t.synced_count === t.target_count) {
    statusText = '全游生效 (' + t.synced_count + ')'
    statusTone = 'green'
  } else if (t.synced_count > 0) {
    statusText = '已生效 ' + t.synced_count + '/' + t.target_count
    statusTone = 'blue'
  } else if (t.failed_count > 0 && t.pending_count === 0) {
    statusText = '同步失败 (' + t.failed_count + ')'
    statusTone = 'red'
  }
  const bindings = (t.bindings || []).map(function (b) {
    const tone = b.status === 'synced' ? 'green' : b.status === 'failed' ? 'red' : 'amber'
    const tag = b.status === 'synced' ? '生效' : b.status === 'failed' ? '失败' : '待授权'
    return Object.assign({}, b, { statusTone: tone, statusTag: tag })
  })
  return Object.assign({}, t, {
    roleText: rm.text,
    roleTone: rm.tone,
    statusText: statusText,
    statusTone: statusTone,
    scopeText:
      t.scope_mode === 'all'
        ? '全部 ' + t.target_count + ' 款游戏'
        : '自选 ' + t.target_count + ' 款游戏',
    bindings: bindings,
  })
}

Component({
  properties: {
    embedded: {
      type: Boolean,
      value: false,
    },
  },

  data: {
    moduleTab: 'gm',
    loading: true,
    busy: false,
    error: '',
    stats: {
      gmTotal: 0,
      unionCount: 0,
      openCount: 0,
      pendingCount: 0,
      testerCount: 0,
      authCount: 0,
      totalGames: WECHAT_GAMES.length,
    },
    unionAccounts: [],
    openAccounts: [],
    claimCodes: [],
    testers: [],
    expandedTesterId: 0,
    sheet: '',
    manualCode: '',
    manualLabel: '',
    addType: 'unionid',
    gameNames: GAMES.map(function (g) {
      return g.displayName
    }),
    gamePickerIdx: 0,
    addAccountId: '',
    addLabel: '',
    testerWechatId: '',
    testerLabel: '',
    testerRole: 'qa',
    testerScopeMode: 'all',
    selectableGames: WECHAT_GAMES.map(function (g) {
      return {
        gameKey: g.gameKey,
        displayName: g.displayName,
        checked: true,
      }
    }),
  },

  lifetimes: {
    attached() {
      this.load()
    },
    detached() {
      this.triggerEvent('sheettoggle', { open: false })
    },
  },

  methods: {
    switchModule(e) {
      const tab = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.t) || 'gm'
      this.setData({ moduleTab: tab })
    },

    openSheet(e) {
      const name = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.s) || ''
      this.setData({ sheet: name })
      this.triggerEvent('sheettoggle', { open: Boolean(name) })
    },

    closeSheet() {
      this.setData({ sheet: '' })
      this.triggerEvent('sheettoggle', { open: false })
    },

    noop() {},

    load() {
      const seq = (this._seq || 0) + 1
      this._seq = seq
      this.setData({ loading: true, error: '' })
      return Promise.all([
        api.get('/api/manage/gm/accounts', { game: 'all', include_global: '1' }),
        api.get('/api/manage/gm/claim-codes').catch(function () {
          return { ok: true, claim_codes: [] }
        }),
        api.get('/api/manage/testers').catch(function () {
          return { ok: true, testers: [], game_quotas: [], open_platform: null }
        }),
      ])
        .then((triple) => {
          if (seq !== this._seq) return
          const accRes = triple[0]
          const claimRes = triple[1]
          const testerRes = triple[2]

          const accounts = ((accRes && accRes.accounts) || []).map(function (a) {
            const g = a.game_key === '*' ? null : findGame(a.game_key)
            return Object.assign({}, a, {
              scopeText: a.game_key === '*' ? '全游戏通行 (*)' : (g && g.displayName) || a.game_key,
            })
          })
          const unionAccounts = accounts.filter(function (a) {
            return a.account_type === 'unionid'
          })
          const openAccounts = accounts.filter(function (a) {
            return a.account_type !== 'unionid'
          })

          const claimCodes = ((claimRes && claimRes.claim_codes) || []).map(function (c) {
            const g = findGame(c.game_key)
            return Object.assign({}, c, {
              gameName: (g && g.displayName) || c.game_key,
              deviceText: [c.device_model || c.device_brand || '真机', c.player_code ? '短码 ' + c.player_code : '']
                .filter(Boolean)
                .join(' · '),
            })
          })

          const testers = ((testerRes && testerRes.testers) || []).map(fmtTester)
          const openPlat = (testerRes && testerRes.open_platform) || {}
          const quotas = (testerRes && testerRes.game_quotas) || []

          const nextStats = {
            gmTotal: accounts.length,
            unionCount: unionAccounts.length,
            openCount: openAccounts.length,
            pendingCount: claimCodes.length,
            testerCount: testers.length,
            authCount: Number(openPlat.authorized_count || 0),
            totalGames: quotas.length || WECHAT_GAMES.length,
          }

          this.setData({
            loading: false,
            unionAccounts: unionAccounts,
            openAccounts: openAccounts,
            claimCodes: claimCodes,
            testers: testers,
            stats: nextStats,
          })
          this.triggerEvent('stats', {
            gmTotal: nextStats.gmTotal,
            pendingCount: nextStats.pendingCount,
            testerCount: nextStats.testerCount,
          })
          diag.log('manage-load-ok gm=' + accounts.length + ' testers=' + testers.length)
        })
        .catch((err) => {
          if (seq !== this._seq) return
          this.setData({ loading: false, error: (err && err.message) || '加载失败' })
        })
    },

    // ── GM Claim Codes ─────────────────────────────────────────────────────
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
        .post('/api/manage/gm/claim-codes/' + encodeURIComponent(clean) + '/approve', {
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
          this.triggerEvent('sheettoggle', { open: false })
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

    // ── Add / Manage GM ────────────────────────────────────────────────────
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
          this.triggerEvent('sheettoggle', { open: false })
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
        .post('/api/manage/gm/accounts/' + id, { enabled: enabled })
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
        content: '确认移除 ' + label + ' 的 GM 权限？',
        confirmColor: '#E11D48',
        success: (m) => {
          if (!m.confirm) return
          api
            .del('/api/manage/gm/accounts/' + id)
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
        .post('/api/manage/gm/accounts/' + id + '/convert-to-unionid', { replace_old: false })
        .then((res) => {
          wx.hideLoading()
          if (!res || res.ok === false) throw new Error((res && res.error) || '转换失败')
          if (res.converted && res.union_id) {
            wx.showModal({
              title: '已转全局 UnionID GM',
              content: res.hint || 'UnionID: ' + res.union_id,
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

    // ── Studio Experiencer Matrix (体验成员管理) ───────────────────────────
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
      const list = (this.data.selectableGames || []).map(function (g) {
        return g.gameKey === key ? Object.assign({}, g, { checked: !g.checked }) : g
      })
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
        .filter(function (g) {
          return g.checked
        })
        .map(function (g) {
          return g.gameKey
        })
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
          this.triggerEvent('sheettoggle', { open: false })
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
        .post('/api/manage/testers/' + id + '/sync', {})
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
        content: '确认移除「' + label + '」？已授权的小游戏会自动调用微信解绑该成员体验资格。',
        confirmColor: '#E11D48',
        success: (m) => {
          if (!m.confirm) return
          wx.showLoading({ title: '移出解绑中…', mask: true })
          api
            .del('/api/manage/testers/' + id)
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
  },
})
