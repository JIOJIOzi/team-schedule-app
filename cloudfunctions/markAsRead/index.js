// cloudfunctions/markAsRead/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { requestId, message } = event

  if (!requestId) return { success: false, error: '缺少 requestId' }

  // 获取审批请求
  const reqRes = await db.collection('approval_requests').doc(requestId).get()
  const request = reqRes.data

  if (request.status === 'approved') {
    return { success: false, error: '该审批已完成' }
  }

  // 验证当前用户是否是 currentLevel 的审批人
  const currentApprover = request.approversChain.find(
    a => a.level === request.currentLevel && a.approverOpenId === OPENID
  )
  if (!currentApprover) {
    return { success: false, error: '您不是当前层级的审批人' }
  }
  if (currentApprover.status === 'done') {
    return { success: false, error: '您已处理过该审批' }
  }

  // 获取审批人昵称
  const userRes = await db.collection('users').where({ openId: OPENID }).get()
  const approver = userRes.data[0] || {}

  // 写入已读记录
  await db.collection('approval_read_records').add({
    data: {
      requestId,
      level: request.currentLevel,
      approverOpenId: OPENID,
      approverNickName: approver.nickName || '未知',
      readTime: db.serverDate(),
      message: message || '已知晓'
    }
  })

  // 更新 approversChain 中当前审批人状态为 done
  const updatedChain = request.approversChain.map(a => {
    if (a.level === request.currentLevel && a.approverOpenId === OPENID) {
      return { ...a, status: 'done' }
    }
    return a
  })

  // 找下一层级
  const nextLevel = request.currentLevel + 1
  const nextApprover = request.approversChain.find(a => a.level === nextLevel)

  let newStatus = 'pending'
  let newCurrentLevel = request.currentLevel

  if (nextApprover) {
    // 激活下一级
    newCurrentLevel = nextLevel
    updatedChain.forEach(a => {
      if (a.level === nextLevel) a.status = 'pending'
    })
    // 通知下一级审批人
    await _sendNotification(nextApprover.approverOpenId, {
      applicantName: request.applicantNickName,
      scheduleType: request.scheduleData.type,
      startTime: request.scheduleData.startTime,
      requestId
    })
  } else {
    // 全部层级完成
    newStatus = 'approved'
    // 更新日程状态为已生效
    await db.collection('schedules').doc(request.scheduleId).update({
      data: { status: 'approved', approvedTime: db.serverDate() }
    })
  }

  await db.collection('approval_requests').doc(requestId).update({
    data: {
      approversChain: updatedChain,
      currentLevel: newCurrentLevel,
      status: newStatus
    }
  })

  return { success: true, allDone: newStatus === 'approved' }
}

async function _sendNotification(toOpenId, { applicantName, scheduleType, startTime, requestId }) {
  const typeMap = { leave: '请假', fish: '摸鱼', out: '外出', other: '其他' }
  try {
    await cloud.openapi.subscribeMessage.send({
      touser: toOpenId,
      templateId: 'YOUR_SUBSCRIBE_TEMPLATE_ID',
      page: `pages/approval/list`,
      data: {
        thing1: { value: `${applicantName} 的${typeMap[scheduleType] || scheduleType}申请` },
        time2:  { value: String(startTime) },
        thing3: { value: '待您知晓确认' }
      }
    })
  } catch (e) {
    console.warn('订阅消息发送失败:', e.message)
  }
}
