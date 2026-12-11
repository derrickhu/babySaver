const { findGame } = require('./games')

const SOURCE_META = {
  wechat_game_circle: { label: '游戏圈', tone: 'green' },
  wechat_mp_feedback: { label: '用户反馈', tone: 'red' },
  douyin_comment: { label: '抖音评论', tone: 'purple' },
  taptap_review: { label: 'TapTap', tone: 'blue' },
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

function pad2(n) {
  return n < 10 ? `0${n}` : String(n)
}

function formatDateTime(ts) {
  if (!ts) return ''
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return ''
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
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

function mapFeedbackCard(item, iconLookup) {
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
  return {
    id: x.id,
    gameKey: x.game_key || '',
    gameName,
    gameIcon: typeof iconLookup === 'function' ? iconLookup(x.game_key) : '',
    source: x.source || '',
    sourceLabel: `${src.label}·${typeText}`,
    sourceTone: src.tone,
    categoryLabel: cat.label,
    categoryTone: cat.tone,
    priority: prio,
    priorityTone: prioTone,
    valueScore: Number(x.ai_value_score || 0),
    isValuable: Boolean(x.ai_is_valuable),
    isOfficial: Boolean(x.is_official),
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
    timeText: formatDateTime(x.published_at),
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

module.exports = {
  SOURCE_META,
  CATEGORY_META,
  STATUS_META,
  formatDateTime,
  formatDeviceBadge,
  mapFeedbackCard,
  buildRoadmapCopyText,
}
