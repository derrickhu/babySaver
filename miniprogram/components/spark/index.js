const { drawSpark } = require('../../utils/curve')
const { createGestureTracker } = require('../../utils/chart-touch')
const { formatYuan } = require('../../utils/format')
const scroll = require('../../utils/scroll')

Component({
  properties: {
    values: { type: Array, value: [] },
    labels: { type: Array, value: [] },
    longLabels: { type: Array, value: [] },
    buckets: { type: Array, value: [] },
    color: { type: String, value: '#1F4B99' },
    active: { type: Number, value: -1 },
    pinned: { type: Number, value: -1 },
    canFocus: { type: Boolean, value: true },
  },

  data: {
    lockScroll: false,
    tipShow: false,
    tipLeft: 0,
    tipTop: 0,
    tipDate: '',
    tipValue: '',
  },

  lifetimes: {
    attached() {
      this._tracker = createGestureTracker({
        padLeft: 10,
        padRight: 10,
        yMargin: 10,
        onScrollLock: (lockScroll) => {
          if (this.data.lockScroll !== lockScroll) this.setData({ lockScroll })
        },
        onScrub: (index) => {
          this.setInspect(index)
        },
        onTap: (index, currentActive) => {
          this.setInspect(index === currentActive ? -1 : index)
        },
      })
    },
    ready() {
      this._ready = true
      this.draw()
    },
  },

  observers: {
    'values, labels, longLabels, color, active, pinned': function observe() {
      if (!this._ready) return
      const values = this.data.values || []
      const labels = this.data.longLabels || []
      const mark = `${this.data.active}|${this.data.pinned}|${this.data.color}|${labels.length}|${values.join(',')}`
      if (mark === this._drawMark) return
      this._drawMark = mark
      this._inspect = this.data.active >= 0 ? this.data.active : -1
      this.draw()
    },
  },

  methods: {
    activeIndex() {
      if (this._inspect != null && this._inspect >= 0) return this._inspect
      return this.data.active >= 0 ? this.data.active : -1
    },

    setInspect(index) {
      const next = index >= 0 ? index : -1
      if (next === this._inspect) return
      this._inspect = next
      this.drawCanvasOnly()
      this.placeTip()
    },

    onCloseTip() {
      this.setInspect(-1)
    },

    onTipTap() {
      const index = this.activeIndex()
      const buckets = this.data.buckets || []
      const bucket = buckets[index] || ''
      if (!this.data.canFocus || !bucket) {
        this.onCloseTip()
        return
      }
      this.setInspect(-1)
      this.triggerEvent('pickday', { index, bucket })
    },

    placeTip() {
      const active = this.activeIndex()
      const plot = this._plot
      if (active == null || active < 0 || !plot || plot.xs[active] == null) {
        if (this.data.tipShow) this.setData({ tipShow: false })
        return
      }
      const x = plot.xs[active]
      const width = this._cssWidth || 300
      const tipW = 148
      let left = x - tipW / 2
      left = Math.max(4, Math.min(left, width - tipW - 4))
      const top = (this._cssHeight || 44) + 6
      const longLabels = this.data.longLabels || []
      const labels = longLabels.length ? longLabels : (this.data.labels || [])
      this.setData({
        tipShow: true,
        tipLeft: left,
        tipTop: top,
        tipDate: labels[active] || '',
        tipValue: formatYuan((this.data.values || [])[active] || 0),
      })
    },

    drawCanvasOnly() {
      if (!this._ctx || !this._cssWidth || !this._cssHeight) return
      this._plot = drawSpark(
        this._ctx,
        this._cssWidth,
        this._cssHeight,
        this.data.values || [],
        this.data.color || '#1F4B99',
        this.activeIndex(),
        this.data.pinned,
      )
    },

    draw(retry) {
      const values = this.data.values || []
      const color = this.data.color || '#1F4B99'
      const query = this.createSelectorQuery()
      query.select('#spark').fields({ node: true, size: true }).exec((res) => {
        const info = res && res[0]
        if (!info || !info.node || !info.width || !info.height) {
          if (!retry) setTimeout(() => this.draw(true), 60)
          return
        }
        const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2
        const canvas = info.node
        const ctx = canvas.getContext('2d')
        const width = Math.round(info.width * dpr)
        const height = Math.round(info.height * dpr)
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width
          canvas.height = height
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        this._ctx = ctx
        this._cssWidth = info.width
        this._cssHeight = info.height
        this._plot = drawSpark(ctx, info.width, info.height, values, color, this.activeIndex(), this.data.pinned)
        this.placeTip()
        this.createSelectorQuery().select('#spark').boundingClientRect((rect) => {
          if (!rect || !rect.width) return
          rect.scrollTop = scroll.get()
          this._rect = rect
        }).exec()
      })
    },

    onTouch(event) {
      if (!this._tracker || !this._plot || !this._plot.xs.length) return
      this._tracker.handle(event, this._rect, this._plot, this.activeIndex())
    },
  },
})
