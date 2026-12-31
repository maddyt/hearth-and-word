/**
 * Texas Holly'em (regular Texas Hold'em): the rules, shared by the server (live rooms) and the browser (solo games).
 *
 * Standard no-limit rules with pretend chips:
 *  - Everyone starts with the same chips. Last one with chips wins, or whoever has the most
 *    when the host ends the game.
 *  - A raise must be at least as big as the last one. An all-in for less than that doesn't
 *    let people who already acted raise again.
 *  - Side pots when someone is all in for less; odd chips go to the first winner left of the dealer.
 *  - With two players the dealer posts the small blind and acts first before the flop.
 *
 * A card is a number from 0 to 51: rank = card >> 2 (0 is a two, 12 an ace), suit = card & 3.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HW_POKER_RULES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_SEATS = 9;
  const START_CHIPS = 1000;
  const BLINDS = [[5, 10], [10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000]];
  const COMPUTERS = [
    { name: 'Dasher', emoji: '🦌' },
    { name: 'Frosty', emoji: '⛄' },
    { name: 'Jingle', emoji: '🔔' },
    { name: 'Biscuit', emoji: '🍪' },
    { name: 'Cocoa', emoji: '☕' },
    { name: 'Holly', emoji: '🌿' },
    { name: 'Mittens', emoji: '🧤' },
    { name: 'Pudding', emoji: '🍮' }
  ].map(c => ({ ...c, id: `computer-${c.name}`, bot: true }));

  // ── Hand ranking ──
  function straightHigh(mask) {
    for (let hi = 12; hi >= 4; hi--) if (((mask >> (hi - 4)) & 31) === 31) return hi;
    return (mask & 0b1000000001111) === 0b1000000001111 ? 3 : -1; // A-2-3-4-5
  }

  /** One number for the best hand in two to seven cards. Higher wins, equal ties. */
  function score(cards) {
    const count = new Array(13).fill(0);
    const suits = [0, 0, 0, 0];
    const suited = [0, 0, 0, 0];
    let mask = 0;
    for (const c of cards) {
      count[c >> 2] += 1;
      suits[c & 3] |= 1 << (c >> 2);
      suited[c & 3] += 1;
      mask |= 1 << (c >> 2);
    }
    const flush = suited.findIndex(n => n >= 5);
    const made = (category, ranks) => {
      let n = category;
      for (let i = 0; i < 5; i++) n = n * 14 + (ranks[i] === undefined ? 0 : ranks[i] + 1);
      return n;
    };
    const ofKind = [[], [], [], [], []]; // ranks held exactly that many times, best first
    for (let r = 12; r >= 0; r--) ofKind[count[r]].push(r);
    const best = (n, ...skip) => {
      const out = [];
      for (let r = 12; r >= 0 && out.length < n; r--) if (count[r] && !skip.includes(r)) out.push(r);
      return out;
    };

    if (flush >= 0) {
      const hi = straightHigh(suits[flush]);
      if (hi >= 0) return made(8, [hi]);
    }
    if (ofKind[4].length) return made(7, [ofKind[4][0], ...best(1, ofKind[4][0])]);
    if (ofKind[3].length) {
      const pair = Math.max(ofKind[3][1] ?? -1, ofKind[2][0] ?? -1);
      if (pair >= 0) return made(6, [ofKind[3][0], pair]);
    }
    if (flush >= 0) {
      const ranks = [];
      for (let r = 12; ranks.length < 5; r--) if (suits[flush] & (1 << r)) ranks.push(r);
      return made(5, ranks);
    }
    const hi = straightHigh(mask);
    if (hi >= 0) return made(4, [hi]);
    if (ofKind[3].length) return made(3, [ofKind[3][0], ...best(2, ofKind[3][0])]);
    if (ofKind[2].length > 1) {
      const [a, b] = ofKind[2];
      return made(2, [a, b, ...best(1, a, b)]);
    }
    if (ofKind[2].length) return made(1, [ofKind[2][0], ...best(3, ofKind[2][0])]);
    return made(0, best(5));
  }

  /** 0 for a high card up to 8 for a straight flush. */
  const category = cards => Math.floor(score(cards) / 14 ** 5);

  const ONE = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king', 'ace'];
  const many = r => `${ONE[r]}s`;
  const cap = s => s[0].toUpperCase() + s.slice(1);

  /** The best hand in plain words, such as "Two pair, kings and 9s". */
  function describe(cards) {
    let n = score(cards);
    const r = [];
    for (let i = 0; i < 5; i++) { r.unshift((n % 14) - 1); n = Math.floor(n / 14); }
    switch (n) {
      case 8: return r[0] === 12 ? 'Royal flush' : `Straight flush, ${ONE[r[0]]} high`;
      case 7: return `Four of a kind, ${many(r[0])}`;
      case 6: return `Full house, ${many(r[0])} over ${many(r[1])}`;
      case 5: return `Flush, ${ONE[r[0]]} high`;
      case 4: return `Straight, ${ONE[r[0]]} high`;
      case 3: return `Three of a kind, ${many(r[0])}`;
      case 2: return `Two pair, ${many(r[0])} and ${many(r[1])}`;
      case 1: return `Pair of ${many(r[0])}`;
      default: return `${cap(ONE[r[0]])} high`;
    }
  }

  /** The five of seven cards that make the hand. */
  function bestFive(cards) {
    const top = score(cards);
    for (let a = 0; a < cards.length; a++) {
      for (let b = a + 1; b < cards.length; b++) {
        const five = cards.filter((_, i) => i !== a && i !== b);
        if (score(five) === top) return five;
      }
    }
    return cards;
  }

  // ── The table ──
  const inHand = s => s.cards.length > 0 && !s.folded;
  const potOf = game => game.seats.reduce((sum, s) => sum + s.total, 0);
  const livePlayers = game => game.seats.filter(inHand);

  function nextSeat(game, from, test) {
    const n = game.seats.length;
    for (let k = 1; k <= n; k++) if (test(game.seats[(from + k) % n], (from + k) % n)) return (from + k) % n;
    return -1;
  }

  /** `every`: hands between blind increases, 0 for never. `rng(n)` gives a whole number below n. */
  function newGame(players, { every = 8, first = 0 } = {}, rng) {
    const game = {
      seats: players.map(p => ({ ...p, chips: START_CHIPS, cards: [], outAt: 0 })),
      every,
      handNo: 0,
      button: first,
      bbSeat: -1,
      ending: false,
      winner: -1,
      seq: 0 // goes up with every change, so late and doubled taps can be told apart
    };
    startHand(game, rng);
    return game;
  }

  function blindsAt(game, handNo) {
    const level = game.every ? Math.floor((handNo - 1) / game.every) : 0;
    const last = BLINDS.length - 1;
    return level <= last ? BLINDS[level] : BLINDS[last].map(b => b * 2 ** (level - last));
  }

  function put(seat, amount) {
    const n = Math.min(amount, seat.chips);
    seat.chips -= n;
    seat.bet += n;
    seat.total += n;
  }

  function startHand(game, rng) {
    const { seats } = game;
    const has = s => s.chips > 0;
    game.handNo += 1;
    const [sb, bb] = blindsAt(game, game.handNo);
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) {
      const j = rng(i + 1);
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    seats.forEach(s => Object.assign(s, {
      startChips: s.chips, cards: has(s) ? [deck.pop(), deck.pop()] : [],
      bet: 0, total: 0, folded: false, acted: false, actedAt: 0, last: '', shown: false, gain: 0
    }));

    let sbSeat;
    if (seats.filter(has).length === 2) {
      // The big blind keeps moving, so nobody pays it twice in a row
      game.bbSeat = nextSeat(game, game.bbSeat < 0 ? game.button : game.bbSeat, has);
      game.button = sbSeat = nextSeat(game, game.bbSeat, has);
    } else {
      game.button = nextSeat(game, game.handNo === 1 ? game.button - 1 + seats.length : game.button, has);
      sbSeat = nextSeat(game, game.button, has);
      game.bbSeat = nextSeat(game, sbSeat, has);
    }
    put(seats[sbSeat], sb);
    put(seats[game.bbSeat], bb);
    seats[sbSeat].last = 'Small blind';
    seats[game.bbSeat].last = 'Big blind';
    Object.assign(game, { deck, sb, bb, sbSeat, board: [], currentBet: bb, minRaise: bb, results: null, open: false, fresh: true });
    advance(game, game.bbSeat);
  }

  /** What the others have in front of them, and whether any of them could still bet. */
  function rivals(game, i) {
    const others = game.seats.filter((s, j) => j !== i && inHand(s));
    return { most: Math.max(0, ...others.map(s => s.bet)), canBet: others.some(s => s.chips > 0) };
  }

  function needsToAct(game, i) {
    const s = game.seats[i];
    if (!inHand(s) || s.chips === 0) return false;
    const { most, canBet } = rivals(game, i);
    return canBet ? !s.acted || s.bet < game.currentBet : s.bet < most;
  }

  /** Hands the turn on from a seat, or closes the betting. */
  function advance(game, from) {
    game.seq += 1;
    if (livePlayers(game).length === 1) return finishFolded(game);
    const next = nextSeat(game, from, (_, i) => needsToAct(game, i));
    game.turn = next;
    if (next >= 0) { game.stage = 'bet'; return; }
    returnUncalled(game);
    game.stage = 'deal'; // a beat to see the last bet before the next card
    if (livePlayers(game).filter(s => s.chips > 0).length <= 1) game.open = true; // nothing left to bet: cards on the table
  }

  function returnUncalled(game) {
    const [top, second] = [...game.seats].sort((a, b) => b.bet - a.bet);
    const extra = top.bet - second.bet;
    if (!extra) return;
    top.bet -= extra;
    top.total -= extra;
    top.chips += extra;
  }

  /** What the seat whose turn it is may do. */
  function legal(game, i = game.turn) {
    const s = game.seats[i];
    const { most, canBet } = rivals(game, i);
    const owed = Math.max(0, (canBet ? game.currentBet : most) - s.bet);
    return {
      call: Math.min(owed, s.chips),
      canRaise: canBet && s.chips > owed && (!s.acted || game.currentBet - s.actedAt >= game.minRaise),
      minTo: Math.min(game.currentBet + game.minRaise, s.bet + s.chips),
      maxTo: s.bet + s.chips
    };
  }

  /** Plays the current turn: 'fold', 'check', 'call' or 'raise' (`to` is the new total bet). Returns false if not allowed. */
  function act(game, type, to) {
    if (game.stage !== 'bet') return false;
    const s = game.seats[game.turn];
    const can = legal(game);
    if (type === 'fold') {
      s.folded = true;
      s.last = 'Fold';
    } else if (type === 'check') {
      if (can.call) return false;
      s.last = 'Check';
    } else if (type === 'call') {
      if (!can.call) return false;
      put(s, can.call);
      s.last = 'Call';
    } else if (type === 'raise') {
      if (!can.canRaise || !Number.isInteger(to) || to < can.minTo || to > can.maxTo) return false;
      s.last = game.currentBet ? 'Raise' : 'Bet';
      game.minRaise = Math.max(game.minRaise, to - game.currentBet);
      put(s, to - s.bet);
      game.currentBet = to;
    } else {
      return false;
    }
    if (!s.folded && s.chips === 0) s.last = 'All in';
    s.acted = true;
    s.actedAt = game.currentBet;
    game.fresh = false;
    advance(game, game.turn);
    return true;
  }

  /** After the betting: the next card or cards, or the showdown. */
  function deal(game) {
    if (game.stage !== 'deal') return false;
    if (game.board.length === 5) { showdown(game); return true; }
    const n = game.board.length ? 1 : 3;
    for (let i = 0; i < n; i++) game.board.push(game.deck.pop());
    game.seats.forEach(s => Object.assign(s, { bet: 0, acted: false, actedAt: 0, last: inHand(s) && s.chips === 0 ? 'All in' : '' }));
    Object.assign(game, { currentBet: 0, minRaise: game.bb, fresh: true });
    advance(game, game.button);
    return true;
  }

  /** Main pot and side pots, each with the seats that can win it. */
  function pots(game) {
    const { seats } = game;
    const levels = [...new Set(seats.filter(inHand).map(s => s.total))].sort((a, b) => a - b);
    const out = [];
    let below = 0;
    levels.forEach((level, k) => {
      const upTo = k === levels.length - 1 ? Infinity : level;
      const amount = seats.reduce((sum, s) => sum + Math.max(0, Math.min(s.total, upTo) - below), 0);
      out.push({ amount, eligible: seats.flatMap((s, i) => (inHand(s) && s.total >= level ? [i] : [])) });
      below = level;
    });
    return out;
  }

  function finishFolded(game) {
    returnUncalled(game);
    const winner = game.seats.findIndex(inHand);
    pay(game, [{ amount: potOf(game), winners: [winner], hand: null, best: [] }]);
  }

  function showdown(game) {
    const { seats, board } = game;
    game.open = true;
    const scores = seats.map(s => (inHand(s) ? score([...s.cards, ...board]) : -1));
    pay(game, pots(game).map(({ amount, eligible }) => {
      const top = Math.max(...eligible.map(i => scores[i]));
      const winners = eligible.filter(i => scores[i] === top);
      const all = winners.map(i => [...seats[i].cards, ...board]);
      return { amount, winners, hand: describe(all[0]), best: [...new Set(all.flatMap(bestFive))] };
    }));
  }

  function pay(game, results) {
    const { seats } = game;
    const n = seats.length;
    for (const { amount, winners } of results) {
      const share = Math.floor(amount / winners.length);
      const leftOfDealer = i => (i - game.button - 1 + n) % n;
      [...winners].sort((a, b) => leftOfDealer(a) - leftOfDealer(b)).forEach((i, k) => {
        seats[i].gain += share + (k < amount % winners.length ? 1 : 0);
      });
    }
    seats.forEach(s => {
      s.chips += s.gain;
      if (s.chips === 0 && s.cards.length) s.outAt = game.handNo;
    });
    Object.assign(game, { results, stage: 'result', turn: -1, seq: game.seq + 1 });
  }

  /** Turns a hand that is over face up. */
  function show(game, i) {
    const s = game.seats[i];
    if (game.stage !== 'result' || !s?.cards.length || s.shown) return false;
    s.shown = true;
    return true;
  }

  /** Deals the next hand, or ends the game when there is nobody left to play (or `finish` says so). */
  function next(game, rng, finish = false) {
    if (game.stage !== 'result') return false;
    if (finish || game.ending || game.seats.filter(s => s.chips > 0).length < 2) {
      game.stage = 'over';
      game.seq += 1;
      game.winner = standings(game)[0].seat;
    } else {
      startHand(game, rng);
    }
    return true;
  }

  /** Seats from first to last: by chips, then by who lasted longest. */
  function standings(game) {
    return game.seats
      .map((s, i) => ({ seat: i, chips: s.chips, outAt: s.outAt, startChips: s.startChips }))
      .sort((a, b) => b.chips - a.chips || b.outAt - a.outAt || b.startChips - a.startChips);
  }

  /** What one player may see. The deck and other people's cards never leave this function. */
  function view(game, me) {
    const { deck, seats, ...rest } = game;
    const left = game.every ? game.every - ((game.handNo - 1) % game.every) : 0;
    return {
      ...rest,
      pot: potOf(game),
      blindsUpIn: left,
      nextBlinds: left ? blindsAt(game, game.handNo + left) : null,
      legal: game.stage === 'bet' && game.turn === me ? legal(game) : null,
      seats: seats.map((s, i) => ({
        ...s,
        cards: i === me || s.shown || (game.open && inHand(s)) ? s.cards : s.cards.map(() => null)
      }))
    };
  }

  // ── What happens by itself ──
  /** `mode` is how the seat to act is played: 'computer', 'idle' (checks or folds) or '' for a person. */
  function autoDelay(game, mode) {
    if (game.stage === 'deal') return game.open ? 1800 : 1000;
    if (game.stage === 'result') return game.results[0].hand ? 9000 : 4500;
    if (game.stage === 'bet' && mode) return (mode === 'idle' ? 900 : 1300) + (game.fresh ? 700 : 0);
    return null;
  }

  function autoStep(game, mode, rng, finish) {
    if (game.stage === 'deal') return deal(game);
    if (game.stage === 'result') return next(game, rng, finish);
    if (game.stage !== 'bet' || !mode) return false;
    if (mode === 'idle') return act(game, legal(game).call ? 'fold' : 'check');
    const { type, to } = choose(game, rng);
    return act(game, type, to);
  }

  /** Chance of winning against random hands, from what this seat can see. */
  function winChance(cards, board, opponents, rng, tries = 160) {
    const unseen = Array.from({ length: 52 }, (_, i) => i).filter(c => !cards.includes(c) && !board.includes(c));
    let won = 0;
    for (let t = 0; t < tries; t++) {
      const need = 5 - board.length + opponents * 2;
      for (let i = 0; i < need; i++) {
        const j = i + rng(unseen.length - i);
        [unseen[i], unseen[j]] = [unseen[j], unseen[i]];
      }
      const full = [...board, ...unseen.slice(opponents * 2, need)];
      const mine = score([...cards, ...full]);
      let ties = 1;
      for (let o = 0; o < opponents && ties; o++) {
        const theirs = score([unseen[o * 2], unseen[o * 2 + 1], ...full]);
        if (theirs > mine) ties = 0;
        else if (theirs === mine) ties += 1;
      }
      if (ties) won += 1 / ties;
    }
    return won / tries;
  }

  /** The computer's play. It only looks at its own cards and the table. */
  function choose(game, rng) {
    const s = game.seats[game.turn];
    const can = legal(game);
    const luck = () => rng(1000) / 1000;
    const pot = potOf(game);
    const preflop = game.board.length === 0;
    const rivalsLeft = game.seats.filter(o => o !== s && inHand(o));
    const serious = rivalsLeft.filter(o => o.acted || o.bet >= game.currentBet).length;
    const opponents = Math.min(5, Math.max(1, can.call ? serious : rivalsLeft.length));
    const fair = 1 / (opponents + 1);
    const chance = winChance(s.cards, game.board, opponents, rng) + (luck() - 0.5) * 0.08;
    const raiseBy = size => {
      const to = Math.round((game.currentBet + (pot + can.call) * size) / 5) * 5;
      // Close enough to everything: push it all in
      return { type: 'raise', to: to >= can.maxTo * 0.8 ? can.maxTo : Math.max(can.minTo, to) };
    };
    if (!can.call) {
      const strong = chance > Math.max(0.5, fair * 1.5);
      if (can.canRaise && (strong ? luck() < 0.75 : luck() < 0.1)) return raiseBy(0.4 + luck() * 0.4);
      return { type: 'check' };
    }
    const price = can.call / (pot + can.call);
    const limp = preflop && game.currentBet === game.bb;
    // Someone betting big usually has something, so random hands flatter us
    const doubt = limp ? 0 : 0.05 + 0.12 * Math.min(1, can.call / (s.chips + s.bet));
    if (can.canRaise && chance - doubt > Math.max(0.58, fair * 1.7) && luck() < (game.minRaise > pot / 2 ? 0.25 : 0.5)) return raiseBy(0.6 + luck() * 0.5);
    if (limp ? chance > fair * 0.95 : chance - doubt > price) return { type: 'call' };
    return { type: 'fold' };
  }

  return { MAX_SEATS, START_CHIPS, COMPUTERS, score, category, describe, bestFive, newGame, legal, act, deal, pots, show, next, standings, view, autoDelay, autoStep, winChance };
});
