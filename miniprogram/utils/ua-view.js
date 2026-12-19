/**
 * GameOS 移动管理端（幸运呱管理小程序）— 多游戏 × 双平台（微信/抖音）买量实时监盘与安全启停控制视图模型。
 * 严禁使用 ES6 对象/数组展开运算符（...），确保微信开发者工具 enhance/Babel 编译 100% 安全。
 */

const PLATFORM_META = {
  tencent_ads: { label: '腾讯广告', shortLabel: '腾讯', badge: '微', host: 'wechat', tone: 'blue' },
  ocean_engine: { label: '巨量引擎', shortLabel: '巨量', badge: '抖', host: 'douyin', tone: 'orange' },
  wx_mp_boost: { label: '微信加推', shortLabel: '微信加推', badge: '微', host: 'wechat', tone: 'green' },
  kuaishou_ads: { label: '磁力引擎', shortLabel: '快手', badge: '快', host: 'other', tone: 'purple' },
}

const CAMPAIGN_STATUS_META = {
  draft: { label: '草稿暂停', tone: 'amber' },
  approved_paused: { label: '已批待启', tone: 'blue' },
  active: { label: '在投中', tone: 'green' },
  paused: { label: '已暂停', tone: 'muted' },
  killed: { label: '已止损关停', tone: 'red' },
}

const HEALTH_META = {
  cold_start: { label: '冷启保护', tone: 'blue' },
  scaling: { label: '可安全扩量', tone: 'green' },
  healthy: { label: '平稳运行', tone: 'green' },
  watch: { label: '持续观察', tone: 'amber' },
  kill_alert: { label: '触达止损线', tone: 'red' },
  fatigue: { label: '素材衰减', tone: 'amber' },
}

const REMOTE_BADGE_TONE = {
  pending: 'amber',
  approved: 'green',
  rejected: 'red',
  paused: 'muted',
  ended: 'muted',
  unknown: 'muted',
}

const VERDICT_META = {
  winner: { label: '赢家基因', tone: 'green' },
  loser: { label: '止损淘汰', tone: 'red' },
  fatigue: { label: '素材衰退', tone: 'amber' },
  learning: { label: '样本采集中', tone: 'blue' },
}

const DECISION_META = {
  emergency_pause: { label: '异常熔断', tone: 'red' },
  kill: { label: '48h 止损', tone: 'red' },
  kill_underperformer: { label: '单创意止损', tone: 'red' },
  scale_budget: { label: '安全扩量', tone: 'green' },
  refresh_creative: { label: '素材换代', tone: 'amber' },
  creative_fatigue: { label: '创意衰退', tone: 'amber' },
  promote_creative: { label: '素材晋升', tone: 'purple' },
}

const AUDIT_ACTION_META = {
  'campaign:create_draft': { label: '新建计划草稿', tone: 'muted' },
  'campaign:push_remote_tencent_adgroup': { label: '推腾讯建组', tone: 'blue' },
  'campaign:push_remote_ocean_promotion': { label: '推巨量建单', tone: 'orange' },
  'campaign:approve_launch': { label: '批复启动', tone: 'green' },
  'campaign:scale_budget': { label: '调整预算', tone: 'amber' },
  'campaign:update_bid': { label: '调整出价', tone: 'blue' },
  'campaign:pause': { label: '暂停计划', tone: 'amber' },
  'campaign:kill': { label: '止损关停', tone: 'red' },
  'campaign:approve_launch_remote_failed': { label: '启动远端失败', tone: 'red' },
  'campaign:pause_remote_failed': { label: '暂停远端失败', tone: 'red' },
  'campaign:kill_remote_failed': { label: '关停远端失败', tone: 'red' },
  'campaign:scale_budget_remote_failed': { label: '调预算失败', tone: 'red' },
  'campaign:update_bid_remote_failed': { label: '调出价失败', tone: 'red' },
  'decision:approve': { label: '批准决策', tone: 'green' },
  'decision:reject': { label: '驳回建议', tone: 'muted' },
  'decision:auto_emergency_pause_executed': { label: '自动熔断止血', tone: 'red' },
  'account:create_account': { label: '新增投放户', tone: 'blue' },
  'account:update_account': { label: '更新投放户', tone: 'blue' },
  'account:delete_account': { label: '移除投放户', tone: 'muted' },
  'account:oauth_connected': { label: 'OAuth 连通', tone: 'green' },
  'operator:tencent_operator_profile_saved': { label: '登记投手', tone: 'purple' },
  'operator:tencent_user_token_verified': { label: '投手实名生效', tone: 'green' },
  'operator:delete_operator': { label: '移除投手', tone: 'muted' },
  'metrics:import_csv': { label: '导入消耗报表', tone: 'blue' },
}

function num(v, fallback) {
  const n = Number(v)
  return Number.isFinite(n) ? n : (fallback || 0)
}

function pad2(n) {
  return String(n < 10 ? '0' + n : n)
}

function fmtMoney(v) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '—'
  const n = Number(v)
  if (Math.abs(n) >= 10000) return '¥' + (n / 10000).toFixed(2) + 'w'
  return '¥' + n.toFixed(2)
}

function fmtCompactMoney(v) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '¥0'
  const n = Number(v)
  if (Math.abs(n) >= 10000) return '¥' + (n / 10000).toFixed(1) + 'w'
  if (Math.abs(n) >= 100) return '¥' + n.toFixed(0)
  return '¥' + n.toFixed(2)
}

function fmtCpi(v) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '—'
  const n = Number(v)
  if (n > 0 && n < 0.05) return '¥' + n.toFixed(3)
  return fmtMoney(n)
}

function fmtInt(v) {
  const n = Math.round(num(v, 0))
  if (n >= 100000) return (n / 10000).toFixed(1) + 'w'
  if (n >= 10000) return (n / 10000).toFixed(2) + 'w'
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function fmtPct(v, digits) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '—'
  const d = digits !== undefined ? digits : 1
  return (Number(v) * 100).toFixed(d) + '%'
}

function fmtTime(ts) {
  const n = Number(ts)
  if (!n || !Number.isFinite(n)) return '—'
  const d = new Date(n)
  if (Number.isNaN(d.getTime())) return '—'
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes())
}

function fmtClock(ts) {
  const n = Number(ts)
  if (!n || !Number.isFinite(n)) return ''
  const d = new Date(n)
  if (Number.isNaN(d.getTime())) return ''
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds())
}

function hostOfPlatform(platform) {
  if (platform === 'ocean_engine' || platform === 'douyin') return 'douyin'
  return 'wechat'
}

function matchesPlatform(platform, filter) {
  if (!filter || filter === 'all') return true
  return hostOfPlatform(platform) === filter
}

function shortCreativeLabel(name, id) {
  const s = String(name || '')
  const m = s.match(/_([A-Z])_\d{4}$/)
  const tail = String(id || '').slice(-4)
  if (m) return m[1] + '版 #' + tail
  return '#' + String(id || '').slice(-5)
}

function formatAuditAction(entityType, action) {
  const raw = String(entityType || '') + ':' + String(action || '')
  const hit = AUDIT_ACTION_META[raw]
  if (hit) return { label: hit.label, tone: hit.tone, raw: raw }
  return { label: String(action || raw), tone: 'blue', raw: raw }
}

function formatActor(actor) {
  const s = String(actor || '').trim()
  if (!s || s === 'owner') return '系统负责人'
  return s
}

function formatRemoteDelivery(rd) {
  if (!rd || typeof rd !== 'object') return null
  const badge = String(rd.delivery_badge || 'unknown')
  const tone = REMOTE_BADGE_TONE[badge] || 'muted'
  const rawCreatives = Array.isArray(rd.creatives) ? rd.creatives : []
  const creatives = []
  const pendingElemMap = {}
  const rejectedReasons = []

  for (let i = 0; i < rawCreatives.length; i += 1) {
    const cr = rawCreatives[i] || {}
    const cBadge = String(cr.review_badge || 'unknown')
    const cTone = REMOTE_BADGE_TONE[cBadge] || 'muted'
    const cId = String(cr.dynamic_creative_id || '')
    const cName = String(cr.name || '')
    const shortName = shortCreativeLabel(cName, cId)
    const pElems = Array.isArray(cr.pending_elements) ? cr.pending_elements : []
    for (let j = 0; j < pElems.length; j += 1) {
      pendingElemMap[pElems[j]] = true
    }
    const rElems = Array.isArray(cr.rejected_elements) ? cr.rejected_elements : []
    const rTexts = []
    for (let k = 0; k < rElems.length; k += 1) {
      const re = rElems[k] || {}
      const txt = (re.element_type ? re.element_type + ': ' : '') + (re.reason || '未通过')
      rTexts.push(txt)
      rejectedReasons.push(shortName + ' ' + txt)
    }
    creatives.push({
      id: cId,
      shortName: shortName,
      name: cName,
      videoId: String(cr.video_id || ''),
      badge: cBadge,
      tone: cTone,
      label: String(cr.review_label || cBadge),
      pendingText: pElems.join('、'),
      rejectText: rTexts.join('；'),
    })
  }

  const pendingElemList = Object.keys(pendingElemMap)
  const begin = String(rd.begin_date || '')
  const end = String(rd.end_date || '')
  const scheduleText = begin && end ? begin.slice(5) + ' ~ ' + end.slice(5) : ''
  const bidSummary = String(rd.bid_summary || '').trim()
  const bidText = rd.bid_amount_fen !== null && rd.bid_amount_fen !== undefined
    ? '¥' + (Number(rd.bid_amount_fen) / 100).toFixed(2) + '/次'
    : ''

  return {
    remoteId: String(rd.remote_campaign_id || ''),
    badge: badge,
    tone: tone,
    label: String(rd.delivery_label || '状态同步中'),
    systemStatus: String(rd.system_status || ''),
    dailyBudgetText: rd.daily_budget_cny ? '¥' + Number(rd.daily_budget_cny).toFixed(0) + '/天' : '',
    scheduleText: scheduleText,
    bidText: bidText,
    bidSummary: bidSummary,
    creativesTotal: num(rd.creatives_total, creatives.length),
    creativesApproved: num(rd.creatives_approved, 0),
    creativesPending: num(rd.creatives_pending, 0),
    creativesRejected: num(rd.creatives_rejected, 0),
    pendingElementsText: pendingElemList.join('、'),
    rejectedReasonText: rejectedReasons.join('；'),
    fetchedAtText: fmtClock(rd.fetched_at),
    creatives: creatives,
  }
}

function buildHourlyBarsFromSeries(rawHourly, currentHour) {
  const list = Array.isArray(rawHourly) ? rawHourly : []
  let maxHrImp = 0
  let maxHrSpend = 0
  for (let i = 0; i < list.length; i += 1) {
    const h = list[i] || {}
    if (num(h.impressions) > maxHrImp) maxHrImp = num(h.impressions)
    if (num(h.spend_cny) > maxHrSpend) maxHrSpend = num(h.spend_cny)
  }
  const hourlyBars = []
  let defaultHourIdx = -1
  let hasAnyHourlyData = false
  for (let i = 0; i < list.length; i += 1) {
    const h = list[i] || {}
    const hImp = num(h.impressions)
    const hClk = num(h.clicks)
    const hSpend = num(h.spend_cny)
    const hConv = num(h.conversions)
    const hasData = hImp > 0 || hSpend > 0 || hConv > 0
    if (hasData) {
      defaultHourIdx = i
      hasAnyHourlyData = true
    }
    let barPct = 4
    if (hasData) {
      const ratio = maxHrImp > 0 ? (hImp / maxHrImp) : (maxHrSpend > 0 ? (hSpend / maxHrSpend) : 0)
      barPct = Math.max(14, Math.min(100, Math.round(ratio * 100)))
    }
    const hourNum = num(h.hour, i)
    hourlyBars.push({
      idx: i,
      hour: hourNum,
      label: String(h.label || pad2(hourNum) + '时'),
      shortLabel: pad2(hourNum),
      spendText: fmtMoney(hSpend),
      impressionsText: fmtInt(hImp),
      clicksText: fmtInt(hClk),
      ctrText: fmtPct(h.ctr, 1),
      convText: fmtInt(hConv),
      hasData: hasData,
      isRecent: hourNum >= Math.max(0, currentHour - 2),
      barPct: barPct,
    })
  }
  if (defaultHourIdx < 0 && hourlyBars.length > 0) defaultHourIdx = hourlyBars.length - 1
  return {
    hourlyBars: hourlyBars,
    defaultHourIdx: defaultHourIdx,
    hasAnyHourlyData: hasAnyHourlyData,
  }
}

function formatMatrixPlatformSlot(rawSlot, hostPlat) {
  const s = rawSlot || {}
  const hasCamps = Boolean(s.has_campaigns) || num(s.active_count) > 0 || num(s.draft_count) > 0 || num(s.window_spend_cny) > 0 || num(s.today_spend_cny) > 0
  const activeCnt = num(s.active_count)
  const draftCnt = num(s.draft_count)
  const badge = s.alert_badge || null
  let statusTone = 'muted'
  let statusLabel = s.alert_label || '未开投'
  if (badge === 'rejected') {
    statusTone = 'red'
  } else if (badge === 'pending') {
    statusTone = 'amber'
  } else if (activeCnt > 0) {
    statusTone = 'green'
    if (!s.alert_label || s.alert_label === '过审投放中（3/3过审）') statusLabel = '在投 ' + activeCnt + '组'
  } else if (draftCnt > 0) {
    statusTone = 'amber'
    statusLabel = '草稿 ' + draftCnt + '组'
  } else if (!hasCamps) {
    statusTone = 'muted'
    statusLabel = '未开投'
  }

  const todaySpend = num(s.today_spend_cny)
  const winSpend = Math.max(todaySpend, num(s.window_spend_cny))
  const budget = num(s.daily_budget_cny)
  const winNew = Math.max(num(s.today_new_users), num(s.window_new_users))
  const estRev = num(s.est_d0_ad_rev_cny)
  const adShows = num(s.rewarded_ad_shows)
  const l1Users = num(s.level1_clear_users)
  const l1Rate = s.level1_clear_rate !== null && s.level1_clear_rate !== undefined ? Number(s.level1_clear_rate) : null
  const d0Roas = s.est_d0_roas !== null && s.est_d0_roas !== undefined ? Number(s.est_d0_roas) : null
  const d1Roas = s.d1_roas !== null && s.d1_roas !== undefined ? Number(s.d1_roas) : null

  return {
    platform: hostPlat,
    badgeChar: hostPlat === 'douyin' ? '抖' : '微',
    platformTitle: hostPlat === 'douyin' ? '抖音 · 巨量' : '微信 · 腾讯',
    tone: hostPlat === 'douyin' ? 'orange' : 'blue',
    hasCampaigns: hasCamps,
    activeCount: activeCnt,
    draftCount: draftCnt,
    statusLabel: statusLabel,
    statusTone: statusTone,
    todaySpendNum: todaySpend,
    windowSpendNum: winSpend,
    dailyBudgetNum: budget,
    todaySpendText: fmtCompactMoney(todaySpend),
    budgetText: budget > 0 ? '¥' + budget.toFixed(0) : '—',
    spendCapText: hasCamps ? (fmtCompactMoney(todaySpend) + (budget > 0 ? '/' + budget.toFixed(0) : '')) : '—',
    newUsersNum: winNew,
    newUsersText: hasCamps ? (fmtInt(winNew) + '人') : '—',
    cpiText: s.cpi_cny !== null && s.cpi_cny !== undefined ? fmtCpi(s.cpi_cny) : '—',
    newCpiText: hasCamps ? (fmtInt(winNew) + '人 · ' + (s.cpi_cny !== null && s.cpi_cny !== undefined ? fmtCpi(s.cpi_cny) : '—')) : '—',
    estRevText: fmtCompactMoney(estRev),
    adShowsText: fmtInt(adShows) + '次',
    roasOrRevText: d0Roas !== null
      ? ('估' + fmtPct(d0Roas, 0))
      : d1Roas !== null
        ? ('D1 ' + fmtPct(d1Roas, 0))
        : (estRev > 0 ? fmtCompactMoney(estRev) : (hasCamps ? '待回血' : '—')),
    level1Text: l1Users > 0 ? (fmtInt(l1Users) + '人' + (l1Rate !== null ? ' (' + fmtPct(l1Rate, 0) + ')' : '')) : '待开测',
    rawHourly: Array.isArray(s.hourly_series) ? s.hourly_series : [],
  }
}

function buildUaCockpitViewModel(raw, opts) {
  const options = opts || {}
  const icons = options.icons
  const findGame = options.findGame
  const platformFilter = options.platformFilter || 'all'
  const gameFilter = options.gameFilter || 'all'
  const statusFilter = options.statusFilter || 'all'
  const expandedMap = options.expandedCampaignIds || {}

  const data = raw || {}
  const sum = data.summary || {}
  const rawCampaigns = Array.isArray(data.campaigns) ? data.campaigns : []
  const rawAccounts = Array.isArray(data.accounts) ? data.accounts : []
  const rawRace = Array.isArray(data.creative_race) ? data.creative_race : []
  const rawDecisions = Array.isArray(data.decisions) ? data.decisions : []
  const rawAudit = Array.isArray(data.audit_logs) ? data.audit_logs : []
  const rawOps = Array.isArray(data.operator_sessions) ? data.operator_sessions : []
  const rawSeries = Array.isArray(data.daily_series) ? data.daily_series : []
  const pb = data.postback_health || {}
  const lp = data.live_pulse && typeof data.live_pulse === 'object' ? data.live_pulse : null

  function resolveGameName(gameKey) {
    if (findGame) {
      const g = findGame(gameKey)
      if (g && g.displayName) return g.displayName
    }
    return gameKey || '未归属'
  }

  function resolveIcon(gameKey) {
    if (icons && icons.displaySrc) return icons.displaySrc(gameKey)
    return ''
  }

  // Index real-time today 4-layer game funnels by game_key:host_platform
  const funnelByKey = {}
  const rawFunnels = lp && Array.isArray(lp.game_funnels) ? lp.game_funnels : []
  for (let i = 0; i < rawFunnels.length; i += 1) {
    const f = rawFunnels[i] || {}
    const fk = String(f.game_key || '') + ':' + String(f.platform || 'wechat')
    const bootU = num(f.boot_users)
    const fsU = num(f.first_screen_users)
    const btU = num(f.battle_enter_users)
    const ftU = num(f.first_touch_users)
    const l1U = num(f.level1_clear_users)
    const adShows = num(f.rewarded_ad_shows)
    const adUsers = num(f.rewarded_ad_users)
    const estRev = num(f.estimated_d0_ad_rev_cny)
    const adExp = f.ad_exposure_rate !== null && f.ad_exposure_rate !== undefined ? Number(f.ad_exposure_rate) : null
    funnelByKey[fk] = {
      hasData: bootU > 0 || fsU > 0 || adShows > 0,
      bootUsers: bootU,
      bootUsersText: fmtInt(bootU),
      firstScreenUsersText: fmtInt(fsU),
      firstScreenRateText: fmtPct(f.first_screen_rate, 0),
      battleEnterUsersText: fmtInt(btU),
      firstTouchUsersText: fmtInt(ftU),
      firstTouchRateText: fmtPct(f.first_touch_rate, 0),
      level1ClearUsers: l1U,
      level1ClearUsersText: fmtInt(l1U),
      level1ClearRate: f.level1_clear_rate !== null && f.level1_clear_rate !== undefined ? Number(f.level1_clear_rate) : null,
      level1ClearRateText: fmtPct(f.level1_clear_rate, 1),
      rewardedUsersText: fmtInt(adUsers),
      rewardedShows: adShows,
      rewardedShowsText: fmtInt(adShows) + '次',
      estRevNum: estRev,
      estRevText: fmtMoney(estRev),
      adExposureRateText: adExp !== null ? fmtPct(adExp, 0) : '',
      adExposureWarn: adExp !== null && adExp < 0.75,
    }
  }

  // Index accounts by id so every campaign card and launch modal shows real account cash & cap
  const accountById = {}
  for (let i = 0; i < rawAccounts.length; i += 1) {
    const a = rawAccounts[i] || {}
    if (a.id !== undefined && a.id !== null) {
      accountById[a.id] = a
    }
  }

  // Build full campaign models first (so global counts, matrix fallback, and filtered slices stay 100% consistent)
  const allCampaigns = []
  const allAuditAlerts = []
  const activeCampaignsGlobal = []
  let globalPendingReview = 0
  let globalRejectedReview = 0

  for (let i = 0; i < rawCampaigns.length; i += 1) {
    const c = rawCampaigns[i] || {}
    const pm = PLATFORM_META[c.platform] || { label: c.platform || '未知', shortLabel: c.platform || '未知', badge: '广', host: 'wechat', tone: 'muted' }
    const sm = CAMPAIGN_STATUS_META[c.status] || { label: c.status || '未知', tone: 'muted' }
    const m = c.metrics || {}
    const hm = HEALTH_META[m.health_tag] || { label: '冷启观察', tone: 'blue' }
    const rd = formatRemoteDelivery(c.remote_delivery)
    const gName = resolveGameName(c.game_key)
    const hostPlat = hostOfPlatform(c.platform)
    const liveFunnel = funnelByKey[String(c.game_key || '') + ':' + hostPlat] || null

    if (c.status === 'active' && rd) {
      if (rd.badge === 'pending') globalPendingReview += 1
      if (rd.badge === 'rejected') globalRejectedReview += 1
      if (rd.badge === 'pending' || rd.badge === 'rejected' || rd.badge === 'approved') {
        const isPending = rd.badge === 'pending'
        const isRejected = rd.badge === 'rejected'
        const platTagName = hostPlat === 'douyin' ? '巨量官方' : '腾讯官方'
        let hintText = ''
        if (isRejected) {
          hintText = rd.rejectedReasonText || '存在创意审核未通过，请查看下方明细'
        } else if (isPending) {
          hintText = (rd.pendingElementsText
            ? '文案/封面/组件已过审，当前仅「' + rd.pendingElementsText + '」待审'
            : '广告组已开启，等待创意审核通过后自动起投') + '（期间 ¥0 消耗）'
        } else {
          hintText = '创意已过审并进入实时投放，GameOS 每 3 分钟自动巡检消耗与 6 道硬止损红线'
        }
        allAuditAlerts.push({
          campaignId: c.id,
          gameKey: c.game_key || '',
          platform: c.platform || 'tencent_ads',
          hostPlatform: hostPlat,
          campaignName: c.campaign_name || gName,
          gameName: gName,
          remoteId: rd.remoteId,
          badge: rd.badge,
          tone: rd.tone,
          title: (isRejected ? '审核拒审' : isPending ? platTagName + '审核中' : '过审投放中') + ' · ' + gName,
          metaText: [
            rd.remoteId ? '组 #' + rd.remoteId : '',
            rd.dailyBudgetText || ('¥' + num(c.daily_budget_cny).toFixed(0) + '/天'),
            rd.scheduleText ? '排期 ' + rd.scheduleText : '',
            rd.bidText ? '出价 ' + rd.bidText : '',
          ].filter(Boolean).join(' · '),
          hintText: hintText,
          fetchedAtText: rd.fetchedAtText,
          creatives: rd.creatives,
        })
      }
    }

    const fundingLabel = c.funding_source === 'incentive_credit'
      ? '180天广告金'
      : c.funding_source === 'mixed'
        ? '混合资金'
        : '现金'

    const summaryFootParts = []
    if (rd) summaryFootParts.push(rd.label)
    else summaryFootParts.push(sm.label)
    if (liveFunnel && liveFunnel.hasData) {
      summaryFootParts.push('1-1通关 ' + liveFunnel.level1ClearRateText)
      summaryFootParts.push('回血 ' + liveFunnel.estRevText)
    } else if (c.status === 'draft') {
      summaryFootParts.push('未推送远端 · ¥0消耗')
    }

    const spendNum = num(m.spend_cny)
    const impNum = num(m.impressions)
    const clkNum = num(m.clicks)
    const ctrNum = m.ctr !== null && m.ctr !== undefined ? Number(m.ctr) : (impNum > 0 ? clkNum / impNum : null)
    const platConvNum = num(m.platform_conversions)
    const cpmNum = impNum > 0 && spendNum > 0 ? (spendNum / impNum) * 1000 : null
    const cpmWarn = spendNum >= 15 && impNum >= 30 && cpmNum !== null && cpmNum > 100
    const ctrWarn = spendNum >= 10 && impNum >= 50 && ctrNum !== null && ctrNum > 0.25
    const platCpaNum = platConvNum > 0 && spendNum > 0 ? (spendNum / platConvNum) : null
    const riskParts = []
    if (cpmWarn) riskParts.push('CPM ¥' + cpmNum.toFixed(0) + ' 偏贵(>¥100)')
    if (ctrWarn) riskParts.push('CTR ' + (ctrNum * 100).toFixed(1) + '% 疑似联盟误触')
    const remoteIdStr = String(c.remote_campaign_id || '').trim()
    const accObj = c.account_id ? accountById[c.account_id] : null
    const statusStr = c.status || 'draft'
    const canPause = statusStr === 'active'
    const canLaunch = (statusStr === 'paused' || statusStr === 'approved_paused' || statusStr === 'draft') && Boolean(remoteIdStr)
    const isLocalDraftOnly = statusStr === 'draft' && !remoteIdStr
    const bidDisplayText = (rd && (rd.bidSummary || rd.bidText))
      ? (rd.bidSummary || ('出价 ' + rd.bidText))
      : ('目标 CPI ≤ ¥' + num(c.target_cpi_cny).toFixed(2))

    if (canPause) {
      activeCampaignsGlobal.push({
        id: c.id,
        gameName: gName,
        platformLabel: hostPlat === 'douyin' ? '巨量·抖音' : '腾讯·微信',
        campaignName: c.campaign_name || '未命名计划',
        spendText: fmtMoney(spendNum),
      })
    }

    allCampaigns.push({
      id: c.id,
      campaignName: c.campaign_name || '未命名计划',
      gameKey: c.game_key || '',
      gameName: gName,
      icon: resolveIcon(c.game_key),
      mark: String(gName || '?').slice(0, 1),
      platform: c.platform || 'tencent_ads',
      hostPlatform: hostPlat,
      platformBadge: pm.badge,
      platformLabel: pm.shortLabel,
      platformFullLabel: hostPlat === 'douyin' ? '巨量 · 抖音' : '腾讯 · 微信',
      platformTone: pm.tone,
      poolLabel: c.pool_type === 'scale_pool' ? '放量池' : '测款池',
      fundingLabel: fundingLabel,
      status: statusStr,
      statusLabel: sm.label,
      statusTone: sm.tone,
      healthLabel: hm.label,
      healthTone: hm.tone,
      dailyBudgetNum: num(c.daily_budget_cny),
      dailyBudgetText: '¥' + num(c.daily_budget_cny).toFixed(0) + '/天',
      targetCpiText: 'CPI ≤ ¥' + num(c.target_cpi_cny).toFixed(2),
      targetD1Text: 'D1 ≥ ' + Math.round(num(c.target_d1_roas) * 100) + '%',
      bidDisplayText: bidDisplayText,
      accountName: accObj ? String(accObj.account_name || '') : '',
      accountCashText: accObj ? fmtMoney(accObj.cash_balance_cny) : '—',
      accountCapText: accObj && num(accObj.daily_budget_cap_cny) > 0 ? ('¥' + num(accObj.daily_budget_cap_cny).toFixed(0) + '/天') : '—',
      remoteId: remoteIdStr,
      remoteIdShort: remoteIdStr ? ('#' + remoteIdStr) : '未推远端',
      remoteDelivery: rd,
      liveFunnel: liveFunnel,
      canPause: canPause,
      canLaunch: canLaunch,
      isLocalDraftOnly: isLocalDraftOnly,
      hasSpend: spendNum > 0 || impNum > 0,
      spendNum: spendNum,
      cashSpendNum: num(m.cash_spend_cny),
      incentiveSpendNum: num(m.incentive_spend_cny),
      impressionsNum: impNum,
      clicksNum: clkNum,
      platformConvNum: platConvNum,
      cpmNum: cpmNum,
      cpmText: cpmNum !== null ? ('¥' + (cpmNum >= 100 ? cpmNum.toFixed(0) : cpmNum.toFixed(1))) : '—',
      cpmWarn: cpmWarn,
      ctrWarn: ctrWarn,
      riskAlertText: riskParts.join(' · '),
      d1RevNum: num(m.d1_revenue_cny),
      d7RevNum: num(m.d7_revenue_cny),
      spendText: fmtMoney(spendNum),
      cashSpendText: fmtMoney(num(m.cash_spend_cny)),
      impressionsText: fmtInt(impNum),
      clicksText: fmtInt(clkNum),
      ctrText: fmtPct(ctrNum, 1),
      platformConvText: fmtInt(platConvNum) + '人',
      platformCpaText: platCpaNum !== null ? fmtCpi(platCpaNum) : '—',
      newUsersNum: num(m.attributed_new_users),
      newUsersText: fmtInt(m.attributed_new_users),
      cpiText: m.cpi_cny !== null && m.cpi_cny !== undefined ? fmtCpi(m.cpi_cny) : '—',
      d1RevText: fmtMoney(num(m.d1_revenue_cny)),
      d1RetText: fmtPct(m.d1_retention_rate, 1),
      d1RoasText: fmtPct(m.naked_d1_roas, 1),
      d7RoasText: fmtPct(m.naked_d7_roas, 1),
      blendedD7RoasText: fmtPct(m.blended_d7_roas_with_incentive, 1),
      hoursLiveText: num(m.hours_live) > 0 ? num(m.hours_live).toFixed(1) + 'h' : '待起投',
      summaryFootText: summaryFootParts.join(' · '),
      expanded: Boolean(expandedMap[c.id]),
    })
  }

  // Sort campaigns for executive clarity: Active burning plans FIRST -> Pushed remote plans by spend DESC -> Local drafts last
  allCampaigns.sort(function (a, b) {
    const rankA = a.status === 'active' ? 0 : (a.remoteId ? 1 : 2)
    const rankB = b.status === 'active' ? 0 : (b.remoteId ? 1 : 2)
    if (rankA !== rankB) return rankA - rankB
    if (b.spendNum !== a.spendNum) return b.spendNum - a.spendNum
    return num(b.id) - num(a.id)
  })

  // Build Multi-Game × Dual-Platform Matrix (prefer backend live_pulse.by_game; fallback synthesize from campaigns)
  const rawByGame = lp && Array.isArray(lp.by_game) && lp.by_game.length ? lp.by_game : null
  const fullGameMatrix = []
  if (rawByGame) {
    for (let i = 0; i < rawByGame.length; i += 1) {
      const g = rawByGame[i] || {}
      const gk = String(g.game_key || '')
      const gName = g.display_name || resolveGameName(gk)
      const wxSlot = formatMatrixPlatformSlot(g.wechat, 'wechat')
      const dySlot = formatMatrixPlatformSlot(g.douyin, 'douyin')
      fullGameMatrix.push({
        gameKey: gk,
        displayName: gName,
        icon: resolveIcon(gk),
        mark: String(gName || '?').slice(0, 1),
        activeCount: num(g.active_count),
        draftCount: num(g.draft_count),
        todaySpendNum: num(g.today_spend_cny),
        windowSpendNum: num(g.window_spend_cny),
        todayBudgetNum: num(g.today_daily_budget_cny),
        todaySpendText: fmtCompactMoney(num(g.today_spend_cny)),
        windowSpendText: fmtCompactMoney(num(g.window_spend_cny)),
        todayBudgetText: num(g.today_daily_budget_cny) > 0 ? '¥' + num(g.today_daily_budget_cny).toFixed(0) + '/天' : '未开投',
        todayEstRevText: fmtCompactMoney(num(g.today_est_d0_ad_rev_cny)),
        hasAlert: Boolean(g.has_alert),
        alertTone: g.alert_tone || 'muted',
        alertText: String(g.alert_text || '待启动'),
        wechat: wxSlot,
        douyin: dySlot,
        showWechat: platformFilter !== 'douyin',
        showDouyin: platformFilter !== 'wechat',
        rawHourly: Array.isArray(g.hourly_series) ? g.hourly_series : [],
      })
    }
  } else {
    // Fallback synthesis for older server responses without live_pulse.by_game
    const byGameMap = {}
    const order = []
    for (let i = 0; i < allCampaigns.length; i += 1) {
      const c = allCampaigns[i]
      if (c.status === 'killed' && c.spendNum <= 0) continue
      if (!byGameMap[c.gameKey]) {
        byGameMap[c.gameKey] = { wx: [], dy: [] }
        order.push(c.gameKey)
      }
      if (c.hostPlatform === 'douyin') byGameMap[c.gameKey].dy.push(c)
      else byGameMap[c.gameKey].wx.push(c)
    }
    for (let i = 0; i < order.length; i += 1) {
      const gk = order[i]
      const pair = byGameMap[gk]
      const gName = resolveGameName(gk)
      function synthRawSlot(list, hp) {
        let act = 0
        let dr = 0
        let spend = 0
        let newU = 0
        let budget = 0
        let badge = null
        let label = '未开投'
        for (let k = 0; k < list.length; k += 1) {
          const item = list[k]
          spend += item.spendNum
          newU += item.newUsersNum
          if (item.status === 'active') {
            act += 1
            budget += item.dailyBudgetNum
            if (item.remoteDelivery) {
              badge = item.remoteDelivery.badge
              label = item.remoteDelivery.label
            } else {
              badge = 'approved'
              label = '在投 ' + act + '组'
            }
          } else if (item.status === 'draft' || item.status === 'approved_paused') {
            dr += 1
            if (act === 0) {
              budget += item.dailyBudgetNum
              label = '草稿 ' + dr + '组'
            }
          }
        }
        const f = funnelByKey[gk + ':' + hp] || null
        return {
          has_campaigns: list.length > 0,
          active_count: act,
          draft_count: dr,
          daily_budget_cny: budget,
          today_spend_cny: spend,
          window_spend_cny: spend,
          today_new_users: newU,
          window_new_users: newU,
          cpi_cny: newU > 0 && spend > 0 ? (spend / newU) : null,
          est_d0_ad_rev_cny: f ? f.estRevNum : 0,
          rewarded_ad_shows: f ? f.rewardedShows : 0,
          level1_clear_users: f ? f.level1ClearUsers : 0,
          level1_clear_rate: f ? f.level1ClearRate : null,
          est_d0_roas: spend > 0 && f && f.estRevNum > 0 ? (f.estRevNum / spend) : null,
          alert_badge: badge,
          alert_label: label,
          hourly_series: [],
        }
      }
      const wxSlot = formatMatrixPlatformSlot(synthRawSlot(pair.wx, 'wechat'), 'wechat')
      const dySlot = formatMatrixPlatformSlot(synthRawSlot(pair.dy, 'douyin'), 'douyin')
      const actTot = wxSlot.activeCount + dySlot.activeCount
      const drTot = wxSlot.draftCount + dySlot.draftCount
      let aTone = 'muted'
      let aText = '待启动'
      let hasAlert = false
      if (wxSlot.statusTone === 'red' || dySlot.statusTone === 'red') {
        aTone = 'red'
        aText = wxSlot.statusTone === 'red' ? ('微:' + wxSlot.statusLabel) : ('抖:' + dySlot.statusLabel)
        hasAlert = true
      } else if (wxSlot.statusTone === 'amber' && wxSlot.activeCount > 0) {
        aTone = 'amber'
        aText = '微审核中'
        hasAlert = true
      } else if (dySlot.statusTone === 'amber' && dySlot.activeCount > 0) {
        aTone = 'amber'
        aText = '抖审核中'
        hasAlert = true
      } else if (actTot > 0) {
        aTone = 'green'
        aText = wxSlot.activeCount > 0 && dySlot.activeCount > 0 ? '双端在投' : (wxSlot.activeCount > 0 ? '微信在投' : '抖音在投')
      } else if (drTot > 0) {
        aTone = 'amber'
        aText = '待启 ' + drTot + '组'
      }
      const totSpend = wxSlot.todaySpendNum + dySlot.todaySpendNum
      const totBudget = (wxSlot.activeCount > 0 ? wxSlot.dailyBudgetNum : 0) + (dySlot.activeCount > 0 ? dySlot.dailyBudgetNum : 0)
      fullGameMatrix.push({
        gameKey: gk,
        displayName: gName,
        icon: resolveIcon(gk),
        mark: String(gName || '?').slice(0, 1),
        activeCount: actTot,
        draftCount: drTot,
        todaySpendNum: totSpend,
        windowSpendNum: wxSlot.windowSpendNum + dySlot.windowSpendNum,
        todayBudgetNum: totBudget,
        todaySpendText: fmtCompactMoney(totSpend),
        windowSpendText: fmtCompactMoney(wxSlot.windowSpendNum + dySlot.windowSpendNum),
        todayBudgetText: totBudget > 0 ? '¥' + totBudget.toFixed(0) + '/天' : '未开投',
        todayEstRevText: fmtCompactMoney(0),
        hasAlert: hasAlert,
        alertTone: aTone,
        alertText: aText,
        wechat: wxSlot,
        douyin: dySlot,
        showWechat: platformFilter !== 'douyin',
        showDouyin: platformFilter !== 'wechat',
        rawHourly: [],
      })
    }
  }

  // Filter gameMatrix by platformFilter when user explicitly picks 微信 or 抖音
  const gameMatrix = fullGameMatrix.filter(function (g) {
    if (platformFilter === 'wechat') return g.wechat.hasCampaigns || g.wechat.todaySpendNum > 0
    if (platformFilter === 'douyin') return g.douyin.hasCampaigns || g.douyin.todaySpendNum > 0
    return true
  })

  // Horizontal game chips (always built from fullGameMatrix so user can jump across all games easily)
  const gameChips = [
    {
      key: 'all',
      label: '全部游戏',
      countText: String(fullGameMatrix.length),
      tone: 'all',
      icon: '',
      mark: '全',
      active: gameFilter === 'all',
    },
  ]
  for (let i = 0; i < fullGameMatrix.length; i += 1) {
    const gm = fullGameMatrix[i]
    gameChips.push({
      key: gm.gameKey,
      label: gm.displayName,
      countText: gm.activeCount > 0 ? String(gm.activeCount) : (gm.draftCount > 0 ? '草' : ''),
      tone: gm.alertTone,
      icon: gm.icon,
      mark: gm.mark,
      active: gameFilter === gm.gameKey,
    })
  }

  // Focused single game (when gameFilter !== 'all')
  let focusedGame = null
  if (gameFilter !== 'all') {
    for (let i = 0; i < fullGameMatrix.length; i += 1) {
      if (fullGameMatrix[i].gameKey === gameFilter) {
        focusedGame = fullGameMatrix[i]
        break
      }
    }
  }

  // Apply (platformFilter, gameFilter) first, compute statusTabs counts, then apply statusFilter
  const scopedCampaigns = allCampaigns.filter(function (c) {
    if (!matchesPlatform(c.platform, platformFilter)) return false
    if (gameFilter !== 'all' && c.gameKey !== gameFilter) return false
    return true
  })

  let stActive = 0
  let stPaused = 0
  let stDraft = 0
  for (let i = 0; i < scopedCampaigns.length; i += 1) {
    const st = scopedCampaigns[i].status
    if (st === 'active') stActive += 1
    else if (st === 'paused' || st === 'killed') stPaused += 1
    else stDraft += 1
  }
  const statusTabs = [
    { key: 'all', label: '全部', count: scopedCampaigns.length },
    { key: 'active', label: '在投中', count: stActive },
    { key: 'paused', label: '已暂停', count: stPaused },
    { key: 'draft', label: '草稿', count: stDraft },
  ]

  const campaigns = scopedCampaigns.filter(function (c) {
    if (statusFilter === 'active') return c.status === 'active'
    if (statusFilter === 'paused') return c.status === 'paused' || c.status === 'killed'
    if (statusFilter === 'draft') return c.status === 'draft' || c.status === 'approved_paused'
    return true
  })

  const auditAlerts = allAuditAlerts.filter(function (a) {
    if (!matchesPlatform(a.platform, platformFilter)) return false
    if (gameFilter !== 'all' && a.gameKey !== gameFilter) return false
    return true
  })

  // Platform tabs with live active counts
  const wxActiveCount = allCampaigns.filter(function (c) { return c.hostPlatform === 'wechat' && c.status === 'active' }).length
  const wxDraftCount = allCampaigns.filter(function (c) { return c.hostPlatform === 'wechat' && (c.status === 'draft' || c.status === 'approved_paused') }).length
  const dyActiveCount = allCampaigns.filter(function (c) { return c.hostPlatform === 'douyin' && c.status === 'active' }).length
  const dyDraftCount = allCampaigns.filter(function (c) { return c.hostPlatform === 'douyin' && (c.status === 'draft' || c.status === 'approved_paused') }).length

  const platformTabs = [
    { key: 'all', label: '双端全盘', badgeText: String(wxActiveCount + dyActiveCount), tone: 'all' },
    { key: 'wechat', label: '微信·腾讯', badgeText: wxActiveCount > 0 ? String(wxActiveCount) : (wxDraftCount > 0 ? '草' + wxDraftCount : '0'), tone: 'blue' },
    { key: 'douyin', label: '抖音·巨量', badgeText: dyActiveCount > 0 ? String(dyActiveCount) : (dyDraftCount > 0 ? '草' + dyDraftCount : '0'), tone: 'orange' },
  ]

  // Daily spend & acquisition rows
  const sliceSeries = rawSeries.slice(-7)
  let maxDaySpend = 0
  for (let i = 0; i < sliceSeries.length; i += 1) {
    const s = num(sliceSeries[i].cash_spend_cny) + num(sliceSeries[i].incentive_spend_cny)
    if (s > maxDaySpend) maxDaySpend = s
  }
  const dailyTrend = []
  for (let i = sliceSeries.length - 1; i >= 0; i -= 1) {
    const d = sliceSeries[i] || {}
    const totalDaySpend = num(d.cash_spend_cny) + num(d.incentive_spend_cny)
    const users = num(d.attributed_new_users)
    if (totalDaySpend <= 0 && users <= 0 && i < sliceSeries.length - 3) continue
    dailyTrend.push({
      date: String(d.date || '').slice(5),
      spendText: fmtMoney(totalDaySpend),
      cashText: fmtMoney(num(d.cash_spend_cny)),
      newUsersText: fmtInt(users) + ' 新客',
      d1RevText: 'D1 ' + fmtMoney(num(d.d1_revenue_cny)),
      barPct: maxDaySpend > 0 ? Math.max(6, Math.round((totalDaySpend / maxDaySpend) * 100)) : 0,
    })
  }

  // Per-creative real data race (filtered by platform & game)
  const creativeRace = []
  for (let i = 0; i < rawRace.length; i += 1) {
    const r = rawRace[i] || {}
    const plat = r.platform || 'tencent_ads'
    if (!matchesPlatform(plat, platformFilter)) continue
    if (gameFilter !== 'all' && r.game_key !== gameFilter) continue
    const vm = VERDICT_META[r.ai_verdict] || { label: '样本采集中', tone: 'blue' }
    const pm = PLATFORM_META[plat] || { shortLabel: plat, badge: '广', tone: 'muted' }
    const gName = r.display_name || resolveGameName(r.game_key)
    creativeRace.push({
      key: String(r.advertiser_id || '') + ':' + String(r.remote_dynamic_creative_id || r.creative_id || i),
      title: String(r.title || r.creative_id || '未命名创意'),
      gameKey: r.game_key || '',
      gameName: gName,
      platformBadge: pm.badge,
      platformLabel: pm.shortLabel,
      platformTone: pm.tone,
      icon: resolveIcon(r.game_key),
      mark: String(gName || '?').slice(0, 1),
      creativeId: String(r.remote_dynamic_creative_id || r.creative_id || ''),
      impressionsText: fmtInt(r.impressions),
      clicksText: fmtInt(r.clicks),
      ctrText: fmtPct(r.ctr, 2),
      spendText: fmtMoney(num(r.spend_cny)),
      conversionsText: fmtInt(r.conversions),
      cpaText: r.cpa_cny !== null && r.cpa_cny !== undefined ? fmtCpi(r.cpa_cny) : '—',
      revText: fmtMoney(num(r.revenue_cny)),
      roasText: fmtPct(r.roas, 1),
      verdictLabel: vm.label,
      verdictTone: vm.tone,
      suggestion: String(r.ai_suggestion || ''),
      lastDate: String(r.last_metric_date || ''),
    })
  }

  // Pending AI decisions (filtered by platform & game)
  const pendingDecisions = []
  for (let i = 0; i < rawDecisions.length; i += 1) {
    const dec = rawDecisions[i] || {}
    if (dec.status !== 'pending') continue
    if (!matchesPlatform(dec.platform, platformFilter)) continue
    if (gameFilter !== 'all' && dec.game_key && dec.game_key !== gameFilter) continue
    const dm = DECISION_META[dec.decision_type] || { label: dec.decision_type || '建议', tone: 'blue' }
    const pm = PLATFORM_META[dec.platform] || { shortLabel: dec.platform || '', tone: 'muted' }
    pendingDecisions.push({
      id: dec.id,
      gameKey: dec.game_key || '',
      gameName: dec.game_key ? resolveGameName(dec.game_key) : '',
      severity: dec.severity || 'p2',
      label: dm.label,
      tone: dec.severity === 'p0' ? 'red' : dm.tone,
      platformLabel: pm.shortLabel,
      platformTone: pm.tone,
      title: String(dec.title || ''),
      reason: String(dec.reason || ''),
    })
  }

  // Ad accounts sorted and grouped into WeChat (Tencent) vs Douyin (OceanEngine)
  const accounts = rawAccounts
    .filter(function (a) { return matchesPlatform(a.platform, platformFilter) })
    .map(function (a) {
      const pm = PLATFORM_META[a.platform] || { label: a.platform || '未知', shortLabel: a.platform || '未知', badge: '广', tone: 'muted' }
      const isConn = a.status === 'connected'
      return {
        id: a.id,
        name: String(a.account_name || a.advertiser_id || '未命名账户'),
        advertiserId: String(a.advertiser_id || ''),
        platform: a.platform || 'tencent_ads',
        hostPlatform: hostOfPlatform(a.platform),
        platformLabel: pm.shortLabel,
        platformBadge: pm.badge,
        platformTone: pm.tone,
        connected: isConn,
        statusLabel: isConn ? '已连通' : a.status === 'token_expired' || a.status === 'expired' ? '令牌过期' : '未连通',
        statusTone: isConn ? 'green' : (a.status === 'token_expired' || a.status === 'expired' ? 'red' : 'muted'),
        cashNum: num(a.cash_balance_cny),
        cashText: fmtMoney(num(a.cash_balance_cny)),
        incentiveNum: num(a.incentive_credit_cny),
        incentiveText: num(a.incentive_credit_cny) > 0 ? fmtMoney(num(a.incentive_credit_cny)) : '¥0.00',
        dailyCapText: '日顶 ¥' + num(a.daily_budget_cap_cny).toFixed(0),
        autoPause: Boolean(a.auto_emergency_pause),
        lastSyncedText: a.last_synced_at ? fmtTime(a.last_synced_at) : '未同步',
      }
    })
    .sort(function (x, y) {
      if (x.connected !== y.connected) return x.connected ? -1 : 1
      return y.cashNum - x.cashNum
    })

  const wxAccList = accounts.filter(function (a) { return a.hostPlatform === 'wechat' })
  const dyAccList = accounts.filter(function (a) { return a.hostPlatform === 'douyin' })
  const accountGroups = []
  if (wxAccList.length > 0) {
    let sub = 0
    for (let i = 0; i < wxAccList.length; i += 1) sub += wxAccList[i].cashNum
    accountGroups.push({
      key: 'wechat',
      title: '微信 · 腾讯广告账户',
      badge: '微',
      tone: 'blue',
      count: wxAccList.length,
      subtotalText: fmtMoney(sub),
      items: wxAccList,
    })
  }
  if (dyAccList.length > 0) {
    let sub = 0
    for (let i = 0; i < dyAccList.length; i += 1) sub += dyAccList[i].cashNum
    accountGroups.push({
      key: 'douyin',
      title: '抖音 · 巨量引擎账户',
      badge: '抖',
      tone: 'orange',
      count: dyAccList.length,
      subtotalText: fmtMoney(sub),
      items: dyAccList,
    })
  }

  // Tencent 15-day operator sessions
  const operators = []
  for (let i = 0; i < rawOps.length; i += 1) {
    const op = rawOps[i] || {}
    const valid = Boolean(op.is_valid)
    const daysLeft = op.days_remaining !== null && op.days_remaining !== undefined ? Number(op.days_remaining) : null
    operators.push({
      id: op.id,
      name: String(op.operator_name || '未命名投手'),
      valid: valid,
      tone: !valid ? 'red' : (daysLeft !== null && daysLeft <= 3 ? 'amber' : 'green'),
      statusText: !valid ? '需重扫实名' : (daysLeft !== null ? '实名有效 · 剩 ' + daysLeft + ' 天' : '实名有效'),
      boundCount: Array.isArray(op.bound_advertiser_ids) ? op.bound_advertiser_ids.length : 0,
    })
  }

  // oCPX postback 24h health
  const pbTotal = num(pb.total_24h)
  const pbSent = num(pb.sent_24h)
  const pbFailed = num(pb.failed_24h)
  const pbRate = pb.success_rate !== null && pb.success_rate !== undefined ? Number(pb.success_rate) : null
  const byEv = pb.by_event || {}
  const postback = {
    total24h: pbTotal,
    sent24h: pbSent,
    failed24h: pbFailed,
    rateText: pbRate !== null ? fmtPct(pbRate, 1) : '待首笔实发',
    rateTone: pbRate === null ? 'muted' : (pbRate >= 0.8 ? 'green' : 'red'),
    eventSummary: '注册 ' + num(byEv.register) + ' · 首关 ' + num(byEv.level1_clear) + ' · 3广告 ' + num(byEv.ad_view_3) + ' · 收入 ' + num(byEv.ad_revenue),
  }

  // Recent financial & approval audit logs (last 8)
  const auditLogs = []
  const maxLogs = Math.min(8, rawAudit.length)
  for (let i = 0; i < maxLogs; i += 1) {
    const l = rawAudit[i] || {}
    const act = formatAuditAction(l.entity_type, l.action)
    auditLogs.push({
      id: l.id,
      timeText: fmtTime(l.created_at),
      actorText: formatActor(l.actor),
      actionLabel: act.label,
      actionTone: act.tone,
      note: String(l.note || '—'),
    })
  }

  // Scoped Live Pulse & Hourly Series (accurately reacts to BOTH platformFilter & gameFilter!)
  const currentHour = lp ? num(lp.current_hour_cst, 0) : 0
  let scopedHourlyRaw = lp && Array.isArray(lp.hourly_series) ? lp.hourly_series : []
  let todaySpend = lp ? num(lp.today_spend_cny) : num(sum.total_spend_cny)
  let todayBudget = lp ? num(lp.today_daily_budget_cny) : 0
  let todayImp = lp ? num(lp.today_impressions) : num(sum.total_impressions)
  let todayClk = lp ? num(lp.today_clicks) : num(sum.total_clicks)
  let todayConv = lp ? num(lp.today_platform_conversions) : 0
  let todayNewUsers = lp ? num(lp.today_attributed_new_users) : num(sum.attributed_new_users)
  let todayEstAdRev = lp ? num(lp.today_est_d0_ad_rev_cny) : 0
  let todayRewardedShows = lp ? num(lp.today_rewarded_ad_shows) : 0

  if (focusedGame) {
    if (platformFilter === 'wechat') {
      scopedHourlyRaw = focusedGame.wechat.rawHourly
      todaySpend = focusedGame.wechat.todaySpendNum
      todayBudget = focusedGame.wechat.activeCount > 0 ? focusedGame.wechat.dailyBudgetNum : 0
      todayNewUsers = focusedGame.wechat.newUsersNum
      todayEstAdRev = focusedGame.wechat.activeCount > 0 ? num(funnelByKey[focusedGame.gameKey + ':wechat'] && funnelByKey[focusedGame.gameKey + ':wechat'].estRevNum) : 0
      todayRewardedShows = focusedGame.wechat.activeCount > 0 ? num(funnelByKey[focusedGame.gameKey + ':wechat'] && funnelByKey[focusedGame.gameKey + ':wechat'].rewardedShows) : 0
    } else if (platformFilter === 'douyin') {
      scopedHourlyRaw = focusedGame.douyin.rawHourly
      todaySpend = focusedGame.douyin.todaySpendNum
      todayBudget = focusedGame.douyin.activeCount > 0 ? focusedGame.douyin.dailyBudgetNum : 0
      todayNewUsers = focusedGame.douyin.newUsersNum
      todayEstAdRev = focusedGame.douyin.activeCount > 0 ? num(funnelByKey[focusedGame.gameKey + ':douyin'] && funnelByKey[focusedGame.gameKey + ':douyin'].estRevNum) : 0
      todayRewardedShows = focusedGame.douyin.activeCount > 0 ? num(funnelByKey[focusedGame.gameKey + ':douyin'] && funnelByKey[focusedGame.gameKey + ':douyin'].rewardedShows) : 0
    } else {
      scopedHourlyRaw = focusedGame.rawHourly
      todaySpend = focusedGame.todaySpendNum
      todayBudget = focusedGame.todayBudgetNum
      todayNewUsers = focusedGame.wechat.newUsersNum + focusedGame.douyin.newUsersNum
      todayEstAdRev =
        (focusedGame.wechat.activeCount > 0 ? num(funnelByKey[focusedGame.gameKey + ':wechat'] && funnelByKey[focusedGame.gameKey + ':wechat'].estRevNum) : 0) +
        (focusedGame.douyin.activeCount > 0 ? num(funnelByKey[focusedGame.gameKey + ':douyin'] && funnelByKey[focusedGame.gameKey + ':douyin'].estRevNum) : 0)
      todayRewardedShows =
        (focusedGame.wechat.activeCount > 0 ? num(funnelByKey[focusedGame.gameKey + ':wechat'] && funnelByKey[focusedGame.gameKey + ':wechat'].rewardedShows) : 0) +
        (focusedGame.douyin.activeCount > 0 ? num(funnelByKey[focusedGame.gameKey + ':douyin'] && funnelByKey[focusedGame.gameKey + ':douyin'].rewardedShows) : 0)
    }
    todayImp = 0
    todayClk = 0
    todayConv = 0
    for (let i = 0; i < scopedHourlyRaw.length; i += 1) {
      todayImp += num(scopedHourlyRaw[i].impressions)
      todayClk += num(scopedHourlyRaw[i].clicks)
      todayConv += num(scopedHourlyRaw[i].conversions)
    }
    if (todayImp === 0) {
      for (let i = 0; i < scopedCampaigns.length; i += 1) {
        todayImp += scopedCampaigns[i].impressionsNum
        todayClk += scopedCampaigns[i].clicksNum
      }
    }
  } else if (platformFilter !== 'all' && lp && lp.by_platform && lp.by_platform[platformFilter]) {
    const sl = lp.by_platform[platformFilter]
    scopedHourlyRaw = sl.hourly_series || []
    todaySpend = num(sl.today_spend_cny)
    todayBudget = num(sl.today_daily_budget_cny)
    todayImp = num(sl.today_impressions)
    todayClk = num(sl.today_clicks)
    todayConv = num(sl.today_platform_conversions)
    todayNewUsers = num(sl.today_attributed_new_users)
    todayEstAdRev = num(sl.today_est_d0_ad_rev_cny)
    todayRewardedShows = num(sl.today_rewarded_ad_shows)
  } else if (platformFilter !== 'all') {
    todaySpend = 0
    todayBudget = 0
    todayImp = 0
    todayClk = 0
    todayNewUsers = 0
    todayEstAdRev = 0
    todayRewardedShows = 0
    for (let i = 0; i < scopedCampaigns.length; i += 1) {
      todaySpend += scopedCampaigns[i].spendNum
      if (scopedCampaigns[i].status === 'active') todayBudget += scopedCampaigns[i].dailyBudgetNum
      todayImp += scopedCampaigns[i].impressionsNum
      todayClk += scopedCampaigns[i].clicksNum
      todayNewUsers += scopedCampaigns[i].newUsersNum
    }
    scopedHourlyRaw = []
  }

  const builtBars = buildHourlyBarsFromSeries(scopedHourlyRaw, currentHour)
  const burnRatio = todayBudget > 0 ? (todaySpend / todayBudget) : null
  const burnPctNum = burnRatio !== null ? Math.max(todaySpend > 0 ? 3 : 0, Math.min(100, Math.round(burnRatio * 100))) : 0
  const burnTone = burnRatio !== null && burnRatio >= 0.85 ? 'red' : (burnRatio !== null && burnRatio >= 0.5 ? 'amber' : 'green')
  const todayCtr = todayImp > 0 ? (todayClk / todayImp) : null
  const todayCpi = todayNewUsers > 0 && todaySpend > 0 ? (todaySpend / todayNewUsers) : null
  const todayEstRoas = todaySpend > 0 && todayEstAdRev > 0 ? (todayEstAdRev / todaySpend) : null

  const livePulse = {
    hasLive: Boolean(lp && lp.date_key),
    hasAnyHourlyData: builtBars.hasAnyHourlyData,
    dateLabel: lp && lp.date_key ? String(lp.date_key).slice(5) : '',
    fetchedAtText: fmtClock((lp && lp.fetched_at) || data.generated_at || Date.now()),
    todaySpendText: fmtMoney(todaySpend),
    todayBudgetText: todayBudget > 0 ? '¥' + todayBudget.toFixed(0) + '/天' : '未设日顶',
    burnPctNum: burnPctNum,
    burnPctText: burnRatio !== null ? (burnRatio * 100).toFixed(1) + '%' : '—',
    burnTone: burnTone,
    todayImpressionsText: fmtInt(todayImp),
    todayClicksText: fmtInt(todayClk),
    todayCtrText: fmtPct(todayCtr !== null ? todayCtr : (platformFilter === 'all' && !focusedGame ? sum.avg_ctr : null), 2),
    todayConvText: fmtInt(todayConv),
    todayNewUsersText: fmtInt(todayNewUsers),
    todayCpiText: fmtCpi(todayCpi !== null ? todayCpi : (platformFilter === 'all' && !focusedGame ? sum.avg_cpi_cny : null)),
    todayEstAdRevText: fmtMoney(todayEstAdRev),
    todayRewardedShowsText: fmtInt(todayRewardedShows) + '次',
    todayEstRoasText: todayEstRoas !== null ? fmtPct(todayEstRoas, 1) : '—',
    hourlyBars: builtBars.hourlyBars,
    defaultHourIdx: builtBars.defaultHourIdx,
  }

  // Scoped Window Totals (reacts cleanly to filter!)
  let winSpend = num(sum.total_spend_cny)
  let winCashSpend = num(sum.cash_spend_cny)
  let winNewUsers = num(sum.attributed_new_users)
  let winD1Rev = num(sum.d1_revenue_cny)
  let winCashBalance = num(sum.total_cash_balance_cny)
  if (platformFilter !== 'all' || gameFilter !== 'all') {
    winSpend = 0
    winCashSpend = 0
    winNewUsers = 0
    winD1Rev = 0
    for (let i = 0; i < scopedCampaigns.length; i += 1) {
      winSpend += scopedCampaigns[i].spendNum
      winCashSpend += scopedCampaigns[i].cashSpendNum
      winNewUsers += scopedCampaigns[i].newUsersNum
      winD1Rev += scopedCampaigns[i].d1RevNum
    }
    winCashBalance = 0
    for (let i = 0; i < accounts.length; i += 1) {
      winCashBalance += accounts[i].cashNum
    }
  }
  const winCpi = platformFilter === 'all' && gameFilter === 'all'
    ? (sum.avg_cpi_cny !== null && sum.avg_cpi_cny !== undefined ? sum.avg_cpi_cny : (winNewUsers > 0 && winSpend > 0 ? winSpend / winNewUsers : null))
    : (winNewUsers > 0 && winSpend > 0 ? winSpend / winNewUsers : null)
  const winD1Roas = platformFilter === 'all' && gameFilter === 'all'
    ? (sum.naked_cash_d1_roas !== null && sum.naked_cash_d1_roas !== undefined ? sum.naked_cash_d1_roas : (winSpend > 0 && winD1Rev > 0 ? winD1Rev / winSpend : null))
    : (winSpend > 0 && winD1Rev > 0 ? winD1Rev / winSpend : null)

  // Accurate Cross-Platform Compare:
  // - When a single game is focused: compare THAT EXACT game's WeChat vs Douyin slots (zero cross-game hardcode!)
  // - When all games selected: aggregate WeChat vs Douyin cleanly across ALL games!
  const platformCompare = []
  if (focusedGame) {
    const w = focusedGame.wechat
    const d = focusedGame.douyin
    if (w.hasCampaigns || d.hasCampaigns) {
      platformCompare.push({
        key: 'wechat',
        title: '微信 · 腾讯广告',
        tone: 'blue',
        statusLabel: w.statusLabel,
        statusTone: w.statusTone,
        budgetText: w.dailyBudgetNum > 0 ? '¥' + w.dailyBudgetNum.toFixed(0) + '/天' : '—',
        spendText: fmtMoney(w.todaySpendNum),
        newUsersText: w.newUsersText,
        cpiText: w.cpiText,
        adShowsText: w.adShowsText,
        estRevText: w.estRevText,
        level1Text: w.level1Text,
      })
      platformCompare.push({
        key: 'douyin',
        title: '抖音 · 巨量引擎',
        tone: 'orange',
        statusLabel: d.statusLabel,
        statusTone: d.statusTone,
        budgetText: d.dailyBudgetNum > 0 ? '¥' + d.dailyBudgetNum.toFixed(0) + '/天' : '—',
        spendText: fmtMoney(d.todaySpendNum),
        newUsersText: d.newUsersText,
        cpiText: d.cpiText,
        adShowsText: d.adShowsText,
        estRevText: d.estRevText,
        level1Text: d.level1Text,
      })
    }
  } else {
    const txCamps = allCampaigns.filter(function (c) { return c.hostPlatform === 'wechat' && c.status !== 'killed' })
    const oeCamps = allCampaigns.filter(function (c) { return c.hostPlatform === 'douyin' && c.status !== 'killed' })
    if (txCamps.length > 0 && oeCamps.length > 0) {
      function buildAggPlatCard(key, title, tone, list, hp) {
        let spendSum = 0
        let newSum = 0
        let budgetSum = 0
        let activeCnt = 0
        let adShowsSum = 0
        let estRevSum = 0
        let l1UsersSum = 0
        const seenGames = {}
        for (let i = 0; i < list.length; i += 1) {
          spendSum += num(list[i].spendNum)
          newSum += num(list[i].newUsersNum)
          budgetSum += num(list[i].dailyBudgetNum)
          if (list[i].status === 'active') activeCnt += 1
          if (!seenGames[list[i].gameKey]) {
            seenGames[list[i].gameKey] = true
            const f = funnelByKey[list[i].gameKey + ':' + hp]
            if (f) {
              adShowsSum += f.rewardedShows
              estRevSum += f.estRevNum
              l1UsersSum += f.level1ClearUsers
            }
          }
        }
        const slice = lp && lp.by_platform && lp.by_platform[hp] ? lp.by_platform[hp] : null
        const showSpend = slice ? Math.max(spendSum, num(slice.today_spend_cny)) : spendSum
        return {
          key: key,
          title: title,
          tone: tone,
          statusLabel: activeCnt > 0 ? '在投 ' + activeCnt + ' 组' : '草稿 ' + list.length + ' 组',
          statusTone: activeCnt > 0 ? 'green' : 'amber',
          budgetText: '¥' + budgetSum.toFixed(0) + '/天',
          spendText: fmtMoney(showSpend),
          newUsersText: fmtInt(newSum) + '人',
          cpiText: newSum > 0 && showSpend > 0 ? fmtCpi(showSpend / newSum) : '—',
          adShowsText: fmtInt(adShowsSum) + '次',
          estRevText: fmtMoney(estRevSum),
          level1Text: l1UsersSum > 0 ? fmtInt(l1UsersSum) + '人通关' : '待开测',
        }
      }
      platformCompare.push(buildAggPlatCard('wechat', '微信 · 腾讯广告', 'blue', txCamps, 'wechat'))
      platformCompare.push(buildAggPlatCard('douyin', '抖音 · 巨量引擎', 'orange', oeCamps, 'douyin'))
    }
  }

  // Compact single-line attention bar (ONLY when there is an actual alert/pending item — zero clutter when healthy!)
  const scopedPendingReview = auditAlerts.filter(function (a) { return a.badge === 'pending' }).length
  const scopedRejectedReview = auditAlerts.filter(function (a) { return a.badge === 'rejected' }).length
  const scopedP0 = pendingDecisions.filter(function (d) { return d.severity === 'p0' }).length
  let attentionBanner = null
  if (scopedRejectedReview > 0 || scopedP0 > 0) {
    attentionBanner = {
      tone: 'red',
      title: scopedRejectedReview > 0 ? ('审核拒审 ' + scopedRejectedReview + ' 组，需尽快处理') : ('P0 风控预警 ' + scopedP0 + ' 条'),
      sub: pendingDecisions.length > 0 ? pendingDecisions[0].title : (auditAlerts[0] ? auditAlerts[0].hintText : '点此查看明细'),
    }
  } else if (scopedPendingReview > 0 || pendingDecisions.length > 0) {
    attentionBanner = {
      tone: 'amber',
      title: scopedPendingReview > 0
        ? ('官方审核中 ' + scopedPendingReview + ' 组' + (pendingDecisions.length > 0 ? ' · AI待批 ' + pendingDecisions.length + ' 条' : ''))
        : ('AI 盯盘待审批 ' + pendingDecisions.length + ' 条'),
      sub: scopedPendingReview > 0 && auditAlerts[0] ? auditAlerts[0].title : (pendingDecisions[0] ? pendingDecisions[0].title : ''),
    }
  }

  // Dual-platform today spend split strip inside Hero
  const wxTodaySpend = lp && lp.by_platform && lp.by_platform.wechat ? num(lp.by_platform.wechat.today_spend_cny) : 0
  const dyTodaySpend = lp && lp.by_platform && lp.by_platform.douyin ? num(lp.by_platform.douyin.today_spend_cny) : 0
  const scopePlatLabel = platformFilter === 'wechat' ? '微信' : (platformFilter === 'douyin' ? '抖音' : '双端')
  const scopeGameLabel = focusedGame ? focusedGame.displayName : ('全部 ' + fullGameMatrix.length + ' 款游戏')

  // Live Hero badge
  const activeCount = scopedCampaigns.filter(function (c) { return c.status === 'active' }).length
  const draftCount = scopedCampaigns.filter(function (c) { return c.status === 'draft' || c.status === 'approved_paused' }).length
  const p0Count = num(sum.p0_alerts_count)
  let liveBadgeText = '0 在投 · 待启动'
  let liveBadgeTone = 'muted'
  if (p0Count > 0 || globalRejectedReview > 0) {
    liveBadgeText = globalRejectedReview > 0 ? '审核拒审 ' + globalRejectedReview + ' 组' : 'P0 预警 ' + p0Count + ' 条'
    liveBadgeTone = 'red'
  } else if (activeCount > 0 && scopedPendingReview > 0) {
    liveBadgeText = '在投 ' + activeCount + ' · 审核中'
    liveBadgeTone = 'amber'
  } else if (activeCount > 0) {
    liveBadgeText = '在投 ' + activeCount + ' 组 · 跑量中'
    liveBadgeTone = 'green'
  } else if (draftCount > 0) {
    liveBadgeText = '待启草稿 ' + draftCount + ' 组'
    liveBadgeTone = 'amber'
  }

  const hero = {
    windowDays: num(data.window_days, 14),
    scopeLabel: scopeGameLabel + ' · ' + scopePlatLabel,
    activeCount: platformFilter === 'all' && gameFilter === 'all' ? num(sum.active_campaigns_count) : activeCount,
    draftCount: platformFilter === 'all' && gameFilter === 'all' ? num(sum.draft_campaigns_count) : draftCount,
    totalGamesCount: fullGameMatrix.length,
    connectedAccountsCount: accounts.filter(function (a) { return a.connected }).length || num(sum.connected_accounts_count),
    pendingDecisionsCount: pendingDecisions.length,
    p0Count: p0Count,
    pendingReviewCount: globalPendingReview,
    rejectedReviewCount: globalRejectedReview,
    liveBadgeText: liveBadgeText,
    liveBadgeTone: liveBadgeTone,
    syncedAtText: fmtClock(data.generated_at || Date.now()),
    wxSplitText: '微 ' + fmtCompactMoney(wxTodaySpend) + ' · ' + (wxActiveCount > 0 ? wxActiveCount + '在投' : wxDraftCount + '草稿'),
    dySplitText: '抖 ' + fmtCompactMoney(dyTodaySpend) + ' · ' + (dyActiveCount > 0 ? dyActiveCount + '在投' : dyDraftCount + '草稿'),
    totalSpendText: fmtMoney(winSpend),
    cashSpendText: fmtMoney(winCashSpend),
    incentiveSpendText: fmtMoney(num(sum.incentive_spend_cny)),
    impressionsText: fmtInt(sum.total_impressions),
    clicksText: fmtInt(sum.total_clicks),
    ctrText: fmtPct(sum.avg_ctr, 2),
    newUsersText: fmtInt(winNewUsers),
    cpiText: winCpi !== null && winCpi !== undefined ? fmtCpi(winCpi) : '—',
    d1RoasText: fmtPct(winD1Roas, 1),
    d7RoasText: fmtPct(sum.naked_cash_d7_roas, 1),
    blendedD7RoasText: fmtPct(sum.blended_d7_roas_with_incentive, 1),
    d1RevText: fmtMoney(winD1Rev),
    d7RevText: fmtMoney(num(sum.d7_revenue_cny)),
    cashBalanceText: fmtMoney(winCashBalance),
    incentiveBalanceText: fmtMoney(num(sum.total_incentive_balance_cny)),
    pinProtected: Boolean(data.approval_pin_required),
    remoteWriteEnabled: Boolean(data.remote_write_enabled),
  }

  return {
    hero: hero,
    platformTabs: platformTabs,
    gameChips: gameChips,
    gameMatrix: gameMatrix,
    focusedGame: focusedGame,
    attentionBanner: attentionBanner,
    livePulse: livePulse,
    platformCompare: platformCompare,
    auditAlerts: auditAlerts,
    pendingDecisions: pendingDecisions,
    campaigns: campaigns,
    statusTabs: statusTabs,
    activeCampaignsGlobal: activeCampaignsGlobal,
    dailyTrend: dailyTrend,
    creativeRace: creativeRace,
    postback: postback,
    operators: operators,
    accounts: accounts,
    accountGroups: accountGroups,
    auditLogs: auditLogs,
  }
}

module.exports = {
  buildUaCockpitViewModel: buildUaCockpitViewModel,
  formatAuditAction: formatAuditAction,
  formatRemoteDelivery: formatRemoteDelivery,
}
