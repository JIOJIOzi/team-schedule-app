// cloudfunctions/saveVisibilityConfig/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  // configs: [{ groupId, targetOpenId, visibleScope }]
  const { configs } = event

  if (!configs || !Array.isArray(configs)) return { success: false, error: '参数格式错误' }

  for (const cfg of configs) {
    const { groupId, targetOpenId, visibleScope } = cfg
    if (!groupId || !targetOpenId || !visibleScope) continue

    const existing = await db.collection('user_group_visibility')
      .where({ userOpenId: OPENID, groupId, targetOpenId }).get()

    if (existing.data.length > 0) {
      await db.collection('user_group_visibility').doc(existing.data[0]._id).update({
        data: { visibleScope, updateTime: db.serverDate() }
      })
    } else {
      await db.collection('user_group_visibility').add({
        data: {
          userOpenId: OPENID,
          groupId,
          targetOpenId,
          visibleScope,
          createTime: db.serverDate()
        }
      })
    }
  }

  return { success: true }
}
