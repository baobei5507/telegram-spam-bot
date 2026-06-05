-- 初始化数据库表

-- 违规记录表
CREATE TABLE IF NOT EXISTS violations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    chat_id INTEGER NOT NULL,
    message_text TEXT,
    violation_type TEXT,
    risk_score INTEGER,
    matched_rules TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 用户统计表
CREATE TABLE IF NOT EXISTS user_stats (
    user_id INTEGER PRIMARY KEY,
    violation_count INTEGER DEFAULT 0,
    first_violation DATETIME,
    last_violation DATETIME,
    total_muted_minutes INTEGER DEFAULT 0
);

-- 群组设置表
CREATE TABLE IF NOT EXISTS chat_settings (
    chat_id INTEGER PRIMARY KEY,
    is_enabled INTEGER DEFAULT 1,
    mute_duration INTEGER DEFAULT 60,
    delete_message INTEGER DEFAULT 1,
    notify_group INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 创建索引以提高查询性能
CREATE INDEX IF NOT EXISTS idx_violations_user_id ON violations(user_id);
CREATE INDEX IF NOT EXISTS idx_violations_chat_id ON violations(chat_id);
CREATE INDEX IF NOT EXISTS idx_violations_created_at ON violations(created_at);
