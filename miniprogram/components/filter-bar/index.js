const { GAMES, PLATFORMS } = require('../../utils/games')
const { OPTIONS } = require('../../utils/window')
const filterStore = require('../../utils/filter')

Component({
  properties: {
    showPlatform: { type: Boolean, value: true },
    showWindow: { type: Boolean, value: true },
  },
  data: {
    games: GAMES,
    platforms: PLATFORMS,
    windows: OPTIONS,
    filter: { gameKey: 'hotpot', platform: 'wechat', windowKey: 'today' },
    activeGameAnchor: 'fg-hotpot',
  },
  lifetimes: {
    attached() {
      this.sync()
    },
  },
  pageLifetimes: {
    show() {
      this.sync()
    },
  },
  methods: {
    sync() {
      const filter = filterStore.read()
      this.setData({ filter, activeGameAnchor: `fg-${filter.gameKey}` })
    },
    pick(event) {
      const field = event.currentTarget.dataset.field
      const value = event.currentTarget.dataset.value
      const patch = {}
      patch[field] = value
      const filter = filterStore.write(patch)
      try {
        if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
      } catch (e) {}
      this.setData({ filter, activeGameAnchor: `fg-${filter.gameKey}` })
      this.triggerEvent('change', filter)
    },
  },
})
