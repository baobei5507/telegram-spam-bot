/**
 * 广告检测模块
 */
import { SPAM_RULES, SPAM_THRESHOLD, WHITELIST_CONFIG } from './config.js';
import { loadEasyListRules, checkEasyList } from './easyListLoader.js';

export class SpamDetector {
  constructor() {
    this.rules = SPAM_RULES;
    this.threshold = SPAM_THRESHOLD;
    this.easyListRules = null;
    this.easyListWeight = 20; // EasyList 匹配的权重
    this.customRules = []; // 自定义规则
    this.db = null; // 数据库实例
    this.whitelistChannels = new Set(WHITELIST_CONFIG.channels.map(c => c.toLowerCase()));
    this.whitelistChatIds = new Set(WHITELIST_CONFIG.chatIds);
  }
  
  /**
   * 设置数据库实例
   */
  setDatabase(db) {
    this.db = db;
  }
  
  /**
   * 初始化 EasyList 规则
   */
  async initEasyList() {
    try {
      this.easyListRules = await loadEasyListRules();
      console.log('EasyList rules loaded successfully');
    } catch (error) {
      console.error('Failed to load EasyList rules:', error);
      this.easyListRules = { domains: new Set(), keywords: new Set(), regexes: [] };
    }
  }
  
  /**
   * 加载自定义规则
   */
  async loadCustomRules() {
    if (!this.db) return;
    
    try {
      this.customRules = await this.db.getCustomRules();
      console.log(`Loaded ${this.customRules.length} custom rules`);
    } catch (error) {
      console.error('Failed to load custom rules:', error);
      this.customRules = [];
    }
  }

  /**
   * 检查文本是否来自白名单频道
   */
  isWhitelisted(text) {
    if (!text) return false;
    const lowerText = text.toLowerCase();
    
    // 检查是否包含白名单频道链接
    for (const channel of this.whitelistChannels) {
      // 匹配 t.me/channel 或 @channel 格式
      if (lowerText.includes(`t.me/${channel}`) || lowerText.includes(`@${channel}`)) {
        return true;
      }
    }
    return false;
  }

  async analyzeMessage(text, userId = null) {
    if (!text) {
      return {
        is_spam: false,
        score: 0,
        matched_rules: [],
        details: {}
      };
    }

    // 检查用户白名单 - 如果用户在白名单中，直接返回正常
    if (userId && this.db) {
      const isUserWhitelisted = await this.db.isWhitelisted(userId);
      if (isUserWhitelisted) {
        return {
          is_spam: false,
          score: 0,
          matched_rules: [],
          details: { user_whitelist: true },
          whitelisted: true
        };
      }
    }

    // 检查白名单 - 如果是白名单频道的消息，直接返回正常
    if (this.isWhitelisted(text)) {
      return {
        is_spam: false,
        score: 0,
        matched_rules: [],
        details: { whitelist: true },
        whitelisted: true
      };
    }

    // 预处理：将 @用户名 替换为占位符，避免正常提及被识别为广告
    // 保留 @ 后面跟 5-32 个字符的普通用户名（Telegram用户名规则）
    const processedText = text.replace(/@[a-zA-Z0-9_]{5,32}/g, '[MENTION]');
    const lowerText = processedText.toLowerCase();
    let totalScore = 0;
    const matchedRules = [];
    const details = {};

    // 检查内置规则
    for (const [ruleName, ruleConfig] of Object.entries(this.rules)) {
      const result = this.checkRule(lowerText, ruleName, ruleConfig);
      if (result.score > 0) {
        totalScore += result.score;
        matchedRules.push(ruleName);
        details[ruleName] = result.details;
      }
    }
    
    // 检查 EasyList 规则
    if (this.easyListRules) {
      const easyListResult = checkEasyList(text, this.easyListRules);
      if (easyListResult.isMatch) {
        // 根据匹配数量计算分数
        const easyListScore = Math.min(this.easyListWeight * easyListResult.count, 50);
        totalScore += easyListScore;
        matchedRules.push('EasyList');
        details['EasyList'] = {
          score: easyListScore,
          matches: easyListResult.matches,
          count: easyListResult.count
        };
      }
    }
    
    // 检查自定义规则（管理员手动标记的规则）
    if (this.customRules && this.customRules.length > 0) {
      const customMatches = [];
      let customScore = 0;
      
      for (const rule of this.customRules) {
        let isMatch = false;
        
        if (rule.rule_type === 'keyword') {
          // 关键词匹配
          if (lowerText.includes(rule.pattern.toLowerCase())) {
            isMatch = true;
          }
        } else if (rule.rule_type === 'regex') {
          // 正则匹配
          try {
            const regex = new RegExp(rule.pattern, 'i');
            if (regex.test(text)) {
              isMatch = true;
            }
          } catch (e) {
            // 忽略无效正则
          }
        } else if (rule.rule_type === 'exact') {
          // 精确匹配
          if (text === rule.pattern) {
            isMatch = true;
          }
        }
        
        if (isMatch) {
          customScore += rule.weight || 30;
          customMatches.push({
            id: rule.id,
            pattern: rule.pattern,
            description: rule.description,
            weight: rule.weight || 30
          });
          
          // 更新规则使用次数
          if (this.db) {
            this.db.incrementRuleUse(rule.id);
          }
        }
      }
      
      if (customMatches.length > 0) {
        totalScore += customScore;
        matchedRules.push('CustomRules');
        details['CustomRules'] = {
          score: customScore,
          matches: customMatches,
          count: customMatches.length
        };
      }
    }

    return {
      is_spam: totalScore >= this.threshold,
      score: totalScore,
      matched_rules: matchedRules,
      details: details
    };
  }

  checkRule(text, ruleName, ruleConfig) {
    const keywords = ruleConfig.keywords || [];
    const regexPatterns = ruleConfig.regex_patterns || [];
    const minCount = ruleConfig.min_count || 1;
    const weight = ruleConfig.weight || 10;

    const matchedKeywords = [];
    const matchedPatterns = [];

    // 检查关键词
    if (keywords.length > 0) {
      for (const keyword of keywords) {
        if (text.includes(keyword.toLowerCase())) {
          matchedKeywords.push(keyword);
        }
      }
    }

    // 检查正则表达式
    if (regexPatterns.length > 0) {
      for (const pattern of regexPatterns) {
        try {
          const regex = new RegExp(pattern, 'gi');
          const matches = text.match(regex);
          if (matches) {
            matchedPatterns.push(...matches.slice(0, 3));
          }
        } catch (e) {
          // 忽略正则错误
        }
      }
    }

    const totalMatches = matchedKeywords.length + matchedPatterns.length;

    if (totalMatches >= minCount) {
      const score = Math.floor(weight * (1 + (totalMatches - minCount) * 0.5));
      return {
        score: score,
        details: {
          keywords: matchedKeywords,
          patterns: matchedPatterns.slice(0, 3),
          count: totalMatches
        }
      };
    }

    return { score: 0, details: {} };
  }
}

export async function isSpam(text, userId = null) {
  const detector = new SpamDetector();
  const result = await detector.analyzeMessage(text, userId);
  return result.is_spam;
}

export async function analyze(text, userId = null) {
  const detector = new SpamDetector();
  return await detector.analyzeMessage(text, userId);
}
