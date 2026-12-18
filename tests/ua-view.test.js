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
  })
})
