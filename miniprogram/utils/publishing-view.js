const { formatNum, formatYuan, formatRate } = require('./format')

const PLATFORM_STYLE = {
  wx_channels: { label: '视频号', color: '#059669', bg: '#ECFDF5', text: '#047857' },
  xiaohongshu: { label: '小红书', color: '#E11D48', bg: '#FFF1F2', text: '#BE123C' },
  kuaishou: { label: '快手', color: '#EA580C', bg: '#FFF7ED', text: '#C2410C' },
  douyin: { label: '抖音', color: '#4F46E5', bg: '#EEF2FF', text: '#4338CA' },
  bilibili: { label: 'B 站', color: '#DB2777', bg: '#FDF2F8', text: '#BE185D' },
}

function shortDateLabel(dk) {
  const s = String(dk || '')
  if (s.length >= 10) return `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`
  return s
}

function formatSignedPct(ratio) {
  if (ratio === null || ratio === undefined || !Number.isFinite(Number(ratio))) {
    return { text: '', up: true }
  }
  const pct = Number(ratio) * 100
  if (Math.abs(pct) < 0.05) return { text: '持平', up: true }
  const sign = pct > 0 ? '+' : ''
  return {
    text: `${sign}${pct.toFixed(1)}%`,
    up: pct >= 0,
  }
}

function retentionTone(rate, targetGood, targetWarn) {
  if (rate === null || rate === undefined || !Number.isFinite(Number(rate))) return 'muted'
  const r = Number(rate)
  if (r >= targetGood) return 'good'
  if (r >= targetWarn) return 'warn'
  return 'bad'
}

function buildHomePublishingStrip(raw) {
  if (!raw || raw.ok === false || !raw.hero) return null
  const hero = raw.hero || {}
  const exp = raw.content_exposure || {}
  const pulse = raw.creator_cps_pulse || {}
  const d1 = hero.weighted_d1_retention
  const d1Tone = retentionTone(d1, 0.2, 0.08)
  const yod = formatSignedPct(hero.today_yod_pct)
  return {
    windowDays: Number(raw.window_days || 14),
    playsText: formatNum(exp.total_plays || 0),
    postsText: `${Number(exp.total_posts || 0)}篇`,
    newText: formatNum(hero.total_new_users || 0),
    todayNewText: `今日+${formatNum(hero.today_new_users || 0)}`,
    todayYodText: yod.text,
    todayYodUp: yod.up,
    returningText: formatNum(hero.returning_active_users || 0),
    returningShareText: formatRate(hero.returning_share),
    d1Text: formatRate(d1),
    d1Tone,
    unreadCount: Number(pulse.unread_messages_count || 0),
    cpsNew30d: Number(pulse.cps_reg_new_30d || 0),
    onlineSummary: `${Number(exp.online_platforms || 0)}/${Number(exp.total_platforms || 5)} 平台在线`,
  }
}

function sortGamesList(games, sortKey) {
  const list = (games || []).slice()
  if (sortKey === 'new') {
    return list.sort((a, b) => (b.new_users - a.new_users) || (b.returning_users - a.returning_users))
  }
  if (sortKey === 'd1') {
    return list.sort((a, b) => {
      const av = a.d1_retention == null ? -1 : a.d1_retention
      const bv = b.d1_retention == null ? -1 : b.d1_retention
      return (bv - av) || (b.new_users - a.new_users)
    })
  }
  if (sortKey === 'rev') {
    return list.sort((a, b) => (b.real_revenue_cny - a.real_revenue_cny) || (b.returning_users - a.returning_users))
  }
  return list.sort((a, b) => (b.returning_users - a.returning_users) || (b.active_users - a.active_users))
}

function buildPublishingViewModel(raw, opts) {
  const data = raw || {}
  const icons = (opts && opts.icons) || null
  const sortKey = (opts && opts.sortKey) || 'returning'
  const hero = data.hero || {}
  const exp = data.content_exposure || {}
  const bf = data.backflow || {}
  const ch = bf.channels || {}
  const pulse = data.creator_cps_pulse || {}

  const newDelta = formatSignedPct(hero.new_users_delta_pct)
  const todayYod = formatSignedPct(hero.today_yod_pct)

  const heroVm = {
    windowDays: Number(data.window_days || 14),
    rangeText: data.from_date && data.to_date ? `${data.from_date.slice(5)} ~ ${data.to_date.slice(5)}` : '',
    todayNewText: formatNum(hero.today_new_users || 0),
    yesterdaySameText: formatNum(hero.yesterday_same_hour_new_users || 0),
    todayYodText: todayYod.text,
    todayYodUp: todayYod.up,
    totalPlaysText: formatNum(exp.total_plays || 0),
    totalPostsText: `${Number(exp.total_posts || 0)} 篇`,
    totalNewText: formatNum(hero.total_new_users || 0),
    avgDailyNewText: `日均 ${formatNum(hero.avg_daily_new || 0)}`,
    newDeltaText: newDelta.text,
    newDeltaUp: newDelta.up,
    returningText: formatNum(hero.returning_active_users || 0),
    returningShareText: `占活跃 ${formatRate(hero.returning_share)}`,
    d1Text: formatRate(hero.weighted_d1_retention),
    d3Text: formatRate(hero.weighted_d3_retention),
    d7Text: formatRate(hero.weighted_d7_retention),
    d1Tone: retentionTone(hero.weighted_d1_retention, 0.2, 0.08),
    d3Tone: retentionTone(hero.weighted_d3_retention, 0.12, 0.04),
    d7Tone: retentionTone(hero.weighted_d7_retention, 0.08, 0.03),
    d1CohortText: hero.d1_cohort ? `样本 ${formatNum(hero.d1_cohort)}` : '',
    d7CohortText: hero.d7_cohort ? `样本 ${formatNum(hero.d7_cohort)}` : '',
    revText: `¥${formatYuan(hero.real_revenue_cny || 0)}`,
    rev100Text: `¥${Number(hero.avg_rev_per_100_new_cny || 0).toFixed(1)}/百新`,
    wxRevText: `¥${formatYuan(hero.wechat_revenue_cny || 0)}`,
    dyRevText: `¥${formatYuan(hero.douyin_revenue_cny || 0)}`,
  }

  const maxPlatformPlays = (exp.platforms || []).reduce(
    (acc, p) => Math.max(acc, Number(p.plays || 0)),
    1,
  )
  const platforms = (exp.platforms || []).map((p) => {
    const style = PLATFORM_STYLE[p.platform] || {
      label: p.label || p.platform,
      color: '#2563EB',
      bg: '#EFF6FF',
      text: '#1D4ED8',
    }
    const plays = Number(p.plays || 0)
    const barPct = plays > 0 ? Math.max(5, Math.round((plays / maxPlatformPlays) * 100)) : 0
    return {
      platform: p.platform,
      label: style.label,
      nickname: p.nickname || '',
      posts: Number(p.posts || 0),
      plays,
      playsText: formatNum(plays),
      avgPlaysText: `篇均 ${formatNum(p.avg_plays || 0)}`,
      engagements: Number(p.engagements || 0),
      engRateText: p.engagement_rate != null ? `互动 ${formatRate(p.engagement_rate)}` : '',
      shareText: `${Number(p.play_share_pct || 0).toFixed(1)}%`,
      barPct,
      color: style.color,
      pillBg: style.bg,
      pillText: style.text,
      online: Boolean(p.online),
      warning: p.status_warning || '',
    }
  })

  const topVideos = (exp.top_videos || []).map((v, idx) => {
    const style = PLATFORM_STYLE[v.platform] || {
      label: v.platform_label || v.platform,
      bg: '#F1F5F9',
      text: '#334155',
    }
    return {
      rank: idx + 1,
      rankTone: idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : 'normal',
      platformLabel: style.label,
      pillBg: style.bg,
      pillText: style.text,
      gameKey: v.game_key,
      gameName: v.game_name || v.game_key,
      title: v.title || '未命名内容',
      geneLabel: v.gene_label || '',
      playsText: formatNum(v.plays || 0),
      engText: v.engagements > 0 ? `${formatNum(v.engagements)} 互动` : '',
    }
  })

  const exposureVm = {
    totalPosts: Number(exp.total_posts || 0),
    totalPlaysText: formatNum(exp.total_plays || 0),
    studioPlaysText: formatNum(exp.studio_plays || 0),
    engagementsText: formatNum(exp.total_engagements || 0),
    engRateText: exp.avg_engagement_rate != null ? formatRate(exp.avg_engagement_rate) : '-',
    wxSearch48hText: formatNum(exp.wx_search_48h || 0),
    searchPer1kText:
      exp.search_per_1k_plays != null ? `${Number(exp.search_per_1k_plays).toFixed(1)} 人/千播` : '-',
    onlinePlatforms: Number(exp.online_platforms || 0),
    totalPlatforms: Number(exp.total_platforms || 5),
    allOnline: Number(exp.online_platforms || 0) >= Number(exp.total_platforms || 5),
    platforms,
    topVideos,
  }

  const trendRows = bf.daily_trend || []
  const trendLabels = trendRows.map((r) => shortDateLabel(r.date))
  const trendLongLabels = trendRows.map((r) => String(r.date || ''))
  const returningSeries = trendRows.map((r) => Number(r.returning_users || 0))
  const newUsersSeries = trendRows.map((r) => Number(r.new_users || 0))
  const dauSeries = trendRows.map((r) => Number(r.dau || 0))

  const backflowChannels = [
    {
      key: 'revisit',
      label: '下拉/桌面复访',
      valueText: formatNum(ch.revisit_bar_users || 0),
      unit: '人',
      sub: '最近使用与发现页回流',
      tone: 'green',
    },
    {
      key: 'cps_backflow',
      label: 'CPS 30天回流',
      valueText: formatNum(ch.cps_backflow_30d || 0),
      unit: '人',
      sub: '达人/服务商老客召回',
      tone: 'blue',
    },
    {
      key: 'matrix',
      label: '15游矩阵互导',
      valueText: formatNum(ch.studio_matrix_users || 0),
      unit: '人',
      sub: '工作室内部跨游流转',
      tone: 'purple',
    },
    {
      key: 'viral',
      label: '社交分享裂变',
      valueText: formatNum(ch.social_viral_users || 0),
      unit: '人',
      sub: `触发分享 ${formatNum(ch.total_share_cnt || 0)} 次`,
      tone: 'amber',
    },
  ]

  const sortedRawGames = sortGamesList(bf.games || [], sortKey)
  const games = sortedRawGames.map((g) => {
    const adRate = g.ad_exposure_rate
    const adLow = adRate !== null && adRate !== undefined && adRate < 0.65
    return {
      gameKey: g.game_key,
      name: g.display_name || g.game_key,
      mark: String(g.display_name || g.game_key || '?').slice(0, 1),
      icon: icons && typeof icons.iconOf === 'function' ? icons.iconOf(g.game_key) : '',
      newUsers: Number(g.new_users || 0),
      newText: formatNum(g.new_users || 0),
      returningUsers: Number(g.returning_users || 0),
      returningText: formatNum(g.returning_users || 0),
      returningShareText: formatRate(g.returning_share),
      d1Text: formatRate(g.d1_retention),
      d7Text: formatRate(g.d7_retention),
      d1Tone: retentionTone(g.d1_retention, 0.2, 0.08),
      revText: `¥${formatYuan(g.real_revenue_cny || 0)}`,
      rev100Text: `¥${Number(g.rev_per_100_new_cny || 0).toFixed(1)}/百新`,
      adExpText: adRate != null ? `曝光率 ${(adRate * 100).toFixed(0)}%` : '',
      adLow,
      playsText: g.official_plays > 0 ? `内容 ${formatNum(g.official_plays)} 播` : '',
      cpsBackflowText: g.cps_backflow_30d > 0 ? `CPS回流 ${formatNum(g.cps_backflow_30d)}` : '',
      healthTag: g.health_tag || '观察中',
      healthTone: g.health_tone || 'muted',
      healthNote: g.health_note || '',
    }
  })

  const maxSourceUsers = (data.traffic_sources || []).reduce(
    (acc, s) => Math.max(acc, Number(s.new_users || 0)),
    1,
  )
  const trafficSources = (data.traffic_sources || []).map((s) => ({
    key: s.key,
    label: s.label,
    fullLabel: s.full_label,
    usersText: formatNum(s.new_users || 0),
    shareText: `${Number(s.share_pct || 0).toFixed(1)}%`,
    barPct: Math.max(4, Math.round((Number(s.new_users || 0) / maxSourceUsers) * 100)),
    color: s.color || '#64748B',
    highlight: Boolean(s.highlight),
  }))

  const creatorCps = {
    cpsReg30dText: formatNum(pulse.cps_reg_new_30d || 0),
    cpsBackflow30dText: formatNum(pulse.cps_backflow_30d || 0),
    cpsRev30dText: `¥${formatYuan(pulse.cps_rev_30d_cny || 0)}`,
    cpsSvNewText: formatNum(pulse.cps_sv_new_30d || 0),
    cpsFuwuNewText: formatNum(pulse.cps_fuwu_new_30d || 0),
    cpsPartnersCount: Number(pulse.cps_partners_count || 0),
    realCreatorsText: formatNum(pulse.real_creators_count || 0),
    dmSentText: formatNum(pulse.dm_sent_count || 0),
    dmQueuedCount: Number(pulse.dm_queued_count || 0),
    todayDmSentText: formatNum(pulse.today_dm_sent || 0),
    repliedCount: Number(pulse.replied_count || 0),
    unreadCount: Number(pulse.unread_messages_count || 0),
    publishedCount: Number(pulse.published_creators_count || 0),
    topCpsGames: (pulse.top_cps_games || []).map((g) => ({
      gameKey: g.game_key,
      name: g.display_name || g.game_key,
      regText: formatNum(g.reg_new_30d || 0),
      backflowText: formatNum(g.backflow_30d || 0),
      revText: `¥${formatYuan(g.revenue_30d_cny || 0)}`,
      svPctText: g.sv_pct > 0 ? `${g.sv_pct}%` : '-',
    })),
  }

  return {
    hero: heroVm,
    exposure: exposureVm,
    backflow: {
      trendRows,
      trendLabels,
      trendLongLabels,
      returningSeries,
      newUsersSeries,
      dauSeries,
      channels: backflowChannels,
      games,
    },
    trafficSources,
    creatorCps,
  }
}

function buildTrendInspector(trendRows, index) {
  const row = (trendRows || [])[index]
  if (!row) return { show: false }
  const dau = Number(row.dau || 0)
  const ret = Number(row.returning_users || 0)
  const neu = Number(row.new_users || 0)
  const share = dau > 0 ? `${((ret / dau) * 100).toFixed(1)}%` : '0%'
  return {
    show: true,
    title: `${row.date} · 总日活 ${formatNum(dau)} 人`,
    sub: `老客回流 ${formatNum(ret)} 人（${share}） · 新增 ${formatNum(neu)} 人 · 实结 ¥${formatYuan(row.revenue_cny || 0)}`,
  }
}

module.exports = {
  buildHomePublishingStrip,
  buildPublishingViewModel,
  buildTrendInspector,
  sortGamesList,
  retentionTone,
}
