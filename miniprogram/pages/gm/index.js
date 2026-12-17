const diag = require('../../utils/diag')

Page({
  onShow() {
    diag.log('manage-subpage-onShow')
    const panel = this.selectComponent ? this.selectComponent('#gmPanel') : null
    if (panel && panel.load) panel.load()
  },

  onPullDownRefresh() {
    const panel = this.selectComponent ? this.selectComponent('#gmPanel') : null
    if (panel && panel.load) {
      panel.load().finally(function () {
        wx.stopPullDownRefresh()
      })
      return
    }
    wx.stopPullDownRefresh()
  },
})
