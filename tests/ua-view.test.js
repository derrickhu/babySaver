const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const {
  buildUaCockpitViewModel,
  formatAuditAction,
  formatRemoteDelivery,
} = require('../miniprogram/utils/ua-view')

const SAMPLE_UA_OVERVIEW = {
  ok: true,
  generated_at: 1797523871732,
  window_days: 14,
  remote_write_enabled: true,
  approval_pin_required: true,
  summary: {
    window_days: 14,
    total_spend_cny: 42.5,
    cash_spend_cny: 42.5,
    incentive_spend_cny: 0,
    total_impressions: 3280,
    total_clicks: 96,
    avg_ctr: 0.0293,
    attributed_new_users: 34,
    avg_cpi_cny: 1.25,
    d1_revenue_cny: 14.8,
    d7_revenue_cny: 22.1,
    naked_cash_d1_roas: 0.348,
    naked_cash_d7_roas: 0.52,
    blended_d7_roas_with_incentive: 0.52,
    active_campaigns_count: 1,
    draft_campaigns_count: 0,
    pending_decisions_count: 1,
    p0_alerts_count: 0,
    connected_accounts_count: 6,
    total_incentive_balance_cny: 11.99,
    total_cash_balance_cny: 2964.41,
  },
  accounts: [
    {
      id: 3,
      platform: 'tencent_ads',
      account_name: '腾讯广告 · 灵宠消消塔',
      advertiser_id: '80675251',
      status: 'connected',
      cash_balance_cny: 832,
      incentive_credit_cny: 0,
      daily_budget_cap_cny: 100,
      auto_emergency_pause: true,
      last_synced_at: 1797523800000,
    },
  ],
  campaigns: [
    {
      id: 1,
      account_id: 3,
      platform: 'tencent_ads',
      game_key: 'petTower',
      campaign_name: '灵宠消消塔_智龙迷城v12_A/B/C三片测款',
      remote_campaign_id: '178854290190',
      pool_type: 'test_pool',
      funding_source: 'cash',
      daily_budget_cny: 50,
      target_cpi_cny: 1.5,
      target_d1_roas: 0.35,
      status: 'active',
      metrics: {
        spend_cny: 42.5,
        cash_spend_cny: 42.5,
        impressions: 3280,
        clicks: 96,
        ctr: 0.0293,
        attributed_new_users: 34,
        cpi_cny: 1.25,
        d1_retention_rate: 0.265,
        naked_d1_roas: 0.348,
        naked_d7_roas: 0.52,
        blended_d7_roas_with_incentive: 0.52,
        hours_live: 14.2,
        health_tag: 'cold_start',
      },
      remote_delivery: {
        platform: 'tencent_ads',
        remote_campaign_id: '178854290190',
        configured_status: 'AD_STATUS_NORMAL',
        system_status: 'ADGROUP_STATUS_CREATIVE_STATUS_PENDING',
        delivery_badge: 'pending',
        delivery_label: '腾讯审核中（3/3 条待审）',
        daily_budget_cny: 50,
        begin_date: '2026-12-17',
        end_date: '2026-12-20',
        bid_amount_fen: 4,
        creatives_total: 3,
        creatives_approved: 0,
        creatives_pending: 3,
        creatives_rejected: 0,
        fetched_at: 1797523871732,
        creatives: [
          {
            dynamic_creative_id: '16108303627',
            name: '灵宠消消塔_智龙迷城v12_A_B_C三片测款_A_1217',
            video_id: '66226059988',
            review_badge: 'pending',
            review_label: '视频待审',
            pending_elements: ['视频'],
            rejected_elements: [],
          },
        ],
      },
    },
  ],
  daily_series: [
    { date: '2026-12-17', cash_spend_cny: 0, incentive_spend_cny: 0, attributed_new_users: 0, d1_revenue_cny: 0 },
    { date: '2026-12-18', cash_spend_cny: 42.5, incentive_spend_cny: 0, attributed_new_users: 34, d1_revenue_cny: 14.8 },
  ],
  creative_race: [
    {
      game_key: 'petTower',
      display_name: '灵宠消消塔',
      advertiser_id: '80675251',
      creative_id: 'pettower_pad_v12_kurokane',
      remote_dynamic_creative_id: '16108303627',
      title: 'A版·自由转珠6连',
      impressions: 1800,
      clicks: 60,
      ctr: 0.0333,
      spend_cny: 22.0,
      conversions: 20,
      cpa_cny: 1.1,
      revenue_cny: 9.5,
      roas: 0.432,
      ai_verdict: 'winner',
      ai_suggestion: '高潜赢家基因',
      last_metric_date: '2026-12-18',
    },
  ],
  decisions: [
    {
      id: 9,
      status: 'pending',
      severity: 'p1',
      decision_type: 'kill_underperformer',
      platform: 'tencent_ads',
      title: '建议停用低效创意 C',
      reason: 'CTR 低于 1.5%',
    },
  ],
  operator_sessions: [
    {
      id: 3,
      operator_name: '徐艳',
      is_valid: true,
      days_remaining: 15,
      bound_advertiser_ids: ['80675251', '82178237'],
    },
  ],
  postback_health: {
    total_24h: 18,
    sent_24h: 17,
    failed_24h: 1,
    success_rate: 0.944,
    by_event: { register: 12, level1_clear: 4, ad_view_3: 2, ad_revenue: 0 },
  },
  audit_logs: [
    {
      id: 21,
      entity_type: 'campaign',
      action: 'approve_launch',
      actor: 'owner',
      note: '已实时下发腾讯广告计划 178854290190',
      created_at: 1797521139520,
    },
  ],
}

test('buildUaCockpitViewModel builds complete real-time read-only mobile UA cockpit', () => {
  const vm = buildUaCockpitViewModel(SAMPLE_UA_OVERVIEW, {
    findGame: (k) => (k === 'petTower' ? { displayName: '灵宠消消塔' } : null),
  })

  assert.equal(vm.hero.liveBadgeTone, 'amber')
  assert.equal(vm.hero.liveBadgeText, '在投 1 · 审核中')
  assert.equal(vm.hero.totalSpendText, '¥42.50')
  assert.equal(vm.hero.cpiText, '¥1.25')
  assert.equal(vm.hero.d1RoasText, '34.8%')
  assert.equal(vm.hero.cashBalanceText, '¥2964.41')
  assert.equal(vm.hero.pinProtected, true)

  assert.equal(vm.auditAlerts.length, 1)
  assert.equal(vm.auditAlerts[0].badge, 'pending')
  assert.ok(vm.auditAlerts[0].hintText.includes('视频'))
  assert.equal(vm.auditAlerts[0].creatives[0].shortName, 'A版 #3627')

  assert.equal(vm.campaigns.length, 1)
  assert.equal(vm.campaigns[0].gameName, '灵宠消消塔')
  assert.equal(vm.campaigns[0].d1RetText, '26.5%')
  assert.equal(vm.campaigns[0].remoteDelivery.scheduleText, '12-17 ~ 12-20')
  assert.equal(vm.campaigns[0].remoteDelivery.bidText, '¥0.04/次')

  assert.equal(vm.creativeRace.length, 1)
  assert.equal(vm.creativeRace[0].verdictTone, 'green')
  assert.equal(vm.postback.rateTone, 'green')
  assert.equal(vm.operators[0].statusText, '实名有效 · 剩 15 天')
  assert.equal(vm.auditLogs[0].actionLabel, '批复启动')
  assert.equal(vm.auditLogs[0].actorText, '系统负责人')
})

test('formatAuditAction and formatRemoteDelivery map rejection reasons cleanly', () => {
  const act = formatAuditAction('decision', 'auto_emergency_pause_executed')
  assert.equal(act.label, '自动熔断止血')
  assert.equal(act.tone, 'red')

  const rej = formatRemoteDelivery({
    remote_campaign_id: '178854290190',
    delivery_badge: 'rejected',
    delivery_label: '创意拒审（1/3）',
    creatives: [
      {
        dynamic_creative_id: '16108303627',
        name: '测试_A_1217',
        review_badge: 'rejected',
        review_label: '审核拒审',
        rejected_elements: [{ element_type: '视频', reason: '素材含夸大表述' }],
      },
    ],
  })
  assert.equal(rej.tone, 'red')
  assert.ok(rej.rejectedReasonText.includes('素材含夸大表述'))
})

test('buildUaCockpitViewModel maps live_pulse hourly bars, sub-cent CPI precision, 4-layer funnel, and WeChat vs Douyin compare', () => {
  const withPulse = Object.assign({}, SAMPLE_UA_OVERVIEW, {
    summary: Object.assign({}, SAMPLE_UA_OVERVIEW.summary, { avg_cpi_cny: 0.0037 }),
    campaigns: SAMPLE_UA_OVERVIEW.campaigns.concat([
      {
        id: 2,
        account_id: 5,
        platform: 'ocean_engine',
        game_key: 'petTower',
        campaign_name: '灵宠消消塔_巨量抖音横向对比',
        remote_campaign_id: '',
        pool_type: 'test_pool',
        funding_source: 'cash',
        daily_budget_cny: 50,
        target_cpi_cny: 1.5,
        target_d1_roas: 0.35,
        status: 'draft',
        metrics: { spend_cny: 0, cash_spend_cny: 0, impressions: 0, clicks: 0, attributed_new_users: 0 },
      },
    ]),
    live_pulse: {
      date_key: '2026-12-18',
      current_hour_cst: 12,
      fetched_at: 1797568000000,
      today_spend_cny: 0.56,
      today_daily_budget_cny: 50,
      today_budget_burn_pct: 0.0112,
      today_impressions: 569,
      today_clicks: 245,
      today_ctr: 0.4306,
      today_platform_conversions: 192,
      today_attributed_new_users: 152,
      today_cpi_cny: 0.0037,
      today_est_d0_ad_rev_cny: 0.36,
      today_rewarded_ad_shows: 24,
      today_est_d0_roas: 0.6429,
      hourly_series: [
        { hour: 3, label: '03时', spend_cny: 0.07, impressions: 125, clicks: 57, ctr: 0.456, conversions: 31 },
        { hour: 4, label: '04时', spend_cny: 0.42, impressions: 393, clicks: 173, ctr: 0.4402, conversions: 140 },
        { hour: 12, label: '12时', spend_cny: 0.06, impressions: 32, clicks: 2, ctr: 0.0625, conversions: 1 },
      ],
      game_funnels: [
        {
          game_key: 'petTower',
          platform: 'wechat',
          date_key: '2026-12-18',
          boot_users: 176,
          first_screen_users: 157,
          first_screen_rate: 0.892,
          battle_enter_users: 155,
          first_touch_users: 20,
          first_touch_rate: 0.129,
          level1_clear_users: 5,
          level1_clear_rate: 0.0323,
          rewarded_ad_users: 2,
          rewarded_ad_shows: 24,
          estimated_d0_ad_rev_cny: 0.36,
          ad_exposure_rate: 0.4731,
        },
      ],
    },
  })
  const vm = buildUaCockpitViewModel(withPulse, {
    findGame: (k) => (k === 'petTower' ? { displayName: '灵宠消消塔' } : null),
  })
  assert.equal(vm.hero.cpiText, '¥0.004')
  assert.equal(vm.livePulse.hasLive, true)
  assert.equal(vm.livePulse.todaySpendText, '¥0.56')
  assert.equal(vm.livePulse.todayCpiText, '¥0.004')
  assert.equal(vm.livePulse.todayEstAdRevText, '¥0.36')
  assert.equal(vm.livePulse.todayEstRoasText, '64.3%')
  assert.equal(vm.livePulse.hourlyBars.length, 3)
  assert.equal(vm.livePulse.defaultHourIdx, 2)
  assert.equal(vm.campaigns[0].liveFunnel.firstScreenRateText, '89%')
  assert.equal(vm.campaigns[0].liveFunnel.adExposureWarn, true)
  assert.equal(vm.platformCompare.length, 2)
  assert.equal(vm.platformCompare[0].key, 'wechat')
  assert.equal(vm.platformCompare[1].key, 'douyin')
  assert.equal(vm.gameMatrix.length, 1)
  assert.equal(vm.gameMatrix[0].wechat.hasCampaigns, true)
  assert.equal(vm.gameMatrix[0].douyin.hasCampaigns, true)
})

test('buildUaCockpitViewModel supports multi-game parallel matrix, platform/game filters, and accordion expansion without cross-game leakage', () => {
  const multiGamePayload = Object.assign({}, SAMPLE_UA_OVERVIEW, {
    accounts: [
      { id: 1, platform: 'tencent_ads', account_name: '腾讯·花花妙屋', advertiser_id: '82178237', status: 'connected', cash_balance_cny: 1000, incentive_credit_cny: 12, daily_budget_cap_cny: 300, auto_emergency_pause: true },
      { id: 3, platform: 'tencent_ads', account_name: '腾讯·灵宠消消塔', advertiser_id: '80675251', status: 'connected', cash_balance_cny: 830, incentive_credit_cny: 0, daily_budget_cap_cny: 100, auto_emergency_pause: true },
      { id: 5, platform: 'ocean_engine', account_name: '巨量·深圳幸运呱', advertiser_id: '1875957370022019', status: 'connected', cash_balance_cny: 984.31, incentive_credit_cny: 0, daily_budget_cap_cny: 100, auto_emergency_pause: true },
    ],
    campaigns: [
      { id: 1, account_id: 3, platform: 'tencent_ads', game_key: 'petTower', campaign_name: '灵宠_微信测款', status: 'active', daily_budget_cny: 50, target_cpi_cny: 1.2, target_d1_roas: 0.35, metrics: { spend_cny: 12, cash_spend_cny: 12, impressions: 1000, clicks: 80, attributed_new_users: 30, d1_revenue_cny: 4 } },
      { id: 2, account_id: 5, platform: 'ocean_engine', game_key: 'petTower', campaign_name: '灵宠_抖音测款', status: 'active', daily_budget_cny: 80, target_cpi_cny: 1.2, target_d1_roas: 0.35, metrics: { spend_cny: 25, cash_spend_cny: 25, impressions: 2200, clicks: 110, attributed_new_users: 50, d1_revenue_cny: 10 } },
      { id: 3, account_id: 1, platform: 'tencent_ads', game_key: 'huahua', campaign_name: '花花_微信放量', status: 'active', daily_budget_cny: 100, target_cpi_cny: 1.5, target_d1_roas: 0.35, metrics: { spend_cny: 30, cash_spend_cny: 30, impressions: 1500, clicks: 60, attributed_new_users: 20, d1_revenue_cny: 9 } },
      { id: 4, account_id: 5, platform: 'ocean_engine', game_key: 'huahua', campaign_name: '花花_抖音草稿', status: 'draft', daily_budget_cny: 60, target_cpi_cny: 1.5, target_d1_roas: 0.35, metrics: { spend_cny: 0, cash_spend_cny: 0, impressions: 0, clicks: 0, attributed_new_users: 0, d1_revenue_cny: 0 } },
    ],
    live_pulse: {
      date_key: '2026-12-18',
      current_hour_cst: 14,
      fetched_at: 1797600000000,
      today_spend_cny: 67,
      today_daily_budget_cny: 230,
      today_budget_burn_pct: 0.2913,
      today_impressions: 4700,
      today_clicks: 250,
      today_ctr: 0.0532,
      today_platform_conversions: 120,
      today_attributed_new_users: 100,
      today_cpi_cny: 0.67,
      today_est_d0_ad_rev_cny: 22.5,
      today_rewarded_ad_shows: 118,
      today_est_d0_roas: 0.3358,
      hourly_series: [{ hour: 10, label: '10时', spend_cny: 12, impressions: 1000, clicks: 80, ctr: 0.08, conversions: 40 }],
      game_funnels: [],
      by_platform: {
        wechat: {
          today_spend_cny: 42, today_daily_budget_cny: 150, today_budget_burn_pct: 0.28, today_impressions: 2500, today_clicks: 140,
          today_ctr: 0.056, today_platform_conversions: 65, today_attributed_new_users: 50, today_cpi_cny: 0.84,
          today_est_d0_ad_rev_cny: 12.7, today_rewarded_ad_shows: 70, today_est_d0_roas: 0.3024, active_campaigns_count: 2, draft_campaigns_count: 0,
          hourly_series: [{ hour: 10, label: '10时', spend_cny: 12, impressions: 1000, clicks: 80, ctr: 0.08, conversions: 40 }],
        },
        douyin: {
          today_spend_cny: 25, today_daily_budget_cny: 80, today_budget_burn_pct: 0.3125, today_impressions: 2200, today_clicks: 110,
          today_ctr: 0.05, today_platform_conversions: 55, today_attributed_new_users: 50, today_cpi_cny: 0.5,
          today_est_d0_ad_rev_cny: 9.8, today_rewarded_ad_shows: 48, today_est_d0_roas: 0.392, active_campaigns_count: 1, draft_campaigns_count: 1,
          hourly_series: [{ hour: 11, label: '11时', spend_cny: 25, impressions: 2200, clicks: 110, ctr: 0.05, conversions: 55 }],
        },
      },
      by_game: [
        {
          game_key: 'petTower', display_name: '灵宠消消塔', active_count: 2, draft_count: 0, today_spend_cny: 37, window_spend_cny: 37, today_daily_budget_cny: 130,
          today_impressions: 3200, today_clicks: 190, today_new_users: 80, window_new_users: 80, today_est_d0_ad_rev_cny: 14.3,
          has_alert: false, alert_tone: 'green', alert_text: '双端在投',
          wechat: { platform: 'wechat', has_campaigns: true, active_count: 1, draft_count: 0, daily_budget_cny: 50, today_spend_cny: 12, window_spend_cny: 12, window_new_users: 30, cpi_cny: 0.4, est_d0_ad_rev_cny: 4.5, rewarded_ad_shows: 30, level1_clear_users: 12, level1_clear_rate: 0.3, est_d0_roas: 0.375, alert_badge: 'approved', alert_label: '在投 1组', hourly_series: [{ hour: 10, label: '10时', spend_cny: 12, impressions: 1000, clicks: 80, ctr: 0.08, conversions: 40 }] },
          douyin: { platform: 'douyin', has_campaigns: true, active_count: 1, draft_count: 0, daily_budget_cny: 80, today_spend_cny: 25, window_spend_cny: 25, window_new_users: 50, cpi_cny: 0.5, est_d0_ad_rev_cny: 9.8, rewarded_ad_shows: 48, level1_clear_users: 20, level1_clear_rate: 0.4, est_d0_roas: 0.392, alert_badge: 'approved', alert_label: '在投 1组', hourly_series: [{ hour: 11, label: '11时', spend_cny: 25, impressions: 2200, clicks: 110, ctr: 0.05, conversions: 55 }] },
          hourly_series: [{ hour: 10, label: '10时', spend_cny: 12, impressions: 1000, clicks: 80, ctr: 0.08, conversions: 40 }],
        },
        {
          game_key: 'huahua', display_name: '花花妙屋', active_count: 1, draft_count: 1, today_spend_cny: 30, window_spend_cny: 30, today_daily_budget_cny: 100,
          today_impressions: 1500, today_clicks: 60, today_new_users: 20, window_new_users: 20, today_est_d0_ad_rev_cny: 8.2,
          has_alert: false, alert_tone: 'green', alert_text: '微信在投',
          wechat: { platform: 'wechat', has_campaigns: true, active_count: 1, draft_count: 0, daily_budget_cny: 100, today_spend_cny: 30, window_spend_cny: 30, window_new_users: 20, cpi_cny: 1.5, est_d0_ad_rev_cny: 8.2, rewarded_ad_shows: 40, level1_clear_users: 18, level1_clear_rate: 0.51, est_d0_roas: 0.273, alert_badge: 'approved', alert_label: '在投 1组', hourly_series: [{ hour: 12, label: '12时', spend_cny: 30, impressions: 1500, clicks: 60, ctr: 0.04, conversions: 25 }] },
          douyin: { platform: 'douyin', has_campaigns: true, active_count: 0, draft_count: 1, daily_budget_cny: 60, today_spend_cny: 0, window_spend_cny: 0, window_new_users: 0, cpi_cny: null, est_d0_ad_rev_cny: 0, rewarded_ad_shows: 0, level1_clear_users: 0, level1_clear_rate: null, est_d0_roas: null, alert_badge: 'paused', alert_label: '草稿 1组', hourly_series: [] },
          hourly_series: [{ hour: 12, label: '12时', spend_cny: 30, impressions: 1500, clicks: 60, ctr: 0.04, conversions: 25 }],
        },
      ],
    },
  })

  const finder = (k) => (k === 'petTower' ? { displayName: '灵宠消消塔' } : k === 'huahua' ? { displayName: '花花妙屋' } : null)

  // 1. All-games overview matrix
  const allVm = buildUaCockpitViewModel(multiGamePayload, { findGame: finder })
  assert.equal(allVm.gameMatrix.length, 2)
  assert.equal(allVm.gameChips.length, 3)
  assert.equal(allVm.accountGroups.length, 2)
  assert.equal(allVm.accountGroups[0].key, 'wechat')
  assert.equal(allVm.accountGroups[1].key, 'douyin')
  assert.ok(allVm.hero.wxSplitText.includes('¥42.00'))
  assert.ok(allVm.hero.dySplitText.includes('¥25.00'))

  // 2. Douyin-only filter
  const dyVm = buildUaCockpitViewModel(multiGamePayload, { findGame: finder, platformFilter: 'douyin' })
  assert.equal(dyVm.campaigns.length, 2)
  assert.equal(dyVm.livePulse.todaySpendText, '¥25.00')
  assert.equal(dyVm.livePulse.hourlyBars[0].hour, 11)
  assert.equal(dyVm.accountGroups.length, 1)
  assert.equal(dyVm.accountGroups[0].key, 'douyin')

  // 3. Single-game drill-down (花花妙屋) with accordion expand on campaign #3
  const huaVm = buildUaCockpitViewModel(multiGamePayload, {
    findGame: finder,
    gameFilter: 'huahua',
    expandedCampaignIds: { 3: true },
  })
  assert.equal(huaVm.focusedGame.gameKey, 'huahua')
  assert.equal(huaVm.campaigns.length, 2)
  assert.equal(huaVm.campaigns[0].expanded, true)
  assert.equal(huaVm.campaigns[1].expanded, false)
  assert.equal(huaVm.platformCompare.length, 2)
  assert.equal(huaVm.platformCompare[0].spendText, '¥30.00')
  assert.equal(huaVm.platformCompare[1].spendText, '¥0.00')
  assert.equal(huaVm.livePulse.todaySpendText, '¥30.00')
})

test('ua-view, ua-cockpit, and gm-panel avoid ES6 spread operator and keep balanced WXML tags', () => {
  const jsFiles = [
    '../miniprogram/utils/ua-view.js',
    '../miniprogram/components/ua-cockpit/index.js',
    '../miniprogram/components/gm-panel/index.js',
  ]
  jsFiles.forEach((rel) => {
    const src = fs.readFileSync(path.resolve(__dirname, rel), 'utf8')
    assert.equal(/\.\.\.[a-zA-Z_$]/.test(src), false, `${rel} should avoid ES6 spread operator`)
  })

  const wxmlFiles = [
    '../miniprogram/pages/publishing/index.wxml',
    '../miniprogram/pages/releases/index.wxml',
    '../miniprogram/components/ua-cockpit/index.wxml',
    '../miniprogram/components/gm-panel/index.wxml',
  ]
  wxmlFiles.forEach((rel) => {
    const wxml = fs.readFileSync(path.resolve(__dirname, rel), 'utf8')
    const openViews = (wxml.match(/<view\b/g) || []).length
    const closeViews = (wxml.match(/<\/view>/g) || []).length
    assert.equal(openViews, closeViews, `${rel} <view> tags must be balanced`)
    const openBlocks = (wxml.match(/<block\b/g) || []).length
    const closeBlocks = (wxml.match(/<\/block>/g) || []).length
    assert.equal(openBlocks, closeBlocks, `${rel} <block> tags must be balanced`)
    const openTexts = (wxml.match(/<text\b/g) || []).length
    const closeTexts = (wxml.match(/<\/text>/g) || []).length
    assert.equal(openTexts, closeTexts, `${rel} <text> tags must be balanced`)
  })
})

test('buildUaCockpitViewModel computes plan control flags, CPM/CTR anomaly alerts, account cash, status filters & global emergency stop list', () => {
  const payload = Object.assign({}, SAMPLE_UA_OVERVIEW, {
    accounts: [
      { id: 3, platform: 'tencent_ads', account_name: '腾讯广告 · 灵宠消消塔', advertiser_id: '80675251', status: 'connected', cash_balance_cny: 766.27, daily_budget_cap_cny: 100, auto_emergency_pause: true },
      { id: 5, platform: 'ocean_engine', account_name: '巨量引擎 · 深圳幸运呱', advertiser_id: '1875957370022019', status: 'connected', cash_balance_cny: 805.03, daily_budget_cap_cny: 100, auto_emergency_pause: true },
    ],
    campaigns: [
      {
        id: 10,
        account_id: 5,
        platform: 'ocean_engine',
        game_key: 'petTower',
        campaign_name: '灵宠消消塔_巨量实盘测试',
        remote_campaign_id: '7720880767912296484',
        pool_type: 'test_pool',
        funding_source: 'cash',
        daily_budget_cny: 50,
        target_cpi_cny: 0.3,
        target_d1_roas: 0.35,
        status: 'active',
        metrics: {
          spend_cny: 179.28,
          cash_spend_cny: 179.28,
          impressions: 402,
          clicks: 272,
          ctr: 0.6766,
          platform_conversions: 140,
          attributed_new_users: 105,
          cpi_cny: 1.71,
          d1_revenue_cny: 6.2,
          naked_d1_roas: 0.035,
        },
        remote_delivery: {
          platform: 'ocean_engine',
          remote_campaign_id: '7720880767912296484',
          delivery_badge: 'approved',
          delivery_label: '投放中',
          bid_summary: '首日ROI 0.35 · 目标价 ¥0.30',
        },
      },
      {
        id: 11,
        account_id: 3,
        platform: 'tencent_ads',
        game_key: 'petTower',
        campaign_name: '灵宠消消塔_腾讯已暂停组',
        remote_campaign_id: '179618918922',
        pool_type: 'test_pool',
        funding_source: 'cash',
        daily_budget_cny: 50,
        target_cpi_cny: 0.3,
        target_d1_roas: 0.35,
        status: 'paused',
        metrics: { spend_cny: 65.5, cash_spend_cny: 65.5, impressions: 528, clicks: 40, ctr: 0.0758, platform_conversions: 22, attributed_new_users: 19, cpi_cny: 3.45, d1_revenue_cny: 2.1 },
        remote_delivery: { platform: 'tencent_ads', remote_campaign_id: '179618918922', delivery_badge: 'paused', delivery_label: '远端已暂停', bid_amount_fen: 20 },
      },
      {
        id: 12,
        account_id: 3,
        platform: 'tencent_ads',
        game_key: 'petTower',
        campaign_name: '灵宠消消塔_仅本地草稿',
        remote_campaign_id: '',
        pool_type: 'test_pool',
        funding_source: 'cash',
        daily_budget_cny: 50,
        target_cpi_cny: 0.3,
        target_d1_roas: 0.35,
        status: 'draft',
        metrics: { spend_cny: 0, cash_spend_cny: 0, impressions: 0, clicks: 0, attributed_new_users: 0 },
      },
    ],
  })

  const finder = (k) => (k === 'petTower' ? { displayName: '灵宠消消塔' } : null)
  const vmAll = buildUaCockpitViewModel(payload, { findGame: finder })

  // Global emergency stop list + status pill counts
  assert.equal(vmAll.activeCampaignsGlobal.length, 1)
  assert.equal(vmAll.activeCampaignsGlobal[0].id, 10)
  assert.deepEqual(
    vmAll.statusTabs.map((t) => [t.key, t.count]),
    [['all', 3], ['active', 1], ['paused', 1], ['draft', 1]],
  )

  // Card #10: Active OceanEngine with CPM > ¥100 & CTR > 25% danger alerts + pause control
  const c10 = vmAll.campaigns[0]
  assert.equal(c10.canPause, true)
  assert.equal(c10.canLaunch, false)
  assert.equal(c10.isLocalDraftOnly, false)
  assert.equal(c10.cpmWarn, true)
  assert.equal(c10.ctrWarn, true)
  assert.ok(c10.cpmText.startsWith('¥44'))
  assert.ok(c10.riskAlertText.includes('CPM') && c10.riskAlertText.includes('CTR'))
  assert.equal(c10.bidDisplayText, '首日ROI 0.35 · 目标价 ¥0.30')
  assert.equal(c10.accountCashText, '¥805.03')
  assert.equal(c10.accountCapText, '¥100/天')
  assert.equal(c10.platformConvText, '140人')
  assert.equal(c10.d1RevText, '¥6.20')

  // Card #11: Paused Tencent with remoteId -> canLaunch true, canPause false
  const c11 = vmAll.campaigns[1]
  assert.equal(c11.canPause, false)
  assert.equal(c11.canLaunch, true)
  assert.equal(c11.isLocalDraftOnly, false)
  assert.equal(c11.bidDisplayText, '出价 ¥0.20/次')
  assert.equal(c11.accountCashText, '¥766.27')

  // Card #12: Local draft without remoteId -> isLocalDraftOnly true, canLaunch false
  const c12 = vmAll.campaigns[2]
  assert.equal(c12.canPause, false)
  assert.equal(c12.canLaunch, false)
  assert.equal(c12.isLocalDraftOnly, true)
  assert.equal(c12.remoteIdShort, '未推远端')

  // Status filter 'paused' only filters campaigns list, keeping Hero scoped totals & global kill list intact
  const vmPaused = buildUaCockpitViewModel(payload, { findGame: finder, platformFilter: 'wechat', statusFilter: 'paused' })
  assert.equal(vmPaused.campaigns.length, 1)
  assert.equal(vmPaused.campaigns[0].id, 11)
  assert.equal(vmPaused.activeCampaignsGlobal.length, 1)
  assert.equal(vmPaused.hero.totalSpendText, '¥65.50')

  // Verify ua-cockpit defaults to campaigns tab and exposes pause/launch/emergency-stop controls
  const cockpitJs = fs.readFileSync(path.resolve(__dirname, '../miniprogram/components/ua-cockpit/index.js'), 'utf8')
  assert.ok(cockpitJs.includes("activeFocus: 'campaigns'"))
  assert.ok(cockpitJs.includes("action: 'pause'"))
  assert.ok(cockpitJs.includes("action: 'approve_launch'"))
})
