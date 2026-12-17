/**
 * GameOS 移动管理端（幸运呱管理小程序）— 发行投放专项纯视图模型（纯只读、零资金写操作）。
 * 严禁使用 ES6 对象/数组展开运算符（...），确保微信开发者工具 enhance/Babel 编译 100% 安全。
 */

const PLATFORM_META = {
  tencent_ads: { label: '腾讯广告', shortLabel: '腾讯', tone: 'blue' },
  ocean_engine: { label: '巨量引擎', shortLabel: '巨量', tone: 'orange' },
  wx_mp_boost: { label: '微信加推', shortLabel: '微信加推', tone: 'green' },
  kuaishou_ads: { label: '磁力引擎', shortLabel: '快手', tone: 'purple' },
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
  'campaign:approve_launch': { label: '批复启动', tone: 'green' },
  'campaign:scale_budget': { label: '调整预算', tone: 'amber' },
  'campaign:pause': { label: '暂停计划', tone: 'amber' },
  'campaign:kill': { label: '止损关停', tone: 'red' },
  'campaign:approve_launch_remote_failed': { label: '启动远端失败', tone: 'red' },
  'campaign:pause_remote_failed': { label: '暂停远端失败', tone: 'red' },
  'campaign:kill_remote_failed': { label: '关停远端失败', tone: 'red' },
  'campaign:scale_budget_remote_failed': { label: '调预算失败', tone: 'red' },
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

function buildUaCockpitViewModel(raw, opts) {
  const options = opts || {}
  const icons = options.icons
  const findGame = options.findGame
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

  const campaigns = []
  const auditAlerts = []
  let pendingReviewCount = 0
  let rejectedReviewCount = 0

  for (let i = 0; i < rawCampaigns.length; i += 1) {
    const c = rawCampaigns[i] || {}
    const pm = PLATFORM_META[c.platform] || { label: c.platform || '未知', shortLabel: c.platform || '未知', tone: 'muted' }
    const sm = CAMPAIGN_STATUS_META[c.status] || { label: c.status || '未知', tone: 'muted' }
    const m = c.metrics || {}
    const hm = HEALTH_META[m.health_tag] || { label: '冷启观察', tone: 'blue' }
    const rd = formatRemoteDelivery(c.remote_delivery)
    const gName = resolveGameName(c.game_key)

    if (c.status === 'active' && rd) {
      if (rd.badge === 'pending') pendingReviewCount += 1
      if (rd.badge === 'rejected') rejectedReviewCount += 1
      if (rd.badge === 'pending' || rd.badge === 'rejected' || rd.badge === 'approved') {
        const isPending = rd.badge === 'pending'
        const isRejected = rd.badge === 'rejected'
        let hintText = ''
        if (isRejected) {
          hintText = rd.rejectedReasonText || '存在创意审核未通过，请查看下方明细'
        } else if (isPending) {
          hintText = (rd.pendingElementsText
            ? '文案/封面/组件已过审，当前仅「' + rd.pendingElementsText + '」待审'
            : '广告组已开启，等待创意审核通过后自动起投') + '（白天15-60分钟，夜间可能次日早间过审，期间 ¥0 消耗）'
        } else {
          hintText = '创意已通过官方审核并进入实时投放，GameOS 每小时自动巡检消耗与止损红线'
        }
        auditAlerts.push({
          campaignId: c.id,
          campaignName: c.campaign_name || gName,
          gameName: gName,
          remoteId: rd.remoteId,
          badge: rd.badge,
          tone: rd.tone,
          title: (isRejected ? '审核拒审' : isPending ? '腾讯官方审核中' : '过审投放中') + ' · ' + gName,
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

    campaigns.push({
      id: c.id,
      campaignName: c.campaign_name || '未命名计划',
      gameKey: c.game_key || '',
      gameName: gName,
      icon: resolveIcon(c.game_key),
      mark: String(gName || '?').slice(0, 1),
      platformLabel: pm.shortLabel,
      platformTone: pm.tone,
      poolLabel: c.pool_type === 'scale_pool' ? '放量池' : '测款池',
      fundingLabel: fundingLabel,
      status: c.status || 'draft',
      statusLabel: sm.label,
      statusTone: sm.tone,
      healthLabel: hm.label,
      healthTone: hm.tone,
      dailyBudgetText: '¥' + num(c.daily_budget_cny).toFixed(0) + '/天',
      targetCpiText: 'CPI ≤ ¥' + num(c.target_cpi_cny).toFixed(2),
      targetD1Text: 'D1 ≥ ' + Math.round(num(c.target_d1_roas) * 100) + '%',
      remoteId: String(c.remote_campaign_id || ''),
      remoteDelivery: rd,
      hasSpend: num(m.spend_cny) > 0 || num(m.impressions) > 0,
      spendText: fmtMoney(num(m.spend_cny)),
      cashSpendText: fmtMoney(num(m.cash_spend_cny)),
      impressionsText: fmtInt(m.impressions),
      clicksText: fmtInt(m.clicks),
      ctrText: fmtPct(m.ctr, 2),
      newUsersText: fmtInt(m.attributed_new_users),
      cpiText: m.cpi_cny !== null && m.cpi_cny !== undefined ? fmtMoney(m.cpi_cny) : '—',
      d1RetText: fmtPct(m.d1_retention_rate, 1),
      d1RoasText: fmtPct(m.naked_d1_roas, 1),
      d7RoasText: fmtPct(m.naked_d7_roas, 1),
      blendedD7RoasText: fmtPct(m.blended_d7_roas_with_incentive, 1),
      hoursLiveText: num(m.hours_live) > 0 ? num(m.hours_live).toFixed(1) + 'h' : '待起投',
    })
  }

  // Daily spend & acquisition rows (show last 7 days, highlighting days with spend/new users)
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

  // Per-creative real data race
  const creativeRace = []
  for (let i = 0; i < rawRace.length; i += 1) {
    const r = rawRace[i] || {}
    const vm = VERDICT_META[r.ai_verdict] || { label: '样本采集中', tone: 'blue' }
    const gName = r.display_name || resolveGameName(r.game_key)
    creativeRace.push({
      key: String(r.advertiser_id || '') + ':' + String(r.remote_dynamic_creative_id || r.creative_id || i),
      title: String(r.title || r.creative_id || '未命名创意'),
      gameName: gName,
      icon: resolveIcon(r.game_key),
      mark: String(gName || '?').slice(0, 1),
      creativeId: String(r.remote_dynamic_creative_id || r.creative_id || ''),
      impressionsText: fmtInt(r.impressions),
      clicksText: fmtInt(r.clicks),
      ctrText: fmtPct(r.ctr, 2),
      spendText: fmtMoney(num(r.spend_cny)),
      conversionsText: fmtInt(r.conversions),
      cpaText: r.cpa_cny !== null && r.cpa_cny !== undefined ? fmtMoney(r.cpa_cny) : '—',
      revText: fmtMoney(num(r.revenue_cny)),
      roasText: fmtPct(r.roas, 1),
      verdictLabel: vm.label,
      verdictTone: vm.tone,
      suggestion: String(r.ai_suggestion || ''),
      lastDate: String(r.last_metric_date || ''),
    })
  }

  // Pending AI decisions (read-only alert list)
  const pendingDecisions = []
  for (let i = 0; i < rawDecisions.length; i += 1) {
    const dec = rawDecisions[i] || {}
    if (dec.status !== 'pending') continue
    const dm = DECISION_META[dec.decision_type] || { label: dec.decision_type || '建议', tone: 'blue' }
    const pm = PLATFORM_META[dec.platform] || { shortLabel: dec.platform || '', tone: 'muted' }
    pendingDecisions.push({
      id: dec.id,
      severity: dec.severity || 'p2',
      label: dm.label,
      tone: dec.severity === 'p0' ? 'red' : dm.tone,
      platformLabel: pm.shortLabel,
      title: String(dec.title || ''),
      reason: String(dec.reason || ''),
    })
  }

  // Ad accounts sorted: connected with highest cash balance first
  const accounts = rawAccounts
    .map(function (a) {
      const pm = PLATFORM_META[a.platform] || { label: a.platform || '未知', shortLabel: a.platform || '未知', tone: 'muted' }
      const isConn = a.status === 'connected'
      return {
        id: a.id,
        name: String(a.account_name || a.advertiser_id || '未命名账户'),
        advertiserId: String(a.advertiser_id || ''),
        platformLabel: pm.shortLabel,
        platformTone: pm.tone,
        connected: isConn,
        statusLabel: isConn ? '已连通' : a.status === 'expired' ? '令牌过期' : '未连通',
        statusTone: isConn ? 'green' : a.status === 'expired' ? 'red' : 'muted',
        cashNum: num(a.cash_balance_cny),
        cashText: fmtMoney(num(a.cash_balance_cny)),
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

  // Live Hero badge
  const activeCount = num(sum.active_campaigns_count)
  const p0Count = num(sum.p0_alerts_count)
  let liveBadgeText = '0 在投 · 待启动'
  let liveBadgeTone = 'muted'
  if (p0Count > 0 || rejectedReviewCount > 0) {
    liveBadgeText = rejectedReviewCount > 0 ? '审核拒审 ' + rejectedReviewCount + ' 组' : 'P0 预警 ' + p0Count + ' 条'
    liveBadgeTone = 'red'
  } else if (activeCount > 0 && pendingReviewCount > 0) {
    liveBadgeText = '在投 ' + activeCount + ' · 审核中'
    liveBadgeTone = 'amber'
  } else if (activeCount > 0) {
    liveBadgeText = '在投 ' + activeCount + ' 组 · 跑量中'
    liveBadgeTone = 'green'
  }

  const hero = {
    windowDays: num(data.window_days, 14),
    activeCount: activeCount,
    draftCount: num(sum.draft_campaigns_count),
    connectedAccountsCount: num(sum.connected_accounts_count),
    pendingDecisionsCount: pendingDecisions.length,
    p0Count: p0Count,
    pendingReviewCount: pendingReviewCount,
    rejectedReviewCount: rejectedReviewCount,
    liveBadgeText: liveBadgeText,
    liveBadgeTone: liveBadgeTone,
    syncedAtText: fmtClock(data.generated_at || Date.now()),
    totalSpendText: fmtMoney(num(sum.total_spend_cny)),
    cashSpendText: fmtMoney(num(sum.cash_spend_cny)),
    incentiveSpendText: fmtMoney(num(sum.incentive_spend_cny)),
    impressionsText: fmtInt(sum.total_impressions),
    clicksText: fmtInt(sum.total_clicks),
    ctrText: fmtPct(sum.avg_ctr, 2),
    newUsersText: fmtInt(sum.attributed_new_users),
    cpiText: sum.avg_cpi_cny !== null && sum.avg_cpi_cny !== undefined ? fmtMoney(sum.avg_cpi_cny) : '—',
    d1RoasText: fmtPct(sum.naked_cash_d1_roas, 1),
    d7RoasText: fmtPct(sum.naked_cash_d7_roas, 1),
    blendedD7RoasText: fmtPct(sum.blended_d7_roas_with_incentive, 1),
    d1RevText: fmtMoney(num(sum.d1_revenue_cny)),
    d7RevText: fmtMoney(num(sum.d7_revenue_cny)),
    cashBalanceText: fmtMoney(num(sum.total_cash_balance_cny)),
    incentiveBalanceText: fmtMoney(num(sum.total_incentive_balance_cny)),
    pinProtected: Boolean(data.approval_pin_required),
    remoteWriteEnabled: Boolean(data.remote_write_enabled),
  }

  return {
    hero: hero,
    auditAlerts: auditAlerts,
    pendingDecisions: pendingDecisions,
    campaigns: campaigns,
    dailyTrend: dailyTrend,
    creativeRace: creativeRace,
    postback: postback,
    operators: operators,
    accounts: accounts,
    auditLogs: auditLogs,
  }
}

module.exports = {
  buildUaCockpitViewModel: buildUaCockpitViewModel,
  formatAuditAction: formatAuditAction,
  formatRemoteDelivery: formatRemoteDelivery,
}
