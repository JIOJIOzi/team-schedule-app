// pages/setting/approval-flow.js
const app = getApp()
const { callCloud, showSuccess, showError, SCHEDULE_TYPE_MAP } = require('../../utils/util')

const FLOW_TYPES = [
  { key: 'default', label: '默认流程（未配置类型时使用）' },
  { key: 'leave',   label: '请假' },
  { key: 'fish',    label: '摸鱼' },
  { key: 'out',     label: '外出' },
  { key: 'other',   label: '其他' }
]

Page({
  data: {
    flowTypes: FLOW_TYPES,
    selectedFlowTypeIndex: 0,
    currentChain: [],       // [{ level, approverOpenId, approverNickName }]
    groups: [],
    allMembers: [],         // 当前可选审批人（去除自己）
    memberNames: [],        // picker 显示用
    saving: false,
    loading: false,
    showMemberPicker: false,
    editingLevelIndex: -1,  // 正在选人的层级下标
    approvalFlows: {}       // 用户全部审批流配置
  },

  onLoad() {
    app.onUserLogin(() => this._loadData())
  },

  async _loadData() {
    const user = app.globalData.userInfo
    if (!user || !user.groups?.length) return
    this.setData({ loading: true })

    try {
      const results = await Promise.all(
        user.groups.map(gid => callCloud('getGroupMembers', { groupId: gid }, false))
      )
      const groups = results.filter(r => r.success).map(r => r.group)

      // 合并所有群组成员（去重，去自己）
      const memberMap = {}
      results.forEach(r => {
        if (!r.success) return
        r.members.forEach(m => {
          if (m.openId !== user.openId) memberMap[m.openId] = m
        })
      })
      const allMembers = Object.values(memberMap)
      const memberNames = allMembers.map(m => m.nickName)

      const approvalFlows = user.approvalFlows || {}
      this.setData({ groups, allMembers, memberNames, approvalFlows })
      this._loadCurrentChain(0)
    } catch (e) {
      console.error(e)
    } finally {
      this.setData({ loading: false })
    }
  },

  _loadCurrentChain(typeIndex) {
    const flowKey = FLOW_TYPES[typeIndex].key
    const chain = (this.data.approvalFlows[flowKey] || []).map(item => ({
      ...item,
      approverNickName: this._getNickName(item.approverOpenId)
    }))
    this.setData({ currentChain: chain })
  },

  _getNickName(openId) {
    const m = this.data.allMembers.find(m => m.openId === openId)
    return m ? m.nickName : openId
  },

  onFlowTypeChange(e) {
    const idx = Number(e.detail.value)
    this.setData({ selectedFlowTypeIndex: idx })
    this._loadCurrentChain(idx)
  },

  addLevel() {
    const { currentChain } = this.data
    if (currentChain.length >= 2) {
      wx.showToast({ title: '最多设置2级审批', icon: 'none' })
      return
    }
    // 弹出成员选择
    this.setData({ showMemberPicker: true, editingLevelIndex: currentChain.length })
  },

  onMemberSelect(e) {
    const idx = Number(e.currentTarget.dataset.value)
    const member = this.data.allMembers[idx]
    if (!member) return

    const { currentChain, editingLevelIndex } = this.data
    const newChain = [...currentChain]
    if (editingLevelIndex < newChain.length) {
      // 修改已有层级
      newChain[editingLevelIndex] = {
        level: editingLevelIndex + 1,
        approverOpenId: member.openId,
        approverNickName: member.nickName
      }
    } else {
      // 新增层级
      newChain.push({
        level: newChain.length + 1,
        approverOpenId: member.openId,
        approverNickName: member.nickName
      })
    }
    this.setData({ currentChain: newChain, showMemberPicker: false, editingLevelIndex: -1 })
  },

  editLevel(e) {
    const { index } = e.currentTarget.dataset
    this.setData({ showMemberPicker: true, editingLevelIndex: index })
  },

  removeLevel(e) {
    const { index } = e.currentTarget.dataset
    const chain = this.data.currentChain.filter((_, i) => i !== index)
      .map((item, i) => ({ ...item, level: i + 1 }))
    this.setData({ currentChain: chain })
  },

  cancelMemberPicker() {
    this.setData({ showMemberPicker: false, editingLevelIndex: -1 })
  },

  async saveFlow() {
    const { selectedFlowTypeIndex, currentChain } = this.data
    const flowType = FLOW_TYPES[selectedFlowTypeIndex].key
    const chain = currentChain.map(({ level, approverOpenId }) => ({ level, approverOpenId }))

    this.setData({ saving: true })
    try {
      const res = await callCloud('saveApprovalFlow', { flowType, chain })
      if (res.success) {
        // 同步更新本地缓存的用户信息
        const user = app.globalData.userInfo
        if (user) {
          user.approvalFlows = res.approvalFlows
          wx.setStorageSync('userInfo', user)
        }
        this.setData({ approvalFlows: res.approvalFlows })
        showSuccess('审批流程已保存')
      } else {
        showError(res.error || '保存失败')
      }
    } catch (e) {
      showError('保存失败')
    } finally {
      this.setData({ saving: false })
    }
  }
})
