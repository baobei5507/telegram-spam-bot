/**
 * EasyList 规则加载器和解析器
 * 从 EasyList 提取适用于 Telegram 的规则
 */

// EasyList 规则源
const EASYLIST_SOURCES = {
  // 主规则列表
  easylist: 'https://easylist.to/easylist/easylist.txt',
  // 中文补充规则
  easylistChina: 'https://easylist-downloads.adblockplus.org/easylistchina+easylist.txt',
  // 恶意软件拦截
  malware: 'https://easylist-downloads.adblockplus.org/malwaredomains_full.txt',
  // 隐私保护
  easyprivacy: 'https://easylist.to/easylist/easyprivacy.txt',
  // 更多中文广告规则
  cjxAnnoyance: 'https://raw.githubusercontent.com/cjx82630/cjxlist/master/cjx-annoyance.txt',
  // 广告清除规则
  adguardChinese: 'https://filters.adtidy.org/extension/ublock/filters/224.txt',
  // 赌博网站拦截
  gambling: 'https://raw.githubusercontent.com/Sinfonietta/hostfiles/master/gambling-hosts',
  // 色情网站拦截
  porn: 'https://raw.githubusercontent.com/Sinfonietta/hostfiles/master/pornography-hosts',
  // 社交插件拦截
  social: 'https://raw.githubusercontent.com/Sinfonietta/hostfiles/master/social-hosts',
};

// 规则缓存
let ruleCache = {
  domains: new Set(),
  keywords: new Set(),
  regexes: [],
  lastUpdate: null,
};

/**
 * 解析 EasyList 规则行
 */
function parseRule(line) {
  line = line.trim();
  
  // 跳过注释和空行
  if (!line || line.startsWith('!') || line.startsWith('[')) {
    return null;
  }
  
  const rule = {
    type: null,
    pattern: null,
    options: {},
  };
  
  // 解析选项（$后面的内容）
  const optionsMatch = line.match(/\$([^$]+)$/);
  if (optionsMatch) {
    const optionsStr = optionsMatch[1];
    line = line.replace(/\$[^$]+$/, '');
    
    // 解析选项
    optionsStr.split(',').forEach(opt => {
      const [key, value] = opt.split('=');
      rule.options[key] = value || true;
    });
  }
  
  // 域名过滤规则 ||example.com^
  if (line.startsWith('||')) {
    rule.type = 'domain';
    rule.pattern = line.slice(2).replace(/\^$/, '');
  }
  // 域名过滤规则 |http://
  else if (line.startsWith('|http')) {
    rule.type = 'url';
    rule.pattern = line.replace(/^\|+/, '').replace(/\|+$/, '');
  }
  // 通配符规则 *keyword*
  else if (line.includes('*') || line.includes('?')) {
    rule.type = 'wildcard';
    rule.pattern = line;
  }
  // 正则规则 /regex/
  else if (line.startsWith('/') && line.endsWith('/')) {
    rule.type = 'regex';
    rule.pattern = line.slice(1, -1);
  }
  // 普通关键词
  else if (line.length > 3) {
    rule.type = 'keyword';
    rule.pattern = line;
  }
  
  return rule.pattern ? rule : null;
}

/**
 * 将通配符转换为正则表达式
 */
function wildcardToRegex(pattern) {
  // 转义特殊字符
  let regex = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  
  return regex;
}

/**
 * 过滤适用于 Telegram 的规则
 */
function filterTelegramRules(rules) {
  const telegramRules = {
    domains: new Set(),
    keywords: new Set(),
    regexes: [],
  };
  
  // 广告相关关键词（用于权重计算）
  const adKeywords = [
    'ad', 'ads', 'advert', 'banner', 'pop', 'popup', 'click',
    'tracking', 'tracker', 'analytics', 'stat', 'pixel',
    'sponsored', 'promoted', 'affiliate', 'referral',
    // 中文广告关键词
    '可夜', '夜欲', '夜爱', '夜色', '夜趣', '夜约', '夜聊', '夜伴',
    '约炮', '约啪', '约妹', '约单', '约爱', '约会', '约聊',
    '兼职', '赚钱', '刷单', '返利', '投资', '理财', '贷款',
    '棋牌', '博彩', '彩票', '赌', '彩', '时时彩', '六合彩',
    '色情', 'av', 'porn', '成人', '裸聊', '裸', '约', '妹',
    '加微信', '加qq', '加群', '进群', '扫码', '二维码',
    '招嫖', '嫖娼', '包夜', '上门服务', '服务', '特殊服务',
    '一夜情', 'ons', 'yp', '援交', '包养', '金主', ' daddy',
  ];
  
  for (const rule of rules) {
    if (!rule || !rule.pattern) continue;
    
    const patternLower = rule.pattern.toLowerCase();
    
    // 排除不适合的规则
    if (rule.options.script || rule.options.stylesheet) continue;
    if (rule.options.third_party === false) continue;
    
    switch (rule.type) {
      case 'domain':
        // 收集广告域名
        if (adKeywords.some(kw => patternLower.includes(kw))) {
          telegramRules.domains.add(rule.pattern);
        }
        // 短域名通常是广告
        if (rule.pattern.length < 15 && rule.pattern.includes('.')) {
          telegramRules.domains.add(rule.pattern);
        }
        // 包含数字和字母组合的短域名
        if (/[a-z0-9]{5,10}\.(com|cn|net|org|xyz|top|club)/.test(rule.pattern)) {
          telegramRules.domains.add(rule.pattern);
        }
        break;
        
      case 'keyword':
        // 过滤出与广告相关的关键词
        if (adKeywords.some(kw => patternLower.includes(kw))) {
          if (rule.pattern.length > 2 && rule.pattern.length < 50) {
            telegramRules.keywords.add(rule.pattern);
          }
        }
        // 包含数字的短字符串可能是广告代码
        if (/\d{4,}/.test(rule.pattern) && rule.pattern.length < 30) {
          telegramRules.keywords.add(rule.pattern);
        }
        // 中文广告特征：包含"可、约、夜、妹"等字的短词
        if (/[可约夜妹啪裸聊赌彩].{0,3}/.test(rule.pattern) && rule.pattern.length < 10) {
          telegramRules.keywords.add(rule.pattern);
        }
        break;
        
      case 'regex':
        // 验证正则是否有效
        try {
          new RegExp(rule.pattern);
          // 只保留与内容匹配相关的正则
          if (rule.pattern.length < 200) {
            telegramRules.regexes.push(rule.pattern);
          }
        } catch (e) {
          // 忽略无效正则
        }
        break;
        
      case 'wildcard':
        // 转换通配符为正则
        try {
          const regex = wildcardToRegex(rule.pattern);
          if (regex.length < 200) {
            telegramRules.regexes.push(regex);
          }
        } catch (e) {
          // 忽略
        }
        break;
    }
  }
  
  return telegramRules;
}

/**
 * 加载 EasyList 规则
 */
export async function loadEasyListRules(forceRefresh = false) {
  // 检查缓存（24小时内不重复加载）
  if (!forceRefresh && ruleCache.lastUpdate) {
    const hoursSinceUpdate = (Date.now() - ruleCache.lastUpdate) / (1000 * 60 * 60);
    if (hoursSinceUpdate < 24) {
      return ruleCache;
    }
  }
  
  const allRules = [];
  
  // 并行加载多个规则源
  const loadPromises = Object.entries(EASYLIST_SOURCES).map(async ([name, url]) => {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Telegram Spam Bot)',
        },
      });
      
      if (!response.ok) {
        console.error(`Failed to load ${name}: ${response.status}`);
        return [];
      }
      
      const text = await response.text();
      const lines = text.split('\n');
      
      console.log(`Loaded ${name}: ${lines.length} lines`);
      return lines;
    } catch (error) {
      console.error(`Error loading ${name}:`, error);
      return [];
    }
  });
  
  const results = await Promise.all(loadPromises);
  
  // 解析所有规则
  for (const lines of results) {
    for (const line of lines) {
      const rule = parseRule(line);
      if (rule) {
        allRules.push(rule);
      }
    }
  }
  
  console.log(`Parsed ${allRules.length} rules from EasyList`);
  
  // 过滤适用于 Telegram 的规则
  const telegramRules = filterTelegramRules(allRules);
  
  console.log(`Filtered for Telegram: ${telegramRules.domains.size} domains, ${telegramRules.keywords.size} keywords, ${telegramRules.regexes.length} regexes`);
  
  // 更新缓存
  ruleCache = {
    domains: telegramRules.domains,
    keywords: telegramRules.keywords,
    regexes: telegramRules.regexes.slice(0, 100), // 限制正则数量
    lastUpdate: Date.now(),
  };
  
  return ruleCache;
}

/**
 * 使用 EasyList 规则检测文本
 */
export function checkEasyList(text, rules) {
  if (!text) return { isMatch: false, matches: [] };
  
  const lowerText = text.toLowerCase();
  const matches = [];
  
  // 检查域名
  for (const domain of rules.domains) {
    if (lowerText.includes(domain.toLowerCase())) {
      matches.push({ type: 'domain', pattern: domain });
    }
  }
  
  // 检查关键词
  for (const keyword of rules.keywords) {
    if (lowerText.includes(keyword.toLowerCase())) {
      matches.push({ type: 'keyword', pattern: keyword });
    }
  }
  
    // 检查 EasyList 正则
    for (const regexStr of rules.regexes) {
      try {
        const regex = new RegExp(regexStr, 'i');
        if (regex.test(text)) {
          matches.push({ type: 'regex', pattern: regexStr.substring(0, 50) });
        }
      } catch (e) {
        // 忽略无效正则
      }
    }
    
    // 额外中文广告正则检测
    const chineseAdPatterns = [
      // 约炮/约爱相关
      /约[炮啪爱妹聊]?[加群微信qq]?/gi,
      // 可夜/夜约相关
      /可[夜约爱啪]/gi,
      // 兼职赚钱
      /兼职[刷单]?[赚钱]?/gi,
      // 投资博彩
      /投资[理财]?[赚钱]?/gi,
      // 裸聊相关
      /裸[聊视]?/gi,
      // 上门服务
      /上门[服务]?/gi,
      // 二维码/扫码
      /[扫码加]?[微信qq群]?/gi,
      // 特殊服务
      /特殊[服务]?/gi,
    ];
    
    for (const pattern of chineseAdPatterns) {
      if (pattern.test(text)) {
        matches.push({ type: 'chinese_ad', pattern: pattern.source });
      }
    }
  
  return {
    isMatch: matches.length > 0,
    matches: matches.slice(0, 10), // 最多返回10个匹配
    count: matches.length,
  };
}

/**
 * 获取规则统计
 */
export function getEasyListStats() {
  return {
    domains: ruleCache.domains.size,
    keywords: ruleCache.keywords.size,
    regexes: ruleCache.regexes.length,
    lastUpdate: ruleCache.lastUpdate,
  };
}

/**
 * 清除缓存（用于测试）
 */
export function clearEasyListCache() {
  ruleCache = {
    domains: new Set(),
    keywords: new Set(),
    regexes: [],
    lastUpdate: null,
  };
}
