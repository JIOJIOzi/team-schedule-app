// cloudfunctions/getGroupMembers/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { groupId } = event

  if (!groupId) return { success: false, error: '缺少 groupId' }

  // 用 try-catch 处理文档不存在的情况（如本地缓存了已删除或 mock 的 groupId）
  let group
  try {
    const groupRes = await db.collection('groups').doc(groupId).get()
    group = groupRes.data
  } catch (e) {
    return { success: false, error: '群组不存在', notFound: true }
  }

  if (!group) return { success: false, error: '群组不存在', notFound: true }

  // 确认调用者在群组内
  const isMember = (group.members || []).some(m => m.openId === OPENID)
  if (!isMember) return { success: false, error: '您不在该群组中' }

  return { success: true, members: group.members || [], group }
}
