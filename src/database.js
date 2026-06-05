/**
 * D1 数据库操作模块
 */

export class SpamBotDatabase {
  constructor(db) {
    this.db = db;
  }

  // 初始化数据库表
  async initTables() {
    try {
      // 违规记录表
      await this.db.prepare(`
        CREATE TABLE IF NOT EXISTS violations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          chat_id INTEGER NOT NULL,
          message_text TEXT,
          violation_type TEXT,
          risk_score INTEGER,
          matched_rules TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `).run();

      // 用户统计表
      await this.db.prepare(`
        CREATE TABLE IF NOT EXISTS user_stats (
          user_id INTEGER PRIMARY KEY,
          violation_count INTEGER DEFAULT 0,
          first_violation DATETIME,
          last_violation DATETIME,
          total_muted_minutes INTEGER DEFAULT 0
        )
      `).run();

      // 群组设置表
      await this.db.prepare(`
        CREATE TABLE IF NOT EXISTS chat_settings (
          chat_id INTEGER PRIMARY KEY,
          is_enabled INTEGER DEFAULT 1,
          mute_duration INTEGER DEFAULT 60,
          delete_message INTEGER DEFAULT 1,
          notify_group INTEGER DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `).run();
      
      // 自定义规则表（管理员手动标记的广告规则）
      await this.db.prepare(`
        CREATE TABLE IF NOT EXISTS custom_rules (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          rule_type TEXT NOT NULL,
          pattern TEXT NOT NULL,
          weight INTEGER DEFAULT 100,
          description TEXT,
          created_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          use_count INTEGER DEFAULT 0
        )
      `).run();
      
      // 待确认消息表（疑似广告等待管理员审核）
      await this.db.prepare(`
        CREATE TABLE IF NOT EXISTS pending_confirmations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          message_id INTEGER NOT NULL,
          chat_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          message_text TEXT,
          risk_score INTEGER,
          matched_rules TEXT,
          admin_message_id INTEGER,
          status TEXT DEFAULT 'pending',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          resolved_at DATETIME
        )
      `).run();

      // 消息追踪表（记录用户消息ID，用于批量删除）
      await this.db.prepare(`
        CREATE TABLE IF NOT EXISTS message_tracking (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          message_id INTEGER NOT NULL,
          chat_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `).run();

      // 为消息追踪表创建索引，加速按用户查询
      try {
        await this.db.prepare(`
          CREATE INDEX IF NOT EXISTS idx_msg_tracking_user_chat 
          ON message_tracking(chat_id, user_id, created_at DESC)
        `).run();
      } catch (e) {
        // 索引可能已存在
      }

      // 白名单用户表
      await this.db.prepare(`
        CREATE TABLE IF NOT EXISTS user_whitelist (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER UNIQUE NOT NULL,
          username TEXT,
          reason TEXT,
          created_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `).run();
    } catch (error) {
      console.error('Database init error:', error);
      // 忽略已存在的表错误
    }
  }
  
  // 添加待确认消息
  async addPendingConfirmation(messageId, chatId, userId, messageText, riskScore, matchedRules, adminMessageId) {
    try {
      await this.db.prepare(`
        INSERT INTO pending_confirmations 
        (message_id, chat_id, user_id, message_text, risk_score, matched_rules, admin_message_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        messageId,
        chatId,
        userId,
        messageText?.substring(0, 500) || '',
        riskScore,
        JSON.stringify(matchedRules),
        adminMessageId,
        new Date().toISOString()
      ).run();
      return true;
    } catch (error) {
      console.error('Add pending confirmation error:', error);
      return false;
    }
  }
  
  // 获取待确认消息
  async getPendingConfirmation(id) {
    try {
      const result = await this.db.prepare(`
        SELECT * FROM pending_confirmations WHERE id = ?
      `).bind(id).first();
      return result;
    } catch (error) {
      console.error('Get pending confirmation error:', error);
      return null;
    }
  }
  
  // 更新确认状态
  async updateConfirmationStatus(id, status) {
    try {
      await this.db.prepare(`
        UPDATE pending_confirmations 
        SET status = ?, resolved_at = ?
        WHERE id = ?
      `).bind(status, new Date().toISOString(), id).run();
      return true;
    } catch (error) {
      console.error('Update confirmation status error:', error);
      return false;
    }
  }
  
  // 通过消息ID和聊天ID获取待确认记录
  async getPendingConfirmationByMessage(messageId, chatId) {
    try {
      const result = await this.db.prepare(`
        SELECT * FROM pending_confirmations 
        WHERE message_id = ? AND chat_id = ?
        ORDER BY created_at DESC
        LIMIT 1
      `).bind(messageId, chatId).first();
      return result;
    } catch (error) {
      console.error('Get pending confirmation by message error:', error);
      return null;
    }
  }
  
  // 清理过期的待确认消息
  async cleanupExpiredConfirmations(minutes) {
    try {
      const cutoff = new Date();
      cutoff.setMinutes(cutoff.getMinutes() - minutes);
      
      await this.db.prepare(`
        DELETE FROM pending_confirmations 
        WHERE status = 'pending' AND created_at < ?
      `).bind(cutoff.toISOString()).run();
    } catch (error) {
      console.error('Cleanup expired confirmations error:', error);
    }
  }
  
  // 添加自定义规则
  async addCustomRule(ruleType, pattern, weight, description, createdBy) {
    try {
      await this.db.prepare(`
        INSERT INTO custom_rules (rule_type, pattern, weight, description, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(
        ruleType,
        pattern,
        weight,
        description,
        createdBy,
        new Date().toISOString()
      ).run();
      return true;
    } catch (error) {
      console.error('Add custom rule error:', error);
      return false;
    }
  }
  
  // 获取所有自定义规则
  async getCustomRules() {
    try {
      const result = await this.db.prepare(`
        SELECT * FROM custom_rules ORDER BY created_at DESC
      `).all();
      return result.results || [];
    } catch (error) {
      console.error('Get custom rules error:', error);
      return [];
    }
  }
  
  // 删除自定义规则
  async deleteCustomRule(ruleId) {
    try {
      await this.db.prepare(`
        DELETE FROM custom_rules WHERE id = ?
      `).bind(ruleId).run();
      return true;
    } catch (error) {
      console.error('Delete custom rule error:', error);
      return false;
    }
  }
  
  // ==================== 管理后台 API ====================
  
  // 获取管理后台统计数据
  async getAdminStats() {
    try {
      // 总违规数
      const totalResult = await this.db.prepare(`
        SELECT COUNT(*) as count FROM violations
      `).first();
      
      // 唯一用户数
      const usersResult = await this.db.prepare(`
        SELECT COUNT(DISTINCT user_id) as count FROM violations
      `).first();
      
      // 自定义规则数
      const rulesResult = await this.db.prepare(`
        SELECT COUNT(*) as count FROM custom_rules
      `).first();
      
      // 今日违规数
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayResult = await this.db.prepare(`
        SELECT COUNT(*) as count FROM violations WHERE created_at >= ?
      `).bind(today.toISOString()).first();
      
      return {
        totalViolations: totalResult?.count || 0,
        uniqueUsers: usersResult?.count || 0,
        totalRules: rulesResult?.count || 0,
        todayViolations: todayResult?.count || 0
      };
    } catch (error) {
      console.error('Get admin stats error:', error);
      return {
        totalViolations: 0,
        uniqueUsers: 0,
        totalRules: 0,
        todayViolations: 0
      };
    }
  }
  
  // 获取最近违规记录
  async getRecentViolations(limit = 50) {
    try {
      const result = await this.db.prepare(`
        SELECT * FROM violations 
        ORDER BY created_at DESC 
        LIMIT ?
      `).bind(limit).all();
      return result.results || [];
    } catch (error) {
      console.error('Get recent violations error:', error);
      return [];
    }
  }
  
  // 更新规则使用次数
  async incrementRuleUse(ruleId) {
    try {
      await this.db.prepare(`
        UPDATE custom_rules SET use_count = use_count + 1 WHERE id = ?
      `).bind(ruleId).run();
    } catch (error) {
      console.error('Increment rule use error:', error);
    }
  }

  // 记录违规
  async logViolation(userId, chatId, messageText, violationType, riskScore, matchedRules) {
    const now = new Date().toISOString();
    
    // 插入违规记录
    await this.db.prepare(`
      INSERT INTO violations (user_id, chat_id, message_text, violation_type, risk_score, matched_rules, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(
      userId,
      chatId,
      messageText?.substring(0, 500) || '',
      violationType,
      riskScore,
      JSON.stringify(matchedRules),
      now
    ).run();

    // 更新用户统计
    const existing = await this.db.prepare(
      'SELECT * FROM user_stats WHERE user_id = ?'
    ).bind(userId).first();

    if (existing) {
      await this.db.prepare(`
        UPDATE user_stats 
        SET violation_count = violation_count + 1, last_violation = ?
        WHERE user_id = ?
      `).bind(now, userId).run();
    } else {
      await this.db.prepare(`
        INSERT INTO user_stats (user_id, violation_count, first_violation, last_violation)
        VALUES (?, 1, ?, ?)
      `).bind(userId, now, now).run();
    }
  }

  // 获取群组统计
  async getChatStats(chatId, days = 7) {
    const since = new Date();
    since.setDate(since.getDate() - days);
    const sinceStr = since.toISOString();

    // 违规次数
    const violationResult = await this.db.prepare(`
      SELECT COUNT(*) as count FROM violations 
      WHERE chat_id = ? AND created_at > ?
    `).bind(chatId, sinceStr).first();

    // 违规用户数
    const userResult = await this.db.prepare(`
      SELECT COUNT(DISTINCT user_id) as count FROM violations 
      WHERE chat_id = ? AND created_at > ?
    `).bind(chatId, sinceStr).first();

    // 平均风险分数
    const scoreResult = await this.db.prepare(`
      SELECT AVG(risk_score) as avg FROM violations 
      WHERE chat_id = ? AND created_at > ?
    `).bind(chatId, sinceStr).first();

    return {
      violation_count: violationResult?.count || 0,
      user_count: userResult?.count || 0,
      avg_risk_score: Math.round((scoreResult?.avg || 0) * 10) / 10
    };
  }

  // 获取用户违规记录
  async getUserViolations(userId, days = 30) {
    const since = new Date();
    since.setDate(since.getDate() - days);
    
    const result = await this.db.prepare(`
      SELECT * FROM violations 
      WHERE user_id = ? AND created_at > ?
      ORDER BY created_at DESC
    `).bind(userId, since.toISOString()).all();

    return result.results || [];
  }

  // ==================== 消息追踪 ====================

  // 记录消息（用于后续批量删除）
  async trackMessage(messageId, chatId, userId) {
    try {
      await this.db.prepare(`
        INSERT INTO message_tracking (message_id, chat_id, user_id, created_at)
        VALUES (?, ?, ?, ?)
      `).bind(messageId, chatId, userId, new Date().toISOString()).run();
      return true;
    } catch (error) {
      console.error('Track message error:', error);
      return false;
    }
  }

  // 获取用户在某群组的最近消息ID（用于批量删除）
  async getUserRecentMessageIds(chatId, userId, limit = 100) {
    try {
      const result = await this.db.prepare(`
        SELECT message_id FROM message_tracking 
        WHERE chat_id = ? AND user_id = ?
        ORDER BY created_at DESC
        LIMIT ?
      `).bind(chatId, userId, limit).all();
      return (result.results || []).map(r => r.message_id);
    } catch (error) {
      console.error('Get user message IDs error:', error);
      return [];
    }
  }

  // 清理用户在某群组的消息追踪记录
  async cleanUserMessageTracking(chatId, userId) {
    try {
      await this.db.prepare(`
        DELETE FROM message_tracking 
        WHERE chat_id = ? AND user_id = ?
      `).bind(chatId, userId).run();
      return true;
    } catch (error) {
      console.error('Clean user message tracking error:', error);
      return false;
    }
  }

      // 清理过期的消息追踪记录（保留最近7天）
  async cleanupOldMessageTracking(days = 7) {
    try {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      await this.db.prepare(`
        DELETE FROM message_tracking 
        WHERE created_at < ?
      `).bind(cutoff.toISOString()).run();
    } catch (error) {
      console.error('Cleanup old message tracking error:', error);
    }
  }

  // ==================== 白名单管理 ====================

  // 初始化白名单表
  async initWhitelistTable() {
    try {
      await this.db.prepare(`
        CREATE TABLE IF NOT EXISTS user_whitelist (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER UNIQUE NOT NULL,
          username TEXT,
          reason TEXT,
          created_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `).run();
      return true;
    } catch (error) {
      console.error('Init whitelist table error:', error);
      return false;
    }
  }

  // 添加用户到白名单
  async addToWhitelist(userId, username, reason, createdBy) {
    try {
      await this.db.prepare(`
        INSERT OR REPLACE INTO user_whitelist (user_id, username, reason, created_by, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).bind(userId, username || '', reason || '', createdBy, new Date().toISOString()).run();
      return true;
    } catch (error) {
      console.error('Add to whitelist error:', error);
      return false;
    }
  }

  // 从白名单移除用户
  async removeFromWhitelist(userId) {
    try {
      await this.db.prepare(`
        DELETE FROM user_whitelist WHERE user_id = ?
      `).bind(userId).run();
      return true;
    } catch (error) {
      console.error('Remove from whitelist error:', error);
      return false;
    }
  }

  // 获取所有白名单用户
  async getWhitelist(limit = 100) {
    try {
      const result = await this.db.prepare(`
        SELECT * FROM user_whitelist 
        ORDER BY created_at DESC
        LIMIT ?
      `).bind(limit).all();
      return result.results || [];
    } catch (error) {
      console.error('Get whitelist error:', error);
      return [];
    }
  }

  // 检查用户是否在白名单中
  async isWhitelisted(userId) {
    try {
      const result = await this.db.prepare(`
        SELECT * FROM user_whitelist WHERE user_id = ?
      `).bind(userId).first();
      return !!result;
    } catch (error) {
      console.error('Check whitelist error:', error);
      return false;
    }
  }

  // 获取白名单统计
  async getWhitelistStats() {
    try {
      const result = await this.db.prepare(`
        SELECT COUNT(*) as count FROM user_whitelist
      `).first();
      return result?.count || 0;
    } catch (error) {
      console.error('Get whitelist stats error:', error);
      return 0;
    }
  }
}
