// cloudfunctions/getApprovalList/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  // tab: 'pending' | 'done' | 'mine'
  const { tab = 'pending' } = event

  let requests = []

  if (tab === 'mine') {
    // 我发起的申请
    const res = await db.collection('approval_requests')
      .where({ applicantOpenId: OPENID })
      .orderBy('createTime', 'desc')
      .limit(50)
      .get()
    requests = res.data
  } else {
    // 我需要审批的（当前层级且状态 pending 的）
    // 云数据库不支持复杂嵌套数组过滤，改用宽松查询后在 JS 侧过滤
    const allRes = await db.collection('approval_requests')
      .where({ status: tab === 'pending' ? 'pending' : _.neq('pending') })
      .orderBy('createTime', 'desc')
      .limit(200)
      .get()

    requests = allRes.data.filter(req => {
      const myEntry = req.approversChain.find(a => a.approverOpenId === OPENID)
      if (!myEntry) return false
      if (tab === 'pending') {
        return myEntry.status === 'pending'
      } else {
        return myEntry.status === 'done'
      }
    })
  }

  // 补充已读记录（仅 done tab 需要）
  if (tab !== 'mine') {
    for (const req of requests) {
      if (tab === 'done') {
        const readRes = await db.collection('approval_read_records')
          .where({ requestId: req._id, approverOpenId: OPENID })
          .get()
        req.myReadRecord = readRes.data[0] || null
      }
    }
  }

  return { success: true, requests }
}
