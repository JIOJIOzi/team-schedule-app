// pages/approval/list.js
const app = getApp()
const { callCloud, formatDate, formatRelativeTime, SCHEDULE_TYPE_MAP, STATUS_MAP, showSuccess, showError } = require('../../utils/util')

Page({
  data: {
    activeTab: 'pending',   // pending | done | mine
    tabs: [
      { key: 'pending', label: '待处理' },
      { key: 'done',    label: '已处理' },
      { key: 'mine',    label: '我发起的' }
    ],
    requests: [],
    loading: false,
    messageMap: {},
    submittingId: ''
  },

  onLoad() {
    app.onUserLogin(() => this._loadList())
  },

  onShow() {
    if (!app.globalData.userInfo) return
    this._loadList()
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ activeTab: tab }, () => this._loadList())
  },

  async _loadList() {
    this.setData({ loading: true })
    try {
      const res = await callCloud('getApprovalList', { tab: this.data.activeTab }, false)
      if (res.success) {
        const requests = res.requests.map(r => this._enrichRequest(r))
        this.setData({ requests })
      }
    } catch (e) {
      console.error('加载审批列表失败', e)
    } finally {
      this.setData({ loading: false })
    }
  },

  _enrichRequest(r) {
    const typeInfo = SCHEDULE_TYPE_MAP[r.scheduleData?.type] || SCHEDULE_TYPE_MAP.other
    const statusInfo = STATUS_MAP[r.status] || STATUS_MAP.pending
    const startDate = r.scheduleData?.startTime ? formatDate(new Date(r.scheduleData.startTime)) : ''
    const relTime = formatRelativeTime(r.createTime ? new Date(r.createTime) : new Date())
    const me = app.globalData.userInfo
    const myEntry = (r.approversChain || []).find(a => a.approverOpenId === (me && me.openId))
    const isMyTurn = !!(myEntry && myEntry.status === 'pending')
    return { ...r, typeInfo, statusInfo, startDate, relTime, isMyTurn }
  },

  viewDetail(e) {
    const { id } = e.currentTarget.dataset
    wx.navigateTo({ url: `/pages/approval/detail?id=${id}&tab=${this.data.activeTab}` })
  },

  noop() {},

  onMsgInput(e) {
    const { id } = e.currentTarget.dataset
    const messageMap = Object.assign({}, this.data.messageMap)
    messageMap[id] = e.detail.value
    this.setData({ messageMap })
  },

  async inlineMarkRead(e) {
    const { id } = e.currentTarget.dataset
    const msg = (this.data.messageMap[id] || '').trim() || '已知晓'
    this.setData({ submittingId: id })
    try {
      const res = await callCloud('markAsRead', { requestId: id, message: msg })
      if (res.success) {
        showSuccess('已确认知晓')
        const messageMap = Object.assign({}, this.data.messageMap)
        delete messageMap[id]
        this.setData({ messageMap, submittingId: '' })
        this._loadList()
      } else {
        showError(res.error || '操作失败')
        this.setData({ submittingId: '' })
      }
    } catch (e) {
      showError('网络错误')
      this.setData({ submittingId: '' })
    }
  },

  onPullDownRefresh() {
    this._loadList().finally(() => wx.stopPullDownRefresh())
  }
})
