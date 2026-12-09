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
