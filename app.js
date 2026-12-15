/* DSE 數學衝刺 — application logic */
(function () {
  'use strict';

  const DATA = window.APP_DATA;
  const UNITS = DATA.units.slice();
  const UMAP = {};
  UNITS.forEach(u => { UMAP[u.id] = u; });
  const QMAP = {};
  UNITS.forEach(u => u.questions.forEach(q => {
    QMAP[qid(q)] = Object.assign({}, q, { unitId: u.id, unitName: u.name_zh });
  }));

  const KEY = 'dse_math_review_v1';
  const STEPS = [1, 3, 7, 15]; // spaced-repetition intervals (days)
  const ACH = [
    { id: 'first_step', icon: '🚀', name: '第一步', desc: '完成首次打卡測試' },
    { id: 'streak3', icon: '🔥', name: '三日連鎖', desc: '連續打卡 3 天' },
    { id: 'streak7', icon: '🔥', name: '一週不輟', desc: '連續打卡 7 天' },
    { id: 'century', icon: '💯', name: '百題斬', desc: '累計答對 100 題' },
    { id: 'perfect1', icon: '🏆', name: '完美首秀', desc: '任一單元 100% 正確率' },
    { id: 'master5', icon: '👑', name: '五單元精通', desc: '精通 5 個單元' },
    { id: 'mistake10', icon: '🧹', name: '錯題清道夫', desc: '錯題重測答對 10 題' },
    { id: 'allclear', icon: '🌈', name: '全單元洗禮', desc: '完成全部 20 個單元練習' }
  ];

  let R = { view: 'home', unitId: null, count: 10, quiz: null, result: null, mfilter: 'all' };

  /* ---------------- utilities ---------------- */
  function qid(q) { return q.year + '-' + q.section + '-' + q.qnum; }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmt(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function today() { return fmt(new Date()); }
  function addDays(n, from) { const d = from ? new Date(from) : new Date(); d.setDate(d.getDate() + n); return fmt(d); }
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function esc(s) {
    if (s == null) return '';
    return String(s).split(/(\$[^$]+\$)/g).map(p => {
      if (p.length > 2 && p.charAt(0) === '$' && p.charAt(p.length - 1) === '$') return p;
      return p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }).join('');
  }
  function toast(msg) {
    const w = document.getElementById('toastWrap');
    const el = document.createElement('div');
    el.className = 'toast'; el.textContent = msg;
    w.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(30px)'; el.style.transition = '.3s'; setTimeout(() => el.remove(), 320); }, 3200);
  }
  function levelInfo() {
    const lv = Math.floor(S.xp / 400) + 1;
    const cur = S.xp % 400;
    return { lv, cur, pct: Math.round(cur / 400 * 100) };
  }
  function accColor(a) {
    if (!a) return '#cbd5e1';
    if (a >= 100) return '#059669';
    if (a >= 80) return '#10b981';
    if (a >= 60) return '#f59e0b';
    if (a >= 40) return '#fb923c';
    return '#ef4444';
  }
  function catClass(cat) {
    if (cat.indexOf('數與代數') >= 0) return 'cat-NA';
    if (cat.indexOf('度量') >= 0) return 'cat-MSS';
    if (cat.indexOf('數據') >= 0) return 'cat-DH';
    return 'cat-ADV';
  }
  function catShort(cat) {
    if (cat.indexOf('數與代數') >= 0) return '數與代數';
    if (cat.indexOf('度量') >= 0) return '度量、圖形與空間';
    if (cat.indexOf('數據') >= 0) return '數據處理';
    return '進階學習';
  }

  /* ---------------- state ---------------- */
  function defState() {
    return { version: 1, checkins: [], streak: 0, lastCheckin: null, xp: 0, sessions: [], units: {}, mistakes: {}, achievements: [] };
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defState();
      const o = JSON.parse(raw);
      return Object.assign(defState(), o);
    } catch (e) { return defState(); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  let S = load();

  function stats() {
    let q = 0, c = 0;
    S.sessions.forEach(s => { q += s.total || 0; c += s.correct || 0; });
    return { q, c, acc: q ? Math.round(c / q * 100) : 0 };
  }
  function masteredCount() { return Object.values(S.units).filter(u => u.mastered).length; }
  function allMistakes() { return Object.values(S.mistakes); }
  function dueMistakes() { const t = today(); return allMistakes().filter(m => !m.mastered && m.nextReview <= t); }
  function mistakeList(filter) {
    const t = today();
    let arr = allMistakes();
    if (filter === 'due') arr = arr.filter(m => !m.mastered && m.nextReview <= t);
    else if (filter === 'done') arr = arr.filter(m => m.mastered);
    return arr.sort((a, b) => (a.nextReview < b.nextReview ? -1 : a.nextReview > b.nextReview ? 1 : 0));
  }

  function award(id) {
    if (S.achievements.indexOf(id) >= 0) return;
    const a = ACH.find(x => x.id === id);
    if (!a) return;
    S.achievements.push(id);
    toast('🏅 解鎖成就：' + a.name);
  }
  function checkAch() {
    const st = stats();
    if (S.sessions.length >= 1) award('first_step');
    if (S.streak >= 3) award('streak3');
    if (S.streak >= 7) award('streak7');
    if (st.c >= 100) award('century');
    if (Object.values(S.units).some(u => u.mastered)) award('perfect1');
    if (masteredCount() >= 5) award('master5');
    if (Object.values(S.mistakes).reduce((a, m) => a + (m.right || 0), 0) >= 10) award('mistake10');
    if (Object.keys(S.units).length >= 20) award('allclear');
  }
  function checkin(silent) {
    const t = today();
    if (S.checkins.indexOf(t) >= 0) { if (!silent) toast('今日已打卡 ✅'); return false; }
    S.checkins.push(t);
    S.streak = S.checkins.indexOf(addDays(-1)) >= 0 ? (S.streak || 0) + 1 : 1;
    S.lastCheckin = t;
    S.xp += 30;
    if (!silent) toast('✅ 打卡成功！連續 ' + S.streak + ' 天，+30 XP');
    checkAch(); save(); updateTop();
    return true;
  }

  /* ---------------- MathJax ---------------- */
  let mjReady = false, mjQueue = [];
  function ts(root) {
    if (!root) return;
    if (mjReady && window.MathJax && MathJax.typesetPromise) {
      try { MathJax.typesetPromise([root]).catch(() => {}); } catch (e) {}
    } else mjQueue.push(root);
  }
  function flushMath() {
    if (!mjReady) return;
    mjQueue.splice(0).forEach(el => ts(el));
  }
  if (window.MathJax && window.MathJax.startup && window.MathJax.startup.promise) {
    window.MathJax.startup.promise.then(() => { mjReady = true; flushMath(); });
  } else {
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      if (window.MathJax && window.MathJax.startup && window.MathJax.startup.promise) {
        clearInterval(timer);
        window.MathJax.startup.promise.then(() => { mjReady = true; flushMath(); });
      } else if (tries > 100) clearInterval(timer);
    }, 30);
  }

  /* ---------------- topbar ---------------- */
  function updateTop() {
    const li = levelInfo();
    document.getElementById('streakVal').textContent = S.streak || 0;
    document.getElementById('levelVal').textContent = 'Lv.' + li.lv;
    document.getElementById('xpFill').style.width = li.pct + '%';
    const due = dueMistakes().length;
    const badge = document.getElementById('dueBadge');
    badge.textContent = due;
    badge.classList.toggle('zero', due === 0);
    const cb = document.getElementById('checkinBtn');
    const done = S.checkins.indexOf(today()) >= 0;
    cb.textContent = done ? '✅ 已打卡' : '✅ 今日打卡';
    cb.classList.toggle('done', done);
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.nav === R.view || (R.view === 'unit' && b.dataset.nav === 'units')));
  }

  /* ---------------- shared components ---------------- */
  function lineChart(data, w, h) {
    w = w || 640; h = h || 190;
    if (!data || data.length < 2) return '<div class="muted tiny" style="padding:26px 4px;">完成至少 2 次測試後，這裡會顯示你的正確率成長曲線 📈</div>';
    data = data.slice(-12);
    const pad = 34;
    const xs = data.map((d, i) => pad + i * (w - 2 * pad) / (data.length - 1));
    const ys = data.map(d => h - pad - (d.acc / 100) * (h - 2 * pad));
    const pts = xs.map((x, i) => x + ',' + ys[i]).join(' ');
    const area = 'M' + xs[0] + ',' + (h - pad) + ' L' + pts.split(' ').join(' L') + ' L' + xs[xs.length - 1] + ',' + (h - pad) + ' Z';
    let grid = '';
    [0, 50, 100].forEach(v => {
      const y = h - pad - (v / 100) * (h - 2 * pad);
      grid += '<line x1="' + pad + '" y1="' + y + '" x2="' + (w - pad) + '" y2="' + y + '" stroke="#eef1f6" stroke-width="1"/>';
      grid += '<text x="' + (pad - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="#94a3b8">' + v + '</text>';
    });
    let dots = '';
    xs.forEach((x, i) => {
      dots += '<circle cx="' + x + '" cy="' + ys[i] + '" r="4.5" fill="#fff" stroke="' + accColor(data[i].acc) + '" stroke-width="2.5"/>';
      dots += '<text x="' + x + '" y="' + (ys[i] - 11) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + accColor(data[i].acc) + '">' + data[i].acc + '</text>';
      dots += '<text x="' + x + '" y="' + (h - 12) + '" text-anchor="middle" font-size="9" fill="#94a3b8">' + esc(data[i].label) + '</text>';
    });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block;">' +
      '<defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#6366f1" stop-opacity=".28"/><stop offset="100%" stop-color="#6366f1" stop-opacity="0"/></linearGradient></defs>' +
      grid + '<path d="' + area + '" fill="url(#ag)"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="#4f46e5" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>' + dots + '</svg>';
  }
  function unitCard(u) {
    const us = S.units[u.id];
    const best = us ? us.best : 0;
    let status = 'new', label = '未開始';
    if (us && us.mastered) { status = 'mastered'; label = '已精通'; }
    else if (us && us.attempts) { status = 'doing'; label = '練習中'; }
    const qn = u.questions.length;
    return '<div class="card unit-card" data-action="open-unit" data-id="' + u.id + '">' +
      '<div class="u-top"><span class="u-num">UNIT ' + pad2(u.id) + '</span><span class="u-status ' + status + '">' + label + '</span></div>' +
      '<h3 class="u-name">' + esc(u.name_zh) + '</h3>' +
      '<div><span class="u-cat ' + catClass(u.category) + '" style="padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;">' + catShort(u.category) + '</span></div>' +
      '<div class="u-bar"><div style="width:' + best + '%;background:' + accColor(best) + ';"></div></div>' +
      '<div class="u-meta"><span>真題 ' + qn + ' 題</span><span>最佳 ' + (us ? best + '%' : '—') + '</span></div>' +
      '</div>';
  }
  function statCard(icon, cls, num, label) {
    return '<div class="card stat-card"><div class="stat-ico ' + cls + '">' + icon + '</div><div><div class="stat-num">' + num + '</div><div class="stat-label">' + label + '</div></div></div>';
  }

  /* ---------------- views ---------------- */
  function viewHome() {
    const st = stats(), li = levelInfo(), mc = masteredCount();
    const h = new Date().getHours();
    const greet = h < 11 ? '早上好' : h < 18 ? '午安' : '晚上好';
    const done = S.checkins.indexOf(today()) >= 0;
    const trend = S.sessions.slice(-8).map(s => ({ label: s.mode === 'mistake' ? '錯題' : 'U' + s.unitId, acc: s.acc }));
    return '' +
      '<div class="hero"><div class="hero-top"><div><h1>' + greet + '，準備好衝刺了嗎？</h1>' +
      '<p>14 年真題、20 個單元、' + DATA.overall.totalQuestions + ' 道選擇題 —— 每一次打卡，都讓你更接近摘星。</p></div>' +
      '<div class="hero-actions"><button class="hero-btn" data-nav="units">📚 開始複習</button>' +
      '<button class="hero-btn ghost" data-action="start-mistake">📕 錯題重測</button></div></div>' +
      '<div class="hero-stats"><div class="hero-stat"><b>' + (S.streak || 0) + ' 天</b><span>連續打卡</span></div>' +
      '<div class="hero-stat"><b>' + st.c + ' 題</b><span>累計答對</span></div>' +
      '<div class="hero-stat"><b>' + mc + '/20</b><span>精通單元</span></div>' +
      '<div class="hero-stat"><b>Lv.' + li.lv + '</b><span>目前等級</span></div></div></div>' +

      '<div class="stat-grid">' +
      statCard('📝', 'bg-indigo c-indigo', st.q, '累計作答題數') +
      statCard('🎯', 'bg-green c-green', st.acc + '%', '整體正確率') +
      statCard('🔥', 'bg-amber c-amber', S.streak || 0, '連續打卡天數') +
      statCard('⭐', 'bg-purple c-purple', S.xp, '累積經驗值 XP') + '</div>' +

      '<div class="card chart-card" style="margin-bottom:20px;"><h2 class="section-title"><span class="dot"></span>正確率成長曲線</h2>' +
      '<div class="chart-wrap">' + lineChart(trend, 680, 190) + '</div></div>' +

      '<h2 class="section-title"><span class="dot"></span>20 個學習單元 <span class="muted tiny" style="font-weight:500;">（點擊單元 → 先複習重點，再開始打卡測試）</span></h2>' +
      '<div class="unit-grid">' + UNITS.map(unitCard).join('') + '</div>';
  }

  function viewUnits() {
    return '<div class="page-head"><h1>📚 單元練習</h1><p>按照 20 個官方學習單元逐一練習。每個單元先複習重點公式與考點，點擊開始後進入打卡測試。</p></div>' +
      '<div class="unit-grid">' + UNITS.map(unitCard).join('') + '</div>';
  }

  function viewUnit(uid) {
    const u = UMAP[uid];
    if (!u) return '<div class="empty-state">找不到此單元</div>';
    const us = S.units[uid];
    const hasQ = u.questions.length > 0;
    const counts = [5, 10, 20, 'all'];
    return '<button class="back-link" data-nav="units">← 返回單元列表</button>' +
      '<div class="card review-head"><div class="rh-top"><div>' +
      '<span class="u-num">UNIT ' + pad2(u.id) + '</span>' +
      '<div class="rh-title">' + esc(u.name_zh) + '</div>' +
      '<div class="rh-sub">' + esc(u.name_en) + '</div></div>' +
      '<div style="text-align:right;"><span class="u-cat ' + catClass(u.category) + '" style="padding:5px 12px;border-radius:8px;font-size:12px;font-weight:700;">' + catShort(u.category) + '</span>' +
      '<div class="tiny muted" style="margin-top:8px;">' + esc(u.importance) + '</div></div></div>' +
      '<div class="rh-info"><span class="info-pill">📊 ' + esc(u.stats) + '</span>' +
      '<span class="info-pill">📈 ' + esc(u.trend) + '</span></div></div>' +

      '<div class="review-grid"><div class="review-col">' +
      '<div class="card review-card"><h2 class="section-title"><span class="dot"></span>核心考點頻率（歷年真題）</h2>' +
      (u.freq.length ? '<div class="freq-list">' + u.freq.map((f, i) =>
        '<div class="freq-row"><div class="freq-rank">' + (i + 1) + '</div><div class="freq-name">' + esc(f.name) + '</div>' +
        '<span class="freq-count"><b>' + f.count + '</b> 題</span><span class="rate-pill">' + esc(f.rate) + '</span></div>').join('') + '</div>'
        : '<p class="muted">本單元不設獨立選擇題，著重探究思維。</p>') + '</div>' +

      '<div class="card review-card"><h2 class="section-title"><span class="dot"></span>考試側重點與命題規律</h2>' +
      '<ul class="bullet-list">' + u.focus.map(f => '<li>' + esc(f) + '</li>').join('') + '</ul></div>' +

      '<div class="card review-card"><div class="strategy-box"><b>💡 實戰搶分策略</b><br>' + esc(u.strategy || '—') + '</div></div>' +
      '</div><div class="review-col">' +

      '<div class="card review-card"><h2 class="section-title"><span class="dot"></span>必記公式與關鍵式</h2>' +
      (u.formulas.length ? '<div class="formula-chips">' + u.formulas.map(f => '<span class="formula-chip">$' + f + '$</span>').join('') + '</div>'
        : '<p class="muted tiny">本單元的關鍵公式已融入右上方「命題規律」的說明中，請一併複習。</p>') + '</div>' +

      '<div class="card review-card"><h2 class="section-title" style="--dot-color:var(--red);"><span class="dot" style="background:var(--red);"></span>常見失分陷阱</h2>' +
      '<ul class="bullet-list trap">' + u.traps.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul></div>' +

      '<div class="card review-card"><h2 class="section-title"><span class="dot"></span>你的學習狀態</h2>' +
      '<div class="tiny" style="display:flex;flex-direction:column;gap:7px;">' +
      '<div>測試次數：<b>' + (us ? us.attempts : 0) + '</b> 次</div>' +
      '<div>累計作答：<b>' + (us ? us.total : 0) + '</b> 題</div>' +
      '<div>最佳正確率：<b style="color:' + accColor(us ? us.best : 0) + ';">' + (us ? us.best + '%' : '—') + '</b></div>' +
      '<div>狀態：<b>' + (us && us.mastered ? '🏆 已精通' : us && us.attempts ? '練習中' : '尚未開始') + '</b></div></div></div>' +
      '</div></div>' +

      '<div class="card start-bar"><div class="count-select"><span>本場題數</span>' +
      counts.map(c => '<button class="count-btn ' + (R.count === c ? 'active' : '') + '" data-action="set-count" data-count="' + c + '">' + (c === 'all' ? '全部' : c + ' 題') + '</button>').join('') +
      '</div><button class="big-start" data-action="start-unit" data-id="' + u.id + '" ' + (hasQ ? '' : 'disabled') + '>' +
      (hasQ ? '▶ 開始打卡測試' : '本單元無選擇題') + '</button></div>';
  }

  function startQuiz(mode, unitId, onlyId) {
    let qs, name;
    if (mode === 'unit') {
      const u = UMAP[unitId];
      let list = shuffle(u.questions);
      if (R.count !== 'all') list = list.slice(0, R.count);
      qs = list.map(q => ({ q: q, id: qid(q), unitId: u.id, sub: q.subtopic, note: q.focus_note }));
      name = u.name_zh;
    } else {
      let list;
      if (onlyId) {
        const m = S.mistakes[onlyId];
        list = m ? [m] : [];
      } else {
        const due = dueMistakes();
        list = due.length ? due : allMistakes();
      }
      qs = list.map(m => {
        const q = QMAP[m.qid];
        if (!q) return null;
        return { q: q, id: m.qid, unitId: m.unitId, sub: m.subtopic, note: m.focusNote };
      }).filter(Boolean);
      name = '錯題重測';
    }
    if (!qs.length) { toast('目前沒有可重測的題目'); return; }
    R.quiz = { mode, unitId: unitId || null, name, qs, idx: 0, correct: 0, results: [], answered: false, selected: null, start: Date.now() };
    R.view = 'quiz'; render();
  }

  function viewQuiz() {
    const Q = R.quiz;
    if (!Q) return '<div class="empty-state">測試階段已結束</div>';
    const cur = Q.qs[Q.idx];
    const q = cur.q;
    const pct = Math.round(Q.idx / Q.qs.length * 100);
    const opts = ['A', 'B', 'C', 'D'];
    let feedback = '';
    if (Q.answered) {
      const ok = Q.selected === q.answer;
      const trap = (UMAP[cur.unitId] && UMAP[cur.unitId].traps.length) ? UMAP[cur.unitId].traps[0] : '';
      feedback = '<div class="feedback ' + (ok ? 'ok' : 'no') + '">' +
        '<div class="fb-head">' + (ok ? '✅ 答對了！' : '❌ 答錯了，別氣餒') + '</div>' +
        '<div class="fb-line"><b>正確答案：</b>' + q.answer + (ok ? '' : '　（你選了 ' + Q.selected + '）') + '</div>' +
        '<div class="fb-line"><span class="fb-tag">考點</span>' + esc(cur.sub || '—') + '</div>' +
        '<div class="fb-line"><span class="fb-tag" style="color:var(--red);border-color:#fecaca;">考點反饋</span>' + esc(cur.note || '回想本單元的關鍵公式與定義。') + '</div>' +
        (trap ? '<div class="fb-line muted tiny">⚠ 易錯提醒：' + esc(trap) + '</div>' : '') +
        '</div><button class="quiz-next" data-action="next">' + (Q.idx + 1 === Q.qs.length ? '查看結果 →' : '下一題 →') + '</button>';
    }
    return '<div class="quiz-wrap"><div class="quiz-top"><button class="back-link" style="margin:0;" data-action="quit-quiz">← 退出</button>' +
      '<div class="quiz-progress"><div style="width:' + pct + '%;"></div></div>' +
      '<div class="quiz-count">第 ' + (Q.idx + 1) + ' / ' + Q.qs.length + ' 題</div></div>' +
      '<div class="card quiz-card"><div class="q-badges">' +
      '<span class="q-badge unit">UNIT ' + pad2(cur.unitId) + ' · ' + esc(Q.name) + '</span>' +
      '<span class="q-badge sub">' + esc(cur.sub || '考點') + '</span>' +
      '<span class="q-badge">' + q.year + ' 年 ' + (q.section === 'A' ? '甲部' : '乙部') + ' Q' + q.qnum + '</span>' +
      (q.is_ks3_foundation ? '<span class="q-badge">初中銜接</span>' : '') + '</div>' +
      '<div class="q-text">' + esc(q.question) + '</div>' +
      '<div class="q-options">' + opts.map(o => {
        let cls = 'opt';
        if (Q.answered) {
          if (o === q.answer) cls += ' correct';
          else if (o === Q.selected) cls += ' wrong';
        }
        return '<button class="' + cls + '" data-action="answer" data-opt="' + o + '" ' + (Q.answered ? 'disabled' : '') + '>' +
          '<span class="opt-key">' + o + '</span><span>' + esc(q.options[o]) + '</span></button>';
      }).join('') + '</div>' + feedback + '</div>' +
      '<p class="tiny muted" style="text-align:center;margin-top:12px;">提示：可按鍵盤 1 / 2 / 3 / 4 快速選擇答案</p></div>';
  }

  function viewResult() {
    const r = R.result;
    if (!r) return '<div class="empty-state">尚無測驗結果</div>';
    const C = 2 * Math.PI * 70;
    const off = C * (1 - r.acc / 100);
    const wrongs = r.results.filter(x => !x.ok);
    const praiseTexts = [
      '你在本單元的每一次判斷都精準無誤，這是真正掌握的表現！保持這個節奏，DSE 摘星指日可待。',
      '100% 全對！你不只是記住了公式，更能靈活運用在每一道真題上。這份實力，值得為自己熱烈鼓掌。',
      '完美收官！本單元的考點與陷阱都被你逐一攻克。把這股氣勢帶到下一個單元吧！'
    ];
    return '<div class="result-wrap">' +
      '<div class="score-ring ' + (r.perfect ? 'perfect' : '') + '"><svg width="172" height="172" viewBox="0 0 172 172">' +
      '<circle class="ring-bg" cx="86" cy="86" r="70" fill="none" stroke-width="13"/>' +
      '<circle class="ring-fg" cx="86" cy="86" r="70" fill="none" stroke-width="13" stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + off + '"/>' +
      '</svg><div class="score-middle"><b style="color:' + accColor(r.acc) + ';">' + r.acc + '%</b><span>正確率</span></div></div>' +
      '<h1 class="result-title">' + (r.perfect ? '🏆 完美表現！' : r.acc >= 80 ? '👏 表現出色！' : '💪 繼續加油！') + '</h1>' +
      '<p class="result-sub">' + esc(r.name) + ' · ' + (r.mode === 'mistake' ? '錯題重測' : '打卡測試') + '</p>' +
      '<div class="result-stats"><div class="result-stat"><b>' + r.total + '</b><span>作答題數</span></div>' +
      '<div class="result-stat"><b style="color:var(--green);">' + r.correct + '</b><span>答對</span></div>' +
      '<div class="result-stat"><b style="color:var(--red);">' + (r.total - r.correct) + '</b><span>答錯（已記入錯題本）</span></div></div>' +
      (r.perfect ? '<div class="praise"><h3>🎉 表揚！' + esc(r.name) + ' 成功率 100%</h3><p>' + praiseTexts[Math.floor(Math.random() * praiseTexts.length)] + '</p></div>' : '') +
      (wrongs.length ? '<div class="card card-pad wrong-list"><h2 class="section-title" style="--x:0;"><span class="dot" style="background:var(--red);"></span>錯題回顧（已自動記入錯題本）</h2>' +
        wrongs.map(w => {
          const q = QMAP[w.id];
          if (!q) return '';
          return '<div class="wrong-item"><div class="wi-head"><span class="q-badge unit">U' + pad2(q.unitId) + '</span><span class="q-badge">' + q.year + ' Q' + q.qnum + '</span></div>' +
            '<div class="wi-q">' + esc(q.question) + '</div>' +
            '<div class="wi-note">考點：' + esc(q.subtopic) + '　|　' + esc(q.focus_note) + '</div></div>';
        }).join('') + '</div>' : '') +
      '<div class="result-actions">' +
      '<button class="btn primary" data-nav="home">🏠 返回首頁</button>' +
      (r.mode === 'unit' ? '<button class="btn ghost" data-action="retry-unit" data-id="' + r.unitId + '">🔁 再測一次</button>' : '') +
      '<button class="btn green" data-action="start-mistake">📕 錯題重測</button></div></div>';
  }

  function viewMistakes() {
    const due = dueMistakes().length;
    const list = mistakeList(R.mfilter);
    const tabs = [['all', '全部'], ['due', '待重測'], ['done', '已掌握']];
    const t = today();
    return '<div class="page-head"><h1>📕 錯題本</h1><p>答錯的題目會自動收錄，並依「1 → 3 → 7 → 15 天」的間隔安排重測；連續答對即逐步掌握。</p></div>' +
      '<div class="mistake-tools"><div class="filter-tabs">' + tabs.map(x =>
        '<button class="filter-tab ' + (R.mfilter === x[0] ? 'active' : '') + '" data-action="filter" data-filter="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
      '<div style="display:flex;align-items:center;gap:12px;"><span class="tiny muted">待重測 ' + due + ' 題</span>' +
      '<button class="btn primary" data-action="start-mistake">' + (due ? '▶ 開始錯題重測' : '▶ 重測所有錯題') + '</button></div></div>' +
      (list.length ? '<div class="mistake-list">' + list.map(m => {
        const q = QMAP[m.qid];
        if (!q) return '';
        const isDue = !m.mastered && m.nextReview <= t;
        let status = 'done', label = '已掌握';
        if (!m.mastered) { status = isDue ? 'due' : 'wait'; label = isDue ? '待重測' : m.nextReview + ' 重測'; }
        return '<div class="card mistake-item"><div class="mi-left">' +
          '<div class="mi-top"><span class="q-badge unit">U' + pad2(m.unitId) + '</span><span class="q-badge sub">' + esc(m.subtopic || '考點') + '</span><span class="q-badge">' + q.year + ' Q' + q.qnum + '</span></div>' +
          '<div class="mi-q">' + esc(q.question) + '</div>' +
          '<div class="mi-note">💡 ' + esc(m.focusNote || q.focus_note) + '</div></div>' +
          '<div class="mi-right"><span class="mi-status ' + status + '">' + label + '</span>' +
          '<div class="mi-count">錯 ' + m.wrong + ' 次 · 對 ' + (m.right || 0) + ' 次</div>' +
          '<button class="mini-btn" data-action="retest-one" data-id="' + m.qid + '">重測此題</button></div></div>';
      }).join('') + '</div>' :
        '<div class="card empty-state"><div class="es-ico">✨</div><h3>這裡還沒有錯題</h3><p>完成一次單元測試後，答錯的題目會自動出現在這裡。</p></div>');
  }

  function viewGrowth() {
    const st = stats(), li = levelInfo();
    const trend = S.sessions.slice(-12).map(s => ({ label: s.mode === 'mistake' ? '錯題' : 'U' + s.unitId, acc: s.acc }));
    const hist = S.sessions.slice().reverse().slice(0, 15);
    return '<div class="page-head"><h1>📈 成長紀錄</h1><p>記錄每一次打卡、正確率變化與成就解鎖 —— 看得見的進步，就是最好的激勵。</p></div>' +
      '<div class="stat-grid">' +
      statCard('📝', 'bg-indigo c-indigo', st.q, '累計作答') +
      statCard('🎯', 'bg-green c-green', st.acc + '%', '整體正確率') +
      statCard('🏆', 'bg-amber c-amber', masteredCount(), '精通單元') +
      statCard('⭐', 'bg-purple c-purple', S.xp, 'XP · Lv.' + li.lv) + '</div>' +

      '<div class="card chart-card" style="margin-bottom:16px;"><h2 class="section-title"><span class="dot"></span>正確率成長曲線（最近 12 場）</h2>' +
      '<div class="chart-wrap">' + lineChart(trend, 760, 210) + '</div></div>' +

      '<div class="card chart-card" style="margin-bottom:16px;"><h2 class="section-title"><span class="dot"></span>20 單元掌握度地圖</h2>' +
      '<div class="heat-grid">' + UNITS.map(u => {
        const us = S.units[u.id];
        const best = us ? us.best : 0;
        const col = accColor(best);
        const txt = best ? '#fff' : '#94a3b8';
        return '<div class="heat-cell" data-action="open-unit" data-id="' + u.id + '" style="background:' + col + ';color:' + txt + ';" title="' + esc(u.name_zh) + '">' +
          '<span style="font-size:12px;">U' + pad2(u.id) + '</span><span style="font-size:10px;">' + (best ? best + '%' : '—') + '</span></div>';
      }).join('') + '</div></div>' +

      '<div class="card chart-card" style="margin-bottom:16px;"><h2 class="section-title"><span class="dot"></span>成就勳章（激勵模式）</h2>' +
      '<div class="ach-grid">' + ACH.map(a => {
        const un = S.achievements.indexOf(a.id) >= 0;
        return '<div class="ach ' + (un ? 'unlocked' : '') + '"><div class="ach-ico">' + a.icon + '</div>' +
          '<div class="ach-name">' + a.name + '</div><div class="ach-desc">' + (un ? '已解鎖 ✓' : a.desc) + '</div></div>';
      }).join('') + '</div></div>' +

      '<div class="card chart-card"><h2 class="section-title"><span class="dot"></span>近期測試紀錄</h2>' +
      (hist.length ? '<table class="hist-table"><thead><tr><th>日期</th><th>內容</th><th>模式</th><th>題數</th><th>答對</th><th>正確率</th></tr></thead><tbody>' +
        hist.map(s => '<tr><td>' + s.date + '</td><td>' + (s.mode === 'mistake' ? '錯題重測' : 'Unit ' + pad2(s.unitId) + ' · ' + esc(s.name || '')) + '</td>' +
          '<td>' + (s.mode === 'mistake' ? '錯題' : '打卡測試') + '</td><td>' + s.total + '</td><td>' + s.correct + '</td>' +
          '<td><span class="acc-badge" style="background:' + accColor(s.acc) + '22;color:' + accColor(s.acc) + ';">' + s.acc + '%</span></td></tr>').join('') +
        '</tbody></table>' : '<p class="muted">完成第一次測試後，紀錄會顯示在這裡。</p>') + '</div>';
  }

  /* ---------------- flow ---------------- */
  function updateMistake(cur, ok) {
    const id = cur.id;
    if (ok) {
      const m = S.mistakes[id];
      if (!m) return;
      m.right = (m.right || 0) + 1;
      m.lastRight = today();
      // step = consecutive correct retests; 1→1d, 2→3d, 3→7d, 4→15d & mastered
      m.step = Math.min((m.step || 0) + 1, STEPS.length);
      m.nextReview = addDays(STEPS[Math.min(m.step, STEPS.length) - 1]);
      if (m.step >= STEPS.length) m.mastered = true;
    } else {
      let m = S.mistakes[id];
      if (!m) {
        m = { qid: id, unitId: cur.unitId, subtopic: cur.sub, focusNote: cur.note, wrong: 0, right: 0, step: 0, mastered: false };
        S.mistakes[id] = m;
      }
      m.wrong = (m.wrong || 0) + 1;
      m.lastWrong = today();
      m.step = 0;
      m.nextReview = today(); // due for immediate retest
      m.mastered = false;
    }
  }
  function answer(opt) {
    const Q = R.quiz;
    if (!Q || Q.answered) return;
    Q.answered = true;
    Q.selected = opt;
    const cur = Q.qs[Q.idx];
    const ok = opt === cur.q.answer;
    if (ok) Q.correct++;
    Q.results.push({ id: cur.id, opt, ok });
    updateMistake(cur, ok);
    S.xp += ok ? (Q.mode === 'mistake' ? 15 : 10) : 0;
    checkAch(); save(); render();
  }
  function nextQuestion() {
    const Q = R.quiz;
    if (!Q) return;
    if (Q.idx + 1 >= Q.qs.length) finalize();
    else { Q.idx++; Q.answered = false; Q.selected = null; render(); }
  }
  function finalize() {
    const Q = R.quiz;
    const acc = Math.round(Q.correct / Q.qs.length * 100);
    S.sessions.push({ ts: Date.now(), date: today(), unitId: Q.unitId, mode: Q.mode, name: Q.name, total: Q.qs.length, correct: Q.correct, acc });
    if (S.sessions.length > 300) S.sessions.shift();
    if (Q.mode === 'unit') {
      const uid = Q.unitId;
      const us = S.units[uid] || { attempts: 0, total: 0, correct: 0, best: 0, last: 0, mastered: false, history: [] };
      us.attempts++; us.total += Q.qs.length; us.correct += Q.correct; us.last = acc;
      us.best = Math.max(us.best || 0, acc);
      us.history.push(acc); if (us.history.length > 20) us.history.shift();
      if (acc === 100) { us.mastered = true; S.xp += 100; }
      S.units[uid] = us;
    }
    checkin(true);
    checkAch(); save();
    R.result = { acc, total: Q.qs.length, correct: Q.correct, perfect: acc === 100 && Q.mode === 'unit', mode: Q.mode, name: Q.name, results: Q.results, unitId: Q.unitId };
    R.view = 'result'; R.quiz = null; render();
    if (R.result.perfect) { confetti(); setTimeout(showPraise, 420); }
    else toast('🎉 測試完成！正確率 ' + acc + '%');
  }
  function confetti() {
    const wrap = document.createElement('div');
    wrap.className = 'confetti';
    const colors = ['#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#7c3aed', '#0891b2'];
    for (let i = 0; i < 70; i++) {
      const p = document.createElement('i');
      p.style.left = Math.random() * 100 + '%';
      p.style.background = colors[i % colors.length];
      p.style.animationDuration = (2.2 + Math.random() * 2.4) + 's';
      p.style.animationDelay = (Math.random() * 1.1) + 's';
      wrap.appendChild(p);
    }
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), 5200);
  }
  function showPraise() {
    if (R.view !== 'result') return;
    const r = R.result;
    const root = document.getElementById('modalRoot');
    root.innerHTML = '<div class="modal-overlay"><div class="modal"><div class="m-ico">🏆</div>' +
      '<h2>完美！100% 全對！</h2>' +
      '<p><b>' + esc(r.name) + '</b> 已正式納入你的「精通單元」。<br>你對本單元考點的掌握已達滿分水準，持續保持，DSE 摘星不是夢！<br><br>🎁 額外獎勵：<b>+100 XP</b></p>' +
      '<button class="btn primary" data-action="close-modal">太棒了，繼續衝刺 →</button></div></div>';
  }

  /* ---------------- render ---------------- */
  function render() {
    const app = document.getElementById('app');
    const y = window.scrollY;
    let html = '';
    switch (R.view) {
      case 'home': html = viewHome(); break;
      case 'units': html = viewUnits(); break;
      case 'unit': html = viewUnit(R.unitId); break;
      case 'quiz': html = viewQuiz(); break;
      case 'result': html = viewResult(); break;
      case 'mistakes': html = viewMistakes(); break;
      case 'growth': html = viewGrowth(); break;
      default: html = viewHome();
    }
    app.innerHTML = '<div class="view">' + html + '</div>';
    if (R.view !== 'result') document.getElementById('modalRoot').innerHTML = '';
    ts(app);
    updateTop();
    window.scrollTo(0, y);
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', e => {
    if (e.target.classList && e.target.classList.contains('modal-overlay')) { document.getElementById('modalRoot').innerHTML = ''; return; }
    const nav = e.target.closest('[data-nav]');
    if (nav) { R.view = nav.dataset.nav; render(); return; }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const a = el.dataset.action;
    switch (a) {
      case 'checkin': checkin(false); break;
      case 'open-unit': R.unitId = parseInt(el.dataset.id, 10); R.view = 'unit'; render(); break;
      case 'set-count': R.count = el.dataset.count === 'all' ? 'all' : parseInt(el.dataset.count, 10); render(); break;
      case 'start-unit': startQuiz('unit', parseInt(el.dataset.id, 10)); break;
      case 'start-mistake': startQuiz('mistake', null, null); break;
      case 'retest-one': startQuiz('mistake', null, el.dataset.id); break;
      case 'answer': answer(el.dataset.opt); break;
      case 'next': nextQuestion(); break;
      case 'quit-quiz': R.view = R.quiz && R.quiz.mode === 'unit' ? 'unit' : 'mistakes'; if (R.quiz && R.quiz.mode === 'unit') R.unitId = R.quiz.unitId; R.quiz = null; render(); break;
      case 'retry-unit': startQuiz('unit', parseInt(el.dataset.id, 10)); break;
      case 'filter': R.mfilter = el.dataset.filter; render(); break;
      case 'close-modal': document.getElementById('modalRoot').innerHTML = ''; break;
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const m = document.getElementById('modalRoot');
      if (m.innerHTML) m.innerHTML = '';
      return;
    }
    if (R.view !== 'quiz' || !R.quiz) return;
    if (R.quiz.answered) {
      if (e.key === 'Enter') { e.preventDefault(); nextQuestion(); }
      return;
    }
    const map = { '1': 'A', '2': 'B', '3': 'C', '4': 'D', 'a': 'A', 'b': 'B', 'c': 'C', 'd': 'D' };
    const k = e.key.toLowerCase();
    if (map[k]) { e.preventDefault(); answer(map[k]); }
  });

  render();
})();
