/**
 * 配置文件
 */

// 广告检测配置
export const SPAM_CONFIG = {
  // 禁言时长（分钟），0 表示永久禁言
  mute_duration: 0,
  
  // 是否删除广告消息
  delete_message: true,
  
  // 是否通知群组
  notify_group: true,
  
  // Bot 回复消息自动删除时间（秒），0 表示不自动删除
  auto_delete_bot_messages: 2,
};

// 白名单配置 - 这些频道的消息不会被判定为广告
export const WHITELIST_CONFIG = {
  // 白名单频道用户名（小写，不带 @）
  channels: ['mitaobg'],
  
  // 白名单群组/频道 ID
  chatIds: [],
};

// 广告关键词规则
export const SPAM_RULES = {
  "外部联系方式": {
    // 只匹配明确的微信号格式（微信+号码），单独说"微信"不算
    keywords: [],
    regex_patterns: [
      "(?:微信|威信|薇信|VX|vx|WeChat|wechat)[\\s]*[:：]?[\\s]*[a-zA-Z0-9_\\-]{5,}",
      "[VvＶ][XxＸ][\\s]*[:：]?[\\s]*[a-zA-Z0-9_\\-]{5,}",
    ],
    min_count: 1,
    weight: 25,  // 降低权重
  },
  "QQ号": {
    keywords: ["QQ", "qq", "扣扣", "企鹅"],
    regex_patterns: [
      "[QqＱ][QqＱ][\\s]*[:：]?[\\s]*\\d{5,11}",
      "[扣Ｑ][扣Ｑ][\\s]*[:：]?[\\s]*\\d{5,11}",
    ],
    min_count: 1,
    weight: 25,
  },
  "电话号码": {
    keywords: ["电话", "联系", "手机号", "号码"],
    regex_patterns: [
      "1[3-9]\\d{9}",
      "\\d{3,4}-\\d{7,8}",
    ],
    min_count: 1,
    weight: 25,
  },
  "链接推广": {
    keywords: [],
    regex_patterns: [
      "https?://[a-zA-Z0-9\\-\\.]+\\.[a-zA-Z]{2,}[^\\s]*",
      "t\\.me/[a-zA-Z0-9_]+",
      "@[a-zA-Z0-9_]{5,}",
    ],
    min_count: 1,
    weight: 20,
  },
  "广告词汇": {
    keywords: [
      "加群", "进群", "群聊", "推广", "合作", "兼职", "赚钱",
      "代理", "加盟", "招商", "广告", "招聘", "求职", "出售", "购买",
      "批发", "零售", "优惠", "特价", "打折", "免费", "领取", "福利",
      "刷单", "返利", "投资", "理财", "贷款", "借款", "信用卡", "套现",
      "博彩", "赌博", "彩票", "私聊", "私信", "加我",
      "联系我", "有需要", "感兴趣的", "看我主页", "看简介",
      "货源", "一手", "直销", "代购", "微商", "电商",
      "淘宝", "拼多多", "京东", "天猫", "闲鱼", "转转", 
      "抖音", "快手", "小红书", "引流"
    ],
    regex_patterns: [],
    min_count: 2,
    weight: 15,
  },
  "诱导点击": {
    keywords: ["点击查看", "点我", "戳我", "点击链接", "点击了解"],
    regex_patterns: [
      "点[击几].*?查看",
      "戳.*?[链接我]",
    ],
    min_count: 1,
    weight: 15,
  },
  "重复字符": {
    keywords: [],
    regex_patterns: [
      "(.)\\1{10,}",
      "[\\d\\s]{20,}",
    ],
    min_count: 1,
    weight: 10,
  },
};

// 风险阈值
export const SPAM_THRESHOLD = 65;        // 确认广告阈值（达到直接处理）- 提高避免误杀
export const SUSPECT_THRESHOLD = 35;     // 疑似广告阈值（需要管理员确认）- 提高减少疑似量

// 管理员确认配置
export const ADMIN_CONFIRM_CONFIG = {
  // 疑似广告等待管理员确认的时间（分钟）
  confirm_timeout: 10,
  // 是否发送提醒通知
  notify_admin: true,
  // 自动处理超时后的行为: 'pass'(放行) 或 'block'(拦截)
  timeout_action: 'pass',
};
