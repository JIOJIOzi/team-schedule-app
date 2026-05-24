// cloudfunctions/createGroup/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)]
  return code
}

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { groupName, description } = event

  if (!groupName || !groupName.trim()) return { success: false, error: '群组名称不能为空' }

  // 获取创建者信息
  const userRes = await db.collection('users').where({ openId: OPENID }).get()
  if (userRes.data.length === 0) return { success: false, error: '用户未登录' }
  const creator = userRes.data[0]

  // 生成唯一邀请码
  let groupCode = generateCode()
  let exists = await db.collection('groups').where({ groupCode }).get()
  while (exists.data.length > 0) {
    groupCode = generateCode()
    exists = await db.collection('groups').where({ groupCode }).get()
  }

  const groupData = {
    groupName: groupName.trim(),
    description: description || '',
    groupCode,
    creatorOpenId: OPENID,
    members: [{
      openId: OPENID,
      nickName: creator.nickName,
      avatarUrl: creator.avatarUrl,
      role: 'admin'
    }],
    createTime: db.serverDate()
  }

  const addRes = await db.collection('groups').add({ data: groupData })
  const groupId = addRes._id

  // 更新用户的 groups 数组
  await db.collection('users').doc(creator._id).update({
    data: { groups: _.push(groupId) }
  })

  const group = (await db.collection('groups').doc(groupId).get()).data
  return { success: true, group }
}
