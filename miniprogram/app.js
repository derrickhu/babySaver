const config = require('./utils/config')
const filter = require('./utils/filter')
const diag = require('./utils/diag')

App({
  globalData: {
    env: config.env,
    filter: null,
  },

  onLaunch(options) {
    diag.reset(`app-launch path=${(options && options.path) || ''} scene=${(options && options.scene) || ''}`)
    try {
      this.globalData.filter = filter.read()
      diag.log('app-launch-ok')
    } catch (err) {
      diag.log(`app-launch-err: ${(err && (err.stack || err.message)) || err}`)
    }
  },

  onShow(options) {
    diag.log(`app-show path=${(options && options.path) || ''}`)
  },

  onError(err) {
    diag.log(`app-onError: ${String(err || '').slice(0, 240)}`)
  },

  onUnhandledRejection(res) {
    diag.log(`app-unhandled: ${String((res && res.reason) || res || '').slice(0, 240)}`)
  },

  onPageNotFound(res) {
    diag.log(`app-pageNotFound: ${JSON.stringify(res || {})}`)
    wx.switchTab({ url: '/pages/home/index' })
  },
})
