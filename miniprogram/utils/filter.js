const { findGame } = require('./games')

const DEFAULTS = {
  gameKey: 'hotpot',
  platform: 'wechat',
  windowKey: 'today',
}

function safeApp() {
  try {
    if (typeof getApp === 'function') return getApp({ allowDefault: true }) || null
  } catch (e) {
    // ignore before App initialization
  }
  return null
}

function read() {
  const app = safeApp()
  let persisted = {}
  try {
    persisted = wx.getStorageSync('ga_filter') || {}
  } catch (e) {
    persisted = {}
  }
  const stored = (app && app.globalData && app.globalData.filter) || persisted || {}
  const filter = {
    gameKey: stored.gameKey || DEFAULTS.gameKey,
    platform: stored.platform || DEFAULTS.platform,
    windowKey: stored.windowKey || DEFAULTS.windowKey,
  }
  if (!findGame(filter.gameKey)) filter.gameKey = DEFAULTS.gameKey
  if (app && app.globalData) app.globalData.filter = filter
  return filter
}

function write(partial) {
  const next = Object.assign({}, read(), partial)
  if (!findGame(next.gameKey)) next.gameKey = DEFAULTS.gameKey
  const app = safeApp()
  if (app && app.globalData) app.globalData.filter = next
  try {
    wx.setStorageSync('ga_filter', next)
  } catch (e) {
    // ignore storage write error
  }
  return next
}

module.exports = { read, write }
