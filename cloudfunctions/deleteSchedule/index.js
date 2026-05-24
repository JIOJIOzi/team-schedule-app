// cloudfunctions/deleteSchedule/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { scheduleId } = event

  if (!scheduleId) return { success: false, error: '缺少 scheduleId' }

  // 查询日程，验证创建者权限
  let schedule
  try {
    const res = await db.collection('schedules').doc(scheduleId).get()
    schedule = res.data
  } catch (e) {
    return { success: false, error: '日程不存在' }
  }

  if (schedule.creatorOpenId !== OPENID) {
    return { success: false, error: '无权删除此日程，只有创建者可以删除' }
  }

  // 删除日程
  await db.collection('schedules').doc(scheduleId).remove()

  // 查找相关审批请求
  const reqRes = await db.collection('approval_requests')
    .where({ scheduleId })
    .get()
    .catch(() => ({ data: [] }))

  const requests = reqRes.data || []

  // 通知审批链中所有人（排除自己），并删除审批记录
  for (const req of requests) {
    const approvers = req.approversChain || []
    for (const approver of approvers) {
      if (approver.approverOpenId !== OPENID) {
        await _sendDeleteNotification(approver.approverOpenId, schedule, req.applicantNickName).catch(() => {})
      }
    }
    // 删除审批请求及其已读记录
    await db.collection('approval_requests').doc(req._id).remove().catch(() => {})
    await db.collection('approval_read_records')
      .where({ requestId: req._id })
      .remove()
      .catch(() => {})
  }

  return { success: true }
}

async function _sendDeleteNotification(toOpenId, schedule, creatorName) {
  const typeMap = { leave: '请假', fish: '摸鱼', out: '外出', play: '出去玩', other: '其他' }
  const typeName = typeMap[schedule.type] || schedule.type
  try {
    await cloud.openapi.subscribeMessage.send({
      touser: toOpenId,
      templateId: 'YOUR_SUBSCRIBE_TEMPLATE_ID', // 替换为实际模板 ID
      page: 'pages/approval/list',
      data: {
        thing1: { value: `${creatorName || schedule.creatorNickName} 已撤销${typeName}日程` },
        time2:  { value: new Date(schedule.startTime).toLocaleString('zh-CN') },
        thing3: { value: '该日程已删除，相关审批已取消' }
      }
    })
  } catch (e) {
    // 通知失败不影响主流程
    console.warn('删除通知发送失败:', e.message)
  }
}
