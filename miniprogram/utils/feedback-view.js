const { findGame } = require('./games')

const SOURCE_META = {
  wechat_game_circle: { label: '游戏圈', tone: 'green' },
  wechat_mp_feedback: { label: '用户反馈', tone: 'red' },
  wechat_channels_comment: { label: '视频号', tone: 'purple' },
  taptap_review: { label: 'TapTap', tone: 'blue' },
  douyin_comment: { label: '抖音评论', tone: 'purple' },
  in_game_feedback: { label: '游戏内', tone: 'blue' },
}

const CATEGORY_META = {
  bug_crash: { label: '闪退/黑屏', tone: 'red' },
  save_ad_issue: { label: '存档/广告', tone: 'amber' },
  balance_monetization: { label: '数值/体验', tone: 'amber' },
  expectation_gap: { label: '引导/预期', tone: 'purple' },
  feature_praise: { label: '建议/口碑', tone: 'green' },
  noise_spam: { label: '水帖', tone: 'muted' },
}

const STATUS_META = {
  new: { label: '待处理', tone: 'blue' },
  planned: { label: '已入规划', tone: 'purple' },
  resolved: { label: '已解决', tone: 'green' },
  ignored: { label: '已忽略', tone: 'muted' },
}

const CATEGORY_ORDER = [
  { key: 'bug_crash', label: '闪退/黑屏', tone: 'red' },
  { key: 'save_ad_issue', label: '存档/广告', tone: 'amber' },
  { key: 'balance_monetization', label: '数值/体验', tone: 'amber' },
  { key: 'expectation_gap', label: '引导/预期', tone: 'purple' },
  { key: 'feature_praise', label: '建议/口碑', tone: 'green' },
]

function pad2(n) {
  return n < 10 ? `0${n}` : String(n)
}

function formatDateTime(ts, nowMs) {
  if (!ts) return ''
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date(nowMs != null ? Number(nowMs) : Date.now())
  if (d.getFullYear() !== now.getFullYear()) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
  }
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function formatAgeBadge(ts, nowMs) {
  if (!ts) return ''
  const n = Number(ts)
  if (!Number.isFinite(n) || n <= 0) return ''
  const now = nowMs != null ? Number(nowMs) : Date.now()
  const ageDays = Math.floor((now - n) / 86400000)
  if (ageDays <= 30) return ''
  if (ageDays >= 60) return `早期·${Math.floor(ageDays / 30)}个月前`
  return `早期·${ageDays}天前`
}

function buildClassificationChips(overview) {
  const ov = overview || {}
  const srcCounts = ov.source_counts || {}
  const catCounts = ov.category_counts || {}
  const circleCnt = Number(srcCounts.wechat_game_circle || 0)
  const mpCnt = Number(srcCounts.wechat_mp_feedback || 0)
  const tapCnt = Number(srcCounts.taptap_review || 0)
  const chCnt = Number(srcCounts.wechat_channels_comment || 0)
  const dyCnt = Number(srcCounts.douyin_comment || 0)
  const inGameCnt = Number(srcCounts.in_game_feedback || 0)
  const totalSrc = Object.keys(srcCounts).reduce((acc, k) => acc + Number(srcCounts[k] || 0), 0)

  const channelChips = [
    { key: 'all', label: '全部渠道', count: totalSrc, tone: 'blue' },
    { key: 'wechat_game_circle', label: '微信游戏圈', count: circleCnt, tone: 'green' },
    { key: 'wechat_mp_feedback', label: '用户反馈工单', count: mpCnt, tone: 'red' },
    { key: 'taptap_review', label: 'TapTap评价', count: tapCnt, tone: 'blue' },
  ]
  if (chCnt > 0) channelChips.push({ key: 'wechat_channels_comment', label: '微信视频号', count: chCnt, tone: 'purple' })
  if (dyCnt > 0) channelChips.push({ key: 'douyin_comment', label: '抖音评论', count: dyCnt, tone: 'purple' })
  if (inGameCnt > 0) channelChips.push({ key: 'in_game_feedback', label: '游戏内/录入', count: inGameCnt, tone: 'blue' })

  const categoryChips = [{ key: 'all', label: '全部分类', count: totalSrc, tone: 'blue' }].concat(
    CATEGORY_ORDER.map((c) => ({
      key: c.key,
      label: c.label,
      count: Number(catCounts[c.key] || 0),
      tone: c.tone,
    })),
  )

  return { channelChips, categoryChips }
}

function formatDeviceBadge(dev) {
  if (!dev || typeof dev !== 'object') return ''
  const parts = []
  const model = [dev.brand, dev.model].filter(Boolean).join(' ')
  if (model) parts.push(model)
  if (dev.system) parts.push(dev.system)
  if (dev.cpuType) parts.push(String(dev.cpuType).replace(/^vendor\s+/i, ''))
  if (dev.memorySize) parts.push(`${(Number(dev.memorySize) / 1024).toFixed(1)}G`)
  return parts.join(' · ')
}

function mapFeedbackCard(item, iconLookup, nowMs) {
  const x = item || {}
  const g = findGame(x.game_key)
  const gameName = (g && (g.displayName || g.name)) || x.game_key || '小游戏'
  const src = SOURCE_META[x.source] || { label: x.source || '反馈', tone: 'blue' }
  const cat = CATEGORY_META[x.ai_category] || { label: '', tone: 'muted' }
  const st = STATUS_META[x.triage_status] || { label: '待处理', tone: 'blue' }
  const typeText =
    x.item_type === 'comment'
      ? '评论'
      : x.item_type === 'bug_ticket'
        ? '异常工单'
        : x.item_type === 'review'
          ? '评价'
          : '主帖'
  const prio = x.ai_priority || 'P3'
  const prioTone = prio === 'P0' ? 'red' : prio === 'P1' ? 'amber' : prio === 'P2' ? 'blue' : 'muted'
  const tags = Array.isArray(x.author_tags) ? x.author_tags.slice(0, 3) : []
  const medias = Array.isArray(x.media_urls) ? x.media_urls.slice(0, 4) : []
  const ageBadge = formatAgeBadge(x.published_at, nowMs)
  return {
    id: x.id,
    gameKey: x.game_key || '',
    gameName,
    gameIcon: typeof iconLookup === 'function' ? iconLookup(x.game_key) : '',
    source: x.source || '',
    sourceLabel: `${src.label}·${typeText}`,
    sourceTone: src.tone,
    categoryKey: x.ai_category || '',
    categoryLabel: cat.label,
    categoryTone: cat.tone,
    priority: prio,
    priorityTone: prioTone,
    valueScore: Number(x.ai_value_score || 0),
    isValuable: Boolean(x.ai_is_valuable),
    isOfficial: Boolean(x.is_official),
    isArchive: Boolean(ageBadge),
    ageBadge,
    status: x.triage_status || 'new',
    statusLabel: x.target_version ? `${st.label} ${x.target_version}` : st.label,
    statusTone: st.tone,
    targetVersion: x.target_version || '',
    ownerNote: x.owner_note || '',
    authorName: x.author_name || '匿名玩家',
    authorTags: tags,
    deviceBadge: formatDeviceBadge(x.device_info),
    title: x.title || '',
    content: x.content || '',
    mediaUrls: medias,
    aiSummary: x.ai_summary || '',
    aiAction: x.ai_action_suggestion || '',
    viewCount: Number(x.view_count || 0),
    likeCount: Number(x.like_count || 0),
    replyCount: Number(x.reply_count || 0),
    timeText: formatDateTime(x.published_at, nowMs),
  }
}

function buildRoadmapCopyText(gameName, digest) {
  if (!digest) return ''
  const lines = [
    `【${gameName || '全部游戏'} · 玩家反馈下版本规划建议】`,
    `总评：${digest.executive_summary || ''}`,
    '',
  ]
  const appendList = (heading, arr) => {
    if (!Array.isArray(arr) || !arr.length) return
    lines.push(heading)
    arr.forEach((b, i) => {
      lines.push(`${i + 1}. [${b.priority || 'P1'}] ${b.title || ''}`)
      if (b.suggested_action) lines.push(`   建议：${b.suggested_action}`)
      if (Array.isArray(b.evidence_quotes) && b.evidence_quotes.length) {
        lines.push(`   原声：${b.evidence_quotes[0]}`)
      }
    })
    lines.push('')
  }
  appendList('🔴 P0 必修缺陷', digest.p0_fixes)
  appendList('🟡 P1 数值/玩法调优', digest.p1_improvements)
  appendList('🟢 P2 玩法愿望单', digest.p2_wishlist)
  if (Array.isArray(digest.community_highlights) && digest.community_highlights.length) {
    lines.push('✨ 核心玩家口碑')
    digest.community_highlights.forEach((h) => lines.push(`- ${h}`))
  }
  return lines.join('\n')
}

function formatRelativeSyncTime(ts, nowMs) {
  if (!ts) return '尚未同步'
  const n = Number(ts)
  if (!Number.isFinite(n) || n <= 0) return '尚未同步'
  const now = nowMs != null ? Number(nowMs) : Date.now()
  const diffMin = Math.max(0, Math.floor((now - n) / 60000))
  if (diffMin <= 1) return '刚刚更新'
  if (diffMin < 60) return `${diffMin}分钟前`
  const hours = Math.floor(diffMin / 60)
  if (hours < 24) return `${hours}小时前`
  return formatDateTime(n, now)
}

function buildSyncHealthBanner(overview, selectedGame, nowMs) {
  const ov = overview || {}
  const now = nowMs != null ? Number(nowMs) : Date.now()
  const sh = ov.sync_health
  if (sh && typeof sh === 'object') {
    const lastOk = sh.last_ok_sync_at || sh.last_sync_at || 0
    const freshnessText = lastOk
      ? `最近同步 ${formatDateTime(lastOk, now)}（${formatRelativeSyncTime(lastOk, now)}）`
      : '尚未有成功同步记录'
    const reasons = Array.isArray(sh.reasons) ? sh.reasons.filter(Boolean) : []
    const tone = sh.status === 'error' ? 'danger' : sh.status === 'stale' || sh.status === 'partial' ? 'warn' : 'ok'
    const showBanner = tone !== 'ok'
    const hiddenNewerCount = Number(sh.hidden_newer_count || 0)
    return {
      status: sh.status || 'ok',
      tone,
      showBanner,
      runnerOnline: sh.runner_online !== false,
      title: sh.headline || (showBanner ? '舆情未更新到最新' : '舆情已同步至最新'),
      detail: reasons.join('；'),
      freshnessText,
      latestItemText: sh.latest_item_at ? formatDateTime(sh.latest_item_at, now) : '',
      hiddenNewerCount,
      hasHiddenNewer: hiddenNewerCount > 0,
    }
  }

  // 向下兼容旧后端：从 games[].channels 推导真实同步状态
  const games = Array.isArray(ov.games) ? ov.games : []
  const scoped =
    selectedGame && selectedGame !== 'all'
      ? games.filter((g) => g && g.game_key === selectedGame)
      : games
  let lastOk = 0
  let okCnt = 0
  const errMsgs = []
  scoped.forEach((g) => {
    const chs = Array.isArray(g && g.channels) ? g.channels : []
    chs.forEach((c) => {
      if (!c) return
      const ts = Number(c.synced_at || 0)
      if (c.status === 'ok') {
        okCnt += 1
        if (ts > lastOk) lastOk = ts
      } else if (c.status === 'error' || c.status === 'cookie_expired') {
        errMsgs.push(`${g.display_name || g.game_key}：${c.message || c.status}`)
      }
    })
  })
  const staleMin = lastOk > 0 ? Math.floor((now - lastOk) / 60000) : null
  const isErr = okCnt === 0 && errMsgs.length > 0
  const isStale = !lastOk || (staleMin !== null && staleMin >= 120)
  const isPartial = errMsgs.length > 0 && okCnt > 0
  const tone = isErr ? 'danger' : isStale || isPartial ? 'warn' : 'ok'
  const title = isErr
    ? '舆情拉取失败，当前未更新到最新'
    : isStale
      ? '舆情较久未更新，当前可能不是最新'
      : isPartial
        ? '部分渠道同步异常，最新内容可能不全'
        : '舆情同步正常'
  const detail = errMsgs.length
    ? errMsgs.slice(0, 2).join('；')
    : isStale && lastOk > 0
      ? `距上次成功同步已超过 ${Math.floor(staleMin / 60)} 小时，可点「立即拉取」刷新`
      : isStale
        ? '尚未有成功同步记录'
        : ''
  return {
    status: isErr ? 'error' : isStale ? 'stale' : isPartial ? 'partial' : 'ok',
    tone,
    showBanner: tone !== 'ok',
    runnerOnline: true,
    title,
    detail,
    freshnessText: lastOk ? `最近同步 ${formatDateTime(lastOk, now)}（${formatRelativeSyncTime(lastOk, now)}）` : '尚未同步',
    latestItemText: '',
    hiddenNewerCount: 0,
    hasHiddenNewer: false,
  }
}

function summarizeSyncOutcome(opts) {
  const o = opts || {}
  if (o.error) {
    const msg = typeof o.error === 'string' ? o.error : (o.error && o.error.message) || '网络或服务异常'
    return {
      tone: 'danger',
      title: '拉取失败 · 当前未更新到最新',
      detail: msg,
      toastTitle: '拉取失败，请看顶部原因',
    }
  }
  const job = o.job || null
  const res = o.syncRes || null
  if (job && job.status === 'failed') {
    return {
      tone: 'danger',
      title: '舆情拉取失败 · 当前未更新到最新',
      detail: job.error_message || job.step_text || '执行器拉取异常，请检查微信 MP 登录态或网络后重试',
      toastTitle: '拉取失败，未更新到最新',
    }
  }
  if (o.timedOut) {
    const progress = job && job.step_text ? `（当前进度：${job.step_text}）` : ''
    return {
      tone: 'warn',
      title: '拉取耗时较长 · 后台仍在同步中',
      detail: `当前列表可能还不是最新${progress}，请等待约 30 秒后点右上角「刷新」查看最新结果。`,
      toastTitle: '后台仍在同步，稍后刷新',
    }
  }
  if (job && job.status === 'succeeded') {
    const step = String(job.step_text || '')
    const hasWarn = step.indexOf('⚠️') >= 0 || /失败|部分更新/.test(step)
    const preNote = res && res.partial && res.message ? `；${res.message}` : ''
    if (hasWarn || (res && res.partial)) {
      return {
        tone: 'warn',
        title: '部分渠道未更新到最新',
        detail: `${step || '部分游戏拉取异常'}${preNote}`,
        toastTitle: '部分同步异常，请看提示',
      }
    }
    return {
      tone: 'ok',
      title: '舆情已同步至最新',
      detail: step || (res && res.message) || '微信官方用户反馈与游戏圈均已刷新',
      toastTitle: '舆情已更新至最新',
    }
  }
  if (res) {
    if (res.ok === false) {
      return {
        tone: 'danger',
        title: '拉取失败 · 当前未更新到最新',
        detail: res.error || res.message || '服务端同步失败',
        toastTitle: '拉取失败，未更新到最新',
      }
    }
    if (res.runner === 'offline' || res.partial || !res.job) {
      return {
        tone: 'warn',
        title: res.runner === 'offline' ? '执行器离线 · 游戏圈未更新到最新' : '部分渠道未更新到最新',
        detail: res.message || '微信官方用户反馈已刷新，但游戏圈未能同步，请确认 Mac 本机执行器在线。',
        toastTitle: '部分未更新，请看原因',
      }
    }
  }
  return {
    tone: 'ok',
    title: '舆情已更新',
    detail: '',
    toastTitle: '舆情已更新',
  }
}

module.exports = {
  SOURCE_META,
  CATEGORY_META,
  CATEGORY_ORDER,
  STATUS_META,
  formatDateTime,
  formatRelativeSyncTime,
  formatAgeBadge,
  formatDeviceBadge,
  buildClassificationChips,
  buildSyncHealthBanner,
  summarizeSyncOutcome,
  mapFeedbackCard,
  buildRoadmapCopyText,
}
