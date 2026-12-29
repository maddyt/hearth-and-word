/**
 * No Te Enojes: the board. Live rooms (SSE), one shared phone, and against the computer.
 */
(function () {
  const RULES = window.HW_ENOJES_RULES;
  const COLORS = ['red', 'blue', 'gold', 'green', 'purple', 'slate'];
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let apiFn, toastFn, confettiFn, onExitFn, onStateFn;
  let root = null;

  let shown = null; // the view on screen
  let queued = null; // the newest view, waiting for the current animation
  let playing = false;
  let generation = 0; // bumped to abandon animations from an earlier game
  let local = null; // a game that lives on this device
  let localTimer = null;
  let skipTimer = null;

  function init(opts) {
    ({ api: apiFn, toast: toastFn, confetti: confettiFn, onExit: onExitFn, onState: onStateFn } = opts);
    root = document.getElementById('enojes-content');
  }

  function reset() {
    generation += 1;
    clearTimeout(localTimer);
    clearTimeout(skipTimer);
    local = shown = queued = null;
    playing = false;
    root.innerHTML = '';
  }

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // ── Board geometry ──
  // Points are [x, y] from the board's centre, in squares. Seats go clockwise from the left arm.
  // Each arm is three squares wide: the loop runs in along one side and out along the next
  // arm's near side to its tip, and an arm's middle column is its seat's way home.
  const BOARDS = {
    4: {
      width: 11, height: 11,
      sides: [5, 4, 3, 2, 1], tip: 5, home: [4, 3, 2, 1], // the inner corner belongs to both arms
      base: [[4.95, -0.78], [4.95, 0.78], [4.17, 0], [5.73, 0]],
      corner: [4.95, 0], cornerSize: 3.8,
      names: [[-3.5, -5.05, 3.6], [3.5, -5.05, 3.6], [3.5, 5.05, 3.6], [-3.5, 5.05, 3.6]]
    },
    6: {
      width: 11.5, height: 14,
      sides: [4.95, 3.95, 2.95], tip: 4.95, home: [3.95, 2.95, 1.95, 0.95],
      base: [[4.9, -0.55], [4.9, 0.55], [4, 0], [5.8, 0]],
      corner: [4.9, 0], cornerSize: 2.8,
      names: [[-4.45, -4.45, 2.5], [0, -6.65, 6], [4.45, -4.45, 2.5], [4.45, 4.45, 2.5], [0, 6.65, 6], [-4.45, 4.45, 2.5]]
    }
  };

  /** A point `along` an arm (or `wedge`, the gap clockwise of it) and `side` squares clockwise off its middle. */
  function point(arms, arm, along, side, wedge = false) {
    const angle = Math.PI + ((arm + (wedge ? 0.5 : 0)) * 2 * Math.PI) / arms;
    return [along * Math.cos(angle) - side * Math.sin(angle), along * Math.sin(angle) + side * Math.cos(angle)];
  }

  function place({ arms, loop }, slot, pos, token) {
    const board = BOARDS[arms];
    if (pos === -1) return point(arms, slot, ...board.base[token], true);
    if (pos >= loop) return point(arms, slot, board.home[pos - loop], 0);
    const perArm = loop / arms;
    const arm = slot + Math.floor(pos / perArm);
    const step = pos % perArm;
    if (step < board.sides.length) return point(arms, arm, board.sides[step], 1);
    if (step === perArm - 1) return point(arms, arm + 1, board.tip, 0);
    return point(arms, arm + 1, board.sides[2 * board.sides.length - 1 - step - (arms === 4 ? 1 : 0)], -1);
  }

  function percent({ arms }, [x, y]) {
    const { width, height } = BOARDS[arms];
    return { left: `${(x / width + 0.5) * 100}%`, top: `${(y / height + 0.5) * 100}%` };
  }
  const at = (game, p) => { const { left, top } = percent(game, p); return `left:${left};top:${top}`; };

  function buildBoard(v) {
    const { game } = v;
    const { arms, loop } = game;
    const board = BOARDS[arms];
    const cells = [];
    for (let sq = 0; sq < loop; sq++) {
      const slot = sq / (loop / arms);
      cells.push(`<i class="enojes-cell${Number.isInteger(slot) ? ` start ${COLORS[slot]}` : ''}" style="${at(game, place(game, 0, sq))}"></i>`);
    }
    const corners = [];
    for (let slot = 0; slot < arms; slot++) {
      const seat = game.seats.findIndex(s => s.slot === slot);
      const color = `${COLORS[slot]}${seat < 0 ? ' empty' : ''}`;
      corners.push(`<div class="enojes-corner ${color}" data-seat="${seat}" style="${at(game, point(arms, slot, ...board.corner, true))};--size:${board.cornerSize}"></div>`);
      for (let h = 0; h < 4; h++) cells.push(`<i class="enojes-cell home ${color}" style="${at(game, place(game, slot, loop + h))}"></i>`);
      if (seat < 0) continue;
      const [x, y, wide] = board.names[slot];
      corners.push(`<span class="enojes-name ${color}" data-name="${seat}" style="${at(game, [x, y])};--size:${wide}"></span>`);
      game.seats[seat].pos.forEach((_, t) => cells.push(`<i class="enojes-cell pocket" style="${at(game, place(game, slot, -1, t))}"></i>`));
    }
    const pieces = game.seats.map((s, seat) => s.pos.map((pos, t) => `
      <button type="button" class="enojes-piece ${COLORS[s.slot]}" data-piece="${seat}-${t}" style="${at(game, place(game, s.slot, pos, t))}" aria-label="${esc(s.name)}, piece ${t + 1}" disabled><span>${esc(s.emoji)}</span></button>`).join('')).join('');

    root.innerHTML = `
      <div class="enojes-stage">
        <div class="enojes-head">
          <h2>No Te Enojes</h2>
          <button id="enojes-exit-btn" class="btn btn-ghost btn-sm" type="button">← Leave</button>
        </div>
        <div class="enojes-fit"><div class="enojes-board" style="--w:${board.width};--h:${board.height}">${corners.join('')}${cells.join('')}${pieces}${arms === 4 ? '<b class="enojes-hearth" aria-hidden="true">🔥</b>' : ''}</div></div>
        <div class="enojes-panel card"></div>
      </div>`;
    armExit(root.querySelector('#enojes-exit-btn'));
    root.querySelector('.enojes-board').addEventListener('click', e => {
      const btn = e.target.closest('.enojes-piece.can-move');
      if (!btn) return;
      const [seat, token] = btn.dataset.piece.split('-').map(Number);
      const { game: g } = shown;
      // Pieces in base are interchangeable, so any of them stands for the one that may leave
      choose(g.moves.includes(token) ? token : g.moves.find(t => g.seats[seat].pos[t] === -1));
    });
  }

  /** Leaving takes two taps, so a stray thumb can't end someone's game. */
  function armExit(btn) {
    let armed = null;
    btn.addEventListener('click', () => {
      if (armed || shown?.game.stage === 'over') { clearTimeout(armed); reset(); onExitFn(); return; }
      btn.textContent = 'Tap again to leave';
      btn.classList.add('armed');
      armed = setTimeout(() => { armed = null; btn.textContent = '← Leave'; btn.classList.remove('armed'); }, 3000);
    });
  }

  function put(game, seat, token, pos) {
    const el = root.querySelector(`[data-piece="${seat}-${token}"]`);
    Object.assign(el.style, percent(game, place(game, game.seats[seat].slot, pos, token)));
    return el;
  }

  // ── Showing a new state: animate what changed, then settle and hand over the controls ──
  function show(v) {
    if (!shown || shown.key !== v.key) {
      openGame(v);
      settle(v);
      return;
    }
    queued = v;
    if (!playing) drain();
  }

  function openGame(v) {
    generation += 1;
    playing = false;
    queued = null;
    shown = v;
    buildBoard(v);
  }

  async function drain() {
    const mine = generation;
    playing = true;
    while (queued) {
      const v = queued;
      queued = null;
      await animate(shown.game, v.game, () => mine === generation);
      if (mine !== generation) return;
      shown = v;
      settle(v);
    }
    playing = false;
  }

  async function animate(before, after, current) {
    if (calm.matches || document.hidden) return announce(before, after);
    if ((after.lastRoll?.seq || 0) !== (before.lastRoll?.seq || 0)) {
      lockControls();
      root.querySelector('.enojes-die')?.classList.add('rolling');
      await wait(450);
      if (!current()) return;
    }
    const m = after.lastMove;
    if (m && m.seq === (before.lastMove?.seq || 0) + 1) {
      lockControls();
      for (let pos = m.from + 1; pos <= m.to; pos++) {
        put(after, m.seat, m.token, pos).classList.add('walking');
        await wait(RULES.HOP_MS);
        if (!current()) return;
      }
    }
    announce(before, after);
  }

  function announce(before, after) {
    const m = after.lastMove;
    if (!m || m.seq !== (before.lastMove?.seq || 0) + 1) return;
    if (m.captured) toastFn(`¡No te enojes, ${after.seats[m.captured.seat].name}! ${after.seats[m.seat].name} sent you back.`, 'error');
    else if (m.to >= after.loop && m.from < after.loop) toastFn(`${after.seats[m.seat].name} got a piece home!`, 'success');
    if (after.stage === 'over') confettiFn();
  }

  function lockControls() {
    root.querySelectorAll('.can-move').forEach(el => { el.classList.remove('can-move'); el.disabled = true; });
    const roll = root.querySelector('.enojes-die');
    if (roll) roll.disabled = true;
  }

  function settle(v) {
    const { game } = v;
    const myTurn = v.mySeats.includes(game.turn) && !v.autoSeats[game.turn] && game.stage !== 'over';
    const picking = myTurn && game.stage === 'move' && game.moves.length > 1;

    game.seats.forEach((s, seat) => {
      const baseCanMove = game.moves.some(t => s.pos[t] === -1);
      s.pos.forEach((pos, t) => {
        const el = put(game, seat, t, pos);
        const can = picking && seat === game.turn && (game.moves.includes(t) || (pos === -1 && baseCanMove));
        el.classList.remove('walking');
        el.classList.toggle('can-move', can);
        el.disabled = !can;
      });
      const name = root.querySelector(`[data-name="${seat}"]`);
      const on = game.stage !== 'over' && seat === game.turn;
      root.querySelector(`.enojes-corner[data-seat="${seat}"]`).classList.toggle('turn', on);
      name.classList.toggle('turn', on);
      name.textContent = (v.autoSeats[seat] ? '🤖 ' : '') + (v.mySeats.length === 1 && v.mySeats[0] === seat ? 'You' : s.name);
    });
    renderPanel(v, myTurn, picking);
  }

  function dieHtml(value, live) {
    const pips = Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[value]?.includes(i) ? 'on' : ''}"></i>`).join('');
    return `<button type="button" class="enojes-die${live ? ' live' : ''}" aria-label="${live ? 'Roll the die' : `Die shows ${value || 'nothing yet'}`}" ${live ? '' : 'disabled'}>${pips}</button>`;
  }

  function renderPanel(v, myTurn, picking) {
    clearTimeout(skipTimer);
    const { game } = v;
    const panel = root.querySelector('.enojes-panel');
    if (game.stage === 'over') { renderResult(v, panel); return; }

    const seat = game.seats[game.turn];
    const isYou = v.mySeats.length === 1 && v.mySeats[0] === game.turn;
    const auto = v.autoSeats[game.turn];
    let title;
    let hint = '';
    if (game.stage === 'roll') {
      title = isYou ? 'Your turn!' : `${esc(seat.name)}’s turn`;
      const again = game.lastRoll && game.lastRoll.seat === game.turn && game.die === game.exit && game.tries === 1;
      if (again) hint = `A ${game.exit}! ${isYou ? 'Roll' : 'Rolls'} again.`;
      else if (game.tries > 1) hint = `A ${game.exit} brings a piece out. ${game.tries} tries left.`;
      else if (game.lastRoll && game.lastRoll.seat === game.turn && seat.pos.includes(-1)) hint = `Last try for a ${game.exit}.`;
      else if (myTurn) hint = 'Tap the die to roll.';
    } else {
      title = `${isYou ? 'You' : esc(seat.name)} rolled a ${game.die}`;
      if (!game.moves.length) hint = 'Nothing can move.';
      else if (picking) hint = 'Tap a glowing piece to move it.';
    }
    if (auto && !seat.bot) hint = 'Away, so the computer is playing for them.';
    if (v.live && !v.mySeats.length) hint = hint || 'You’re watching. You’ll be in the next game.';

    panel.className = `enojes-panel card ${COLORS[seat.slot]}`;
    panel.innerHTML = `
      <div class="enojes-status" aria-live="polite">
        <strong>${title}</strong>
        <span class="muted">${hint}</span>
        <button id="enojes-skip-btn" class="btn btn-outline btn-sm" type="button" style="display:none;">Play this turn for them</button>
      </div>
      ${dieHtml(game.die, myTurn && game.stage === 'roll')}`;
    panel.querySelector('.enojes-die').addEventListener('click', () => {
      lockControls();
      panel.querySelector('.enojes-die').classList.add('rolling');
      act({});
    });

    if (v.onSkip && !myTurn && !auto && (game.stage === 'roll' || game.moves.length > 1)) {
      const skip = panel.querySelector('#enojes-skip-btn');
      skip.addEventListener('click', () => { skip.disabled = true; v.onSkip(game.turnSeq); });
      skipTimer = setTimeout(() => { skip.style.display = ''; }, Math.max(0, v.skipAt - Date.now()));
    }
  }

  function choose(token) {
    lockControls();
    act({ token });
  }

  async function act(body) {
    const v = shown;
    try {
      await v.onPlay({ turnSeq: v.game.turnSeq, ...body });
    } catch (err) {
      toastFn(err.message, 'error');
      if (shown === v) settle(v);
    }
  }

  function renderResult(v, panel) {
    const { game } = v;
    const winner = game.seats[game.winner];
    const youWon = v.mySeats.length === 1 && v.mySeats[0] === game.winner;
    panel.className = `enojes-panel over card ${COLORS[winner.slot]}`;
    panel.innerHTML = `
      <div class="enojes-status">
        <strong>${youWon ? 'You win!' : `${esc(winner.name)} wins!`} 🎉</strong>
        <ol class="enojes-standings">${RULES.standings(game).map(r => `<li><span>${esc(game.seats[r.seat].emoji)} ${esc(game.seats[r.seat].name)}</span> <b aria-label="${r.home} of ${game.pieces} pieces home">${r.home}/${game.pieces} 🏠</b></li>`).join('')}</ol>
      </div>
      <div class="enojes-again">
        ${v.onAgain ? '<button id="enojes-again-btn" class="btn btn-pine" type="button">Play Again</button>' : '<span class="muted">Waiting for the host to start the next game…</span>'}
        ${v.onLobby ? '<button id="enojes-lobby-btn" class="btn btn-outline" type="button">Change Game</button>' : ''}
      </div>`;
    const tap = (id, fn) => panel.querySelector(id)?.addEventListener('click', async e => {
      e.currentTarget.disabled = true;
      try { await fn(); } catch (err) { toastFn(err.message, 'error'); renderResult(v, panel); }
    });
    tap('#enojes-again-btn', v.onAgain);
    tap('#enojes-lobby-btn', v.onLobby);
  }

  // ── Live rooms ──
  function syncMultiplayer(rs, myId) {
    if (local) reset();
    const en = rs.enojes;
    const isHost = rs.hostId === myId;
    const post = (action, body = {}) => apiFn(`/api/rooms/${rs.code}/${action}`, 'POST', { playerId: myId, ...body });
    show({
      key: en.gameId,
      live: true,
      game: en.game,
      mySeats: en.mySeat < 0 ? [] : [en.mySeat],
      autoSeats: en.autoSeats,
      skipAt: Date.now() + en.skipInMs,
      onPlay: async body => {
        const res = await post('enojes/play', body);
        onStateFn(res.state);
      },
      onSkip: turnSeq => post('enojes/skip', { turnSeq }).catch(err => toastFn(err.message, 'error')),
      onAgain: isHost ? () => post('start') : null,
      onLobby: isHost ? () => post('back-to-lobby') : null
    });
  }

  // ── One device: this phone runs the game ──
  function startLocal(players, pieces) {
    reset();
    const bots = players.map(p => !!p.bot);
    local = {
      key: `local-${Date.now()}`,
      game: RULES.newGame(players, { pieces, first: Math.floor(Math.random() * players.length) }),
      again: () => startLocal(players, pieces),
      autoSeats: bots,
      mySeats: bots.flatMap((b, i) => (b ? [] : [i]))
    };
    showLocal();
  }

  function showLocal() {
    const g = local;
    show({
      key: g.key,
      live: false,
      game: structuredClone(g.game), // the board compares old and new, so give it a copy
      mySeats: g.mySeats,
      autoSeats: g.autoSeats,
      onPlay: async ({ turnSeq, token }) => {
        if (g === local && turnSeq === g.game.turnSeq) stepLocal(g.game.stage === 'roll' ? { type: 'roll' } : { type: 'move', token });
      },
      onAgain: g.again
    });
    clearTimeout(localTimer);
    const step = RULES.autoStep(g.game, g.autoSeats[g.game.turn]);
    if (step) localTimer = setTimeout(() => stepLocal(step), step.delay);
  }

  function stepLocal(step) {
    // Went back to the home page: stop here instead of playing on unseen
    if (!document.getElementById('view-enojes').classList.contains('active')) { reset(); return; }
    RULES.runStep(local.game, step, 1 + Math.floor(Math.random() * 6));
    showLocal();
  }

  function startSolo(profile) {
    startLocal([{ id: 'me', name: profile.name || 'You', emoji: profile.emoji }, ...RULES.COMPUTERS.slice(0, 3)], 2);
  }

  function startCouch(names, pieces) {
    startLocal(names.map((name, i) => ({ id: `couch-${i}`, name: name.slice(0, 20) })), pieces);
  }

  window.HW_ENOJES = { init, reset, syncMultiplayer, startSolo, startCouch };
})();
