// cloudfunctions/createSchedule/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { groupId, type, startTime, endTime, reason, destination, participants } = event

  if (!groupId || !type || !startTime || !endTime) {
    return { success: false, error: '缺少必要参数' }
  }

  // 获取申请人信息
  const userRes = await db.collection('users').where({ openId: OPENID }).get()
  if (userRes.data.length === 0) return { success: false, error: '用户未登录' }
  const applicant = userRes.data[0]

  // 检查申请人是否在群组中
  const groupRes = await db.collection('groups').doc(groupId).get()
  const group = groupRes.data
  const isMember = group.members.some(m => m.openId === OPENID)
  if (!isMember) return { success: false, error: '您不在该群组中' }

  // 加载审批流程：优先按类型，其次默认，没有则直接生效
  const approvalFlows = applicant.approvalFlows || {}
  const flowChain = approvalFlows[type] || approvalFlows['default'] || []

  // 创建日程（初始状态 pending 或 approved）
  const initialStatus = flowChain.length === 0 ? 'approved' : 'pending'
  const scheduleData = {
    creatorOpenId: OPENID,
    creatorNickName: applicant.nickName,
    groupId,
    type,
    startTime: new Date(startTime),
    endTime: new Date(endTime),
    reason: reason || '',
    destination: (type === 'play' && destination) ? destination : '',
    participants: participants || [],
    status: initialStatus,
    createTime: db.serverDate()
  }
  const scheduleRes = await db.collection('schedules').add({ data: scheduleData })
  const scheduleId = scheduleRes._id

  // Bug2: 无论是否需要审批，都创建 approval_request 记录（供"我发起的"tab 展示）
  const scheduleDataForRequest = {
    type,
    startTime,
    endTime,
    reason: reason || '',
    destination: scheduleData.destination
  }

  if (flowChain.length === 0) {
    // 无审批流程：直接生效，创建状态为 approved 的记录
    await db.collection('approval_requests').add({
      data: {
        applicantOpenId: OPENID,
        applicantNickName: applicant.nickName,
        groupId,
        scheduleId,
        scheduleData: scheduleDataForRequest,
        currentLevel: 0,
        approversChain: [],
        status: 'approved',
        createTime: db.serverDate()
      }
    })
    return { success: true, scheduleId, needApproval: false }
  }

  // 获取审批人昵称（从群组成员中查）
  const membersMap = {}
  group.members.forEach(m => { membersMap[m.openId] = m })

  const approversChain = flowChain.map(item => ({
    level: item.level,
    approverOpenId: item.approverOpenId,
    approverNickName: (membersMap[item.approverOpenId] || {}).nickName || '未知成员',
    status: item.level === 1 ? 'pending' : 'waiting'
  }))

  // 创建审批请求
  const requestData = {
    applicantOpenId: OPENID,
    applicantNickName: applicant.nickName,
    groupId,
    scheduleId,
    scheduleData: scheduleDataForRequest,
    currentLevel: 1,
    approversChain,
    status: 'pending',
    createTime: db.serverDate()
  }
  const requestRes = await db.collection('approval_requests').add({ data: requestData })
  const requestId = requestRes._id

  // 给第一级审批人发订阅消息
  const firstApprover = approversChain.find(a => a.level === 1)
  if (firstApprover) {
    await _sendNotification(firstApprover.approverOpenId, {
      applicantName: applicant.nickName,
      scheduleType: type,
      startTime,
      requestId
    })
  }

  return { success: true, scheduleId, requestId, needApproval: true }
}

async function _sendNotification(toOpenId, { applicantName, scheduleType, startTime, requestId }) {
  const typeMap = { leave: '请假', fish: '摸鱼', out: '外出', play: '出去玩', other: '其他' }
  try {
    // 需在微信平台申请订阅消息模板，此处为示例 templateId
    await cloud.openapi.subscribeMessage.send({
      touser: toOpenId,
      templateId: 'YOUR_SUBSCRIBE_TEMPLATE_ID', // 替换为实际模板 ID
      page: `pages/approval/list`,
      data: {
        thing1:  { value: `${applicantName} 的${typeMap[scheduleType] || scheduleType}申请` },
        time2:   { value: startTime },
        thing3:  { value: '待您知晓确认' }
      }
    })
  } catch (e) {
    // 订阅消息失败不影响主流程
    console.warn('订阅消息发送失败:', e.message)
  }
}
