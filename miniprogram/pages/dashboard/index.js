const api = require('../../utils/api')
const auth = require('../../utils/auth')
const filterStore = require('../../utils/filter')
const icons = require('../../utils/game-icon')
const { findGame } = require('../../utils/games')
const {
  finite,
  formatNum,
  formatYuan,
  formatRate,
  formatPctPoints,
  formatMinutes,
  formatTime,
} = require('../../utils/format')
const { windowQuery } = require('../../utils/window')
const { chartFrom } = require('../../utils/present')
const session = require('../../utils/session')
const diag = require('../../utils/diag')

const PLAT_MAP = {
  wechat: '微信',
  douyin: '抖音',
  taptap: 'TapTap',
  huawei: '华为',
  kuaishou: '快手',
  all: '全平台',
}

const WIN_MAP = {
  today: '今天',
  yesterday: '昨天',
  60: '近1小时',
  360: '近6小时',
  1440: '近24小时',
  10080: '近7天',
  43200: '近30天',
}

function clockOf(label) {
  const text = String(label || '')
  const time = text.indexOf(' ') >= 0 ? text.split(' ').pop() : text
  return time || text
}

function shortDate(date) {
  const parts = String(date || '').split('-')
  if (parts.length < 3) return date || ''
  return `${Number(parts[1])}/${Number(parts[2])}`
}

function fmtMoney(value, digits) {
  const n = finite(value)
  if (n === null) return '—'
  const d = digits != null ? digits : 2
  const sign = n < 0 ? '-' : ''
  const abs = Math.abs(n)
  if (d <= 2 && abs >= 10000) {
    const w = abs / 10000
    return `${sign}¥${w >= 10 ? w.toFixed(1) : w.toFixed(2)}万`
  }
  return `${sign}¥${abs.toFixed(d)}`
}

function fmtDecimal(value, digits) {
  const n = finite(value)
  if (n === null) return '—'
  return n.toFixed(digits != null ? digits : 2)
}

function fmtPctRatio(value) {
  const n = finite(value)
  if (n === null) return '—'
  return `${(n * 100).toFixed(1)}%`
}

function fmtPctVal(value) {
  const n = finite(value)
  if (n === null) return '—'
  return `${n.toFixed(1)}%`
}

function computeDelta(current, previous, reverse) {
  const a = finite(current)
  const b = finite(previous)
  if (a === null || b === null) return { text: '', tone: 'neutral' }
  if (b === 0) {
    return {
      text: a === 0 ? '0%' : '新增',
      tone: a === 0 ? 'neutral' : reverse ? 'bad' : 'good',
    }
  }
  const diff = ((a - b) / Math.abs(b)) * 100
  if (Math.abs(diff) < 0.05) return { text: '0.0%', tone: 'neutral' }
  const sign = diff > 0 ? '+' : ''
  const isGood = reverse ? diff < 0 : diff > 0
  return {
    text: `${sign}${diff.toFixed(1)}%`,
    tone: isGood ? 'good' : 'bad',
  }
}

function healthTone(value, goodMin, warnMin) {
  const n = finite(value)
  if (n === null) return 'neutral'
  if (n >= goodMin) return 'good'
  if (n >= warnMin) return 'warn'
  return 'bad'
}

function revSourceBadge(mon) {
  const source = mon && mon.revenue_source
  if (source === 'settled') return { label: '官方结算真值', tone: 'green' }
  if (source === 'partial_settled') {
    const s = Number(mon.settled_days || 0)
    const total = s + Number(mon.unsettled_days || 0)
    return { label: total > 0 ? `已结${s}/${total}天` : '部分已结', tone: 'blue' }
  }
  if (source === 'iap_only') return { label: '仅内购', tone: 'purple' }
  if (source === 'pending') return { label: 'T+1 未出账', tone: 'muted' }
  return { label: '无官方账单', tone: 'muted' }
}

function roasTone(val) {
  const n = finite(val)
  if (n === null) return ''
  if (n >= 1) return 'good'
  if (n >= 0.7) return 'warn'
  return 'bad'
}

function paybackStatus(row, mult) {
  if (!(row.spend_cny > 0)) return { label: '自然量', tone: 'muted' }
  const d0 = row.d0_roas != null ? row.d0_roas * mult : null
  const d3 = row.d3_roas != null ? row.d3_roas * mult : null
  const d7 = row.d7_roas != null ? row.d7_roas * mult : null
  const d30 = row.d30_projected_roas != null ? row.d30_projected_roas * mult : null
  if (d0 != null && d0 >= 1) return { label: '当日回本', tone: 'green' }
  if (d3 != null && d3 >= 1) return { label: '3日回本', tone: 'green' }
  if (d7 != null && d7 >= 1) return { label: '7日回本', tone: 'blue' }
  if (d30 != null && d30 >= 1) return { label: '30日可回', tone: 'blue' }
  if (d3 == null && d30 == null) return { label: '观察中', tone: 'muted' }
  return { label: '未回本', tone: 'red' }
}

function overallVerdict(pub, mult) {
  if (!pub || !(pub.spend_cny > 0) && pub.d30_projected_roas == null && pub.d0_roas == null) {
    return { label: '自然量运行', tone: 'muted', desc: '近窗无付费投放消耗，以自然与生态流量变现为主' }
  }
  const d30 = pub.d30_projected_roas != null ? pub.d30_projected_roas * mult : null
  const d7 = pub.d7_roas != null ? pub.d7_roas * mult : null
  const d0 = pub.d0_roas != null ? pub.d0_roas * mult : null
  const target = d30 != null ? d30 : d7 != null ? d7 : d0
  if (target == null) return { label: '样本累积中', tone: 'muted', desc: '等待成熟队列与投放回收数据沉淀' }
  if (target >= 1) return { label: '预计回本', tone: 'green', desc: `加权预测 ROAS ${fmtPctRatio(target)}，具备扩量空间` }
  if (target >= 0.75) return { label: '临界观察', tone: 'amber', desc: `加权 ROAS ${fmtPctRatio(target)}，紧盯次留与 eCPM` }
  return { label: '需控成本', tone: 'red', desc: `加权 ROAS ${fmtPctRatio(target)}，低于回本安全线` }
}

function fmtBootMs(ms) {
  const n = finite(ms)
  if (n === null || n <= 0) return ''
  if (n >= 1000) return `${(n / 1000).toFixed(2)}s`
  return `${Math.round(n)}ms`
}

function dauSourceLabel(src) {
  if (src === 'user_daily_stitched') return '已归并日表'
  if (src === 'hybrid_stitched') return '历史日表+今日实时'
  return '实时归并打点'
}

function buildTrendChart(dailyRows, view, roasMult) {
  const ordered = (dailyRows || []).slice().sort((a, b) => String(a.date_key).localeCompare(String(b.date_key)))
  if (ordered.length < 2) return null

  const rows = ordered.map((r) => ({
    label: r.is_today ? `${shortDate(r.date_key)}今` : shortDate(r.date_key),
    dau: r.dau,
    new_users: r.new_users,
    ad_users: r.ad_users || 0,
    ad_penetration_rate: r.ad_penetration_rate,
    revenue_cny: r.revenue_cny,
    d1_retention: r.d1_retention,
    d0_roas: r.d0_roas != null ? r.d0_roas * roasMult : null,
    d7_roas: r.d7_roas != null ? r.d7_roas * roasMult : null,
  }))

  if (view === 'ad_pen') {
    return chartFrom(rows, 'label', [
      { key: 'ad_penetration_rate', name: '广告渗透率(%)', color: '#D97706' },
    ], 'pct')
  }
  if (view === 'revenue') {
    return chartFrom(rows, 'label', [
      { key: 'revenue_cny', name: '结算日收入(元)', color: '#D97706' },
    ], 'yuan')
  }
  if (view === 'retention') {
    return chartFrom(rows, 'label', [
      { key: 'd1_retention', name: 'D1次留', color: '#059669' },
    ], 'rate')
  }
  if (view === 'roas') {
    return chartFrom(rows, 'label', [
      { key: 'd0_roas', name: 'D0 ROAS', color: '#2563EB' },
      { key: 'd7_roas', name: 'D7 ROAS', color: '#7C3AED' },
    ], 'rate')
  }
  return chartFrom(rows, 'label', [
    { key: 'dau', name: 'DAU活跃', color: '#2563EB' },
    { key: 'ad_users', name: '看广人数', color: '#059669' },
  ], 'count')
}

function buildOnlineCard(curve) {
  if (!curve) return null
  const points = curve.points || []
  const nowVal = formatNum(curve.current)
  const peakVal = formatNum(curve.peak)
  const peakLabel = curve.peak_label ? clockOf(curve.peak_label) : ''
  if (points.length < 2) {
    return {
      nowLabel: curve.live ? '此刻在线' : '窗口末在线',
      nowVal,
      peakVal,
      peakLabel,
      chart: null,
    }
  }
  const hasPrev = points.some((p) => p.prev_online != null)
  const rows = points.map((p) => ({
    label: p.label,
    online: p.online,
    prev_online: hasPrev ? p.prev_online : null,
  }))
  const metrics = [{ key: 'online', name: '在线', color: '#2563EB' }]
  if (hasPrev) metrics.push({ key: 'prev_online', name: '昨日同时', color: '#D97706' })
  return {
    nowLabel: curve.live ? '此刻在线' : '结束时在线',
    nowVal,
    peakVal,
    peakLabel,
    chart: chartFrom(rows, 'label', metrics, 'count'),
  }
}

function buildLedger(dailyRows, roasMult) {
  const list = dailyRows || []
  if (!list.length) return null

  let sumDau = 0
  let sumAdUsers = 0
  let sumAdShows = 0
  let sumNew = 0
  let sumSpend = 0
  let sumRev = 0
  let settledCount = 0
  let settledDau = 0
  let settledShows = 0
  let settledSpend = 0
  let d1Num = 0
  let d1Den = 0
  let d7Num = 0
  let d7Den = 0
  let d30Num = 0
  let d30Den = 0

  const rows = list.map((r) => {
    const dauNum = Number(r.dau) || 0
    const adUsersNum = Number(r.ad_users) || 0
    const spendNum = Number(r.spend_cny) || 0
    const showNum = Number(r.ad_show_cnt) || 0
    const hasRev = r.revenue_cny !== null && r.revenue_cny !== undefined
    sumDau += dauNum
    sumAdUsers += adUsersNum
    sumAdShows += showNum
    sumNew += Number(r.new_users) || 0
    sumSpend += spendNum
    if (hasRev) {
      settledCount += 1
      sumRev += Number(r.revenue_cny) || 0
      settledDau += dauNum
      settledShows += showNum
      settledSpend += spendNum
    }
    if (r.d1_ready && r.d1_retention != null && r.new_users > 0) {
      d1Num += r.d1_retention * r.new_users
      d1Den += r.new_users
    }
    if (r.d7_ready && r.d7_retention != null && r.new_users > 0) {
      d7Num += r.d7_retention * r.new_users
      d7Den += r.new_users
    }
    if (r.d30_projected_roas != null && r.spend_cny > 0) {
      d30Num += r.d30_projected_roas * r.spend_cny
      d30Den += r.spend_cny
    }

    const d0Val = r.d0_roas != null ? r.d0_roas * roasMult : null
    const d30Val = r.d30_projected_roas != null ? r.d30_projected_roas * roasMult : null
    const status = paybackStatus(r, roasMult)
    const revText = hasRev
      ? (r.revenue_source === 'iap_only' ? `${fmtMoney(r.revenue_cny, 2)}内购` : fmtMoney(r.revenue_cny, 2))
      : (r.revenue_source === 'unsupported' ? '—' : '未出账')
    const penVal = r.ad_penetration_rate != null ? Number(r.ad_penetration_rate) : (dauNum > 0 ? (adUsersNum / dauNum) * 100 : null)
    const impsPerDau = r.imps_per_dau != null ? Number(r.imps_per_dau) : (dauNum > 0 ? showNum / dauNum : 0)

    return {
      date: r.date_key,
      dateShort: r.is_today ? '今日' : shortDate(r.date_key),
      liveDay: Boolean(r.is_today),
      dauText: formatNum(r.dau),
      newText: formatNum(r.new_users),
      adUsersText: formatNum(adUsersNum),
      adPenText: penVal != null ? `${penVal.toFixed(0)}%` : '—',
      adPenTone: penVal != null ? healthTone(penVal, 60, 40) : '',
      adShowText: formatNum(showNum),
      impsText: dauNum > 0 ? `${impsPerDau.toFixed(1)}` : '—',
      revText,
      arpdauText: r.arpdau_cny != null ? fmtMoney(r.arpdau_cny, 3) : '—',
      ecpmText: r.ecpm_cny != null ? fmtDecimal(r.ecpm_cny, 1) : '—',
      spendText: r.spend_cny > 0 ? fmtMoney(r.spend_cny, 2) : '—',
      cpiText: r.cpi_cny != null ? fmtMoney(r.cpi_cny, 2) : '—',
      d1Text: r.d1_retention != null ? `${fmtPctRatio(r.d1_retention)}${r.d1_live ? '实' : ''}` : '—',
      d1Tone: r.d1_retention != null ? healthTone(r.d1_retention, 0.22, 0.14) : '',
      d7Text: r.d7_retention != null ? `${fmtPctRatio(r.d7_retention)}${r.d7_live ? '实' : ''}` : '—',
      d7Tone: r.d7_retention != null ? healthTone(r.d7_retention, 0.08, 0.04) : '',
      roasText: d30Val != null ? fmtPctRatio(d30Val) : d0Val != null ? fmtPctRatio(d0Val) : status.label,
      roasTone: d30Val != null ? roasTone(d30Val) : d0Val != null ? roasTone(d0Val) : '',
    }
  })

  const avgDau = list.length ? sumDau / list.length : 0
  const avgAdUsers = list.length ? sumAdUsers / list.length : 0
  const avgAdPen = sumDau > 0 ? (sumAdUsers / sumDau) * 100 : null
  const avgImps = sumDau > 0 ? sumAdShows / sumDau : 0
  const avgArpdau = settledCount > 0 && settledDau > 0 ? sumRev / settledDau : null
  const avgEcpm = settledCount > 0 && settledShows > 0 ? (sumRev / settledShows) * 1000 : null
  const avgCpi = sumSpend > 0 && sumNew > 0 ? sumSpend / sumNew : null
  const wD1 = d1Den > 0 ? d1Num / d1Den : null
  const wD7 = d7Den > 0 ? d7Num / d7Den : null
  const wD0Roas = settledCount > 0 && settledSpend > 0 ? (sumRev / settledSpend) * roasMult : null
  const wD30Roas = d30Den > 0 ? (d30Num / d30Den) * roasMult : null

  return {
    summary: {
      dauText: formatNum(avgDau),
      newText: formatNum(sumNew),
      adUsersText: formatNum(avgAdUsers),
      adPenText: avgAdPen != null ? `${avgAdPen.toFixed(0)}%` : '—',
      adShowText: formatNum(sumAdShows),
      impsText: sumDau > 0 ? `${avgImps.toFixed(1)}` : '—',
      revText: settledCount > 0 ? fmtMoney(sumRev, 2) : '未出账',
      arpdauText: avgArpdau != null ? fmtMoney(avgArpdau, 3) : '—',
      ecpmText: avgEcpm != null ? fmtDecimal(avgEcpm, 1) : '—',
      spendText: sumSpend > 0 ? fmtMoney(sumSpend, 2) : '—',
      cpiText: avgCpi != null ? fmtMoney(avgCpi, 2) : '—',
      d1Text: fmtPctRatio(wD1),
      d7Text: fmtPctRatio(wD7),
      roasText: wD30Roas != null ? fmtPctRatio(wD30Roas) : wD0Roas != null ? fmtPctRatio(wD0Roas) : '—',
    },
    rows,
    hasMore: rows.length > 7,
  }
}

function buildViewModel(raw, trendView, roasMode) {
  if (!raw || raw.ok === false) return null
  const scale = raw.scale || {}
  const ret = raw.retention || {}
  const mon = raw.monetization || {}
  const pub = raw.publishing || {}
  const query = raw.query || {}
  const canUseIncentive = (pub.wechat_incentive_multiplier || 1) > 1
  const roasMult = canUseIncentive && roasMode === 'incentive' ? pub.wechat_incentive_multiplier : 1

  const revBadge = revSourceBadge(mon)
  const revPending = mon.revenue_source === 'pending'
  const revUnsupported = mon.revenue_source === 'unsupported'
  const revDisplay = mon.revenue_cny != null
    ? fmtMoney(mon.revenue_cny, 2)
    : revPending
      ? '未出账'
      : revUnsupported
        ? '无账单'
        : '—'
  const zeroAdPct = mon.ad_penetration_rate != null ? Math.max(0, 100 - mon.ad_penetration_rate) : null
  const adUsersInDau = Number(mon.ad_users_in_dau != null ? mon.ad_users_in_dau : mon.ad_uau || 0)
  const zeroAdUsers = mon.zero_ad_users != null ? Number(mon.zero_ad_users) : Math.max(0, (Number(scale.dau) || 0) - adUsersInDau)
  const adPenTone = healthTone(mon.ad_penetration_rate, 60, 40)
  const pubExpRate = finite(mon.publisher_exposure_rate)
  const compRate = finite(mon.completion_rate)
  const fillRate = finite(mon.client_fill_rate)
  const primaryD1 = ret.d1_weighted != null ? ret.d1_weighted : ret.d1_latest

  const d0RoasVal = pub.d0_roas != null ? pub.d0_roas * roasMult : null
  const prevD0RoasVal = pub.prev_d0_roas != null ? pub.prev_d0_roas * roasMult : null
  const d3RoasVal = pub.d3_roas != null ? pub.d3_roas * roasMult : null
  const d7RoasVal = pub.d7_roas != null ? pub.d7_roas * roasMult : null
  const d30RoasVal = pub.d30_projected_roas != null ? pub.d30_projected_roas * roasMult : null
  const hasUaFunnel = (pub.ad_impressions || 0) > 0 || (pub.ad_clicks || 0) > 0
  const dataHealthRaw = raw.data_health || null

  const heroStats = [
    {
      label: 'DAU 活跃',
      value: formatNum(scale.dau),
      delta: computeDelta(scale.dau, scale.prev_dau),
      sub: `新客 ${formatNum(scale.new_users)} · 在线 ${formatNum(scale.online_current)}`,
    },
    {
      label: '看广 · 渗透',
      value: `${formatNum(adUsersInDau)}人`,
      pctText: fmtPctVal(mon.ad_penetration_rate),
      pctTone: adPenTone,
      meterPct: Math.max(2, Math.min(100, Number(mon.ad_penetration_rate) || 0)),
      sub: `零广 ${formatNum(zeroAdUsers)}人 · 曝光 ${formatNum(mon.ad_show_cnt)}`,
    },
    {
      label: '结算收入',
      value: revDisplay,
      delta: mon.revenue_cny != null ? computeDelta(mon.revenue_cny, mon.prev_revenue_cny) : { text: '', tone: 'neutral' },
      sub: revBadge.label,
    },
    {
      label: 'ARPDAU',
      value: mon.arpdau_cny != null ? fmtMoney(mon.arpdau_cny, 3) : '—',
      delta: mon.arpdau_cny != null ? computeDelta(mon.arpdau_cny, mon.prev_arpdau_cny) : { text: '', tone: 'neutral' },
      sub: mon.ecpm_cny != null ? `eCPM ${fmtMoney(mon.ecpm_cny, 1)}` : (mon.recent_real_ecpm_cny != null ? `14日eCPM ${fmtMoney(mon.recent_real_ecpm_cny, 1)}` : '待出账'),
    },
  ]

  // 四大行业核心支柱（与 Web 核心大盘 1:1 对齐，每卡含可点击口径解释）
  const scaleKpis = [
    {
      label: '活跃 DAU',
      value: formatNum(scale.dau),
      delta: computeDelta(scale.dau, scale.prev_dau),
      sub: `老客回流 ${formatNum(scale.returning_users)}`,
      formula: '窗口内触发 session_start 的去重活跃玩家数（已做匿名→实名归并并剔除 GM 测试号）',
      source: dauSourceLabel(dataHealthRaw && dataHealthRaw.dau_source),
      benchmark: `总活跃 ${formatNum(scale.dau)} = 新客 ${formatNum(scale.new_users)} + 老客 ${formatNum(scale.returning_users)}`,
    },
    {
      label: '新增 DNU',
      value: formatNum(scale.new_users),
      delta: computeDelta(scale.new_users, scale.prev_new_users),
      sub: `新客占比 ${fmtPctRatio(scale.new_user_ratio)}`,
      formula: '全库首次进入游戏落在当前窗口的去重玩家数；新客占比 = DNU ÷ DAU',
      source: dauSourceLabel(dataHealthRaw && dataHealthRaw.dau_source),
      benchmark: '衡量获客驱动度与自然新量流入',
    },
    {
      label: '粘性 DAU/MAU',
      value: fmtPctRatio(scale.stickiness_dau_mau),
      meterPct: scale.stickiness_dau_mau != null ? Math.min(100, scale.stickiness_dau_mau * 300) : null,
      meterTone: healthTone(scale.stickiness_dau_mau, 0.2, 0.12),
      pill: scale.stickiness_dau_mau != null
        ? {
            label: scale.stickiness_dau_mau >= 0.2 ? '强粘性' : scale.stickiness_dau_mau >= 0.12 ? '健康' : '偏弱',
            tone: healthTone(scale.stickiness_dau_mau, 0.2, 0.12),
          }
        : null,
      sub: `WAU ${formatNum(scale.wau)} · MAU ${formatNum(scale.mau)}`,
      formula: '近 7 个完整日日均 DAU ÷ 近 30 日去重 MAU（避免凌晨自然日虚低）',
      source: '已归并日表',
      benchmark: '休闲小游戏健康线 12%–20%，头部产品 ≥20%',
    },
    {
      label: '日均时长',
      value: formatMinutes(scale.minutes_per_user),
      delta: computeDelta(scale.minutes_per_user, scale.prev_minutes_per_user),
      sub: scale.median_session_minutes > 0 ? `中位 ${fmtDecimal(scale.median_session_minutes, 1)}分` : '有效会话口径',
      formula: '相邻事件间隔 ≤5 分钟拼会话，短于 15 秒不计；多日窗口自动折算为人日均值',
      source: '实时事件会话拼接',
      benchmark: '微信 180 天长线激励核心门槛为累计时长 >3 分钟',
    },
    {
      label: '人均启动',
      value: scale.sessions_per_dau != null ? `${fmtDecimal(scale.sessions_per_dau, 2)}次` : '—',
      delta: computeDelta(scale.sessions_per_dau, scale.prev_sessions_per_dau),
      sub: `DAU/WAU ${fmtPctRatio(scale.stickiness_dau_wau)}`,
      formula: '窗口内 session_start 总次数 ÷ 活跃人日',
      source: dauSourceLabel(dataHealthRaw && dataHealthRaw.dau_source),
      benchmark: '反映玩家单日回访频次与离线收益/体力机制拉力',
    },
    {
      label: '实时在线 CCU',
      value: formatNum(scale.online_current),
      sub: `峰值 ${formatNum(scale.online_peak)} · 1h ${formatNum(scale.active_users_1h)}`,
      formula: '最近 5 分钟内有任意交互事件的去重在线人数（CCU）及窗口最高峰（PCU）',
      source: '实时 5 分钟活跃窗口',
      benchmark: '用于监控发版/推广/活动即时流量脉搏',
    },
  ]

  const retentionKpis = [
    {
      label: 'D1 次留',
      value: fmtPctRatio(primaryD1),
      meterPct: primaryD1 != null ? Math.min(100, primaryD1 * 250) : null,
      meterTone: healthTone(primaryD1, 0.25, 0.17),
      pill: primaryD1 != null
        ? {
            label: primaryD1 >= 0.25 ? '优秀' : primaryD1 >= 0.17 ? '达标' : '预警',
            tone: healthTone(primaryD1, 0.25, 0.17),
          }
        : null,
      sub: ret.d1_cohort_size
        ? `加权N=${formatNum(ret.d1_cohort_size)}${ret.d1_latest != null ? ` · 锚点${fmtPctRatio(ret.d1_latest)}` : ''}`
        : '暂无成熟样本',
      formula: '新增队列第 2 日回访人数 ÷ 队列新增人数（仅统计已完整结束的自然日队列，按人数加权）',
      source: '已归并队列留存表',
      benchmark: '小游戏 IAA 达标线 ≥17%–22%，头部 ≥25%–30%',
    },
    {
      label: 'D3 三留',
      value: fmtPctRatio(ret.d3_weighted),
      meterPct: ret.d3_weighted != null ? Math.min(100, ret.d3_weighted * 400) : null,
      meterTone: healthTone(ret.d3_weighted, 0.12, 0.08),
      pill: ret.d3_weighted != null
        ? {
            label: ret.d3_weighted >= 0.12 ? '优秀' : ret.d3_weighted >= 0.08 ? '达标' : '偏低',
            tone: healthTone(ret.d3_weighted, 0.12, 0.08),
          }
        : null,
      sub: ret.d3_cohort_size ? `成熟样本 N=${formatNum(ret.d3_cohort_size)}` : '等待满3天',
      formula: '新增队列第 4 天（D+3）仍活跃人数 ÷ 队列人数',
      source: '已归并队列留存表',
      benchmark: '检验黄金 72 小时核心玩法钩子：达标 ≥8%–10%，优秀 ≥12%',
    },
    {
      label: 'D7 七留',
      value: fmtPctRatio(ret.d7_weighted),
      meterPct: ret.d7_weighted != null ? Math.min(100, ret.d7_weighted * 600) : null,
      meterTone: healthTone(ret.d7_weighted, 0.08, 0.05),
      pill: ret.d7_weighted != null
        ? {
            label: ret.d7_weighted >= 0.08 ? '优秀' : ret.d7_weighted >= 0.05 ? '达标' : '偏低',
            tone: healthTone(ret.d7_weighted, 0.08, 0.05),
          }
        : null,
      sub: ret.d7_cohort_size ? `成熟样本 N=${formatNum(ret.d7_cohort_size)}` : '等待满7天',
      formula: '新增队列第 8 天（D+7）仍活跃人数 ÷ 队列人数',
      source: '已归并队列留存表',
      benchmark: '决定长线扩量与 30 日 LTV 爬坡：达标 ≥5%–7%，优秀 ≥8%',
    },
    {
      label: 'D14 十四留',
      value: fmtPctRatio(ret.d14_weighted),
      sub: ret.d14_cohort_size ? `成熟样本 N=${formatNum(ret.d14_cohort_size)}` : '等待满14天',
      formula: '近 45 日内已满 14 天成熟队列的加权回访率',
      source: '已归并队列留存表',
      benchmark: '衡量中长期内容厚度与活服循环留存',
    },
    {
      label: 'D30 三十留',
      value: fmtPctRatio(ret.d30_weighted),
      sub: ret.d30_cohort_size ? `成熟样本 N=${formatNum(ret.d30_cohort_size)}` : '等待满30天',
      formula: '近 45 日内已满 30 天成熟队列的加权月留存率',
      source: '已归并队列留存表',
      benchmark: '衡量终局深度与长周期滚服粘性',
    },
    {
      label: '分享渗透率',
      value: fmtPctVal(ret.share_penetration_rate),
      sub: `${formatNum(ret.share_users)}人 · ${formatNum(ret.share_count)}次`,
      formula: `窗口内触发分享的用户 (${formatNum(ret.share_users)}人) ÷ DAU (${formatNum(scale.dau)}人)`,
      source: dauSourceLabel(dataHealthRaw && dataHealthRaw.dau_source),
      benchmark: '衡量免费社交裂变意愿与自然 K-Factor 潜力',
    },
  ]

  const monRevSub = revPending
    ? (mon.latest_settled_date
      ? `最新 ${shortDate(mon.latest_settled_date)} ${fmtMoney(mon.latest_settled_revenue_cny, 2)} · 曝光${formatNum(mon.ad_show_cnt)}`
      : `T+1 出账 · 今日曝光 ${formatNum(mon.ad_show_cnt)}`)
    : revUnsupported
      ? `无官方账单 · 曝光 ${formatNum(mon.ad_show_cnt)}`
      : mon.revenue_source === 'partial_settled'
        ? `截至 ${shortDate(mon.settled_through_date)} 真值 · 曝光 ${formatNum(mon.ad_show_cnt)}`
        : (mon.iap_revenue_cny || 0) > 0
          ? `含IAP ${fmtMoney(mon.iap_revenue_cny, 2)}`
          : `官方真值 · 曝光 ${formatNum(mon.ad_show_cnt)}`

  const monKpis = [
    {
      label: '结算总收入',
      value: revDisplay,
      delta: mon.revenue_cny != null ? computeDelta(mon.revenue_cny, mon.prev_revenue_cny) : { text: '', tone: 'neutral' },
      sub: monRevSub,
      formula: '官方流量主 T+1 已结算真实广告收入 + 真实 IAP 内购收入；当日未出账如实显示「未出账」，绝不用估算冒充真钱',
      source: revBadge.label,
      benchmark: mon.latest_settled_date ? `最近已出账日 ${mon.latest_settled_date}：${fmtMoney(mon.latest_settled_revenue_cny, 2)}` : '等待官方 T+1 对账单',
    },
    {
      label: 'ARPDAU',
      value: mon.arpdau_cny != null ? fmtMoney(mon.arpdau_cny, 3) : '—',
      delta: mon.arpdau_cny != null ? computeDelta(mon.arpdau_cny, mon.prev_arpdau_cny) : { text: '', tone: 'neutral' },
      sub: revPending
        ? '等待流量主 T+1 出账'
        : revUnsupported
          ? '渠道无官方账单'
          : `ARPU ${fmtMoney(mon.arpu_cny, 3)}`,
      formula: '已结算真实收入 ÷ 已结算自然日活跃人日（未出账日不参与混算）；ARPDAU ≈ 人均展示 × eCPM ÷ 1000',
      source: revBadge.label,
      benchmark: '核心变现北极星，直接决定买量可承受的最高 CPI',
    },
    {
      label: '真实 eCPM',
      value: mon.ecpm_cny != null ? fmtMoney(mon.ecpm_cny, 2) : '—',
      delta: mon.ecpm_cny != null ? computeDelta(mon.ecpm_cny, mon.prev_ecpm_cny) : { text: '', tone: 'neutral' },
      sub: mon.ecpm_source === 'publisher_settled'
        ? '流量主结算真值'
        : mon.ecpm_source === 'pending'
          ? (mon.recent_real_ecpm_cny != null ? `近14日均 ${fmtMoney(mon.recent_real_ecpm_cny, 2)}` : '待 T+1 出账')
          : mon.ecpm_source === 'no_impressions'
            ? '当期无结算曝光'
            : '渠道无官方账单',
      formula: '流量主已结算广告收入 ÷ 流量主已结算曝光 × 1000',
      source: mon.ecpm_source === 'publisher_settled' ? '流量主结算真值' : '待 T+1 出账',
      benchmark: '微信小游戏激励视频通常 ¥25–¥55，插屏/模板会拉低综合 eCPM',
    },
    {
      label: '广告渗透率',
      value: fmtPctVal(mon.ad_penetration_rate),
      meterPct: Math.max(2, Math.min(100, Number(mon.ad_penetration_rate) || 0)),
      meterTone: adPenTone,
      pill: {
        label: mon.ad_penetration_rate >= 60 ? '优秀' : mon.ad_penetration_rate >= 40 ? '达标' : '零广偏多',
        tone: adPenTone,
      },
      sub: `看广 ${formatNum(adUsersInDau)}/${formatNum(scale.dau)}人 · 零广 ${formatNum(zeroAdUsers)}人`,
      formula: `当期 DAU 中看过 ≥1 次广告的人数 (${formatNum(adUsersInDau)}) ÷ DAU (${formatNum(scale.dau)}) × 100%（分子严格 ≤ 分母，精准可验算）`,
      source: dauSourceLabel(dataHealthRaw && dataHealthRaw.dau_source),
      benchmark: `零广占比 ${zeroAdPct != null ? zeroAdPct.toFixed(1) : '—'}%；行业达标 ≥55%–65%，头部 ≥70%。零广偏多时优先补低门槛激励点位`,
    },
    {
      label: 'DAU 人均展示',
      value: `${fmtDecimal(mon.imps_per_dau, 2)}次`,
      delta: computeDelta(mon.imps_per_dau, mon.prev_imps_per_dau),
      sub: `看广人均 ${fmtDecimal(mon.imps_per_ad_user, 2)}次 · 共${formatNum(mon.ad_show_cnt)}`,
      formula: `总曝光 (${formatNum(mon.ad_show_cnt)}) ÷ 活跃人日；看广人均 = 总曝光 ÷ 看广人日`,
      source: dauSourceLabel(dataHealthRaw && dataHealthRaw.dau_source),
      benchmark: '若「看广人均」远高于「DAU人均」，说明极少数重度玩家贡献主要曝光，需优先拉渗透率',
    },
    {
      label: '完播 / 曝光率',
      value: `${compRate != null ? fmtPctVal(compRate) : '—'} / ${pubExpRate != null ? fmtPctVal(pubExpRate) : (fillRate != null ? fmtPctVal(fillRate) : '—')}`,
      meterPct: pubExpRate != null ? Math.max(2, Math.min(100, pubExpRate)) : null,
      meterTone: pubExpRate != null ? healthTone(pubExpRate, 80, 65) : 'neutral',
      pill: pubExpRate != null && pubExpRate < 65
        ? { label: '双加载预警', tone: 'bad' }
        : compRate != null && compRate > 0 && compRate < 85
          ? { label: '完播偏低', tone: 'warn' }
          : null,
      sub: pubExpRate != null
        ? `${mon.publisher_exposure_scope === 'trailing_7d' ? '近7日流量主' : '流量主'} ${pubExpRate.toFixed(1)}% · ${fillRate != null ? `端填充 ${fmtPctVal(fillRate)}` : '未埋请求'}`
        : fillRate != null
          ? `端填充 ${fmtPctVal(fillRate)} (${formatNum(mon.ad_request_cnt)}请求)`
          : '客户端未埋 ad_request',
      formula: '完播率 = ad_close(completed) ÷ ad_show；流量主曝光率 = 微信结算曝光 ÷ 成功拉取次数',
      source: pubExpRate != null ? '流量主曝光率 + 端打点完播' : '端打点统计',
      benchmark: '完播率健康线 ≥85%–90%；流量主曝光率健康线 ≥80%，<65% 通常存在 SDK 重复拉取浪费',
    },
  ]

  const pubKpis = [
    {
      label: '投放总消耗',
      value: fmtMoney(pub.spend_cny, 2),
      delta: computeDelta(pub.spend_cny, pub.prev_spend_cny),
      sub: pub.net_margin_cny != null
        ? `净毛利 ${pub.net_margin_cny >= 0 ? '+' : ''}${fmtMoney(pub.net_margin_cny, 2)}`
        : revPending
          ? '净毛利 待出账'
          : '净毛利 —',
      formula: '腾讯广告买量消耗 + 渠道成本台账（视频号加热/达人/CPS）；净毛利 = 已结算收入 - 对应消耗',
      source: pub.spend_source === 'tencent_ads_live' ? '腾讯广告实时' : '投放台账',
      benchmark: '用于衡量全渠道资金投入与单日现金流盈亏',
    },
    {
      label: '综合 CPI',
      value: pub.blended_cpi_cny != null ? fmtMoney(pub.blended_cpi_cny, 2) : '—',
      delta: computeDelta(pub.blended_cpi_cny, pub.prev_blended_cpi_cny, true),
      sub: pub.break_even_cpi_cny != null
        ? `打平 CPI ${fmtMoney(pub.break_even_cpi_cny * roasMult, 2)}`
        : '暂无消耗',
      formula: '窗口总投放消耗 ÷ 窗口总新增人数（越低越好）',
      source: '投放消耗 ÷ 归并新增',
      benchmark: '综合 CPI 低于「盈亏平衡 CPI（预估 D30 LTV）」即具备 30 天回本空间',
    },
    {
      label: 'D0 ROAS',
      value: fmtPctRatio(d0RoasVal),
      delta: computeDelta(d0RoasVal, prevD0RoasVal),
      valTone: roasTone(d0RoasVal),
      sub: `D0 LTV ${fmtMoney(pub.ltv_d0, 3)}`,
      formula: '已结算真实收入 ÷ 对应日投放消耗（开启「含激励」按微信 180 天 ×1.35 折算）',
      source: '官方结算真值',
      benchmark: '纯 IAA 小游戏 D0/D1 ROAS ≥30%–40% 为健康起量线',
    },
    {
      label: 'D7 ROAS',
      value: fmtPctRatio(d7RoasVal),
      valTone: roasTone(d7RoasVal),
      sub: `D7 LTV ${fmtMoney(pub.ltv_d7, 3)}${d3RoasVal != null ? ` · D3 ${fmtPctRatio(d3RoasVal)}` : ''}`,
      formula: '满 7 天成熟队列按消耗加权的 D7 LTV ÷ CPI',
      source: '分广告位真实 eCPM 校准',
      benchmark: '纯 IAA 放量参考：D7 ROAS ≥75%–90%',
    },
    {
      label: 'D30 预测 ROAS',
      value: fmtPctRatio(d30RoasVal),
      valTone: roasTone(d30RoasVal),
      pill: d30RoasVal != null
        ? {
            label: d30RoasVal >= 1 ? '可回本' : d30RoasVal >= 0.75 ? '临界' : '亏损',
            tone: healthTone(d30RoasVal, 1.0, 0.75),
          }
        : null,
      sub: `D30预估LTV ${fmtMoney(pub.ltv_d30_projected, 3)}`,
      formula: '成熟队列外推 D30 LTV ÷ CPI（优先实测 D30，其次 D7×1.9 或 D3×3.2）',
      source: '队列 LTV 预测模型',
      benchmark: '≥100% 为 30 天回本安全线，75%–100% 临界观察',
    },
    hasUaFunnel
      ? {
          label: '买量 CTR / CPC',
          value: `${fmtPctRatio(pub.ua_ctr)} / ${pub.ua_cpc_cny != null ? fmtMoney(pub.ua_cpc_cny, 2) : '—'}`,
          sub: `CPM ${fmtMoney(pub.ua_cpm_cny, 1)} · 点转新 ${fmtPctRatio(pub.click_to_new_rate)}`,
          formula: 'CTR = 点击÷曝光；CPC = 消耗÷点击；点转新 = 新增÷点击',
          source: '广告平台投放漏斗',
          benchmark: '定位素材吸睛力（CTR）与落地激活损耗（点转新）',
        }
      : {
          label: 'LTV 周期阶梯',
          value: pub.ltv_d7 != null
            ? `D7 ${fmtMoney(pub.ltv_d7, 2)}`
            : pub.ltv_d3 != null
              ? `D3 ${fmtMoney(pub.ltv_d3, 2)}`
              : fmtMoney(pub.ltv_d0, 2),
          sub: `D0 ${fmtMoney(pub.ltv_d0, 2)} · D3 ${fmtMoney(pub.ltv_d3, 2)} · D14 ${fmtMoney(pub.ltv_d14, 2)}`,
          formula: '各成熟队列累计人均贡献（按队列新增人数加权）',
          source: '分广告位真实 eCPM 校准',
          benchmark: '观察 D0→D3→D7→D14 长尾变现爬坡斜率',
        },
  ]

  // 广告观看深度分布（5 档堆积条）
  const rawDepthBins = mon.ad_depth_bins || []
  const depthHasUsers = rawDepthBins.some((b) => (b.users || 0) > 0)
  const adDepth = depthHasUsers
    ? {
        summaryText: `活跃 ${formatNum(scale.dau)}人 · 看广 ${formatNum(adUsersInDau)}人 · 零广 ${formatNum(zeroAdUsers)}人`,
        bars: rawDepthBins
          .filter((b) => (b.users || 0) > 0)
          .map((b) => ({
            key: b.key,
            tone: b.tone,
            widthPct: Math.max(4, Math.round((b.share || 0) * 1000) / 10),
          })),
        items: rawDepthBins.map((b) => ({
          key: b.key,
          label: b.label,
          tone: b.tone,
          usersText: `${formatNum(b.users)}人`,
          pctText: `${Math.round((b.share || 0) * 100)}%`,
          empty: !(b.users > 0),
        })),
      }
    : null

  // 数据可信度与技术健康卡
  const techRaw = (dataHealthRaw && dataHealthRaw.tech) || null
  const trustChips = []
  if (dataHealthRaw) {
    trustChips.push({ text: `${dauSourceLabel(dataHealthRaw.dau_source)} · 剔GM`, warn: false })
  }
  if (techRaw && techRaw.boot_p50_ms) {
    trustChips.push({ text: `首屏 ${fmtBootMs(techRaw.boot_p50_ms)}`, warn: techRaw.boot_p50_ms > 5000 })
  }
  if (techRaw && techRaw.error_rate != null) {
    trustChips.push({ text: `报错 ${fmtPctRatio(techRaw.error_rate)}`, warn: techRaw.error_rate > 0.05 })
  }
  if (techRaw && techRaw.openid_coverage_rate != null) {
    trustChips.push({ text: `OpenID ${Math.round(techRaw.openid_coverage_rate)}%`, warn: techRaw.openid_coverage_rate < 60 })
  }
  const trustCard = dataHealthRaw
    ? {
        status: dataHealthRaw.status || 'healthy',
        statusTitle:
          dataHealthRaw.status === 'critical'
            ? '数据/技术高危预警'
            : dataHealthRaw.status === 'warning'
              ? '数据/技术体检提醒'
              : '数据口径校验通过',
        anomalyCount: (dataHealthRaw.anomalies || []).length,
        p0Count: dataHealthRaw.p0_count || 0,
        chips: trustChips,
        anomalies: dataHealthRaw.anomalies || [],
      }
    : null

  const trafficRaw = raw.traffic_mix || {}
  const trafficItems = (trafficRaw.items || []).map((item) => ({
    channel_group: item.channel_group,
    label: item.label,
    color: item.color,
    usersText: formatNum(item.users),
    pctText: fmtPctRatio(item.share),
    widthPct: Math.max(3, Math.round((item.share || 0) * 1000) / 10),
  }))

  return {
    computedAt: raw.computed_at ? formatTime(raw.computed_at) : '',
    rangeText: query.from_date ? `${shortDate(query.from_date)}~${shortDate(query.to_date)}` : '',
    cohortText: ret.cohort_from_date ? `队列 ${shortDate(ret.cohort_from_date)}~${shortDate(ret.cohort_to_date)}` : '',
    compareLabel: query.compare_label || '较昨日',
    canUseIncentive,
    revBadge,
    iapBadge: (mon.iap_revenue_cny || 0) > 0
      ? `IAP ${fmtMoney(mon.iap_revenue_cny, 2)} · ${fmtPctRatio(mon.pay_rate)}`
      : '',
    heroStats,
    trustCard,
    adDepth,
    scaleKpis,
    retentionKpis,
    monKpis,
    pubKpis,
    trendChart: buildTrendChart(raw.daily_rows, trendView, roasMult),
    onlineCard: buildOnlineCard(raw.online_curve),
    trafficCard: {
      totalText: trafficRaw.total_users ? `${formatNum(trafficRaw.total_users)} 人` : '',
      rangeText: trafficRaw.from_date ? `${shortDate(trafficRaw.from_date)}~${shortDate(trafficRaw.to_date)}` : '',
      items: trafficItems,
    },
    verdict: overallVerdict(pub, roasMult),
    ledger: buildLedger(raw.daily_rows, roasMult),
  }
}

Page({
  data: {
    loading: true,
    refreshing: false,
    error: '',
    gameKey: 'hotpot',
    gameName: '',
    gameMark: '游',
    gameIcon: '',
    platformLabel: '微信',
    windowLabel: '今天',
    computedAt: '',
    rangeText: '',
    cohortText: '',
    compareLabel: '较昨日',
    canUseIncentive: false,
    roasMode: 'cash',
    trendView: 'scale',
    trendSpan: 14,
    ledgerTab: 'biz',
    showAllRows: false,
    skelItems: [1, 2, 3, 4, 5, 6],
    revBadge: null,
    iapBadge: '',
    heroStats: [],
    trustCard: null,
    trustOpen: false,
    adDepth: null,
    metricSheet: null,
    scaleKpis: [],
    retentionKpis: [],
    monKpis: [],
    pubKpis: [],
    trendChart: null,
    onlineCard: null,
    trafficCard: null,
    verdict: null,
    ledger: null,
  },

  onShow() {
    diag.log('dashboard-core-onShow')
    auth.selectTab(this, 1)
    this.load(filterStore.read())
  },

  onReady() {
    diag.log('dashboard-core-onReady')
  },

  onPullDownRefresh() {
    this.load(filterStore.read()).finally(() => wx.stopPullDownRefresh())
  },

  onFilterChange(event) {
    this.load(event.detail)
  },

  onRetry() {
    this.load(filterStore.read())
  },

  openRelease() {
    const { gameKey } = this.data
    if (!gameKey) return
    wx.navigateTo({ url: `/pages/release-detail/index?gameKey=${encodeURIComponent(gameKey)}` })
  },

  setRoasMode(event) {
    const mode = event.currentTarget.dataset.mode
    if (!mode || mode === this.data.roasMode) return
    this.setData({ roasMode: mode })
    if (this._raw) this.applyViewModel(this._raw, this.data.trendView, mode)
  },

  setTrendView(event) {
    const view = event.currentTarget.dataset.view
    if (!view || view === this.data.trendView) return
    this.setData({ trendView: view })
    if (this._raw) this.applyViewModel(this._raw, view, this.data.roasMode)
  },

  setTrendSpan(event) {
    const span = Number(event.currentTarget.dataset.span) === 30 ? 30 : 14
    if (span === this.data.trendSpan) return
    this.setData({ trendSpan: span })
    this.load(filterStore.read(), span)
  },

  setLedgerTab(event) {
    const tab = event.currentTarget.dataset.tab
    if (!tab || tab === this.data.ledgerTab) return
    this.setData({ ledgerTab: tab })
  },

  toggleRows() {
    this.setData({ showAllRows: !this.data.showAllRows })
  },

  toggleTrust() {
    this.setData({ trustOpen: !this.data.trustOpen })
  },

  onTapMetric(event) {
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const group = ds.group
    const idx = Number(ds.index)
    const list = this.data[group]
    if (!Array.isArray(list) || !list[idx]) return
    const item = list[idx]
    try {
      if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
    } catch (e) {}
    this.setData({
      metricSheet: {
        label: item.label || '',
        value: item.value || '—',
        sub: item.sub || '',
        formula: item.formula || '标准运营/商业化统计口径',
        source: item.source || '实时打点 + 流量主 T+1',
        benchmark: item.benchmark || '',
      },
    })
  },

  closeMetricSheet() {
    this.setData({ metricSheet: null })
  },

  noop() {},

  applyViewModel(raw, trendView, roasMode) {
    const vm = buildViewModel(raw, trendView, roasMode)
    if (!vm) return
    this.setData(Object.assign({ loading: false }, vm))
  },

  load(filter, spanOverride) {
    const current = filter || filterStore.read()
    const span = spanOverride || this.data.trendSpan || 14
    const game = findGame(current.gameKey) || { gameKey: current.gameKey, displayName: current.gameKey }
    const query = Object.assign(
      { game: current.gameKey, platform: current.platform, trend_days: span },
      windowQuery(current.windowKey),
    )

    const seq = (this._seq || 0) + 1
    this._seq = seq
    const cacheKey = `dash_core_v5:${current.gameKey}:${current.platform}:${current.windowKey}:${span}`
    const cachedRaw = session.take(cacheKey)

    const basePatch = {
      gameKey: current.gameKey,
      gameName: game.displayName,
      gameMark: String(game.displayName || '游').slice(0, 1),
      gameIcon: icons.displaySrc(current.gameKey),
      platformLabel: PLAT_MAP[current.platform] || current.platform,
      windowLabel: WIN_MAP[String(current.windowKey)] || '今天',
      refreshing: true,
      error: '',
    }

    if (cachedRaw) {
      this._raw = cachedRaw
      const vm = buildViewModel(cachedRaw, this.data.trendView, this.data.roasMode)
      this.setData(Object.assign(basePatch, { loading: false }, vm || {}))
    } else {
      this._raw = null
      this.setData(Object.assign(basePatch, { loading: true }))
    }

    return api.get('/api/realtime/core-dashboard', query)
      .then((res) => {
        if (seq !== this._seq) return
        if (!res || res.ok === false) {
          this.setData({
            loading: false,
            refreshing: false,
            error: (res && (res.error || res.code)) || '核心大盘加载失败',
          })
          return
        }
        this._raw = res
        session.save(cacheKey, res)
        const vm = buildViewModel(res, this.data.trendView, this.data.roasMode)
        this.setData(Object.assign({ loading: false, refreshing: false, error: '' }, vm || {}))
        diag.log(`dashboard-core-ok game=${current.gameKey} dau=${res.scale && res.scale.dau}`)
      })
      .catch((err) => {
        if (seq !== this._seq) return
        this.setData({
          loading: false,
          refreshing: false,
          error: (err && err.message) || '核心大盘加载异常',
        })
      })
  },
})
