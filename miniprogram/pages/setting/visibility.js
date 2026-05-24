// pages/setting/visibility.js
const app = getApp()
const { callCloud, showSuccess, showError, VISIBILITY_SCOPE_MAP, DEV_MOCK } = require('../../utils/util')

const SCOPE_OPTIONS = Object.entries(VISIBILITY_SCOPE_MAP).map(([value, label]) => ({ value, label }))

Page({
  data: {
    // 个人信息
    userInfo: null,
    editNickName: '',
    pendingAvatarUrl: '',
    savingProfile: false,

    // 可见性配置
    groups: [],
    configs: {},
    scopeOptions: SCOPE_OPTIONS,
    scopeLabels: SCOPE_OPTIONS.map(o => o.label),
    expandedGroupId: '',
    scopeIndexMap: {},
    scopeLabelMap: {},
    loading: false,
    saving: false
  },

  onLoad() {
    app.onUserLogin((user) => {
      this.setData({ userInfo: user, editNickName: user.nickName || '', pendingAvatarUrl: user.avatarUrl || '' })
      this._loadData()
    })
  },

  onShow() {
    const user = app.globalData.userInfo
    if (user) {
      this.setData({ userInfo: user, editNickName: user.nickName || '', pendingAvatarUrl: user.avatarUrl || '' })
      this._loadData()
    }
  },

  // ── 个人信息 ──────────────────────────────────────────
  onChooseAvatar(e) {
    this.setData({ pendingAvatarUrl: e.detail.avatarUrl })
  },

  onNickNameInput(e) {
    this.setData({ editNickName: e.detail.value })
  },

  async saveProfile() {
    const { editNickName, pendingAvatarUrl } = this.data
    if (!editNickName.trim()) { showError('昵称不能为空'); return }
    this.setData({ savingProfile: true })
    try {
      const res = await callCloud('login', { nickName: editNickName.trim(), avatarUrl: pendingAvatarUrl })
      if (res.success) {
        const user = res.user
        // Bug4: 通过 app 事件总线广播，所有页面同步刷新用户信息
        app.emitUserInfoUpdate(user)
        this.setData({ userInfo: user })
        showSuccess('个人信息已保存')
      } else {
        showError('保存失败')
      }
    } catch (e) {
      showError('保存失败')
    } finally {
      this.setData({ savingProfile: false })
    }
  },

  // ── 可见性配置 ────────────────────────────────────────
  async _loadData() {
    const user = app.globalData.userInfo
    if (!user || !user.groups?.length) return
    this.setData({ loading: true })

    try {
      const rawResults = await Promise.all(
        user.groups.map(gid =>
          callCloud('getGroupMembers', { groupId: gid }, false)
            .catch(() => ({ success: false, notFound: true, _groupId: gid }))
        )
      )

      // 自动清理本地缓存中不存在的脏 groupId
      const staleIds = rawResults
        .filter(r => r && !r.success && r._groupId)
        .map(r => r._groupId)
      if (staleIds.length > 0) {
        user.groups = (user.groups || []).filter(gid => !staleIds.includes(gid))
        app.globalData.userInfo = user
        wx.setStorageSync('userInfo', user)
        console.warn('已清理无效 groupId:', staleIds)
      }

      const validGroupIds = user.groups || []
      const visRes = await this._loadVisibilityConfigs(validGroupIds, user.openId)

      const groups = rawResults
        .filter(r => r && r.success)
        .map(r => ({
          _id: r.group._id,
          groupName: r.group.groupName,
          members: r.members.filter(m => m.openId !== user.openId)
        }))

      this.setData({ groups, configs: visRes, expandedGroupId: groups[0]?._id || '' })
      this._rebuildScopeDisplayMaps(groups, visRes)
    } catch (e) {
      console.error('加载失败', e)
    } finally {
      this.setData({ loading: false })
    }
  },

  async _loadVisibilityConfigs(groupIds, myOpenId) {
    if (DEV_MOCK) return {}
    const db = wx.cloud.database()
    const res = await db.collection('user_group_visibility')
      .where({ userOpenId: myOpenId })
      .limit(200).get()

    const configs = {}
    res.data.forEach(v => {
      if (!configs[v.groupId]) configs[v.groupId] = {}
      configs[v.groupId][v.targetOpenId] = v.visibleScope
    })
    return configs
  },

  toggleGroup(e) {
    const { groupId } = e.currentTarget.dataset
    this.setData({ expandedGroupId: this.data.expandedGroupId === groupId ? '' : groupId })
  },

  _rebuildScopeDisplayMaps(groups, configs) {
    const scopeIndexMap = {}
    const scopeLabelMap = {}
    groups.forEach(g => {
      g.members.forEach(m => {
        const key = `${g._id}_${m.openId}`
        const scope = (configs[g._id] || {})[m.openId] || 'all'
        const idx = SCOPE_OPTIONS.findIndex(o => o.value === scope)
        scopeIndexMap[key] = idx >= 0 ? idx : 0
        scopeLabelMap[key] = SCOPE_OPTIONS[idx >= 0 ? idx : 0].label
      })
    })
    this.setData({ scopeIndexMap, scopeLabelMap })
  },

  onScopeChange(e) {
    const { groupId, memberId } = e.currentTarget.dataset
    const idx = Number(e.detail.value)
    const scope = SCOPE_OPTIONS[idx].value
    const configs = { ...this.data.configs }
    if (!configs[groupId]) configs[groupId] = {}
    configs[groupId][memberId] = scope
    this.setData({ configs })
    this._rebuildScopeDisplayMaps(this.data.groups, configs)
  },

  async saveAll() {
    this.setData({ saving: true })
    try {
      const configArray = []
      Object.entries(this.data.configs).forEach(([groupId, memberMap]) => {
        Object.entries(memberMap).forEach(([targetOpenId, visibleScope]) => {
          configArray.push({ groupId, targetOpenId, visibleScope })
        })
      })
      const res = await callCloud('saveVisibilityConfig', { configs: configArray })
      if (res.success) showSuccess('设置已保存')
      else showError(res.error || '保存失败')
    } catch (e) {
      showError('保存失败')
    } finally {
      this.setData({ saving: false })
    }
  },

  goApprovalFlow() {
    wx.navigateTo({ url: '/pages/setting/approval-flow' })
  }
})
