'use strict';
// Grown-ups page: how the child is doing, from the history saved on the Math Whizz server.
(() => {
  const { GRADES, ITEMS, itemById } = window.MathWhizz;
  const root = document.getElementById('root');
  const DAY = 864e5;
  const MAX_SESSION_MS = 30 * 60e3; // a lesson left open counts as at most 30 minutes

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—');
  const opPill = (it) => `<span class="op ${it.op}" aria-hidden="true">${it.op === 'add' ? '+' : it.op === 'sub' ? '−' : '★'}</span>`;
  const starsHTML = (n) => `<span class="stars" aria-label="${n} of 3 stars">${'★'.repeat(n)}<span class="off">${'★'.repeat(3 - n)}</span></span>`;
  const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const fmtWhen = (iso) => new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fmtDay = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const duration = (a) => Math.min(Math.max(Date.parse(a.finishedAt) - Date.parse(a.startedAt), 0), MAX_SESSION_MS);
  function fmtDur(ms) {
    if (ms < 60e3) return `${Math.round(ms / 1000)} sec`;
    const m = Math.round(ms / 60e3);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`;
  }
  const itemTitle = (it) => (it.type === 'test' ? it.title : `${GRADES[it.grade].badge}.${it.number} ${it.title}`);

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

  let data = null;

  async function load() {
    try {
      const me = await api('GET', '/api/me');
      if (!me.loggedIn) { location.href = '/'; return; }
      data = await api('GET', '/api/attempts');
      render();
    } catch (e) {
      root.innerHTML = `<p class="error">Couldn't load progress: ${esc(e.message)}. Is Math Whizz running on the home computer?</p>`;
    }
  }

  // ---------- Numbers ----------
  function analyze() {
    const all = data.attempts
      .filter((a) => itemById[a.itemId])
      .sort((a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt));
    const sinceReset = all.filter((a) => !data.resetAt || a.finishedAt > data.resetAt);
    const stars = {};
    sinceReset.forEach((a) => { if (a.completed) stars[a.itemId] = Math.max(stars[a.itemId] || 0, a.stars); });
    let cur = ITEMS.findIndex((it) => !stars[it.id]);
    const allDone = cur === -1;
    if (allDone) cur = ITEMS.length - 1;

    const now = Date.now();
    const within = (a, from, to) => { const t = Date.parse(a.finishedAt); return t > now - from && t <= now - to; };
    const qs = (list) => list.flatMap((a) => a.questions);
    const week = all.filter((a) => within(a, 7 * DAY, 0));
    const prevWeek = all.filter((a) => within(a, 14 * DAY, 7 * DAY));
    const month = all.filter((a) => within(a, 30 * DAY, 0));

    // Last 14 days, one bar per day
    const days = [];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    for (let k = 13; k >= 0; k--) {
      const d = new Date(today); d.setDate(d.getDate() - k);
      days.push({ key: dayKey(d), date: d, first: 0, help: 0, ms: 0, sessions: 0 });
    }
    const byKey = Object.fromEntries(days.map((d) => [d.key, d]));
    all.forEach((a) => {
      const d = byKey[dayKey(new Date(a.finishedAt))];
      if (!d) return;
      d.sessions++;
      d.ms += duration(a);
      a.questions.forEach((q) => { if (q.firstTry) d.first++; else d.help++; });
    });

    // Adding vs taking away (last 30 days)
    const opStats = { add: { n: 0, first: 0 }, sub: { n: 0, first: 0 } };
    qs(month).forEach((q) => {
      const op = q.p.includes('+') ? 'add' : q.p.includes('−') ? 'sub' : null;
      if (!op) return;
      opStats[op].n++;
      if (q.firstTry) opStats[op].first++;
    });

    // Problems missed most often (last 30 days)
    const missed = {};
    month.forEach((a) => a.questions.forEach((q) => {
      if (q.firstTry) return;
      const m = missed[q.p] || (missed[q.p] = { p: q.p, answer: q.answer, n: 0, wrong: {}, last: a.finishedAt });
      m.n++;
      m.last = a.finishedAt;
      q.given.filter((g) => g !== q.answer).forEach((g) => { m.wrong[g] = (m.wrong[g] || 0) + 1; });
    }));
    const missedList = Object.values(missed).sort((a, b) => b.n - a.n || Date.parse(b.last) - Date.parse(a.last)).slice(0, 12);

    // Per lesson
    const perItem = {};
    all.forEach((a) => {
      const s = perItem[a.itemId] || (perItem[a.itemId] = { plays: 0, best: null, q: 0, first: 0, last: null });
      s.plays++;
      if (a.completed && (!s.best || a.score > s.best.score)) s.best = a;
      a.questions.forEach((q) => { s.q++; if (q.firstTry) s.first++; });
      s.last = a.finishedAt;
    });

    return { all, sinceReset, stars, cur, allDone, week, prevWeek, qs, days, opStats, missedList, perItem };
  }

  // ---------- Page ----------
  function render() {
    const A = analyze();
    const header = `
      <header class="top">
        <h1>Math Whizz <span>Grown-ups</span></h1>
        <div class="spacer"></div>
        <button class="btn" id="refresh">↻ Refresh</button>
        <a class="btn primary" href="/">▶ Back to the app</a>
        <button class="btn" id="logout">Log out</button>
      </header>`;

    if (!A.all.length) {
      root.innerHTML = `${header}
        <div class="card empty"><div class="big">🦉</div>
          <p><strong>No practice yet.</strong><br>When your child plays, how they're doing will show up here.</p></div>
        ${footer()}`;
      bindHeader();
      return;
    }

    root.innerHTML = `${header}
      ${tiles(A)}
      <section class="card">
        <div class="card-head"><h2>Questions answered, last 14 days</h2></div>
        <p class="desc">Each bar is one day. Blue was right on the first try; orange needed another try or was shown the answer.</p>
        <div class="legend"><span><i class="sw" style="background:var(--series-1)"></i>Right on first try</span><span><i class="sw" style="background:var(--series-2)"></i>Needed another try</span></div>
        <div class="chart" id="chart"></div>
        <details class="table-view"><summary>Show as a table</summary>${dayTable(A.days)}</details>
      </section>
      <div class="grid-2">
        <section class="card">
          <h2>Adding vs. taking away</h2>
          <p class="desc">Right on the first try, last 30 days.</p>
          ${opTable(A.opStats)}
        </section>
        <section class="card">
          <h2>Problems to practice</h2>
          <p class="desc">Missed most often in the last 30 days.</p>
          ${missedTable(A.missedList)}
        </section>
      </div>
      <section class="card">
        <h2>Lessons</h2>
        <p class="desc">Best stars since the last reset. "Right first try" counts every time the lesson was played.</p>
        ${lessonTable(A)}
      </section>
      <section class="card">
        <h2>Recent sessions</h2>
        <p class="desc">Tap a session to see every question and what your child answered.</p>
        ${sessions(A)}
      </section>
      ${footer()}
    `;
    bindHeader();
    drawChart(A.days);
    let t;
    window.onresize = () => { clearTimeout(t); t = setTimeout(() => drawChart(A.days), 150); };
  }

  function tiles(A) {
    const it = ITEMS[A.cur];
    const g = GRADES[it.grade];
    const where = A.allDone ? 'All grades complete 🏆'
      : it.type === 'test' ? `${g.name}: Big Test` : `${g.name}, lesson ${it.number}`;
    const whereSub = A.allDone ? '' : it.type === 'test' ? 'All lessons passed. Ready for the test.' : esc(it.title);
    const medals = GRADES.map((gr) => {
      const earned = (A.stars[gr.test.id] || 0) >= 1;
      return `<span class="medal ${earned ? 'earned' : ''}" style="--g:${gr.color}" title="${esc(gr.name)}${earned ? ': earned' : ''}">${gr.badge}</span>`;
    }).join('');
    const totalStars = Object.values(A.stars).reduce((s, n) => s + n, 0);
    const wq = A.qs(A.week), pq = A.qs(A.prevWeek);
    const wFirst = wq.filter((q) => q.firstTry).length;
    const pFirst = pq.filter((q) => q.firstTry).length;
    const weekMs = A.week.reduce((s, a) => s + duration(a), 0);
    const activeDays = new Set(A.week.map((a) => dayKey(new Date(a.finishedAt)))).size;
    return `<div class="tiles">
      <div class="tile"><div class="label">Working on</div><div class="value small">${esc(where)}</div><div class="sub">${whereSub}</div></div>
      <div class="tile"><div class="label">Medals</div><div class="medal-row">${medals}</div><div class="sub">⭐ ${totalStars} of ${ITEMS.length * 3} stars</div></div>
      <div class="tile"><div class="label">Practice, last 7 days</div><div class="value">${fmtDur(weekMs)}</div><div class="sub">${A.week.length} session${A.week.length === 1 ? '' : 's'} on ${activeDays} day${activeDays === 1 ? '' : 's'}</div></div>
      <div class="tile"><div class="label">Right on first try, last 7 days</div><div class="value">${pct(wFirst, wq.length)}</div><div class="sub">${wq.length} questions${pq.length ? ` · week before: ${pct(pFirst, pq.length)}` : ''}</div></div>
    </div>`;
  }

  function dayTable(days) {
    return `<div class="table-scroll"><table><thead><tr><th>Day</th><th class="num">Right first try</th><th class="num">Needed another try</th><th class="num">Practice time</th></tr></thead><tbody>
      ${days.map((d) => `<tr><td>${d.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</td><td class="num">${d.first}</td><td class="num">${d.help}</td><td class="num">${d.sessions ? fmtDur(d.ms) : '—'}</td></tr>`).join('')}
    </tbody></table></div>`;
  }

  function opTable(s) {
    const row = (op, name) => `<tr><td><span class="op ${op}">${op === 'add' ? '+' : '−'}</span>${name}</td><td class="num">${pct(s[op].first, s[op].n)}</td><td class="num">${s[op].n}</td></tr>`;
    return `<table><thead><tr><th></th><th class="num">Right first try</th><th class="num">Questions</th></tr></thead><tbody>
      ${row('add', 'Adding')}${row('sub', 'Taking away')}</tbody></table>`;
  }

  function missedTable(list) {
    if (!list.length) return '<p class="muted">Nothing missed in the last 30 days. 🎉</p>';
    return `<div class="table-scroll"><table><thead><tr><th>Problem</th><th class="num">Answer</th><th class="num">Missed</th><th>Their answers</th></tr></thead><tbody>
      ${list.map((m) => {
        const wrong = Object.entries(m.wrong).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([v, n]) => (n > 1 ? `${v} (×${n})` : v)).join(', ');
        return `<tr><td>${esc(m.p)}</td><td class="num">${m.answer}</td><td class="num">${m.n}×</td><td class="muted">${esc(wrong || '—')}</td></tr>`;
      }).join('')}
    </tbody></table></div>`;
  }

  function lessonTable(A) {
    const rows = [];
    GRADES.forEach((g, gi) => {
      const earned = (A.stars[g.test.id] || 0) >= 1;
      rows.push(`<tr class="grade-row"><td colspan="6">${esc(g.name)}${earned ? ' · 🏅 medal earned' : ''}</td></tr>`);
      ITEMS.filter((it) => it.grade === gi).forEach((it) => {
        const s = A.perItem[it.id];
        const st = A.stars[it.id] || 0;
        const notYet = !s;
        rows.push(`<tr class="${notYet ? 'locked' : ''}">
          <td>${opPill(it)}${esc(it.type === 'test' ? it.title : `${it.number}. ${it.title}`)}</td>
          <td>${notYet ? '—' : starsHTML(st)}</td>
          <td class="num">${s ? s.plays : '—'}</td>
          <td class="num">${s && s.best ? `${s.best.score}/${s.best.count}` : '—'}</td>
          <td class="num">${s ? pct(s.first, s.q) : '—'}</td>
          <td class="num">${s ? fmtDay(s.last) : '—'}</td>
        </tr>`);
      });
    });
    return `<div class="table-scroll"><table><thead><tr><th>Lesson</th><th>Best</th><th class="num">Played</th><th class="num">Best score</th><th class="num">Right first try</th><th class="num">Last played</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>`;
  }

  function sessions(A) {
    const list = [...A.all].reverse().slice(0, 40);
    return list.map((a) => {
      const it = itemById[a.itemId];
      const beforeReset = data.resetAt && a.finishedAt <= data.resetAt;
      const status = !a.completed ? '<span class="tag">Stopped early</span>'
        : a.stars >= 1 ? '<span class="tag pass">Passed</span>'
        : `<span class="tag fail">${it.type === 'test' ? 'Not passed yet' : 'Try again'}</span>`;
      const qRows = a.questions.map((q, k) => {
        const result = q.firstTry ? '<span class="ok">✓ First try</span>'
          : q.revealed ? '<span class="shown">Shown the answer</span>' : '<span class="retry">✓ Second try</span>';
        return `<tr><td class="num">${k + 1}</td><td>${esc(q.p)}</td><td class="num">${q.answer}</td><td>${esc(q.given.join(', ') || '—')}</td><td>${result}</td><td class="num">${q.ms != null ? (q.ms / 1000).toFixed(1) + 's' : '—'}</td></tr>`;
      }).join('');
      return `<details class="session">
        <summary>
          <span class="when">${esc(fmtWhen(a.finishedAt))}</span>
          <span class="what">${opPill(it)}<span class="t">${esc(itemTitle(it))}</span></span>
          <span class="num">${a.score}/${a.count} ${a.completed ? starsHTML(a.stars) : ''}</span>
          <span class="muted">${fmtDur(duration(a))}</span>
          <span>${status}${beforeReset ? ' <span class="tag">Before reset</span>' : ''}</span>
        </summary>
        <div class="inner table-scroll"><table><thead><tr><th class="num">#</th><th>Problem</th><th class="num">Answer</th><th>Child answered</th><th>Result</th><th class="num">Time</th></tr></thead><tbody>${qRows || '<tr><td colspan="6" class="muted">No questions answered.</td></tr>'}</tbody></table></div>
      </details>`;
    }).join('');
  }

  function footer() {
    return `<section class="card foot">
      <p><strong>Start over?</strong> Resetting locks every lesson again and clears stars and medals. The history on this page is kept.</p>
      <button class="btn danger" id="reset">Reset progress</button>
    </section>`;
  }

  function bindHeader() {
    document.getElementById('refresh').onclick = load;
    document.getElementById('logout').onclick = async () => {
      if (!confirm('Log out on this device? Your child will need the login to play here again.')) return;
      await api('POST', '/api/logout').catch(() => {});
      location.href = '/';
    };
    document.getElementById('reset').onclick = async () => {
      if (!confirm('Reset all progress? Every lesson will lock again and stars and medals will be cleared. The history stays on this page.')) return;
      try { await api('POST', '/api/reset', {}); await load(); } catch (e) { alert(`Couldn't reset: ${e.message}`); }
    };
  }

  // ---------- Chart: stacked bars per day, with hover tooltips ----------
  function niceStep(max) {
    for (const s of [1, 2, 5, 10, 20, 25, 50, 100, 200, 500]) if (max / s <= 4) return s;
    return 1000;
  }
  function roundedTop(x, yTop, w, yBase) {
    const h = yBase - yTop;
    const r = Math.min(4, w / 2, h);
    return `M${x},${yBase}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + w - r}Q${x + w},${yTop} ${x + w},${yTop + r}V${yBase}Z`;
  }
  function drawChart(days) {
    const el = document.getElementById('chart');
    if (!el) return;
    const W = Math.max(300, el.clientWidth);
    const H = 220, padL = 32, padR = 6, padT = 8, padB = 26;
    const top = Math.max(1, ...days.map((d) => d.first + d.help));
    const step = niceStep(top);
    const max = Math.ceil(top / step) * step;
    const plotH = H - padT - padB;
    const y = (v) => padT + plotH * (1 - v / max);
    const slot = (W - padL - padR) / days.length;
    const bw = Math.max(6, Math.min(28, slot * 0.6));
    const every = slot < 44 ? 2 : 1;
    const parts = [];
    for (let v = 0; v <= max; v += step) {
      parts.push(`<line class="gridline" x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}"/>`);
      parts.push(`<text class="axis-label" x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`);
    }
    days.forEach((d, i) => {
      const x = padL + i * slot + (slot - bw) / 2;
      const base = y(0);
      if (d.first) {
        const yt = y(d.first);
        parts.push(d.help ? `<rect class="s1" x="${x}" y="${yt}" width="${bw}" height="${base - yt}"/>` : `<path class="s1" d="${roundedTop(x, yt, bw, base)}"/>`);
      }
      if (d.help) {
        const yb = d.first ? y(d.first) - 2 : base; // 2px gap between stacked parts
        const yt = Math.min(y(d.first + d.help), yb - 1);
        parts.push(`<path class="s2" d="${roundedTop(x, yt, bw, yb)}"/>`);
      }
      if ((days.length - 1 - i) % every === 0) {
        const label = i === days.length - 1 ? 'Today' : d.date.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 3) + ' ' + d.date.getDate();
        parts.push(`<text class="axis-label" x="${padL + i * slot + slot / 2}" y="${H - 8}" text-anchor="middle">${esc(label)}</text>`);
      }
      parts.push(`<rect class="hit" data-i="${i}" tabindex="0" x="${padL + i * slot}" y="${padT}" width="${slot}" height="${plotH}"><title></title></rect>`);
    });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Questions answered per day for the last 14 days">${parts.join('')}</svg><div class="tip" id="tip"></div>`;
    el.querySelectorAll('.hit title').forEach((t) => t.remove());

    const tip = el.querySelector('#tip');
    const showTip = (rect) => {
      const d = days[+rect.dataset.i];
      tip.innerHTML = `<b>${esc(d.date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))}</b>
        <div class="row"><i class="sw" style="background:var(--series-1)"></i>Right on first try<strong>${d.first}</strong></div>
        <div class="row"><i class="sw" style="background:var(--series-2)"></i>Needed another try<strong>${d.help}</strong></div>
        <div class="row">Practice time<strong>${d.sessions ? fmtDur(d.ms) : '—'}</strong></div>`;
      tip.style.display = 'block';
      const scale = el.clientWidth / W;
      const cx = (+rect.getAttribute('x') + slot / 2) * scale;
      const left = Math.min(Math.max(cx - tip.offsetWidth / 2, 0), el.clientWidth - tip.offsetWidth);
      tip.style.left = left + 'px';
      tip.style.top = Math.max(y(d.first + d.help) * scale - tip.offsetHeight - 8, -8) + 'px';
    };
    el.querySelectorAll('.hit').forEach((r) => {
      r.addEventListener('mouseenter', () => showTip(r));
      r.addEventListener('focus', () => showTip(r));
      r.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
      r.addEventListener('blur', () => { tip.style.display = 'none'; });
    });
  }

  load();
})();
