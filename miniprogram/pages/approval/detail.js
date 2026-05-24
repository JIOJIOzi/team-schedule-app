// pages/approval/detail.js
const app = getApp()
const { callCloud, showSuccess, showError, SCHEDULE_TYPE_MAP } = require('../../utils/util')

Page({
  data: {
    requestId: '',
    request: null,
    readRecords: [],
    typeInfo: null,
    message: '',
    submitting: false,
    isMyTurn: false,
    alreadyRead: false
  },

  onLoad(options) {
    this.setData({ requestId: options.id || '' })
    app.onUserLogin(() => this._loadDetail())
  },

  async _loadDetail() {
    const { requestId } = this.data
    if (!requestId) return

    wx.showLoading({ title: '加载中...' })
    try {
      const res = await callCloud('getApprovalDetail', { requestId })
      if (!res.success) {
        showError(res.error || '加载失败')
        return
      }
      const { request, readRecords, isMyTurn, alreadyRead } = res
      const typeInfo = SCHEDULE_TYPE_MAP[request.scheduleData?.type] || SCHEDULE_TYPE_MAP.other
      this.setData({ request, readRecords, typeInfo, isMyTurn, alreadyRead })
    } catch (e) {
      showError('加载失败')
      console.error(e)
    } finally {
      wx.hideLoading()
    }
  },

  onMessageInput(e) {
    this.setData({ message: e.detail.value })
  },

  async markRead() {
    const { requestId, message } = this.data
    this.setData({ submitting: true })
    try {
      const res = await callCloud('markAsRead', {
        requestId,
        message: message.trim() || '已知晓'
      })
      if (res.success) {
        showSuccess(res.allDone ? '审批完成，日程已生效！' : '已确认，等待下一级审批')
        setTimeout(() => this._loadDetail(), 800)
      } else {
        showError(res.error || '操作失败')
      }
    } catch (e) {
      showError('网络错误')
    } finally {
      this.setData({ submitting: false })
    }
  }
})
