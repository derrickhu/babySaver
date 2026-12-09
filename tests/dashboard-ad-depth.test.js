const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

function loadDashboardPage() {
  let capturedConfig = null
  const prevPage = global.Page
  const prevWx = global.wx
  global.Page = (cfg) => {
    capturedConfig = cfg
  }
  global.wx = {
    getStorageSync: () => '',
    setStorageSync: () => {},
    vibrateShort: () => {},
    navigateTo: () => {},
    stopPullDownRefresh: () => {},
  }
  const pagePath = path.resolve(__dirname, '../miniprogram/pages/dashboard/index.js')
  delete require.cache[pagePath]
  require(pagePath)
  global.Page = prevPage
  global.wx = prevWx
  assert.ok(capturedConfig, 'dashboard page should register via Page(...)')

  // Create stateful instance mirroring WeChat Page semantics
  const inst = Object.create(capturedConfig)
  inst.data = JSON.parse(JSON.stringify(capturedConfig.data))
  inst.setData = function (patch) {
    Object.assign(this.data, patch)
  }
  return inst
}

function makeSampleRaw(overrides = {}) {
  return Object.assign(
    {
      ok: true,
      computed_at: Date.now(),
      query: {
        game_key: 'biehuang',
        platform: 'wechat',
        from_date: '2026-12-09',
        to_date: '2026-12-09',
        compare_label: '较昨日同期',
        window_days: 1,
      },
      scale: {
        dau: 25,
        prev_dau: 20,
        new_users: 8,
        prev_new_users: 6,
        returning_users: 17,
        new_user_ratio: 0.32,
        wau: 110,
        mau: 400,
        stickiness_dau_mau: 0.21,
        stickiness_dau_wau: 0.45,
        minutes_per_user: 14.5,
        prev_minutes_per_user: 12.0,
        median_session_minutes: 8.2,
        sessions_per_dau: 1.8,
        prev_sessions_per_dau: 1.6,
        online_current: 4,
        online_peak: 9,
        online_peak_label: '2026-12-09 14:20',
        active_users_1h: 10,
      },
      retention: {
        cohort_from_date: '2026-12-02',
        cohort_to_date: '2026-12-08',
        d1_weighted: 0.26,
        d1_cohort_size: 40,
        d1_latest: 0.28,
        d3_weighted: 0.13,
        d3_cohort_size: 32,
        d7_weighted: 0.09,
        d7_cohort_size: 20,
        d14_weighted: null,
        d14_cohort_size: 0,
        d30_weighted: null,
        d30_cohort_size: 0,
        share_users: 3,
        share_count: 5,
        share_penetration_rate: 12,
      },
      monetization: {
        revenue_cny: null,
        prev_revenue_cny: null,
        ad_revenue_cny: null,
        iap_revenue_cny: 0,
        revenue_source: 'pending',
        settled_days: 0,
        unsettled_days: 1,
        latest_settled_date: '2026-12-08',
        latest_settled_revenue_cny: 18.4,
        arpdau_cny: null,
        prev_arpdau_cny: null,
        arpu_cny: null,
        ecpm_cny: null,
        prev_ecpm_cny: null,
        ecpm_source: 'pending',
        recent_real_ecpm_cny: 31.2,
        ad_show_cnt: 142,
        ad_request_cnt: 0,
        ad_uau: 5,
        ad_users_in_dau: 5,
        zero_ad_users: 20,
        prev_ad_users_in_dau: 4,
        ad_penetration_rate: 20,
        imps_per_dau: 5.68,
        prev_imps_per_dau: 4.1,
        imps_per_ad_user: 28.4,
        completion_rate: 94.4,
        client_fill_rate: null,
        publisher_exposure_rate: 45.49,
        publisher_exposure_scope: 'trailing_7d',
        ad_depth_bins: [
          { key: '0', label: '0次(零广)', users: 20, share: 0.8, tone: 'muted' },
          { key: '1', label: '1次', users: 1, share: 0.04, tone: 'blue' },
          { key: '2-3', label: '2-3次', users: 1, share: 0.04, tone: 'teal' },
          { key: '4-9', label: '4-9次', users: 1, share: 0.04, tone: 'amber' },
          { key: '10+', label: '10+次', users: 2, share: 0.08, tone: 'purple' },
        ],
        pay_rate: 0,
      },
      publishing: {
        spend_cny: 0,
        prev_spend_cny: 0,
        net_margin_cny: null,
        wechat_incentive_multiplier: 1.35,
        blended_cpi_cny: null,
        break_even_cpi_cny: null,
        d0_roas: null,
        d3_roas: null,
        d7_roas: null,
        d30_projected_roas: null,
        ltv_d0: 0.25,
        ltv_d3: 0.52,
        ltv_d7: 0.88,
        ltv_d14: 1.12,
        ltv_d30_projected: 1.55,
        ad_impressions: 0,
        ad_clicks: 0,
      },
      data_health: {
        status: 'warning',
        dau_source: 'live_stitched',
        stitched_identity: true,
        gm_excluded: true,
        p0_count: 0,
        p1_count: 1,
        p2_count: 1,
        tech: {
          boot_p50_ms: 2150,
          boot_p90_ms: 4820,
          error_rate: 0.012,
          error_users: 1,
          openid_coverage_rate: 96,
          latest_app_version: '1.12.0',
        },
        anomalies: [
          {
            anomaly_key: 'publisher_exposure_low',
            severity: 'P1',
            title: '流量主曝光率偏低 (45.5%)',
            detail: '疑似 SDK 存在重复拉取广告未展示浪费',
          },
          {
            anomaly_key: 'missing_ad_request',
            severity: 'P2',
            title: '客户端未上报 ad_request',
            detail: '当前端填充率留空，请以流量主曝光率为准',
          },
        ],
      },
      daily_rows: [
        {
          date_key: '2026-12-09',
          is_today: true,
          dau: 25,
          new_users: 8,
          ad_users: 5,
          zero_ad_users: 20,
          ad_penetration_rate: 20,
          ad_show_cnt: 142,
          imps_per_dau: 5.68,
          revenue_cny: null,
          revenue_source: 'pending',
          arpdau_cny: null,
          ecpm_cny: null,
          spend_cny: 0,
          cpi_cny: null,
          d1_retention: null,
          d7_retention: null,
          d0_roas: null,
          d30_projected_roas: null,
        },
        {
          date_key: '2026-12-08',
          is_today: false,
          dau: 27,
          new_users: 7,
          ad_users: 9,
          zero_ad_users: 18,
          ad_penetration_rate: 33.33,
          ad_show_cnt: 180,
          imps_per_dau: 6.67,
          revenue_cny: 18.4,
          revenue_source: 'settled',
          arpdau_cny: 0.681,
          ecpm_cny: 31.2,
          spend_cny: 0,
          cpi_cny: null,
          d1_retention: 0.285,
          d1_ready: true,
          d7_retention: null,
          d0_roas: null,
          d30_projected_roas: null,
        },
      ],
      traffic_mix: { total_users: 8, from_date: '2026-12-09', to_date: '2026-12-09', items: [] },
      online_curve: null,
    },
    overrides,
  )
}

test('dashboard buildViewModel renders ad penetration headcount, depth bins, trust card, and null fill rate honestly', () => {
  const page = loadDashboardPage()
  const raw = makeSampleRaw()
  page._raw = raw
  page.applyViewModel(raw, 'scale', 'cash')

  // 1. Hero 2x2 strip includes explicit ad viewers & penetration
  assert.equal(page.data.heroStats.length, 4)
  assert.equal(page.data.heroStats[1].label, '看广 · 渗透')
  assert.equal(page.data.heroStats[1].value, '5人')
  assert.equal(page.data.heroStats[1].pctText, '20.0%')
  assert.match(page.data.heroStats[1].sub, /零广 20人/)
  assert.equal(page.data.heroStats[2].value, '未出账')

  // 2. Pillar 3 Ad Penetration & Fill Rate cards
  const penCard = page.data.monKpis.find((k) => k.label === '广告渗透率')
  assert.ok(penCard)
  assert.equal(penCard.value, '20.0%')
  assert.equal(penCard.pill.label, '零广偏多')
  assert.match(penCard.sub, /看广 5\/25人 · 零广 20人/)

  const fillCard = page.data.monKpis.find((k) => k.label === '完播 / 曝光率')
  assert.ok(fillCard)
  assert.equal(fillCard.pill.label, '双加载预警')
  assert.match(fillCard.sub, /近7日流量主 45\.5% · 未埋请求/)
  assert.equal(fillCard.sub.includes('0.0%'), false, 'must never fake 0.0% when client_fill_rate is null')

  // 3. Ad Viewing Depth 5 bins sum strictly to DAU
  assert.ok(page.data.adDepth)
  assert.equal(page.data.adDepth.items.length, 5)
  assert.equal(page.data.adDepth.bars.length, 5)
  assert.match(page.data.adDepth.summaryText, /活跃 25人 · 看广 5人 · 零广 20人/)

  // 4. Data Reliability & Tech Health card
  assert.ok(page.data.trustCard)
  assert.equal(page.data.trustCard.status, 'warning')
  assert.equal(page.data.trustCard.anomalyCount, 2)
  assert.ok(page.data.trustCard.chips.some((c) => c.text.includes('首屏 2.15s')))
  assert.ok(page.data.trustCard.chips.some((c) => c.text.includes('OpenID 96%')))

  // Toggle trust expansion
  assert.equal(page.data.trustOpen, false)
  page.toggleTrust()
  assert.equal(page.data.trustOpen, true)

  // 5. Interactive Tap-Any-KPI bottom sheet explainer
  const penIdx = page.data.monKpis.findIndex((k) => k.label === '广告渗透率')
  page.onTapMetric({ currentTarget: { dataset: { group: 'monKpis', index: penIdx } } })
  assert.ok(page.data.metricSheet)
  assert.equal(page.data.metricSheet.label, '广告渗透率')
  assert.match(page.data.metricSheet.formula, /看过 ≥1 次广告的人数/)
  page.closeMetricSheet()
  assert.equal(page.data.metricSheet, null)

  // 6. 5-view Trend & 3-tab Daily Ledger
  page.setTrendView({ currentTarget: { dataset: { view: 'ad_pen' } } })
  assert.equal(page.data.trendView, 'ad_pen')
  assert.equal(page.data.trendChart.axis, 'pct')
  assert.equal(page.data.trendChart.series[0].name, '广告渗透率(%)')

  page.setLedgerTab({ currentTarget: { dataset: { tab: 'ad' } } })
  assert.equal(page.data.ledgerTab, 'ad')
  assert.equal(page.data.ledger.rows[0].adUsersText, '5')
  assert.equal(page.data.ledger.rows[0].adPenText, '20%')
  assert.equal(page.data.ledger.rows[1].adUsersText, '9')
  assert.equal(page.data.ledger.rows[1].adPenText, '33%')
})
