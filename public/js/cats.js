/**
 * Santa-gories: the screens. Live rooms (SSE) and a solo round against the clock.
 */
(function () {
  const RULES = window.HW_CATS_RULES;
  const SOLO_SECONDS = 90;
  const SAVE_EVERY_MS = 500;
  const REACTIONS = ['😂', '😱', '🤔', '👏', '🔥'];
  const VERDICTS = {
    ok: '+1 point',
    same: 'Same answer',
    letter: 'Wrong letter',
    voted: 'Voted out',
    blank: 'No answer'
  };

  let apiFn, toastFn, confettiFn, onExitFn, onStateFn;
  let root = null;

  let writing = null; // the round being written on this phone
  let screenKey = null; // what is on screen, so repeat updates don't rebuild it
  let tick = null;
  let skipTimer = null;
  const soloUsed = { letters: new Set(), categories: new Set() };

  function init(opts) {
    ({ api: apiFn, toast: toastFn, confetti: confettiFn, onExit: onExitFn, onState: onStateFn } = opts);
    root = document.getElementById('cats-content');
  }

  function stopWriting() {
    clearInterval(tick);
    clearTimeout(skipTimer);
    if (writing) clearTimeout(writing.saveTimer);
    writing = null;
  }

  function reset() {
    stopWriting();
    screenKey = null;
    root.innerHTML = '';
  }

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = sel => root.querySelector(sel);

  /** Leaving takes two taps, so a stray thumb can't end someone's game. */
  function armExit(needsConfirm = true) {
    const btn = $('#cats-exit-btn');
    let armed = null;
    btn.addEventListener('click', () => {
      if (armed || !needsConfirm) { clearTimeout(armed); reset(); onExitFn(); return; }
      btn.textContent = 'Tap again to leave';
      btn.classList.add('armed');
      armed = setTimeout(() => { armed = null; btn.textContent = '← Leave'; btn.classList.remove('armed'); }, 3000);
    });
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

  function head(pill, clock = '') {
    return `
      <div class="cats-head">
        <span class="step-pill">${esc(pill)}</span>
        ${clock}
        <button id="cats-exit-btn" class="btn btn-ghost btn-sm" type="button">← Leave</button>
      </div>`;
  }

  // ── Writing ──
  // opts: key, pill, letter, categories, answers, introMs, remainingMs, save(answers), finish(answers, done)
  function renderWriting(opts) {
    stopWriting();
    screenKey = opts.key;
    const { letter } = opts;
    root.innerHTML = `
      <div class="cats-write intro">
        <div class="cats-bar">
          ${head(opts.pill, `<span id="cats-timer" class="timer-pill"${opts.remainingMs === null ? ' hidden' : ''}></span>`)}
          <div class="cats-letter-row"><b class="cats-letter">${letter}</b><span>Everything starts with <strong>${letter}</strong>. Try for answers nobody else will think of.</span></div>
        </div>
        <div class="cats-intro" aria-live="assertive"><span>Your letter is</span><b>${letter}</b></div>
        <form id="cats-form" class="card cats-form" autocomplete="off">
          ${opts.categories.map((c, i) => `
            <div class="cats-field">
              <label for="cats-a${i}">${esc(c)}</label>
              <input id="cats-a${i}" class="input" type="text" maxlength="${RULES.MAX_ANSWER}" value="${esc(opts.answers[i] || '')}"
                autocomplete="off" autocapitalize="words" enterkeyhint="${i + 1 < opts.categories.length ? 'next' : 'done'}" aria-describedby="cats-h${i}" />
              <small id="cats-h${i}" class="cats-hint" hidden>Needs to start with ${letter}</small>
            </div>`).join('')}
          <button id="cats-done-btn" class="btn btn-pine btn-lg btn-block" type="submit">I’m Done</button>
        </form>
        <div id="cats-waiting" class="card helper-center" hidden></div>
      </div>`;
    armExit();

    const inputs = [...root.querySelectorAll('.cats-field input')];
    writing = {
      ...opts,
      inputs,
      done: false,
      timeUp: false,
      introEnds: Date.now() + opts.introMs,
      endsAt: opts.remainingMs === null ? null : Date.now() + opts.remainingMs,
      saveTimer: null
    };
    const w = writing;

    inputs.forEach((input, i) => {
      const check = () => {
        const v = input.value.trim();
        $(`#cats-h${i}`).hidden = !v || /^(a|an|the)$/i.test(v) || RULES.fits(v, letter);
      };
      check();
      input.addEventListener('input', () => {
        check();
        if (w.save && !w.saveTimer) w.saveTimer = setTimeout(() => { w.saveTimer = null; w.save(answersOf(w)); }, SAVE_EVERY_MS);
      });
      input.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        if (inputs[i + 1]) inputs[i + 1].focus();
        else input.blur();
      });
    });
    $('#cats-form').addEventListener('submit', e => {
      e.preventDefault();
      setDone(w, !w.done);
    });

    onTick();
    tick = setInterval(onTick, 200);
  }

  const answersOf = w => w.inputs.map(i => i.value);

  function onTick() {
    const w = writing;
    // Went back to the home page during a solo round: stop here instead of running on unseen
    if (w.solo && !document.getElementById('view-cats').classList.contains('active')) { reset(); return; }
    const now = Date.now();
    const box = $('.cats-write');
    if (box.classList.contains('intro') && now >= w.introEnds) {
      box.classList.remove('intro');
      const empty = w.inputs.find(i => !i.value);
      if (!w.done && empty) empty.focus({ preventScroll: true });
    }
    if (w.endsAt === null) return;
    const left = Math.max(0, w.endsAt - now);
    const secs = Math.ceil(Math.min(left, w.endsAt - w.introEnds) / 1000);
    const pill = $('#cats-timer');
    pill.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    pill.classList.toggle('urgent', secs <= 10);
    if (left === 0 && !w.timeUp) {
      w.timeUp = true;
      // The server has what was saved while typing, so a failure here loses next to nothing
      if (!w.done) setDone(w, true);
      else paintDone(w);
    }
  }

  async function setDone(w, done) {
    if (w.busy) return;
    w.busy = true;
    clearTimeout(w.saveTimer);
    w.saveTimer = null;
    const before = w.done;
    w.done = done;
    paintDone(w);
    try {
      await w.finish(answersOf(w), done);
    } catch (err) {
      if (!w.timeUp) {
        w.done = before;
        toastFn(`That didn’t send (${err.message}). Tap to try again.`, 'error');
      }
    }
    w.busy = false;
    if (w !== writing) return;
    // The clock ran out while a "keep writing" tap was on its way
    if (w.timeUp && !w.done) setDone(w, true);
    else paintDone(w);
  }

  function paintDone(w) {
    if (w !== writing) return;
    const locked = w.done || w.timeUp;
    w.inputs.forEach(i => { i.readOnly = locked; if (locked) i.blur(); });
    $('.cats-write').classList.toggle('done', locked);
    const btn = $('#cats-done-btn');
    btn.textContent = w.timeUp ? 'Time’s up!' : w.done ? 'Keep Writing' : 'I’m Done';
    btn.disabled = w.timeUp;
    btn.classList.toggle('btn-pine', !locked);
    btn.classList.toggle('btn-outline', locked);
  }

  // ── Live rooms ──
  function syncMultiplayer(rs, myId) {
    const ca = rs.cats;
    const isHost = rs.hostId === myId;
    const post = async (action, body = {}) => {
      const res = await apiFn(`/api/rooms/${rs.code}/cats/${action}`, 'POST', { playerId: myId, gameId: ca.gameId, round: ca.round, ...body });
      if (res.state) onStateFn(res.state);
    };
    const roomPost = action => apiFn(`/api/rooms/${rs.code}/${action}`, 'POST', { playerId: myId });
    const ctx = { rs, ca, isHost, post, roomPost, pill: `Round ${ca.round} of ${ca.totalRounds}` };
    if (rs.phase === 'cats_writing') syncWriting(ctx);
    else {
      stopWriting();
      if (rs.phase === 'cats_review') renderReview(ctx);
      else renderScores(ctx);
    }
  }

  function syncWriting({ ca, isHost, post, pill }) {
    const key = `${ca.gameId}-${ca.round}-write`;
    const me = ca.seats[ca.mySeat];
    if (screenKey !== key || !writing) {
      renderWriting({
        key, pill,
        letter: ca.letter,
        categories: ca.categories,
        answers: ca.myAnswers || [],
        introMs: ca.introMs,
        remainingMs: ca.remainingMs,
        save: answers => post('answers', { answers }).catch(() => {}),
        finish: (answers, done) => post('answers', { answers, done })
      });
      if (me?.done) { writing.done = true; paintDone(writing); }
    } else if (ca.remainingMs !== null) {
      writing.endsAt = Date.now() + ca.remainingMs;
    }

    const box = $('#cats-waiting');
    box.hidden = !me?.done;
    const slow = ca.seats.filter(s => !s.done);
    box.innerHTML = `
      <h3>Got it!</h3>
      <p class="muted mt-1">${slow.length ? `Still writing: ${esc(slow.map(s => s.name).join(', '))}` : 'Everyone is done.'}</p>
      <div class="waiting-list">${ca.seats.map(s => `<span class="wait-badge ${s.done ? 'done' : ''}">${s.done ? '✓' : s.away ? '💤' : '…'} ${esc(s.name)}${!s.done && s.away ? ' (away)' : ''}</span>`).join('')}</div>
      <button id="cats-finish-btn" class="btn btn-outline mt-3" type="button" hidden>Stop the round now →</button>`;
    onTap('#cats-finish-btn', () => post('finish'));
    clearTimeout(skipTimer);
    const show = () => { const b = $('#cats-finish-btn'); if (b) b.hidden = false; };
    if (isHost) show();
    else skipTimer = setTimeout(show, ca.skipInMs + 500);
  }

  function renderReview({ rs, ca, isHost, post, pill }) {
    const c = ca.reviewIdx;
    const key = `${ca.gameId}-${ca.round}-review-${c}`;
    const fresh = screenKey !== key;
    const first = fresh && !(screenKey || '').includes('-review-');
    screenKey = key;
    const last = c + 1 === ca.categories.length;
    const rows = ca.seats.map((s, i) => ({ s, i, a: ca.answers[i] }));
    const written = rows.filter(r => r.a.verdict !== 'blank');
    const blank = rows.filter(r => r.a.verdict === 'blank');

    root.innerHTML = `
      ${head(pill)}
      <div class="cats-review${fresh ? ' fresh' : ''}">
        <div class="prompt-banner">
          <small>Category ${c + 1} of ${ca.categories.length} · Letter ${ca.letter}</small>
          <strong>${esc(ca.categories[c])}</strong>
        </div>
        ${ca.mySeat < 0 ? '<p class="muted helper-center">You’re in from the next round. You can vote on this one!</p>' : ''}
        <div class="cats-answers">
          ${written.map(({ s, i, a }) => {
            const votable = i !== ca.mySeat && (a.verdict === 'ok' || a.verdict === 'voted');
            const count = a.votes ? ` · ${a.votes} of ${a.needed} votes to toss it` : '';
            return `
            <div class="cats-answer ${a.verdict}">
              <span class="roster-avatar" style="background:${esc(s.color)};">${esc(s.emoji)}</span>
              <div class="cats-answer-text">
                <span>${esc(s.name)}${i === ca.mySeat ? ' (You)' : ''}</span>
                <strong>${esc(a.text)}</strong>
                <small>${VERDICTS[a.verdict]}${a.verdict === 'ok' ? count : ''}</small>
              </div>
              ${votable ? `<button class="btn btn-outline btn-sm cats-no${a.myVote ? ' armed' : ''}" data-seat="${i}" type="button" aria-pressed="${a.myVote}">${a.myVote ? 'Take back' : '👎 No way'}</button>` : ''}
            </div>`;
          }).join('') || '<div class="card helper-center">Nobody came up with anything. Tough one!</div>'}
        </div>
        ${blank.length && written.length ? `<p class="muted cats-blank">No answer: ${esc(blank.map(r => r.s.name).join(', '))}</p>` : ''}
      </div>
      <div class="reveal-controls">
        <div class="reaction-bar">${REACTIONS.map(em => `<button class="react-btn" data-react="${em}" type="button" aria-label="React ${em}">${em}</button>`).join('')}</div>
        ${isHost ? `
          <div class="reveal-row">
            <button id="cats-back-btn" class="btn btn-outline" type="button"${c ? '' : ' disabled'}>← Back</button>
            <button id="cats-next-btn" class="btn btn-pine" type="button">${last ? 'See the Scores' : 'Next Category →'}</button>
          </div>` : '<p class="muted" style="text-align:center;">Argue away! The host moves on.</p>'}
      </div>`;
    armExit();
    if (first) window.scrollTo({ top: 0, behavior: 'instant' });
    root.querySelectorAll('.cats-no').forEach(btn => btn.addEventListener('click', () => {
      btn.disabled = true;
      const seat = Number(btn.dataset.seat);
      post('vote', { category: c, seat, no: !ca.answers[seat].myVote }).catch(err => { btn.disabled = false; toastFn(err.message, 'error'); });
    }));
    root.querySelectorAll('.react-btn').forEach(btn => btn.addEventListener('click', () => {
      apiFn(`/api/rooms/${rs.code}/draw/react`, 'POST', { playerId: window.HW_APP.getPlayerId(), emoji: btn.dataset.react }).catch(() => {});
    }));
    onTap('#cats-back-btn', () => post('review', { from: c, back: true }));
    onTap('#cats-next-btn', () => post('review', { from: c }));
    if (c === 0) $('#cats-back-btn')?.setAttribute('disabled', '');
  }

  function recap(results, categories, title) {
    return `
      <div class="card">
        <h3>${title}</h3>
        <ul class="cats-recap">${results.map((r, i) => `
          <li class="${r.verdict}"><span>${esc(categories[i])}</span><strong>${esc(r.text || '…')}</strong><small>${VERDICTS[r.verdict]}</small></li>`).join('')}</ul>
      </div>`;
  }

  function renderScores({ rs, ca, isHost, post, roomPost, pill }) {
    const over = rs.phase === 'cats_over';
    const key = `${ca.gameId}-${ca.round}-scores-${isHost}`;
    if (screenKey === key) return;
    const fresh = !(screenKey || '').startsWith(`${ca.gameId}-${ca.round}-scores`);
    screenKey = key;
    const ranked = ca.seats.map((s, i) => ({ ...s, i })).sort((a, b) => b.score - a.score || b.roundPoints - a.roundPoints);
    const top = ranked[0].score;
    const winners = ranked.filter(s => s.score === top);
    let title = `Round ${ca.round} scores`;
    if (over) {
      if (!top) title = 'Nobody scored. Impressive!';
      else if (winners.length > 1) title = `It’s a tie: ${esc(winners.map(s => s.name).join(' & '))}! 🎉`;
      else title = `${winners[0].i === ca.mySeat ? 'You win!' : `${esc(winners[0].name)} wins!`} 🎉`;
    }
    root.innerHTML = `
      ${head(over ? 'Final scores' : pill)}
      <div class="card">
        <h2>${title}</h2>
        <div class="lb-list mt-2">${ranked.map(s => `
          <div class="lb-row">
            <span class="lb-rank">${top && s.score === top ? '👑' : 1 + ranked.filter(o => o.score > s.score).length}</span>
            <div>
              <div class="lb-name">${esc(s.emoji)} ${esc(s.name)}${s.i === ca.mySeat ? ' (You)' : ''}</div>
              <div class="lb-stats"><span>+${s.roundPoints} this round</span></div>
            </div>
            <strong class="cats-total">${s.score}</strong>
          </div>`).join('')}
        </div>
      </div>
      ${ca.mySeat >= 0 ? recap(ca.myResults, ca.categories, `Your answers for ${ca.letter}`) : ''}
      <div class="reveal-controls">
        ${!isHost ? `<p class="muted" style="text-align:center;">Waiting for the host to start the next ${over ? 'game' : 'round'}…</p>`
          : over ? `<div class="reveal-row"><button id="cats-lobby-btn" class="btn btn-outline" type="button">Change Game</button><button id="cats-again-btn" class="btn btn-pine" type="button">Play Again</button></div>`
          : `<button id="cats-round-btn" class="btn btn-pine btn-lg btn-block" type="button">Start Round ${ca.round + 1} of ${ca.totalRounds}</button>`}
      </div>`;
    armExit(!over);
    if (fresh) window.scrollTo({ top: 0, behavior: 'instant' });
    if (fresh && over && top) confettiFn();
    onTap('#cats-round-btn', () => post('next-round'));
    onTap('#cats-again-btn', () => roomPost('start'));
    onTap('#cats-lobby-btn', () => roomPost('back-to-lobby'));
  }

  // ── Solo: one round against the clock on this phone ──
  function startSolo() {
    const letter = RULES.drawLetter(soloUsed.letters);
    const categories = RULES.drawCategories(soloUsed.categories);
    renderWriting({
      key: `solo-${Date.now()}`,
      solo: true,
      pill: 'Solo round',
      letter,
      categories,
      answers: [],
      introMs: RULES.INTRO_MS,
      remainingMs: RULES.INTRO_MS + SOLO_SECONDS * 1000,
      finish: async answers => renderSoloResult(letter, categories, RULES.cleanAnswers(answers))
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderSoloResult(letter, categories, answers) {
    stopWriting();
    // Nobody to clash with here, so each answer is judged by itself
    const results = answers.map(text => ({ text, verdict: RULES.judge([text], letter)[0] }));
    const points = results.filter(r => r.verdict === 'ok').length;
    root.innerHTML = `
      ${head('Solo round')}
      <div class="card helper-center">
        <h2>${points} out of ${categories.length}${points === categories.length ? ' 🎉' : ''}</h2>
        <p class="muted mt-1">With family, matching answers score nothing and the table can vote yours out.</p>
      </div>
      ${recap(results, categories, `Your answers for ${letter}`)}
      <div class="reveal-controls">
        <button id="cats-solo-btn" class="btn btn-pine btn-lg btn-block" type="button">Try Another Letter</button>
      </div>`;
    armExit(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (points === categories.length) confettiFn();
    onTap('#cats-solo-btn', async () => startSolo());
  }

  window.HW_CATS = { init, reset, syncMultiplayer, startSolo };
})();
