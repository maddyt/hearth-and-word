/**
 * No Te Enojes: the rules, shared by the server (live rooms) and the browser (one-device games).
 *
 * Spanish parchís rules, with one die:
 *  - A 5 must bring a piece out onto your start square, if it can.
 *  - A 6 rolls again, and counts as 7 once all your pieces are out. On a third 6 in a row
 *    the piece you moved last goes back to casa, unless it's already in its home lane.
 *  - Landing on someone sends them back and counts 20 more with any piece. Getting a piece
 *    home counts 10 more. A count nobody can use is lost.
 *  - Nobody is captured on a safe square (seguro), except a rival sitting on your start
 *    square when it's full and you bring a piece out.
 *  - A square holds two pieces. Two of one color are a barrier (barrera) that nobody passes,
 *    and a 6 makes its owner open it.
 *  - Home needs an exact count. First to bring every piece home wins.
 * House rule: with every piece in casa (or home), you get three tries at the 5.
 *
 * Up to four play on the cross-shaped board with a loop of 40; five to eight get a tall
 * board with a loop of 48, which fits a phone held upright.
 *
 * A piece's position: -1 in casa, 0 to loop-1 on the loop counted from its own start, three
 * squares of home lane from game.loop up, then home itself at game.loop + 3.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HW_ENOJES_RULES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_SEATS = 8;
  const EXIT = 5;
  const CAPTURE_BONUS = 20;
  const HOME_BONUS = 10;
  const LANE = 3; // squares between the loop and home

  // On the tall board the seats at the very top and bottom fill up last
  const SLOTS = {
    1: [0], 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3],
    5: [1, 2, 3, 5, 7], 6: [1, 2, 3, 5, 6, 7], 7: [0, 1, 2, 3, 5, 6, 7], 8: [0, 1, 2, 3, 4, 5, 6, 7]
  };
  // Safe squares, counted from each start square
  const SAFE = { 4: [0, 7], 8: [0] };

  const SPARE_EMOJI = ['🎄', '🎁', '⛄', '🔔', '🍪', '🧣', '☕', '🦌', '🌟', '🍊'];
  const COMPUTERS = [
    { name: 'Paco', emoji: '🎸' },
    { name: 'Lola', emoji: '💃' },
    { name: 'Pepe', emoji: '🥘' },
    { name: 'Carmen', emoji: '🌹' },
    { name: 'Nacho', emoji: '🐂' },
    { name: 'Rocío', emoji: '🍇' },
    { name: 'Curro', emoji: '🫒' }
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

  function newGame(players, { pieces = 4, first = 0 } = {}) {
    const slots = SLOTS[players.length];
    const emoji = distinctEmoji(players);
    const arms = players.length > 4 ? 8 : 4;
    return {
      arms,
      loop: arms === 8 ? 48 : 40,
      pieces,
      seats: players.map((p, i) => ({ ...p, emoji: emoji[i], slot: slots[i], pos: Array(pieces).fill(-1) })),
      turn: first,
      turnSeq: 1, // changes whenever someone new, or the same person again, is due to act
      stage: 'roll', // 'roll' | 'move' | 'over'
      die: null,
      steps: null, // what is being counted: the die, 7 for a 6 with everyone out, or a bonus
      bonus: false, // counting 20 or 10 after a move, not a roll
      sixes: 0, // in a row, this turn
      lastToken: null, // the piece moved last this turn
      tries: 3,
      moves: [],
      lastRoll: null,
      lastMove: null,
      winner: null
    };
  }

  const goal = game => game.loop + LANE;
  const isSafe = (game, sq) => SAFE[game.arms].includes(sq % (game.loop / game.arms));

  /** Everyone's pieces on a loop square. */
  function piecesOn(game, sq) {
    const found = [];
    if (sq >= 0) game.seats.forEach((s, seat) => s.pos.forEach((p, token) => { if (square(game, s.slot, p) === sq) found.push({ seat, token }); }));
    return found;
  }

  const isBarrier = on => on.length === 2 && on[0].seat === on[1].seat;

  /** Where a piece would end up, or null if it can't go. */
  function target(game, token, steps) {
    const seat = game.seats[game.turn];
    const from = seat.pos[token];
    if (from === -1) {
      if (steps !== EXIT) return null;
      const on = piecesOn(game, square(game, seat.slot, 0));
      return on.length < 2 || on.some(o => o.seat !== game.turn) ? 0 : null;
    }
    const to = from + steps;
    if (to > goal(game)) return null;
    for (let p = from + 1; p <= to && p < game.loop; p++) {
      const on = piecesOn(game, square(game, seat.slot, p));
      if (isBarrier(on) || (p === to && on.length === 2)) return null;
    }
    return to;
  }

  /** Pieces that may move. Pieces on the same spot are interchangeable, so only one is listed. */
  function legalMoves(game) {
    const { pos, slot } = game.seats[game.turn];
    const moves = pos.map((_, i) => i).filter(i => pos.indexOf(pos[i]) === i && target(game, i, game.steps) !== null);
    if (game.bonus) return moves;
    if (game.die === EXIT && moves.some(i => pos[i] === -1)) return moves.filter(i => pos[i] === -1);
    if (game.die === 6) {
      const opening = moves.filter(i => isBarrier(piecesOn(game, square(game, slot, pos[i]))));
      if (opening.length) return opening;
    }
    return moves;
  }

  function awaitRoll(game, tries = 1) {
    game.stage = 'roll';
    game.bonus = false;
    game.moves = [];
    game.tries = tries;
    game.turnSeq += 1;
  }

  function roll(game, value) {
    if (game.stage !== 'roll') return false;
    game.die = value;
    game.sixes = value === 6 ? game.sixes + 1 : 0;
    game.steps = value === 6 && !game.seats[game.turn].pos.includes(-1) ? 7 : value;
    game.moves = game.sixes === 3 ? [] : legalMoves(game);
    game.stage = 'move';
    game.turnSeq += 1;
    game.lastRoll = { seat: game.turn, value, seq: (game.lastRoll?.seq || 0) + 1 };
    return true;
  }

  /** The piece a third 6 sends back to casa, or -1. */
  function punished(game) {
    if (game.sixes !== 3 || game.lastToken === null) return -1;
    const pos = game.seats[game.turn].pos[game.lastToken];
    return pos >= 0 && pos < game.loop ? game.lastToken : -1;
  }

  /** Nothing can move: another try if there is one, otherwise the next player. */
  function pass(game) {
    if (game.stage !== 'move' || game.moves.length) return false;
    const back = punished(game);
    if (back >= 0) game.seats[game.turn].pos[back] = -1;
    if (game.sixes === 3) nextTurn(game);
    else if (game.die === 6) awaitRoll(game, game.tries);
    else if (game.tries > 1) awaitRoll(game, game.tries - 1);
    else nextTurn(game);
    return true;
  }

  function nextTurn(game) {
    game.turn = (game.turn + 1) % game.seats.length;
    game.sixes = 0;
    game.lastToken = null;
    const { pos } = game.seats[game.turn];
    awaitRoll(game, pos.every(p => p === -1 || p === goal(game)) ? 3 : 1);
  }

  function victimAt(game, token, to) {
    const sq = square(game, game.seats[game.turn].slot, to);
    const on = piecesOn(game, sq);
    const leaving = game.seats[game.turn].pos[token] === -1;
    if (isSafe(game, sq) && !(leaving && on.length === 2)) return null;
    return on.find(o => o.seat !== game.turn) || null;
  }

  function move(game, token) {
    if (game.stage !== 'move' || !game.moves.includes(token)) return false;
    const seat = game.seats[game.turn];
    const from = seat.pos[token];
    const to = target(game, token, game.steps);
    const captured = victimAt(game, token, to);
    if (captured) game.seats[captured.seat].pos[captured.token] = -1;
    seat.pos[token] = to;
    game.lastToken = token;
    game.lastMove = { seat: game.turn, token, from, to, captured, seq: (game.lastMove?.seq || 0) + 1 };
    if (seat.pos.every(p => p === goal(game))) {
      game.winner = game.turn;
      game.stage = 'over';
      game.moves = [];
      game.turnSeq += 1;
    } else if (!startBonus(game, captured ? CAPTURE_BONUS : to === goal(game) ? HOME_BONUS : 0)) {
      if (game.die === 6) awaitRoll(game);
      else nextTurn(game);
    }
    game.lastMove.turnSeq = game.turnSeq;
    return true;
  }

  /** Counts 20 or 10 more, if any piece can use it. */
  function startBonus(game, steps) {
    if (!steps) return false;
    game.bonus = true;
    game.steps = steps;
    game.moves = legalMoves(game);
    if (!game.moves.length) return false;
    game.turnSeq += 1;
    return true;
  }

  /** How long one square of a piece's walk takes on screen; long counts go faster. */
  const hopMs = ({ from, to }) => Math.min(150, 1400 / Math.max(1, to - from));

  /**
   * What happens next without anyone tapping, or null when it's up to a person.
   * `auto` means the computer is playing the current seat. Delays leave time to watch.
   */
  function autoStep(game, auto) {
    if (game.stage === 'over') return null;
    const m = game.lastMove;
    const watching = m && m.turnSeq === game.turnSeq ? (m.to - m.from) * hopMs(m) + (m.captured ? 700 : 0) : 0;
    if (game.stage === 'roll') return auto ? { type: 'roll', delay: 700 + watching } : null;
    if (!game.moves.length) return { type: 'pass', delay: game.sixes === 3 ? 2600 : 1700 };
    if (game.moves.length === 1) return { type: 'move', token: game.moves[0], delay: 1100 + watching };
    return auto ? { type: 'move', token: chooseMove(game), delay: 1300 + watching } : null;
  }

  function runStep(game, step, die) {
    if (step.type === 'roll') return roll(game, die);
    if (step.type === 'pass') return pass(game);
    return move(game, step.token);
  }

  /** How many opposing pieces could hit this loop square with one roll. */
  function threats(game, sq) {
    if (isSafe(game, sq)) return 0;
    let n = 0;
    game.seats.forEach((s, i) => {
      if (i === game.turn) return;
      s.pos.forEach(p => {
        if (p < 0 || p >= game.loop) return;
        const gap = (sq - square(game, s.slot, p) + game.loop) % game.loop;
        if (gap >= 1 && gap <= 7 && p + gap < game.loop) n += 1;
      });
    });
    return n;
  }

  /** The computer's pick: capture, get home, form barriers, dodge danger, then run the leader. */
  function chooseMove(game) {
    const seat = game.seats[game.turn];
    let best = game.moves[0];
    let bestScore = -Infinity;
    for (const token of game.moves) {
      const from = seat.pos[token];
      const to = target(game, token, game.steps);
      const victim = victimAt(game, token, to);
      const paired = p => seat.pos.some((q, i) => i !== token && q === p); // in a barrier nobody can hit it
      let score = from / 10;
      if (victim) score += 60 + game.seats[victim.seat].pos[victim.token];
      if (to === goal(game)) score += 45;
      else if (to >= game.loop) score += from < game.loop ? 30 : 2;
      if (from >= 0 && from < game.loop && !paired(from)) score += threats(game, square(game, seat.slot, from)) * 8;
      if (to < game.loop) score += paired(to) ? 10 : -threats(game, square(game, seat.slot, to)) * 8;
      if (score > bestScore) { bestScore = score; best = token; }
    }
    return best;
  }

  /** Seats from first to last: the winner, then by how far everyone got. */
  function standings(game) {
    const home = s => s.pos.filter(p => p === goal(game)).length;
    const steps = s => s.pos.reduce((sum, p) => sum + p + 1, 0);
    return game.seats
      .map((s, i) => ({ seat: i, home: home(s), steps: steps(s) }))
      .sort((a, b) => (b.seat === game.winner) - (a.seat === game.winner) || b.home - a.home || b.steps - a.steps);
  }

  return { MAX_SEATS, COMPUTERS, hopMs, goal, square, isSafe, piecesOn, isBarrier, punished, newGame, roll, pass, move, chooseMove, autoStep, runStep, standings };
});
