// cloudfunctions/removeMember/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { groupId, targetOpenId } = event

  if (!groupId || !targetOpenId) return { success: false, error: '参数缺失' }

  const groupRes = await db.collection('groups').doc(groupId).get()
  const group = groupRes.data

  const caller = group.members.find(m => m.openId === OPENID)
  if (!caller || caller.role !== 'admin') return { success: false, error: '仅管理员可操作' }
  if (targetOpenId === OPENID) return { success: false, error: '不能移除自己' }

  const target = group.members.find(m => m.openId === targetOpenId)
  if (!target) return { success: false, error: '成员不存在' }

  await db.collection('groups').doc(groupId).update({
    data: { members: _.pull({ openId: targetOpenId }) }
  })

  // 从用户的 groups 列表中移除
  const userRes = await db.collection('users').where({ openId: targetOpenId }).get()
  if (userRes.data.length > 0) {
    await db.collection('users').doc(userRes.data[0]._id).update({
      data: { groups: _.pull(groupId) }
    })
  }

  return { success: true }
}
