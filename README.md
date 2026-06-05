# Telegram 广告拦截机器人 - Cloudflare Workers 版本

使用 Cloudflare Workers 和 D1 数据库部署的 Telegram 广告拦截机器人。

## 项目结构

```
telegram-spam-bot-cloudflare/
├── src/
│   ├── index.js          # 主入口
│   ├── config.js         # 配置
│   ├── spamDetector.js   # 广告检测
│   ├── database.js       # D1 数据库操作
│   └── telegram.js       # Telegram API 封装
├── migrations/
│   └── 0001_initial.sql  # 数据库初始化
├── wrangler.toml         # Cloudflare 配置
├── package.json
└── README.md
```

## 部署步骤

### 1. 安装 Wrangler CLI

```bash
npm install -g wrangler
```

### 2. 登录 Cloudflare

```bash
wrangler login
```

### 3. 创建 D1 数据库

```bash
wrangler d1 create telegram-spam-bot-db
```

执行后会输出 database_id，复制它并更新到 `wrangler.toml` 中的 `database_id`。

### 4. 初始化数据库

```bash
wrangler d1 migrations apply telegram-spam-bot-db
```

### 5. 设置环境变量

```bash
# 设置 Bot Token
wrangler secret put BOT_TOKEN
# 输入你的 Telegram Bot Token

# 设置管理员ID（多个用逗号分隔）
wrangler secret put ADMIN_USER_IDS
# 输入例如: 123456789,987654321
```

### 6. 部署

```bash
wrangler deploy
```

部署成功后会输出 Workers URL，例如：
```
https://telegram-spam-bot.your-account.workers.dev
```

### 7. 设置 Telegram Webhook

访问以下 URL 设置 Webhook（将 URL 替换为你的 Workers 地址）：

```
https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook?url=https://telegram-spam-bot.your-account.workers.dev
```

或者使用 curl：

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://telegram-spam-bot.your-account.workers.dev"}'
```

## 本地开发

```bash
# 安装依赖
npm install

# 本地开发（需要配置 wrangler.toml 中的 vars）
npm run dev
```

## 更新部署

修改代码后重新部署：

```bash
wrangler deploy
```

## 查看日志

```bash
wrangler tail
```

## 数据库管理

```bash
# 执行 SQL 查询
wrangler d1 execute telegram-spam-bot-db --command="SELECT * FROM violations LIMIT 10"

# 导出数据
wrangler d1 export telegram-spam-bot-db --output=backup.sql
```

## 命令列表

- `/start` - 开始使用
- `/help` - 显示帮助
- `/checkspam <文本>` - 检测文本是否为广告
- `/spamstats` - 查看群组拦截统计
- `/banspam [用户ID]` - 手动禁言用户（管理员）
- `/unbanspam [用户ID]` - 解除用户禁言（管理员）
- `/learnspam [描述]` - 回复广告消息，将其加入检测规则（管理员）
- `/listrules` - 查看所有自定义规则（管理员）
- `/delrule <规则ID>` - 删除自定义规则（管理员）

## 自定义规则学习

管理员可以手动标记广告消息并添加到检测规则中：

1. **标记广告**: 回复一条广告消息，发送 `/learnspam 约炮广告`
2. **查看规则**: 发送 `/listrules` 查看所有自定义规则
3. **删除规则**: 发送 `/delrule <规则ID>` 删除指定规则

被学习的广告会自动：
- 将消息内容添加为关键词规则（+35分权重）
- 删除原广告消息
- 禁言发送者
- 立即生效，后续相同内容会被拦截

## EasyList 集成

机器人集成了多个广告拦截规则源，自动加载：

### 规则源列表
- **EasyList** - 主广告拦截规则
- **EasyList China** - 中文广告补充规则
- **CJX Annoyance** - 中文骚扰元素拦截
- **AdGuard Chinese** - AdGuard 中文规则
- **MalwareDomains** - 恶意软件域名
- **EasyPrivacy** - 隐私追踪拦截
- **Gambling Blocklist** - 赌博网站拦截
- **Pornography Blocklist** - 色情网站拦截
- **Social Blocklist** - 社交插件拦截

### 中文广告增强检测
额外针对以下中文广告类型：
- 约炮/约爱/约聊类（如：可夜、夜约、约妹）
- 兼职刷单/返利类
- 投资理财/博彩彩票类
- 色情裸聊/上门服务类
- 二维码/扫码加好友类

规则每 24 小时自动更新一次，匹配的广告内容额外增加 20 分风险分数。

### EasyList 管理接口

| 接口 | 说明 |
|------|------|
| `/easylist-stats` | 查看 EasyList 规则统计 |
| `/refresh-easylist` | 手动刷新 EasyList 规则 |

## 注意事项

1. **权限要求**：机器人需要有删除消息和限制用户的权限
2. **Webhook**：Workers 版本使用 Webhook 方式接收消息，不需要保持长连接
3. **免费额度**：Cloudflare Workers 免费版每天有 100,000 次请求额度
4. **D1 限制**：D1 目前处于 Beta 阶段，有查询次数限制

## 故障排查

### Webhook 设置失败

检查 Workers URL 是否可以访问：
```bash
curl https://telegram-spam-bot.your-account.workers.dev
```

### 数据库错误

检查数据库绑定是否正确：
```bash
wrangler d1 list
```

### 查看实时日志

```bash
wrangler tail
```

## 许可证

MIT License
