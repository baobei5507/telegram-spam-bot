/**
 * Telegram 广告拦截机器人 - Cloudflare Workers 版本
 */
import { SpamDetector } from './spamDetector.js';
import { SpamBotDatabase } from './database.js';
import { TelegramAPI, RESTRICTED_PERMISSIONS, FULL_PERMISSIONS, escapeMarkdown } from './telegram.js';
import { SPAM_CONFIG, SPAM_THRESHOLD, SUSPECT_THRESHOLD, ADMIN_CONFIRM_CONFIG, WHITELIST_CONFIG } from './config.js';
import { InlineKeyboard } from './telegram.js';

// 路飞风格的海贼王趣味回复语录
const LUFFY_QUOTES = [
  // 橡胶橡胶系列
  `橡胶橡胶... 四档！⚡ 猿王枪！🐵👊 广告给我消失吧！`,
  `橡胶橡胶... 火箭炮！🚀 把广告打飞到新世界去吧！`,
  `橡胶橡胶... 鞭！👋 啪！广告被抽飞了~`,
  `橡胶橡胶... 气球！🎈 把广告弹弹弹走！`,
  `橡胶橡胶... 巨人手枪！👊💨 广告，吃我一拳！`,
  
  // 经典台词系列
  `我是要成为海贼王的男人！🏴‍☠️ 而你... 是要被禁言的人！`,
  `海贼王，我当定了！🔥 广告，你完了！`,
  `哈？广告？别小看我的梦想啊！⚡（一记飞踢）`,
  `真是的... 不要擅自闯进别人的海域啊！🌊`,
  `我绝对不会放弃！也不会放过任何一个广告！💪`,
  
  // 霸气系列
  `霸王色霸气... 全开！👑 区区广告，给我趴下！`,
  `见闻色霸气早就看穿你了！👁️ 别想发广告！`,
  `武装色硬化！⚫ 这一拳，广告扛不住！`,
  
  // 吃货系列
  ` meat！meat！🍖 等等... 这是广告不是肉！吃我一拳！`,
  `肚子饿了... 但我更讨厌广告！👊 消失吧！`,
  `给我肉的话可以考虑原谅你... 但广告不行！🚫`,
  
  // 搞笑系列
  `哟嚯嚯嚯~ 🎵 禁言禁言~~ 哟嚯嚯嚯~~ 🎤`,
  `索隆！这广告交给你了！💤（索隆在睡觉，只好亲自上）`,
  `娜美！这人要交罚款！💰 算了，直接禁言吧！`,
  `山治！给他来一发恶魔风脚！🔥（只好自己动手）`,
  `乔巴！快给他吃药！💊 哦不对，是禁言！`,
  
  // 热血系列
  `我的伙伴由我来保护！🛡️ 广告休想伤害这里！`,
  `这是船长下令！全员注意... 禁言此人！🚨`,
  `赌上性命的航行，不容广告玷污！⚓`,
  
  // 王路飞霸气宣言
  `区区四皇... 啊不，区区广告！📢 给我老实点！`,
  `太阳神尼卡形态！☀️ 广告，感受解放之鼓吧！`,
  `五档启动！🎈 心跳加速！广告给我飞！`,
  
  // 简洁有力
  `👊 拳头说话了。`,
  `🦶 脚也忍不住了。`,
  `🔥 火拳... 哦没吃果实，普通拳！`,
];

// 获取随机路飞语录
function getRandomLuffyQuote(mention) {
  const quote = LUFFY_QUOTES[Math.floor(Math.random() * LUFFY_QUOTES.length)];
  return `${mention} ${quote}`;
}

// 当前请求的 ctx
let currentCtx = null;

// 设置当前 ctx
function setCurrentCtx(ctx) {
  currentCtx = ctx;
}

// 发送自动删除的消息
async function sendAutoDeleteMessage(telegram, chatId, text, options = {}) {
  const deleteAfter = SPAM_CONFIG.auto_delete_bot_messages;
  const message = await telegram.sendMessage(chatId, text, options);
  
  if (deleteAfter > 0 && message && message.message_id) {
    const deleteTask = new Promise(resolve => {
      setTimeout(async () => {
        try {
          await telegram.deleteMessage(chatId, message.message_id);
        } catch (e) {}
        resolve();
      }, deleteAfter * 1000);
    });
    
    // 使用 ctx.waitUntil 确保任务完成
    if (currentCtx && currentCtx.waitUntil) {
      currentCtx.waitUntil(deleteTask);
    }
  }
  
  return message;
}

// 管理后台 HTML（内嵌）
const ADMIN_HTML = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>🏴‍☠️ 路飞广告拦截机器人 - 管理后台</title><meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate"><meta http-equiv="Pragma" content="no-cache"><meta http-equiv="Expires" content="0"><style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:linear-gradient(135deg,#1a1a2e 0%,#16213e 50%,#0f3460 100%);min-height:100vh;color:#fff}.container{max-width:1400px;margin:0 auto;padding:20px}header{text-align:center;padding:40px 0;border-bottom:2px solid #e94560;margin-bottom:30px}header h1{font-size:2.5em;color:#e94560;text-shadow:2px 2px 4px rgba(0,0,0,0.5)}header p{color:#94a3b8;margin-top:10px}.stats-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:20px;margin-bottom:30px}.stat-card{background:rgba(255,255,255,0.05);border-radius:15px;padding:25px;border:1px solid rgba(233,69,96,0.3);transition:transform .3s,box-shadow .3s}.stat-card:hover{transform:translateY(-5px);box-shadow:0 10px 30px rgba(233,69,96,0.2)}.stat-card h3{color:#94a3b8;font-size:.9em;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px}.stat-card .value{font-size:2.5em;font-weight:bold;color:#e94560}.stat-card .icon{font-size:2em;margin-bottom:10px}.section{background:rgba(255,255,255,0.05);border-radius:15px;padding:25px;margin-bottom:25px;border:1px solid rgba(255,255,255,0.1)}.section h2{color:#e94560;margin-bottom:20px;display:flex;align-items:center;gap:10px}table{width:100%;border-collapse:collapse}th,td{padding:12px;text-align:left;border-bottom:1px solid rgba(255,255,255,0.1)}th{color:#94a3b8;font-weight:600;text-transform:uppercase;font-size:.85em;letter-spacing:.5px}tr:hover{background:rgba(233,69,96,0.1)}.badge{padding:4px 12px;border-radius:20px;font-size:.85em;font-weight:600}.badge-spam{background:#e94560;color:white}.badge-suspect{background:#f59e0b;color:black}.badge-admin{background:#10b981;color:white}.badge-whitelist{background:#3b82f6;color:white}.btn{padding:8px 16px;border:none;border-radius:8px;cursor:pointer;font-size:.9em;transition:all .3s}.btn-danger{background:#e94560;color:white}.btn-danger:hover{background:#c73e54;transform:scale(1.05)}.btn-primary{background:#3b82f6;color:white}.btn-primary:hover{background:#2563eb}.btn-success{background:#10b981;color:white}.btn-success:hover{background:#059669}.empty-state{text-align:center;padding:40px;color:#94a3b8}.loading{text-align:center;padding:40px}.spinner{border:3px solid rgba(255,255,255,0.1);border-top:3px solid #e94560;border-radius:50%;width:40px;height:40px;animation:spin 1s linear infinite;margin:0 auto 20px}@keyframes spin{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}.text-truncate{max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.refresh-btn{float:right;background:rgba(233,69,96,0.2);border:1px solid #e94560;color:#e94560;padding:8px 16px;border-radius:8px;cursor:pointer;transition:all .3s}.refresh-btn:hover{background:#e94560;color:white}.login-container{display:flex;justify-content:center;align-items:center;min-height:100vh}.login-box{background:rgba(255,255,255,0.1);padding:40px;border-radius:20px;text-align:center;border:1px solid rgba(233,69,96,0.3);backdrop-filter:blur(10px)}.login-box input{width:100%;padding:12px;margin:10px 0;border:1px solid rgba(255,255,255,0.2);border-radius:8px;background:rgba(0,0,0,0.3);color:white;font-size:1em}.login-box input:focus{outline:none;border-color:#e94560}.hidden{display:none !important}footer{text-align:center;padding:20px;color:#64748b;font-size:.9em}.add-form{display:flex;gap:10px;margin-bottom:20px;flex-wrap:wrap}.add-form input{flex:1;min-width:150px;padding:10px;border:1px solid rgba(255,255,255,0.2);border-radius:8px;background:rgba(0,0,0,0.3);color:white}.add-form input:focus{outline:none;border-color:#e94560}.action-btns{display:flex;gap:5px}.btn-small{padding:4px 8px;font-size:.8em}.modal-overlay{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.7);display:flex;justify-content:center;align-items:center;z-index:1000}.modal-content{background:rgba(30,30,50,0.95);padding:30px;border-radius:15px;border:1px solid rgba(233,69,96,0.5);max-width:400px;width:90%}.modal-content h3{color:#e94560;margin-bottom:15px}.modal-content p{margin-bottom:10px;color:#94a3b8}</style></head><body><div id="loginPage" class="login-container"><div class="login-box"><h1 style="color:#e94560;margin-bottom:10px;">🏴‍☠️</h1><h2 style="margin-bottom:30px;">路飞广告拦截机器人</h2><p style="color:#94a3b8;margin-bottom:20px;">请输入管理密码</p><input type="password" id="password" placeholder="管理密码" onkeypress="if(event.key==='Enter')login()"><button class="btn btn-danger" style="width:100%;margin-top:10px;" onclick="login()">进入管理后台</button><p id="loginError" style="color:#e94560;margin-top:15px;display:none;">密码错误</p></div></div><div id="mainPage" class="hidden"><div class="container"><header><h1>🏴‍☠️ 路飞广告拦截机器人</h1><p>管理后台 | 让广告无所遁形</p></header><div class="stats-grid"><div class="stat-card"><div class="icon">🚫</div><h3>总拦截广告</h3><div class="value" id="totalBlocked">-</div></div><div class="stat-card"><div class="icon">👤</div><h3>违规用户</h3><div class="value" id="totalUsers">-</div></div><div class="stat-card"><div class="icon">📋</div><h3>自定义规则</h3><div class="value" id="totalRules">-</div></div><div class="stat-card"><div class="icon">⚡</div><h3>今日拦截</h3><div class="value" id="todayBlocked">-</div></div><div class="stat-card"><div class="icon">✅</div><h3>白名单用户</h3><div class="value" id="totalWhitelist">-</div></div></div><div class="section"><h2>✅ 白名单管理<button class="refresh-btn" onclick="loadWhitelist()">刷新</button></h2><div class="add-form"><input type="number" id="whitelistUserId" placeholder="用户ID"><input type="text" id="whitelistUsername" placeholder="用户名(可选)"><input type="text" id="whitelistReason" placeholder="原因(可选)"><button class="btn btn-success" onclick="addToWhitelist()" id="addWhitelistBtn">添加到白名单</button></div><div id="whitelistLoading" class="loading"><div class="spinner"></div><p>加载中...</p></div><div id="whitelistContent" class="hidden"><table><thead><tr><th>用户ID</th><th>用户名</th><th>原因</th><th>添加时间</th><th>操作</th></tr></thead><tbody id="whitelistTable"></tbody></table></div></div><div class="section"><h2>🚨 最近违规记录<button class="refresh-btn" onclick="loadViolations()">刷新</button></h2><div id="violationsLoading" class="loading"><div class="spinner"></div><p>加载中...</p></div><div id="violationsContent" class="hidden"><table><thead><tr><th>时间</th><th>用户ID</th><th>群组</th><th>类型</th><th>风险分数</th><th>消息内容</th><th>操作</th></tr></thead><tbody id="violationsTable"></tbody></table></div></div><div class="section"><h2>📝 自定义规则<button class="refresh-btn" onclick="loadRules()">刷新</button></h2><div id="rulesLoading" class="loading"><div class="spinner"></div><p>加载中...</p></div><div id="rulesContent" class="hidden"><table><thead><tr><th>ID</th><th>类型</th><th>规则内容</th><th>权重</th><th>使用次数</th><th>描述</th><th>操作</th></tr></thead><tbody id="rulesTable"></tbody></table></div></div><div class="section"><h2>🛡️ EasyList 规则状态<button class="refresh-btn" onclick="loadEasyListStats()">刷新</button></h2><div id="easylistLoading" class="loading"><div class="spinner"></div><p>加载中...</p></div><div id="easylistContent" class="hidden"><div class="stats-grid" style="margin-top:20px;"><div class="stat-card"><div class="icon">🌐</div><h3>屏蔽域名</h3><div class="value" id="easylistDomains">-</div></div><div class="stat-card"><div class="icon">🔤</div><h3>关键词</h3><div class="value" id="easylistKeywords">-</div></div><div class="stat-card"><div class="icon">🔍</div><h3>正则规则</h3><div class="value" id="easylistRegexes">-</div></div></div><div style="margin-top:20px;text-align:center;"><button class="btn btn-primary" onclick="refreshEasyList()">🔄 刷新 EasyList 规则</button></div></div></div><footer><p>🏴‍☠️ 路飞广告拦截机器人 | 我是要成为海贼王的男人！</p></footer></div></div><script>const ADMIN_PASSWORD='luffy123';if(localStorage.getItem('adminLoggedIn')==='true'){showMainPage();loadAllData()}function login(){const p=document.getElementById('password').value;if(p===ADMIN_PASSWORD){localStorage.setItem('adminLoggedIn','true');showMainPage();loadAllData()}else{document.getElementById('loginError').style.display='block'}}function showMainPage(){document.getElementById('loginPage').classList.add('hidden');document.getElementById('mainPage').classList.remove('hidden')}function loadAllData(){loadStats();loadWhitelist();loadViolations();loadRules();loadEasyListStats()}async function loadStats(){try{const r=await fetch('/api/stats'),d=await r.json();document.getElementById('totalBlocked').textContent=d.totalViolations||0;document.getElementById('totalUsers').textContent=d.uniqueUsers||0;document.getElementById('totalRules').textContent=d.totalRules||0;document.getElementById('todayBlocked').textContent=d.todayViolations||0;const w=await fetch('/api/whitelist'),wl=await w.json();document.getElementById('totalWhitelist').textContent=wl.length||0}catch(e){console.error(e)}}async function loadWhitelist(){const l=document.getElementById('whitelistLoading'),c=document.getElementById('whitelistContent'),t=document.getElementById('whitelistTable');l.classList.remove('hidden');c.classList.add('hidden');try{const r=await fetch('/api/whitelist'),d=await r.json();t.innerHTML='';if(d.length===0){t.innerHTML='<tr><td colspan="5" class="empty-state">暂无白名单用户</td></tr>'}else{d.forEach(u=>{const row=document.createElement('tr'),date=new Date(u.created_at).toLocaleString('zh-CN');row.innerHTML=\`<td>\${u.user_id}</td><td>\${u.username||'-'}</td><td>\${u.reason||'-'}</td><td>\${date}</td><td><button class="btn btn-danger btn-small" onclick="removeFromWhitelist(\${u.user_id})">移除</button></td>\`;t.appendChild(row)})}l.classList.add('hidden');c.classList.remove('hidden')}catch(e){t.innerHTML='<tr><td colspan="5" class="empty-state">加载失败</td></tr>';l.classList.add('hidden');c.classList.remove('hidden')}}async function addToWhitelist(){console.log('addToWhitelist called');const userId=document.getElementById('whitelistUserId').value,username=document.getElementById('whitelistUsername').value,reason=document.getElementById('whitelistReason').value,btn=document.getElementById('addWhitelistBtn');console.log('userId:',userId,'username:',username,'reason:',reason);if(!userId){alert('请输入用户ID');return}btn.textContent='添加中...';btn.disabled=true;try{const payload={userId:parseInt(userId),username,reason};console.log('Sending payload:',payload);const r=await fetch('/api/whitelist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});console.log('Response status:',r.status);const result=await r.json();console.log('Add whitelist response:',result);if(r.ok){document.getElementById('whitelistUserId').value='';document.getElementById('whitelistUsername').value='';document.getElementById('whitelistReason').value='';await loadWhitelist();await loadStats();alert('已添加到白名单')}else{alert('添加失败: '+(result.error||'未知错误'))}}catch(e){console.error('Add whitelist error:',e);alert('添加失败: '+e.message)}finally{btn.textContent='添加到白名单';btn.disabled=false}}async function removeFromWhitelist(userId){if(!confirm(\`确定将用户 \${userId} 从白名单移除？\`))return;try{const r=await fetch(\`/api/whitelist/\${userId}\`,{method:'DELETE'});if(r.ok){loadWhitelist();loadStats();alert('已从白名单移除')}else{alert('移除失败')}}catch(e){alert('移除失败: '+e.message)}}async function loadViolations(){const l=document.getElementById('violationsLoading'),c=document.getElementById('violationsContent'),t=document.getElementById('violationsTable');l.classList.remove('hidden');c.classList.add('hidden');try{const r=await fetch('/api/violations?limit=50'),d=await r.json();t.innerHTML='';if(d.length===0){t.innerHTML='<tr><td colspan="7" class="empty-state">暂无违规记录</td></tr>'}else{d.forEach(v=>{const row=document.createElement('tr'),date=new Date(v.created_at).toLocaleString('zh-CN'),typeClass=v.violation_type==='spam'?'badge-spam':v.violation_type==='manual_kill'?'badge-admin':'badge-suspect',typeText=v.violation_type==='spam'?'自动拦截':v.violation_type==='manual_kill'?'手动处理':'疑似广告';row.innerHTML=\`<td>\${date}</td><td>\${v.user_id}</td><td>\${v.chat_id}</td><td><span class="badge \${typeClass}">\${typeText}</span></td><td>\${v.risk_score}</td><td class="text-truncate" title="\${v.message_text}">\${v.message_text||'-'}</td><td><button class="btn btn-success btn-small" onclick="whitelistFromViolation(\${v.user_id})">加入白名单</button></td>\`;t.appendChild(row)})}l.classList.add('hidden');c.classList.remove('hidden')}catch(e){t.innerHTML='<tr><td colspan="7" class="empty-state">加载失败</td></tr>';l.classList.add('hidden');c.classList.remove('hidden')}}async function whitelistFromViolation(userId){if(!confirm(\`确定将用户 \${userId} 添加到白名单？\`))return;try{const r=await fetch('/api/whitelist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:userId,username:'',reason:'从违规记录添加'})});if(r.ok){loadWhitelist();loadStats();alert('已添加到白名单')}else{alert('添加失败')}}catch(e){alert('添加失败: '+e.message)}}async function loadRules(){const l=document.getElementById('rulesLoading'),c=document.getElementById('rulesContent'),t=document.getElementById('rulesTable');l.classList.remove('hidden');c.classList.add('hidden');try{const r=await fetch('/api/rules'),d=await r.json();t.innerHTML='';if(d.length===0){t.innerHTML='<tr><td colspan="7" class="empty-state">暂无自定义规则</td></tr>'}else{d.forEach(r=>{const row=document.createElement('tr');row.innerHTML=\`<td>\${r.id}</td><td>\${r.rule_type}</td><td class="text-truncate" title="\${r.pattern}">\${r.pattern}</td><td>\${r.weight}</td><td>\${r.use_count}</td><td>\${r.description||'-'}</td><td><button class="btn btn-danger btn-small" onclick="deleteRule(\${r.id})">删除</button></td>\`;t.appendChild(row)})}l.classList.add('hidden');c.classList.remove('hidden')}catch(e){t.innerHTML='<tr><td colspan="7" class="empty-state">加载失败</td></tr>';l.classList.add('hidden');c.classList.remove('hidden')}}async function deleteRule(id){if(!confirm('确定删除这条规则？'))return;try{const r=await fetch(\`/api/rules/\${id}\`,{method:'DELETE'});if(r.ok){loadRules();loadStats();alert('规则已删除')}else{alert('删除失败')}}catch(e){alert('删除失败')}}async function loadEasyListStats(){const l=document.getElementById('easylistLoading'),c=document.getElementById('easylistContent');l.classList.remove('hidden');c.classList.add('hidden');try{const r=await fetch('/easylist-stats'),d=await r.json();document.getElementById('easylistDomains').textContent=d.domains||0;document.getElementById('easylistKeywords').textContent=d.keywords||0;document.getElementById('easylistRegexes').textContent=d.regexes||0;l.classList.add('hidden');c.classList.remove('hidden')}catch(e){document.getElementById('easylistDomains').textContent='?';document.getElementById('easylistKeywords').textContent='?';document.getElementById('easylistRegexes').textContent='?';l.classList.add('hidden');c.classList.remove('hidden')}}async function refreshEasyList(){if(!confirm('确定刷新 EasyList 规则？'))return;const btn=event.target,orig=btn.textContent;btn.textContent='刷新中...';btn.disabled=true;try{const r=await fetch('/refresh-easylist'),d=await r.json();alert(\`刷新成功！共加载 \${d.domains} 个域名，\${d.keywords} 个关键词\`);loadEasyListStats()}catch(e){alert('刷新失败')}finally{btn.textContent=orig;btn.disabled=false}}setInterval(()=>{if(localStorage.getItem('adminLoggedIn')==='true')loadStats()},30000)</script></body></html>`;

export default {
  async fetch(request, env, ctx) {
    try {
      // 获取配置
      const BOT_TOKEN = env.BOT_TOKEN;
      const ADMIN_USER_IDS = (env.ADMIN_USER_IDS || '').split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
      
      if (!BOT_TOKEN) {
        return new Response('BOT_TOKEN not configured', { status: 500 });
      }

    const telegram = new TelegramAPI(BOT_TOKEN);
    const db = new SpamBotDatabase(env.DB);
    const detector = new SpamDetector();
    
    // 设置数据库并加载自定义规则
    detector.setDatabase(db);

    // 初始化数据库（仅在首次运行时需要）
    try {
      await db.initTables();
    } catch (dbError) {
      console.error('Database init error:', dbError);
    }
    
    // 初始化 EasyList 规则
    try {
      await detector.initEasyList();
    } catch (elError) {
      console.error('EasyList init error:', elError);
    }
    
    // 加载自定义规则
    try {
      await detector.loadCustomRules();
    } catch (crError) {
      console.error('Custom rules init error:', crError);
    }

    // 解析 URL
    const url = new URL(request.url);
    
    // 处理 Webhook 请求 (只处理根路径的 POST)
    if (request.method === 'POST' && url.pathname === '/') {
      try {
        const update = await request.json();
        setCurrentCtx(ctx);
        await handleUpdate(update, telegram, db, detector, ADMIN_USER_IDS);
        return new Response('OK', { status: 200 });
      } catch (error) {
        console.error('Error handling update:', error);
        return new Response('Error', { status: 500 });
      }
    }
    
    // 自动设置 Webhook
    if (url.pathname === '/setup-webhook') {
      try {
        const webhookUrl = `https://${url.hostname}`;
        await telegram.setWebhook(webhookUrl);
        return new Response(`Webhook set successfully to: ${webhookUrl}`, { status: 200 });
      } catch (error) {
        return new Response(`Failed to set webhook: ${error.message}`, { status: 500 });
      }
    }
    
    // 设置命令列表
    if (url.pathname === '/set-commands') {
      try {
        const commands = [
          { command: 'start', description: '启动机器人' },
          { command: 'help', description: '显示帮助信息' },
          { command: 'checkspam', description: '检测文本/回复消息是否为广告' },
          { command: 'spamstats', description: '查看广告拦截统计' },
          { command: 'banspam', description: '手动禁言用户' },
          { command: 'unbanspam', description: '解除用户禁言' },
          { command: 'killspam', description: '删除消息并禁言(默认永久)' },
          { command: 'learnspam', description: '学习为广告规则' },
          { command: 'listrules', description: '查看自定义规则' },
          { command: 'delrule', description: '删除自定义规则' },
        ];
        await telegram.setMyCommands(commands);
        return new Response('Commands set successfully!', { status: 200 });
      } catch (error) {
        return new Response(`Failed to set commands: ${error.message}`, { status: 500 });
      }
    }
    
    // 删除 Webhook
    if (url.pathname === '/delete-webhook') {
      try {
        await telegram.deleteWebhook();
        return new Response('Webhook deleted successfully', { status: 200 });
      } catch (error) {
        return new Response(`Failed to delete webhook: ${error.message}`, { status: 500 });
      }
    }
    
    // 查看 Webhook 信息
    if (url.pathname === '/webhook-info') {
      try {
        const info = await telegram.request('getWebhookInfo');
        return new Response(JSON.stringify(info, null, 2), { 
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (error) {
        return new Response(`Failed to get webhook info: ${error.message}`, { status: 500 });
      }
    }
    
    // 查看 EasyList 规则统计
    if (url.pathname === '/easylist-stats') {
      try {
        const { getEasyListStats } = await import('./easyListLoader.js');
        const stats = getEasyListStats();
        return new Response(JSON.stringify(stats, null, 2), { 
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (error) {
        return new Response(`Failed to get EasyList stats: ${error.message}`, { status: 500 });
      }
    }
    
    // 刷新 EasyList 规则
    if (url.pathname === '/refresh-easylist') {
      try {
        const { loadEasyListRules } = await import('./easyListLoader.js');
        const rules = await loadEasyListRules(true); // 强制刷新
        detector.easyListRules = rules;
        return new Response(JSON.stringify({
          message: 'EasyList rules refreshed successfully',
          domains: rules.domains.size,
          keywords: rules.keywords.size,
          regexes: rules.regexes.length,
        }, null, 2), { 
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (error) {
        return new Response(`Failed to refresh EasyList: ${error.message}`, { status: 500 });
      }
    }
    
    // ==================== 管理后台 ====================
    
    // 管理后台页面
    if (url.pathname === '/admin' || url.pathname === '/admin/') {
      return new Response(ADMIN_HTML, {
        status: 200,
        headers: { 'Content-Type': 'text/html;charset=UTF-8' }
      });
    }
    
    // API: 统计数据
    if (url.pathname === '/api/stats') {
      try {
        const stats = await db.getAdminStats();
        return new Response(JSON.stringify(stats), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
      }
    }
    
    // API: 违规记录
    if (url.pathname === '/api/violations') {
      try {
        const limit = parseInt(url.searchParams.get('limit')) || 50;
        const violations = await db.getRecentViolations(limit);
        return new Response(JSON.stringify(violations), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
      }
    }
    
    // API: 自定义规则列表
    if (url.pathname === '/api/rules') {
      try {
        const rules = await db.getCustomRules();
        return new Response(JSON.stringify(rules), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
      }
    }
    
    // API: 删除规则
    if (url.pathname.startsWith('/api/rules/') && request.method === 'DELETE') {
      try {
        const ruleId = parseInt(url.pathname.split('/').pop());
        const success = await db.deleteCustomRule(ruleId);
        if (success) {
          await detector.loadCustomRules();
          return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        } else {
          return new Response(JSON.stringify({ error: 'Rule not found' }), { status: 404 });
        }
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
      }
    }

    // ==================== 白名单管理 API ====================

    // API: 添加用户到白名单 (POST 放在前面优先匹配)
    if (url.pathname === '/api/whitelist' && request.method === 'POST') {
      try {
        const data = await request.json();
        const { userId, username, reason } = data;
        
        if (!userId) {
          return new Response(JSON.stringify({ error: 'User ID is required' }), { status: 400 });
        }

        console.log(`[API] Adding to whitelist: userId=${userId}, username=${username}`);
        const success = await db.addToWhitelist(userId, username, reason, 0);
        console.log(`[API] Add to whitelist result: ${success}`);
        
        if (success) {
          // 验证是否添加成功
          const check = await db.isWhitelisted(userId);
          console.log(`[API] Verify whitelist check: ${check}`);
          
          return new Response(JSON.stringify({ success: true, message: '已添加到白名单', verified: check }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        } else {
          return new Response(JSON.stringify({ error: '添加失败' }), { status: 500 });
        }
      } catch (error) {
        console.error('[API] Add to whitelist error:', error);
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
      }
    }

    // API: 获取白名单列表 (GET)
    if (url.pathname === '/api/whitelist' && request.method === 'GET') {
      try {
        console.log('[API] Getting whitelist...');
        const whitelist = await db.getWhitelist();
        console.log(`[API] Whitelist count: ${whitelist.length}`);
        if (whitelist.length > 0) {
          console.log('[API] First whitelist entry:', JSON.stringify(whitelist[0]));
        }
        return new Response(JSON.stringify(whitelist), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (error) {
        console.error('[API] Get whitelist error:', error);
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
      }
    }

    // API: 从白名单移除用户
    if (url.pathname.startsWith('/api/whitelist/') && request.method === 'DELETE') {
      try {
        const userId = parseInt(url.pathname.split('/').pop());
        const success = await db.removeFromWhitelist(userId);
        if (success) {
          return new Response(JSON.stringify({ success: true, message: '已从白名单移除' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        } else {
          return new Response(JSON.stringify({ error: '移除失败' }), { status: 500 });
        }
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
      }
    }

    // API: 检查用户是否在白名单中
    if (url.pathname.startsWith('/api/whitelist/check/')) {
      try {
        const userId = parseInt(url.pathname.split('/').pop());
        const isWhitelisted = await db.isWhitelisted(userId);
        return new Response(JSON.stringify({ userId, isWhitelisted }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
      }
    }
    
    // 默认返回状态
    return new Response(`Telegram Spam Bot is running!

Endpoints:
- POST / (webhook)
- GET /setup-webhook (auto setup)
- GET /set-commands (set bot command menu)
- GET /delete-webhook (remove webhook)
- GET /webhook-info (view webhook status)
- GET /easylist-stats (EasyList rules statistics)
- GET /refresh-easylist (refresh EasyList rules)

🎛️ Admin Panel:
- GET /admin (Management Dashboard)

EasyList: ${detector.easyListRules ? 'Loaded' : 'Not loaded'}
Custom Rules: ${detector.customRules ? detector.customRules.length : 0}`, { status: 200 });
    
    } catch (error) {
      console.error('Worker error:', error);
      return new Response(`Error: ${error.message}`, { status: 500 });
    }
  },
};

// 处理 Telegram 更新
async function handleUpdate(update, telegram, db, detector, configAdminIds) {
  const message = update.message;
  const callbackQuery = update.callback_query;

  if (message) {
    // 处理命令
    if (message.text && message.text.startsWith('/')) {
      await handleCommand(message, telegram, db, detector, configAdminIds);
      return;
    }

    // 处理群组消息
    if (message.chat && (message.chat.type === 'group' || message.chat.type === 'supergroup')) {
      await handleGroupMessage(message, telegram, db, detector, configAdminIds);
    }
  }
  
  // 处理回调查询（管理员按钮）
  if (callbackQuery) {
    await handleCallbackQuery(callbackQuery, telegram, db, detector, configAdminIds);
  }
}

// 检查用户是否是管理员（支持配置文件和群组自动检测）
async function checkIsAdmin(telegram, chatId, userId, configAdminIds, user) {
  // 首先检查配置文件中的管理员
  if (configAdminIds.includes(userId)) {
    return true;
  }
  
  // 检查是否为匿名管理员（发送者为频道，且频道名与群组名一致）
  if (user && user.username && user.username.toLowerCase().endsWith('bot') === false) {
    // 匿名管理员通常 is_bot=false 且可能是频道代理发送
    // 这种情况下 userId 可能是 777000 (频道代理) 或其他特殊ID
    // 暂时跳过特殊处理，依赖配置文件的 adminIds
  }
  
  // 在群组中检查是否是群组管理员
  if (chatId < 0) { // 群组 chatId 是负数
    try {
      const member = await telegram.getChatMember(chatId, userId);
      // creator = 群主, administrator = 管理员
      if (member.status === 'creator' || member.status === 'administrator') {
        return true;
      }
    } catch (e) {
      // API 调用失败时，记录错误但继续检查配置（安全降级）
      console.error(`[checkIsAdmin] 获取群组成员信息失败: chatId=${chatId}, userId=${userId}, error=${e.message}`);
      // 不要直接返回 false，可能配置中有设置
    }
  }
  
  return false;
}

// 处理命令
async function handleCommand(message, telegram, db, detector, configAdminIds) {
  const chatId = message.chat.id;
  const userId = message.from.id;
  const text = message.text;
  const args = text.split(' ').slice(1);
  const command = text.split(' ')[0].split('@')[0]; // 处理 /command@botname
  const messageId = message.message_id;

  const isAdmin = await checkIsAdmin(telegram, chatId, userId, configAdminIds, message.from);

  try {
    switch (command) {
      case '/start':
        await cmdStart(chatId, telegram);
        break;
      case '/help':
        await cmdHelp(chatId, telegram);
        break;
      case '/checkspam':
        if (isAdmin) {
          await cmdCheck(chatId, message, args, telegram, detector);
        } else {
          await sendAutoDeleteMessage(telegram, chatId, '❌ 只有管理员可以使用此命令。');
        }
        break;
      case '/spamstats':
        await cmdStats(chatId, message, telegram, db);
        break;
      case '/banspam':
        if (isAdmin) {
          await cmdBan(chatId, message, args, telegram);
        } else {
          await sendAutoDeleteMessage(telegram, chatId, '❌ 只有管理员可以使用此命令。');
        }
        break;
      case '/unbanspam':
        if (isAdmin) {
          await cmdUnban(chatId, message, args, telegram);
        } else {
          await sendAutoDeleteMessage(telegram, chatId, '❌ 只有管理员可以使用此命令。');
        }
        break;
      case '/learnspam':
        if (isAdmin) {
          await cmdLearnSpam(chatId, message, args, telegram, db, detector);
        } else {
          await sendAutoDeleteMessage(telegram, chatId, '❌ 只有管理员可以使用此命令。');
        }
        break;
      case '/killspam':
        if (isAdmin) {
          await cmdKillSpam(chatId, message, args, telegram, db, detector);
        } else {
          await sendAutoDeleteMessage(telegram, chatId, '❌ 只有管理员可以使用此命令。');
        }
        break;
      case '/listrules':
        if (isAdmin) {
          await cmdListRules(chatId, telegram, db);
        } else {
          await sendAutoDeleteMessage(telegram, chatId, '❌ 只有管理员可以使用此命令。');
        }
        break;
      case '/delrule':
        if (isAdmin) {
          await cmdDelRule(chatId, args, telegram, db, detector);
        } else {
          await sendAutoDeleteMessage(telegram, chatId, '❌ 只有管理员可以使用此命令。');
        }
        break;
    }
  } finally {
    // 延迟删除用户的命令消息
    if (currentCtx && currentCtx.waitUntil) {
      currentCtx.waitUntil(new Promise(resolve => {
        setTimeout(async () => {
          try {
            await telegram.deleteMessage(chatId, messageId);
          } catch (e) {}
          resolve();
        }, 1000);
      }));
    } else {
      try {
        await telegram.deleteMessage(chatId, messageId);
      } catch (e) {}
    }
  }
}

// 处理群组消息
async function handleGroupMessage(message, telegram, db, detector, adminIds) {
  const chatId = message.chat.id;
  const user = message.from;
  const text = message.text || message.caption || '';

  // 跳过机器人消息
  if (user.is_bot) return;

  if (!text) return;

  // 检查是否是群组管理员，管理员发言不检测
  const isGroupAdmin = await checkIsAdmin(telegram, chatId, user.id, adminIds, user);
  if (isGroupAdmin) {
    console.log(`[跳过检测] 用户 ${user.id} 是管理员，跳过广告检测`);
    return;
  }

  // 检查白名单频道 - 白名单频道的消息直接放行
  if (detector.isWhitelisted(text)) {
    console.log(`[白名单放行] 消息包含白名单频道链接，跳过检测: ${text.substring(0, 50)}...`);
    return;
  }

  // 记录非管理员的消息ID（用于后续批量删除）
  try {
    await db.trackMessage(message.message_id, chatId, user.id);
  } catch (e) {
    // 忽略追踪失败
  }

  // 检测广告
  const analysis = await detector.analyzeMessage(text, user.id);

  // 三级检测：高分直接处理，中等分疑似需要确认，低分放行
  if (analysis.score >= SPAM_THRESHOLD) {
    // 高分：确认是广告，直接处理
    await handleConfirmedSpam(message, telegram, db, analysis);
  } else if (analysis.score >= SUSPECT_THRESHOLD) {
    // 中等分：疑似广告，需要管理员确认
    await handleSuspectedSpam(message, telegram, db, analysis, adminIds);
  }
  // 低分：正常消息，不处理
}

// 处理确认的广告（高分）
async function handleConfirmedSpam(message, telegram, db, analysis) {
  const chatId = message.chat.id;
  const user = message.from;
  const muteDuration = SPAM_CONFIG.mute_duration;

  console.log(`[确认广告] 用户: ${user.id}, 群组: ${chatId}, 分数: ${analysis.score}`);

  try {
    // 1. 删除广告消息
    if (SPAM_CONFIG.delete_message) {
      try {
        await telegram.deleteMessage(chatId, message.message_id);
        console.log(`已删除广告消息: ${message.message_id}`);
      } catch (e) {
        console.warn(`删除消息失败: ${e.message}`);
      }
    }

    // 2. 禁言用户
    let muteSuccess = false;
    // 如果 mute_duration 为 0，则永久禁言 (untilDate 为 0 表示永久)
    const untilDate = muteDuration > 0 ? Math.floor(Date.now() / 1000) + muteDuration * 60 : 0;
    
    try {
      await telegram.restrictChatMember(chatId, user.id, RESTRICTED_PERMISSIONS, untilDate);
      muteSuccess = true;
      console.log(`已禁言用户 ${user.id}`);
    } catch (e) {
      console.error(`禁言用户失败: ${e.message}`);
    }

    // 3. 记录到数据库
    await db.logViolation(
      user.id,
      chatId,
      message.text || message.caption || '',
      'spam',
      analysis.score,
      analysis.matched_rules
    );

    // 4. 发送通知（不艾特用户）
    if (SPAM_CONFIG.notify_group) {
      let warningText;
      if (muteSuccess) {
        warningText = `🚫 已拦截广告并禁言用户`;
      } else {
        warningText = `🚫 已拦截广告\n⚠️ （禁言操作失败，该用户可能是管理员或群主）`;
      }

      try {
        await sendAutoDeleteMessage(telegram, chatId, warningText, { parse_mode: 'Markdown' });
      } catch (e) {
        // 如果 Markdown 解析失败，使用纯文本发送
        console.warn(`Markdown 发送失败，使用纯文本: ${e.message}`);
        await sendAutoDeleteMessage(telegram, chatId, warningText, { parse_mode: undefined });
      }
    }

  } catch (error) {
    console.error(`处理广告消息时出错: ${error.message}`);
  }
}

// 处理疑似广告（中等分，需要管理员确认）- 直接在群组回复原消息
async function handleSuspectedSpam(message, telegram, db, analysis, adminIds) {
  const chatId = message.chat.id;
  const user = message.from;
  
  console.log(`[疑似广告] 用户: ${user.id}, 群组: ${chatId}, 分数: ${analysis.score}`);

  try {
    // 构建管理员确认按钮 - 直接在原消息下回复
    const keyboard = new InlineKeyboard();
    keyboard.row(
      keyboard.button('✅ 是广告，删除并禁言', `confirm_spam:${message.message_id}:${chatId}:${user.id}`),
      keyboard.button('❌ 不是广告，放行', `reject_spam:${message.message_id}:${chatId}:${user.id}`)
    );
    
    // 转义用户输入内容，避免 Markdown 解析错误
    const safeUserName = user.username ? '@' + user.username : escapeMarkdown(user.first_name);
    const safeRules = analysis.matched_rules.map(r => escapeMarkdown(r)).join(', ');
    
    const confirmText = `⚠️ **疑似广告待审核**\n\n` +
      `发送者: ${safeUserName}\n` +
      `风险分数: ${analysis.score}分 (阈值${SPAM_THRESHOLD}分)\n` +
      `命中规则: ${safeRules}\n\n` +
      `请管理员点击按钮处理：`;
    
    // 直接在群组中回复原消息，提供按钮
    let replyMessage;
    try {
      replyMessage = await telegram.sendMessage(
        chatId,
        confirmText,
        {
          parse_mode: 'Markdown',
          reply_to_message_id: message.message_id,
          reply_markup: keyboard.toJSON()
        }
      );
      // 自动删除疑似广告提示消息（不删除带按钮的消息，因为需要管理员操作）
    } catch (e) {
      // Markdown 解析失败时使用纯文本
      console.warn(`Markdown 发送失败，使用纯文本: ${e.message}`);
      const plainText = confirmText.replace(/[_*\[\]()~`>#+=|{}.!-]/g, '');
      replyMessage = await telegram.sendMessage(
        chatId,
        plainText,
        {
          reply_to_message_id: message.message_id,
          reply_markup: keyboard.toJSON()
        }
      );
    }
    
    // 保存到待确认表
    await db.addPendingConfirmation(
      message.message_id,
      chatId,
      user.id,
      message.text,
      analysis.score,
      analysis.matched_rules,
      replyMessage.message_id  // 保存回复消息的ID用于后续删除
    );
    
  } catch (error) {
    console.error(`处理疑似广告时出错:`, error);
  }
}

// 处理回调查询（管理员按钮点击）
async function handleCallbackQuery(callbackQuery, telegram, db, detector, configAdminIds) {
  const data = callbackQuery.data;
  const clickerId = callbackQuery.from.id;
  const chatId = callbackQuery.message.chat.id;
  
  if (!data) return;
  
  // 检查点击者是否是管理员（回调查询中获取不到完整用户信息，传 null）
  const isAdmin = await checkIsAdmin(telegram, chatId, clickerId, configAdminIds, null);
  if (!isAdmin) {
    await telegram.answerCallbackQuery(callbackQuery.id, '❌ 只有管理员可以操作', true);
    return;
  }
  
  // 解析回调数据
  const parts = data.split(':');
  const action = parts[0];
  
  if (action === 'confirm_spam' || action === 'reject_spam') {
    const messageId = parseInt(parts[1]);
    const targetChatId = parseInt(parts[2]);
    const userId = parseInt(parts[3]);
    
    // 获取待确认记录
    const pending = await db.getPendingConfirmationByMessage(messageId, targetChatId);
    
    if (!pending || pending.status !== 'pending') {
      await telegram.answerCallbackQuery(callbackQuery.id, '该消息已被处理', true);
      return;
    }
    
    if (action === 'confirm_spam') {
      // 管理员确认是广告
      await db.updateConfirmationStatus(pending.id, 'confirmed_by_admin');
      
      // 执行拦截
      const fakeMessage = {
        message_id: pending.message_id,
        chat: { id: pending.chat_id },
        from: { id: userId },
        text: pending.message_text
      };
      
      const analysis = {
        score: pending.risk_score,
        matched_rules: JSON.parse(pending.matched_rules || '[]')
      };
      
      await handleConfirmedSpam(fakeMessage, telegram, db, analysis);
      
      // 自动学习这条广告规则（增加风险分数）
      try {
        if (pending.message_text) {
          // 提取关键词（清理后保存）
          let keyword = pending.message_text.replace(/\s+/g, ' ').trim();
          if (keyword.length > 50) {
            keyword = keyword.substring(0, 50);
          }
          
          // 添加到自定义规则，权重100直接判定为广告
          const added = await db.addCustomRule(
            'keyword', 
            keyword, 
            100, 
            `管理员确认疑似广告(分数:${pending.risk_score})`, 
            clickerId
          );
          
          if (added) {
            // 重新加载自定义规则
            await detector.loadCustomRules();
            console.log(`[自动学习] 已添加广告规则: ${keyword.substring(0, 30)}...`);
          }
        }
      } catch (e) {
        console.error('[自动学习] 添加规则失败:', e.message);
      }

      // 删除该用户的所有历史消息
      try {
        const messageIds = await db.getUserRecentMessageIds(targetChatId, userId, 100);
        if (messageIds.length > 0) {
          const chunks = [];
          for (let i = 0; i < messageIds.length; i += 100) {
            chunks.push(messageIds.slice(i, i + 100));
          }
          for (const chunk of chunks) {
            try {
              await telegram.deleteMessages(targetChatId, chunk);
            } catch (e) {
              for (const msgId of chunk) {
                try { await telegram.deleteMessage(targetChatId, msgId); } catch (e2) {}
              }
            }
          }
          await db.cleanUserMessageTracking(targetChatId, userId);
        }
      } catch (e) {
        console.warn(`删除历史消息失败: ${e.message}`);
      }
      
      await telegram.answerCallbackQuery(callbackQuery.id, '✅ 已删除广告、禁言用户并学习规则', false);
      
      // 删除群组的审核提示消息
      try {
        await telegram.deleteMessage(targetChatId, callbackQuery.message.message_id);
      } catch (e) {}
      
    } else {
      // 管理员确认不是广告 - 放行
      await db.updateConfirmationStatus(pending.id, 'rejected_by_admin');
      await telegram.answerCallbackQuery(callbackQuery.id, '❌ 已放行该消息', false);
      
      // 编辑群组的审核提示消息，显示已放行
      try {
        await telegram.editMessageText(
          targetChatId,
          callbackQuery.message.message_id,
          `✅ 管理员已确认该消息不是广告，已放行。\n\n（原疑似广告提示）`,
          { parse_mode: 'Markdown' }
        );
      } catch (e) {}
    }
  }
}

// 命令处理函数
async function cmdStart(chatId, telegram) {
  const welcomeText = `
🤖 **广告拦截机器人**

我是一个智能的广告检测机器人，可以：
• 🛡️ 自动检测并拦截广告消息
• 🔇 自动禁言发送广告的用户
• 📊 提供详细的拦截统计

**使用方法**：
1. 将本机器人添加到群组
2. 赋予机器人 **删除消息** 和 **限制用户** 权限
3. 机器人将自动开始工作

**命令列表**（管理员专用）：
/checkspam <文本> - 检测文本/回复消息是否为广告
/spamstats - 查看群组广告拦截统计
/help - 显示详细帮助
/killspam - 删除并禁言(回复消息,默认永久)
/learnspam - 学习为广告规则(回复消息)

⚠️ **注意**: 所有命令需要管理员权限才能使用
  `;
  await sendAutoDeleteMessage(telegram, chatId, welcomeText.trim());
}

async function cmdHelp(chatId, telegram) {
  const helpText = `
📖 **广告拦截机器人 - 使用帮助**

**🤖 自动功能**
添加到群组后，机器人会自动：
• 检测包含联系方式的消息（微信、QQ、电话等）
• 检测推广链接和诱导点击内容
• 检测广告关键词和重复刷屏
• 自动删除广告并禁言发送者

**📋 可用命令**

*管理员专用：*
• \`/checkspam <文本>\` - 检测文本/回复消息是否为广告
• \`/spamstats\` - 查看本群最近7天的拦截统计
• \`/banspam [用户ID]\` - 手动禁言用户（可回复消息）
• \`/banspam [用户ID] [分钟]\` - 指定禁言时长
• \`/unbanspam [用户ID]\` - 解除用户禁言
• \`/killspam [分钟]\` - 删除消息并禁言（回复目标消息，默认永久）
• \`/learnspam [描述]\` - 学习为广告规则（回复目标消息）
• \`/listrules\` - 查看自定义规则列表
• \`/delrule <规则ID>\` - 删除自定义规则

**⚙️ 检测规则**
• 外部联系方式（微信、QQ、电话）: +25~30分
• 推广链接（HTTP链接、@用户名）: +20分
• 广告关键词（多个关键词匹配）: +15分
• 诱导点击: +15分
• 重复刷屏: +10分

风险分数达到 **40分** 即判定为广告
  `;
  await sendAutoDeleteMessage(telegram, chatId, helpText.trim());
}

async function cmdCheck(chatId, message, args, telegram, detector) {
  let text = '';
  let targetUser = null;
  
  // 检查是否是回复消息
  if (message.reply_to_message) {
    const targetMessage = message.reply_to_message;
    targetUser = targetMessage.from;
    text = targetMessage.text || targetMessage.caption || '';
    
    if (!text) {
      await sendAutoDeleteMessage(telegram, chatId, '❌ 无法检测该消息（可能是纯媒体消息没有文本）');
      return;
    }
  } else if (args.length > 0) {
    // 直接提供文本检测
    text = args.join(' ');
  } else {
    await sendAutoDeleteMessage(
      telegram, chatId,
      '用法: \n' +
      '`/checkspam <要检测的文本>` - 检测指定文本\n' +
      '`/checkspam` (回复消息) - 检测回复的消息\n\n' +
      '示例: `/checkspam 加我微信 buy123`'
    );
    return;
  }

  const analysis = await detector.analyzeMessage(text, targetUser?.id);

  let resultText = '';
  
  // 如果是回复消息，显示发送者信息
  if (targetUser) {
    const safeUserName = targetUser.username ? `@${targetUser.username}` : escapeMarkdown(targetUser.first_name);
    resultText += `👤 **检测用户**: ${safeUserName}\n`;
    resultText += `🆔 **用户ID**: \`${targetUser.id}\`\n\n`;
  }
  
  // 转义检测文本中的特殊字符
  const safeText = escapeMarkdown(text.substring(0, 100));
  resultText += `📝 **检测文本**: \`${safeText}${text.length > 100 ? '...' : ''}\`\n\n`;
  
  if (analysis.is_spam) {
    resultText += `⚠️ **检测到广告内容**（风险分数: ${analysis.score} / 阈值: ${SPAM_THRESHOLD}）\n`;
    const safeRules = analysis.matched_rules.map(r => escapeMarkdown(r)).join(', ');
    resultText += `🎯 **命中规则**: ${safeRules}\n\n`;
    
    if (analysis.score >= SPAM_THRESHOLD) {
      resultText += `🔴 **结论**: 确认是广告，会被自动拦截`;
    } else {
      resultText += `🟡 **结论**: 疑似广告，需要管理员确认`;
    }
  } else {
    resultText += `✅ **消息正常**（风险分数: ${analysis.score} / 阈值: ${SPAM_THRESHOLD}）\n`;
    resultText += `🟢 **结论**: 不会被拦截`;
  }

  try {
    await sendAutoDeleteMessage(telegram, chatId, resultText, { parse_mode: 'Markdown' });
  } catch (e) {
    // Markdown 解析失败时使用纯文本
    console.warn(`Markdown 发送失败，使用纯文本: ${e.message}`);
    const plainText = resultText.replace(/[_*\[\]()~`>#+=|{}.!-]/g, '');
    await sendAutoDeleteMessage(telegram, chatId, plainText, { parse_mode: undefined });
  }
}

async function cmdStats(chatId, message, telegram, db) {
  if (message.chat.type === 'private') {
    await sendAutoDeleteMessage(telegram, chatId, '此命令只能在群组中使用。');
    return;
  }

  const stats = await db.getChatStats(chatId, 7);

  const text = `
📊 **广告拦截统计** (最近7天)

🚫 拦截广告数: ${stats.violation_count}
👤 违规用户数: ${stats.user_count}
⚡ 平均风险分数: ${stats.avg_risk_score}

机器人持续保护群组免受垃圾信息骚扰。
  `;
  await sendAutoDeleteMessage(telegram, chatId, text.trim());
}

async function cmdBan(chatId, message, args, telegram) {
  if (message.chat.type === 'private') {
    await sendAutoDeleteMessage(telegram, chatId, '此命令只能在群组中使用。');
    return;
  }

  let targetUserId = null;
  let muteMinutes = 60;

  // 检查是否是回复消息
  if (message.reply_to_message) {
    targetUserId = message.reply_to_message.from.id;
    if (args.length > 0) {
      const parsed = parseInt(args[0]);
      if (!isNaN(parsed)) {
        muteMinutes = parsed;
      }
    }
  } else if (args.length > 0) {
    targetUserId = parseInt(args[0]);
    if (args.length > 1) {
      const parsed = parseInt(args[1]);
      if (!isNaN(parsed)) {
        muteMinutes = parsed;
      }
    }
  }

  if (!targetUserId) {
    await sendAutoDeleteMessage(telegram, chatId, '请回复一条消息或提供用户ID。');
    return;
  }

  try {
    const untilDate = Math.floor(Date.now() / 1000) + muteMinutes * 60;
    await telegram.restrictChatMember(chatId, targetUserId, RESTRICTED_PERMISSIONS, untilDate);
    await sendAutoDeleteMessage(telegram, chatId, `✅ 已禁言用户 \`${targetUserId}\` ${muteMinutes} 分钟`);
  } catch (error) {
    await sendAutoDeleteMessage(telegram, chatId, `❌ 禁言失败: ${error.message}`);
  }
}

async function cmdUnban(chatId, message, args, telegram) {
  if (message.chat.type === 'private') {
    await sendAutoDeleteMessage(telegram, chatId, '此命令只能在群组中使用。');
    return;
  }

  let targetUserId = null;

  if (message.reply_to_message) {
    targetUserId = message.reply_to_message.from.id;
  } else if (args.length > 0) {
    targetUserId = parseInt(args[0]);
  }

  if (!targetUserId) {
    await sendAutoDeleteMessage(telegram, chatId, '请回复一条消息或提供用户ID。');
    return;
  }

  try {
    await telegram.restrictChatMember(chatId, targetUserId, FULL_PERMISSIONS, 0);
    await sendAutoDeleteMessage(telegram, chatId, `✅ 已解除用户 \`${targetUserId}\` 的禁言`);
  } catch (error) {
    await sendAutoDeleteMessage(telegram, chatId, `❌ 解除禁言失败: ${error.message}`);
  }
}

// 学习广告规则命令
async function cmdLearnSpam(chatId, message, args, telegram, db, detector) {
  // 检查是否是回复消息
  if (!message.reply_to_message) {
    await sendAutoDeleteMessage(
      telegram, chatId,
      '用法: 回复一条广告消息，然后发送 `/learnspam [描述]`\n' +
      '示例: 回复消息后发送 `/learnspam 约炮广告`'
    );
    return;
  }
  
  const targetMessage = message.reply_to_message;
  const targetUser = targetMessage.from;
  const spamText = targetMessage.text || targetMessage.caption || '';
  
  if (!spamText) {
    await sendAutoDeleteMessage(telegram, chatId, '❌ 无法获取消息内容（可能是媒体消息）');
    return;
  }
  
  // 获取描述（可选）
  const description = args.length > 0 ? args.join(' ') : '管理员手动标记的广告';
  
  // 提取关键词（提取最长的一段连续文字作为关键词）
  let keyword = spamText.replace(/\s+/g, ' ').trim();
  if (keyword.length > 50) {
    keyword = keyword.substring(0, 50); // 限制长度
  }
  
  // 添加到自定义规则，权重100直接判定为广告
  const success = await db.addCustomRule('keyword', keyword, 100, description, message.from.id);
  
  if (success) {
    // 重新加载规则
    await detector.loadCustomRules();
    
    // 转义描述
    const safeDescription = escapeMarkdown(description);
    
    try {
      await sendAutoDeleteMessage(
        telegram, chatId,
        `✅ 已学习新的广告规则！\n\n` +
        `描述: ${safeDescription}\n` +
        `权重: +100分（直接拦截）`,
        { parse_mode: 'Markdown' }
      );
    } catch (e) {
      console.warn(`Markdown 发送失败，使用纯文本: ${e.message}`);
    }
    
    // 1. 先删除被回复的目标消息（确保至少这条被删）
    try {
      await telegram.deleteMessage(chatId, targetMessage.message_id);
    } catch (e) {
      console.warn(`删除目标消息失败: ${e.message}`);
    }

    // 2. 删除该用户的所有追踪历史消息
    let deletedCount = 1; // 已删除目标消息
    try {
      const messageIds = await db.getUserRecentMessageIds(chatId, targetUser.id, 100);
      if (messageIds.length > 0) {
        // 过滤掉已删除的目标消息ID，避免重复
        const filteredIds = messageIds.filter(id => id !== targetMessage.message_id);
        if (filteredIds.length > 0) {
          const chunks = [];
          for (let i = 0; i < filteredIds.length; i += 100) {
            chunks.push(filteredIds.slice(i, i + 100));
          }
          for (const chunk of chunks) {
            try {
              await telegram.deleteMessages(chatId, chunk);
              deletedCount += chunk.length;
            } catch (e) {
              // 批量删除失败，逐条尝试
              for (const msgId of chunk) {
                try {
                  await telegram.deleteMessage(chatId, msgId);
                  deletedCount++;
                } catch (e2) {}
              }
            }
          }
        }
        // 清理已删除的消息追踪记录
        await db.cleanUserMessageTracking(chatId, targetUser.id);
      }
    } catch (e) {
      console.warn(`删除历史消息失败: ${e.message}`);
    }

    // 2. 永久禁言发送者
    let muteSuccess = false;
    try {
      const farFuture = Math.floor(Date.now() / 1000) + 366 * 24 * 60 * 60; // 接近永久
      await telegram.restrictChatMember(chatId, targetUser.id, RESTRICTED_PERMISSIONS, farFuture);
      muteSuccess = true;
    } catch (e) {
      console.warn(`禁言用户失败: ${e.message}`);
    }

    // 3. 发送通知（不艾特用户）
    let notifyText;
    if (muteSuccess) {
      notifyText = `✅ 已标记广告发送者\n🧹 已清理 ${deletedCount} 条历史消息\n🔇 已永久禁言`;
    } else {
      notifyText = `✅ 已标记广告发送者\n🧹 已清理 ${deletedCount} 条历史消息\n⚠️ （禁言操作失败，该用户可能是管理员）`;
    }

    try {
      await sendAutoDeleteMessage(telegram, chatId, notifyText, { parse_mode: 'Markdown' });
    } catch (e) {
      console.warn(`发送通知失败: ${e.message}`);
    }

    // 4. 记录到数据库
    await db.logViolation(
      targetUser.id,
      chatId,
      spamText,
      'learn_spam',
      100,
      ['admin_learn_rule']
    );
  } else {
    await sendAutoDeleteMessage(telegram, chatId, '❌ 添加规则失败，请稍后重试');
  }
}

// 列出所有自定义规则
async function cmdListRules(chatId, telegram, db) {
  const rules = await db.getCustomRules();
  
  if (rules.length === 0) {
    await sendAutoDeleteMessage(telegram, chatId, '📝 暂无自定义规则\n\n使用 `/learnspam` 添加新规则');
    return;
  }
  
  let text = `📝 自定义规则列表 (共 ${rules.length} 条)\n\n`;
  
  for (let i = 0; i < Math.min(rules.length, 20); i++) {
    const rule = rules[i];
    const safePattern = escapeMarkdown(rule.pattern.length > 30 ? rule.pattern.substring(0, 30) + '...' : rule.pattern);
    text += `${i + 1}. ID:${rule.id} ${safePattern}\n`;
    text += `   权重:${rule.weight} 使用:${rule.use_count}次\n`;
    if (rule.description) {
      text += `   备注:${escapeMarkdown(rule.description)}\n`;
    }
    text += '\n';
  }
  
  if (rules.length > 20) {
    text += `... 还有 ${rules.length - 20} 条规则\n`;
  }
  
  text += '\n删除规则: `/delrule <规则ID>`';
  
  try {
    await sendAutoDeleteMessage(telegram, chatId, text, { parse_mode: 'Markdown' });
  } catch (e) {
    console.warn(`Markdown 发送失败，使用纯文本: ${e.message}`);
    const plainText = text.replace(/[_*\[\]()~`>#+=|{}.!-]/g, '');
    await sendAutoDeleteMessage(telegram, chatId, plainText, { parse_mode: undefined });
  }
}

// 删除自定义规则
async function cmdDelRule(chatId, args, telegram, db, detector) {
  if (args.length === 0) {
    await sendAutoDeleteMessage(telegram, chatId, '用法: `/delrule <规则ID>`\n使用 `/listrules` 查看规则ID');
    return;
  }
  
  const ruleId = parseInt(args[0]);
  if (isNaN(ruleId)) {
    await sendAutoDeleteMessage(telegram, chatId, '❌ 规则ID必须是数字');
    return;
  }
  
  const success = await db.deleteCustomRule(ruleId);
  
  if (success) {
    await detector.loadCustomRules();
    await sendAutoDeleteMessage(telegram, chatId, `✅ 已删除规则 ID:${ruleId}`);
  } else {
    await sendAutoDeleteMessage(telegram, chatId, '❌ 删除失败，请检查规则ID');
  }
}

// 手动杀广告命令 - 直接删除消息并禁言（默认永久）
async function cmdKillSpam(chatId, message, args, telegram, db, detector) {
  if (message.chat.type === 'private') {
    await sendAutoDeleteMessage(telegram, chatId, '此命令只能在群组中使用。');
    return;
  }

  // 检查是否是回复消息
  if (!message.reply_to_message) {
    await sendAutoDeleteMessage(
      telegram, chatId,
      '用法: 回复一条要删除的广告消息，然后发送 `/killspam [禁言分钟数]`\n' +
      '示例: \n' +
      '`/killspam` - 永久禁言（默认）\n' +
      '`/killspam 120` - 禁言2小时'
    );
    return;
  }

  const targetMessage = message.reply_to_message;
  const targetUser = targetMessage.from;
  let isPermanent = true; // 默认永久禁言
  let muteMinutes = 0;

  // 解析禁言时长参数
  if (args.length > 0) {
    const parsed = parseInt(args[0]);
    if (!isNaN(parsed) && parsed > 0) {
      isPermanent = false;
      muteMinutes = parsed;
    }
  }

  try {
    // 1. 删除目标消息
    await telegram.deleteMessage(chatId, targetMessage.message_id);

    // 2. 禁言发送者（默认永久）
    let muteSuccess = false;
    try {
      if (isPermanent) {
        // 永久禁言：until_date 设为 366 天（Telegram 允许的最大值接近永久）
        const farFuture = Math.floor(Date.now() / 1000) + 366 * 24 * 60 * 60;
        await telegram.restrictChatMember(chatId, targetUser.id, RESTRICTED_PERMISSIONS, farFuture);
      } else {
        // 限时禁言
        const untilDate = Math.floor(Date.now() / 1000) + muteMinutes * 60;
        await telegram.restrictChatMember(chatId, targetUser.id, RESTRICTED_PERMISSIONS, untilDate);
      }
      muteSuccess = true;
    } catch (e) {
      console.warn(`禁言用户失败: ${e.message}`);
    }

    // 3. 记录到数据库
    const messageText = targetMessage.text || targetMessage.caption || '[媒体消息]';
    await db.logViolation(
      targetUser.id,
      chatId,
      messageText,
      'manual_kill',
      100, // 手动处理给满分
      ['manual_admin_kill']
    );

    // 4. 发送通知（不艾特用户）
    let notifyText;
    if (muteSuccess) {
      const durationText = isPermanent ? '永久' : `${muteMinutes} 分钟`;
      notifyText = `✅ 已手动清理广告\n⏱ 禁言时长: ${durationText}`;
    } else {
      notifyText = `✅ 已手动清理广告\n⚠️ （禁言操作失败，该用户可能是管理员）`;
    }

    try {
      await sendAutoDeleteMessage(telegram, chatId, notifyText, { parse_mode: 'Markdown' });
    } catch (e) {
      console.warn(`Markdown 发送失败，使用纯文本: ${e.message}`);
      await sendAutoDeleteMessage(telegram, chatId, notifyText, { parse_mode: undefined });
    }

  } catch (error) {
    console.error(`手动杀广告失败: ${error.message}`);
    await sendAutoDeleteMessage(telegram, chatId, `❌ 操作失败: ${error.message}`);
  }
}
