/**
 * Texas Holly'em: the table. Live rooms (SSE) and solo against the computer.
 */
(function () {
  const RULES = window.HW_POKER_RULES;
  const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const SUITS = ['♠', '♥', '♦', '♣'].map(s => `${s}\uFE0E`); // keeps phones from drawing them as emoji
  const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'];
  const RANK_NAMES = { J: 'Jack', Q: 'Queen', K: 'King', A: 'Ace' };
  const FACES = { J: '🧝', Q: '🤶', K: '🎅', A: '🌟' }; // drawn on the big cards only
  const HANDS = [
    ['Royal flush', 'A♠ K♠ Q♠ J♠ 10♠'],
    ['Straight flush', '9♥ 8♥ 7♥ 6♥ 5♥'],
    ['Four of a kind', '9♠ 9♥ 9♦ 9♣'],
    ['Full house', 'K♠ K♥ K♦ 4♣ 4♠'],
    ['Flush: same suit', 'A♦ J♦ 8♦ 6♦ 2♦'],
    ['Straight: in a row', '9♠ 8♦ 7♣ 6♥ 5♠'],
    ['Three of a kind', 'Q♠ Q♥ Q♦'],
    ['Two pair', 'J♠ J♦ 5♣ 5♥'],
    ['Pair', '10♠ 10♥'],
    ['High card', 'A♣']
  ];

  // [the shared cards on the table, what it's called, what happens]
  const ROUNDS = [
    [0, 'Your two cards', 'Only you can see them. Bet if you like them.'],
    [3, 'The flop', 'Three cards for everyone to share. Bet again.'],
    [4, 'The turn', 'A fourth shared card. Bet again.'],
    [5, 'The river', 'The fifth and last shared card. Last bets.'],
    [6, 'The showdown', 'Everyone still in shows their cards. Best five-card hand wins the pot.']
  ];
  const MOVES = [
    ['Check', 'Stay in for free. Only when there’s no bet to match.'],
    ['Call', 'Match the bet to stay in.'],
    ['Bet or Raise', 'Make it cost more. The others must match it or fold.'],
    ['Fold', 'Drop out until the next hand. You lose only what you already put in.'],
    ['All in', 'Bet every chip you have.']
  ];

  let apiFn, toastFn, confettiFn, onExitFn, onStateFn;
  let root = null;
  let shown = null; // the view on screen
  let raise = null; // { seq, to } while the raise panel is open
  let hidden = false; // my cards turned face down, for playing side by side
  let tips = loadTips(); // the one-line help on the table
  let help = null; // the rules sheet, shared by the lobby and the table
  let local = null; // a game that lives on this device
  let localTimer = null;
  let skipTimer = null;

  function init(opts) {
    ({ api: apiFn, toast: toastFn, confetti: confettiFn, onExit: onExitFn, onState: onStateFn } = opts);
    root = document.getElementById('poker-content');
    buildHelp();
  }

  function reset() {
    clearTimeout(localTimer);
    clearTimeout(skipTimer);
    local = shown = raise = null;
    root.innerHTML = '';
  }

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => n.toLocaleString('en-US');
  const $ = sel => root.querySelector(sel);

  function cardHtml(card, extra = '') {
    if (card === null) return `<i class="poker-card back ${extra}" aria-hidden="true"></i>`;
    const rank = RANKS[card >> 2];
    const suit = card & 3;
    return `<i class="poker-card ${suit === 1 || suit === 2 ? 'red' : ''} ${extra}" role="img" aria-label="${RANK_NAMES[rank] || rank} of ${SUIT_NAMES[suit]}"><b>${rank}</b><span>${SUITS[suit]}</span>${FACES[rank] ? `<em aria-hidden="true">${FACES[rank]}</em>` : ''}</i>`;
  }

  // ── Help for first-timers ──
  function loadTips() {
    try { return localStorage.getItem('hw_poker_tips') !== 'off'; } catch { return true; }
  }

  function buildHelp() {
    help = document.createElement('div');
    help.id = 'poker-help';
    help.className = 'modal-backdrop';
    help.setAttribute('role', 'dialog');
    help.setAttribute('aria-modal', 'true');
    help.setAttribute('aria-label', 'Poker rules');
    help.innerHTML = `
      <div class="modal">
        <div class="segmented">
          <button type="button" data-page="play">How to play</button>
          <button type="button" data-page="ranks">Which hand wins</button>
        </div>
        <div class="poker-help-body">
          <div data-body="play">
            <p class="poker-goal"><strong>Win the pot</strong> by having the best hand at the end, or by getting everyone else to fold.</p>
            <h4>How a hand goes</h4>
            <ol class="poker-rounds">${ROUNDS.map(([at, name, text]) => `<li data-at="${at}"><strong>${name}</strong><em>You are here</em><span>${text}</span></li>`).join('')}</ol>
            <h4>What you can do</h4>
            <dl class="poker-moves">${MOVES.map(([name, text]) => `<dt>${name}</dt><dd>${text}</dd>`).join('')}</dl>
            <h4>Good to know</h4>
            <p><strong>Blinds</strong> are small bets two players must make before each hand, so there’s always something to win. They take turns: the wreath <b class="poker-dealer">D</b> marks the dealer, and the next two players pay.</p>
            <label class="toggle-row"><span>Show tips on the table</span><input id="poker-tips-toggle" type="checkbox" /></label>
          </div>
          <div data-body="ranks">
            <p>Best at the top. Your hand is the best five of your two cards and the five on the table.</p>
            <ol class="poker-ranks">${HANDS.map(([name, cards]) => `<li><strong>${name}</strong><span>${cards.split(' ').map(c => `<b class="${/[♥♦]/.test(c) ? 'red' : ''}">${c}\uFE0E</b>`).join(' ')}</span></li>`).join('')}</ol>
            <p>Same hand? The higher cards win. If it’s still a tie, you split the pot.</p>
          </div>
        </div>
        <button id="poker-help-close" class="btn btn-pine btn-block" type="button">Got it</button>
      </div>`;
    document.body.appendChild(help);
    const page = name => {
      help.querySelectorAll('[data-page]').forEach(b => {
        b.classList.toggle('active', b.dataset.page === name);
        b.setAttribute('aria-pressed', String(b.dataset.page === name));
      });
      help.querySelectorAll('[data-body]').forEach(b => { b.hidden = b.dataset.body !== name; });
      help.querySelector('.poker-help-body').scrollTop = 0;
    };
    page('play');
    help.addEventListener('click', e => {
      const tab = e.target.closest('[data-page]');
      if (tab) page(tab.dataset.page);
      else if (e.target === help || e.target.closest('#poker-help-close')) help.classList.remove('open');
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') help.classList.remove('open'); });
    const toggle = help.querySelector('#poker-tips-toggle');
    toggle.checked = tips;
    toggle.addEventListener('change', () => {
      tips = toggle.checked;
      try { localStorage.setItem('hw_poker_tips', tips ? 'on' : 'off'); } catch {}
      if (shown) renderMiddle(shown, shown);
    });
  }

  function openHelp() {
    updateHelp();
    help.classList.add('open');
  }

  /** Marks where the game is and what I'm holding, also while the sheet is open. */
  function updateHelp() {
    const game = shown?.game;
    const at = !game || game.stage === 'over' ? -1 : game.stage === 'result' ? 6 : game.board.length;
    help.querySelectorAll('.poker-rounds li').forEach(li => li.classList.toggle('now', Number(li.dataset.at) === at));
    const mine = at >= 0 && !hidden ? game.seats[shown.mySeat]?.cards || [] : [];
    const cards = mine.length ? [...mine, ...game.board] : [];
    const row = !cards.length ? -1 : RULES.describe(cards) === 'Royal flush' ? 0 : 9 - RULES.category(cards);
    help.querySelectorAll('.poker-ranks li').forEach((li, i) => li.classList.toggle('mine', i === row));
    help.querySelector('#poker-help-close').textContent = game?.legal ? 'It’s your turn: back to the table' : game && at >= 0 ? 'Back to the table' : 'Got it';
  }

  /** One line on what is going on, or what my choices mean. */
  function tipFor(v) {
    const { game } = v;
    const me = game.seats[v.mySeat];
    if (game.legal) {
      const { call, canRaise } = game.legal;
      if (!call) return `Nothing to match, so Check is free.${canRaise ? ` ${game.currentBet ? 'Raise' : 'Bet'} if you like your hand.` : ''}`;
      return `Call to match the bet${canRaise ? ', Raise to make it bigger,' : ''} or Fold to sit this hand out.`;
    }
    if (me?.folded) return 'You folded. You’re back in when the next hand is dealt.';
    return {
      0: 'First round of betting. Three shared cards come next.',
      3: 'The flop: three cards everyone can use. Two more to come.',
      4: 'The turn: a fourth shared card. One more to come.',
      5: 'The river: the last shared card. After these bets, best hand wins.'
    }[game.board.length];
  }

  // ── The frame, built once per game ──
  function build() {
    root.innerHTML = `
      <div class="poker-stage">
        <div class="poker-head">
          <h2>Texas Holly’em <span aria-hidden="true">🌿</span></h2>
          <div>
            <button id="poker-help-btn" class="btn btn-outline btn-sm" type="button">Rules</button>
            <button id="poker-exit-btn" class="btn btn-ghost btn-sm" type="button">← Leave</button>
          </div>
        </div>
        <div class="poker-table">
          <div class="poker-lights" aria-hidden="true">${'<i></i>'.repeat(14)}</div>
          <div class="poker-snow" aria-hidden="true"></div>
          <div class="poker-info"><span id="poker-info-text"></span><button id="poker-end-btn" type="button" hidden>End game</button></div>
          <div class="poker-seats"></div>
          <div class="poker-middle">
            <div class="poker-pot"></div>
            <div class="poker-board"></div>
            <div class="poker-news" aria-live="polite"></div>
          </div>
        </div>
        <div class="poker-panel card">
          <div class="poker-me"></div>
          <div class="poker-controls"></div>
        </div>
      </div>`;
    twoTaps($('#poker-exit-btn'), '← Leave', 'Tap again to leave', () => { reset(); onExitFn(); }, () => shown?.game.stage === 'over');
    twoTaps($('#poker-end-btn'), 'End game', 'Tap again to end', () => shown.onEnd());
    $('#poker-help-btn').addEventListener('click', openHelp);
    $('.poker-me').addEventListener('click', e => {
      if (!e.target.closest('.poker-mine')) return;
      hidden = !hidden;
      renderMe(shown);
      updateHelp();
    });
  }

  /** A stray thumb can't end someone's game. */
  function twoTaps(btn, label, armedLabel, fn, skip = () => false) {
    let armed = null;
    const disarm = () => { clearTimeout(armed); armed = null; btn.textContent = label; btn.classList.remove('armed'); };
    btn.addEventListener('click', () => {
      if (armed || skip()) { disarm(); fn(); return; }
      btn.textContent = armedLabel;
      btn.classList.add('armed');
      armed = setTimeout(disarm, 3000);
    });
  }

  // ── Showing a new state ──
  function show(v) {
    const before = shown && shown.key === v.key ? shown : null;
    if (!before) { raise = null; build(); }
    shown = v;
    const { game } = v;
    if (raise && (raise.seq !== game.seq || !game.legal?.canRaise)) raise = null;

    const blinds = `Blinds ${num(game.sb)}/${num(game.bb)}`;
    $('#poker-info-text').textContent = game.ending && game.stage !== 'over' ? `Last hand · ${blinds}`
      : `Hand ${game.handNo} · ${blinds}${game.nextBlinds ? ` · up in ${game.blindsUpIn}` : ''}`;
    $('#poker-end-btn').hidden = !v.onEnd || game.ending || game.stage === 'over';

    renderSeats(v);
    renderMiddle(v, before);
    renderMe(v);
    renderControls(v, before);
    updateHelp();

    if (before && game.handNo > before.game.handNo && game.bb > before.game.bb) toastFn(`Blinds are up: ${num(game.sb)}/${num(game.bb)}`);
    if (game.stage === 'over' && before?.game.stage !== 'over') confettiFn();
  }

  function seatNote(game, s) {
    if (!s.cards.length) return 'Out';
    if (game.stage === 'result' || game.stage === 'over') return s.gain ? `+${num(s.gain)}` : s.folded ? 'Fold' : '';
    if (s.last === 'Small blind' || s.last === 'Big blind') return `Blind ${num(s.bet)}`;
    return s.last + (s.bet && !s.folded ? ` ${num(s.bet)}` : '');
  }

  function renderSeats(v) {
    const { game, mySeat } = v;
    const n = game.seats.length;
    // Everyone else in playing order, starting from my left
    const order = Array.from({ length: n }, (_, k) => (mySeat + 1 + k + n) % n).filter(i => i !== mySeat);
    const columns = order.length <= 4 ? order.length : order.length <= 6 ? 3 : order.length <= 8 ? 4 : 5;
    const el = $('.poker-seats');
    el.style.setProperty('--cols', columns);
    el.innerHTML = order.map(i => {
      const s = game.seats[i];
      const best = new Set((game.results || []).filter(r => r.winners.includes(i)).flatMap(r => r.best));
      const cls = ['poker-seat', game.turn === i && game.stage === 'bet' && 'turn', (!s.cards.length || s.folded) && 'gone', s.gain && 'won'].filter(Boolean).join(' ');
      const face = s.cards.some(c => c !== null);
      const badge = { computer: ['🤖', 'Played by the computer'], idle: ['💤', 'Away'] }[v.modes[i]];
      return `<div class="${cls}">
        <div class="poker-hole">${s.cards.length && (!s.folded || face) ? s.cards.map(c => cardHtml(c, best.has(c) ? 'best' : '')).join('') : `<em>${esc(s.emoji)}</em>`}</div>
        ${badge ? `<i class="poker-badge" role="img" aria-label="${badge[1]}">${badge[0]}</i>` : ''}
        <strong>${esc(s.name)}</strong>
        <span class="poker-chips">${num(s.chips)}</span>
        <span class="poker-note">${seatNote(game, s)}</span>
        ${game.button === i ? '<b class="poker-dealer" title="Dealer" aria-label="Dealer">D</b>' : ''}
      </div>`;
    }).join('');
  }

  const joinNames = names => (names.length < 2 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

  function resultText(v, { amount, winners, hand }, k, all) {
    const names = winners.map(i => (i === v.mySeat ? 'You' : v.game.seats[i].name));
    const plural = winners.length > 1 || winners[0] === v.mySeat;
    const pot = all.length > 1 ? (k === 0 ? ' (main pot)' : ' (side pot)') : '';
    return `${joinNames(names)} ${winners.length > 1 ? 'split' : plural ? 'win' : 'wins'} ${num(amount)}${pot}${hand ? ` with ${/^(Pair|Full|Flush|Straight|Royal)/.test(hand) ? 'a ' : ''}${hand[0].toLowerCase()}${hand.slice(1)}` : ''}`;
  }

  function renderMiddle(v, before) {
    const { game } = v;
    const over = game.stage === 'over';
    const done = game.stage === 'result' || over;
    const best = new Set(done ? game.results.flatMap(r => r.best) : []);
    const already = before && before.game.handNo === game.handNo ? before.game.board.length : 0;
    $('.poker-pot').innerHTML = `<span aria-hidden="true">🎁</span> Pot <strong>${num(game.pot)}</strong>`;
    $('.poker-board').innerHTML = Array.from({ length: 5 }, (_, i) => (i < game.board.length
      ? cardHtml(game.board[i], `${i >= already ? 'new' : ''} ${best.size ? (best.has(game.board[i]) ? 'best' : 'dull') : ''}`)
      : '<i class="poker-card slot" aria-hidden="true"></i>')).join('');
    const news = $('.poker-news');
    const lines = done ? game.results.map((r, k, all) => resultText(v, r, k, all)) : game.open ? ['All in! Cards on the table.'] : [];
    const html = lines.length || !tips ? lines.map(t => `<p>${esc(t)}</p>`).join('') : `<p class="poker-tip">${tipFor(v)}</p>`;
    if (news.innerHTML !== html) news.innerHTML = html;
  }

  function renderMe(v) {
    const { game, mySeat } = v;
    const el = $('.poker-me');
    const s = game.seats[mySeat];
    el.hidden = game.stage === 'over';
    if (!s) {
      el.innerHTML = '<div class="poker-self"><strong>You’re watching</strong><span class="muted">You’ll be dealt into the next game.</span></div>';
      return;
    }
    const best = new Set((game.results || []).filter(r => r.winners.includes(mySeat)).flatMap(r => r.best));
    const hand = s.cards.length && !hidden ? RULES.describe([...s.cards, ...game.board]) : '';
    const note = seatNote(game, s);
    el.classList.toggle('gone', s.folded || !s.cards.length);
    el.innerHTML = `
      ${s.cards.length ? `<button type="button" class="poker-mine" aria-label="${hidden ? 'Show my cards' : 'Hide my cards'}">
        <span>${s.cards.map(c => cardHtml(hidden ? null : c, best.has(c) ? 'best' : '')).join('')}</span><small>${hidden ? 'Tap to look' : 'Tap to hide'}</small></button>` : ''}
      <div class="poker-self">
        <span class="poker-stack">${num(s.chips)} <small>chips</small>${game.button === mySeat ? '<b class="poker-dealer" title="Dealer" aria-label="You are the dealer">D</b>' : ''}</span>
        <span>${hand}</span>
        <span class="muted">${s.cards.length ? note : ''}</span>
      </div>`;
  }

  // ── My controls ──
  function renderControls(v, before) {
    const { game } = v;
    const el = $('.poker-controls');
    // Someone else's phone reconnecting must not disturb a raise being set up
    const key = v => JSON.stringify([v.game.seq, v.game.stage, v.modes, v.game.ending, !!v.onNext, !!v.onAgain, v.game.seats.map(s => s.shown)]);
    if (before && el.innerHTML && key(before) === key(v)) return;
    clearTimeout(skipTimer);
    const me = game.seats[v.mySeat];
    $('.poker-panel').classList.toggle('turn', !!game.legal);

    if (game.stage === 'over') { renderStandings(v, el); return; }

    if (game.stage === 'result') {
      const canShow = v.onShow && me?.cards.length && !me.shown && !(game.open && !me.folded);
      el.innerHTML = `<p class="poker-status">${game.ending ? 'That was the last hand.' : me && !me.chips ? 'You’re out of chips.' : 'Next hand in a moment…'}</p>
        ${canShow || v.onNext ? `<div class="poker-buttons">
          ${canShow ? '<button id="poker-show-btn" class="btn btn-outline" type="button">Show My Cards</button>' : ''}
          ${v.onNext ? `<button id="poker-next-btn" class="btn btn-pine" type="button">${game.ending || game.seats.filter(s => s.chips > 0).length < 2 ? 'See Results' : 'Deal Now'}</button>` : ''}</div>` : ''}`;
      tap('#poker-show-btn', v.onShow);
      tap('#poker-next-btn', v.onNext);
      return;
    }

    if (!game.legal) {
      const seat = game.seats[game.turn];
      let text = 'Dealing…';
      if (game.stage === 'deal') text = game.open ? 'No more betting. Dealing the rest…' : 'Dealing…';
      else if (v.modes[game.turn] === 'idle') text = `${seat.name} is away, so they check or fold.`;
      else if (seat) text = `Waiting for ${seat.name}…`;
      if (me && !me.cards.length) text = `You’re out. ${text}`;
      el.innerHTML = `<p class="poker-status">${esc(text)}</p><button id="poker-skip-btn" class="btn btn-outline btn-sm" type="button" hidden>Check or fold for them</button>`;
      if (v.onSkip && game.stage === 'bet' && !v.modes[game.turn]) {
        const skip = $('#poker-skip-btn');
        tap('#poker-skip-btn', v.onSkip);
        skipTimer = setTimeout(() => { skip.hidden = false; }, Math.max(0, v.skipAt - Date.now()));
      }
      return;
    }

    const { call, canRaise } = game.legal;
    const allIn = call === me.chips;
    const word = game.currentBet ? 'Raise' : 'Bet';
    el.innerHTML = `
      <p class="poker-status mine">Your turn!${call ? ` ${num(call)} to stay in.` : ''}</p>
      <div class="poker-raise" hidden></div>
      <div class="poker-buttons">
        ${call ? '<button id="poker-fold-btn" class="btn btn-outline" type="button">Fold</button>' : ''}
        <button id="poker-call-btn" class="btn btn-pine" type="button">${!call ? 'Check' : allIn ? `All In ${num(call)}` : `Call ${num(call)}`}</button>
        ${canRaise ? `<button id="poker-raise-btn" class="btn btn-brass" type="button">${word}…</button>` : ''}
      </div>`;
    tap('#poker-fold-btn', () => v.onAct({ type: 'fold' }));
    tap('#poker-call-btn', () => v.onAct({ type: call ? 'call' : 'check' }));
    $('#poker-raise-btn')?.addEventListener('click', () => {
      if (raise) send(() => v.onAct({ type: 'raise', to: raise.to }));
      else { raise = { seq: game.seq, to: game.legal.minTo }; openRaise(v, word); }
    });
    if (raise) openRaise(v, word);
  }

  function openRaise(v, word) {
    const { game } = v;
    const { minTo, maxTo, call } = game.legal;
    const box = $('.poker-raise');
    const button = $('#poker-raise-btn');
    const potTo = share => game.currentBet + Math.round(((game.pot + call) * share) / game.sb) * game.sb;
    const steps = Math.ceil((maxTo - minTo) / game.sb);
    box.hidden = false;
    box.innerHTML = `
      <div class="poker-presets">
        <button type="button" data-to="${minTo}">Min</button>
        <button type="button" data-to="${potTo(0.5)}">½ pot</button>
        <button type="button" data-to="${potTo(1)}">Pot</button>
        <button type="button" data-to="${maxTo}">All in</button>
      </div>
      <div class="poker-slide">
        <button type="button" data-step="-1" aria-label="Less">−</button>
        <input type="range" min="0" max="${steps}" step="1" aria-label="${word} to" />
        <button type="button" data-step="1" aria-label="More">+</button>
        <button id="poker-raise-close" type="button" aria-label="Cancel">✕</button>
      </div>`;
    const slider = box.querySelector('input');
    const set = to => {
      raise.to = Math.max(minTo, Math.min(maxTo, to));
      slider.value = Math.ceil((raise.to - minTo) / game.sb);
      slider.setAttribute('aria-valuetext', num(raise.to));
      button.textContent = raise.to === maxTo ? `All In ${num(maxTo)}` : word === 'Bet' ? `Bet ${num(raise.to)}` : `Raise to ${num(raise.to)}`;
    };
    slider.addEventListener('input', () => set(minTo + Number(slider.value) * game.sb));
    box.querySelectorAll('[data-to]').forEach(b => b.addEventListener('click', () => set(Number(b.dataset.to))));
    box.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => set(minTo + (Number(slider.value) + Number(b.dataset.step)) * game.sb)));
    $('#poker-raise-close').addEventListener('click', () => { raise = null; box.hidden = true; button.textContent = `${word}…`; });
    set(raise.to);
  }

  const tap = (id, fn) => $(id)?.addEventListener('click', () => send(fn));

  async function send(fn) {
    const v = shown;
    const buttons = [...root.querySelectorAll('.poker-controls button')];
    buttons.forEach(b => { b.disabled = true; });
    try { await fn(); } catch (err) { toastFn(err.message, 'error'); }
    // Still the same moment: it didn't go through, or it changed nothing here
    if (shown && shown.key === v.key && shown.game.seq === v.game.seq) buttons.forEach(b => { b.disabled = false; });
  }

  function renderStandings(v, el) {
    const { game } = v;
    const winner = game.seats[game.winner];
    el.innerHTML = `
      <p class="poker-status mine">${game.winner === v.mySeat ? 'You win the game!' : `${esc(winner.name)} wins the game!`} 🎉</p>
      <ol class="poker-standings">${RULES.standings(game).map((r, k) => `<li><span>${k + 1}. ${esc(game.seats[r.seat].emoji)} ${esc(game.seats[r.seat].name)}</span><b>${r.chips ? num(r.chips) : `out on hand ${r.outAt}`}</b></li>`).join('')}</ol>
      <div class="poker-buttons">
        ${v.onLobby ? '<button id="poker-lobby-btn" class="btn btn-outline" type="button">Change Game</button>' : ''}
        ${v.onAgain ? '<button id="poker-again-btn" class="btn btn-pine" type="button">Play Again</button>' : '<span class="muted">Waiting for the host to start the next game…</span>'}
      </div>`;
    tap('#poker-again-btn', v.onAgain);
    tap('#poker-lobby-btn', v.onLobby);
  }

  // ── Live rooms ──
  function syncMultiplayer(rs, myId) {
    if (local) reset();
    const { gameId, game, mySeat, modes, skipInMs } = rs.poker;
    const isHost = rs.hostId === myId;
    const room = (action, body = {}) => apiFn(`/api/rooms/${rs.code}/${action}`, 'POST', { playerId: myId, ...body });
    const post = async (action, body = {}) => {
      const res = await room(`poker/${action}`, { gameId, seq: game.seq, ...body });
      onStateFn(res.state);
    };
    show({
      key: gameId,
      game,
      mySeat,
      modes,
      skipAt: Date.now() + skipInMs,
      onAct: body => post('act', body),
      onSkip: () => post('skip'),
      onShow: () => post('show'),
      onNext: isHost ? () => post('next') : null,
      onEnd: isHost ? () => post('end').catch(err => toastFn(err.message, 'error')) : null,
      onAgain: isHost ? () => room('start') : null,
      onLobby: isHost ? () => room('back-to-lobby') : null
    });
  }

  // ── Solo: this phone runs the table ──
  const rng = n => Math.floor(Math.random() * n);

  function startSolo(profile) {
    reset();
    const players = [{ id: 'me', name: profile.name || 'You', emoji: profile.emoji }, ...RULES.COMPUTERS.slice(0, 4)];
    local = {
      key: `local-${Date.now()}`,
      game: RULES.newGame(players, { every: 4, first: rng(players.length) }, rng),
      again: () => startSolo(profile)
    };
    showLocal();
  }

  function showLocal() {
    const g = local;
    const { game } = g;
    const mode = i => (i > 0 ? 'computer' : '');
    show({
      key: g.key,
      game: structuredClone(RULES.view(game, 0)),
      mySeat: 0,
      modes: game.seats.map((_, i) => mode(i)),
      onAct: ({ type, to }) => { if (g === local && game.turn === 0 && RULES.act(game, type, to)) showLocal(); },
      onShow: () => { if (RULES.show(game, 0)) showLocal(); },
      onNext: stepLocal,
      onAgain: g.again
    });
    clearTimeout(localTimer);
    const delay = RULES.autoDelay(game, game.stage === 'bet' ? mode(game.turn) : '');
    if (delay !== null) localTimer = setTimeout(stepLocal, delay);
  }

  function stepLocal() {
    // Went back to the home page: stop here instead of playing on unseen
    if (!document.getElementById('view-poker').classList.contains('active')) { reset(); return; }
    const { game } = local;
    if (RULES.autoStep(game, game.turn > 0 ? 'computer' : '', rng, game.seats[0].chips === 0)) showLocal();
  }

  window.HW_POKER = { init, reset, syncMultiplayer, startSolo, openHelp };
})();
