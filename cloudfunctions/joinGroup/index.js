// cloudfunctions/joinGroup/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { groupCode } = event

  if (!groupCode) return { success: false, error: '请输入邀请码' }

  const groupRes = await db.collection('groups')
    .where({ groupCode: groupCode.trim().toUpperCase() }).get()
  if (groupRes.data.length === 0) return { success: false, error: '群组不存在，请检查邀请码' }

  const group = groupRes.data[0]

  // 检查是否已在群组中
  const alreadyIn = group.members.some(m => m.openId === OPENID)
  if (alreadyIn) return { success: false, error: '您已在该群组中' }

  // 获取用户信息
  const userRes = await db.collection('users').where({ openId: OPENID }).get()
  if (userRes.data.length === 0) return { success: false, error: '用户未登录' }
  const user = userRes.data[0]

  const newMember = {
    openId: OPENID,
    nickName: user.nickName,
    avatarUrl: user.avatarUrl,
    role: 'member'
  }

  // 更新群组成员列表
  await db.collection('groups').doc(group._id).update({
    data: { members: _.push(newMember) }
  })

  // 更新用户的 groups 数组
  if (!user.groups.includes(group._id)) {
    await db.collection('users').doc(user._id).update({
      data: { groups: _.push(group._id) }
    })
  }

  const updated = (await db.collection('groups').doc(group._id).get()).data
  return { success: true, group: updated }
}
