// pages/group/manage.js
const app = getApp()
const { callCloud, showSuccess, showError, showConfirm } = require('../../utils/util')

Page({
  data: {
    activeTab: 'my',     // my | create | join
    myGroups: [],
    selectedGroupId: '',
    selectedGroup: null,
    members: [],
    // 创建群组
    createName: '',
    createDesc: '',
    creating: false,
    // 加入群组
    joinCode: '',
    joining: false,
    // 用户信息
    userInfo: null,
    loading: false,
    needLogin: false,
    isAdmin: false
  },

  onLoad() {
    app.onUserLogin((user) => {
      this.setData({ userInfo: user })
      this._loadMyGroups()
    })
    if (!app.globalData.userInfo) {
      this.setData({ needLogin: true })
    }
    // Bug4: 监听个人信息更新
    this._onUserInfoUpdate = (user) => {
      this.setData({ userInfo: user })
    }
    app.onUserInfoUpdate(this._onUserInfoUpdate)
  },

  onUnload() {
    if (this._onUserInfoUpdate) app.removeUserInfoUpdateListener(this._onUserInfoUpdate)
  },

  onShow() {
    if (app.globalData.userInfo) {
      this.setData({ userInfo: app.globalData.userInfo, needLogin: false })
      this._loadMyGroups()
    }
  },

  async login() {
    wx.showLoading({ title: '授权中...' })
    try {
      const user = await app.getUserProfile()
      wx.hideLoading()
      this.setData({ userInfo: user, needLogin: false })
      this._loadMyGroups()
    } catch (e) {
      wx.hideLoading()
      showError('授权失败，请重试')
    }
  },

  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab })
  },

  async _loadMyGroups() {
    const user = app.globalData.userInfo
    if (!user || !user.groups?.length) {
      this.setData({ myGroups: [], selectedGroup: null, members: [] })
      return
    }
    this.setData({ loading: true })
    try {
      const results = await Promise.all(
        user.groups.map(gid =>
          callCloud('getGroupMembers', { groupId: gid }, false)
            .catch(() => ({ success: false, notFound: true, _groupId: gid }))
        )
      )

      // 自动清理本地缓存中不存在的脏 groupId
      const staleIds = results
        .filter(r => r && !r.success && r._groupId)
        .map(r => r._groupId)
      if (staleIds.length > 0) {
        user.groups = (user.groups || []).filter(gid => !staleIds.includes(gid))
        app.globalData.userInfo = user
        wx.setStorageSync('userInfo', user)
        console.warn('已清理无效 groupId:', staleIds)
      }

      const myGroups = results
        .filter(r => r && r.success)
        .map(r => r.group)

      const first = myGroups[0]
      const addInitial = arr => arr.map(m => ({ ...m, initial: (m.nickName || '?')[0] }))
      const firstMembers = first
        ? addInitial((await callCloud('getGroupMembers', { groupId: first._id }, false)).members)
        : []
      const me = app.globalData.userInfo
      this.setData({
        myGroups,
        selectedGroupId: first?._id || '',
        selectedGroup: first || null,
        members: firstMembers,
        isAdmin: !!(me && firstMembers.some(m => m.openId === me.openId && m.role === 'admin'))
      })
    } catch (e) {
      console.error(e)
    } finally {
      this.setData({ loading: false })
    }
  },

  async selectGroup(e) {
    const { id } = e.currentTarget.dataset
    this.setData({ selectedGroupId: id, loading: true })
    try {
      const res = await callCloud('getGroupMembers', { groupId: id }, false)
      if (res.success) {
        const me = app.globalData.userInfo
        this.setData({
          selectedGroup: res.group,
          members: res.members.map(m => ({ ...m, initial: (m.nickName || '?')[0] })),
          isAdmin: !!(me && res.members.some(m => m.openId === me.openId && m.role === 'admin'))
        })
      }
    } catch (e) { /* ignore */ }
    finally { this.setData({ loading: false }) }
  },

  onCreateNameInput(e)  { this.setData({ createName: e.detail.value }) },
  onCreateDescInput(e)  { this.setData({ createDesc: e.detail.value }) },
  onJoinCodeInput(e)    { this.setData({ joinCode: e.detail.value.trim().toUpperCase() }) },

  async createGroup() {
    const { createName, createDesc } = this.data
    if (!createName.trim()) { showError('请输入群组名称'); return }
    this.setData({ creating: true })
    try {
      const res = await callCloud('createGroup', { groupName: createName.trim(), description: createDesc.trim() })
      if (res.success) {
        // 更新本地缓存
        const user = app.globalData.userInfo
        if (user) {
          user.groups = [...(user.groups || []), res.group._id]
          wx.setStorageSync('userInfo', user)
        }
        showSuccess('群组创建成功！')
        this.setData({ createName: '', createDesc: '', activeTab: 'my' })
        await this._loadMyGroups()
      } else {
        showError(res.error || '创建失败')
      }
    } catch (e) {
      showError('创建失败，请重试')
    } finally {
      this.setData({ creating: false })
    }
  },

  async joinGroup() {
    const { joinCode } = this.data
    if (!joinCode || joinCode.length !== 6) { showError('请输入正确的6位邀请码'); return }
    this.setData({ joining: true })
    try {
      const res = await callCloud('joinGroup', { groupCode: joinCode })
      if (res.success) {
        const user = app.globalData.userInfo
        if (user) {
          user.groups = [...new Set([...(user.groups || []), res.group._id])]
          wx.setStorageSync('userInfo', user)
        }
        showSuccess(`成功加入"${res.group.groupName}"！`)
        this.setData({ joinCode: '', activeTab: 'my' })
        await this._loadMyGroups()
      } else {
        showError(res.error || '加入失败')
      }
    } catch (e) {
      showError('加入失败，请重试')
    } finally {
      this.setData({ joining: false })
    }
  },

  async removeMember(e) {
    const { openid } = e.currentTarget.dataset
    const { selectedGroupId, members } = this.data
    const member = members.find(m => m.openId === openid)
    const ok = await showConfirm(`确认移除「${member?.nickName || openid}」？`)
    if (!ok) return
    try {
      const res = await callCloud('removeMember', { groupId: selectedGroupId, targetOpenId: openid })
      if (res.success) {
        showSuccess('已移除')
        this.setData({ members: members.filter(m => m.openId !== openid) })
      } else {
        showError(res.error || '移除失败')
      }
    } catch (e) {
      showError('操作失败')
    }
  },

  async dissolveGroup() {
    const { selectedGroup } = this.data
    const ok = await showConfirm(`确认解散「${selectedGroup?.groupName}」？此操作不可撤销`, '⚠️ 解散群组')
    if (!ok) return
    try {
      const res = await callCloud('dissolveGroup', { groupId: selectedGroup._id })
      if (res.success) {
        const user = app.globalData.userInfo
        if (user) {
          user.groups = (user.groups || []).filter(g => g !== selectedGroup._id)
          app.globalData.userInfo = user
          wx.setStorageSync('userInfo', user)
        }
        showSuccess('群组已解散')
        await this._loadMyGroups()
      } else {
        showError(res.error || '解散失败')
      }
    } catch (e) {
      showError('操作失败')
    }
  },

  copyGroupCode() {
    const { selectedGroup } = this.data
    if (!selectedGroup) return
    wx.setClipboardData({
      data: selectedGroup.groupCode,
      success: () => wx.showToast({ title: '邀请码已复制', icon: 'success' })
    })
  }
})
