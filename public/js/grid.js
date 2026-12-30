/**
 * Nog-gle: the screens. Live rooms (SSE) and a solo round against the clock.
 */
(function () {
  const RULES = window.HW_GRID_RULES;
  const SOLO_SECONDS = 120;
  const SAVE_EVERY_MS = 700;
  const HIT = 0.4; // how near a tile's middle a swipe must pass, in tiles; under half so diagonals are easy

  let apiFn, toastFn, confettiFn, onExitFn, onStateFn;
  let root = null;

  let playing = null; // the round being played on this phone
  let screenKey = null; // what is on screen, so repeat updates don't rebuild it
  let tick = null;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = sel => root.querySelector(sel);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const face = tile => (tile === 'QU' ? 'Qu' : tile);

  function init(opts) {
    ({ api: apiFn, toast: toastFn, confetti: confettiFn, onExit: onExitFn, onState: onStateFn } = opts);
    root = document.getElementById('grid-content');
    document.addEventListener('keydown', onKey);
  }

  function stopPlaying() {
    clearInterval(tick);
    if (playing) { clearTimeout(playing.saveTimer); clearTimeout(playing.noteTimer); }
    playing = null;
  }

  function reset() {
    stopPlaying();
    screenKey = null;
    root.innerHTML = '';
  }

  /** The first tap asks, the second does it, so a stray thumb can't end someone's game. */
  function twoTaps(btn, question, fn) {
    const label = btn.textContent;
    let armed = null;
    const disarm = () => { clearTimeout(armed); armed = null; btn.textContent = label; btn.classList.remove('armed'); };
    btn.addEventListener('click', () => {
      if (armed) { disarm(); fn(); return; }
      btn.textContent = question;
      btn.classList.add('armed');
      armed = setTimeout(disarm, 3000);
    });
  }

  function armExit(needsConfirm = true) {
    const leave = () => { reset(); onExitFn(); };
    const btn = $('#grid-exit-btn');
    if (needsConfirm) twoTaps(btn, 'Tap again to leave', leave);
    else btn.addEventListener('click', leave);
  }

  /** Runs a button's action once at a time, and gives the button back if it fails. */
  function onTap(sel, fn) {
    const btn = $(sel);
    if (!btn) return;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try { await fn(); } catch (err) { toastFn(err.message, 'error'); }
      btn.disabled = false;
    });
  }

  function head(pill, middle = '') {
    return `
      <div class="grid-head">
        <span class="step-pill">${esc(pill)}</span>
        ${middle}
        <button id="grid-exit-btn" class="btn btn-ghost btn-sm" type="button">← Leave</button>
      </div>`;
  }

  function boardHtml(tiles, id) {
    return `
      <div class="grid-board" id="${id}">
        ${tiles.map((t, i) => `<div class="grid-tile" data-tile="${i}"><span>${face(t)}</span></div>`).join('')}
        <svg class="grid-line" viewBox="0 0 ${RULES.SIZE} ${RULES.SIZE}" aria-hidden="true"><polyline /></svg>
      </div>`;
  }

  function drawPath(board, path, tone = '') {
    board.querySelectorAll('.grid-tile').forEach((el, i) => {
      el.classList.toggle('on', path.includes(i));
      el.classList.toggle('last', path[path.length - 1] === i);
    });
    board.dataset.tone = tone;
    board.querySelector('polyline').setAttribute('points',
      path.map(i => `${i % RULES.SIZE + 0.5},${Math.floor(i / RULES.SIZE) + 0.5}`).join(' '));
  }

  // ── Playing ──
  // opts: key, pill, tiles, isWord(word), words, introMs, remainingMs, save(words, done), stop, solo
  function renderPlaying(opts) {
    stopPlaying();
    screenKey = opts.key;
    root.innerHTML = `
      <div class="grid-play intro">
        ${head(opts.pill, '<span id="grid-timer" class="timer-pill"></span>')}
        <div id="grid-crowd" class="grid-crowd"${opts.solo ? ' hidden' : ''}></div>
        <div id="grid-word" class="grid-word" aria-live="polite"></div>
        <div class="grid-stage">
          ${boardHtml(opts.tiles, 'grid-board')}
          <div class="grid-intro"><span>Get ready</span><b id="grid-countdown">3</b><small>Swipe across touching letters, or tap them one by one</small></div>
        </div>
        <div class="grid-buttons">
          <button id="grid-clear-btn" class="btn btn-outline" type="button">Clear</button>
          <button id="grid-enter-btn" class="btn btn-pine" type="button">Enter</button>
        </div>
        <div class="grid-found">
          <div class="grid-found-head"><strong id="grid-tally"></strong><button id="grid-stop-btn" class="btn btn-ghost btn-sm" type="button" hidden>End round</button></div>
          <div id="grid-mine" class="grid-mine"></div>
        </div>
      </div>`;
    armExit();

    playing = {
      ...opts,
      board: $('#grid-board'),
      found: [...opts.words],
      path: [],
      typed: '',
      drag: null,
      over: false,
      introEnds: Date.now() + opts.introMs,
      endsAt: Date.now() + opts.remainingMs,
      saveTimer: null,
      noteTimer: null
    };
    const p = playing;
    wireBoard(p);
    $('#grid-clear-btn').addEventListener('click', () => setPath(p, []));
    $('#grid-enter-btn').addEventListener('click', () => submit(p));
    if (opts.stop) twoTaps($('#grid-stop-btn'), 'Tap again to end it', () => opts.stop().catch(err => toastFn(err.message, 'error')));
    setPath(p, []);
    paintFound(p);
    window.scrollTo({ top: 0, behavior: 'instant' });
    onTick();
    tick = setInterval(onTick, 200);
  }

  const canPlay = p => p === playing && !p.over && Date.now() >= p.introEnds;
  const wordOf = p => p.typed || p.path.map(i => p.tiles[i]).join('');

  /** Shows the word being built. Typing shows letters even before they can be found on the board. */
  function setPath(p, path, typed = '') {
    clearTimeout(p.noteTimer);
    p.path = path;
    p.typed = typed;
    drawPath(p.board, path);
    const el = $('#grid-word');
    el.className = 'grid-word';
    el.textContent = wordOf(p) || '\u00a0';
    const empty = !wordOf(p);
    $('#grid-clear-btn').disabled = empty;
    $('#grid-enter-btn').disabled = empty;
  }

  function submit(p) {
    if (!canPlay(p)) return;
    const word = wordOf(p);
    const path = p.typed ? RULES.findPath(p.tiles, word) || [] : p.path;
    if (!word) return;
    let tone = 'bad';
    let note;
    if (word.length < RULES.MIN_LETTERS) note = 'Three letters or more';
    else if (!path.length) note = `${word} isn’t on the board`;
    else if (p.found.includes(word)) { tone = 'again'; note = `Already got ${word}`; }
    else if (!p.isWord(word)) note = `${word} isn’t in the dictionary`;
    else {
      tone = 'good';
      note = `${word} +${RULES.points(word)}`;
      p.found.push(word);
      paintFound(p);
      if (p.save && !p.saveTimer) p.saveTimer = setTimeout(() => { p.saveTimer = null; p.save(p.found, false).catch(() => {}); }, SAVE_EVERY_MS);
    }
    setPath(p, []);
    drawPath(p.board, path, tone);
    const el = $('#grid-word');
    el.className = `grid-word ${tone}`;
    el.textContent = note;
    p.noteTimer = setTimeout(() => { if (p === playing) setPath(p, []); }, tone === 'good' ? 700 : 1300);
  }

  function paintFound(p) {
    const total = p.found.reduce((sum, w) => sum + RULES.points(w), 0);
    $('#grid-tally').textContent = p.found.length ? `${plural(p.found.length, 'word')} · ${plural(total, 'point')}` : 'Your words will show up here';
    $('#grid-mine').innerHTML = [...p.found].reverse().map(w => `<span class="word-chip">${w}</span>`).join('');
  }

  function wireBoard(p) {
    const { board } = p;
    const at = e => {
      const r = board.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width * RULES.SIZE, y: (e.clientY - r.top) / r.height * RULES.SIZE };
    };
    const tileAt = ({ x, y }, reach) => {
      const c = Math.floor(x);
      const r = Math.floor(y);
      if (c < 0 || r < 0 || c >= RULES.SIZE || r >= RULES.SIZE) return -1;
      return Math.hypot(x - c - 0.5, y - r - 0.5) <= reach ? r * RULES.SIZE + c : -1;
    };

    board.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || !canPlay(p)) return;
      const tile = tileAt(at(e), 1);
      if (tile < 0) return;
      e.preventDefault();
      board.setPointerCapture(e.pointerId);
      const before = p.typed ? [] : p.path;
      p.drag = { last: at(e), start: tile, before, moved: false };
      // A tap carries on the word so far; whether this is a tap is only known once it moves or lifts
      const seen = before.indexOf(tile);
      if (seen >= 0) return;
      const joins = before.length && RULES.touching(before[before.length - 1], tile);
      setPath(p, joins ? [...before, tile] : [tile]);
    });

    board.addEventListener('pointermove', e => {
      const d = p.drag;
      if (!d || !e.isPrimary || !canPlay(p)) return;
      const to = at(e);
      // Quick swipes report few points, so check everywhere in between
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - d.last.x, to.y - d.last.y) / 0.15));
      for (let i = 1; i <= steps; i++) {
        const tile = tileAt({ x: d.last.x + (to.x - d.last.x) * i / steps, y: d.last.y + (to.y - d.last.y) * i / steps }, HIT);
        if (tile < 0 || (!d.moved && tile === d.start)) continue;
        if (!d.moved) {
          d.moved = true;
          // A swipe that starts on a used letter, other than the last one, is a new word
          if (d.before.includes(d.start) && d.before[d.before.length - 1] !== d.start) setPath(p, [d.start]);
        }
        const { path } = p;
        if (tile === path[path.length - 1]) continue;
        if (tile === path[path.length - 2]) setPath(p, path.slice(0, -1));
        else if (!path.includes(tile) && RULES.touching(path[path.length - 1], tile)) setPath(p, [...path, tile]);
      }
      d.last = to;
    });

    board.addEventListener('pointerup', e => {
      const d = p.drag;
      if (!d || !e.isPrimary) return;
      p.drag = null;
      if (!canPlay(p)) return;
      if (d.moved) { submit(p); return; }
      // Tapping the last letter again enters the word; tapping an earlier one goes back to it
      const seen = d.before.indexOf(d.start);
      if (seen < 0) return;
      if (seen < d.before.length - 1) setPath(p, d.before.slice(0, seen + 1));
      else if (d.before.length === 1) setPath(p, []);
      else submit(p);
    });

    board.addEventListener('pointercancel', () => {
      if (p.drag) { p.drag = null; setPath(p, []); }
    });
  }

  function onKey(e) {
    const p = playing;
    if (!p || !canPlay(p) || e.ctrlKey || e.metaKey || e.altKey || !document.getElementById('view-grid').classList.contains('active')) return;
    if (document.querySelector('.modal-backdrop.open')) return;
    const current = wordOf(p);
    let next;
    if (e.key === 'Enter') { e.preventDefault(); submit(p); return; }
    if (e.key === 'Escape') next = '';
    else if (e.key === 'Backspace') next = current.slice(0, -1);
    else if (/^[a-z]$/i.test(e.key) && current.length < 17) next = current + e.key.toUpperCase();
    else return;
    e.preventDefault();
    setPath(p, RULES.findPath(p.tiles, next) || [], next);
  }

  function onTick() {
    const p = playing;
    // Went back to the home page during a solo round: stop here instead of running on unseen
    if (p.solo && !document.getElementById('view-grid').classList.contains('active')) { reset(); return; }
    const now = Date.now();
    const box = $('.grid-play');
    if (now < p.introEnds) $('#grid-countdown').textContent = Math.min(3, Math.ceil((p.introEnds - now) / 1000));
    else box.classList.remove('intro');
    const left = Math.max(0, p.endsAt - now);
    const secs = Math.ceil(Math.min(left, p.endsAt - p.introEnds) / 1000);
    const pill = $('#grid-timer');
    pill.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    pill.classList.toggle('urgent', secs <= 10);
    if (left === 0 && !p.over) finish(p);
  }

  async function finish(p) {
    // A word swiped to the end but not let go of in time still counts
    if (p.drag?.moved && !p.found.includes(wordOf(p)) && p.isWord(wordOf(p))) { p.found.push(wordOf(p)); paintFound(p); }
    p.over = true;
    p.drag = null;
    clearTimeout(p.saveTimer);
    setPath(p, []);
    $('.grid-play').classList.add('over');
    $('#grid-word').textContent = 'Time’s up!';
    for (let tries = 0; tries < 3 && p === playing; tries++) {
      try { await p.save(p.found, true); return; } catch { await new Promise(r => setTimeout(r, 1000)); }
    }
  }

  // ── Live rooms ──
  function syncMultiplayer(rs, myId) {
    const gr = rs.grid;
    const isHost = rs.hostId === myId;
    const post = async (action, body = {}) => {
      const res = await apiFn(`/api/rooms/${rs.code}/grid/${action}`, 'POST', { playerId: myId, gameId: gr.gameId, round: gr.round, ...body });
      if (res.state) onStateFn(res.state);
    };
    const roomPost = action => apiFn(`/api/rooms/${rs.code}/${action}`, 'POST', { playerId: myId });
    const pill = `Round ${gr.round} of ${gr.totalRounds}`;

    if (rs.phase !== 'grid_playing') {
      stopPlaying();
      renderScores({ rs, gr, isHost, post, roomPost, pill });
      return;
    }
    const key = `${gr.gameId}-${gr.round}-play`;
    if (screenKey !== key || !playing) {
      const codes = new Set(gr.codes);
      renderPlaying({
        key, pill,
        tiles: gr.tiles,
        isWord: w => codes.has(RULES.code(w, gr.salt)),
        words: gr.myWords,
        introMs: gr.introMs,
        remainingMs: gr.remainingMs,
        save: (words, done) => post('words', done ? { words, done } : { words }),
        stop: () => post('finish')
      });
    } else if (!playing.over) {
      playing.endsAt = Date.now() + gr.remainingMs;
    }
    playing.gameId = gr.gameId;
    playing.round = gr.round;
    $('#grid-stop-btn').hidden = !isHost;
    $('#grid-crowd').innerHTML = gr.seats.map((s, i) => `
      <span class="grid-rival${i === gr.mySeat ? ' me' : ''}"><i style="background:${esc(s.color)};">${esc(s.emoji)}</i>${esc(i === gr.mySeat ? 'You' : s.name)} <b data-seat="${i}">${s.count}</b></span>`).join('');
  }

  /** Someone found a word: only how many is sent, never which. */
  function applyCount(d) {
    if (!playing || playing.gameId !== d.gameId || playing.round !== d.round) return;
    const el = $(`#grid-crowd [data-seat="${d.seat}"]`);
    if (el) el.textContent = d.count;
  }

  // ── Results ──
  /** The board and every word found, best first. Tapping a word shows where it was. */
  function wordsCard({ tiles, words, missed, seats, mySeat, solo }) {
    const chip = (w, i, kind) => `
      <button class="grid-result${kind}" data-word="${w.word}" data-i="${i}" type="button">${w.word}${solo || !w.seats.length ? '' : `<i>${w.seats.map(s => esc(seats[s].emoji)).join('')}</i>`}</button>`;
    const groups = [];
    words.forEach((w, i) => {
      const worth = RULES.points(w.word);
      if (groups[groups.length - 1]?.worth !== worth) groups.push({ worth, html: '' });
      groups[groups.length - 1].html += chip(w, i, `${w.seats.includes(mySeat) ? ' mine' : ''}${w.points ? '' : ' zero'}`);
    });
    return `
      <div class="card grid-words">
        <div class="grid-peek">
          ${boardHtml(tiles, 'grid-peek-board')}
          <p id="grid-peek-text" aria-live="polite">Tap a word to see where it was hiding.</p>
        </div>
        ${groups.map(g => `<h4>${plural(g.worth, 'point')}${solo ? '' : ' each'}</h4><div class="grid-results">${g.html}</div>`).join('') || '<p class="muted">Nobody found a word. Tough board!</p>'}
        ${missed.length ? `<h4>${solo ? 'You missed' : 'Everyone missed'}</h4><div class="grid-results">${missed.map(w => chip({ word: w, seats: [] }, -1, ' missed')).join('')}</div>` : ''}
      </div>`;
  }

  function wireWords({ tiles, words, seats, mySeat, solo }) {
    const board = $('#grid-peek-board');
    root.querySelectorAll('.grid-result').forEach(btn => btn.addEventListener('click', () => {
      root.querySelectorAll('.grid-result.picked').forEach(b => b.classList.remove('picked'));
      btn.classList.add('picked');
      const w = words[btn.dataset.i];
      const { word } = btn.dataset;
      drawPath(board, RULES.findPath(tiles, word) || [], 'good');
      const who = w && !solo ? w.seats.map(s => (s === mySeat ? 'you' : seats[s].name)).join(', ') : '';
      const worth = w && !w.points ? 'found more than once, so no points' : plural(RULES.points(word), 'point');
      $('#grid-peek-text').innerHTML = `<strong>${word}</strong><br>${worth}${who ? `<br>Found by ${esc(who)}` : ''}`;
    }));
  }

  function renderScores({ rs, gr, isHost, post, roomPost, pill }) {
    const over = rs.phase === 'grid_over';
    const base = `${gr.gameId}-${gr.round}-scores`;
    const key = `${base}-${isHost}`;
    if (screenKey === key) return;
    const fresh = !(screenKey || '').startsWith(base);
    screenKey = key;
    const ranked = gr.seats.map((s, i) => ({ ...s, i })).sort((a, b) => b.score - a.score || b.roundPoints - a.roundPoints);
    const top = ranked[0].score;
    const winners = ranked.filter(s => s.score === top);
    let title = `Round ${gr.round} scores`;
    if (over) {
      if (!top) title = 'Nobody scored. Impressive!';
      else if (winners.length > 1) title = `It’s a tie: ${esc(winners.map(s => s.name).join(' & '))}! 🎉`;
      else title = `${winners[0].i === gr.mySeat ? 'You win!' : `${esc(winners[0].name)} wins!`} 🎉`;
    }
    const view = { tiles: gr.tiles, words: gr.results.words, missed: gr.results.missed, seats: gr.seats, mySeat: gr.mySeat };
    root.innerHTML = `
      ${head(over ? 'Final scores' : pill)}
      <div class="card">
        <h2>${title}</h2>
        <div class="lb-list mt-2">${ranked.map(s => `
          <div class="lb-row">
            <span class="lb-rank">${top && s.score === top ? '👑' : 1 + ranked.filter(o => o.score > s.score).length}</span>
            <div>
              <div class="lb-name">${esc(s.emoji)} ${esc(s.name)}${s.i === gr.mySeat ? ' (You)' : ''}</div>
              <div class="lb-stats"><span>+${s.roundPoints} this round</span><span>${plural(s.count, 'word')}</span></div>
            </div>
            <strong class="grid-total">${s.score}</strong>
          </div>`).join('')}
        </div>
        ${gr.shared ? '' : '<p class="muted mt-2">Cutthroat rule: words found by two or more people score nothing.</p>'}
        ${gr.mySeat < 0 ? '<p class="muted mt-2">You’re in from the next round!</p>' : ''}
      </div>
      ${wordsCard(view)}
      <div class="reveal-controls">
        ${!isHost ? `<p class="muted" style="text-align:center;">Waiting for the host to start the next ${over ? 'game' : 'round'}…</p>`
          : over ? `<div class="reveal-row"><button id="grid-lobby-btn" class="btn btn-outline" type="button">Change Game</button><button id="grid-again-btn" class="btn btn-pine" type="button">Play Again</button></div>`
          : `<button id="grid-round-btn" class="btn btn-pine btn-lg btn-block" type="button">Start Round ${gr.round + 1} of ${gr.totalRounds}</button>`}
      </div>`;
    armExit(!over);
    wireWords(view);
    if (fresh) window.scrollTo({ top: 0, behavior: 'instant' });
    if (fresh && over && top) confettiFn();
    onTap('#grid-round-btn', () => post('next-round'));
    onTap('#grid-again-btn', () => roomPost('start'));
    onTap('#grid-lobby-btn', () => roomPost('back-to-lobby'));
  }

  // ── Solo: one round against the clock on this phone ──
  async function startSolo() {
    reset();
    root.innerHTML = '<div class="card helper-center">Shaking up the letters…</div>';
    const waiting = root.firstChild;
    let board;
    try { board = await apiFn('/api/grid/board'); } catch {
      if (root.firstChild === waiting) { toastFn('Couldn’t get a board. Check your connection and try again.', 'error'); reset(); onExitFn(); }
      return;
    }
    // Left, or joined a room, while the board was on its way
    if (root.firstChild !== waiting || !document.getElementById('view-grid').classList.contains('active')) return;
    const valid = new Set(board.words);
    renderPlaying({
      key: `solo-${Date.now()}`,
      solo: true,
      pill: 'Solo round',
      tiles: board.tiles,
      isWord: w => valid.has(w),
      words: [],
      introMs: RULES.INTRO_MS,
      remainingMs: RULES.INTRO_MS + SOLO_SECONDS * 1000,
      save: async (words, done) => { if (done) setTimeout(() => { if (playing?.solo) renderSoloResult(board, words); }, 900); }
    });
  }

  function renderSoloResult(board, found) {
    stopPlaying();
    const { points: [total], words } = RULES.score([found], true);
    const missed = board.everyday.filter(w => !found.includes(w)).sort((a, b) => b.length - a.length).slice(0, 12);
    const view = { tiles: board.tiles, words, missed, seats: [], mySeat: 0, solo: true };
    root.innerHTML = `
      ${head('Solo round')}
      <div class="card helper-center">
        <h2>${plural(total, 'point')}${total >= 20 ? ' 🎉' : ''}</h2>
        <p class="muted mt-1">You found ${plural(found.length, 'word')}. This board was hiding ${board.words.length}.</p>
      </div>
      ${wordsCard(view)}
      <div class="reveal-controls">
        <button id="grid-solo-btn" class="btn btn-pine btn-lg btn-block" type="button">Try Another Board</button>
      </div>`;
    armExit(false);
    wireWords(view);
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (total >= 20) confettiFn();
    onTap('#grid-solo-btn', startSolo);
  }

  window.HW_GRID = { init, reset, syncMultiplayer, startSolo, applyCount };
})();
