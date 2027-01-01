/**
 * No Te Enojes: the board. Live rooms (SSE), one shared phone, and against the computer.
 */
(function () {
  const RULES = window.HW_ENOJES_RULES;
  // The four-player cross has the classic parchís colors
  const COLORS = { 4: ['gold', 'blue', 'red', 'green'], 8: ['red', 'sky', 'gold', 'purple', 'green', 'orange', 'blue', 'slate'] };
  const NUMBERS = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis'];
  const STAR = '<svg class="enojes-star" viewBox="-10 -10 20 20" aria-hidden="true"><path d="M-7-7H7V7H-7Z"/><path d="M-7-7H7V7H-7Z" transform="rotate(45)"/><circle r="3.4"/></svg>';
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
  let help = null; // the rules sheet, shared by the home page, the lobby and the board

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
  // Points are [x, y] from the board's centre, in squares. Seats go clockwise. Each seat has a
  // casa (a box with its name and waiting pieces) beside its home lane.
  const BOARDS = {
    4: {
      // A cross. Each arm is three squares wide: the loop runs in along one side and out along
      // the next arm's near side to its tip, and an arm's middle column is its seat's way home.
      width: 11, height: 11, casa: [3.8, 3.8],
      casas: [[-3.5, -3.5], [3.5, -3.5], [3.5, 3.5], [-3.5, 3.5]],
      pockets: { 2: [[-0.75, 0.35], [0.75, 0.35]], 4: [[-0.75, -0.3], [0.75, -0.3], [-0.75, 1.1], [0.75, 1.1]] },
      loop: pos => {
        const arm = Math.floor(pos / 10);
        const step = pos % 10;
        if (step < 5) return turn(arm, [-5 + step, -1]);
        if (step < 9) return turn(arm + 1, [3 - step, 1]);
        return turn(arm + 1, [-5, 0]);
      },
      lane: (slot, step) => turn(slot, [-4 + step, 0])
    },
    8: {
      // A tall frame: the loop is the rim and the home lanes point inwards from it
      width: 11, height: 15, casa: [3.8, 2.3],
      casas: [[2.5, -1.75], [2.5, -4.25], [2.5, 1.75], [2.5, 4.25], [-2.5, 1.75], [-2.5, 4.25], [-2.5, -1.75], [-2.5, -4.25]],
      pockets: { 2: [[-0.6, 0.45], [0.6, 0.45]], 4: [[-1.35, 0.45], [-0.45, 0.45], [0.45, 0.45], [1.35, 0.45]] },
      loop: pos => rim(pos + 6),
      lane: (slot, step) => {
        const [x, y] = rim(slot * 6 + 5);
        return x === 0 ? [0, y - Math.sign(y) * (step + 1)] : [x - Math.sign(x) * (step + 1), y];
      }
    }
  };

  /** Turns a point of the left arm onto another arm of the cross. */
  function turn(arm, [x, y]) {
    for (let i = 0; i < arm % 4; i++) [x, y] = [-y, x];
    return [x, y];
  }

  /** The rim of the tall board, clockwise from the top left corner. */
  function rim(i) {
    i %= 48;
    if (i < 10) return [i - 5, -7];
    if (i < 24) return [5, i - 10 - 7];
    if (i < 34) return [5 - (i - 24), 7];
    return [-5, 7 - (i - 34)];
  }

  const loopPoint = (game, sq) => BOARDS[game.arms].loop(sq);

  function place(game, seat, pos, token) {
    const board = BOARDS[game.arms];
    const { slot } = game.seats[seat];
    if (pos === -1) {
      const [cx, cy] = board.casas[slot];
      const [x, y] = board.pockets[game.pieces][token];
      return [cx + x, cy + y];
    }
    return pos >= game.loop ? board.lane(slot, pos - game.loop) : loopPoint(game, RULES.square(game, slot, pos));
  }

  /** Pieces sharing a square shrink and stand side by side. */
  const SHARED = {
    1: { scale: 1, spots: [[0, 0]] },
    2: { scale: 0.74, spots: [[-0.22, -0.16], [0.22, 0.16]] },
    3: { scale: 0.58, spots: [[-0.24, -0.24], [0.24, -0.24], [0, 0.24]] },
    4: { scale: 0.58, spots: [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]] }
  };

  /** Where each piece stands and how big it is, by "seat-token". */
  function layout(game) {
    const groups = new Map();
    game.seats.forEach((s, seat) => s.pos.forEach((pos, t) => {
      const p = place(game, seat, pos, t);
      const key = p.join();
      if (!groups.has(key)) groups.set(key, { p, ids: [] });
      groups.get(key).ids.push(`${seat}-${t}`);
    }));
    const out = {};
    for (const { p, ids } of groups.values()) {
      const { scale, spots } = SHARED[ids.length];
      ids.forEach((id, i) => { out[id] = { p: [p[0] + spots[i][0], p[1] + spots[i][1]], scale }; });
    }
    return out;
  }

  function percent({ arms }, [x, y]) {
    const { width, height } = BOARDS[arms];
    return { left: `${(x / width + 0.5) * 100}%`, top: `${(y / height + 0.5) * 100}%` };
  }
  const at = (game, p) => { const { left, top } = percent(game, p); return `left:${left};top:${top}`; };
  const colorOf = (game, seat) => COLORS[game.arms][game.seats[seat].slot];

  function buildBoard(v) {
    const { game } = v;
    const { arms, loop } = game;
    const board = BOARDS[arms];
    const seatAt = slot => game.seats.findIndex(s => s.slot === slot);
    const cells = [];
    for (let sq = 0; sq < loop; sq++) {
      const slot = sq / (loop / arms);
      const seat = Number.isInteger(slot) ? seatAt(slot) : -1;
      cells.push(`<i class="enojes-cell${RULES.isSafe(game, sq) ? ' safe' : ''}${seat >= 0 ? ` start ${colorOf(game, seat)}` : ''}" style="${at(game, loopPoint(game, sq))}"></i>`);
    }
    const casas = [];
    for (let slot = 0; slot < arms; slot++) {
      const seat = seatAt(slot);
      // An empty seat keeps the cross whole, but only adds clutter to the tall board
      if (seat < 0 && arms === 8) continue;
      const color = seat < 0 ? 'empty' : colorOf(game, seat);
      for (let h = 0; h < 4; h++) cells.push(`<i class="enojes-cell lane ${h === 3 ? 'goal ' : ''}${color}" style="${at(game, board.lane(slot, h))}"></i>`);
      casas.push(`<div class="enojes-casa ${color}" data-casa="${seat}" style="${at(game, board.casas[slot])}">${seat < 0 ? '' : `<span data-name="${seat}"></span>`}</div>`);
      if (seat >= 0) game.seats[seat].pos.forEach((_, t) => cells.push(`<i class="enojes-cell pocket" style="${at(game, place(game, seat, -1, t))}"></i>`));
    }
    const pieces = game.seats.map((s, seat) => s.pos.map((_, t) => `
      <button type="button" class="enojes-piece ${colorOf(game, seat)}" data-piece="${seat}-${t}" aria-label="${esc(s.name)}, piece ${t + 1}" disabled><span>${esc(s.emoji)}</span></button>`).join('')).join('');

    root.innerHTML = `
      <div class="enojes-stage">
        <div class="enojes-head">
          <h2>No Te Enojes</h2>
          <span>
            <button id="enojes-help-btn" class="btn btn-outline btn-sm" type="button">Rules</button>
            <button id="enojes-exit-btn" class="btn btn-ghost btn-sm" type="button">← Leave</button>
          </span>
        </div>
        <div class="enojes-fit"><div class="enojes-board" style="--w:${board.width};--h:${board.height};--casa-w:${board.casa[0]};--casa-h:${board.casa[1]}">${casas.join('')}${cells.join('')}${pieces}${STAR}</div></div>
        <div class="enojes-panel card"></div>
      </div>`;
    armExit(root.querySelector('#enojes-exit-btn'));
    root.querySelector('#enojes-help-btn').addEventListener('click', openHelp);
    root.querySelector('.enojes-board').addEventListener('click', e => {
      const btn = e.target.closest('.enojes-piece.can-move');
      if (!btn) return;
      const [seat, token] = btn.dataset.piece.split('-').map(Number);
      const { game: g } = shown;
      // Pieces on the same spot are interchangeable, so any of them stands for the one listed
      choose(g.moves.find(t => g.seats[seat].pos[t] === g.seats[seat].pos[token]));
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

  function put(game, seat, token, p, scale = 1) {
    const el = root.querySelector(`[data-piece="${seat}-${token}"]`);
    Object.assign(el.style, percent(game, p));
    el.style.setProperty('--scale', scale);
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
        put(after, m.seat, m.token, place(after, m.seat, pos, m.token)).classList.add('walking');
        await wait(RULES.hopMs(m));
        if (!current()) return;
      }
    }
    announce(before, after);
  }

  function announce(before, after) {
    const m = after.lastMove;
    if (!m || m.seq !== (before.lastMove?.seq || 0) + 1) return;
    const { name } = after.seats[m.seat];
    const counting = after.bonus && after.stage === 'move' ? after.steps : 0;
    if (m.captured) toastFn(`¡No te enojes, ${after.seats[m.captured.seat].name}! ${name} sent you back${counting ? ' and counts 20' : ''}.`, 'error');
    else if (m.to === RULES.goal(after)) toastFn(`¡A casa! ${name} got a piece home${counting ? ' and counts 10' : ''}.`, 'success');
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

    const spots = layout(game);
    game.seats.forEach((s, seat) => {
      s.pos.forEach((pos, t) => {
        const { p, scale } = spots[`${seat}-${t}`];
        const el = put(game, seat, t, p, scale);
        const can = picking && seat === game.turn && game.moves.some(o => s.pos[o] === pos);
        el.classList.remove('walking');
        el.classList.toggle('can-move', can);
        el.disabled = !can;
      });
      const name = root.querySelector(`[data-name="${seat}"]`);
      const on = game.stage !== 'over' && seat === game.turn;
      name.parentElement.classList.toggle('turn', on);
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
    const name = esc(seat.name);
    let title;
    let hint = '';
    if (game.stage === 'roll') {
      title = isYou ? '¡Te toca!' : `Le toca a ${name}`;
      const rolled = game.lastRoll && game.lastRoll.seat === game.turn;
      const out = seat.pos.some(p => p >= 0 && p < RULES.goal(game));
      if (rolled && game.sixes) hint = `A 6! ${isYou ? 'Roll' : `${name} rolls`} again.${game.sixes === 2 ? ' Careful: a third 6 is bad luck.' : ''}`;
      else if (!out && game.tries > 1) hint = `A 5 brings a piece out. ${game.tries} tries.`;
      else if (!out) hint = 'Last try for a 5.';
      else hint = isYou ? 'Your turn. Tap the die to roll.' : myTurn ? 'Tap the die to roll.' : `${name}’s turn to roll.`;
    } else if (game.bonus) {
      title = `¡Cuenta ${game.steps === 20 ? 'veinte' : 'diez'}!`;
      hint = picking ? `Tap a glowing piece to move it ${game.steps}.` : `${isYou ? 'You move' : `${name} moves`} ${game.steps} more.`;
    } else {
      title = isYou ? `¡${NUMBERS[game.die][0].toUpperCase()}${NUMBERS[game.die].slice(1)}!` : `${name}: ¡${NUMBERS[game.die]}!`;
      if (game.sixes === 3) hint = `Three 6s in a row! ${RULES.punished(game) >= 0 ? `${isYou ? 'Your' : 'Their'} last piece goes back to casa.` : 'The turn ends.'}`;
      else if (!game.moves.length) hint = `A ${game.die}, and nothing can move.`;
      else if (game.steps === 7) hint = `All out, so a 6 counts as 7.${picking ? ' Tap a glowing piece.' : ''}`;
      else if (picking) hint = `Tap a glowing piece to move it ${game.die}.`;
      else hint = `${isYou ? 'You' : name} rolled a ${game.die}.`;
    }
    if (auto && !seat.bot) hint = 'Away, so the computer is playing for them.';
    if (v.live && !v.mySeats.length) hint = hint || 'You’re watching. You’ll be in the next game.';

    panel.className = `enojes-panel card ${colorOf(game, game.turn)}`;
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
    panel.className = `enojes-panel over card ${colorOf(game, game.winner)}`;
    panel.innerHTML = `
      <div class="enojes-status">
        <strong>${youWon ? '¡Ganaste!' : `¡Gana ${esc(winner.name)}!`} 🎉</strong>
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

  // ── Rules sheet ──
  function openHelp() {
    if (!help) {
      help = document.createElement('div');
      help.id = 'enojes-help';
      help.className = 'modal-backdrop';
      help.setAttribute('role', 'dialog');
      help.setAttribute('aria-modal', 'true');
      help.setAttribute('aria-label', 'No Te Enojes rules');
      const rules = [
        ['5', 'Salir', 'A 5 brings a piece out of your casa. You have to use it if you can. With every piece in casa, you get three tries.'],
        ['6', 'Otra vez', 'A 6 rolls again. Once all your pieces are out, it counts as 7. Three 6s in a row send the piece you just moved back to casa, unless it is in its home lane.'],
        ['+20', 'Comer', 'Land on someone to send them back to casa, then count 20 more with any piece.'],
        ['◯', 'Seguro', 'On a square with a circle, nobody can send you back. One exception: coming out onto your own full start square bumps a rival off it.'],
        ['●●', 'Barrera', 'Two of your pieces on one square are a wall that nobody can pass, not even you. If you roll a 6, you have to open it.'],
        ['+10', 'Llegar', 'You need the exact number to get home. Then count 10 more with another piece.']
      ];
      help.innerHTML = `
        <div class="modal">
          <h3>Las reglas</h3>
          <p class="modal-sub">Race your pieces clockwise around the board and up your colored lane. First with every piece home wins.</p>
          <dl>${rules.map(([sign, title, text]) => `<div><dt><b aria-hidden="true">${sign}</b>${title}</dt><dd>${text}</dd></div>`).join('')}</dl>
          <button id="enojes-help-close" class="btn btn-pine btn-block" type="button">Got it</button>
        </div>`;
      document.body.appendChild(help);
      help.addEventListener('click', e => { if (e.target === help || e.target.closest('#enojes-help-close')) help.classList.remove('open'); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape') help.classList.remove('open'); });
    }
    help.classList.add('open');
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

  window.HW_ENOJES = { init, reset, syncMultiplayer, startSolo, startCouch, openHelp };
})();
