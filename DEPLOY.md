# 团队日程与审批系统 — 部署指南

## 一、前置准备

| 工具 | 用途 |
|------|------|
| 微信开发者工具 ≥ 1.06 | 开发、预览、上传 |
| 微信小程序账号（企业/个人） | 获取 AppID |
| 已开通云开发的云环境 | 数据库 + 云函数 |

---

## 二、创建云环境

1. 打开微信开发者工具 → 云开发控制台
2. 点击"新建环境"，记下 **环境 ID**（格式：`xxx-xxx-xxx`）
3. 将环境 ID 填入两个地方：
   - `miniprogram/app.js` → `wx.cloud.init({ env: 'YOUR_ENV_ID' })`
   - `project.config.json` → `"appid": "YOUR_APPID_HERE"`

---

## 三、初始化数据库集合

在云开发控制台 → 数据库，**依次创建**以下集合：

```
users
groups
user_group_visibility
schedules
approval_requests
approval_read_records
```

### 设置权限规则（对应 database.rules.json）

每个集合进入"权限设置" → 选择**自定义安全规则**，参考以下配置：

| 集合 | 读权限 | 写权限 |
|------|--------|--------|
| `users` | 仅创建者 | 仅创建者 |
| `groups` | 成员可读 | 成员可写 |
| `user_group_visibility` | 仅本人 | 仅本人 |
| `schedules` | 所有用户 | 仅创建者 |
| `approval_requests` | 所有用户 | 仅申请人 |
| `approval_read_records` | 所有用户 | 仅审批人 |

**实际生产环境建议收紧权限，云函数使用服务端权限绕过限制**

---

## 四、部署云函数

在微信开发者工具中，依次右键每个云函数目录 → **"上传并部署（云端安装依赖）"**：

```
cloudfunctions/
├── login
├── createGroup
├── joinGroup
├── getGroupMembers
├── createSchedule
├── markAsRead
├── getCalendarData
├── saveVisibilityConfig
├── saveApprovalFlow
└── getApprovalList
```

**注意**：`createSchedule` 和 `markAsRead` 中使用了 `cloud.openapi.subscribeMessage.send`，
需在云函数配置中开启 **"wx-server-sdk openapi 接口"** → 订阅消息权限。

---

## 五、配置订阅消息（可选）

1. 登录 [微信公众平台](https://mp.weixin.qq.com) → 功能 → 订阅消息
2. 选择模板：**"待办事项提醒"** 或类似模板，获取 `templateId`
3. 将 `templateId` 替换到两个云函数中的占位符：
   ```js
   // cloudfunctions/createSchedule/index.js  第 65 行
   // cloudfunctions/markAsRead/index.js       第 72 行
   templateId: 'YOUR_SUBSCRIBE_TEMPLATE_ID'
   ```

> 若不需要消息推送，直接忽略此步骤，相关代码已做 try/catch 保护，不影响主流程。

---

## 六、小程序端配置

在 `project.config.json` 填入你的小程序 AppID：
```json
{ "appid": "wx1234567890abcdef" }
```

---

## 七、数据库索引（性能优化，建议生产前创建）

| 集合 | 字段 | 类型 |
|------|------|------|
| `schedules` | `groupId` + `status` + `startTime` | 联合索引 |
| `approval_requests` | `applicantOpenId` + `createTime` | 联合索引 |
| `approval_requests` | `status` + `createTime` | 联合索引 |
| `user_group_visibility` | `userOpenId` + `groupId` | 联合索引 |
| `users` | `openId` | 单字段唯一索引 |
| `groups` | `groupCode` | 单字段唯一索引 |

---

## 八、本地预览与真机调试

```bash
# 在微信开发者工具中直接预览即可，无需本地服务器
# 真机调试使用：工具栏 → 真机调试
```

---

## 九、数据流示意

```
用户申请日程
    │
    ▼
createSchedule 云函数
    ├── 创建 schedules（status: pending）
    ├── 读取用户 approvalFlows 配置
    ├── 创建 approval_requests（approversChain）
    └── 推送订阅消息给第1级审批人
         │
         ▼ 审批人点击"知道了"
    markAsRead 云函数
         ├── 写入 approval_read_records
         ├── 更新 approversChain[level].status = done
         ├── [有下级] 激活下级审批人，推送消息
         └── [全部完成] schedules.status = approved
```

---

## 十、目录结构速览

```
team-schedule-app/
├── miniprogram/
│   ├── app.js / app.json / app.wxss
│   ├── utils/util.js
│   └── pages/
│       ├── index/       日历主页（月视图 + 群组切换）
│       ├── schedule/    新建日程
│       ├── approval/    审批列表 + 详情
│       ├── setting/     可见范围 + 审批流配置
│       └── group/       群组管理
└── cloudfunctions/
    ├── login            微信登录 & 用户 upsert
    ├── createGroup      创建群组
    ├── joinGroup        通过邀请码加入
    ├── getGroupMembers  查成员列表
    ├── createSchedule   创建日程 & 生成审批请求
    ├── markAsRead       确认审批（知道了）
    ├── getCalendarData  月历数据（含可见性过滤）
    ├── saveVisibilityConfig  保存可见范围设置
    ├── saveApprovalFlow      保存审批流程配置
    └── getApprovalList  审批列表（待/已处理/我发起）
```
