// cloudfunctions/getCalendarData/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { groupId, year, month } = event

  if (!groupId || !year || !month) return { success: false, error: '缺少参数' }

  // 获取群组成员列表
  const groupRes = await db.collection('groups').doc(groupId).get()
  const group = groupRes.data
  const isMember = group.members.some(m => m.openId === OPENID)
  if (!isMember) return { success: false, error: '您不在该群组中' }

  const memberOpenIds = group.members.map(m => m.openId)

  // 时间范围：整月
  const startOfMonth = new Date(year, month - 1, 1, 0, 0, 0)
  const endOfMonth   = new Date(year, month, 0, 23, 59, 59)

  // 查询该群组所有成员该月已生效的日程
  const schedulesRes = await db.collection('schedules')
    .where({
      groupId,
      status: 'approved',
      startTime: _.gte(startOfMonth).and(_.lte(endOfMonth))
    })
    .orderBy('startTime', 'asc')
    .limit(500)
    .get()

  const allSchedules = schedulesRes.data

  // 加载当前用户对所有成员的可见性设置
  const visibilityRes = await db.collection('user_group_visibility')
    .where({ userOpenId: OPENID, groupId })
    .get()

  // 默认：能看见所有人
  const visibilityScopeMap = {}
  visibilityRes.data.forEach(v => {
    visibilityScopeMap[v.targetOpenId] = v.visibleScope
  })

  // 逐条过滤
  const filtered = allSchedules.filter(schedule => {
    // 自己的日程始终可见
    if (schedule.creatorOpenId === OPENID) return true

    const scope = visibilityScopeMap[schedule.creatorOpenId] || 'all'

    if (scope === 'none') return false
    if (scope === 'all')  return true
    if (scope === 'leave_only') return schedule.type === 'leave'
    if (scope === 'fish_only')  return schedule.type === 'fish'
    if (scope === 'work_hours_only') {
      const start = new Date(schedule.startTime)
      const end   = new Date(schedule.endTime)
      const sh = start.getHours(), sm = start.getMinutes()
      const eh = end.getHours(),   em = end.getMinutes()
      const startMins = sh * 60 + sm
      const endMins   = eh * 60 + em
      return startMins >= 9 * 60 && endMins <= 18 * 60
    }
    return true
  })

  // 构建成员昵称 Map
  const memberNickMap = {}
  group.members.forEach(m => { memberNickMap[m.openId] = { nickName: m.nickName, avatarUrl: m.avatarUrl } })

  const result = filtered.map(s => ({
    ...s,
    creatorNickName: memberNickMap[s.creatorOpenId]?.nickName || s.creatorNickName || '未知',
    creatorAvatarUrl: memberNickMap[s.creatorOpenId]?.avatarUrl || '',
    isOwn: s.creatorOpenId === OPENID
  }))

  return { success: true, schedules: result }
}
