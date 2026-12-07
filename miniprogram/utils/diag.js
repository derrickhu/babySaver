const KEY = 'babysaver_boot_diag'
const MAX_LINES = 60
let startTs = Date.now()
let lines = []

function reset(tag) {
  startTs = Date.now()
  lines = []
  log(tag || 'boot-start')
}

function log(msg) {
  try {
    const dt = Date.now() - startTs
    lines.push(`[${dt}ms] ${String(msg || '').slice(0, 260)}`)
    if (lines.length > MAX_LINES) lines = lines.slice(-MAX_LINES)
    wx.setStorageSync(KEY, lines.join('\n'))
  } catch (e) {
    // ignore storage failure
  }
}

module.exports = { KEY, reset, log }
