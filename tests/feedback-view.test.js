const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const {
  buildClassificationChips,
  buildRoadmapCopyText,
  buildSyncHealthBanner,
  formatAgeBadge,
  formatDeviceBadge,
  mapFeedbackCard,
  summarizeSyncOutcome,
} = require('../miniprogram/utils/feedback-view')

test('formatDeviceBadge renders brand, model, OS, CPU, and RAM cleanly', () => {
  const txt = formatDeviceBadge({
    brand: 'HUAWEI',
    model: 'ART-AL00m',
    system: 'Android 10',
    cpuType: 'vendor Kirin710',
    memorySize: 3688,
  })
  assert.equal(txt, 'HUAWEI ART-AL00m · Android 10 · Kirin710 · 3.6G')
  assert.equal(formatDeviceBadge(null), '')
})

test('formatAgeBadge distinguishes recent (<=30d) from archive posts', () => {
  const now = Date.UTC(2026, 11, 11, 5, 0, 0)
  assert.equal(formatAgeBadge(now - 5 * 86400000, now), '')
  assert.equal(formatAgeBadge(now - 30 * 86400000, now), '')
  assert.equal(formatAgeBadge(now - 45 * 86400000, now), '早期·45天前')
  assert.equal(formatAgeBadge(now - 132 * 86400000, now), '早期·4个月前')
})

test('buildClassificationChips returns channel and 5 root-cause category counts', () => {
  const { channelChips, categoryChips } = buildClassificationChips({
    source_counts: { wechat_game_circle: 17, wechat_mp_feedback: 2, taptap_review: 1 },
    category_counts: {
      bug_crash: 3,
      save_ad_issue: 1,
      balance_monetization: 4,
      expectation_gap: 2,
      feature_praise: 5,
      noise_spam: 4,
    },
  })
  assert.equal(channelChips.length, 4)
  assert.equal(channelChips[0].count, 20)
  assert.equal(channelChips[1].count, 17)
  assert.equal(channelChips[2].count, 2)
  assert.equal(channelChips[3].key, 'taptap_review')
  assert.equal(channelChips[3].count, 1)
  assert.equal(categoryChips.length, 6)
  assert.equal(categoryChips[1].key, 'bug_crash')
  assert.equal(categoryChips[1].count, 3)
})

test('mapFeedbackCard formats WeChat MP feedback & archive badge cleanly', () => {
  const now = Date.UTC(2026, 11, 11, 5, 0, 0)
  const card = mapFeedbackCard(
    {
      id: 12,
      game_key: 'hotpot',
      source: 'wechat_mp_feedback',
      item_type: 'bug_ticket',
      title: '功能异常-黑屏白屏',
      content: '进去之后就黑屏了',
      author_name: 'lonely',
      author_tags: ['HUAWEI ART-AL00m'],
      device_info: { brand: 'HUAWEI', model: 'ART-AL00m', system: 'Android 10' },
      ai_category: 'bug_crash',
      ai_priority: 'P0',
      ai_value_score: 90,
      ai_is_valuable: true,
      ai_summary: '华为机型黑屏有音乐',
      ai_action_suggestion: '排查渲染兼容',
      triage_status: 'planned',
      target_version: 'v1.0.16',
      published_at: 1785563642000,
    },
    (gk) => `/images/games/${gk}.png`,
    now,
  )
  assert.equal(card.gameName, '别捞水果')
  assert.equal(card.sourceLabel, '用户反馈·异常工单')
  assert.equal(card.priority, 'P0')
  assert.equal(card.priorityTone, 'red')
  assert.equal(card.statusLabel, '已入规划 v1.0.16')
  assert.match(card.deviceBadge, /HUAWEI ART-AL00m/)
  assert.equal(card.isArchive, true)
  assert.match(card.ageBadge, /早期·4个月前/)
})

test('app.json tabBar and custom-tab-bar stay aligned on all 5 tabs (总览/大盘/发行/舆情/版本)', () => {
  const appJson = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'miniprogram', 'app.json'), 'utf8'),
  )
  const tabPaths = appJson.tabBar.list.map((t) => t.pagePath)
  assert.deepEqual(tabPaths, [
    'pages/home/index',
    'pages/dashboard/index',
    'pages/publishing/index',
    'pages/feedback/index',
    'pages/releases/index',
  ])
  const tabBarJs = fs.readFileSync(
    path.join(__dirname, '..', 'miniprogram', 'custom-tab-bar', 'index.js'),
    'utf8',
  )
  tabPaths.forEach((p, idx) => {
    assert.ok(tabBarJs.includes(`/${p}`), `custom-tab-bar missing /${p}`)
    const pageJs = fs.readFileSync(
      path.join(__dirname, '..', 'miniprogram', `${p}.js`),
      'utf8',
    )
    assert.ok(
      pageJs.includes(`auth.selectTab(this, ${idx})`),
      `${p}.js must call auth.selectTab(this, ${idx})`,
    )
  })
})

test('buildRoadmapCopyText formats P0/P1/P2 buckets and highlights for clipboard', () => {
  const text = buildRoadmapCopyText('别捞水果', {
    executive_summary: '优先修安卓黑屏闪屏',
    p0_fixes: [{ priority: 'P0', title: '华为黑屏', suggested_action: '修渲染', evidence_quotes: ['进去就黑屏'] }],
    p1_improvements: [],
    p2_wishlist: [],
    community_highlights: ['老玩家喜欢水果主题'],
  })
  assert.match(text, /别捞水果/)
  assert.match(text, /P0 必修缺陷/)
  assert.match(text, /华为黑屏/)
  assert.match(text, /老玩家喜欢水果主题/)
})

test('buildSyncHealthBanner exposes explicit not-updated alert on error/stale/offline and hidden newer count', () => {
  const now = Date.UTC(2026, 11, 15, 14, 0, 0)
  const errBanner = buildSyncHealthBanner(
    {
      sync_health: {
        status: 'error',
        runner_online: false,
        last_ok_sync_at: now - 3 * 3600000,
        headline: '舆情拉取失败，当前未更新到最新',
        reasons: ['本机执行器离线', '微信 MP 登录态已过期'],
        latest_item_at: now - 600000,
        hidden_newer_count: 3,
      },
    },
    'all',
    now,
  )
  assert.equal(errBanner.tone, 'danger')
  assert.equal(errBanner.showBanner, true)
  assert.match(errBanner.title, /未更新到最新/)
  assert.match(errBanner.detail, /执行器离线/)
  assert.equal(errBanner.hasHiddenNewer, true)
  assert.equal(errBanner.hiddenNewerCount, 3)

  const okBanner = buildSyncHealthBanner(
    {
      sync_health: {
        status: 'ok',
        runner_online: true,
        last_ok_sync_at: now - 60000,
        headline: '刚刚已同步至最新',
        reasons: [],
        latest_item_at: now - 120000,
        hidden_newer_count: 2,
      },
    },
    'all',
    now,
  )
  assert.equal(okBanner.tone, 'ok')
  assert.equal(okBanner.showBanner, false)
  assert.equal(okBanner.hasHiddenNewer, true)
})

test('summarizeSyncOutcome never swallows job failure, timeout, offline runner, or partial warning', () => {
  const failed = summarizeSyncOutcome({
    job: { status: 'failed', error_message: '微信 MP 登录态已全部过期' },
  })
  assert.equal(failed.tone, 'danger')
  assert.match(failed.title, /未更新到最新/)
  assert.match(failed.detail, /已全部过期/)

  const timeout = summarizeSyncOutcome({
    job: { status: 'running', step_text: '正在拉取微信游戏圈（8/16）' },
    timedOut: true,
  })
  assert.equal(timeout.tone, 'warn')
  assert.match(timeout.detail, /可能还不是最新/)
  assert.match(timeout.detail, /8\/16/)

  const offline = summarizeSyncOutcome({
    syncRes: { ok: true, partial: true, runner: 'offline', job: null, message: '执行器离线，游戏圈未同步' },
  })
  assert.equal(offline.tone, 'warn')
  assert.match(offline.title, /执行器离线/)
  assert.match(offline.detail, /游戏圈未同步/)

  const ok = summarizeSyncOutcome({
    syncRes: { ok: true, partial: false, job: { id: 1 } },
    job: { status: 'succeeded', step_text: '✅ 玩家舆情已同步至最新' },
  })
  assert.equal(ok.tone, 'ok')
})

test('feedback mini-program source stays free of ES6 spread syntax for WeChat Babel safety', () => {
  const files = [
    path.join(__dirname, '..', 'miniprogram', 'utils', 'feedback-view.js'),
    path.join(__dirname, '..', 'miniprogram', 'pages', 'feedback', 'index.js'),
  ]
  files.forEach((f) => {
    const src = fs.readFileSync(f, 'utf8')
    assert.doesNotMatch(src, /\.\.\.[a-zA-Z_$]/, `${path.basename(f)} should avoid spread operator`)
  })
})
