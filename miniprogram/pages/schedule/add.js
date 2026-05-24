// pages/schedule/add.js
const app = getApp()
const { DEV_MOCK, callCloud, formatDateTime, showSuccess, showError, SCHEDULE_TYPE_MAP } = require('../../utils/util')

const TYPES = [
  { value: 'leave', label: '请假' },
  { value: 'fish',  label: '摸鱼' },
  { value: 'out',   label: '外出' },
  { value: 'play',  label: '出去玩' },
  { value: 'other', label: '其他' }
]

Page({
  data: {
    groupId: '',
    typeList: TYPES,
    selectedTypeIndex: 0,
    startDate: '', startTime: '09:00',
    endDate:   '', endTime:   '18:00',
    reason: '',
    destination: '',
    approvalChain: [],
    submitting: false,
    today: '',
    groupMembers: [],
    participantMap: {},
    reminderIndex: 0,
    reminderOptions: ['不提醒', '5分钟前', '15分钟前', '30分钟前', '1小时前'],
    reminderMinutes: [0, 5, 15, 30, 60]
  },

  onLoad(options) {
    const { date, groupId } = options
    const today = new Date()
    const todayStr = this._fmt(today)
    this.setData({
      groupId: groupId || '',
      startDate: date || todayStr,
      endDate:   date || todayStr,
      today: todayStr
    })
    app.onUserLogin(() => {
      this._loadApprovalPreview('leave')
      this._loadGroupMembers()
    })
  },

  _fmt(d) {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  },

  async _loadGroupMembers() {
    const { groupId } = this.data
    if (!groupId) return
    try {
      const res = await callCloud('getGroupMembers', { groupId }, false)
      if (res.success) {
        const me = app.globalData.userInfo
        const participantMap = {}
        res.members.forEach(m => {
          participantMap[m.openId] = !!(me && m.openId === me.openId)
        })
        this.setData({ groupMembers: res.members, participantMap })
      }
    } catch (e) { /* ignore */ }
  },

  async _loadApprovalPreview(type) {
    const user = app.globalData.userInfo
    if (!user) return
    const flows = user.approvalFlows || {}
    const chain = flows[type] || flows['default'] || []

    if (chain.length === 0) {
      this.setData({ approvalChain: [] })
      return
    }

    // 获取审批人昵称
    if (this.data.groupId) {
      try {
        const res = await callCloud('getGroupMembers', { groupId: this.data.groupId }, false)
        if (res.success) {
          const memberMap = {}
          res.members.forEach(m => { memberMap[m.openId] = m.nickName })
          const withNames = chain.map(item => ({
            ...item,
            approverNickName: memberMap[item.approverOpenId] || '未知成员'
          }))
          this.setData({ approvalChain: withNames })
          return
        }
      } catch (e) { /* ignore */ }
    }
    this.setData({ approvalChain: chain })
  },

  onTypeChange(e) {
    const idx = Number(e.detail.value)
    this.setData({ selectedTypeIndex: idx })
    this._loadApprovalPreview(TYPES[idx].value)
  },

  toggleParticipant(e) {
    const { openid } = e.currentTarget.dataset
    const me = app.globalData.userInfo
    if (me && openid === me.openId) return
    const participantMap = Object.assign({}, this.data.participantMap)
    participantMap[openid] = !participantMap[openid]
    this.setData({ participantMap })
  },

  onReminderChange(e) {
    this.setData({ reminderIndex: Number(e.detail.value) })
  },

  onStartDateChange(e)   { this.setData({ startDate:   e.detail.value }) },
  onStartTimeChange(e)   { this.setData({ startTime:   e.detail.value }) },
  onEndDateChange(e)     { this.setData({ endDate:     e.detail.value }) },
  onEndTimeChange(e)     { this.setData({ endTime:     e.detail.value }) },
  onReasonInput(e)       { this.setData({ reason:      e.detail.value }) },
  onDestinationInput(e)  { this.setData({ destination: e.detail.value }) },

  async submit() {
    const { groupId, typeList, selectedTypeIndex, startDate, startTime, endDate, endTime, reason,
            destination, groupMembers, participantMap, reminderIndex, reminderMinutes } = this.data
    if (!groupId) { showError('请先在日历页选择群组'); return }
    if (!startDate || !endDate) { showError('请选择日期'); return }

    const startISO = `${startDate}T${startTime}:00`
    const endISO   = `${endDate}T${endTime}:00`
    if (new Date(startISO) >= new Date(endISO)) {
      showError('结束时间必须晚于开始时间')
      return
    }

    const type = typeList[selectedTypeIndex].value
    // 摸鱼 和 出去玩 都支持选参与人
    const participants = (type === 'fish' || type === 'play')
      ? groupMembers.filter(m => participantMap[m.openId]).map(m => ({ openId: m.openId, nickName: m.nickName }))
      : []
    const minutes = reminderMinutes[reminderIndex] || 0

    if (minutes > 0) {
      if (DEV_MOCK) {
        wx.showToast({ title: `已设置提前${minutes}分钟提醒`, icon: 'none', duration: 1500 })
      } else {
        try {
          await new Promise((resolve, reject) => {
            wx.requestSubscribeMessage({
              tmplIds: ['YOUR_SCHEDULE_REMIND_TMPL_ID'],
              success: resolve,
              fail: reject
            })
          })
        } catch (e) { /* user denied, continue */ }
      }
    }

    this.setData({ submitting: true })
    try {
      const res = await callCloud('createSchedule', {
        groupId,
        type,
        startTime: startISO,
        endTime: endISO,
        reason,
        destination: type === 'play' ? destination.trim() : '',
        participants,
        reminderMinutes: minutes
      })
      if (res.success) {
        showSuccess(res.needApproval ? '申请已提交，等待审批' : '日程已创建并生效')
        setTimeout(() => wx.navigateBack(), 1500)
      } else {
        showError(res.error || '创建失败')
      }
    } catch (e) {
      showError('网络错误，请重试')
    } finally {
      this.setData({ submitting: false })
    }
  }
})
