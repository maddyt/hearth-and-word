/**
 * Elf-le Game Controller
 * Modes: 'daily' | 'bots' | 'multiplayer'
 */
(function () {
  const KB_ROWS = [
    ['Q','W','E','R','T','Y','U','I','O','P'],
    ['A','S','D','F','G','H','J','K','L'],
    ['ENTER','Z','X','C','V','B','N','M','BACK']
  ];

  const STATUS_RANK = { absent: 1, present: 2, correct: 3 };

  let state = {
    mode: null, // 'daily' | 'bots' | 'multiplayer'
    guesses: [],
    statuses: [],
    current: '',
    solved: false,
    failed: false,
    targetWord: null,
    dailyDate: null,
    dailyDayNum: null,
    roomState: null,
    bots: [],
    botTimer: null,
    frostUntil: 0,
    frostTapsLeft: 0,
    frostTimer: null,
    meltedUntil: 0,
    lastRoundKey: null,
    animatingRow: -1
  };

  let onExitCallback = null;
  let apiFn = null;
  let toastFn = null;
  let confettiFn = null;
  let getProfileFn = null;
  let refreshPortalFn = null;

  function init(opts) {
    onExitCallback = opts.onExit;
    apiFn = opts.api;
    toastFn = opts.toast;
    confettiFn = opts.confetti;
    getProfileFn = opts.getProfile;
    refreshPortalFn = opts.refreshPortal;

    document.getElementById('elfle-exit-btn').addEventListener('click', e => {
      // Leaving a live round affects other players, so guard against stray taps
      if (state.mode === 'multiplayer' && state.roomState?.phase === 'elfle_playing' && !confirmTap(e.currentTarget)) return;
      exitGame();
    });
    document.getElementById('elfle-host-end-btn').addEventListener('click', async e => {
      if (!confirmTap(e.currentTarget)) return;
      if (state.mode === 'multiplayer' && state.roomState) {
        await apiFn(`/api/rooms/${state.roomState.code}/elfle/next`, 'POST', { playerId: window.HW_APP.getPlayerId() });
      }
    });

    document.getElementById('elfle-frost-overlay').addEventListener('click', () => {
      if (state.frostUntil <= Date.now()) return;
      state.frostTapsLeft -= 1;
      if (state.frostTapsLeft <= 0) {
        state.meltedUntil = state.frostUntil;
        state.frostUntil = 0;
        toastFn('Ice melted! Back in the race 🔥', 'success');
      }
      renderFrost();
    });

    window.addEventListener('keydown', handleKeyDown);
  }

  // First tap arms the button, second tap within 2.5s confirms
  function confirmTap(btn) {
    if (btn.dataset.armed) {
      clearTimeout(Number(btn.dataset.armed));
      disarm(btn);
      return true;
    }
    btn.dataset.label = btn.textContent;
    btn.textContent = 'Tap again';
    btn.classList.add('armed');
    btn.dataset.armed = String(setTimeout(() => disarm(btn), 2500));
    return false;
  }

  function disarm(btn) {
    btn.textContent = btn.dataset.label;
    btn.classList.remove('armed');
    delete btn.dataset.armed;
  }

  function isActive() {
    return document.getElementById('view-elfle').classList.contains('active');
  }

  function handleKeyDown(e) {
    if (!isActive()) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') {
      // Let Enter activate a focused button (Exit, Next Round…) as usual
      if (e.target?.closest?.('button:not(.kb-key)')) return;
      e.preventDefault();
      pressKey('ENTER');
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      pressKey('BACK');
    } else if (/^[a-zA-Z]$/.test(e.key)) {
      pressKey(e.key.toUpperCase());
    }
  }

  function startDaily(extraFamilyWords) {
    stopTimers();
    const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD local
    const daily = window.HW_WORDS.getDailyWord(today, extraFamilyWords || []);
    const saved = loadDailyProgress(today);

    state = {
      ...state,
      mode: 'daily',
      targetWord: daily.word,
      dailyDate: today,
      dailyDayNum: daily.dayNum,
      guesses: saved ? saved.guesses : [],
      statuses: saved ? saved.statuses : [],
      current: '',
      solved: saved ? saved.solved : false,
      failed: saved ? saved.failed : false,
      roomState: null,
      bots: [],
      frostUntil: 0,
      animatingRow: -1
    };

    document.getElementById('elfle-title').textContent = `Daily Elf-le #${daily.dayNum}`;
    document.getElementById('elfle-subtitle').textContent = `${today} · Same word for the whole family`;
    document.getElementById('elfle-host-end-btn').style.display = 'none';
    document.getElementById('elfle-layout').classList.add('solo');
    document.getElementById('elfle-sidebar').style.display = 'none';

    renderAll();
  }

  function startBotPractice(extraFamilyWords) {
    stopTimers();
    const pool = [...window.HW_WORDS.DAILY_WORDS, ...(extraFamilyWords || []).filter(w => /^[A-Z]{5}$/.test(w))];
    const word = pool[Math.floor(Math.random() * pool.length)];

    state = {
      ...state,
      mode: 'bots',
      targetWord: word,
      guesses: [],
      statuses: [],
      current: '',
      solved: false,
      failed: false,
      roomState: null,
      frostUntil: 0,
      animatingRow: -1,
      bots: [
        { id: 'b1', name: 'Aunt Clara', emoji: '🧣', color: '#B83B3A', statuses: [], solved: false, failed: false, score: 0, nextAt: Date.now() + 7000 + Math.random() * 5000 },
        { id: 'b2', name: 'Cousin Leo', emoji: '🦌', color: '#C68B2C', statuses: [], solved: false, failed: false, score: 0, nextAt: Date.now() + 5500 + Math.random() * 5500 },
        { id: 'b3', name: 'Grandpa Bob', emoji: '☕', color: '#5C8FB8', statuses: [], solved: false, failed: false, score: 0, nextAt: Date.now() + 8000 + Math.random() * 5000 }
      ]
    };

    document.getElementById('elfle-title').textContent = 'Elf-le Practice Race';
    document.getElementById('elfle-subtitle').textContent = 'Race 3 simulated family members to crack the word first!';
    document.getElementById('elfle-host-end-btn').style.display = 'none';
    document.getElementById('elfle-layout').classList.remove('solo');
    document.getElementById('elfle-sidebar').style.display = '';

    renderAll();
    state.botTimer = setInterval(tickBots, 1200);
  }

  function tickBots() {
    if (state.mode !== 'bots' || !isActive()) return;
    const now = Date.now();
    let changed = false;
    state.bots.forEach(bot => {
      if (bot.solved || bot.failed) return;
      if (now < bot.nextAt) return;
      const gIdx = bot.statuses.length;
      const solveProb = [0.02, 0.14, 0.34, 0.58, 0.78, 0.90][gIdx] || 0.9;
      let row;
      if (Math.random() < solveProb) {
        row = ['correct', 'correct', 'correct', 'correct', 'correct'];
        bot.solved = true;
        bot.score += (7 - (gIdx + 1)) * 100 + 80;
        toastFn(`${bot.emoji} ${bot.name} solved it in ${gIdx + 1}!`, 'success');
      } else {
        row = Array.from({ length: 5 }, (_, i) => {
          const r = Math.random();
          if (r < 0.25 + gIdx * 0.1) return 'correct';
          if (r < 0.55) return 'present';
          return 'absent';
        });
        if (gIdx + 1 >= 6) bot.failed = true;
      }
      bot.statuses.push(row);
      bot.nextAt = now + 5000 + Math.random() * 6500;
      changed = true;
    });
    if (changed) renderSidebar();
  }

  function syncMultiplayer(roomState, myPlayerId) {
    state.mode = 'multiplayer';
    state.roomState = roomState;
    const ef = roomState.elfle;
    if (!ef) return;

    const roundKey = `${roomState.code}-${ef.round}-${ef.roundStartedAt}`;
    if (state.lastRoundKey !== roundKey) {
      state.lastRoundKey = roundKey;
      state.current = '';
      state.animatingRow = -1;
      state.frostUntil = 0;
    }

    const me = ef.playerStates.find(p => p.id === myPlayerId);
    if (me) {
      const prevLen = state.guesses.length;
      state.guesses = me.guesses || [];
      state.statuses = me.statuses || [];
      state.solved = me.solved;
      state.failed = me.failed;
      if (state.guesses.length > prevLen) {
        state.animatingRow = state.guesses.length - 1;
        if (me.solved) confettiFn();
      }
      if (me.frozenUntil && me.frozenUntil > Date.now() && me.frozenUntil > state.frostUntil && me.frozenUntil > state.meltedUntil) {
        state.frostUntil = me.frozenUntil;
        state.frostTapsLeft = 5;
      }
    }
    state.targetWord = ef.targetWord;

    const isHost = roomState.hostId === myPlayerId;
    document.getElementById('elfle-title').textContent = `Elf-le Race · Round ${ef.round} / ${ef.totalRounds}`;
    document.getElementById('elfle-subtitle').textContent = roomState.phase === 'elfle_playing'
      ? `Room ${roomState.code} · Crack the secret word first!`
      : `Room ${roomState.code} · Word: ${ef.targetWord || ''}`;
    document.getElementById('elfle-host-end-btn').style.display = (isHost && roomState.phase === 'elfle_playing') ? '' : 'none';
    document.getElementById('elfle-layout').classList.remove('solo');
    document.getElementById('elfle-sidebar').style.display = '';

    renderAll();
  }

  function applySnowballNotice(data, myPlayerId) {
    if (data.toId === myPlayerId) {
      toastFn(`❄️ ${data.fromName} hit you with a Snowball! Tap to melt!`, 'frost');
    } else {
      toastFn(`❄️ ${data.fromName} frosted ${data.toName}!`, 'frost');
    }
  }

  function stopTimers() {
    if (state.botTimer) { clearInterval(state.botTimer); state.botTimer = null; }
    if (state.frostTimer) { clearInterval(state.frostTimer); state.frostTimer = null; }
  }

  function exitGame() {
    stopTimers();
    if (onExitCallback) onExitCallback();
  }

  function pressKey(key) {
    if (state.solved || state.failed) return;
    if (state.mode === 'multiplayer' && state.roomState?.phase !== 'elfle_playing') return;
    if (state.frostUntil > Date.now()) {
      toastFn('Tap the frosted overlay to melt the ice!', 'frost');
      return;
    }

    if (key === 'BACK') {
      if (state.current.length > 0) {
        state.current = state.current.slice(0, -1);
        renderBoard();
      }
      return;
    }
    if (key === 'ENTER') {
      submitGuess();
      return;
    }
    if (state.current.length < 5 && /^[A-Z]$/.test(key)) {
      state.current += key;
      renderBoard();
    }
  }

  async function submitGuess() {
    if (state.current.length !== 5) {
      shakeCurrentRow();
      toastFn('Need 5 letters!', 'error');
      return;
    }
    const guess = state.current.toUpperCase();

    if (state.mode === 'multiplayer') {
      const roundKey = state.lastRoundKey;
      state.current = '';
      try {
        await apiFn(`/api/rooms/${state.roomState.code}/elfle/guess`, 'POST', {
          playerId: window.HW_APP.getPlayerId(),
          guess
        });
      } catch (err) {
        toastFn(err.message, 'error');
        // Rejected guess: put the letters back so the player can edit them
        if (state.lastRoundKey === roundKey && !state.current && !state.solved && !state.failed) {
          state.current = guess;
          renderBoard();
          shakeCurrentRow();
        }
      }
      return;
    }

    const isRealWord = window.HW_DICTIONARY.has(guess)
      || guess === state.targetWord
      || window.HW_APP.getFamilyWords().includes(guess);
    if (!isRealWord) {
      shakeCurrentRow();
      toastFn(`${guess} is not in the dictionary. Try another word!`, 'error');
      return;
    }

    // Local daily or bot race
    const evaluation = window.HW_WORDS.evaluateGuess(guess, state.targetWord);
    state.guesses.push(guess);
    state.statuses.push(evaluation);
    state.animatingRow = state.guesses.length - 1;
    state.current = '';

    const won = evaluation.every(s => s === 'correct');
    if (won) {
      state.solved = true;
      confettiFn();
      const cheers = ['Holiday genius!', 'Brilliant!', 'Spot on!', 'Clutched it!', 'Nice save!', 'Phew!'];
      toastFn(cheers[state.guesses.length - 1] || 'Solved!', 'success');
    } else if (state.guesses.length >= 6) {
      state.failed = true;
      toastFn(`The word was ${state.targetWord}`, 'error');
    }

    if (state.mode === 'daily') {
      saveDailyProgress(state.dailyDate, {
        guesses: state.guesses,
        statuses: state.statuses,
        solved: state.solved,
        failed: state.failed
      });
      if (state.solved || state.failed) {
        const profile = getProfileFn();
        try {
          await apiFn('/api/daily/complete', 'POST', {
            name: profile.name || 'Family Player',
            date: state.dailyDate,
            solved: state.solved,
            guesses: state.guesses.length,
            grid: buildEmojiGrid()
          });
          if (refreshPortalFn) refreshPortalFn();
        } catch { /* offline ok */ }
      }
    }

    renderAll();
  }

  function shakeCurrentRow() {
    const row = document.querySelector(`.wordle-row[data-row="${state.guesses.length}"]`);
    if (!row) return;
    row.classList.remove('shake');
    void row.offsetWidth;
    row.classList.add('shake');
  }

  function buildEmojiGrid() {
    const map = { correct: '🟩', present: '🟨', absent: '⬜' };
    return state.statuses.map(r => r.map(s => map[s] || '⬜').join('')).join('\n');
  }

  function renderAll() {
    renderBoard();
    renderKeyboard();
    renderFrost();
    renderStatusBanner();
    if (state.mode !== 'daily') renderSidebar();
  }

  function renderBoard() {
    const board = document.getElementById('elfle-board');
    if (!board.children.length) {
      for (let r = 0; r < 6; r++) {
        const rowEl = document.createElement('div');
        rowEl.className = 'wordle-row';
        rowEl.dataset.row = String(r);
        for (let c = 0; c < 5; c++) rowEl.appendChild(document.createElement('div'));
        board.appendChild(rowEl);
      }
    }

    // Update tiles in place so animations only play on tiles that changed
    for (let r = 0; r < 6; r++) {
      const word = state.guesses[r];
      const typing = !word && r === state.guesses.length;
      for (let c = 0; c < 5; c++) {
        const tile = board.children[r].children[c];
        const letter = (word ? word[c] : typing ? state.current[c] : '') || '';
        const status = (word && state.statuses[r]?.[c]) || '';
        const reveal = word && r === state.animatingRow;
        let cls = 'tile';
        if (word) cls += ` ${status}`;
        else if (letter) cls += ' filled';
        // Keep a finished flip in place rather than cancelling it mid-way
        if (reveal || (word && tile.classList.contains('reveal') && tile.textContent === letter)) cls += ' reveal';
        tile.style.animationDelay = cls.includes('reveal') ? `${c * 75}ms` : '';
        if (tile.textContent !== letter) tile.textContent = letter;
        if (tile.className !== cls) tile.className = cls;
        const label = letter ? (status ? `${letter}, ${status}` : letter) : 'empty';
        tile.setAttribute('role', 'img');
        tile.setAttribute('aria-label', label);
      }
    }
    state.animatingRow = -1;
  }

  function renderKeyboard() {
    const kb = document.getElementById('elfle-keyboard');
    const frostEl = document.getElementById('elfle-frost-overlay');
    const letterStatus = {};
    state.guesses.forEach((word, rIdx) => {
      const sts = state.statuses[rIdx] || [];
      word.split('').forEach((ch, i) => {
        const s = sts[i];
        if (!s) return;
        if (!letterStatus[ch] || STATUS_RANK[s] > STATUS_RANK[letterStatus[ch]]) {
          letterStatus[ch] = s;
        }
      });
    });

    // Build once, then only recolour: replacing keys mid-tap would drop letters
    // whenever another player's move arrives.
    if (!kb.querySelector('.kb-row')) {
      KB_ROWS.forEach((row, i) => {
        const rowEl = document.createElement('div');
        rowEl.className = `kb-row kb-row-${i + 1}`;
        row.forEach(key => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'kb-key' + (key.length > 1 ? ' wide' : '');
          btn.dataset.key = key;
          btn.textContent = key === 'BACK' ? '⌫' : key;
          btn.addEventListener('click', () => pressKey(key));
          rowEl.appendChild(btn);
        });
        kb.insertBefore(rowEl, frostEl);
      });
    }

    kb.querySelectorAll('.kb-key').forEach(btn => {
      const key = btn.dataset.key;
      const status = letterStatus[key];
      ['correct', 'present', 'absent'].forEach(s => btn.classList.toggle(s, s === status));
      const name = key === 'BACK' ? 'Delete letter' : key === 'ENTER' ? 'Enter guess' : key;
      btn.setAttribute('aria-label', status ? `${name}, ${status}` : name);
    });
  }

  function renderFrost() {
    const el = document.getElementById('elfle-frost-overlay');
    const active = state.frostUntil > Date.now();
    el.style.display = active ? 'flex' : 'none';
    if (active) {
      document.getElementById('elfle-frost-text').textContent = `Tap ${state.frostTapsLeft}× fast to melt the ice!`;
      if (!state.frostTimer) {
        state.frostTimer = setInterval(() => {
          if (state.frostUntil <= Date.now()) {
            el.style.display = 'none';
            clearInterval(state.frostTimer);
            state.frostTimer = null;
          }
        }, 250);
      }
    }
  }

  function renderStatusBanner() {
    const banner = document.getElementById('elfle-status-banner');
    banner.style.display = 'none';
    banner.innerHTML = '';
    // Once finished, the keyboard is dead weight: give its space to the result
    document.getElementById('elfle-keyboard').classList.toggle('done', state.solved || state.failed
      || (state.mode === 'multiplayer' && state.roomState?.phase !== 'elfle_playing'));

    if (state.mode === 'daily' && (state.solved || state.failed)) {
      banner.style.display = 'block';
      banner.innerHTML = `
        <h3>${state.solved ? `Solved in ${state.guesses.length}/6! 🎉` : `Word: ${state.targetWord}`}</h3>
        <p class="muted mt-1">Share your colored grid in the family group chat.</p>
        <div class="mt-2" style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
          <button id="elfle-share-btn" class="btn btn-pine btn-sm" type="button">${canShare() ? 'Share Result' : 'Copy Emoji Grid'}</button>
          <button id="elfle-home-btn" class="btn btn-outline btn-sm" type="button">Back to Portal</button>
        </div>
      `;
      banner.querySelector('#elfle-share-btn').addEventListener('click', async () => {
        const text = `Hearth & Word · Daily Elf-le #${state.dailyDayNum} ${state.solved ? state.guesses.length : 'X'}/6\n${buildEmojiGrid()}`;
        if (canShare()) {
          try { await navigator.share({ text }); return; }
          catch (err) { if (err.name === 'AbortError') return; }
        }
        try { await navigator.clipboard.writeText(text); toastFn('Copied grid to clipboard!', 'success'); }
        catch { toastFn('Could not copy on this browser. Try a screenshot instead!', 'error'); }
      });
      banner.querySelector('#elfle-home-btn').addEventListener('click', exitGame);
      return;
    }

    if (state.mode === 'bots' && (state.solved || state.failed)) {
      banner.style.display = 'block';
      banner.innerHTML = `
        <h3>${state.solved ? `You cracked "${state.targetWord}" in ${state.guesses.length}!` : `Out of tries — it was "${state.targetWord}"`}</h3>
        <div class="mt-2" style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
          <button id="elfle-rematch-bot" class="btn btn-pine btn-sm" type="button">Race Again</button>
          <button id="elfle-home-btn" class="btn btn-outline btn-sm" type="button">Back to Portal</button>
        </div>
      `;
      banner.querySelector('#elfle-rematch-bot').addEventListener('click', () => startBotPractice(window.HW_APP.getFamilyWords()));
      banner.querySelector('#elfle-home-btn').addEventListener('click', exitGame);
      return;
    }

    if (state.mode === 'multiplayer' && state.roomState) {
      const phase = state.roomState.phase;
      const isHost = state.roomState.hostId === window.HW_APP.getPlayerId();
      const ef = state.roomState.elfle;

      if (phase === 'elfle_playing' && (state.solved || state.failed)) {
        banner.style.display = 'block';
        banner.innerHTML = `
          <h3>${state.solved ? `Solved in ${state.guesses.length}/6! 🎉` : 'Out of guesses!'}</h3>
          <p class="muted mt-1">Waiting for everyone else to finish…</p>
        `;
        return;
      }

      if (phase === 'elfle_round_end' || phase === 'elfle_gameover') {
        banner.style.display = 'block';
        const sorted = [...state.roomState.players].sort((a, b) => (b.score || 0) - (a.score || 0));
        const topHtml = sorted.slice(0, 5).map((p, i) => `
          <div class="lb-row" style="padding:8px 12px;">
            <span class="lb-rank">${i === 0 ? '👑' : i + 1}</span>
            <span class="lb-name">${p.emoji} ${escapeHtml(p.name)}</span>
            <span class="racer-score">${p.score || 0} pts</span>
          </div>
        `).join('');

        banner.innerHTML = `
          <h3>${phase === 'elfle_gameover' ? '🏆 Final Holiday Standings' : `Round ${ef.round} Complete! Word: ${ef.targetWord}`}</h3>
          <div class="stack-sm mt-2">${topHtml}</div>
          <div class="mt-2" style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
            ${isHost && phase === 'elfle_round_end' ? `<button id="mp-next-round" class="btn btn-pine" type="button">${ef.round >= ef.totalRounds ? 'See Final Podium' : 'Next Round →'}</button>` : ''}
            ${isHost && phase === 'elfle_gameover' ? `<button id="mp-back-lobby" class="btn btn-pine" type="button">Back to Lobby</button>` : ''}
            ${!isHost ? `<span class="muted">Waiting for host…</span>` : ''}
          </div>
        `;
        const nextBtn = banner.querySelector('#mp-next-round');
        if (nextBtn) nextBtn.addEventListener('click', () => apiFn(`/api/rooms/${state.roomState.code}/elfle/next`, 'POST', { playerId: window.HW_APP.getPlayerId() }));
        const backBtn = banner.querySelector('#mp-back-lobby');
        if (backBtn) backBtn.addEventListener('click', () => apiFn(`/api/rooms/${state.roomState.code}/back-to-lobby`, 'POST', { playerId: window.HW_APP.getPlayerId() }));
      }
    }
  }

  // Native share sheet on phones; desktop keeps copy-to-clipboard
  function canShare() {
    return !!navigator.share && window.matchMedia('(pointer: coarse)').matches;
  }

  function renderSidebar() {
    const sb = document.getElementById('elfle-sidebar');
    const scrollLeft = sb.scrollLeft;
    sb.innerHTML = '';

    const list = state.mode === 'bots'
      ? state.bots
      : (state.roomState?.elfle?.playerStates || []);

    const myId = window.HW_APP.getPlayerId();
    const myPs = state.mode === 'multiplayer' ? list.find(p => p.id === myId) : null;
    const canSnowball = !!(myPs && myPs.snowballAvailable);

    const heading = document.createElement('div');
    heading.className = 'muted race-heading';
    heading.style.fontWeight = '700';
    heading.style.fontSize = '0.78rem';
    heading.style.textTransform = 'uppercase';
    heading.style.letterSpacing = '0.08em';
    heading.textContent = 'Live Boards';
    sb.appendChild(heading);

    list.forEach(p => {
      const card = document.createElement('div');
      card.className = 'racer-card' + (p.solved ? ' solved' : '') + (p.id === myId ? ' me' : '');

      const miniRows = Array.from({ length: 6 }, (_, r) => {
        const st = p.statuses?.[r] || [];
        return `<div class="mini-row">${Array.from({ length: 5 }, (_, c) => `<span class="mini-sq ${st[c] || ''}"></span>`).join('')}</div>`;
      }).join('');

      const scoreText = state.mode === 'bots'
        ? `${p.score} pts`
        : `${(state.roomState.players.find(rp => rp.id === p.id)?.score || 0)} pts`;

      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <div class="racer-left">
          <span class="avatar-dot" style="background:${p.color}; width:30px; height:30px;">${p.emoji}</span>
          <div>
            <div class="racer-name">${escapeHtml(p.name)}${p.id === myId ? ' (You)' : ''}</div>
            <div class="racer-score">${p.solved ? '✓ Solved' : p.failed ? '✗ Out' : scoreText}</div>
          </div>
        </div>
      `;

      const right = document.createElement('div');
      right.innerHTML = `<div class="mini-grid">${miniRows}</div>`;

      card.appendChild(wrap);
      card.appendChild(right);

      if (canSnowball && p.id !== myId && !p.solved && !p.failed) {
        const outer = document.createElement('div');
        outer.className = 'racer-slot';
        outer.appendChild(card);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'snowball-btn';
        btn.setAttribute('aria-label', `Frost ${p.name}`);
        btn.innerHTML = `❄️ <span>Frost ${escapeHtml(p.name)}</span>`;
        btn.addEventListener('click', async () => {
          try {
            await apiFn(`/api/rooms/${state.roomState.code}/elfle/snowball`, 'POST', { playerId: myId, targetId: p.id });
          } catch (err) { toastFn(err.message, 'error'); }
        });
        outer.appendChild(btn);
        sb.appendChild(outer);
      } else {
        sb.appendChild(card);
      }
    });
    sb.scrollLeft = scrollLeft;
  }

  function loadDailyProgress(dateStr) {
    try {
      const raw = localStorage.getItem(`hw_daily_${dateStr}`);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function saveDailyProgress(dateStr, data) {
    try { localStorage.setItem(`hw_daily_${dateStr}`, JSON.stringify(data)); } catch {}
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  window.HW_ELFLE = {
    init,
    startDaily,
    startBotPractice,
    syncMultiplayer,
    applySnowballNotice,
    loadDailyProgress
  };
})();
