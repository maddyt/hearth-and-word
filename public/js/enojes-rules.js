/**
 * No Te Enojes: the rules, shared by the server (live rooms) and the browser (one-device games).
 *
 * House rules in force:
 *  - One die. The "out" number (6 by default, 5 as a room setting) brings a piece onto
 *    your start square and always earns another roll.
 *  - With nothing on the board that could move, you get three tries at the out number.
 *  - Landing on someone sends them back to base. You can't land on your own piece.
 *  - Home squares need an exact roll. First to bring every piece home wins.
 *
 * Up to four play on a four-armed board with a loop of 40; five or six get a six-armed one
 * with a loop of 42, so a full table doesn't take all night.
 *
 * A piece's position: -1 in base, 0 to loop-1 on the loop counted from its own start,
 * then four home squares from game.loop up.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HW_ENOJES_RULES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_SEATS = 6;
  const HOP_MS = 150; // one square of a piece's walk on screen
  // Two players sit across from each other
  const SLOTS = { 1: [0], 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] };

  const SPARE_EMOJI = ['🎄', '🎁', '⛄', '🦌', '🔔', '🍪', '🧣', '☕'];
  const COMPUTERS = [
    { name: 'Dasher', emoji: '🦌' },
    { name: 'Frosty', emoji: '⛄' },
    { name: 'Jingle', emoji: '🔔' },
    { name: 'Biscuit', emoji: '🍪' },
    { name: 'Cocoa', emoji: '☕' }
  ].map(c => ({ ...c, id: `computer-${c.name}`, bot: true }));

  /** Loop square (shared by everyone) under a piece, or -1 in base and at home. */
  function square({ loop, arms }, slot, pos) {
    return pos >= 0 && pos < loop ? (slot * (loop / arms) + pos) % loop : -1;
  }

  /** Pieces carry their owner's emoji, so two people with the same one get told apart. */
  function distinctEmoji(players) {
    const used = new Set();
    return players.map(p => {
      const emoji = p.emoji && !used.has(p.emoji) ? p.emoji : SPARE_EMOJI.find(e => !used.has(e) && !players.some(q => q.emoji === e));
      used.add(emoji);
      return emoji;
    });
  }

  function newGame(players, { exit = 6, pieces = 4, first = 0 } = {}) {
    const slots = SLOTS[players.length];
    const emoji = distinctEmoji(players);
    const arms = players.length > 4 ? 6 : 4;
    const game = {
      arms,
      loop: arms === 6 ? 42 : 40,
      exit,
      pieces,
      seats: players.map((p, i) => ({ ...p, emoji: emoji[i], slot: slots[i], pos: Array(pieces).fill(-1) })),
      turn: first,
      turnSeq: 1, // changes whenever someone new, or the same person again, is due to act
      stage: 'roll', // 'roll' | 'move' | 'over'
      die: null,
      tries: 1,
      moves: [],
      lastRoll: null,
      lastMove: null,
      winner: null
    };
    game.tries = triesFor(game);
    return game;
  }

  function target(game, token, die) {
    const seat = game.seats[game.turn];
    const from = seat.pos[token];
    const to = from === -1 ? (die === game.exit ? 0 : null) : from + die;
    if (to === null || to > game.loop + 3) return null;
    return seat.pos.includes(to) ? null : to;
  }

  /** Pieces that may move. Pieces waiting in base are interchangeable, so only one is listed. */
  function legalMoves(game, die) {
    const { pos } = game.seats[game.turn];
    return pos.map((_, i) => i).filter(i =>
      target(game, i, die) !== null && (pos[i] !== -1 || pos.indexOf(-1) === i));
  }

  function triesFor(game) {
    if (!game.seats[game.turn].pos.includes(-1)) return 1;
    for (let d = 1; d <= 6; d++) if (d !== game.exit && legalMoves(game, d).length) return 1;
    return 3;
  }

  function awaitRoll(game, tries) {
    game.stage = 'roll';
    game.moves = [];
    game.tries = tries;
    game.turnSeq += 1;
  }

  function roll(game, value) {
    if (game.stage !== 'roll') return false;
    game.die = value;
    game.moves = legalMoves(game, value);
    game.stage = 'move';
    game.turnSeq += 1;
    game.lastRoll = { seat: game.turn, value, seq: (game.lastRoll?.seq || 0) + 1 };
    return true;
  }

  /** Nothing can move: another try if there is one, otherwise the next player. */
  function pass(game) {
    if (game.stage !== 'move' || game.moves.length) return false;
    if (game.die === game.exit) awaitRoll(game, 1);
    else if (game.tries > 1) awaitRoll(game, game.tries - 1);
    else nextTurn(game);
    return true;
  }

  function nextTurn(game) {
    game.turn = (game.turn + 1) % game.seats.length;
    awaitRoll(game, triesFor(game));
  }

  function victimAt(game, to) {
    const me = game.seats[game.turn];
    const sq = square(game, me.slot, to);
    if (sq === -1) return null;
    for (let s = 0; s < game.seats.length; s++) {
      if (s === game.turn) continue;
      const token = game.seats[s].pos.findIndex(p => square(game, game.seats[s].slot, p) === sq);
      if (token >= 0) return { seat: s, token };
    }
    return null;
  }

  function move(game, token) {
    if (game.stage !== 'move' || !game.moves.includes(token)) return false;
    const seat = game.seats[game.turn];
    const from = seat.pos[token];
    const to = target(game, token, game.die);
    const captured = victimAt(game, to);
    if (captured) game.seats[captured.seat].pos[captured.token] = -1;
    seat.pos[token] = to;
    game.lastMove = { seat: game.turn, token, from, to, captured, seq: (game.lastMove?.seq || 0) + 1 };
    if (seat.pos.every(p => p >= game.loop)) {
      game.winner = game.turn;
      game.stage = 'over';
      game.moves = [];
      game.turnSeq += 1;
    } else if (game.die === game.exit) {
      awaitRoll(game, 1);
    } else {
      nextTurn(game);
    }
    game.lastMove.turnSeq = game.turnSeq;
    return true;
  }

  /**
   * What happens next without anyone tapping, or null when it's up to a person.
   * `auto` means the computer is playing the current seat. Delays leave time to watch.
   */
  function autoStep(game, auto) {
    if (game.stage === 'over') return null;
    if (game.stage === 'roll') {
      if (!auto) return null;
      const m = game.lastMove;
      const watching = m && m.turnSeq === game.turnSeq ? (m.to - Math.max(m.from, 0) + 1) * HOP_MS + (m.captured ? 700 : 0) : 0;
      return { type: 'roll', delay: 700 + watching };
    }
    if (!game.moves.length) return { type: 'pass', delay: 1700 };
    if (game.moves.length === 1) return { type: 'move', token: game.moves[0], delay: 1100 };
    return auto ? { type: 'move', token: chooseMove(game), delay: 1300 } : null;
  }

  function runStep(game, step, die) {
    if (step.type === 'roll') return roll(game, die);
    if (step.type === 'pass') return pass(game);
    return move(game, step.token);
  }

  /** How many opposing pieces could hit this loop square with one roll. */
  function threats(game, sq) {
    let n = 0;
    game.seats.forEach((s, i) => {
      if (i === game.turn) return;
      s.pos.forEach(p => {
        if (p < 0 || p >= game.loop) return;
        const gap = (sq - square(game, s.slot, p) + game.loop) % game.loop;
        if (gap >= 1 && gap <= 6 && p + gap < game.loop) n += 1;
      });
    });
    return n;
  }

  /** The computer's pick: capture, get home, get out, dodge danger, then run the leader. */
  function chooseMove(game) {
    const seat = game.seats[game.turn];
    let best = game.moves[0];
    let bestScore = -Infinity;
    for (const token of game.moves) {
      const from = seat.pos[token];
      const to = target(game, token, game.die);
      const victim = victimAt(game, to);
      let score = from / 10;
      if (victim) score += 40 + game.seats[victim.seat].pos[victim.token];
      if (from === -1) score += 35;
      if (from === 0 && seat.pos.includes(-1)) score += 12; // free the start square
      if (to >= game.loop) score += from < game.loop ? 30 : 2;
      if (from >= 0 && from < game.loop) score += threats(game, square(game, seat.slot, from)) * 8;
      if (to < game.loop) score -= threats(game, square(game, seat.slot, to)) * 8;
      if (score > bestScore) { bestScore = score; best = token; }
    }
    return best;
  }

  /** Seats from first to last: the winner, then by how far everyone got. */
  function standings(game) {
    const home = s => s.pos.filter(p => p >= game.loop).length;
    const steps = s => s.pos.reduce((sum, p) => sum + p + 1, 0);
    return game.seats
      .map((s, i) => ({ seat: i, home: home(s), steps: steps(s) }))
      .sort((a, b) => (b.seat === game.winner) - (a.seat === game.winner) || b.home - a.home || b.steps - a.steps);
  }

  return { MAX_SEATS, HOP_MS, COMPUTERS, square, newGame, roll, pass, move, chooseMove, autoStep, runStep, standings };
});
