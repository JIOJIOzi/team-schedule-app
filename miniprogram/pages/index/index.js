// pages/index/index.js
const app = getApp()
const { callCloud, formatDate, formatTime, SCHEDULE_TYPE_MAP, showConfirm, showSuccess, showError } = require('../../utils/util')

Page({
  data: {
    year: 0, month: 0,
    calendarDays: [],
    weekDays: ['日', '一', '二', '三', '四', '五', '六'],
    selectedDate: '',
    selectedDaySchedules: [],
    scheduleMap: {},
    groups: [],
    currentGroupId: '',
    currentGroupName: '',
    loading: false,
    userInfo: null,
    weekStatsList: [],
    currentUserId: ''
  },

  onLoad() {
    const now = new Date()
    this.setData({ year: now.getFullYear(), month: now.getMonth() + 1 })
    app.onUserLogin((user) => {
      this.setData({ userInfo: user, currentUserId: user.openId })
      this._loadGroups()
    })
    // Bug4: 监听个人信息更新，实时刷新 currentUserId
    this._onUserInfoUpdate = (user) => {
      this.setData({ userInfo: user, currentUserId: user.openId })
    }
    app.onUserInfoUpdate(this._onUserInfoUpdate)
  },

  onUnload() {
    if (this._onUserInfoUpdate) app.removeUserInfoUpdateListener(this._onUserInfoUpdate)
  },

  onShow() {
    const user = app.globalData.userInfo
    if (!user) return
    // Bug4: onShow 时同步最新用户信息
    if (user.openId !== this.data.currentUserId) {
      this.setData({ currentUserId: user.openId, userInfo: user })
    }
    const userGroupCount = (user.groups || []).length
    if (userGroupCount !== this.data.groups.length) {
      this._loadGroups()
    } else if (this.data.currentGroupId) {
      this._loadCalendarData()
    }
  },

  async _loadGroups() {
    const user = this.data.userInfo || app.globalData.userInfo
    if (!user || !user.groups || user.groups.length === 0) return
    try {
      const resList = await Promise.all(
        user.groups.map(gid =>
          callCloud('getGroupMembers', { groupId: gid }, false)
            .catch(() => ({ success: false, notFound: true, _groupId: gid }))
        )
      )

      // 自动清理本地缓存中不存在的脏 groupId（如 mock 残留）
      const staleIds = resList
        .filter(r => r && !r.success && (r.notFound || r._groupId))
        .map(r => r._groupId || (r.group && r.group._id))
        .filter(Boolean)
      if (staleIds.length > 0) {
        const freshGroups = (user.groups || []).filter(gid => !staleIds.includes(gid))
        user.groups = freshGroups
        app.globalData.userInfo = user
        wx.setStorageSync('userInfo', user)
        console.warn('已清理无效 groupId:', staleIds)
      }

      const groups = resList
        .filter(r => r && r.success)
        .map(r => ({ _id: r.group._id, groupName: r.group.groupName }))

      const first = groups[0]
      this.setData({
        groups,
        currentGroupId: first ? first._id : '',
        currentGroupName: first ? first.groupName : ''
      })
      if (first) this._loadCalendarData()
    } catch (e) {
      console.error('加载群组失败', e)
    }
  },

  async _loadCalendarData() {
    const { currentGroupId, year, month } = this.data
    if (!currentGroupId) return
    this.setData({ loading: true })
    try {
      const res = await callCloud('getCalendarData', { groupId: currentGroupId, year, month }, false)
      if (res.success) {
        const scheduleMap = {}
        res.schedules.forEach(s => {
          const dateStr = formatDate(new Date(s.startTime))
          if (!scheduleMap[dateStr]) scheduleMap[dateStr] = []
          scheduleMap[dateStr].push({
            ...s,
            // 兼容云端字段名 creatorOpenId 和 mock 字段名 creatorId
            creatorId: s.creatorOpenId || s.creatorId || '',
            typeInfo: SCHEDULE_TYPE_MAP[s.type] || SCHEDULE_TYPE_MAP.other,
            startTimeStr: formatTime(new Date(s.startTime)),
            endTimeStr: formatTime(new Date(s.endTime))
          })
        })
        this.setData({ scheduleMap })
        this._buildCalendar()
      }
    } catch (e) {
      console.error('加载日程失败', e)
    } finally {
      this.setData({ loading: false })
    }
  },

  _buildCalendar() {
    const { year, month, scheduleMap } = this.data
    const today = new Date()
    const firstDayOfWeek = new Date(year, month - 1, 1).getDay()
    const daysInMonth = new Date(year, month, 0).getDate()
    const daysInPrevMonth = new Date(year, month - 1, 0).getDate()

    const days = []

    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      days.push({ day: daysInPrevMonth - i, currentMonth: false, dateStr: '', dots: [] })
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month).padStart(2, '0')
      const dd = String(d).padStart(2, '0')
      const dateStr = `${year}-${mm}-${dd}`
      const isToday = today.getFullYear() === year && today.getMonth() + 1 === month && today.getDate() === d
      const schedules = scheduleMap[dateStr] || []
      const seen = new Set()
      const dots = []
      for (const s of schedules) {
        if (!seen.has(s.creatorId)) {
          seen.add(s.creatorId)
          dots.push({ color: s.typeInfo.color })
          if (dots.length >= 3) break
        }
      }
      days.push({ day: d, currentMonth: true, isToday, dateStr, dots })
    }
    const remaining = 42 - days.length
    for (let d = 1; d <= remaining; d++) {
      days.push({ day: d, currentMonth: false, dateStr: '', dots: [] })
    }
    this.setData({ calendarDays: days })
    this._computeWeekStats()
  },

  _computeWeekStats() {
    const { scheduleMap } = this.data
    const today = new Date()
    const dow = today.getDay()
    const monday = new Date(today)
    monday.setDate(today.getDate() - (dow === 0 ? 6 : dow - 1))
    monday.setHours(0, 0, 0, 0)

    const personStats = {}
    for (let i = 0; i < 5; i++) {  // 周一至周五
      const d = new Date(monday)
      d.setDate(monday.getDate() + i)
      const dateStr = formatDate(d)
      ;(scheduleMap[dateStr] || []).filter(s => s.type === 'fish').forEach(s => {
        if (!personStats[s.creatorId]) {
          personStats[s.creatorId] = { name: s.creatorNickName, minutes: 0, fishCount: 0 }
        }
        personStats[s.creatorId].minutes += (s.endTime - s.startTime) / 60000
        personStats[s.creatorId].fishCount++
      })
    }

    const weekStatsList = Object.entries(personStats).map(([openId, stat]) => ({
      openId,
      name: stat.name,
      weekStr: this._fmtDur(stat.minutes),
      avgStr: this._fmtDur(Math.round(stat.minutes / stat.fishCount))
    }))
    this.setData({ weekStatsList })
  },

  _fmtDur(minutes) {
    if (minutes < 1) return '0'
    if (minutes < 60) return `${Math.round(minutes)}分钟`
    const h = Math.floor(minutes / 60)
    const m = Math.round(minutes % 60)
    return m > 0 ? `${h}h${m}min` : `${h}h`
  },

  prevMonth() {
    let { year, month } = this.data
    month--
    if (month === 0) { month = 12; year-- }
    this.setData({ year, month, selectedDate: '', selectedDaySchedules: [] }, () => {
      this._loadCalendarData()
    })
  },

  nextMonth() {
    let { year, month } = this.data
    month++
    if (month === 13) { month = 1; year++ }
    this.setData({ year, month, selectedDate: '', selectedDaySchedules: [] }, () => {
      this._loadCalendarData()
    })
  },

  selectDay(e) {
    const { dateStr } = e.currentTarget.dataset
    if (!dateStr) return
    const schedules = this.data.scheduleMap[dateStr] || []
    this.setData({ selectedDate: dateStr, selectedDaySchedules: schedules })
  },

  addSchedule() {
    const { selectedDate, currentGroupId } = this.data
    wx.navigateTo({
      url: `/pages/schedule/add?date=${selectedDate}&groupId=${currentGroupId}`
    })
  },

  switchGroup(e) {
    const { groupid, groupname } = e.currentTarget.dataset
    this.setData({
      currentGroupId: groupid,
      currentGroupName: groupname,
      scheduleMap: {},
      selectedDate: '',
      selectedDaySchedules: []
    }, () => this._loadCalendarData())
  },

  goToGroupManage() {
    wx.switchTab({ url: '/pages/group/manage' })
  },

  // Bug1: 删除日程（仅创建者可操作）
  async deleteSchedule(e) {
    const { id } = e.currentTarget.dataset
    const ok = await showConfirm('确认删除此日程？删除后将通知相关审批人', '删除日程')
    if (!ok) return
    try {
      const res = await callCloud('deleteSchedule', { scheduleId: id })
      if (res.success) {
        showSuccess('日程已删除')
        // 刷新日历数据
        this._loadCalendarData()
        // 清空当日选中日程列表
        const { selectedDate, scheduleMap } = this.data
        if (selectedDate) {
          const updated = (scheduleMap[selectedDate] || []).filter(s => s._id !== id)
          this.setData({ selectedDaySchedules: updated })
        }
      } else {
        showError(res.error || '删除失败')
      }
    } catch (e) {
      showError('删除失败，请重试')
    }
  },

  onPullDownRefresh() {
    this._loadCalendarData().finally(() => wx.stopPullDownRefresh())
  }
})
