const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const {
  buildHomePublishingStrip,
  buildPublishingViewModel,
  buildTrendInspector,
  sortGamesList,
} = require('../miniprogram/utils/publishing-view')

const SAMPLE_BRIEF = {
  ok: true,
  window_days: 14,
  from_date: '2026-11-30',
  to_date: '2026-12-13',
  hero: {
    total_games: 15,
    today_new_users: 90,
    yesterday_same_hour_new_users: 72,
    today_yod_pct: 0.25,
    total_new_users: 1999,
    prev_total_new_users: 2163,
    new_users_delta_pct: -0.0758,
    avg_daily_new: 142.8,
    total_active_users: 2569,
    returning_active_users: 570,
    returning_share: 0.2219,
    weighted_d1_retention: 0.053,
    weighted_d3_retention: 0.029,
    weighted_d7_retention: 0.018,
    d1_cohort: 1800,
    d7_cohort: 1200,
    real_revenue_cny: 212.23,
    wechat_revenue_cny: 204.8,
    douyin_revenue_cny: 7.43,
    avg_rev_per_100_new_cny: 10.62,
  },
  content_exposure: {
    total_posts: 111,
    total_plays: 7972,
    studio_posts: 106,
    studio_plays: 5130,
    total_engagements: 71,
    avg_engagement_rate: 0.0094,
    wx_search_48h: 25,
    search_per_1k_plays: 4.87,
    online_platforms: 5,
    total_platforms: 5,
    platforms: [
      { platform: 'wx_channels', label: '视频号', nickname: '幸运呱呱哒', posts: 23, plays: 3711, avg_plays: 161, engagements: 1, engagement_rate: 0.0003, play_share_pct: 72.3, online: true },
      { platform: 'xiaohongshu', label: '小红书', nickname: '树二', posts: 26, plays: 946, avg_plays: 36, engagements: 22, engagement_rate: 0.0233, play_share_pct: 18.4, online: true },
      { platform: 'douyin', label: '抖音', nickname: '游戏人生', posts: 19, plays: 75, avg_plays: 4, engagements: 10, engagement_rate: 0.1333, play_share_pct: 1.5, online: true },
    ],
    top_videos: [
      { platform: 'wx_channels', platform_label: '视频号', game_key: 'songjiang', game_name: '营救宋江', title: '差一字就翻车？', gene_label: '挑战对比', plays: 620, likes: 12, comments: 2, engagements: 14 },
    ],
  },
  backflow: {
    daily_trend: [
      { date: '2026-12-12', dau: 260, new_users: 140, returning_users: 120, revenue_cny: 14.5 },
      { date: '2026-12-13', dau: 290, new_users: 150, returning_users: 140, revenue_cny: 18.2 },
    ],
    channels: {
      revisit_bar_users: 131,
      cps_backflow_30d: 44,
      studio_matrix_users: 10,
      social_viral_users: 2,
      total_share_cnt: 543,
    },
    games: [
      { game_key: 'biehuang', display_name: '宋江别慌张', new_users: 674, active_users: 720, returning_users: 46, returning_share: 0.064, d1_retention: 0.035, d7_retention: 0.021, real_revenue_cny: 101.54, rev_per_100_new_cny: 15.07, ad_exposure_rate: 0.43, official_plays: 810, cps_backflow_30d: 0, health_tag: '吸量·留存漏水', health_tone: 'red', health_note: '先修前3分钟' },
      { game_key: 'jiancai', display_name: '扫荡菜场', new_users: 262, active_users: 352, returning_users: 90, returning_share: 0.256, d1_retention: 0.098, d7_retention: 0.019, real_revenue_cny: 24.12, rev_per_100_new_cny: 9.21, ad_exposure_rate: 0.062, official_plays: 0, cps_backflow_30d: 2, health_tag: '广告漏损', health_tone: 'amber', health_note: '先修双加载' },
    ],
  },
  traffic_sources: [
    { key: 'wx_game_pool', label: '官方推荐池', full_label: '微信官方推广池', new_users: 270, share_pct: 13.5, color: '#06B6D4', highlight: false },
    { key: 'wx_search', label: '主动搜一搜', full_label: '微信主动搜一搜', new_users: 123, share_pct: 6.2, color: '#10B981', highlight: true },
  ],
  creator_cps_pulse: {
    cps_reg_new_30d: 402,
    cps_backflow_30d: 44,
    cps_rev_30d_cny: 18.99,
    cps_sv_new_30d: 0,
    cps_fuwu_new_30d: 402,
    real_creators_count: 108,
    dm_sent_count: 41,
    dm_queued_count: 0,
    today_dm_sent: 41,
    replied_count: 2,
    unread_messages_count: 1,
    published_creators_count: 0,
    top_cps_games: [
      { game_key: 'blackrosa', display_name: '墨字防线', reg_new_30d: 140, backflow_30d: 18, revenue_30d_cny: 12.85, sv_pct: 45 },
    ],
  },
}

test('buildHomePublishingStrip formats compact home pulse cleanly', () => {
  const strip = buildHomePublishingStrip(SAMPLE_BRIEF)
  assert.ok(strip)
  assert.equal(strip.playsText, '7,972')
  assert.equal(strip.newText, '1,999')
  assert.equal(strip.returningText, '570')
  assert.equal(strip.d1Text, '5.3%')
  assert.equal(strip.d1Tone, 'bad')
  assert.equal(strip.unreadCount, 1)
  assert.equal(strip.todayYodText, '+25.0%')
})

test('buildPublishingViewModel maps 5-platform bars, retention strips, ad-leak warnings and game sorting', () => {
  const vm = buildPublishingViewModel(SAMPLE_BRIEF, { sortKey: 'returning' })
  assert.equal(vm.hero.totalPlaysText, '7,972')
  assert.equal(vm.hero.d1Text, '5.3%')
  assert.equal(vm.hero.d7Text, '1.8%')
  assert.equal(vm.exposure.platforms.length, 3)
  assert.equal(vm.exposure.platforms[0].barPct, 100)
  assert.equal(vm.backflow.channels.length, 4)
  assert.equal(vm.backflow.games[0].gameKey, 'jiancai')
  assert.equal(vm.backflow.games[0].adLow, true)
  assert.equal(vm.backflow.games[0].adExpText, '曝光率 6%')

  const byRev = sortGamesList(SAMPLE_BRIEF.backflow.games, 'rev')
  assert.equal(byRev[0].game_key, 'biehuang')

  const insp = buildTrendInspector(SAMPLE_BRIEF.backflow.daily_trend, 1)
  assert.equal(insp.show, true)
  assert.ok(insp.title.includes('2026-12-13'))
  assert.ok(insp.sub.includes('老客回流 140'))
})

test('publishing page is registered in app.json and templates are syntactically balanced', () => {
  const root = path.resolve(__dirname, '..')
  const appJson = JSON.parse(fs.readFileSync(path.join(root, 'miniprogram/app.json'), 'utf8'))
  assert.ok(appJson.pages.includes('pages/publishing/index'))
  assert.equal(appJson.tabBar.list.length, 5)

  const wxml = fs.readFileSync(path.join(root, 'miniprogram/pages/publishing/index.wxml'), 'utf8')
  const openViews = (wxml.match(/<view\b/g) || []).length
  const closeViews = (wxml.match(/<\/view>/g) || []).length
  assert.equal(openViews, closeViews, 'WXML <view> tags must be balanced')

  // Verify page JS parses cleanly
  const jsSrc = fs.readFileSync(path.join(root, 'miniprogram/pages/publishing/index.js'), 'utf8')
  new Function('Page', 'require', 'wx', jsSrc)
})
