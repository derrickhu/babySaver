const { drawTrend } = require('../../utils/curve')
const { createGestureTracker } = require('../../utils/chart-touch')
const scroll = require('../../utils/scroll')

function tipNumber(axis, value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-'
  const n = Number(value)
  if (axis === 'rate') return `${(n * 100).toFixed(1)}%`
  if (axis === 'pct') return `${n.toFixed(1)}%`
  if (axis === 'yuan') return n.toFixed(2)
  if (Math.abs(n) >= 10000) return `${(n / 10000).toFixed(1)}万`
  return String(Math.round(n))
}

Component({
  properties: {
    labels: { type: Array, value: [] },
    series: { type: Array, value: [] },
    axis: { type: String, value: 'count' },
  },

  data: { tip: '', lockScroll: false },

  lifetimes: {
    attached() {
      this._tracker = createGestureTracker({
        padLeft: 16,
        padRight: 16,
        yMargin: 18,
        onScrollLock: (lockScroll) => {
          if (this.data.lockScroll !== lockScroll) this.setData({ lockScroll })
        },
        onScrub: (index) => {
          this.pick(index)
        },
        onTap: (index, currentActive) => {
          this.pick(index === currentActive ? null : index)
        },
      })
    },
    ready() {
      this._ready = true
      this.draw()
    },
  },

  observers: {
    'labels, series, axis': function observe() {
      this._active = null
      if (this.data.tip) this.setData({ tip: '' })
      if (this._ready) this.draw()
    },
  },

  methods: {
    draw(retry) {
      const series = this.data.series || []
      const labels = this.data.labels || []
      if (!series.length) return
      const query = this.createSelectorQuery()
      query.select('#trend').fields({ node: true, size: true }).exec((res) => {
        const info = res && res[0]
        if (!info || !info.node || !info.width || !info.height) {
          if (!retry) setTimeout(() => this.draw(true), 60)
          return
        }
        const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2
        const canvas = info.node
        const ctx = canvas.getContext('2d')
        canvas.width = Math.round(info.width * dpr)
        canvas.height = Math.round(info.height * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        const first = series[0]
        const rest = series.slice(1)
        this._cssWidth = info.width
        const axis = this.data.axis || 'count'
        const activeText = this._active == null
          ? ''
          : tipNumber(axis, (first.values || [])[this._active])
        this._plot = drawTrend(ctx, info.width, info.height, {
          primary: first.values || [],
          overlays: rest.map((item) => ({ values: item.values || [], color: item.color, width: 1.6 })),
          labels,
          active: this._active,
          activeText,
          color: first.color || '#1F4B99',
          axis,
        })
        this.createSelectorQuery().select('#trend').boundingClientRect((rect) => {
          if (!rect || !rect.width) return
          rect.scrollTop = scroll.get()
          this._rect = rect
        }).exec()
      })
    },

    pick(index) {
      if (index === this._active) return
      this._active = index
      if (index == null || index < 0) {
        if (this.data.tip) this.setData({ tip: '' })
        this.draw(true)
        return
      }
      const axis = this.data.axis || 'count'
      const label = (this.data.labels || [])[index] || ''
      const parts = (this.data.series || []).map((item) => `${item.name} ${tipNumber(axis, (item.values || [])[index])}`)
      this.setData({ tip: [label].concat(parts).filter(Boolean).join(' · ') })
      this.draw(true)
    },

    clearPick() {
      this.pick(null)
    },

    onScrub(event) {
      if (!this._tracker || !this._plot || !this._plot.xs.length) return
      this._tracker.handle(event, this._rect, this._plot, this._active)
    },
  },
})
