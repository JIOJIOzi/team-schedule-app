// cloudfunctions/getApprovalDetail/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const _fmt = ts => {
  if (!ts) return ''
  const d = ts instanceof Date ? ts : new Date(ts)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { requestId } = event

  if (!requestId) return { success: false, error: '缺少 requestId' }

  let request
  try {
    const res = await db.collection('approval_requests').doc(requestId).get()
    request = res.data
  } catch (e) {
    return { success: false, error: '审批不存在' }
  }

  // 查询我的已读记录
  const readRes = await db.collection('approval_read_records')
    .where({ requestId, approverOpenId: OPENID })
    .get()
  const myMarkup = readRes.data[0] || null

  // 确定我的操作状态
  const myEntry = request.approversChain.find(a => a.approverOpenId === OPENID)
  const isMyTurn = !!(myEntry && myEntry.status === 'pending' && !myMarkup)
  const alreadyRead = !!(myEntry && myEntry.status === 'done') || !!myMarkup

  // 构建已读记录列表
  const readRecords = request.approversChain
    .filter(a => a.status === 'done')
    .map(a => ({
      approverNickName: a.approverNickName,
      readTimeStr: a.readTime ? '已确认' : '',
      message: '已知晓'
    }))
  if (myMarkup) {
    const existing = readRecords.find(r => r.approverNickName === myMarkup.approverNickName)
    if (!existing) {
      readRecords.push({
        approverNickName: myMarkup.approverNickName || '我',
        readTimeStr: '刚刚',
        message: myMarkup.message || '已知晓'
      })
    }
  }

  const processed = {
    ...request,
    scheduleData: {
      ...request.scheduleData,
      startTimeStr: _fmt(request.scheduleData.startTime),
      endTimeStr:   _fmt(request.scheduleData.endTime)
    }
  }

  return { success: true, request: processed, readRecords, isMyTurn, alreadyRead }
}
