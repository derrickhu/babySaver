const test = require('node:test')
const assert = require('node:assert/strict')

const {
  buildRoadmapCopyText,
  formatDeviceBadge,
  mapFeedbackCard,
} = require('../miniprogram/utils/feedback-view')

test('formatDeviceBadge renders brand, model, OS, CPU, and RAM cleanly', () => {
  const txt = formatDeviceBadge({
    brand: 'HUAWEI',
    model: 'ART-AL00m',
    system: 'Android 10',
    cpuType: 'vendor Kirin710',
    memorySize: 3688,
  })
  assert.equal(txt, 'HUAWEI ART-AL00m · Android 10 · Kirin710 · 3.6G')
  assert.equal(formatDeviceBadge(null), '')
})

test('mapFeedbackCard formats WeChat MP feedback & Game Circle post cleanly', () => {
  const card = mapFeedbackCard(
    {
      id: 12,
      game_key: 'hotpot',
      source: 'wechat_mp_feedback',
      item_type: 'bug_ticket',
      title: '功能异常-黑屏白屏',
      content: '进去之后就黑屏了',
      author_name: 'lonely',
      author_tags: ['HUAWEI ART-AL00m'],
      device_info: { brand: 'HUAWEI', model: 'ART-AL00m', system: 'Android 10' },
      ai_category: 'bug_crash',
      ai_priority: 'P0',
      ai_value_score: 90,
      ai_is_valuable: true,
      ai_summary: '华为机型黑屏有音乐',
      ai_action_suggestion: '排查渲染兼容',
      triage_status: 'planned',
      target_version: 'v1.0.16',
      published_at: 1785563642000,
    },
    (gk) => `/images/games/${gk}.png`,
  )
  assert.equal(card.gameName, '别捞水果')
  assert.equal(card.sourceLabel, '用户反馈·异常工单')
  assert.equal(card.priority, 'P0')
  assert.equal(card.priorityTone, 'red')
  assert.equal(card.statusLabel, '已入规划 v1.0.16')
  assert.match(card.deviceBadge, /HUAWEI ART-AL00m/)
})

test('buildRoadmapCopyText formats P0/P1/P2 buckets and highlights for clipboard', () => {
  const text = buildRoadmapCopyText('别捞水果', {
    executive_summary: '优先修安卓黑屏闪屏',
    p0_fixes: [{ priority: 'P0', title: '华为黑屏', suggested_action: '修渲染', evidence_quotes: ['进去就黑屏'] }],
    p1_improvements: [],
    p2_wishlist: [],
    community_highlights: ['老玩家喜欢水果主题'],
  })
  assert.match(text, /别捞水果/)
  assert.match(text, /P0 必修缺陷/)
  assert.match(text, /华为黑屏/)
  assert.match(text, /老玩家喜欢水果主题/)
})
