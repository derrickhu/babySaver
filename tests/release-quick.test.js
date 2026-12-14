const test = require('node:test')
const assert = require('node:assert/strict')
const {
  resolvePlatformReleaseState, buildJobModalState, resolveWxCapabilities, openWxHelper,
} = require('../miniprogram/utils/release-quick')

test('active_audit_release preserves in-audit state even when newer trial builds exist (petTower case)', () => {
  const row = {
    game_key: 'petTower',
    display_name: '灵宠消消塔',
    wechat_live: { online_version: '2.21.0', exp_version: '2.26.0' },
    latest_release: {
      id: 98,
      version: '2.26.0',
      stage: 'trial_uploaded',
      description: 'dev fix',
      updated_at: Date.now() - 10 * 60000,
    },
    active_audit_release: {
      id: 94,
      version: '2.23.0',
      stage: 'audit_submitted',
      description: 'audit build',
      updated_at: Date.now() - 50 * 60000,
    },
    douyin_live: {},
    latest_douyin_release: null,
    active_douyin_audit_release: null,
  }
  const st = resolvePlatformReleaseState(row, 'wechat')
  assert.equal(st.isInAudit, true)
  assert.equal(st.isReadyPublish, false)
  assert.equal(st.canQuickSubmit, false)
  assert.equal(st.auditVersion, '2.23.0')
  assert.equal(st.latestVersion, '2.26.0')
  assert.equal(st.hasNewerTrial, true)
  assert.equal(st.activeReleaseId, 94)
  assert.ok(st.elapsedText.length > 0)
})

test('trial_uploaded without active audit exposes canQuickSubmit and submitReleaseId', () => {
  const row = {
    game_key: 'biehuang',
    display_name: '宋江别慌张',
    wechat_live: { online_version: '1.9.0', exp_version: '1.10.0' },
    latest_release: {
      id: 120,
      version: '1.10.0',
      stage: 'trial_uploaded',
      description: 'polish',
      updated_at: Date.now() - 120000,
    },
    active_audit_release: null,
  }
  const st = resolvePlatformReleaseState(row, 'wechat')
  assert.equal(st.isInAudit, false)
  assert.equal(st.canQuickSubmit, true)
  assert.equal(st.submitReleaseId, 120)
  assert.equal(st.submitVersion, '1.10.0')
})

test('buildJobModalState maps awaiting_scan and succeeded jobs cleanly', () => {
  const scanning = buildJobModalState(
    {
      id: 10,
      game_key: 'biehuang',
      display_name: '宋江别慌张',
      action: 'submit_audit',
      platform: 'wechat',
      version: '1.10.0',
      status: 'awaiting_scan',
      step_text: '请管理员微信扫码确认',
      qr_image_data_url: 'data:image/png;base64,abc',
    },
    true,
  )
  assert.equal(scanning.visible, true)
  assert.equal(scanning.statusTone, 'amber')
  assert.equal(scanning.finished, false)
  assert.equal(scanning.qrDataUrl, 'data:image/png;base64,abc')

  const done = buildJobModalState({ id: 10, action: 'submit_audit', status: 'succeeded' }, true)
  assert.equal(done.finished, true)
  assert.equal(done.statusTone, 'green')
})

const event = (dataset) => ({ currentTarget: { dataset } })
const settle = () => new Promise((resolve) => setImmediate(resolve))
const version = { id: 13, version: '1.10.0', stage: 'audit_approved' }
const row = { game_key: 'example', display_name: '示例', latest_release: version }
const job = {
  id: 60, game_key: row.game_key, display_name: row.display_name, platform: 'wechat',
  version: version.version, action: 'publish_full', status: 'running',
}
const target = event({ key: row.game_key, id: version.id, ver: version.version, platform: 'wechat' })

function harness(t) {
  const old = { Page: global.Page, Component: global.Component, wx: global.wx }
  const calls = { posts: [], gets: [], prompts: [], jumps: [], toasts: [], events: [] }
  global.wx = {
    getStorageSync: () => '', setStorageSync() {}, showLoading() {}, hideLoading() {},
    setNavigationBarTitle() {}, showShareMenu() {},
    showModal: (options) => calls.prompts.push(options),
    showToast: (options) => calls.toasts.push(options),
    navigateToMiniProgram: (options) => calls.jumps.push(options),
  }
  const api = require('../miniprogram/utils/api')
  const icons = require('../miniprogram/utils/game-icon')
  const originalDisplaySrc = icons.displaySrc
  icons.displaySrc = () => ''
  const originalApi = { get: api.get, post: api.post }
  api.get = async (path, query) => {
    calls.gets.push({ path, query })
    return calls.getResult || { ok: true, job }
  }
  api.post = async (path, body) => {
    calls.posts.push({ path, body })
    return calls.postResult || { ok: true }
  }
  const configPath = require.resolve('../miniprogram/utils/config')
  const originalConfig = require.cache[configPath]
  const config = {}
  require.cache[configPath] = { exports: config, loaded: true }
  let component
  let page
  global.Component = (def) => { component = def }
  global.Page = (def) => { page = def }
  const componentPath = require.resolve('../miniprogram/components/release-job-modal/index')
  delete require.cache[componentPath]
  require(componentPath)
  function instance(def, data) {
    return Object.assign({}, def, {
      data: JSON.parse(JSON.stringify(data)),
      setData(patch) {
        for (const [key, value] of Object.entries(patch)) {
          const [name, field] = key.split('.')
          if (field) this.data[name][field] = value
          else this.data[name] = value
        }
      },
    })
  }
  const instances = []
  function makeModal() {
    const modal = instance(component.methods, component.data)
    modal.triggerEvent = (name, detail) => calls.events.push({ name, detail })
    component.lifetimes.attached.call(modal)
    instances.push(modal)
    return modal
  }
  function makePage(name, modal) {
    const path = require.resolve(`../miniprogram/pages/${name}/index`)
    delete require.cache[path]
    require(path)
    const inst = instance(page, page.data)
    inst.selectComponent = () => modal
    return inst
  }
  t.after(() => {
    instances.forEach((inst) => component.lifetimes.detached.call(inst))
    Object.assign(global, old)
    Object.assign(api, originalApi)
    icons.displaySrc = originalDisplaySrc
    require.cache[configPath] = originalConfig
  })
  return { calls, config, makeModal, makePage, component }
}

test('微信能力逐项解析；旧会话与服务在线不代表免验证', () => {
  const caps = resolveWxCapabilities({
    draft: { state: 'available', label: '可读取', checked_at: 123 },
    submit: { state: 'confirm', label: '需本人确认' },
    audit: { state: 'offline', reason: '服务离线' },
    publish: { state: 'unsupported', reason: 'Cookie 过期' },
  })
  assert.equal(caps.draft.checkedAt, 123)
  assert.equal(caps.draft.label, '可读取')
  assert.equal(caps.submit.state, 'confirm')
  assert.equal(caps.audit.blocked, true)
  assert.equal(caps.publish.reason, '')
  assert.equal(resolveWxCapabilities({ publish: { state: 'unknown', label: '可用' } }).publish.state, 'verify')
  const st = resolvePlatformReleaseState(Object.assign({}, row, {
    wx_mp_session: { session_alive: true, draft_versions: [{ version: '1' }] },
    runner_status: { wechat_online: true },
  }), 'wechat')
  assert.equal(st.mpDraftCount, 1)
  assert.equal(st.capabilityText, '发布：待验证')
  assert.equal(buildJobModalState({ step_text: 'Runner 登录中' }).stepText, '处理中')
})

test('首页、列表：离线查审只刷新，发布提供办理说明，不代改状态；本人确认前不发布', async (t) => {
  const { calls, makeModal, makePage } = harness(t)
  const modal = makeModal()
  const home = makePage('home', modal)
  const list = makePage('releases', modal)
  const offline = { state: 'offline', label: '服务离线' }
  const ready = Object.assign({}, row, { wx_capabilities: { publish: offline } })
  const audit = {
    game_key: 'other', active_audit_release: { id: 4, version: '1', stage: 'audit_submitted' },
    wx_capabilities: { audit: offline },
  }
  const online = { wechat_online: true }
  home.applyReleaseOverview([audit, ready], online)
  list.rebuildView('wechat', [audit, ready], online, '')
  assert.equal(home.data.releaseAlerts[0].releaseBtnText, '去办理')
  assert.equal(home.data.releaseAlerts[1].approveBtnText, '刷新')
  assert.equal(list.data.items[0].capabilityText, '发布：服务离线')
  for (const page of [home, list]) {
    page.onQuickCheck(event({ key: 'other' }))
    page.onQuickPublish(target)
    assert.match(calls.prompts.pop().content, /搜索「小程序助手」.*微信公众平台/)
  }
  assert.equal(calls.posts.length, 0)
  assert.equal(calls.jumps.length, 0)
  assert.equal(calls.events.filter((e) => e.name === 'done').length, 2)
  ready.wx_capabilities.publish = { state: 'confirm', label: '需确认' }
  list.rebuildView('wechat', [ready], { wechat_online: false }, '')
  list.onQuickPublish(target)
  const confirm = calls.prompts.pop()
  assert.match(confirm.title, /本人确认/)
  assert.match(confirm.content, /示例 v1\.10\.0/)
  confirm.success({ confirm: false })
  assert.equal(calls.posts.length, 0)
  list.onQuickPublish(target)
  calls.prompts.pop().success({ confirm: true })
  await settle()
  assert.equal(calls.posts[0].path, '/api/manage/releases/13/publish')
  assert.equal(calls.posts[0].body.confirm_publish, true)
  assert.equal(calls.posts[0].body.confirm_wx_released, undefined)
})

test('只有配置了助手目标才跳转，失败可人工办理，返回详情只刷新', async (t) => {
  const { config, calls, makePage, makeModal } = harness(t)
  openWxHelper()
  assert.equal(calls.jumps.length, 0)
  config.wxMpHelperAppId = 'configured'
  openWxHelper()
  assert.equal(calls.jumps[0].appId, 'configured')
  calls.jumps[0].fail({ errMsg: 'failed' })
  assert.match(calls.prompts.pop().content, /小程序助手/)
  config.wxMpHelperShortLink = 'configured-link'
  const detail = makePage('release-detail', makeModal())
  detail.onLoad({ gameKey: row.game_key })
  calls.getResult = { ok: true, game: row, releases: [version] }
  await detail.load(false)
  detail.openWxHelperDirect()
  assert.equal(calls.jumps[1].shortLink, 'configured-link')
  detail.onShow()
  await settle()
  assert.equal(calls.gets[1].query.refresh, '1')
  assert.equal(calls.posts.length, 0)
})

test('详情：人工登记只请求待核验，不能同步线上配置或展示成功发布', async (t) => {
  const { calls, makePage, makeModal } = harness(t)
  const detail = makePage('release-detail', makeModal())
  detail.onLoad({ gameKey: row.game_key })
  calls.getResult = {
    ok: true, game: row, wx_capabilities: { publish: { state: 'confirm' } },
    releases: [{ id: 42, version: '1.9.0', stage: 'audit_approved' }, version],
  }
  await detail.load()
  assert.equal(detail.data.capabilityList.length, 4)
  assert.equal(detail.data.releases[0].canPublish, false)
  detail.onPublishFull(event({ id: 13, ver: version.version, intent: 'register' }))
  assert.equal(calls.posts.length, 0)
  calls.prompts.pop().success({ confirm: true })
  await settle()
  assert.equal(calls.posts[0].body.confirm_wx_released, true)
  assert.equal(calls.posts[0].body.sync_runtime_control, false)
  assert.equal(calls.toasts[0].title, '已登记，待核验')
  assert.equal(detail.data.releases[1].stage, 'audit_approved')
})

test('快捷和详情提审均要求明确验收意图，微信不启用自动发布', async (t) => {
  const { calls, makeModal, makePage } = harness(t)
  const modal = makeModal()
  const home = makePage('home', modal)
  const trial = Object.assign({}, version, { stage: 'trial_uploaded' })
  home.applyReleaseOverview([Object.assign({}, row, { latest_release: trial })])
  home.onQuickSubmitAudit(target)
  const prompt = calls.prompts.pop()
  assert.match(prompt.title, /验收并提审/)
  prompt.success({ confirm: false })
  assert.equal(calls.posts.length, 0)
  home.onQuickSubmitAudit(target)
  calls.prompts.pop().success({ confirm: true })
  await settle()
  assert.equal(calls.posts[0].body.auto_approve_qa, true)
  assert.equal(calls.posts[0].body.auto_publish, false)
  const detail = makePage('release-detail', modal)
  detail.onLoad({ gameKey: row.game_key })
  calls.getResult = { ok: true, game: row, releases: [trial] }
  await detail.load()
  detail.openAuditModal(target)
  detail.confirmSubmitAudit(event({}))
  assert.equal(calls.posts.length, 1)
  detail.confirmSubmitAudit(event({ intent: 'accept-and-submit' }))
  await settle()
  assert.equal(calls.posts[1].path, '/api/manage/releases/13/submit-audit')
  assert.equal(calls.posts[1].body.auto_approve_qa, true)
  assert.equal(calls.posts[1].body.auto_publish, false)
})

test('跨页面优先恢复写任务，刷新不可抢占；结果待核实停轮询并阻止重复写，核实未执行后两次确认解除', async (t) => {
  const { calls, component, makeModal, makePage } = harness(t)
  const first = makeModal()
  first.openJob(job)
  first.closeModal()
  component.pageLifetimes.hide.call(first)
  const next = makeModal()
  const sync = Object.assign({}, job, { id: 61, action: 'sync_status' })
  next.restoreJobs([sync])
  assert.equal(calls.gets[0].path, '/api/manage/releases/jobs/60')
  await settle()
  next.refreshProgress(row.game_key, 'wechat', { state: 'available' })
  assert.equal(calls.posts.length, 0)
  assert.equal(next.data.jobModal.jobId, job.id)
  const review = Object.assign({}, job, { status: 'needs_review', step_text: '已发布' })
  calls.getResult = { ok: true, job: review }
  next.checkNow()
  await settle()
  assert.equal(next.data.jobModal.finished, true)
  assert.equal(next.data.jobModal.statusLabel, '结果待核实')
  assert.equal(next._timer, null)
  assert.equal(calls.toasts.length, 0)
  next.closeModal()
  next.resumePolling()
  next.restoreJobs([sync, job])
  assert.equal(calls.gets.length, 2)
  assert.equal(next.data.jobModal.needsReview, true)
  const page = makePage('home', next)
  page.applyReleaseOverview([row])
  page.onQuickPublish(target)
  assert.equal(next.data.jobModal.visible, true)
  assert.equal(calls.prompts.length, 0)
  next.cancelJob()
  calls.prompts.pop().success({ confirm: true })
  calls.prompts.pop().success({ confirm: false })
  assert.equal(calls.posts.length, 0)
  next.cancelJob()
  calls.prompts.pop().success({ confirm: true })
  calls.postResult = { ok: false }
  calls.prompts.pop().success({ confirm: true })
  await settle()
  assert.equal(next.blockWrite(row.game_key, 'wechat'), true)
  next.cancelJob()
  calls.prompts.pop().success({ confirm: true })
  calls.postResult = { ok: true, job: Object.assign({}, job, { status: 'cancelled' }) }
  calls.prompts.pop().success({ confirm: true })
  await settle()
  assert.deepEqual(calls.posts.map((x) => x.path), Array(2).fill('/api/manage/releases/jobs/60/cancel'))
  assert.equal(calls.posts[1].body.confirm_not_executed, true)
  component.pageLifetimes.show.call(first)
  assert.equal(first.blockWrite(row.game_key, 'wechat'), false)
  assert.equal(first.data.jobModal.jobId, 0)
})

test('详情首次加载从 active_jobs 选择待核实写任务，页面返回不会自动重试', async (t) => {
  const { calls, makePage, makeModal } = harness(t)
  const modal = makeModal()
  const page = makePage('release-detail', modal)
  page.onLoad({ gameKey: row.game_key })
  calls.getResult = { ok: true, game: row, active_jobs: [
    { id: 42, platform: 'wechat', status: 'running', action: 'sync_status' },
    Object.assign({}, job, { status: 'needs_review' }),
  ] }
  await page.load()
  assert.equal(modal.data.jobModal.jobId, 60)
  page.onShow()
  await settle()
  assert.equal(calls.gets.length, 2)
  assert.equal(calls.posts.length, 0)
  assert.equal(calls.events[0].detail.banner.needsReview, true)
})

test('刷新响应晚到不覆盖写任务；冲突响应带回的待核实任务同样阻止重试', async (t) => {
  const { makeModal, calls } = harness(t)
  const modal = makeModal()
  const sync = Object.assign({}, job, { id: 74, action: 'sync_status' })
  const review = Object.assign({}, job, { status: 'needs_review' })
  calls.postResult = { ok: true, job: sync }
  const refresh = modal.refreshProgress(row.game_key, 'wechat', { state: 'available' })
  modal.openJob(review)
  await refresh
  assert.equal(modal.data.jobModal.jobId, job.id)
  assert.ok(!modal._timer)
  assert.equal(calls.gets.length, 0)
  assert.equal(calls.posts.length, 1)
  assert.match(calls.posts[0].path, /runner-sync$/)
  const conflict = Object.assign({}, review, { id: 80, game_key: 'other', action: 'submit_audit' })
  const succeeded = await modal.executeAction('提交审核', async () => ({ ok: false, job: conflict }))
  assert.equal(succeeded, false)
  assert.equal(modal.blockWrite('other', 'wechat'), true)
  assert.equal(modal.data.jobModal.jobId, conflict.id)
})

test('三页与弹窗模板结构闭合、事件可调用，不含旧手工改状态和登录技术文案', (t) => {
  const { readFileSync } = require('node:fs')
  const { join } = require('node:path')
  const { makePage, makeModal } = harness(t)
  const modal = makeModal()
  for (const name of ['home', 'releases', 'release-detail', 'release-job-modal']) {
    const isModal = name === 'release-job-modal'
    const base = join(__dirname, '../miniprogram', isModal ? 'components' : 'pages', name, 'index')
    const template = readFileSync(base + '.wxml', 'utf8').replace(/<!--[\s\S]*?-->/g, '')
    const definition = isModal ? modal : makePage(name, modal)
    const config = JSON.parse(readFileSync(base + '.json', 'utf8'))
    if (!isModal) assert.equal(config.usingComponents['release-job-modal'], '/components/release-job-modal/index')
    assert.doesNotMatch(template, /标已发|标过审|标待发|免扫|复用|保活|Cookie|MP监控/)
    const stack = []
    for (const [tag, type] of template.replace(/{{[\s\S]*?}}/g, '').matchAll(/<\/?([\w-]+)\b[^>]*>/g)) {
      if (tag.startsWith('</')) assert.equal(stack.pop(), type, `${name}: ${tag}`)
      else if (!tag.endsWith('/>')) stack.push(type)
    }
    assert.deepEqual(stack, [])
    for (const [, fn] of template.matchAll(/(?:bind|catch)(?:tap|bannerchange|done)="(\w+)"/g)) {
      assert.equal(typeof definition[fn], 'function', `${name}: ${fn}`)
    }
  }
})

test('release-job-modal resumes immediately on wx.onAppShow and jumps from awaiting_scan to succeeded', async () => {
  const prevComponent = global.Component
  const prevWx = global.wx
  let capturedDef = null
  let appShowCb = null
  const toasts = []
  const reqCalls = []
  let pollCount = 0

  global.Component = (def) => {
    capturedDef = def
  }
  global.wx = {
    onAppShow: (cb) => {
      appShowCb = cb
    },
    offAppShow: (cb) => {
      if (appShowCb === cb) appShowCb = null
    },
    showToast: (opts) => toasts.push(opts),
    request: (opts) => {
      reqCalls.push(opts)
      pollCount += 1
      const job =
        pollCount === 1
          ? {
              id: 52,
              action: 'publish_full',
              platform: 'wechat',
              game_key: 'biehuang',
              display_name: '宋江别慌张',
              version: '1.3.1',
              status: 'awaiting_scan',
              step_text: '请扫码确认',
              qr_image_data_url: 'data:image/png;base64,AAA',
            }
          : {
              id: 52,
              action: 'publish_full',
              platform: 'wechat',
              game_key: 'biehuang',
              display_name: '宋江别慌张',
              version: '1.3.1',
              status: 'succeeded',
              step_text: '✅ 微信 v1.3.1 已真实全量发布上线！',
              qr_image_data_url: '',
              result_screenshot_data_url: 'data:image/jpeg;base64,BBB',
            }
      setTimeout(() => opts.success({ statusCode: 200, data: { ok: true, job } }), 5)
    },
  }

  try {
    const modPath = require.resolve('../miniprogram/components/release-job-modal/index.js')
    delete require.cache[modPath]
    require(modPath)
    assert.ok(capturedDef)

    const doneEvents = []
    const inst = Object.assign(
      {
        data: JSON.parse(JSON.stringify(capturedDef.data)),
        setData(patch) {
          for (const [k, v] of Object.entries(patch)) {
            if (k.includes('.')) {
              const [p, c] = k.split('.')
              this.data[p] = Object.assign({}, this.data[p], { [c]: v })
            } else {
              this.data[k] = v
            }
          }
        },
        triggerEvent(name, detail) {
          if (name === 'done') doneEvents.push(detail)
        },
      },
      capturedDef.methods,
    )

    capturedDef.lifetimes.attached.call(inst)
    assert.equal(typeof appShowCb, 'function')

    inst.openJob({
      id: 52,
      action: 'publish_full',
      platform: 'wechat',
      game_key: 'biehuang',
      display_name: '宋江别慌张',
      version: '1.3.1',
      status: 'awaiting_scan',
      step_text: '请扫码确认',
      qr_image_data_url: 'data:image/png;base64,AAA',
    })
    // Simulate user switching out to scan QR -> page hide stops polling
    capturedDef.pageLifetimes.hide.call(inst)
    // Simulate user returning from native WeChat QR confirm -> wx.onAppShow fires
    appShowCb()
    await new Promise((r) => setTimeout(r, 30))
    assert.equal(reqCalls.length, 1)
    assert.equal(reqCalls[0].timeout, 8000)
    assert.equal(inst.data.jobModal.status, 'awaiting_scan')

    // Simulate user tapping "已扫码？点此立即刷新状态" (checkNow) -> immediate jump to succeeded
    inst.checkNow()
    await new Promise((r) => setTimeout(r, 30))
    assert.equal(inst.data.jobModal.status, 'succeeded')
    assert.equal(inst.data.jobModal.finished, true)
    assert.equal(doneEvents.length, 1)
    assert.equal(toasts[0].title, '已发布外网')

    capturedDef.lifetimes.detached.call(inst)
    assert.equal(appShowCb, null)
  } finally {
    global.Component = prevComponent
    global.wx = prevWx
  }
})

test('外部微信后台过审且存在更新体验版（别捞水果 hotpot 场景）：列表置顶直发、详情置顶过审版、发布携带 auto_approve_qa', async (t) => {
  const { calls, makeModal, makePage } = harness(t)
  const modal = makeModal()
  const home = makePage('home', modal)
  const list = makePage('releases', modal)
  const detail = makePage('release-detail', modal)

  const hotpotRow = {
    game_key: 'hotpot',
    display_name: '别捞水果',
    wechat_live: {
      online_version: '1.0.43',
      exp_version: '1.0.58',
      audit_status: { status: 0, status_text: '过审待发外网', audit_version: '1.0.52' },
    },
    latest_release: {
      id: 307,
      version: '1.0.58',
      stage: 'trial_uploaded',
      qa_status: 'pending',
      description: 'newer dev build',
      updated_at: Date.now() - 10 * 60000,
    },
    active_audit_release: {
      id: 296,
      version: '1.0.52',
      stage: 'trial_uploaded',
      qa_status: 'pending',
      description: 'mp submitted build',
      updated_at: Date.now() - 2 * 3600000,
    },
    wx_capabilities: {
      draft: { state: 'available', label: '可读取' },
      submit: { state: 'confirm', label: '需本人确认' },
      audit: { state: 'available', label: '已核验' },
      publish: { state: 'confirm', label: '需本人确认' },
    },
  }

  const st = resolvePlatformReleaseState(hotpotRow, 'wechat')
  assert.equal(st.isReadyPublish, true)
  assert.equal(st.auditVersion, '1.0.52')
  assert.equal(st.activeReleaseId, 296)
  assert.equal(st.hasNewerTrial, true)
  assert.equal(st.needsQaOnPublish, true)

  // 1. 首页动态条可见且可直接点击发外网
  home.applyReleaseOverview([hotpotRow], { wechat_online: true })
  assert.equal(home.data.hasReadyPublishAlert, true)
  assert.equal(home.data.releaseAlerts.length, 1)
  assert.equal(home.data.releaseAlerts[0].canPublish, true)
  assert.equal(home.data.releaseAlerts[0].releaseId, 296)
  assert.equal(home.data.releaseAlerts[0].version, '1.0.52')

  // 2. 版本列表顶部「待发外网 · 可立即上线」直发专区 + 卡片按钮均可见且可点击
  list.rebuildView('wechat', [hotpotRow], { wechat_online: true }, '')
  assert.equal(list.data.readyPublishList.length, 1)
  assert.equal(list.data.readyPublishList[0].activeReleaseId, 296)
  assert.equal(list.data.readyPublishList[0].version, '1.0.52')
  assert.equal(list.data.readyPublishList[0].onlineVersion, '1.0.43')
  assert.equal(list.data.readyPublishList[0].hasNewerTrial, true)
  assert.equal(list.data.items[0].canPublish, true)
  assert.equal(list.data.items[0].badgeTone, 'green')

  // 点击顶部直发按钮 -> 弹出本人确认并携带新体验版/验收提示 -> 确认后携带 auto_approve_qa: true
  list.onQuickPublish(event({ key: 'hotpot', id: 296, ver: '1.0.52', platform: 'wechat' }))
  const prompt = calls.prompts.pop()
  assert.match(prompt.title, /本人确认/)
  assert.match(prompt.content, /别捞水果 v1\.0\.52/)
  assert.match(prompt.content, /1\.0\.43/)
  assert.match(prompt.content, /1\.0\.58/)
  assert.match(prompt.content, /体验验收/)
  prompt.success({ confirm: true })
  await settle()
  assert.equal(calls.posts[0].path, '/api/manage/releases/296/publish')
  assert.equal(calls.posts[0].body.confirm_publish, true)
  assert.equal(calls.posts[0].body.auto_approve_qa, true)

  // 3. 详情页：即使 v1.0.52 排在历史第 7 条，也必须置顶展示并呈现顶部 readyBanner + 默认折叠能力条
  const sevenReleases = [
    { id: 307, version: '1.0.58', stage: 'trial_uploaded', qa_status: 'pending' },
    { id: 306, version: '1.0.57', stage: 'trial_uploaded', qa_status: 'pending' },
    { id: 305, version: '1.0.56', stage: 'trial_uploaded', qa_status: 'pending' },
    { id: 304, version: '1.0.55', stage: 'trial_uploaded', qa_status: 'pending' },
    { id: 303, version: '1.0.54', stage: 'trial_uploaded', qa_status: 'pending' },
    { id: 302, version: '1.0.53', stage: 'trial_uploaded', qa_status: 'pending' },
    { id: 296, version: '1.0.52', stage: 'trial_uploaded', qa_status: 'pending', description: 'mp submitted' },
    { id: 290, version: '1.0.43', stage: 'released', qa_status: 'approved' },
  ]
  detail.onLoad({ gameKey: 'hotpot' })
  calls.getResult = {
    ok: true,
    game: hotpotRow,
    wechat_live: hotpotRow.wechat_live,
    wx_capabilities: hotpotRow.wx_capabilities,
    releases: sevenReleases,
  }
  await detail.load()
  assert.equal(detail.data.capsExpanded, false)
  assert.equal(detail.data.capabilityList.length, 4)
  detail.toggleCaps()
  assert.equal(detail.data.capsExpanded, true)
  assert.ok(detail.data.readyBanner)
  assert.equal(detail.data.readyBanner.id, 296)
  assert.equal(detail.data.readyBanner.version, '1.0.52')
  assert.equal(detail.data.readyBanner.needsQaOnPublish, true)
  assert.equal(detail.data.releases[0].id, 296)
  assert.equal(detail.data.releases[0].canPublish, true)
  assert.equal(detail.data.releases[0].historical, false)
  assert.equal(detail.data.releases[0].stageText, '待发外网')
})

test('外部微信过审且存在更高版本号旧包（无尽纹章 wujin_wenzhang 场景）：不误标历史版本，直接可发外网', async (t) => {
  const { calls, makeModal, makePage } = harness(t)
  const modal = makeModal()
  const detail = makePage('release-detail', modal)
  const wujinRow = {
    game_key: 'wujin_wenzhang',
    display_name: '无尽纹章',
    wechat_live: {
      online_version: '1.0.17',
      exp_version: '1.0.7',
      audit_status: { status: 0, status_text: '过审待发外网', audit_version: '1.0.7' },
    },
    wx_capabilities: { publish: { state: 'confirm', label: '需本人确认' } },
  }
  detail.onLoad({ gameKey: 'wujin_wenzhang' })
  calls.getResult = {
    ok: true,
    game: wujinRow,
    wechat_live: wujinRow.wechat_live,
    wx_capabilities: wujinRow.wx_capabilities,
    releases: [
      { id: 243, version: '1.1.0', stage: 'trial_uploaded', qa_status: 'pending' },
      { id: 270, version: '1.0.7', stage: 'trial_uploaded', qa_status: 'pending', description: 'approved build' },
    ],
  }
  await detail.load()
  assert.ok(detail.data.readyBanner)
  assert.equal(detail.data.readyBanner.id, 270)
  assert.equal(detail.data.readyBanner.version, '1.0.7')
  assert.equal(detail.data.releases[0].id, 270)
  assert.equal(detail.data.releases[0].historical, false)
  assert.equal(detail.data.releases[0].canPublish, true)
})

test('版本列表状态筛选（全部/待发外网/审核中/待提审/已上线）与底部红点同步', (t) => {
  const { makeModal, makePage } = harness(t)
  const list = makePage('releases', makeModal())
  let tabBadge = null
  list.getTabBar = () => ({ setData: (d) => { tabBadge = d } })
  const rows = [
    {
      game_key: 'g_ready',
      display_name: '水果',
      wechat_live: { online_version: '1.0.1', audit_status: { status: 0, audit_version: '1.0.2' } },
      active_audit_release: { id: 1, version: '1.0.2', stage: 'audit_approved' },
      wx_capabilities: { publish: { state: 'confirm' } },
    },
    {
      game_key: 'g_audit',
      display_name: '灵宠',
      wechat_live: { online_version: '2.0.0', audit_status: { status: 2, audit_version: '2.0.1' } },
      active_audit_release: { id: 2, version: '2.0.1', stage: 'audit_submitted' },
    },
    {
      game_key: 'g_submit',
      display_name: '宋江',
      wechat_live: { online_version: '1.0.0', exp_version: '1.0.3' },
      latest_release: { id: 3, version: '1.0.3', stage: 'trial_uploaded' },
    },
    {
      game_key: 'g_live',
      display_name: '花花',
      wechat_live: { online_version: '1.5.0' },
      latest_release: { id: 4, version: '1.5.0', stage: 'released' },
    },
  ]
  list.rebuildView('wechat', rows, { wechat_online: true }, '')
  assert.equal(list.data.items.length, 4)
  assert.equal(tabBadge.releaseReadyCount, 1)
  assert.equal(tabBadge.releaseAuditCount, 1)

  list.onSelectStatusFilter(event({ f: 'ready' }))
  assert.deepEqual(list.data.filteredItems.map((x) => x.game_key), ['g_ready'])
  list.onSelectStatusFilter(event({ f: 'audit' }))
  assert.deepEqual(list.data.filteredItems.map((x) => x.game_key), ['g_audit'])
  list.onSelectStatusFilter(event({ f: 'submit' }))
  assert.deepEqual(list.data.filteredItems.map((x) => x.game_key), ['g_submit'])
  list.onSelectStatusFilter(event({ f: 'live' }))
  assert.deepEqual(list.data.filteredItems.map((x) => x.game_key), ['g_live'])
  list.onSelectStatusFilter(event({ f: 'all' }))
  assert.equal(list.data.filteredItems.length, 4)
})

test('任务失败绝不隐藏错误原因；扫码授权文案与二维码可完整透出', () => {
  const failedExpired = buildJobModalState({
    id: 215,
    action: 'submit_audit',
    platform: 'wechat',
    game_key: 'songjiang',
    display_name: '营救宋江',
    version: '1.3.11',
    status: 'failed',
    step_text: '执行未完成',
    error_message: '微信官方助手登录态已过期（约24小时需续期），请在 Mac 打开 http://localhost.weixin.qq.com:18081/onboarding 扫一次码后重试，未提审',
  }, true)
  assert.equal(failedExpired.status, 'failed')
  assert.ok(failedExpired.errorMessage.length > 0, '失败弹窗严禁吞掉错误原因')
  assert.doesNotMatch(failedExpired.errorMessage, /https?:\/\//i)
  assert.match(failedExpired.errorMessage, /授权已过期|扫码/)

  const failedEmpty = buildJobModalState({
    id: 216,
    action: 'submit_audit',
    status: 'failed',
    step_text: '执行未完成',
    error_message: '',
  }, true)
  assert.ok(failedEmpty.errorMessage.length > 0, '即使后端未填错误也须给出默认排查提示')

  const qrModal = buildJobModalState({
    id: 217,
    action: 'submit_audit',
    platform: 'wechat',
    game_key: 'songjiang',
    display_name: '营救宋江',
    version: '1.3.11',
    status: 'awaiting_scan',
    step_text: '请扫码确认微信授权，确认后自动继续提审',
    scan_hint: '长按或保存二维码用微信扫一扫，确认一次后全部游戏约24小时无需重复扫码',
    qr_image_data_url: 'data:image/png;base64,LIVEQR',
  }, true)
  assert.equal(qrModal.status, 'awaiting_scan')
  assert.equal(qrModal.stepText, '请扫码确认微信授权，确认后自动继续提审')
  assert.equal(qrModal.scanHint, '长按或保存二维码用微信扫一扫，确认一次后全部游戏约24小时无需重复扫码')
  assert.equal(qrModal.qrDataUrl, 'data:image/png;base64,LIVEQR')
})
