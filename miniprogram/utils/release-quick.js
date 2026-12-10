const JOB_ACTION_LABELS = {
  submit_audit: '快速提审',
  publish_full: '发布外网',
  sync_status: '刷新进度',
}

const JOB_STATUS_META = {
  pending: { label: '排队中', tone: 'blue', finished: false },
  running: { label: '处理中', tone: 'blue', finished: false },
  awaiting_scan: { label: '请扫码确认', tone: 'amber', finished: false },
  succeeded: { label: '已完成', tone: 'green', finished: true },
  failed: { label: '未完成', tone: 'red', finished: true },
  cancelled: { label: '已取消', tone: 'muted', finished: true },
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
  const st = JOB_STATUS_META[j.status] || { label: j.status || '处理中', tone: 'blue', finished: false }
  const actionLabel = JOB_ACTION_LABELS[j.action] || j.action || '发布'
  const snap = j.live_snapshot || null
  let snapSummary = ''
  if (snap) {
    const parts = []
    if (snap.online_version) parts.push(`线上 v${snap.online_version}`)
    if (snap.audit_status_label) {
      parts.push(`${snap.audit_status_label}${snap.audit_version ? ' v' + snap.audit_version : ''}`)
    }
    if (snap.exp_version) parts.push(`v${snap.exp_version}`)
    snapSummary = parts.join(' · ')
  }
  return {
    visible: Boolean(visible),
    jobId: j.id || 0,
    gameName: j.display_name || j.game_key || '',
    action: j.action || '',
    actionLabel,
    platform: j.platform || 'wechat',
    version: j.version || '',
    status: j.status || 'pending',
    statusLabel: st.label,
    statusTone: st.tone,
    finished: st.finished,
    stepText: j.step_text || '正在处理…',
    scanHint: j.scan_hint || '',
    qrDataUrl: j.qr_image_data_url || '',
    proofImageUrl: j.result_screenshot_data_url || '',
    snapSummary,
    errorMessage: j.error_message || '',
    autoPublish: Boolean(j.options && j.options.auto_publish),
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
    (latestStage === 'trial_uploaded' || latestStage === 'trial_verified' || latestStage === 'rejected'),
  )

  const auditVersion =
    (activeAudit && activeAudit.version) ||
    (live.audit_status && live.audit_status.audit_version) ||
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
  const mpSession = !isDy ? row.wx_mp_session || null : null
  const mpSessionAlive = Boolean(mpSession && mpSession.session_alive)
  const mpSyncedAt = Number((mpSession && mpSession.last_synced_at) || 0)
  const mpSyncedElapsed = mpSyncedAt ? formatElapsed(mpSyncedAt) : ''
  const mpDraftVersions = Array.isArray(mpSession && mpSession.draft_versions)
    ? mpSession.draft_versions
    : []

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
    activeReleaseId: (effective && effective.id) || 0,
    activeVersion: (effective && effective.version) || latestVersion,
    mpSession,
    mpSessionAlive,
    mpSyncedAt,
    mpSyncedElapsed,
    mpDraftCount: mpDraftVersions.length,
    mpDraftVersions,
    mpRejectReason: (mpSession && mpSession.audit_reject_reason) || (live.audit_status && live.audit_status.reason) || '',
    mpLastError: (mpSession && mpSession.last_error) || '',
  }
}

module.exports = {
  formatElapsed,
  buildJobModalState,
  resolvePlatformReleaseState,
}
