// cloudfunctions/login/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { nickName, avatarUrl } = event

  const col = db.collection('users')
  const existing = await col.where({ openId: OPENID }).get()

  if (existing.data.length === 0) {
    const addRes = await col.add({
      data: {
        openId: OPENID,
        nickName: nickName || '微信用户',
        avatarUrl: avatarUrl || '',
        groups: [],
        approvalFlows: {},
        createTime: db.serverDate()
      }
    })
    const user = (await col.doc(addRes._id).get()).data
    return { success: true, user }
  }

  const user = existing.data[0]
  const updateData = { updateTime: db.serverDate() }
  if (nickName)   updateData.nickName  = nickName
  if (avatarUrl)  updateData.avatarUrl = avatarUrl

  await col.doc(user._id).update({ data: updateData })
  const updated = (await col.doc(user._id).get()).data
  return { success: true, user: updated }
}
