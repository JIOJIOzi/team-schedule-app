// app.js
const { DEV_MOCK, callCloud } = require('./utils/util')

App({
  onLaunch() {
    if (!DEV_MOCK) {
      wx.cloud.init({
        env: 'cloud1-d5g75noz4e91eff4b',
        traceUser: true
      })
    }
    this.globalData = { userInfo: null, currentGroup: null }
    this._ensureLogin()
  },

  async _ensureLogin() {
    const cached = wx.getStorageSync('userInfo')
    if (cached && cached.openId) {
      this.globalData.userInfo = cached
      this.loginReady = true
      this._resolveLoginCallbacks(cached)
      return
    }
    try {
      const res = await callCloud('login', {})
      if (res && res.user) {
        const user = res.user
        wx.setStorageSync('userInfo', user)
        this.globalData.userInfo = user
        this.loginReady = true
        this._resolveLoginCallbacks(user)
      }
    } catch (e) {
      console.error('登录失败', e)
    }
  },

  _loginCallbacks: [],

  onUserLogin(cb) {
    if (this.loginReady && this.globalData.userInfo) {
      cb(this.globalData.userInfo)
    } else {
      this._loginCallbacks.push(cb)
    }
  },

  _resolveLoginCallbacks(user) {
    this._loginCallbacks.forEach(cb => cb(user))
    this._loginCallbacks = []
  },

  // ── 用户信息更新事件总线 ──────────────────────────────
  _userInfoUpdateListeners: [],

  /** 注册个人信息变更监听器（页面 onLoad 时调用，onUnload 时传同一引用来移除） */
  onUserInfoUpdate(cb) {
    this._userInfoUpdateListeners.push(cb)
  },

  removeUserInfoUpdateListener(cb) {
    this._userInfoUpdateListeners = this._userInfoUpdateListeners.filter(l => l !== cb)
  },

  /** 保存个人信息后调用，通知所有已注册页面刷新显示 */
  emitUserInfoUpdate(user) {
    this.globalData.userInfo = user
    wx.setStorageSync('userInfo', user)
    this._userInfoUpdateListeners.forEach(cb => { try { cb(user) } catch (e) {} })
  },

  async getUserProfile() {
    return new Promise((resolve, reject) => {
      wx.getUserProfile({
        desc: '用于展示您的昵称和头像',
        success: async (res) => {
          const { nickName, avatarUrl } = res.userInfo
          try {
            const result = await callCloud('login', { nickName, avatarUrl })
            const user = result.user
            wx.setStorageSync('userInfo', user)
            this.globalData.userInfo = user
            resolve(user)
          } catch (e) {
            reject(e)
          }
        },
        fail: reject
      })
    })
  },

  globalData: {
    userInfo: null,
    currentGroup: null
  }
})
