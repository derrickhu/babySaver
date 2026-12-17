Component({
  data: {
    selected: 0,
    hidden: false,
    releaseReadyCount: 0,
    releaseAuditCount: 0,
    list: [
      { pagePath: '/pages/home/index', text: '总览', icon: 'home' },
      { pagePath: '/pages/dashboard/index', text: '大盘', icon: 'dash' },
      { pagePath: '/pages/publishing/index', text: '发行', icon: 'pub' },
      { pagePath: '/pages/feedback/index', text: '舆情', icon: 'feedback' },
      { pagePath: '/pages/releases/index', text: '版本', icon: 'release' },
    ],
  },
  methods: {
    switchTab(event) {
      const index = Number(event.currentTarget.dataset.index)
      const item = this.data.list[index]
      if (!item) return
      if (index === this.data.selected) return
      wx.switchTab({ url: item.pagePath })
    },
  },
})
