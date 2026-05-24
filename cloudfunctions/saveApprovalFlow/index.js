// cloudfunctions/saveApprovalFlow/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  // flowType: 'leave' | 'fish' | 'out' | 'other' | 'default'
  // chain: [{ level: 1, approverOpenId: 'xxx' }, { level: 2, approverOpenId: 'yyy' }]
  const { flowType, chain } = event

  if (!flowType) return { success: false, error: '缺少 flowType' }

  const userRes = await db.collection('users').where({ openId: OPENID }).get()
  if (userRes.data.length === 0) return { success: false, error: '用户不存在' }

  const user = userRes.data[0]
  const flows = user.approvalFlows || {}
  flows[flowType] = Array.isArray(chain) ? chain : []

  await db.collection('users').doc(user._id).update({
    data: { approvalFlows: flows, updateTime: db.serverDate() }
  })

  return { success: true, approvalFlows: flows }
}
