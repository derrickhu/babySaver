const badgeState = { ready: 0, audit: 0 }

function applyBadge(tab) {
  if (!tab || typeof tab.setData !== 'function') return
  tab.setData({
    releaseReadyCount: badgeState.ready,
    releaseAuditCount: badgeState.audit,
  })
}

function selectTab(page, index) {
  try {
    const tab = typeof page.getTabBar === 'function' && page.getTabBar()
    if (tab) {
      tab.setData({
        selected: index,
        hidden: false,
        releaseReadyCount: badgeState.ready,
        releaseAuditCount: badgeState.audit,
      })
    }
  } catch (error) {
    // 自定义 tabBar 尚未挂载时忽略
  }
}

function setReleaseBadge(page, readyCount, auditCount) {
  badgeState.ready = Math.max(0, Number(readyCount) || 0)
  badgeState.audit = Math.max(0, Number(auditCount) || 0)
  try {
    const tab = page && typeof page.getTabBar === 'function' && page.getTabBar()
    if (tab) applyBadge(tab)
  } catch (error) {
    // ignore
  }
}

function setTabHidden(page, hidden) {
  try {
    const tab = typeof page.getTabBar === 'function' && page.getTabBar()
    if (tab) tab.setData({ hidden: Boolean(hidden) })
  } catch (error) {
    // ignore
  }
}

module.exports = { selectTab, setTabHidden, setReleaseBadge }
