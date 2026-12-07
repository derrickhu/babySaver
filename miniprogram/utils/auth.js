function selectTab(page, index) {
  try {
    const tab = typeof page.getTabBar === 'function' && page.getTabBar()
    if (tab) tab.setData({ selected: index, hidden: false })
  } catch (error) {
    // 自定义 tabBar 尚未挂载时忽略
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

module.exports = { selectTab, setTabHidden }
