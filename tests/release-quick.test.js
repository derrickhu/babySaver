const test = require('node:test')
const assert = require('node:assert/strict')
const { resolvePlatformReleaseState, buildJobModalState } = require('../miniprogram/utils/release-quick')

test('active_audit_release preserves in-audit state even when newer trial builds exist (petTower case)', () => {
  const row = {
    game_key: 'petTower',
    display_name: '灵宠消消塔',
    wechat_live: { online_version: '2.21.0', exp_version: '2.26.0' },
    latest_release: {
      id: 98,
      version: '2.26.0',
      stage: 'trial_uploaded',
      description: 'dev fix',
      updated_at: Date.now() - 10 * 60000,
    },
    active_audit_release: {
      id: 94,
      version: '2.23.0',
      stage: 'audit_submitted',
      description: 'audit build',
      updated_at: Date.now() - 50 * 60000,
    },
    douyin_live: {},
    latest_douyin_release: null,
    active_douyin_audit_release: null,
  }
  const st = resolvePlatformReleaseState(row, 'wechat')
  assert.equal(st.isInAudit, true)
  assert.equal(st.isReadyPublish, false)
  assert.equal(st.canQuickSubmit, false)
  assert.equal(st.auditVersion, '2.23.0')
  assert.equal(st.latestVersion, '2.26.0')
  assert.equal(st.hasNewerTrial, true)
  assert.equal(st.activeReleaseId, 94)
  assert.ok(st.elapsedText.length > 0)
})

test('trial_uploaded without active audit exposes canQuickSubmit and submitReleaseId', () => {
  const row = {
    game_key: 'biehuang',
    display_name: '宋江别慌张',
    wechat_live: { online_version: '1.9.0', exp_version: '1.10.0' },
    latest_release: {
      id: 120,
      version: '1.10.0',
      stage: 'trial_uploaded',
      description: 'polish',
      updated_at: Date.now() - 120000,
    },
    active_audit_release: null,
  }
  const st = resolvePlatformReleaseState(row, 'wechat')
  assert.equal(st.isInAudit, false)
  assert.equal(st.canQuickSubmit, true)
  assert.equal(st.submitReleaseId, 120)
  assert.equal(st.submitVersion, '1.10.0')
})

test('buildJobModalState maps awaiting_scan and succeeded jobs cleanly', () => {
  const scanning = buildJobModalState(
    {
      id: 10,
      game_key: 'biehuang',
      display_name: '宋江别慌张',
      action: 'submit_audit',
      platform: 'wechat',
      version: '1.10.0',
      status: 'awaiting_scan',
      step_text: '请管理员微信扫码确认',
      qr_image_data_url: 'data:image/png;base64,abc',
    },
    true,
  )
  assert.equal(scanning.visible, true)
  assert.equal(scanning.statusTone, 'amber')
  assert.equal(scanning.finished, false)
  assert.equal(scanning.qrDataUrl, 'data:image/png;base64,abc')

  const done = buildJobModalState({ id: 10, action: 'submit_audit', status: 'succeeded' }, true)
  assert.equal(done.finished, true)
  assert.equal(done.statusTone, 'green')
})

test('home page surfaces 1-tap mark-approved and mark-released controls for WeChat audit/ready games', () => {
  const path = require('node:path')
  let captured = null
  const sheetCalls = []
  const prevPage = global.Page
  const prevWx = global.wx
  global.Page = (cfg) => {
    captured = cfg
  }
  global.wx = {
    getStorageSync: () => '',
    setStorageSync: () => {},
    vibrateShort: () => {},
    showActionSheet: (opts) => sheetCalls.push(opts),
    showModal: () => {},
    showShareMenu: () => {},
    navigateTo: () => {},
    switchTab: () => {},
    stopPullDownRefresh: () => {},
  }
  const homePath = path.resolve(__dirname, '../miniprogram/pages/home/index.js')
  try {
    delete require.cache[homePath]
    require(homePath)

    const inst = Object.create(captured)
    inst.data = JSON.parse(JSON.stringify(captured.data))
    inst.setData = function (patch) {
      Object.assign(this.data, patch)
    }
    inst.selectComponent = () => ({ executeAction: () => {} })

    inst.applyReleaseOverview([
      {
        game_key: 'petTower',
        display_name: '灵宠消消塔',
        wechat_live: { online_version: '2.21.0' },
        active_audit_release: { id: 94, version: '2.23.0', stage: 'audit_submitted', updated_at: Date.now() - 3600000 },
        latest_release: { id: 117, version: '2.30.0', stage: 'trial_uploaded', updated_at: Date.now() },
      },
      {
        game_key: 'biehuang',
        display_name: '宋江别慌张',
        wechat_live: { online_version: '1.0.11' },
        active_audit_release: { id: 105, version: '1.0.13', stage: 'audit_approved', updated_at: Date.now() - 600000 },
        latest_release: { id: 109, version: '1.1.0', stage: 'trial_uploaded', updated_at: Date.now() },
      },
    ])

    assert.equal(inst.data.hasReadyPublishAlert, true)
    assert.equal(inst.data.releaseAlerts.length, 2)
    // Ready-to-publish sorted first in green
    assert.equal(inst.data.releaseAlerts[0].gameKey, 'biehuang')
    assert.equal(inst.data.releaseAlerts[0].tone, 'green')
    assert.equal(inst.data.releaseAlerts[0].canMarkReleased, true)
    // In-audit sorted second with 1-tap mark-approved
    assert.equal(inst.data.releaseAlerts[1].gameKey, 'petTower')
    assert.equal(inst.data.releaseAlerts[1].tone, 'amber')
    assert.equal(inst.data.releaseAlerts[1].canMarkApproved, true)
    assert.equal(inst.data.releaseAlerts[1].releaseId, 94)

    // Triggering onQuickMarkApproved opens native 2-option ActionSheet
    inst.onQuickMarkApproved({ currentTarget: { dataset: { id: 94, name: '灵宠消消塔', ver: '2.23.0' } } })
    assert.equal(sheetCalls.length, 1)
    assert.equal(sheetCalls[0].itemList.length, 2)
    assert.match(sheetCalls[0].itemList[0], /待发外网/)
    assert.match(sheetCalls[0].itemList[1], /退回待提审/)

    // When WeChat Runner is online, Home upgrades to Douyin-style 查进度 (3-option) & 发外网 (2-option)
    inst.applyReleaseOverview(
      [
        {
          game_key: 'petTower',
          display_name: '灵宠消消塔',
          wechat_live: { online_version: '2.21.0' },
          wx_mp_session: {
            session_alive: true,
            last_synced_at: Date.now() - 120000,
            draft_versions: [{ version: '2.30.0', desc: '优化关卡' }],
          },
          active_audit_release: { id: 94, version: '2.23.0', stage: 'audit_submitted', updated_at: Date.now() - 3600000 },
          latest_release: { id: 117, version: '2.30.0', stage: 'trial_uploaded', updated_at: Date.now() },
        },
        {
          game_key: 'biehuang',
          display_name: '宋江别慌张',
          wechat_live: { online_version: '1.0.11' },
          wx_mp_session: { session_alive: true, last_synced_at: Date.now() - 60000, draft_versions: [] },
          active_audit_release: { id: 105, version: '1.0.13', stage: 'audit_approved', updated_at: Date.now() - 600000 },
          latest_release: { id: 109, version: '1.1.0', stage: 'trial_uploaded', updated_at: Date.now() },
        },
      ],
      { wechat_online: true, douyin_online: true },
    )

    assert.equal(inst.data.releaseAlerts[0].releaseBtnText, '发外网')
    assert.equal(inst.data.releaseAlerts[0].mpSessionAlive, true)
    assert.equal(inst.data.releaseAlerts[1].approveBtnText, '查进度')
    assert.equal(inst.data.releaseAlerts[1].mpSessionAlive, true)

    inst.onQuickMarkApproved({
      currentTarget: { dataset: { key: 'petTower', platform: 'wechat', id: 94, name: '灵宠消消塔', ver: '2.23.0' } },
    })
    assert.equal(sheetCalls.length, 2)
    assert.equal(sheetCalls[1].itemList.length, 3)
    assert.match(sheetCalls[1].itemList[0], /查微信实时进度/)

    inst.onQuickMarkReleased({
      currentTarget: { dataset: { key: 'biehuang', platform: 'wechat', id: 105, name: '宋江别慌张', ver: '1.0.13' } },
    })
    assert.equal(sheetCalls.length, 3)
    assert.equal(sheetCalls[2].itemList.length, 2)
    assert.match(sheetCalls[2].itemList[0], /立即发布微信外网/)
  } finally {
    global.Page = prevPage
    global.wx = prevWx
  }
})

test('resolvePlatformReleaseState exposes wx_mp_session keepalive & draft metadata', () => {
  const row = {
    game_key: 'petTower',
    display_name: '灵宠消消塔',
    wechat_live: { online_version: '2.22.0', audit_status: { status: 0, status_label: '过审待发外网', audit_version: '2.23.0' } },
    wx_mp_session: {
      session_alive: true,
      last_synced_at: Date.now() - 180000,
      draft_versions: [
        { version: '2.24.0', desc: '草稿A' },
        { version: '2.23.0', desc: '审核包' },
      ],
    },
    active_audit_release: { id: 94, version: '2.23.0', stage: 'audit_approved', updated_at: Date.now() - 300000 },
    latest_release: { id: 117, version: '2.24.0', stage: 'trial_uploaded', updated_at: Date.now() },
  }
  const st = resolvePlatformReleaseState(row, 'wechat')
  assert.equal(st.isReadyPublish, true)
  assert.equal(st.mpSessionAlive, true)
  assert.equal(st.mpDraftCount, 2)
  assert.ok(st.mpSyncedElapsed.length > 0)
})

test('release-job-modal resumes immediately on wx.onAppShow and jumps from awaiting_scan to succeeded', async () => {
  const prevComponent = global.Component
  const prevWx = global.wx
  let capturedDef = null
  let appShowCb = null
  const toasts = []
  const reqCalls = []
  let pollCount = 0

  global.Component = (def) => {
    capturedDef = def
  }
  global.wx = {
    onAppShow: (cb) => {
      appShowCb = cb
    },
    offAppShow: (cb) => {
      if (appShowCb === cb) appShowCb = null
    },
    showToast: (opts) => toasts.push(opts),
    request: (opts) => {
      reqCalls.push(opts)
      pollCount += 1
      const job =
        pollCount === 1
          ? {
              id: 52,
              action: 'publish_full',
              platform: 'wechat',
              game_key: 'biehuang',
              display_name: '宋江别慌张',
              version: '1.3.1',
              status: 'awaiting_scan',
              step_text: '请扫码确认',
              qr_image_data_url: 'data:image/png;base64,AAA',
            }
          : {
              id: 52,
              action: 'publish_full',
              platform: 'wechat',
              game_key: 'biehuang',
              display_name: '宋江别慌张',
              version: '1.3.1',
              status: 'succeeded',
              step_text: '✅ 微信 v1.3.1 已真实全量发布上线！',
              qr_image_data_url: '',
              result_screenshot_data_url: 'data:image/jpeg;base64,BBB',
            }
      setTimeout(() => opts.success({ statusCode: 200, data: { ok: true, job } }), 5)
    },
  }

  try {
    const modPath = require.resolve('../miniprogram/components/release-job-modal/index.js')
    delete require.cache[modPath]
    require(modPath)
    assert.ok(capturedDef)

    const doneEvents = []
    const inst = Object.assign(
      {
        data: JSON.parse(JSON.stringify(capturedDef.data)),
        setData(patch) {
          for (const [k, v] of Object.entries(patch)) {
            if (k.includes('.')) {
              const [p, c] = k.split('.')
              this.data[p] = Object.assign({}, this.data[p], { [c]: v })
            } else {
              this.data[k] = v
            }
          }
        },
        triggerEvent(name, detail) {
          if (name === 'done') doneEvents.push(detail)
        },
      },
      capturedDef.methods,
    )

    capturedDef.lifetimes.attached.call(inst)
    assert.equal(typeof appShowCb, 'function')

    inst.openJob({
      id: 52,
      action: 'publish_full',
      platform: 'wechat',
      game_key: 'biehuang',
      display_name: '宋江别慌张',
      version: '1.3.1',
      status: 'awaiting_scan',
      step_text: '请扫码确认',
      qr_image_data_url: 'data:image/png;base64,AAA',
    })
    // Simulate user switching out to scan QR -> page hide stops polling
    capturedDef.pageLifetimes.hide.call(inst)
    // Simulate user returning from native WeChat QR confirm -> wx.onAppShow fires
    appShowCb()
    await new Promise((r) => setTimeout(r, 30))
    assert.equal(reqCalls.length, 1)
    assert.equal(reqCalls[0].timeout, 8000)
    assert.equal(inst.data.jobModal.status, 'awaiting_scan')

    // Simulate user tapping "已扫码？点此立即刷新状态" (checkNow) -> immediate jump to succeeded
    inst.checkNow()
    await new Promise((r) => setTimeout(r, 30))
    assert.equal(inst.data.jobModal.status, 'succeeded')
    assert.equal(inst.data.jobModal.finished, true)
    assert.equal(doneEvents.length, 1)
    assert.equal(toasts[0].title, '已发布外网')

    capturedDef.lifetimes.detached.call(inst)
    assert.equal(appShowCb, null)
  } finally {
    global.Component = prevComponent
    global.wx = prevWx
  }
})
