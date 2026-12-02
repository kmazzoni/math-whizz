'use strict';
(() => {
  const { GRADES, ITEMS, starsFor, passScore } = window.MathWhizz;

  // ---------- Helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  const EMOJI = ['🍎', '🐟', '⭐', '🐶', '🍓', '🎈', '🐸', '🦋', '🍪', '🚗', '🐥', '🌸', '🍩', '🐞', '🐱', '🍌'];
  const PRAISE = ['Great job!', 'You got it!', 'Awesome!', 'Super!', 'Way to go!', 'Yes! Correct!', 'Fantastic!', 'You are so smart!', 'Nice work!', 'Wow!'];
  const PRAISE_EMOJI = ['🎉', '⭐', '👏', '🥳', '💯', '🌟', '🙌'];
  const OP_SYMBOL = { add: '+', sub: '−' };

  // ---------- Saved progress (on the Math Whizz server) ----------
  // Every finished lesson is sent to the server as an "attempt". The server works out the stars.
  // If the server can't be reached, attempts wait in this browser and are sent later.
  let save = { stars: {}, muted: false };

  async function api(method, url, body) {
    const r = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || `Request failed (${r.status})`), { status: r.status });
    return data;
  }

  const PENDING = 'math-whizz-pending';
  function getPending() {
    try { return JSON.parse(localStorage.getItem(PENDING)) || []; } catch (e) { return []; }
  }
  function setPending(list) {
    try {
      if (list.length) localStorage.setItem(PENDING, JSON.stringify(list));
      else localStorage.removeItem(PENDING);
    } catch (e) { /* storage unavailable */ }
  }
  // Sends waiting attempts until none are left (including any added while sending). Resolves true if all got through.
  async function sendPending() {
    for (;;) {
      const list = getPending();
      if (!list.length) return true;
      try {
        const res = await api('POST', '/api/attempts', { attempts: list });
        const sent = new Set(list.map((a) => a.id));
        setPending(getPending().filter((a) => !sent.has(a.id)));
        save.stars = res.stars;
      } catch (e) {
        return false;
      }
    }
  }
  let flushing = null;
  function flushPending() {
    if (!flushing) flushing = sendPending().finally(() => { flushing = null; });
    return flushing;
  }
  function recordAttempt(attempt) {
    setPending([...getPending(), attempt]); // kept until the server confirms it
    flushPending();
  }
  setInterval(() => { if (getPending().length) flushPending(); }, 30000);
  window.addEventListener('online', () => flushPending());

  async function loadState() {
    await flushPending();
    const s = await api('GET', '/api/state');
    save = { stars: s.stars, muted: s.muted };
  }
  function saveSettings() {
    api('PUT', '/api/settings', { muted: save.muted }).catch(() => {});
  }

  const starsOf = (i) => save.stars[ITEMS[i].id] || 0;
  const totalStars = () => ITEMS.reduce((s, _, i) => s + starsOf(i), 0);
  const gradeDone = (gi) => starsOf(GRADES[gi].test.index) >= 1;
  function currentItem() {
    for (let i = 0; i < ITEMS.length; i++) if (!starsOf(i)) return i;
    return ITEMS.length - 1;
  }
  // Open only when every lesson before it is passed, so no gaps can be skipped.
  const isUnlocked = (i) => i <= currentItem();

  // ---------- Sound + voice ----------
  let actx = null;
  function tone(f, t, d, type = 'sine', v = 0.2) {
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + d + 0.05);
  }
  function sfx(kind) {
    if (save.muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const t = actx.currentTime;
      if (kind === 'good') { tone(660, t, 0.15); tone(990, t + 0.1, 0.25); }
      else if (kind === 'bad') { tone(240, t, 0.2, 'triangle', 0.18); tone(190, t + 0.12, 0.25, 'triangle', 0.18); }
      else if (kind === 'win') { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, t + i * 0.12, 0.3, 'square', 0.07)); }
      else if (kind === 'tap') { tone(520, t, 0.06, 'sine', 0.08); }
    } catch (e) { /* audio unavailable */ }
  }

  let voice = null;
  const hasSpeech = 'speechSynthesis' in window;
  function pickVoice() {
    const vs = speechSynthesis.getVoices();
    voice = vs.find((v) => /^en/i.test(v.lang) && /(samantha|zira|aria|jenny|google us|female)/i.test(v.name))
      || vs.find((v) => /^en/i.test(v.lang)) || null;
  }
  if (hasSpeech) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function say(text, force = false) {
    if ((save.muted && !force) || !hasSpeech) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (voice) u.voice = voice;
      u.rate = 0.9;
      u.pitch = 1.15;
      speechSynthesis.speak(u);
    } catch (e) { /* speech unavailable */ }
  }
  const stopTalking = () => { if (hasSpeech) speechSynthesis.cancel(); };

  const WORD = { '+': 'plus', '-': 'minus', '=': 'equals' };
  function speakText(tokens) {
    if (tokens[tokens.length - 1] === '?') return 'What is ' + tokens.slice(0, -2).map((t) => WORD[t] || t).join(' ') + '?';
    return tokens.map((t) => (t === '?' ? 'what number' : WORD[t] || t)).join(' ') + '?';
  }
  const answerText = (tokens, ans) => tokens.map((t) => (t === '?' ? ans : WORD[t] || t)).join(' ');
  const problemText = (tokens) => tokens.map((t) => (t === '-' ? '−' : t)).join(' ');

  // ---------- Effects ----------
  function confetti(n = 80) {
    const colors = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff8a00', '#ff5d8f'];
    for (let k = 0; k < n; k++) {
      const d = document.createElement('i');
      d.className = 'confetti';
      d.style.left = Math.random() * 100 + 'vw';
      d.style.background = pick(colors);
      d.style.animationDuration = 1.6 + Math.random() * 1.6 + 's';
      d.style.animationDelay = Math.random() * 0.4 + 's';
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 3800);
    }
  }
  function shakeEl(el) {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  // ---------- Screens ----------
  const app = $('#app');
  function show(html) {
    app.innerHTML = html;
    window.scrollTo(0, 0);
  }
  const muteBtn = () => `<button class="btn icon-btn" id="mute" aria-label="Sound on or off">${save.muted ? '🔇' : '🔊'}</button>`;
  function bindMute(after) {
    $('#mute').onclick = () => {
      save.muted = !save.muted;
      saveSettings();
      if (save.muted) stopTalking();
      $('#mute').textContent = save.muted ? '🔇' : '🔊';
      if (after) after();
    };
  }

  // Start-up, login and "can't connect" screens (these are for grown-ups)
  function renderLoading() {
    show('<div class="result"><div class="owl" style="font-size:96px">🦉</div></div>');
  }

  function renderOffline() {
    show(`<div class="auth"><div class="auth-card">
      <div class="auth-owl">🦉</div>
      <h2>Can't reach the Math Whizz server</h2>
      <p>Check your internet connection. If Math Whizz runs on your home computer, make sure it's on (<code>node serve.js</code>) and this device is on the same Wi-Fi.</p>
      <button class="auth-btn" id="retry">Try again</button>
    </div></div>`);
    $('#retry').onclick = boot;
  }

  function renderAuth(setup, needCode = false) {
    show(`<div class="auth"><form class="auth-card" id="authForm" novalidate>
      <div class="auth-owl">🦉</div>
      <h2>${setup ? 'Grown-ups: create a login' : 'Grown-ups: log in'}</h2>
      <p>${setup
        ? 'One login for your family. Progress is saved on the home computer, so it carries over to any device you log in on.'
        : 'Log in once on this device and Math Whizz will remember it.'}</p>
      ${setup && needCode ? '<label>Setup code<input name="setupCode" autocomplete="off" required></label><p class="auth-note">The SETUP_CODE you chose when setting up the site.</p>' : ''}
      <label>Username<input name="username" autocomplete="username" maxlength="40" required></label>
      <label>Password<input name="password" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required></label>
      ${setup ? '<label>Password again<input name="confirm" type="password" autocomplete="new-password" required></label>' : ''}
      ${setup ? '<p class="auth-note">At least 8 characters.</p>' : ''}
      <div class="auth-err" id="err" role="alert"></div>
      <button class="auth-btn" type="submit">${setup ? 'Create login' : 'Log in'}</button>
    </form></div>`);
    const form = $('#authForm');
    (form.setupCode || form.username).focus();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const err = $('#err');
      err.textContent = '';
      const username = form.username.value.trim();
      const password = form.password.value;
      const setupCode = form.setupCode ? form.setupCode.value.trim() : undefined;
      if (form.setupCode && !setupCode) { err.textContent = 'Please enter the setup code.'; return; }
      if (!username || !password) { err.textContent = 'Please fill in your username and password.'; return; }
      if (setup && password.length < 8) { err.textContent = 'Password must be at least 8 characters.'; return; }
      if (setup && password !== form.confirm.value) { err.textContent = 'The two passwords don\'t match.'; return; }
      const btn = form.querySelector('button');
      btn.disabled = true;
      try {
        await api('POST', setup ? '/api/setup' : '/api/login', { username, password, setupCode });
        await loadState();
        renderHome();
      } catch (ex) {
        err.textContent = ex.message;
        btn.disabled = false;
      }
    };
  }

  async function boot() {
    renderLoading();
    try { ['math-whizz-v1', 'math-whizz-v2', 'math-whizz-v3'].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* ignore */ }
    let me;
    try { me = await api('GET', '/api/me'); } catch (e) { return renderOffline(); }
    if (!me.hasAccount) return renderAuth(true, me.setupCodeRequired);
    if (!me.loggedIn) return renderAuth(false);
    try { await loadState(); } catch (e) { return e.status === 401 ? renderAuth(false) : renderOffline(); }
    renderHome();
  }

  // Home: medals for each grade + one big play button
  function renderHome() {
    stopTalking();
    const cur = currentItem();
    const allDone = gradeDone(GRADES.length - 1);
    const gi = ITEMS[cur].grade;
    const g = GRADES[gi];
    const gItems = ITEMS.filter((it) => it.grade === gi);
    const passed = gItems.filter((it) => starsOf(it.index) >= 1).length;
    const medals = GRADES.map((gr, k) => {
      const cls = gradeDone(k) ? 'earned' : k === gi && !allDone ? 'now' : '';
      return `<div class="medal ${cls}" style="--g:${gr.color}"><b>${gr.badge}</b><small>${esc(gr.name)}</small></div>`;
    }).join('');
    const unsynced = getPending().length
      ? '<span class="sync-warn" title="Some progress hasn\'t reached the home computer yet. It will be sent automatically.">☁️ ⏳</span>' : '';
    show(`
      <div class="topbar">${unsynced}<div class="spacer"></div>${muteBtn()}</div>
      <h1 class="title"><span class="owl">🦉</span> Math Whizz</h1>
      <div class="medals">${medals}</div>
      <div class="paths one">
        <button class="path-card play" id="play" aria-label="Play">
          <div class="path-symbol play-icon">▶&#xFE0E;</div>
          <div class="ops"><span class="add">+</span><span class="sub">−</span></div>
          <div class="grade-line">
            <span class="medal-mini" style="--g:${g.color}">${g.badge}</span>
            <div class="bar"><i style="width:${(passed / gItems.length) * 100}%"></i></div>
            <span>🏆</span>
          </div>
          <div class="star-count">⭐ ${totalStars()}</div>
        </button>
      </div>
      <div class="parents"><button class="parent-btn" id="grownups"><i class="fill"></i><span>👪 Grown-ups: press and hold</span></button></div>
    `);
    bindMute(() => say('Sound on!'));
    $('#play').onclick = () => { sfx('tap'); renderMap(); };

    // Press-and-hold opens the Grown-ups page, so little fingers don't wander in by accident.
    const r = $('#grownups');
    let timer = null;
    const cancel = () => { clearTimeout(timer); r.classList.remove('holding'); };
    r.onpointerdown = () => {
      r.classList.add('holding');
      timer = setTimeout(() => { cancel(); location.href = '/parent.html'; }, 1500);
    };
    r.onpointerup = r.onpointerleave = r.onpointercancel = cancel;
    r.oncontextmenu = (e) => e.preventDefault();
  }

  const modeIcon = (it) => (it.pics ? '🍎' : it.mode === 'choice' ? '👆' : '🔢');

  function nodeHTML(it, i, x, y, cur) {
    const locked = !isUnlocked(i);
    const s = starsOf(i);
    const isCur = i === cur && !locked;
    const isTest = it.type === 'test';
    const stars = [0, 1, 2].map((n) => (n < s ? '<b>★</b>' : '<em>★</em>')).join('');
    const label = isTest ? `${GRADES[it.grade].name} big test` : `Lesson ${it.number}, ${it.op === 'add' ? 'adding' : 'taking away'}`;
    return `<button class="node ${it.op} ${locked ? 'locked' : ''} ${isCur ? 'current' : ''}" data-i="${i}"
        style="left:${x}%;top:${y}px" aria-label="${esc(label)}${locked ? ', locked' : ''}">
      ${isTest ? '' : `<span class="op-tag ${it.op}">${OP_SYMBOL[it.op]}</span>`}
      <span class="num">${isTest ? '🏆' : locked ? '🔒' : it.number}</span>
      <span class="stars">${stars}</span>
      ${locked || isTest ? '' : `<span class="badge">${modeIcon(it)}</span>`}
      ${isCur ? '<span class="here">🦉</span>' : ''}
    </button>`;
  }

  // Map: one trail, split into grade sections, each ending in a Big Test
  function renderMap() {
    stopTalking();
    const cur = currentItem();
    const XS = [50, 78, 50, 22];
    const GAP = 140, BANNER = 150;
    let y = 10;
    const banners = [], nodes = [], paths = [];
    GRADES.forEach((g, gi) => {
      const done = gradeDone(gi);
      banners.push(`<div class="grade-banner ${done ? 'earned' : ''}" style="top:${y}px;--g:${g.color}">
        <span class="medal-mini">${g.badge}</span><span>${esc(g.name)}</span>${done ? '<span>🏅</span>' : ''}</div>`);
      y += BANNER;
      const pts = [];
      ITEMS.forEach((it, i) => {
        if (it.grade !== gi) return;
        const isTest = it.type === 'test';
        if (isTest) y += 20;
        const x = isTest ? 50 : XS[(it.number - 1) % 4];
        pts.push([x, y]);
        nodes.push(nodeHTML(it, i, x, y, cur));
        y += isTest ? GAP + 10 : GAP;
      });
      paths.push(`<path d="M ${pts.map((q) => q.join(' ')).join(' L ')}" />`);
    });
    const h = y;
    show(`
      <div class="topbar">
        <button class="btn icon-btn" id="home" aria-label="Home">🏠</button>
        <div class="map-title">⭐ ${totalStars()}</div>
        <div class="spacer"></div>${muteBtn()}
      </div>
      <div class="map" style="height:${h}px">
        <svg viewBox="0 0 100 ${h}" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>
        ${banners.join('')}
        ${nodes.join('')}
      </div>
    `);
    bindMute();
    $('#home').onclick = () => { sfx('tap'); renderHome(); };
    $$('.node').forEach((n) => {
      n.onclick = () => {
        const i = +n.dataset.i;
        if (!isUnlocked(i)) {
          sfx('bad');
          shakeEl(n);
          say(ITEMS[i].type === 'test' ? 'Finish all the lessons first, then take the big test!' : 'That one is locked. Finish the glowing one first!');
          return;
        }
        sfx('tap');
        startLevel(i);
      };
    });
    const curNode = $('.node.current');
    if (curNode && cur > 1) curNode.scrollIntoView({ block: 'center' });
    say(cur === 0 && !starsOf(0) ? 'Tap the number one to start!'
      : ITEMS[cur].type === 'test' && !starsOf(cur) ? 'Time for the big test! Tap the trophy!'
      : 'Tap the glowing circle!');
  }

  // ---------- Playing a lesson or test ----------
  let game = null;

  function startLevel(i) {
    game = {
      i, lvl: ITEMS[i], q: 0, results: [], log: [], seen: new Set(), cur: null,
      tries: 0, typed: '', locked: false, startedAt: new Date().toISOString(), shownAt: 0,
    };
    nextQuestion();
  }

  function makeOptions(ans, n, step = 1) {
    const deltas = step === 10 ? [10, -10, 20, -20, 30, -30, 40]
      : ans >= 10 ? [1, -1, 10, -10, 2, -2, 11, -9, 3, -3] : [1, -1, 2, -2, 3, -3, 4];
    const out = new Set();
    for (const d of [...shuffle(deltas.slice(0, 4)), ...deltas]) {
      if (out.size >= n - 1) break;
      const v = ans + d;
      if (v >= 0 && v !== ans) out.add(v);
    }
    let x = ans + 1;
    while (out.size < n - 1) { if (x !== ans) out.add(x); x++; }
    return shuffle([ans, ...out]);
  }

  function makeProblem(lvl, seen) {
    let pr;
    for (let k = 0; k < 40; k++) {
      pr = lvl.gen();
      const key = pr.tokens.join(' ');
      if (!seen.has(key)) { seen.add(key); break; }
    }
    pr.emoji = pick(EMOJI);
    pr.given = [];
    if (lvl.mode === 'choice') pr.options = makeOptions(pr.answer, lvl.n, lvl.step);
    return pr;
  }

  // One line of the history the Grown-ups page shows.
  function logQuestion(firstTry, revealed) {
    const cur = game.cur;
    game.log.push({
      p: problemText(cur.tokens), answer: cur.answer, given: cur.given.slice(0, 10),
      firstTry, revealed, ms: Math.min(Date.now() - game.shownAt, 36e5),
    });
  }

  function makeAttempt(completed, stars) {
    return {
      id: newId(), itemId: game.lvl.id, startedAt: game.startedAt, finishedAt: new Date().toISOString(),
      completed, score: game.results.filter(Boolean).length, count: game.lvl.count, stars, questions: game.log,
    };
  }

  function nextQuestion() {
    if (game.q >= game.lvl.count) return finishLevel();
    const misses = game.results.filter((r) => !r).length;
    if (!game.offered && misses > game.lvl.count - passScore(game.lvl)) return offerRestart();
    game.cur = makeProblem(game.lvl, game.seen);
    game.tries = 0;
    game.typed = '';
    game.locked = false;
    game.shownAt = Date.now();
    renderPlay();
    const intro = game.q === 0 && game.lvl.type === 'test' ? 'Big test! Show what you know! ' : '';
    setTimeout(() => { if (game && !game.locked) say(intro + speakText(game.cur.tokens)); }, 250);
  }

  // Too many misses to pass this time: offer a fresh start (or keep practicing).
  function offerRestart() {
    game.offered = true;
    game.locked = true;
    show(`
      <div class="result">
        <div class="owl">🦉</div>
        <div class="score-row">${game.results.map((r) => `<i class="${r ? 'ok' : 'miss'}">${r ? '✔' : '•'}</i>`).join('')}</div>
        <div class="result-btns">
          <button class="btn big-btn go" id="restart" aria-label="Start over">🔁</button>
          <button class="btn big-btn" id="keep" aria-label="Keep going">▶</button>
        </div>
      </div>
    `);
    setTimeout(() => say('This one is tricky! Tap the green button to start over and try again.'), 300);
    $('#restart').onclick = () => {
      sfx('tap');
      recordAttempt(makeAttempt(false, 0)); // kept for the Grown-ups page
      startLevel(game.i);
    };
    $('#keep').onclick = () => { sfx('tap'); nextQuestion(); };
  }

  // Objects to count. Adding: two groups. Taking away: one group with some crossed out.
  function picsHTML(pr, useDots) {
    const t = pr.tokens;
    if (t.length !== 5 || t[4] !== '?') return '';
    const [a, op, b] = t;
    if (a > 20 || b > 20) return '';
    const cols = (n) => `grid-template-columns:repeat(${Math.min(Math.max(n, 1), 5)},1fr)`;
    const item = (cls) => (useDots ? `<span class="${cls}">●</span>` : `<span>${pr.emoji}</span>`);
    const g = useDots ? ' dots-g' : '';
    if (op === '+') {
      return `<div class="pics">
        <div class="group${g}" style="${cols(a)}">${Array.from({ length: a }, () => item('a')).join('')}</div>
        <span class="pic-op">+</span>
        <div class="group${g}" style="${cols(b)}">${b ? Array.from({ length: b }, () => item('b')).join('') : '&nbsp;'}</div>
      </div>`;
    }
    const cells = Array.from({ length: a }, (_, k) => {
      const gone = k >= a - b;
      return useDots ? `<span class="a${gone ? ' gone' : ''}">●</span>` : `<span class="${gone ? 'gone' : ''}">${pr.emoji}</span>`;
    }).join('');
    return `<div class="pics"><div class="group${g}" style="${cols(a)}">${cells}</div></div>`;
  }

  function eqHTML(pr) {
    return pr.tokens.map((t) => {
      if (t === '+') return '<span class="op plus">+</span>';
      if (t === '-') return '<span class="op minus">−</span>';
      if (t === '=') return '<span class="op eq">=</span>';
      if (t === '?') return '<span class="q" id="slot">?</span>';
      return `<span class="n">${t}</span>`;
    }).join('');
  }

  function renderPlay() {
    const { lvl, cur } = game;
    const dots = Array.from({ length: lvl.count }, (_, k) => {
      const cls = k < game.results.length ? (game.results[k] ? 'ok' : 'miss') : k === game.q ? 'now' : '';
      return `<i class="${cls}"></i>`;
    }).join('');
    const answerArea = lvl.mode === 'choice'
      ? `<div class="choices">${cur.options.map((v, k) => `<button class="btn choice c${k}" data-v="${v}">${v}</button>`).join('')}</div>`
      : `<div class="keypad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button class="btn key" data-k="${d}">${d}</button>`).join('')}
          <button class="btn key del" data-k="del" aria-label="Erase">⌫</button>
          <button class="btn key" data-k="0">0</button>
          <button class="btn key go" data-k="go" aria-label="Check">✔</button>
        </div>`;
    show(`
      <div class="topbar">
        <button class="btn icon-btn" id="back" aria-label="Back to map">🗺️</button>
        ${lvl.type === 'test' ? '<span class="test-flag">🏆</span>' : ''}
        <div class="dots">${dots}</div>
      </div>
      <div class="problem ${lvl.op}" id="problem">
        <button class="hear" id="hear" aria-label="Hear it again">🔊</button>
        ${lvl.pics ? picsHTML(cur, false) : ''}
        <div class="equation">${eqHTML(cur)}</div>
        <div class="hint" id="hint"></div>
      </div>
      <div class="buddy"><span class="owl">🦉</span><span class="bubble" id="bubble">🤔</span></div>
      <div id="answers">${answerArea}</div>
    `);
    $('#back').onclick = () => {
      sfx('tap');
      if (game.log.length) recordAttempt(makeAttempt(false, 0)); // stopped early: kept for the Grown-ups page
      game.locked = true;
      game = null;
      renderMap();
    };
    $('#hear').onclick = () => say(speakText(cur.tokens), true);
    if (lvl.mode === 'choice') {
      $$('.choice').forEach((b) => { b.onclick = () => answer(+b.dataset.v, b); });
    } else {
      $$('.key').forEach((b) => { b.onclick = () => keyPress(b.dataset.k); });
    }
  }

  function setBubble(text) {
    const b = $('#bubble');
    if (!b) return;
    b.textContent = text;
    b.classList.remove('pop');
    void b.offsetWidth;
    b.classList.add('pop');
  }

  function updateSlot(cls) {
    const s = $('#slot');
    if (!s) return;
    s.textContent = game.typed || '?';
    s.className = 'q' + (game.typed ? ' typing' : '') + (cls ? ' ' + cls : '');
  }

  function keyPress(k) {
    if (!game || game.locked) return;
    if (k === 'go') {
      if (game.typed === '') { shakeEl($('#slot')); return; }
      answer(+game.typed, null);
      return;
    }
    sfx('tap');
    if (k === 'del') game.typed = game.typed.slice(0, -1);
    else if (game.typed.length < 3) game.typed = (game.typed === '0' ? '' : game.typed) + k;
    updateSlot();
  }

  // Counting dots after a miss. Not shown in the Big Test.
  function showHint() {
    const h = $('#hint');
    if (!h || game.lvl.pics || game.lvl.type === 'test' || h.innerHTML) return;
    h.innerHTML = picsHTML(game.cur, true);
  }

  function answer(v, btn) {
    if (!game || game.locked) return;
    const cur = game.cur;
    cur.given.push(v);
    const slot = $('#slot');
    if (v === cur.answer) {
      game.locked = true;
      game.results.push(game.tries === 0);
      logQuestion(game.tries === 0, false);
      game.q++;
      if (btn) btn.classList.add('right');
      $$('.choice').forEach((b) => { b.disabled = true; });
      if (slot) { slot.textContent = cur.answer; slot.className = 'q ok'; }
      sfx('good');
      setBubble(pick(PRAISE_EMOJI));
      say(pick(PRAISE));
      if (game.tries === 0) confetti(18);
      setTimeout(() => { if (game && game.cur === cur) nextQuestion(); }, 1400);
      return;
    }

    game.tries++;
    sfx('bad');
    shakeEl($('#problem'));
    if (btn) { btn.classList.add('wrong'); btn.disabled = true; }
    if (game.tries >= 2) return reveal();

    setBubble('🤔');
    say('Oops! Try again!');
    showHint();
    if (slot && game.lvl.mode === 'keypad') {
      updateSlot('bad');
      setTimeout(() => { if (game && game.cur === cur && !game.locked) { game.typed = ''; updateSlot(); } }, 700);
    }
  }

  // After two misses: show the answer, explain it, and let the child move on.
  function reveal() {
    const cur = game.cur;
    game.locked = true;
    game.results.push(false);
    logQuestion(false, true);
    game.q++;
    showHint();
    const slot = $('#slot');
    if (slot) { slot.textContent = cur.answer; slot.className = 'q reveal'; }
    $$('.choice').forEach((b) => {
      b.disabled = true;
      if (+b.dataset.v === cur.answer) b.classList.add('right');
    });
    setBubble('💡');
    say(`Here's how: ${answerText(cur.tokens, cur.answer)}.`);
    $('#answers').insertAdjacentHTML('beforeend', '<div class="next-wrap"><button class="btn next-btn" id="next" aria-label="Next">▶</button></div>');
    $$('.key').forEach((b) => { b.disabled = true; });
    $('#next').onclick = () => { sfx('tap'); nextQuestion(); };
  }

  function finishLevel() {
    const { i, results } = game;
    const it = ITEMS[i];
    const g = GRADES[it.grade];
    const isTest = it.type === 'test';
    const score = results.filter(Boolean).length;
    const stars = starsFor(it, score);
    if (stars > starsOf(i)) save.stars[it.id] = stars; // shown right away; the server confirms it
    recordAttempt(makeAttempt(true, stars));
    const milestone = isTest && stars >= 1;
    const allDone = milestone && it.grade === GRADES.length - 1;
    const canNext = i + 1 < ITEMS.length && isUnlocked(i + 1);
    const nextIt = canNext ? ITEMS[i + 1] : null;
    const nextUp = !nextIt || milestone ? ''
      : nextIt.type === 'test' ? ' Next up, the big test!'
      : nextIt.op === 'add' ? ' Next up, adding!' : ' Next up, taking away!';

    const hero = milestone
      ? `<div class="medal-big" style="--g:${g.color}">${g.badge}</div>${allDone ? '<div class="trophy">🏆</div>' : ''}`
      : '<div class="owl">🦉</div>';
    show(`
      <div class="result">
        ${hero}
        <div class="big-stars">${[0, 1, 2].map((k) => `<span class="${k < stars ? 'on' : ''}" style="animation-delay:${0.3 + k * 0.45}s">★</span>`).join('')}</div>
        <div class="score-row">${results.map((r) => `<i class="${r ? 'ok' : 'miss'}">${r ? '✔' : '•'}</i>`).join('')}</div>
        <div class="result-btns">
          <button class="btn big-btn ${stars ? '' : 'go'}" id="again" aria-label="Play again">🔁</button>
          ${canNext ? '<button class="btn big-btn go" id="next" aria-label="Next">▶</button>' : ''}
          <button class="btn big-btn" id="map" aria-label="Map">🗺️</button>
        </div>
      </div>
    `);
    if (stars) { sfx('win'); confetti(milestone ? 200 : stars * 50); }
    const msg = allDone ? 'You passed the big test! You finished all the math! You are a math whiz!'
      : milestone ? `You passed the big test! You finished ${g.name} math! Hooray!`
      : isTest ? 'So close! Tap the green button to try the big test again!'
      : stars === 3 ? 'Wow! Perfect! Three stars!' + nextUp
      : stars === 2 ? 'Great job! Two stars!' + nextUp
      : stars === 1 ? 'Good job! One star!' + nextUp
      : 'Nice try! Tap the green button to try this one again!';
    setTimeout(() => say(msg), 400);

    $('#again').onclick = () => { sfx('tap'); startLevel(i); };
    $('#map').onclick = () => { sfx('tap'); game = null; renderMap(); };
    if (canNext) $('#next').onclick = () => { sfx('tap'); startLevel(i + 1); };
  }

  // Physical keyboard support for typing levels.
  document.addEventListener('keydown', (e) => {
    if (!game || game.locked || game.lvl.mode !== 'keypad' || !$('.keypad')) return;
    if (/^[0-9]$/.test(e.key)) keyPress(e.key);
    else if (e.key === 'Backspace') keyPress('del');
    else if (e.key === 'Enter') keyPress('go');
  });

  boot();
})();
