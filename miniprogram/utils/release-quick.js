const JOB_ACTION_LABELS = {
  submit_audit: '快速提审',
  publish_full: '发布外网',
  sync_status: '刷新进度',
}

const JOB_STATUS_META = {
  pending: { label: '排队中', tone: 'blue', finished: false },
  running: { label: '处理中', tone: 'blue', finished: false },
  awaiting_scan: { label: '请扫码确认', tone: 'amber', finished: false },
  needs_review: { label: '结果待核实', tone: 'amber', finished: true },
  succeeded: { label: '已完成', tone: 'green', finished: true },
  failed: { label: '未完成', tone: 'red', finished: true },
  cancelled: { label: '已取消', tone: 'muted', finished: true },
}

const WX_ACTIONS = { draft: '草稿', submit: '提审', audit: '查审', publish: '发布' }
const WX_STATES = {
  available: '可用', verify: '待验证', confirm: '需本人确认', offline: '离线', unsupported: '暂不支持',
}

function releaseText(value, fallback) {
  const text = String(value || '').trim()
  return !text || /cookie|session|token|runner|\bmp\b|登录|保活|凭证|免扫|免登|浏览器|https?:\/\//i.test(text)
    ? fallback : text
}

/**
 * 失败原因严禁被脱敏正则吞成空白：保留明确原因、剔除底层 URL 与技术词，确保「未完成」必有清晰可行动说明。
 */
function formatJobError(value, status) {
  const raw = String(value || '').trim()
  if (!raw) {
    return status === 'failed' ? '本次操作未完成，请稍后重试或前往微信公众平台「版本管理」核对。' : ''
  }
  const direct = releaseText(raw, '')
  if (direct) return direct
  if (/登录|过期|授权|cookie|session|token|凭证/i.test(raw)) {
    return '微信授权已过期，请重新点击发起并在弹窗内扫码确认（本次未提交）。'
  }
  if (/runner|执行器|离线|服务未启动/i.test(raw)) {
    return '本机发版执行服务离线或异常，请确认服务在线后重试。'
  }
  const cleaned = raw
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b(cookie|session|token|runner|mp)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned || '本次操作未完成，请稍后重试或前往微信公众平台「版本管理」核对。'
}

function resolveWxCapabilities(raw) {
  const result = {}
  Object.keys(WX_ACTIONS).forEach((key) => {
    const item = (raw && raw[key]) || {}
    const valid = Object.prototype.hasOwnProperty.call(WX_STATES, item.state)
    const state = valid ? item.state : 'verify'
    result[key] = {
      key, name: WX_ACTIONS[key], state,
      label: valid ? releaseText(item.label, WX_STATES[state]) : '待验证',
      reason: valid ? releaseText(item.reason, '') : '',
      checkedAt: Number(item.checked_at) || 0,
      blocked: state === 'offline' || state === 'unsupported',
    }
  })
  return result
}

function openWxHelper() {
  const config = require('./config')
  const shortLink = String(config.wxMpHelperShortLink || '').trim()
  const appId = String(config.wxMpHelperAppId || '').trim()
  const explain = () => wx.showModal({
    title: '微信办理说明',
    content: '在微信内搜索「小程序助手」，选择对应游戏和版本，或前往微信公众平台「版本管理」办理。返回后仅刷新进度。',
    showCancel: false,
  })
  if ((!shortLink && !appId) || !wx.navigateToMiniProgram) return explain()
  wx.navigateToMiniProgram(Object.assign(shortLink ? { shortLink } : { appId }, {
    envVersion: 'release',
    fail(err) {
      if (!/cancel/i.test((err && err.errMsg) || '')) explain()
    },
  }))
}

function formatElapsed(ts) {
  if (!ts) return ''
  const diffMin = Math.max(0, Math.floor((Date.now() - Number(ts)) / 60000))
  if (diffMin < 1) return '刚刚'
  if (diffMin < 60) return `${diffMin}分钟`
  const hours = Math.floor(diffMin / 60)
  if (hours < 24) return `${hours}小时`
  const days = Math.floor(hours / 24)
  const rem = hours % 24
  return rem > 0 ? `${days}天${rem}小时` : `${days}天`
}

function buildJobModalState(job, visible) {
  const j = job || {}
  const st = JOB_STATUS_META[j.status] || JOB_STATUS_META.running
  const actionLabel = JOB_ACTION_LABELS[j.action] || '版本任务'
  const needsReview = j.status === 'needs_review'
  const snap = j.live_snapshot || null
  let snapSummary = ''
  if (snap) {
    const parts = []
    if (snap.online_version) parts.push(`线上 v${snap.online_version}`)
    const statusLabel = releaseText(snap.audit_status_label, '')
    if (statusLabel) {
      parts.push(`${statusLabel}${snap.audit_version ? ' v' + snap.audit_version : ''}`)
    }
    if (snap.exp_version) parts.push(`v${snap.exp_version}`)
    snapSummary = parts.join(' · ')
  }
  return {
    visible: Boolean(visible),
    jobId: j.id || 0,
    gameKey: j.game_key || '',
    gameName: j.display_name || j.game_key || '',
    action: j.action || '',
    actionLabel,
    platform: j.platform || 'wechat',
    version: j.version || '',
    status: j.status || 'pending',
    statusLabel: st.label,
    statusTone: st.tone,
    finished: st.finished,
    needsReview,
    stepText: needsReview ? '结果待核实，请先到官方平台核对，勿重复提交。' : releaseText(j.step_text, st.label),
    scanHint: releaseText(j.scan_hint, '请按微信提示扫码确认'),
    qrDataUrl: j.status === 'awaiting_scan' ? j.qr_image_data_url || '' : '',
    proofImageUrl: j.result_screenshot_data_url || '',
    snapSummary,
    errorMessage: formatJobError(j.error_message, j.status),
    autoPublish: Boolean(j.platform === 'douyin' && j.options && j.options.auto_publish),
  }
}

/**
 * 统一解析某款游戏在指定平台上的「在途审核」与「最新体验版」状态，
 * 确保即使在提审后又上传了更新的开发版（如 petTower v2.23.0 在审 + v2.26.0 新包），
 * 也不会把正在审核中的状态吞掉。
 */
function resolvePlatformReleaseState(row, platform) {
  const isDy = platform === 'douyin'
  const live = (isDy ? row.douyin_live : row.wechat_live) || {}
  const latest = (isDy ? row.latest_douyin_release : row.latest_release) || null
  const activeAudit = (isDy ? row.active_douyin_audit_release : row.active_audit_release) || null
  const effective = activeAudit || latest

  const dyStatus =
    isDy && live.audit_status && typeof live.audit_status.status === 'number'
      ? live.audit_status.status
      : null
  const wxStatus =
    !isDy && live.audit_status && typeof live.audit_status.status === 'number'
      ? live.audit_status.status
      : null
  const liveAuditStatus = isDy ? dyStatus : wxStatus

  const stage = (effective && effective.stage) || ''
  const isReadyPublish = stage === 'audit_approved' || stage === 'gray_releasing' || liveAuditStatus === 0
  const isInAudit = !isReadyPublish && (stage === 'audit_submitted' || liveAuditStatus === 2)
  const isRejected = !isReadyPublish && !isInAudit && (stage === 'rejected' || liveAuditStatus === 1)

  const latestStage = (latest && latest.stage) || ''
  const canQuickSubmit = Boolean(
    !isInAudit &&
    !isReadyPublish &&
    latest &&
    latest.id &&
    (isDy || !latest.wx_build_conflict) &&
    (latestStage === 'trial_uploaded' || latestStage === 'trial_verified' || (isDy && latestStage === 'rejected')),
  )

  const liveAuditVersion = (live.audit_status && live.audit_status.audit_version) || ''
  const auditVersion =
    (activeAudit && activeAudit.version) ||
    liveAuditVersion ||
    (isInAudit || isReadyPublish ? (effective && effective.version) || '' : '')
  const latestVersion = (latest && latest.version) || live.exp_version || ''
  const hasNewerTrial = Boolean(
    (isInAudit || isReadyPublish) &&
    latestVersion &&
    auditVersion &&
    latestVersion !== auditVersion,
  )

  const auditUpdatedAt = Number((activeAudit && activeAudit.updated_at) || (effective && effective.updated_at) || 0)
  const elapsedText = isInAudit ? formatElapsed(auditUpdatedAt) : ''
  const caps = !isDy ? resolveWxCapabilities(row.wx_capabilities) : null
  const capability = caps && (isReadyPublish ? caps.publish : isInAudit ? caps.audit : canQuickSubmit ? caps.submit : caps.draft)
  const drafts = !isDy && row.wx_mp_session && row.wx_mp_session.draft_versions

  // 实时审核版本若与本地记录不符，不能将审核版本号配上另一个版本的写入 ID。
  let matchedAudit = null
  if (isDy) {
    matchedAudit = effective
  } else if (activeAudit && !activeAudit.wx_build_conflict && (!liveAuditVersion || activeAudit.version === liveAuditVersion)) {
    matchedAudit = activeAudit
  } else if (latest && !latest.wx_build_conflict && (!liveAuditVersion || latest.version === liveAuditVersion) &&
      (latestStage === 'audit_approved' || latestStage === 'gray_releasing' || liveAuditStatus === 0)) {
    matchedAudit = latest
  }
  const activeReleaseId = (matchedAudit && matchedAudit.id) || 0
  const activeVersion = (matchedAudit && matchedAudit.version) || auditVersion || latestVersion
  const activeDesc = (matchedAudit && matchedAudit.description) || (effective && effective.description) || ''
  const activeBuildId = (matchedAudit && matchedAudit.build_id) || ''
  const needsQaOnPublish = Boolean(
    !isDy &&
    isReadyPublish &&
    matchedAudit &&
    (matchedAudit.stage !== 'audit_approved' || matchedAudit.qa_status !== 'approved'),
  )

  return {
    live,
    latest,
    activeAudit,
    effective,
    stage,
    isReadyPublish,
    isInAudit,
    isRejected,
    canQuickSubmit,
    auditVersion,
    latestVersion,
    onlineVersion: live.online_version || '',
    hasNewerTrial,
    elapsedText,
    submitReleaseId: (latest && latest.id) || 0,
    submitVersion: latestVersion,
    submitDesc: (latest && latest.description) || '',
    activeReleaseId,
    activeVersion,
    activeDesc,
    activeBuildId,
    needsQaOnPublish,
    capability,
    capabilityText: capability ? `${capability.name}：${capability.label}` : '',
    mpDraftCount: Array.isArray(drafts) ? drafts.length : 0,
  }
}

function runQuickAction(modal, row, ds, platform, action) {
  if (!modal || !row) return
  const state = resolvePlatformReleaseState(row, platform)
  const targetBuildId = action === 'submit'
    ? ((state.latest && state.latest.build_id) || undefined)
    : (state.activeBuildId || (state.effective && state.effective.build_id) || undefined)
  const opts = {
    platform,
    gameKey: row.game_key,
    displayName: row.display_name || ds.name || row.game_key,
    releaseId: Number(ds.id),
    version: ds.ver,
    capability: state.capability,
    buildId: targetBuildId,
  }
  if (action === 'audit') {
    const interactive = Boolean(ds && (ds.interactive === '1' || ds.interactive === true))
    return modal.refreshProgress(row.game_key, platform, state.capability, interactive)
  }
  if (action === 'submit' && state.canQuickSubmit && opts.releaseId === Number(state.submitReleaseId) &&
      opts.version === state.submitVersion) {
    return modal.submitQuickAudit(Object.assign(opts, { description: state.submitDesc }))
  }
  if (action === 'publish' && state.isReadyPublish) {
    if (platform === 'wechat' && state.capability && state.capability.blocked) {
      return openWxHelper()
    }
    if (state.activeReleaseId && opts.releaseId === Number(state.activeReleaseId) &&
        opts.version === state.activeVersion) {
      return modal.publishFull(Object.assign(opts, {
        onlineVersion: state.onlineVersion,
        hasNewerTrial: state.hasNewerTrial,
        latestVersion: state.latestVersion,
        needsQaOnPublish: state.needsQaOnPublish,
      }))
    }
    if (platform === 'wechat' && !state.activeReleaseId) {
      return wx.showModal({
        title: `微信已过审 v${state.auditVersion || opts.version || ''}`,
        content: '该过审版本未在本系统登记对应构建记录，请点击「去微信办理」在微信官方助手发布外网，返回后刷新即可。',
        confirmText: '去微信办理',
        success(m) {
          if (m.confirm) openWxHelper()
        },
      })
    }
  }
  wx.showToast({ title: '请到详情核对最新版本', icon: 'none' })
}

function restoreOverviewJobs(modal, res) {
  if (!modal || !modal.restoreJobs) return
  const jobs = (res.active_jobs || []).slice()
  ;(res.games || []).forEach((row) => {
    ;(row.active_jobs || []).forEach((job) => jobs.push(Object.assign({
      game_key: row.game_key, display_name: row.display_name,
    }, job)))
  })
  modal.restoreJobs(jobs)
}

module.exports = {
  runQuickAction,
  restoreOverviewJobs,
  resolveWxCapabilities,
  releaseText,
  openWxHelper,
  formatElapsed,
  buildJobModalState,
  resolvePlatformReleaseState,
}
