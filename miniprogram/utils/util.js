// utils/util.js

const DEV_MOCK = false  // 正式环境

// ── Mock 数据 ────────────────────────────────────────────────────────────────
const MOCK_USER = {
  openId:    'mock_user_001',
  nickName:  '我',
  avatarUrl: '',
  groups:    ['mock_group_touchfish'],
  role:      'member'
}

const MOCK_GROUP = {
  _id:       'mock_group_touchfish',
  groupName: '摸鱼小队',
  groupCode: 'FISH01',
  adminId:   'mock_user_001',
  memberIds: ['mock_user_001', 'mock_user_002', 'mock_user_003'],
  createdAt: Date.now() - 7 * 86400000
}

const MOCK_MEMBERS = [
  { openId: 'mock_user_001', nickName: '我',   avatarUrl: '', role: 'admin'  },
  { openId: 'mock_user_002', nickName: '张三', avatarUrl: '', role: 'member' },
  { openId: 'mock_user_003', nickName: '李四', avatarUrl: '', role: 'member' }
]

const MOCK_APPROVALS_PENDING = [
  {
    _id: 'req_p01',
    status: 'pending',
    applicantNickName: '张三',
    applicantOpenId: 'mock_user_002',
    scheduleData: {
      type: 'fish',
      startTime: new Date('2026-05-22T14:00:00').getTime(),
      endTime:   new Date('2026-05-22T18:00:00').getTime(),
      reason: '下午无事摸个鱼 🐟'
    },
    approversChain: [
      { level: 1, approverOpenId: 'mock_user_001', approverNickName: '我', status: 'pending' }
    ],
    createTime: new Date('2026-05-22T10:00:00').getTime()
  },
  {
    _id: 'req_p02',
    status: 'pending',
    applicantNickName: '李四',
    applicantOpenId: 'mock_user_003',
    scheduleData: {
      type: 'leave',
      startTime: new Date('2026-05-26T09:00:00').getTime(),
      endTime:   new Date('2026-05-26T18:00:00').getTime(),
      reason: '周一请假一天'
    },
    approversChain: [
      { level: 1, approverOpenId: 'mock_user_001', approverNickName: '我', status: 'pending' }
    ],
    createTime: new Date('2026-05-23T09:00:00').getTime()
  }
]

const MOCK_APPROVALS_DONE = [
  {
    _id: 'req_d01',
    status: 'approved',
    applicantNickName: '张三',
    applicantOpenId: 'mock_user_002',
    scheduleData: {
      type: 'out',
      startTime: new Date('2026-05-20T14:00:00').getTime(),
      endTime:   new Date('2026-05-20T17:00:00').getTime(),
      reason: '出去买了个鱼缸'
    },
    approversChain: [
      { level: 1, approverOpenId: 'mock_user_001', approverNickName: '我', status: 'done', message: '批了，去吧', readTime: new Date('2026-05-19T16:00:00').getTime() }
    ],
    myReadRecord: { message: '批了，去吧' },
    createTime: new Date('2026-05-19T15:00:00').getTime()
  },
  {
    _id: 'req_d02',
    status: 'approved',
    applicantNickName: '李四',
    applicantOpenId: 'mock_user_003',
    scheduleData: {
      type: 'fish',
      startTime: new Date('2026-05-15T10:00:00').getTime(),
      endTime:   new Date('2026-05-15T12:00:00').getTime(),
      reason: '上午摸两小时'
    },
    approversChain: [
      { level: 1, approverOpenId: 'mock_user_001', approverNickName: '我', status: 'done', message: '已知晓', readTime: new Date('2026-05-14T19:00:00').getTime() }
    ],
    myReadRecord: { message: '已知晓' },
    createTime: new Date('2026-05-14T18:00:00').getTime()
  }
]

const MOCK_SCHEDULES = [
  {
    _id: 'sch_001',
    groupId: 'mock_group_touchfish',
    creatorId: 'mock_user_002',
    creatorNickName: '张三',
    type: 'fish',
    startTime: (() => { const d = new Date(); d.setHours(10, 0, 0, 0); return d.getTime() })(),
    endTime:   (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime() })(),
    reason: '摸会儿鱼'
  },
  {
    _id: 'sch_002',
    groupId: 'mock_group_touchfish',
    creatorId: 'mock_user_003',
    creatorNickName: '李四',
    type: 'leave',
    startTime: (() => { const d = new Date(); d.setHours(9, 0, 0, 0); return d.getTime() })(),
    endTime:   (() => { const d = new Date(); d.setHours(18, 0, 0, 0); return d.getTime() })(),
    reason: '年假'
  }
]

// Mock 云函数路由
function _mockCloud(name, data) {
  switch (name) {

    case 'login': {
      const saved = wx.getStorageSync('userInfo')
      // Only trust a stored user if it belongs to this mock identity
      const mockSaved = (saved && saved.openId === MOCK_USER.openId) ? saved : null
      if (!mockSaved && saved) {
        // Stale non-mock user — wipe all mock storage for a clean start
        wx.removeStorageSync('_mockRead')
        wx.removeStorageSync('_mockSchedules')
        wx.removeStorageSync('_mockApprovals')
        wx.removeStorageSync('_mockGroups')
      }
      if (data.nickName) {
        // Profile update — merge onto existing mock user
        const base = mockSaved || MOCK_USER
        const user = { ...base, nickName: data.nickName, avatarUrl: data.avatarUrl !== undefined ? data.avatarUrl : base.avatarUrl }
        wx.setStorageSync('userInfo', user)
        return Promise.resolve({ success: true, user })
      }
      if (mockSaved) return Promise.resolve({ success: true, user: mockSaved })
      wx.setStorageSync('userInfo', MOCK_USER)
      return Promise.resolve({ success: true, user: MOCK_USER })
    }

    case 'getGroupMembers': {
      const removedMap = wx.getStorageSync('_mockRemoved') || {}
      const removedIds = removedMap[data.groupId] || []
      if (data.groupId === 'mock_group_touchfish') {
        const members = MOCK_MEMBERS.filter(m => !removedIds.includes(m.openId))
        return Promise.resolve({ success: true, group: MOCK_GROUP, members })
      }
      // 查动态创建的 mock 群组
      const stored = wx.getStorageSync('_mockGroups') || {}
      if (stored[data.groupId]) {
        const g = stored[data.groupId]
        const me = wx.getStorageSync('userInfo') || MOCK_USER
        const member = { openId: me.openId, nickName: me.nickName || '我', avatarUrl: '', role: 'admin' }
        return Promise.resolve({ success: true, group: g, members: [member] })
      }
      return Promise.resolve({ success: false, error: '群组不存在' })
    }

    case 'removeMember': {
      const removedMap = wx.getStorageSync('_mockRemoved') || {}
      if (!removedMap[data.groupId]) removedMap[data.groupId] = []
      if (!removedMap[data.groupId].includes(data.targetOpenId)) {
        removedMap[data.groupId].push(data.targetOpenId)
      }
      wx.setStorageSync('_mockRemoved', removedMap)
      return Promise.resolve({ success: true })
    }

    case 'dissolveGroup': {
      // Remove group from _mockGroups
      const mockGroups = wx.getStorageSync('_mockGroups') || {}
      delete mockGroups[data.groupId]
      wx.setStorageSync('_mockGroups', mockGroups)
      // Remove from stored user's groups
      const storedUser = wx.getStorageSync('userInfo')
      if (storedUser) {
        storedUser.groups = (storedUser.groups || []).filter(g => g !== data.groupId)
        wx.setStorageSync('userInfo', storedUser)
      }
      return Promise.resolve({ success: true })
    }

    case 'getCalendarData': {
      let base = []
      if (data.groupId === 'mock_group_touchfish') {
        const now = new Date()
        if (data.year === now.getFullYear() && data.month === now.getMonth() + 1) {
          base = MOCK_SCHEDULES
        }
      }
      // 合并用户创建的日程
      const userMade = (wx.getStorageSync('_mockSchedules') || []).filter(s => {
        if (s.groupId !== data.groupId) return false
        const d = new Date(s.startTime)
        return d.getFullYear() === data.year && (d.getMonth() + 1) === data.month
      })
      return Promise.resolve({ success: true, schedules: [...base, ...userMade] })
    }

    case 'createGroup': {
      const newId = 'mock_group_' + Date.now()
      const newGroup = {
        _id: newId,
        groupName: data.groupName,
        description: data.description || '',
        groupCode: 'NEW' + Math.random().toString(36).slice(2, 5).toUpperCase(),
        adminId: 'mock_user_001',
        memberIds: ['mock_user_001']
      }
      // 持久化到 storage，供 getGroupMembers 使用
      const stored = wx.getStorageSync('_mockGroups') || {}
      stored[newId] = newGroup
      wx.setStorageSync('_mockGroups', stored)
      return Promise.resolve({ success: true, group: newGroup })
    }

    case 'joinGroup': {
      if (data.groupCode === 'FISH01') {
        return Promise.resolve({ success: true, group: MOCK_GROUP })
      }
      return Promise.resolve({ success: false, error: '邀请码不存在' })
    }

    case 'createSchedule': {
      const me = wx.getStorageSync('userInfo') || MOCK_USER
      const schId = 'sch_' + Date.now()
      const newSch = {
        _id: schId,
        groupId: data.groupId,
        creatorId: me.openId,
        creatorNickName: me.nickName || '我',
        type: data.type,
        startTime: new Date(data.startTime).getTime(),
        endTime:   new Date(data.endTime).getTime(),
        reason: data.reason || '',
        destination: data.destination || '',
        participants: data.participants || [],
        reminderMinutes: data.reminderMinutes || 0
      }
      const list = wx.getStorageSync('_mockSchedules') || []
      list.push(newSch)
      wx.setStorageSync('_mockSchedules', list)
      // 同步写入"我发起的"审批记录（无需审批时 status 直接为 approved）
      const myApproval = {
        _id: 'req_my_' + schId,
        scheduleId: schId,
        status: 'approved',
        applicantNickName: me.nickName || '我',
        applicantOpenId: me.openId,
        scheduleData: {
          type: data.type,
          startTime: new Date(data.startTime).getTime(),
          endTime:   new Date(data.endTime).getTime(),
          reason: data.reason || '',
          destination: data.destination || ''
        },
        approversChain: [],
        createTime: Date.now()
      }
      const myList = wx.getStorageSync('_mockApprovals') || []
      myList.push(myApproval)
      wx.setStorageSync('_mockApprovals', myList)
      return Promise.resolve({ success: true, needApproval: false, schedule: newSch })
    }

    case 'deleteSchedule': {
      const me = wx.getStorageSync('userInfo') || MOCK_USER
      const list = wx.getStorageSync('_mockSchedules') || []
      const idx = list.findIndex(s => s._id === data.scheduleId)
      if (idx === -1) return Promise.resolve({ success: false, error: '日程不存在' })
      if (list[idx].creatorId !== me.openId) return Promise.resolve({ success: false, error: '无权删除此日程' })
      list.splice(idx, 1)
      wx.setStorageSync('_mockSchedules', list)
      // 同步删除相关审批记录
      const myList = wx.getStorageSync('_mockApprovals') || []
      wx.setStorageSync('_mockApprovals', myList.filter(a => a.scheduleId !== data.scheduleId))
      return Promise.resolve({ success: true })
    }

    case 'getApprovalList': {
      const tab = data.tab || 'pending'
      if (tab === 'pending') {
        const readMap = wx.getStorageSync('_mockRead') || {}
        const pending = MOCK_APPROVALS_PENDING.filter(r => !readMap[r._id])
        return Promise.resolve({ success: true, requests: pending })
      }
      if (tab === 'done')    return Promise.resolve({ success: true, requests: MOCK_APPROVALS_DONE })
      // mine: 用户自己创建的日程申请
      const myList = wx.getStorageSync('_mockApprovals') || []
      return Promise.resolve({ success: true, requests: myList })
    }

    case 'getApprovalDetail': {
      const { requestId } = data
      const allReqs = [
        ...MOCK_APPROVALS_PENDING,
        ...MOCK_APPROVALS_DONE,
        ...(wx.getStorageSync('_mockApprovals') || [])
      ]
      const req = allReqs.find(r => r._id === requestId)
      if (!req) return Promise.resolve({ success: false, error: '审批不存在' })

      // 内联时间格式化（formatDateTime 在本函数之后定义）
      const _fdt = ts => {
        if (!ts) return ''
        const d = new Date(ts)
        const pad = n => String(n).padStart(2, '0')
        return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
      }
      const _frel = ts => {
        if (!ts) return ''
        const diff = Date.now() - ts
        if (diff < 60000) return '刚刚'
        if (diff < 3600000) return `${Math.floor(diff/60000)}分钟前`
        if (diff < 86400000) return `${Math.floor(diff/3600000)}小时前`
        return `${Math.floor(diff/86400000)}天前`
      }

      const stored = wx.getStorageSync('userInfo')
      const me = (stored && stored.openId === MOCK_USER.openId) ? stored : MOCK_USER
      const readMap = wx.getStorageSync('_mockRead') || {}
      const myMarkup = readMap[requestId]

      // 确定我的操作状态
      const myEntry = req.approversChain.find(a => a.approverOpenId === me.openId)
      const isMyTurn = myEntry && myEntry.status === 'pending' && !myMarkup
      const alreadyRead = (myEntry && myEntry.status === 'done') || !!myMarkup

      // 构建已读记录（chain 中 done 的 + 本次用户确认记录）
      const readRecords = []
      req.approversChain.filter(a => a.status === 'done').forEach(a => {
        readRecords.push({
          _id: 'rr_' + a.approverOpenId,
          approverNickName: a.approverNickName,
          readTimeStr: a.readTime ? _frel(a.readTime) : '之前',
          message: a.message || '已知晓'
        })
      })
      if (myMarkup && !readRecords.find(r => r._id === 'rr_' + me.openId)) {
        readRecords.push({
          _id: 'rr_' + me.openId,
          approverNickName: me.nickName || '我',
          readTimeStr: _frel(myMarkup.time),
          message: myMarkup.message || '已知晓'
        })
      }

      // 处理审批链：给 done 的项目加上 readTimeStr，当前用户若已确认则更新状态
      const processedChain = req.approversChain.map(a => {
        if (a.status === 'done') {
          return { ...a, readTimeStr: a.readTime ? _frel(a.readTime) : '之前' }
        }
        if (a.approverOpenId === me.openId && myMarkup) {
          return { ...a, status: 'done', message: myMarkup.message, readTimeStr: _frel(myMarkup.time) }
        }
        return a
      })

      const processed = {
        ...req,
        approversChain: processedChain,
        scheduleData: {
          ...req.scheduleData,
          startTimeStr: _fdt(req.scheduleData.startTime),
          endTimeStr:   _fdt(req.scheduleData.endTime)
        }
      }
      return Promise.resolve({ success: true, request: processed, readRecords, isMyTurn, alreadyRead })
    }

    case 'markAsRead': {
      const readMap = wx.getStorageSync('_mockRead') || {}
      readMap[data.requestId] = { message: data.message || '已知晓', time: Date.now() }
      wx.setStorageSync('_mockRead', readMap)
      return Promise.resolve({ success: true, allDone: true })
    }

    case 'saveVisibility': {
      return Promise.resolve({ success: true })
    }

    case 'saveApprovalFlow': {
      return Promise.resolve({ success: true })
    }

    case 'getSettings': {
      return Promise.resolve({ success: true, settings: {} })
    }

    default:
      return Promise.resolve({ success: true })
  }
}
// ── End mock ─────────────────────────────────────────────────────────────────

const SCHEDULE_TYPE_MAP = {
  leave: { label: '请假',   color: '#ff2244', bgColor: '#ffd5d5', tagClass: 'tag-leave' },
  fish:  { label: '摸鱼',   color: '#0055ff', bgColor: '#dde8ff', tagClass: 'tag-fish'  },
  out:   { label: '外出',   color: '#FF6000', bgColor: '#ffe8c8', tagClass: 'tag-out'   },
  play:  { label: '出去玩', color: '#9c27b0', bgColor: '#f3e5f5', tagClass: 'tag-play'  },
  other: { label: '其他',   color: '#888888', bgColor: '#e8e8e8', tagClass: 'tag-other' }
}

const VISIBILITY_SCOPE_MAP = {
  all:             '全部日程',
  leave_only:      '仅请假类型',
  fish_only:       '仅摸鱼类型',
  work_hours_only: '仅工作时间(09:00-18:00)',
  none:            '不可见'
}

const STATUS_MAP = {
  pending:  { label: '待审批', tagClass: 'tag-pending'  },
  approved: { label: '已生效', tagClass: 'tag-approved' }
}

function formatDate(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatDateTime(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  const dateStr = formatDate(d)
  const h = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${dateStr} ${h}:${min}`
}

function formatTime(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  const h = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${h}:${min}`
}

function formatRelativeTime(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  const now = new Date()
  const diff = now - d
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`
  if (diff < 2592000000) return `${Math.floor(diff / 86400000)}天前`
  return formatDate(d)
}

function generateGroupCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]
  }
  return code
}

async function callCloud(name, data = {}, showLoading = true) {
  if (DEV_MOCK) return _mockCloud(name, data)
  if (showLoading) wx.showLoading({ title: '加载中...', mask: true })
  try {
    const res = await wx.cloud.callFunction({ name, data })
    if (showLoading) wx.hideLoading()
    if (res.result && res.result.error) throw new Error(res.result.error)
    return res.result
  } catch (e) {
    if (showLoading) wx.hideLoading()
    console.error(`云函数 ${name} 调用失败:`, e)
    throw e
  }
}

function showSuccess(title = '操作成功') {
  wx.showToast({ title, icon: 'success', duration: 1500 })
}

function showError(title = '操作失败') {
  wx.showToast({ title, icon: 'none', duration: 2000 })
}

function showConfirm(content, title = '确认') {
  return new Promise((resolve) => {
    wx.showModal({
      title,
      content,
      success: (res) => resolve(res.confirm),
      fail: () => resolve(false)
    })
  })
}

module.exports = {
  DEV_MOCK,
  SCHEDULE_TYPE_MAP,
  VISIBILITY_SCOPE_MAP,
  STATUS_MAP,
  formatDate,
  formatDateTime,
  formatTime,
  formatRelativeTime,
  generateGroupCode,
  callCloud,
  showSuccess,
  showError,
  showConfirm
}
