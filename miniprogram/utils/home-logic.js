const { formatNum, formatYuan } = require('./format')

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function dayLabel(value) {
  const parts = String(value || '').split('-')
  if (parts.length < 3) return value || ''
  return `${Number(parts[1])}/${Number(parts[2])}`
}

function dayLong(value) {
  const parts = String(value || '').split('-')
  if (parts.length < 3) return value || ''
  return `${Number(parts[1])}月${Number(parts[2])}日`
}

function dayWithWeekday(value) {
  const text = dayLong(value)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return text
  const d = new Date(`${value}T12:00:00`)
  if (!Number.isFinite(d.getTime())) return text
  return `${text} ${WEEKDAYS[d.getDay()]}`
}

function monthLabel(value) {
  const parts = String(value || '').split('-')
  if (parts.length < 2) return value || ''
  return `${parts[0].slice(2)}年${Number(parts[1])}月`
}

function monthLong(value) {
  const parts = String(value || '').split('-')
  if (parts.length < 2) return value || ''
  return `${parts[0]}年${Number(parts[1])}月`
}

function sum(values) {
  return (values || []).reduce((total, value) => total + (Number(value) || 0), 0)
}

function average(values) {
  if (!values || !values.length) return 0
  return Math.round(sum(values) / values.length)
}

function pickAt(values, indexes) {
  return indexes.map((index) => (values || [])[index] || 0)
}

function pickGames(games, indexes) {
  return (games || []).map((game) => ({
    game_key: game.game_key,
    display_name: game.display_name,
    revenue: pickAt(game.revenue, indexes),
  }))
}

function sliceDaily(daily, indexes) {
  const days = (daily && daily.days) || []
  return {
    days: indexes.map((index) => days[index]),
    total: pickAt(daily && daily.total, indexes),
    games: pickGames(daily && daily.games, indexes),
    wechat: {
      total: pickAt(daily && daily.wechat && daily.wechat.total, indexes),
      games: pickGames(daily && daily.wechat && daily.wechat.games, indexes),
    },
    douyin: {
      total: pickAt(daily && daily.douyin && daily.douyin.total, indexes),
      games: pickGames(daily && daily.douyin && daily.douyin.games, indexes),
    },
  }
}

function collectAvailableDates(data) {
  const set = new Set()
  const add = (value) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) set.add(value)
  }
  ;((data && data.daily_trend && data.daily_trend.days) || []).forEach(add)
  ;((data && data.activity_daily && data.activity_daily.buckets) || []).forEach(add)
  add(data && data.month_t1_date)
  add(data && data.date_key)
  return Array.from(set).sort()
}

function resolveDateTarget(data, viewMode, customDate) {
  const todayKey = (data && data.date_key) || ''
  const yesterdayKey = (data && data.month_t1_date) || ''
  if (viewMode === 'yesterday' && yesterdayKey) {
    return {
      viewMode: 'yesterday',
      focusDate: yesterdayKey,
      isToday: false,
      isYesterday: true,
      todayKey,
      yesterdayKey,
    }
  }
  if (viewMode === 'day' && customDate) {
    if (todayKey && customDate === todayKey) {
      return {
        viewMode: 'today',
        focusDate: todayKey,
        isToday: true,
        isYesterday: false,
        todayKey,
        yesterdayKey,
      }
    }
    if (yesterdayKey && customDate === yesterdayKey) {
      return {
        viewMode: 'yesterday',
        focusDate: yesterdayKey,
        isToday: false,
        isYesterday: true,
        todayKey,
        yesterdayKey,
      }
    }
    return {
      viewMode: 'day',
      focusDate: customDate,
      isToday: false,
      isYesterday: false,
      todayKey,
      yesterdayKey,
    }
  }
  return {
    viewMode: 'today',
    focusDate: todayKey,
    isToday: true,
    isYesterday: false,
    todayKey,
    yesterdayKey,
  }
}

function stepDateTarget(data, viewMode, customDate, delta) {
  const dates = collectAvailableDates(data)
  if (!dates.length) return null
  const current = resolveDateTarget(data, viewMode, customDate)
  const anchor = current.focusDate || dates[dates.length - 1]
  let idx = dates.indexOf(anchor)
  if (idx < 0) idx = dates.length - 1
  const nextIdx = idx + delta
  if (nextIdx < 0 || nextIdx >= dates.length) return null
  const target = dates[nextIdx]
  if (target === current.todayKey) return { viewMode: 'today', customDate: '' }
  if (target === current.yesterdayKey) return { viewMode: 'yesterday', customDate: target }
  return { viewMode: 'day', customDate: target }
}

function canStepDate(data, viewMode, customDate) {
  const dates = collectAvailableDates(data)
  if (dates.length <= 1) return { canPrev: false, canNext: false }
  const current = resolveDateTarget(data, viewMode, customDate)
  const anchor = current.focusDate || dates[dates.length - 1]
  const idx = dates.indexOf(anchor)
  if (idx < 0) return { canPrev: true, canNext: false }
  return { canPrev: idx > 0, canNext: idx < dates.length - 1 }
}

function computeDeltaPill(curr, prev, prefix) {
  const c = Number(curr)
  const p = Number(prev)
  if (!Number.isFinite(c) || !Number.isFinite(p) || p <= 0) return { text: '', up: true }
  const pct = ((c - p) / p) * 100
  const sign = pct > 0 ? '+' : ''
  return {
    text: `${prefix}${sign}${pct.toFixed(1)}%`,
    up: pct >= 0,
  }
}

/**
 * 确定折线图采用的数据时间片：
 * 保持完整曲线供观察趋势，不再因为看昨日而坍缩成单点；
 * 若在当月视角下查看上月末（例如月初 1 号看昨天），自动展宽到近 30 天以便曲线上高亮该日。
 */
function resolveChartGrain(grain, target) {
  if (grain === 'year') return 'year'
  if (grain === 'month30') return 'month30'
  if (!target.isToday && target.focusDate && target.todayKey) {
    if (target.focusDate.slice(0, 7) !== target.todayKey.slice(0, 7)) {
      return 'month30'
    }
  }
  return 'mtd'
}

function seriesBundle(data, channel, grain) {
  const empty = {
    buckets: [], labels: [], longLabels: [], primary: [], total: [], wechat: [], douyin: [],
    games: [], wechatGames: [], douyinGames: [], byMonth: false,
  }
  if (!data) return empty
  const byMonth = grain === 'year'
  let source = null
  if (byMonth) {
    source = data.monthly_trend
  } else if (grain === 'month30') {
    source = data.daily_trend
  } else {
    const daily = data.daily_trend
    const days = (daily && daily.days) || []
    const monthKey = String(data.month_from_date || '').slice(0, 7)
    const indexes = []
    days.forEach((day, index) => {
      if (monthKey && String(day).slice(0, 7) === monthKey) indexes.push(index)
    })
    source = indexes.length ? sliceDaily(daily, indexes) : daily
  }
  if (!source) return empty
  const buckets = (byMonth ? source.months : source.days) || []
  const total = source.total || []
  const wechat = (source.wechat && source.wechat.total) || []
  const douyin = (source.douyin && source.douyin.total) || []
  const wechatGames = (source.wechat && source.wechat.games) || []
  const douyinGames = (source.douyin && source.douyin.games) || []
  const games = channel === 'wechat' ? wechatGames : channel === 'douyin' ? douyinGames : (source.games || [])
  const primary = channel === 'wechat' ? wechat : channel === 'douyin' ? douyin : total
  return {
    buckets,
    labels: buckets.map((b) => (byMonth ? monthLabel(b) : dayLabel(b))),
    longLabels: buckets.map((b) => (byMonth ? monthLong(b) : dayLong(b))),
    primary,
    total,
    wechat,
    douyin,
    games,
    wechatGames,
    douyinGames,
    byMonth,
  }
}

function sliceMetric(metric, indexes) {
  if (!metric) return { total: [], games: [] }
  return {
    total: pickAt(metric.total, indexes),
    games: (metric.games || []).map((game) => ({
      game_key: game.game_key,
      display_name: game.display_name,
      values: pickAt(game.values, indexes),
    })),
  }
}

function sliceActivity(source, indexes) {
  const buckets = (source && source.buckets) || []
  return {
    buckets: indexes.map((index) => buckets[index]),
    dau: sliceMetric(source && source.dau, indexes),
    ad_show: sliceMetric(source && source.ad_show, indexes),
    ad_users: sliceMetric(source && source.ad_users, indexes),
  }
}

function activityBundle(data, grain, metric) {
  const empty = {
    buckets: [], labels: [], longLabels: [], primary: [],
    dauGames: [], adsGames: [], dauTotal: [], adsTotal: [], adUsersTotal: [], byMonth: false,
  }
  if (!data) return empty
  const byMonth = grain === 'year'
  let source = null
  if (byMonth) {
    source = data.activity_monthly
  } else if (grain === 'month30') {
    source = data.activity_daily
  } else {
    const daily = data.activity_daily
    const buckets = (daily && daily.buckets) || []
    const monthKey = String(data.month_from_date || '').slice(0, 7)
    const indexes = []
    buckets.forEach((day, index) => {
      if (monthKey && String(day).slice(0, 7) === monthKey) indexes.push(index)
    })
    source = indexes.length ? sliceActivity(daily, indexes) : daily
  }
  if (!source) return empty
  const branch = metric === 'ads' ? source.ad_show : source.dau
  const buckets = source.buckets || []
  return {
    buckets,
    labels: buckets.map((b) => (byMonth ? monthLabel(b) : dayLabel(b))),
    longLabels: buckets.map((b) => (byMonth ? monthLong(b) : dayLong(b))),
    primary: (branch && branch.total) || [],
    dauGames: (source.dau && source.dau.games) || [],
    adsGames: (source.ad_show && source.ad_show.games) || [],
    dauTotal: (source.dau && source.dau.total) || [],
    adsTotal: (source.ad_show && source.ad_show.total) || [],
    adUsersTotal: (source.ad_users && source.ad_users.total) || [],
    byMonth,
  }
}

function lookupGameDayRevenue(dailyTrend, gameKey, dateKey) {
  if (!dailyTrend || !dateKey) return null
  const idx = (dailyTrend.days || []).indexOf(dateKey)
  if (idx < 0) return null
  const pickVal = (list) => {
    const found = (list || []).find((g) => g.game_key === gameKey)
    return found && found.revenue ? Number(found.revenue[idx]) || 0 : 0
  }
  return {
    total: pickVal(dailyTrend.games),
    wechat: pickVal(dailyTrend.wechat && dailyTrend.wechat.games),
    douyin: pickVal(dailyTrend.douyin && dailyTrend.douyin.games),
  }
}

function lookupGameDayActivity(activityDaily, gameKey, dateKey) {
  if (!activityDaily || !dateKey) return null
  const buckets = activityDaily.buckets || []
  const idx = buckets.indexOf(dateKey)
  if (idx < 0) return null
  const pickVal = (list, i) => {
    const found = (list || []).find((g) => g.game_key === gameKey)
    return found && found.values ? Number(found.values[i]) || 0 : 0
  }
  const dau = pickVal(activityDaily.dau && activityDaily.dau.games, idx)
  const ads = pickVal(activityDaily.ad_show && activityDaily.ad_show.games, idx)
  const adUsers = pickVal(activityDaily.ad_users && activityDaily.ad_users.games, idx)
  const prevDau = idx > 0 ? pickVal(activityDaily.dau && activityDaily.dau.games, idx - 1) : null
  return { dau, ads, adUsers, prevDau }
}

function lookupTotalDayRevenue(dailyTrend, channel, dateKey) {
  if (!dailyTrend || !dateKey) return null
  const idx = (dailyTrend.days || []).indexOf(dateKey)
  if (idx < 0) return null
  const total = Number((dailyTrend.total || [])[idx]) || 0
  const wechat = Number(((dailyTrend.wechat && dailyTrend.wechat.total) || [])[idx]) || 0
  const douyin = Number(((dailyTrend.douyin && dailyTrend.douyin.total) || [])[idx]) || 0
  const primary = channel === 'wechat' ? wechat : channel === 'douyin' ? douyin : total
  const prevPrimary = idx > 0
    ? Number(
      ((channel === 'wechat'
        ? dailyTrend.wechat && dailyTrend.wechat.total
        : channel === 'douyin'
          ? dailyTrend.douyin && dailyTrend.douyin.total
          : dailyTrend.total) || [])[idx - 1],
    ) || 0
    : null
  return { total, wechat, douyin, primary, prevPrimary }
}

function lookupTotalDayActivity(activityDaily, dateKey) {
  if (!activityDaily || !dateKey) return null
  const idx = (activityDaily.buckets || []).indexOf(dateKey)
  if (idx < 0) return null
  const dau = Number(((activityDaily.dau && activityDaily.dau.total) || [])[idx]) || 0
  const ads = Number(((activityDaily.ad_show && activityDaily.ad_show.total) || [])[idx]) || 0
  const adUsers = Number(((activityDaily.ad_users && activityDaily.ad_users.total) || [])[idx]) || 0
  const prevDau = idx > 0 ? Number(((activityDaily.dau && activityDaily.dau.total) || [])[idx - 1]) || 0 : null
  const prevAds = idx > 0 ? Number(((activityDaily.ad_show && activityDaily.ad_show.total) || [])[idx - 1]) || 0 : null
  const prevAdUsers = idx > 0 ? Number(((activityDaily.ad_users && activityDaily.ad_users.total) || [])[idx - 1]) || 0 : null
  return { dau, ads, adUsers, prevDau, prevAds, prevAdUsers }
}

function formatShortSignedPct(curr, prev) {
  const c = Number(curr)
  const p = Number(prev)
  if (!Number.isFinite(c) || !Number.isFinite(p) || p <= 0) return null
  const pct = ((c - p) / p) * 100
  const sign = pct > 0 ? '+' : ''
  return { text: `${sign}${pct.toFixed(1)}%`, up: pct >= 0 }
}

function formatDayHeadline(target) {
  if (target.isToday) return '今日实时'
  if (target.isYesterday) return `昨日复盘 · ${dayLabel(target.focusDate)}`
  return `历史单日 · ${dayWithWeekday(target.focusDate)}`
}

function buildInspectorRevenueSummary(bundle, index, channel) {
  const label = bundle.longLabels[index] || bundle.buckets[index] || ''
  const primary = Number(bundle.primary[index]) || 0
  const wx = Number(bundle.wechat[index]) || 0
  const dy = Number(bundle.douyin[index]) || 0
  const prev = index > 0 ? Number(bundle.primary[index - 1]) || 0 : null
  const delta = computeDeltaPill(primary, prev, bundle.byMonth ? '较上月 ' : '较前日 ')
  const split = channel === 'total'
    ? `微信 ¥${formatYuan(wx)} · 抖音 ¥${formatYuan(dy)}`
    : `${channel === 'wechat' ? '微信' : '抖音'}渠道`
  return {
    show: true,
    index,
    bucket: bundle.buckets[index] || '',
    canFocusDay: !bundle.byMonth && /^\d{4}-\d{2}-\d{2}$/.test(String(bundle.buckets[index] || '')),
    title: `${label} · 收入 ¥${formatYuan(primary)}`,
    sub: delta.text ? `${split} · ${delta.text}` : split,
    pillValue: `¥${formatYuan(primary)}`,
  }
}

function buildInspectorActivitySummary(bundle, index, metric) {
  const label = bundle.longLabels[index] || bundle.buckets[index] || ''
  const dau = Number(bundle.dauTotal[index]) || 0
  const ads = Number(bundle.adsTotal[index]) || 0
  const adUsers = Number((bundle.adUsersTotal || [])[index]) || 0
  const series = metric === 'ads' ? bundle.adsTotal : bundle.dauTotal
  const curr = Number(series[index]) || 0
  const prev = index > 0 ? Number(series[index - 1]) || 0 : null
  const delta = computeDeltaPill(curr, prev, bundle.byMonth ? '较上月 ' : '较前日 ')
  const penSeg = adUsers > 0 && dau > 0 ? ` · 看广 ${formatNum(adUsers)}人(${((adUsers / dau) * 100).toFixed(0)}%)` : ''
  const baseSub = `日活 ${formatNum(dau)} 人${penSeg} · 曝光 ${formatNum(ads)} 次`
  return {
    show: true,
    index,
    bucket: bundle.buckets[index] || '',
    canFocusDay: !bundle.byMonth && /^\d{4}-\d{2}-\d{2}$/.test(String(bundle.buckets[index] || '')),
    title: metric === 'ads'
      ? `${label} · 曝光 ${formatNum(ads)} 次`
      : `${label} · 日活 ${formatNum(dau)} 人`,
    sub: delta.text ? `${baseSub} · ${delta.text}` : baseSub,
    pillValue: metric === 'ads' ? `${formatNum(ads)}次` : `${formatNum(dau)}人`,
  }
}

module.exports = {
  dayLabel,
  dayLong,
  dayWithWeekday,
  monthLabel,
  monthLong,
  sum,
  average,
  collectAvailableDates,
  resolveDateTarget,
  stepDateTarget,
  canStepDate,
  computeDeltaPill,
  resolveChartGrain,
  seriesBundle,
  activityBundle,
  lookupGameDayRevenue,
  lookupGameDayActivity,
  lookupTotalDayRevenue,
  lookupTotalDayActivity,
  formatShortSignedPct,
  formatDayHeadline,
  buildInspectorRevenueSummary,
  buildInspectorActivitySummary,
}
