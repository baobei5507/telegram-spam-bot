/**
 * Telegram Bot API 封装
 */

// 转义 MarkdownV2 特殊字符
export function escapeMarkdownV2(text) {
  if (!text) return '';
  return text.replace(/([_\*\[\]\(\)~`>#+\-=|{}.!])/g, '\\$1');
}

// 转义 Markdown (旧版) 特殊字符
export function escapeMarkdown(text) {
  if (!text) return '';
  // 只转义最可能导致问题的字符
  return text.replace(/([_\*\[\]\(\)`])/g, '\\$1');
}

export class TelegramAPI {
  constructor(token) {
    this.token = token;
    this.baseUrl = `https://api.telegram.org/bot${token}`;
  }

  // 发送请求
  async request(method, params = {}) {
    const url = `${this.baseUrl}/${method}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });

    const data = await response.json();
    if (!data.ok) {
      console.error(`Telegram API Error: ${data.description}`);
      throw new Error(data.description);
    }
    return data.result;
  }

  // 删除消息
  async deleteMessage(chatId, messageId) {
    return this.request('deleteMessage', {
      chat_id: chatId,
      message_id: messageId,
    });
  }

  // 批量删除消息
  async deleteMessages(chatId, messageIds) {
    if (!messageIds || messageIds.length === 0) return;
    return this.request('deleteMessages', {
      chat_id: chatId,
      message_ids: messageIds,
    });
  }

  // 封禁用户（从群组移除）
  async banChatMember(chatId, userId) {
    return this.request('banChatMember', {
      chat_id: chatId,
      user_id: userId,
    });
  }

  // 限制用户（禁言）
  async restrictChatMember(chatId, userId, permissions, untilDate) {
    return this.request('restrictChatMember', {
      chat_id: chatId,
      user_id: userId,
      permissions: permissions,
      until_date: untilDate,
    });
  }

  // 发送消息
  async sendMessage(chatId, text, options = {}) {
    return this.request('sendMessage', {
      chat_id: chatId,
      text: text,
      parse_mode: options.parse_mode || 'Markdown',
      disable_notification: options.disable_notification || true,
      ...options,
    });
  }

  // 发送消息并在指定时间后自动删除
  async sendMessageAndDelete(chatId, text, deleteAfterSeconds = 2, options = {}) {
    const message = await this.sendMessage(chatId, text, options);
    
    // 延迟删除消息
    if (deleteAfterSeconds > 0 && message && message.message_id) {
      setTimeout(async () => {
        try {
          await this.deleteMessage(chatId, message.message_id);
        } catch (e) {
          // 忽略删除失败（可能消息已被删除或权限不足）
        }
      }, deleteAfterSeconds * 1000);
    }
    
    return message;
  }

  // 设置 Webhook
  async setWebhook(url) {
    return this.request('setWebhook', {
      url: url,
      allowed_updates: ['message', 'callback_query'],
    });
  }

  // 删除 Webhook
  async deleteWebhook() {
    return this.request('deleteWebhook', {
      drop_pending_updates: true,
    });
  }

  // 获取机器人信息
  async getMe() {
    return this.request('getMe');
  }

  // 获取群组成员信息
  async getChatMember(chatId, userId) {
    return this.request('getChatMember', {
      chat_id: chatId,
      user_id: userId,
    });
  }

  // 获取群组管理员列表
  async getChatAdministrators(chatId) {
    return this.request('getChatAdministrators', {
      chat_id: chatId,
    });
  }

  // 设置命令
  async setMyCommands(commands, scope = null) {
    const params = { commands };
    if (scope) {
      params.scope = scope;
    }
    return this.request('setMyCommands', params);
  }
  
  // 编辑消息
  async editMessageText(chatId, messageId, text, options = {}) {
    return this.request('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: text,
      parse_mode: options.parse_mode || 'Markdown',
      ...options,
    });
  }
  
  // 回答回调查询
  async answerCallbackQuery(callbackQueryId, text = null, showAlert = false) {
    const params = { callback_query_id: callbackQueryId };
    if (text) params.text = text;
    if (showAlert) params.show_alert = true;
    return this.request('answerCallbackQuery', params);
  }
}

// 默认权限 - 完全限制
export const RESTRICTED_PERMISSIONS = {
  can_send_messages: false,
  can_send_media_messages: false,
  can_send_polls: false,
  can_send_other_messages: false,
  can_add_web_page_previews: false,
  can_change_info: false,
  can_invite_users: false,
  can_pin_messages: false,
};

// 完全权限
export const FULL_PERMISSIONS = {
  can_send_messages: true,
  can_send_media_messages: true,
  can_send_polls: true,
  can_send_other_messages: true,
  can_add_web_page_previews: true,
  can_change_info: true,
  can_invite_users: true,
  can_pin_messages: true,
};

// 内联键盘构建器
export class InlineKeyboard {
  constructor() {
    this.inline_keyboard = [];
  }
  
  row(...buttons) {
    this.inline_keyboard.push(buttons);
    return this;
  }
  
  button(text, callbackData) {
    return { text, callback_data: callbackData };
  }
  
  urlButton(text, url) {
    return { text, url };
  }
  
  toJSON() {
    return JSON.stringify({ inline_keyboard: this.inline_keyboard });
  }
}
