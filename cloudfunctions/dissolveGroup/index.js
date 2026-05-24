// cloudfunctions/dissolveGroup/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { groupId } = event

  if (!groupId) return { success: false, error: '参数缺失' }

  const groupRes = await db.collection('groups').doc(groupId).get()
  const group = groupRes.data

  const caller = group.members.find(m => m.openId === OPENID)
  if (!caller || caller.role !== 'admin') return { success: false, error: '仅管理员可解散群组' }

  // 从所有成员的 groups 数组中移除此群组
  await Promise.all(
    group.members.map(async m => {
      const userRes = await db.collection('users').where({ openId: m.openId }).get()
      if (userRes.data.length > 0) {
        await db.collection('users').doc(userRes.data[0]._id).update({
          data: { groups: _.pull(groupId) }
        })
      }
    })
  )

  // 删除群组
  await db.collection('groups').doc(groupId).remove()

  return { success: true }
}
