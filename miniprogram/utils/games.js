const GAMES = [
  { gameKey: 'hotpot', displayName: '别捞水果', wechatAppId: 'wxe56f9e1228fd4b5b', panels: ['level_progress', 'hotpot_fruit_slice', 'hotpot_daily_limited'] },
  { gameKey: 'huahua', displayName: '花花妙屋', wechatAppId: 'wx67b4d58810df8bba', douyinAppId: 'ttdcecaa51428b884502', panels: ['huahua_growth', 'huahua_order_funnel', 'huahua_engagement', 'huahua_economy_flow'] },
  { gameKey: 'caizhu', displayName: '彩珠五连', wechatAppId: 'wx19255301c4f7232e', panels: ['level_progress', 'caizhu_gameplay'] },
  { gameKey: 'petTower', displayName: '灵宠消消塔', wechatAppId: 'wx53b03390106eff65', douyinAppId: 'tt64d6126bfab7cc5502', panels: ['pet_tower_gameplay', 'level_progress'] },
  { gameKey: 'wujin_wenzhang', displayName: '无尽纹章', wechatAppId: 'wx66bc130bc0543621', douyinAppId: 'tt0dfa7b479384039202', panels: ['wujin_gameplay', 'level_progress'] },
  { gameKey: 'cunkou', displayName: '村口大战外星人', wechatAppId: 'wx4afec790790030e8', panels: ['level_progress'] },
  { gameKey: 'jiancai', displayName: '扫荡菜场', wechatAppId: 'wx41ac821080ff87f9', douyinAppId: 'tt6fa7191af1dbdcc202', panels: ['jiancai_gameplay'] },
  { gameKey: 'blackrosa', displayName: '墨字防线', wechatAppId: 'wxad27f529c95e582c', panels: ['level_progress'] },
  { gameKey: 'dresssort', displayName: '一裙又一裙', wechatAppId: 'wxd7e8bab5c9f43673', panels: ['level_progress'] },
  { gameKey: 'songjiang', displayName: '营救宋江', wechatAppId: 'wxe1acde0de051578b', panels: ['level_progress'] },
  { gameKey: 'biehuang', displayName: '宋江别慌张', wechatAppId: 'wxde332003e4d0ef23', panels: ['level_progress'] },
  { gameKey: 'duanju', displayName: '翻盘女王', wechatAppId: 'wx0a212a8e12191122', panels: [] },
  { gameKey: 'mori', displayName: '末日囤货狂', wechatAppId: 'wx06d4ac75bc87dec2', panels: [] },
  { gameKey: 'mohuo', displayName: '刷宝大侠', wechatAppId: 'wx4a84339b407db603', panels: ['level_progress'] },
  { gameKey: 'naiyou', displayName: '奶油捏捏消', wechatAppId: 'wxea7d98de649f5f58', panels: ['level_progress'] },
]

const SNAPSHOT_GAMES = ['huahua', 'hotpot', 'petTower']

const PANELS = {
  level_progress: { title: '关卡通关漏斗', path: '/api/realtime/level-progress' },
  hotpot_fruit_slice: { title: '果切挑战', path: '/api/realtime/hotpot-fruit-slice' },
  hotpot_daily_limited: { title: '每日限定', path: '/api/realtime/hotpot-daily-limited' },
  huahua_economy_flow: { title: '经济流转', path: '/api/realtime/huahua-economy' },
  huahua_order_funnel: { title: '订单漏斗', path: '/api/realtime/huahua-order' },
  huahua_growth: { title: '新手引导', path: '/api/realtime/huahua-growth' },
  huahua_engagement: { title: '参与度', path: '/api/realtime/huahua-engagement' },
  caizhu_gameplay: { title: '彩珠玩法', path: '/api/realtime/caizhu-gameplay' },
  pet_tower_gameplay: { title: '灵宠消消塔', path: '/api/realtime/pet-tower-gameplay' },
  jiancai_gameplay: { title: '扫荡菜场', path: '/api/realtime/jiancai-gameplay' },
  wujin_gameplay: { title: '无尽纹章', path: '/api/realtime/wujin-gameplay' },
}

const PLATFORMS = [
  { key: 'wechat', label: '微信' },
  { key: 'douyin', label: '抖音' },
  { key: 'taptap', label: '塔普' },
  { key: 'huawei', label: '华为' },
]

function findGame(gameKey) {
  return GAMES.find((item) => item.gameKey === gameKey) || GAMES[0]
}

module.exports = {
  GAMES,
  SNAPSHOT_GAMES,
  PANELS,
  PLATFORMS,
  findGame,
}
