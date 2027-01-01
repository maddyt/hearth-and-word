const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ELFLE_WORDS, TELESTRATIONS_PROMPTS, getDailyWord, evaluateGuess, drawPlan, drawChainIndex, drawStepType, drawPrevIndex } = require('./public/js/words.js');
const DICTIONARY = require('./public/js/dictionary.js');
const ENOJES = require('./public/js/enojes-rules.js');
const CATS = require('./public/js/cats-rules.js');
const GRID = require('./public/js/grid-rules.js');
const gridBoard = require('./grid-board.js');
const POKER = require('./public/js/poker-rules.js');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ─── Persistent JSON Store ────────────────────────────────────────────────────
const DEFAULT_STORE = {
  familyWords: [],
  familyPrompts: [
    'Grandpa dominating at cards',
    'Family dog stealing the ham'
  ],
  leaderboard: {},
  dailyCompletions: {},
  gallery: []
};

function loadStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      return {
        ...DEFAULT_STORE,
        ...parsed,
        leaderboard: parsed.leaderboard || {},
        dailyCompletions: parsed.dailyCompletions || {},
        familyWords: Array.isArray(parsed.familyWords) ? parsed.familyWords : [],
        familyPrompts: Array.isArray(parsed.familyPrompts) ? parsed.familyPrompts : DEFAULT_STORE.familyPrompts,
        gallery: Array.isArray(parsed.gallery) ? parsed.gallery : []
      };
    }
  } catch (err) {
    console.error('Failed to read store.json, starting fresh:', err.message);
  }
  return structuredClone(DEFAULT_STORE);
}

let store = loadStore();
function saveStore() {
  try {
    const tmp = STORE_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
    fs.renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.error('Failed to save store.json:', err.message);
  }
}

function recordPlayerStat(name, updates) {
  const key = String(name || '').trim().slice(0, 20);
  if (!key) return;
  const entry = store.leaderboard[key] || {
    name: key,
    elfleWins: 0,
    elflePoints: 0,
    dailySolved: 0,
    dailyStreak: 0,
    lastDailyDate: null,
    telestrationsAwards: 0,
    gamesPlayed: 0
  };
  entry.name = key;
  if (updates.elfleWins) entry.elfleWins += updates.elfleWins;
  if (updates.elflePoints) entry.elflePoints += updates.elflePoints;
  if (updates.telestrationsAwards) entry.telestrationsAwards += updates.telestrationsAwards;
  if (updates.enojesWins) entry.enojesWins = (entry.enojesWins || 0) + updates.enojesWins;
  if (updates.catsWins) entry.catsWins = (entry.catsWins || 0) + updates.catsWins;
  if (updates.gridWins) entry.gridWins = (entry.gridWins || 0) + updates.gridWins;
  if (updates.pokerWins) entry.pokerWins = (entry.pokerWins || 0) + updates.pokerWins;
  if (updates.gamesPlayed) entry.gamesPlayed += updates.gamesPlayed;
  if (updates.dailyDate) {
    const d = updates.dailyDate;
    if (entry.lastDailyDate !== d) {
      const prev = entry.lastDailyDate ? new Date(entry.lastDailyDate + 'T00:00:00Z') : null;
      const cur = new Date(d + 'T00:00:00Z');
      const diffDays = prev ? Math.round((cur - prev) / 86400000) : 99;
      entry.dailyStreak = diffDays === 1 ? (entry.dailyStreak || 0) + 1 : 1;
      entry.lastDailyDate = d;
      if (updates.dailySolved) entry.dailySolved += 1;
    }
  }
  store.leaderboard[key] = entry;
  saveStore();
}

// ─── Room Engine (In-Memory + SSE) ────────────────────────────────────────────
const FRIENDLY_CODES = [
  'SNOW', 'PINE', 'BELL', 'COZY', 'GIFT', 'STAR', 'YULE', 'MINT',
  'GLOW', 'TREE', 'WARM', 'FIRE', 'NOEL', 'SLED', 'GOLD', 'WISH'
];

const GAMES = ['elfle', 'telestrations', 'enojes', 'cats', 'grid', 'poker'];
const rooms = new Map(); // code -> room object

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (const c of FRIENDLY_CODES) {
    if (!rooms.has(c)) return c;
  }
  for (let i = 0; i < 100; i++) {
    let code = '';
    for (let j = 0; j < 4; j++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(2).toString('hex').toUpperCase();
}

function getAllElfleTargets() {
  const set = new Set(ELFLE_WORDS);
  for (const w of store.familyWords) {
    const clean = String(w || '').trim().toUpperCase();
    if (/^[A-Z]{5}$/.test(clean)) set.add(clean);
  }
  return Array.from(set);
}

function pickRandomElfleWord(usedWords = []) {
  const pool = getAllElfleTargets().filter(w => !usedWords.includes(w));
  // Prefer custom family words 25% of the time if available & unused
  const unusedCustom = store.familyWords
    .map(w => String(w || '').trim().toUpperCase())
    .filter(w => /^[A-Z]{5}$/.test(w) && !usedWords.includes(w));
  if (unusedCustom.length > 0 && Math.random() < 0.35) {
    return unusedCustom[Math.floor(Math.random() * unusedCustom.length)];
  }
  if (pool.length === 0) return ELFLE_WORDS[Math.floor(Math.random() * ELFLE_WORDS.length)];
  return pool[Math.floor(Math.random() * pool.length)];
}

function sanitizeRoomForPlayer(room, playerId) {
  const base = {
    code: room.code,
    rev: room.rev || 0,
    hostId: room.hostId,
    phase: room.phase, // 'lobby' | 'elfle_playing' | 'elfle_round_end' | 'elfle_gameover' | 'draw_playing' | 'draw_reveal' | 'enojes_playing' | 'enojes_over' | 'cats_writing' | 'cats_review' | 'cats_scores' | 'cats_over' | 'grid_playing' | 'grid_scores' | 'grid_over' | 'poker_playing' | 'poker_over'
    settings: room.settings,
    players: room.players.map(p => ({
      id: p.id,
      name: p.name,
      color: p.color,
      emoji: p.emoji,
      connected: p.clients.size > 0,
      score: p.score || 0
    })),
    createdAt: room.createdAt
  };

  if (room.elfle && (room.phase === 'elfle_playing' || room.phase === 'elfle_round_end' || room.phase === 'elfle_gameover')) {
    const revealWord = room.phase !== 'elfle_playing';
    base.elfle = {
      round: room.elfle.round,
      totalRounds: room.elfle.totalRounds,
      roundStartedAt: room.elfle.roundStartedAt,
      roundEndsAt: room.elfle.roundEndsAt,
      targetWord: revealWord ? room.elfle.targetWord : null,
      usedWordsCount: room.elfle.usedWords.length,
      playerStates: room.players.map(p => {
        const ps = room.elfle.states[p.id] || { guesses: [], statuses: [], solved: false, failed: false, solveTimeMs: null, roundPoints: 0, snowballUsed: false, frozenUntil: 0 };
        const isMe = p.id === playerId;
        return {
          id: p.id,
          name: p.name,
          color: p.color,
          emoji: p.emoji,
          guessCount: ps.guesses.length,
          statuses: ps.statuses, // Colors only! Never leak letters to opponents
          guesses: (isMe || revealWord) ? ps.guesses : null,
          solved: ps.solved,
          failed: ps.failed,
          solveTimeMs: ps.solveTimeMs,
          roundPoints: ps.roundPoints,
          snowballAvailable: isMe && room.settings.snowballs && !ps.snowballUsed && ps.guesses.length >= 2 && !ps.solved && !ps.failed && room.phase === 'elfle_playing',
          snowballUsed: ps.snowballUsed,
          frozenUntil: ps.frozenUntil || 0
        };
      })
    };
  }

  if (room.draw && (room.phase === 'draw_playing' || room.phase === 'draw_reveal')) {
    const dr = room.draw;
    const n = dr.order.length;
    const step = dr.step;
    const myIdx = dr.order.findIndex(p => p.id === playerId);
    // Drawings travel as links, so each phone downloads a picture once
    const forClient = (entry, c, s) => ({
      type: entry.type,
      content: entry.type === 'draw' && entry.content ? `/api/rooms/${room.code}/drawing/${dr.gameId}-${c}-${s}` : entry.content,
      skipped: !!entry.skipped
    });
    base.draw = { gameId: dr.gameId, step, totalSteps: dr.totalSteps, watching: myIdx < 0 };

    if (room.phase === 'draw_playing') {
      const now = Date.now();
      const chainIdx = myIdx >= 0 ? drawChainIndex(myIdx, step, n) : -1;
      const entries = chainIdx >= 0 ? dr.chains[chainIdx].entries : [];
      const prevIdx = chainIdx >= 0 && step > 0 ? drawPrevIndex(entries, step) : -1;
      Object.assign(base.draw, {
        stepType: drawStepType(step),
        // Time left rather than a clock time: phone clocks can be minutes off
        remainingMs: dr.stepEndsAt ? Math.max(0, dr.stepEndsAt - now) : null,
        skipInMs: Math.max(0, dr.stepStartedAt + SKIP_AFTER_MS - now),
        hasSubmitted: !!entries[step],
        ownPrompt: step === 1 && drawPlan(n).ownSketch,
        turns: dr.order.map((p, idx) => {
          const member = room.players.find(q => q.id === p.id);
          return {
            id: p.id,
            name: p.name,
            done: !!dr.chains[drawChainIndex(idx, step, n)].entries[step],
            away: !member || member.clients.size === 0
          };
        }),
        prevEntry: prevIdx >= 0 ? forClient(entries[prevIdx], chainIdx, prevIdx) : null,
        starterPrompts: step === 0 ? [...store.familyPrompts, ...TELESTRATIONS_PROMPTS].slice(0, 40) : []
      });
    } else {
      // Only what has been revealed so far, so nobody's phone is sent spoilers
      Object.assign(base.draw, {
        revealChainIdx: dr.revealChainIdx,
        revealStepIdx: dr.revealStepIdx,
        votes: dr.votes,
        chains: dr.chains.map((c, idx) => ({
          id: idx,
          ownerId: c.ownerId,
          ownerName: c.ownerName,
          ownerColor: c.ownerColor,
          savedToGallery: !!c.savedToGallery,
          total: c.entries.length,
          entries: idx !== dr.revealChainIdx ? [] : c.entries.slice(0, dr.revealStepIdx + 1).map((e, s) => ({
            ...forClient(e, idx, s),
            authorId: e.authorId,
            authorName: e.authorName,
            authorColor: e.authorColor
          }))
        }))
      });
    }
  }

  if (room.enojes && room.phase.startsWith('enojes_')) {
    const en = room.enojes;
    base.enojes = {
      gameId: en.gameId,
      game: en.game,
      mySeat: en.game.seats.findIndex(s => s.id === playerId),
      autoSeats: en.game.seats.map((_, i) => enojesAuto(room, i)),
      skipInMs: Math.max(0, en.turnAt + SKIP_AFTER_MS - Date.now())
    };
  }

  if (room.cats && room.phase.startsWith('cats_')) base.cats = catsView(room, playerId);
  if (room.grid && room.phase.startsWith('grid_')) base.grid = gridView(room, playerId);
  if (room.poker && room.phase.startsWith('poker_')) base.poker = pokerView(room, playerId);

  return base;
}

function broadcastRoom(room) {
  room.updatedAt = Date.now();
  room.rev = (room.rev || 0) + 1;
  for (const player of room.players) {
    const payload = `event: state\ndata: ${JSON.stringify(sanitizeRoomForPlayer(room, player.id))}\n\n`;
    for (const res of player.clients) {
      try { res.write(payload); } catch { /* ignore broken pipe */ }
    }
  }
}

function broadcastEvent(room, eventName, data) {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const player of room.players) {
    for (const res of player.clients) {
      try { res.write(payload); } catch { /* ignore */ }
    }
  }
}

// Keep SSE connections alive & clean up idle rooms (>6 hours)
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    for (const p of room.players) {
      for (const res of p.clients) {
        try { res.write(': ping\n\n'); } catch { p.clients.delete(res); }
      }
    }
    if (now - room.updatedAt > 6 * 3600 * 1000) {
      rooms.delete(code);
    }
  }
}, 25000);

// ─── Elf-le Round Logic ───────────────────────────────────────────────────────
function startElfleMatch(room) {
  room.players.forEach(p => { p.score = 0; });
  room.elfle = {
    round: 1,
    totalRounds: Math.min(Math.max(Number(room.settings.elfleRounds) || 3, 1), 7),
    usedWords: [],
    targetWord: '',
    roundStartedAt: 0,
    roundEndsAt: null,
    states: {}
  };
  startElfleRound(room);
}

function startElfleRound(room) {
  const target = pickRandomElfleWord(room.elfle.usedWords);
  room.elfle.usedWords.push(target);
  room.elfle.targetWord = target;
  room.elfle.roundStartedAt = Date.now();
  room.elfle.roundEndsAt = null;
  room.elfle.states = {};
  for (const p of room.players) {
    room.elfle.states[p.id] = {
      guesses: [],
      statuses: [],
      solved: false,
      failed: false,
      solveTimeMs: null,
      roundPoints: 0,
      snowballUsed: false,
      frozenUntil: 0
    };
  }
  room.phase = 'elfle_playing';
  broadcastRoom(room);
}

function checkElfleRoundComplete(room) {
  const allDone = room.players.every(p => {
    const s = room.elfle.states[p.id];
    return s && (s.solved || s.failed);
  });
  if (allDone && room.phase === 'elfle_playing') {
    room.phase = 'elfle_round_end';
    // Record player round points to total score already done when solving
  }
}

// ─── Tinsel-strations Logic ───────────────────────────────────────────────────
const AWAY_AFTER_MS = Number(process.env.AWAY_AFTER_MS) || 45000; // a locked phone gets this long to come back
const SKIP_AFTER_MS = Number(process.env.SKIP_AFTER_MS) || 60000; // then anyone who is done may move things along
const TIMER_GRACE_MS = 6000; // lets phones send their drawing when the timer hits zero

function isAway(player, ms = AWAY_AFTER_MS) {
  return !player || (player.clients.size === 0 && Date.now() - (player.disconnectedAt || 0) > ms);
}

function cleanDrawing(content) {
  const s = String(content || '');
  return s.length <= 1800000 && /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : '';
}

/** Returns false when there aren't two people here to play. */
function startTelestrations(room) {
  // Leave out phones that dropped off in the lobby: they'd hold up every step
  const order = room.players.filter(p => !isAway(p, 10000)).map(({ id, name, color }) => ({ id, name, color }));
  if (order.length < 2) return false;
  room.draw = {
    gameId: crypto.randomBytes(6).toString('hex'),
    order,
    step: 0,
    totalSteps: drawPlan(order.length).totalSteps,
    stepStartedAt: Date.now(),
    stepEndsAt: null, // Writing steps have no timer
    drafts: {},
    revealChainIdx: 0,
    revealStepIdx: 0,
    votes: {},
    chains: order.map(p => ({
      ownerId: p.id,
      ownerName: p.name,
      ownerColor: p.color,
      savedToGallery: false,
      entries: []
    }))
  };
  room.phase = 'draw_playing';
  broadcastRoom(room);
  return true;
}

/**
 * Moves the game on once nobody is left to wait for. Players who left, went away or ran
 * out of time are filled in, so one missing phone never freezes the room.
 * Returns true if the step changed.
 */
function advanceDraw(room, force = false) {
  const dr = room.draw;
  let moved = false;
  while (room.phase === 'draw_playing') {
    const n = dr.order.length;
    const member = p => room.players.find(q => q.id === p.id);
    // Everyone's phone is off: hold the game until someone is back
    if (!dr.order.some(p => member(p)?.clients.size > 0)) break;

    const entriesFor = idx => dr.chains[drawChainIndex(idx, dr.step, n)].entries;
    const missing = dr.order.map((_, idx) => idx).filter(idx => !entriesFor(idx)[dr.step]);
    const timeUp = dr.stepEndsAt && Date.now() > dr.stepEndsAt + TIMER_GRACE_MS;
    if (!force && !timeUp && missing.some(idx => !isAway(member(dr.order[idx])))) break;

    const type = drawStepType(dr.step);
    for (const idx of missing) {
      const p = dr.order[idx];
      const content = type === 'prompt'
        ? TELESTRATIONS_PROMPTS[Math.floor(Math.random() * TELESTRATIONS_PROMPTS.length)]
        : (type === 'draw' && dr.drafts[p.id]?.content) || '';
      entriesFor(idx)[dr.step] = { type, content, skipped: !content, authorId: p.id, authorName: p.name, authorColor: p.color };
    }
    force = false;
    moved = true;
    dr.drafts = {};

    if (dr.step + 1 >= dr.totalSteps) {
      room.phase = 'draw_reveal';
      dr.stepEndsAt = null;
      dr.order.forEach(p => recordPlayerStat(p.name, { gamesPlayed: 1 }));
    } else {
      dr.step += 1;
      dr.stepStartedAt = Date.now();
      const drawSec = Number(room.settings.drawTimer ?? 60);
      dr.stepEndsAt = drawStepType(dr.step) === 'draw' && drawSec > 0 ? Date.now() + drawSec * 1000 : null;
    }
  }
  return moved;
}

// ─── No Te Enojes Logic ───────────────────────────────────────────────────────
const ENOJES_PACE = Number(process.env.ENOJES_PACE) || 1; // tests speed the computer up

/** Returns false when there aren't enough players, counting computer ones. */
function startEnojes(room) {
  const present = room.players.filter(p => !isAway(p, 10000));
  // Six seats: whoever sat out before goes first
  const people = [...present].sort((a, b) => (a.enojesGames || 0) - (b.enojesGames || 0)).slice(0, ENOJES.MAX_SEATS);
  const computers = ENOJES.COMPUTERS.slice(0, Math.min(room.settings.enojesBots, ENOJES.MAX_SEATS - people.length));
  if (people.length + computers.length < 2) return false;
  people.forEach(p => { p.enojesGames = (p.enojesGames || 0) + 1; });
  const seats = [
    ...room.players.filter(p => people.includes(p)).map(({ id, name, emoji }) => ({ id, name, emoji, bot: false })),
    ...computers
  ];
  clearTimeout(room.enojes?.timer);
  room.enojes = {
    gameId: crypto.randomBytes(6).toString('hex'),
    game: ENOJES.newGame(seats, {
      exit: room.settings.enojesExit,
      pieces: room.settings.enojesPieces,
      first: crypto.randomInt(seats.length)
    }),
    turnAt: Date.now(),
    cover: -1, // seat whose current turn the others asked the computer to play
    timer: null
  };
  room.phase = 'enojes_playing';
  scheduleEnojes(room);
  broadcastRoom(room);
  return true;
}

/** Computer seats, people who left and phones that dropped off are all played by the computer. */
function enojesAuto(room, seatIdx) {
  const seat = room.enojes.game.seats[seatIdx];
  return seat.bot || room.enojes.cover === seatIdx || isAway(room.players.find(p => p.id === seat.id));
}

/** Queues whatever happens next by itself. Safe to call at any time. */
function scheduleEnojes(room) {
  const en = room.enojes;
  if (room.phase !== 'enojes_playing' || en.timer) return;
  // Everyone's phone is off: hold the game until someone is back
  if (!room.players.some(p => p.clients.size > 0)) return;
  const { game } = en;
  const step = ENOJES.autoStep(game, enojesAuto(room, game.turn));
  if (!step) return;
  const { turnSeq } = game;
  en.timer = setTimeout(() => {
    en.timer = null;
    if (rooms.get(room.code) !== room || room.enojes !== en || room.phase !== 'enojes_playing') return;
    if (game.turnSeq === turnSeq) playEnojes(room, step);
    else scheduleEnojes(room);
  }, step.delay * ENOJES_PACE);
}

function playEnojes(room, step) {
  const en = room.enojes;
  const { game } = en;
  const { turn } = game;
  if (!ENOJES.runStep(game, step, crypto.randomInt(1, 7))) return false;
  clearTimeout(en.timer);
  en.timer = null;
  en.turnAt = Date.now();
  if (game.turn !== turn) en.cover = -1;
  if (game.stage === 'over') {
    room.phase = 'enojes_over';
    game.seats.forEach((s, i) => {
      if (!s.bot) recordPlayerStat(s.name, { gamesPlayed: 1, enojesWins: i === game.winner ? 1 : 0 });
    });
  }
  scheduleEnojes(room);
  broadcastRoom(room);
  return true;
}

// ─── Santa-gories Logic ───────────────────────────────────────────────────────
// A seat keeps a player's answers and score, so leaving and coming back loses nothing
const catsSeat = ({ id, name, emoji, color }) => ({
  id, name, emoji, color, score: 0, answers: CATS.cleanAnswers(), done: false, results: [], roundPoints: 0
});

/** Returns false when there aren't two people here to play. */
function startCats(room) {
  if (room.players.filter(p => !isAway(p, 10000)).length < 2) return false;
  room.catsUsed = room.catsUsed || { letters: new Set(), categories: new Set() }; // no repeats from game to game
  room.cats = {
    gameId: crypto.randomBytes(6).toString('hex'),
    round: 0,
    totalRounds: room.settings.catsRounds,
    seats: []
  };
  startCatsRound(room);
  return true;
}

function startCatsRound(room) {
  const ca = room.cats;
  const seconds = room.settings.catsTimer;
  // Anyone who turned up since the last round is dealt in
  for (const p of room.players) {
    if (!isAway(p, 10000) && !ca.seats.some(s => s.id === p.id)) ca.seats.push(catsSeat(p));
  }
  ca.seats.forEach(s => Object.assign(s, { answers: CATS.cleanAnswers(), done: false, results: [], roundPoints: 0 }));
  Object.assign(ca, {
    round: ca.round + 1,
    letter: CATS.drawLetter(room.catsUsed.letters),
    categories: CATS.drawCategories(room.catsUsed.categories),
    startedAt: Date.now(),
    endsAt: seconds > 0 ? Date.now() + CATS.INTRO_MS + seconds * 1000 : null,
    reviewIdx: 0,
    votes: {} // "category-seat" -> Set of player ids who say no
  });
  room.phase = 'cats_writing';
  broadcastRoom(room);
}

/** Ends the writing once nobody is left to wait for. Returns true if it did. */
function advanceCats(room, force = false) {
  const ca = room.cats;
  if (room.phase !== 'cats_writing') return false;
  // Everyone's phone is off: hold the game until someone is back
  if (!room.players.some(p => p.clients.size > 0)) return false;
  const timeUp = ca.endsAt && Date.now() > ca.endsAt + TIMER_GRACE_MS;
  const waiting = ca.seats.some(s => !s.done && !isAway(room.players.find(p => p.id === s.id)));
  if (!force && !timeUp && waiting) return false;
  room.phase = 'cats_review';
  ca.reviewIdx = 0;
  return true;
}

/** One category's answers with who scored, as the votes stand now. */
function catsJudge(room, c) {
  const ca = room.cats;
  const verdicts = CATS.judge(ca.seats.map(s => s.answers[c]), ca.letter);
  return ca.seats.map((s, i) => {
    const others = room.players.filter(p => p.id !== s.id && !isAway(p));
    const votes = others.filter(p => ca.votes[`${c}-${i}`]?.has(p.id)).map(p => p.id);
    const needed = CATS.votesNeeded(others.length);
    return { verdict: verdicts[i] === 'ok' && votes.length >= needed ? 'voted' : verdicts[i], votes, needed };
  });
}

function scoreCatsRound(room) {
  const ca = room.cats;
  ca.categories.forEach((_, c) => catsJudge(room, c).forEach((r, i) => { ca.seats[i].results[c] = r.verdict; }));
  for (const s of ca.seats) {
    s.roundPoints = s.results.filter(r => r === 'ok').length;
    s.score += s.roundPoints;
  }
  if (ca.round < ca.totalRounds) {
    room.phase = 'cats_scores';
    return;
  }
  room.phase = 'cats_over';
  const top = Math.max(...ca.seats.map(s => s.score));
  ca.seats.forEach(s => recordPlayerStat(s.name, { gamesPlayed: 1, catsWins: top > 0 && s.score === top ? 1 : 0 }));
}

function catsView(room, playerId) {
  const ca = room.cats;
  const now = Date.now();
  const away = s => !room.players.some(p => p.id === s.id && p.clients.size > 0);
  const view = {
    gameId: ca.gameId,
    round: ca.round,
    totalRounds: ca.totalRounds,
    letter: ca.letter,
    categories: ca.categories,
    mySeat: ca.seats.findIndex(s => s.id === playerId),
    seats: ca.seats.map(s => ({ name: s.name, emoji: s.emoji, color: s.color, score: s.score, done: s.done, away: away(s) }))
  };
  if (room.phase === 'cats_writing') {
    // Other people's answers stay on the server until the writing is over
    Object.assign(view, {
      introMs: Math.max(0, ca.startedAt + CATS.INTRO_MS - now),
      remainingMs: ca.endsAt ? Math.max(0, ca.endsAt - now) : null,
      skipInMs: Math.max(0, ca.startedAt + CATS.INTRO_MS + SKIP_AFTER_MS - now),
      myAnswers: ca.seats[view.mySeat]?.answers || null
    });
  } else if (room.phase === 'cats_review') {
    view.reviewIdx = ca.reviewIdx;
    view.answers = catsJudge(room, ca.reviewIdx).map((r, i) => ({
      text: ca.seats[i].answers[ca.reviewIdx],
      verdict: r.verdict,
      votes: r.votes.length,
      needed: r.needed,
      myVote: r.votes.includes(playerId)
    }));
  } else {
    view.seats.forEach((s, i) => { s.roundPoints = ca.seats[i].roundPoints; });
    view.myResults = ca.seats[view.mySeat]
      ? ca.categories.map((_, c) => ({ text: ca.seats[view.mySeat].answers[c], verdict: ca.seats[view.mySeat].results[c] }))
      : [];
  }
  return view;
}

// ─── Nog-gle Logic ────────────────────────────────────────────────────────────
const GRID_MISSED = 8; // how many good words nobody found are shown after a round

const gridSeat = ({ id, name, emoji, color }) => ({ id, name, emoji, color, score: 0, words: new Set(), done: false, roundPoints: 0 });

/** Returns false when there aren't two people here to play. */
function startGrid(room) {
  if (room.players.filter(p => !isAway(p, 10000)).length < 2) return false;
  room.grid = {
    gameId: crypto.randomBytes(6).toString('hex'),
    round: 0,
    totalRounds: room.settings.gridRounds,
    shared: room.settings.gridShared,
    seats: []
  };
  startGridRound(room);
  return true;
}

function startGridRound(room) {
  const gr = room.grid;
  // Anyone who turned up since the last round is dealt in
  for (const p of room.players) {
    if (!isAway(p, 10000) && !gr.seats.some(s => s.id === p.id)) gr.seats.push(gridSeat(p));
  }
  gr.seats.forEach(s => Object.assign(s, { words: new Set(), done: false, roundPoints: 0 }));
  const { tiles, words, everyday } = gridBoard.deal();
  gr.round += 1;
  const salt = crypto.randomBytes(4).toString('hex');
  gr.board = { tiles, everyday, valid: new Set(words), salt, codes: words.map(w => GRID.code(w, salt)) };
  gr.startedAt = Date.now();
  gr.endsAt = gr.startedAt + GRID.INTRO_MS + room.settings.gridTimer * 1000;
  gr.results = null;
  room.phase = 'grid_playing';
  broadcastRoom(room);
}

/** Ends the round once time is up and every phone has handed its words in. Returns true if it did. */
function advanceGrid(room, force = false) {
  const gr = room.grid;
  if (room.phase !== 'grid_playing') return false;
  // Everyone's phone is off: hold the game until someone is back
  if (!room.players.some(p => p.clients.size > 0)) return false;
  const waiting = gr.seats.some(s => !s.done && room.players.some(p => p.id === s.id && p.clients.size > 0));
  if (!force && (Date.now() < gr.endsAt - 1000 || (waiting && Date.now() < gr.endsAt + TIMER_GRACE_MS))) return false;

  const { points, words } = GRID.score(gr.seats.map(s => [...s.words]), gr.shared);
  gr.seats.forEach((s, i) => { s.roundPoints = points[i]; s.score += points[i]; });
  const found = new Set(words.map(w => w.word));
  gr.results = {
    words,
    missed: gr.board.everyday.filter(w => !found.has(w)).sort((a, b) => b.length - a.length).slice(0, GRID_MISSED)
  };
  room.phase = gr.round < gr.totalRounds ? 'grid_scores' : 'grid_over';
  if (room.phase === 'grid_over') {
    const top = Math.max(...gr.seats.map(s => s.score));
    gr.seats.forEach(s => recordPlayerStat(s.name, { gamesPlayed: 1, gridWins: top > 0 && s.score === top ? 1 : 0 }));
  }
  return true;
}

function gridView(room, playerId) {
  const gr = room.grid;
  const now = Date.now();
  const view = {
    gameId: gr.gameId,
    round: gr.round,
    totalRounds: gr.totalRounds,
    shared: gr.shared,
    tiles: gr.board.tiles,
    mySeat: gr.seats.findIndex(s => s.id === playerId),
    seats: gr.seats.map(s => ({ name: s.name, emoji: s.emoji, color: s.color, score: s.score, roundPoints: s.roundPoints, count: s.words.size }))
  };
  if (room.phase === 'grid_playing') {
    // Other people's words stay on the server until the round is over
    Object.assign(view, {
      introMs: Math.max(0, gr.startedAt + GRID.INTRO_MS - now),
      remainingMs: Math.max(0, gr.endsAt - now),
      salt: gr.board.salt,
      codes: gr.board.codes,
      myWords: [...(gr.seats[view.mySeat]?.words || [])]
    });
  } else {
    view.results = gr.results;
  }
  return view;
}

// ─── Texas Holly'em Logic ──────────────────────────────────────────────────────
const POKER_PACE = Number(process.env.POKER_PACE) || 1; // tests speed the table up

/** Returns false when there aren't enough players, counting computer ones. */
function startPoker(room) {
  const present = room.players.filter(p => !isAway(p, 10000));
  // Nine seats: whoever sat out before goes first
  const people = [...present].sort((a, b) => (a.pokerGames || 0) - (b.pokerGames || 0)).slice(0, POKER.MAX_SEATS);
  const computers = POKER.COMPUTERS.slice(0, Math.min(room.settings.pokerBots, POKER.MAX_SEATS - people.length));
  if (people.length + computers.length < 2) return false;
  people.forEach(p => { p.pokerGames = (p.pokerGames || 0) + 1; });
  const seats = [
    ...room.players.filter(p => people.includes(p)).map(({ id, name, emoji, color }) => ({ id, name, emoji, color, bot: false })),
    ...computers
  ];
  clearTimeout(room.poker?.timer);
  room.poker = {
    gameId: crypto.randomBytes(6).toString('hex'),
    game: POKER.newGame(seats, { every: room.settings.pokerEvery, first: crypto.randomInt(seats.length) }, crypto.randomInt),
    turnAt: Date.now(),
    cover: -1, // the turn (game.seq) the others asked to skip
    timer: null
  };
  room.phase = 'poker_playing';
  schedulePoker(room);
  broadcastRoom(room);
  return true;
}

/** The computer plays for people who left. A phone that dropped off only checks or folds, so nobody else bets its chips. */
function pokerMode(room, seatIdx) {
  const po = room.poker;
  const seat = po.game.seats[seatIdx];
  const member = seat && !seat.bot && room.players.find(p => p.id === seat.id);
  if (!member) return 'computer';
  return isAway(member) || (po.cover === po.game.seq && seatIdx === po.game.turn) ? 'idle' : '';
}

/** Queues whatever happens next by itself. Safe to call at any time. */
function schedulePoker(room) {
  const po = room.poker;
  if (room.phase !== 'poker_playing' || po.timer) return;
  // Everyone's phone is off: hold the game until someone is back
  if (!room.players.some(p => p.clients.size > 0)) return;
  const { game } = po;
  const { seq } = game;
  const delay = POKER.autoDelay(game, game.stage === 'bet' ? pokerMode(room, game.turn) : '');
  if (delay === null) return;
  po.nextAt = Date.now() + delay * POKER_PACE;
  po.timer = setTimeout(() => {
    po.timer = null;
    if (rooms.get(room.code) !== room || room.poker !== po || room.phase !== 'poker_playing') return;
    if (game.seq === seq && room.players.some(p => p.clients.size > 0)) stepPoker(room);
    else schedulePoker(room);
  }, delay * POKER_PACE);
}

function stepPoker(room) {
  const { game } = room.poker;
  // Once only computers have chips, there is nothing left to watch
  const finish = !game.seats.some(s => s.chips > 0 && !s.bot && room.players.some(p => p.id === s.id));
  if (POKER.autoStep(game, game.stage === 'bet' ? pokerMode(room, game.turn) : '', crypto.randomInt, finish)) pokerMoved(room);
  else schedulePoker(room); // they came back just in time, so it's theirs to play
}

function pokerMoved(room) {
  const po = room.poker;
  clearTimeout(po.timer);
  po.timer = null;
  po.turnAt = Date.now();
  if (po.game.stage === 'over') {
    room.phase = 'poker_over';
    po.game.seats.forEach((s, i) => {
      if (!s.bot) recordPlayerStat(s.name, { gamesPlayed: 1, pokerWins: i === po.game.winner ? 1 : 0 });
    });
  }
  schedulePoker(room);
  broadcastRoom(room);
}

function pokerView(room, playerId) {
  const po = room.poker;
  const mySeat = po.game.seats.findIndex(s => s.id === playerId);
  return {
    gameId: po.gameId,
    game: POKER.view(po.game, mySeat),
    mySeat,
    modes: po.game.seats.map((_, i) => pokerMode(room, i)),
    skipInMs: Math.max(0, po.turnAt + SKIP_AFTER_MS - Date.now())
  };
}

/** Hands the host's buttons to someone who is here; the room's owner gets them back on return. */
function ensureHost(room) {
  const present = room.players.find(p => p.clients.size > 0);
  const host = room.players.find(p => p.id === room.hostId);
  if (host && (room.settings.game === 'elfle' || !isAway(host))) return false;
  const next = present || (host ? null : room.players[0]);
  if (!next || next.id === room.hostId) return false;
  room.hostId = next.id;
  if (!host) room.ownerId = next.id;
  broadcastEvent(room, 'toast', { text: `${next.name} is the host now.`, tone: 'success' });
  return true;
}

function leaveRoom(room, player) {
  if (room.phase.startsWith('elfle_')) {
    // Race standings still list them; they drop off the roster back in the lobby
    player.left = true;
    return;
  }
  room.players = room.players.filter(p => p !== player);
  for (const res of player.clients) res.end();
  if (room.players.length === 0) { rooms.delete(room.code); return; }
  ensureHost(room);
  if (room.phase === 'draw_playing') advanceDraw(room);
  advanceCats(room);
  advanceGrid(room);
  scheduleEnojes(room);
  if (room.poker) schedulePoker(room);
  broadcastRoom(room);
}

setInterval(() => {
  for (const room of rooms.values()) {
    const hostChanged = ensureHost(room);
    const moved = (room.phase === 'draw_playing' && advanceDraw(room)) || advanceCats(room) || advanceGrid(room);
    scheduleEnojes(room); // picks up seats whose phone has now been gone too long
    if (room.poker) schedulePoker(room);
    if (hostChanged || moved) broadcastRoom(room);
  }
}, 2000);

// ─── HTTP Helpers ─────────────────────────────────────────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.webmanifest': 'application/manifest+json'
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req, maxBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let bytes = 0;
    req.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function getLocalIpAddresses() {
  const os = require('os');
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

// ─── HTTP Server ──────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    // ── Portal Data API ──
    if (pathname === '/api/portal' && req.method === 'GET') {
      const dateStr = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);
      const daily = getDailyWord(dateStr, store.familyWords);
      const leaderboard = Object.values(store.leaderboard)
        .sort((a, b) => (b.elfleWins * 100 + b.telestrationsAwards * 100 + (b.enojesWins || 0) * 100 + (b.catsWins || 0) * 100 + (b.gridWins || 0) * 100 + b.dailySolved * 40 + (b.elflePoints || 0)) - (a.elfleWins * 100 + a.telestrationsAwards * 100 + (a.enojesWins || 0) * 100 + (a.catsWins || 0) * 100 + (a.gridWins || 0) * 100 + a.dailySolved * 40 + (a.elflePoints || 0)));
      return sendJson(res, 200, {
        familyWords: store.familyWords,
        familyPrompts: store.familyPrompts,
        leaderboard,
        gallery: store.gallery,
        activeRoomsCount: rooms.size,
        dailyMeta: { date: daily.date, dayNum: daily.dayNum, totalCompletions: (store.dailyCompletions[daily.date] || []).length },
        dailySolvers: store.dailyCompletions[daily.date] || [],
        lanUrls: getLocalIpAddresses().map(ip => `http://${ip}:${PORT}`)
      });
    }

    if (pathname === '/api/daily' && req.method === 'GET') {
      const dateStr = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);
      const daily = getDailyWord(dateStr, store.familyWords);
      return sendJson(res, 200, {
        ...daily,
        solvers: store.dailyCompletions[daily.date] || []
      });
    }

    if (pathname === '/api/daily/complete' && req.method === 'POST') {
      const body = await readBody(req);
      const name = String(body.name || 'Family Player').trim().slice(0, 20);
      const dateStr = String(body.date || new Date().toISOString().slice(0, 10));
      const guesses = Number(body.guesses) || 0;
      const solved = !!body.solved;
      store.dailyCompletions[dateStr] = store.dailyCompletions[dateStr] || [];
      const existing = store.dailyCompletions[dateStr].find(e => e.name.toLowerCase() === name.toLowerCase());
      if (!existing) {
        store.dailyCompletions[dateStr].push({ name, solved, guesses, grid: String(body.grid || '').slice(0, 200), at: Date.now() });
        recordPlayerStat(name, { dailyDate: dateStr, dailySolved: solved ? 1 : 0, gamesPlayed: 1 });
      }
      return sendJson(res, 200, { ok: true, solvers: store.dailyCompletions[dateStr] });
    }

    if (pathname === '/api/words' && req.method === 'POST') {
      const body = await readBody(req);
      if (body.type === 'word') {
        const clean = String(body.value || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
        if (clean.length !== 5) return sendJson(res, 400, { error: 'Elf-le words must be exactly 5 letters (A–Z).' });
        if (!store.familyWords.includes(clean)) {
          store.familyWords.unshift(clean);
          saveStore();
        }
      } else if (body.type === 'prompt') {
        const clean = String(body.value || '').trim().slice(0, 90);
        if (clean.length < 3) return sendJson(res, 400, { error: 'Prompt must be at least 3 characters.' });
        if (!store.familyPrompts.includes(clean)) {
          store.familyPrompts.unshift(clean);
          saveStore();
        }
      } else {
        return sendJson(res, 400, { error: 'Unknown type' });
      }
      return sendJson(res, 200, { familyWords: store.familyWords, familyPrompts: store.familyPrompts });
    }

    if (pathname === '/api/words' && req.method === 'DELETE') {
      const body = await readBody(req);
      if (body.type === 'word') {
        store.familyWords = store.familyWords.filter(w => w !== body.value);
      } else if (body.type === 'prompt') {
        store.familyPrompts = store.familyPrompts.filter(p => p !== body.value);
      }
      saveStore();
      return sendJson(res, 200, { familyWords: store.familyWords, familyPrompts: store.familyPrompts });
    }

    if (pathname === '/api/gallery' && req.method === 'POST') {
      const body = await readBody(req);
      const id = crypto.randomBytes(6).toString('hex');
      const item = {
        id,
        title: String(body.title || 'Holiday Masterpiece').slice(0, 90),
        ownerName: String(body.ownerName || 'Family').slice(0, 20),
        entries: (Array.isArray(body.entries) ? body.entries.slice(0, 10) : []).map(e => ({
          type: ['prompt', 'draw', 'caption'].includes(e?.type) ? e.type : 'caption',
          content: e?.type === 'draw' ? cleanDrawing(e.content) : String(e?.content || '').slice(0, 120),
          skipped: !!e?.skipped,
          authorName: String(e?.authorName || 'Player').slice(0, 20)
        })),
        savedAt: Date.now()
      };
      store.gallery.unshift(item);
      if (store.gallery.length > 18) store.gallery = store.gallery.slice(0, 18);
      saveStore();
      return sendJson(res, 200, { ok: true, item });
    }

    if (pathname.startsWith('/api/gallery/') && req.method === 'DELETE') {
      const id = pathname.split('/').pop();
      store.gallery = store.gallery.filter(g => g.id !== id);
      saveStore();
      return sendJson(res, 200, { ok: true });
    }

    // A board for a solo round. The phone scores it by itself.
    if (pathname === '/api/grid/board' && req.method === 'GET') {
      return sendJson(res, 200, gridBoard.deal());
    }

    // ── Multiplayer Room API ──
    if (pathname === '/api/rooms' && req.method === 'POST') {
      const body = await readBody(req);
      const name = String(body.name || 'Host').trim().slice(0, 20) || 'Host';
      const color = String(body.color || '#1E4D3B').slice(0, 16);
      const emoji = String(body.emoji || '🎄').slice(0, 4);
      const game = GAMES.includes(body.game) ? body.game : 'elfle';
      const code = generateRoomCode();
      const playerId = crypto.randomBytes(8).toString('hex');

      const room = {
        code,
        hostId: playerId,
        ownerId: playerId,
        rev: 0,
        phase: 'lobby',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        settings: {
          game,
          elfleRounds: 3,
          snowballs: true,
          drawTimer: 60,
          enojesPieces: 2,
          enojesExit: 6,
          enojesBots: 0,
          catsRounds: 3,
          catsTimer: 90,
          gridRounds: 3,
          gridTimer: 120,
          gridShared: true,
          pokerEvery: 8,
          pokerBots: 0
        },
        players: [{ id: playerId, name, color, emoji, score: 0, clients: new Set(), disconnectedAt: Date.now() }],
        elfle: null,
        draw: null,
        enojes: null,
        cats: null,
        grid: null,
        poker: null
      };
      rooms.set(code, room);
      return sendJson(res, 201, { code, playerId, state: sanitizeRoomForPlayer(room, playerId) });
    }

    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4})(?:\/(.+))?$/);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      const action = roomMatch[2] || '';
      const room = rooms.get(code);

      if (!room) return sendJson(res, 404, { error: `Room "${code}" not found. Double-check the 4-letter code!` });

      // SSE Stream
      if (action === 'stream' && req.method === 'GET') {
        const playerId = url.searchParams.get('playerId');
        const player = room.players.find(p => p.id === playerId);
        if (!player) return sendJson(res, 404, { error: 'Player not in room' });

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no'
        });
        player.clients.add(res);
        if (room.ownerId === playerId) room.hostId = playerId;
        res.write(`event: state\ndata: ${JSON.stringify(sanitizeRoomForPlayer(room, playerId))}\n\n`);
        scheduleEnojes(room);
        if (room.poker) schedulePoker(room);
        broadcastRoom(room);

        req.on('close', () => {
          player.clients.delete(res);
          if (player.clients.size === 0) player.disconnectedAt = Date.now();
          broadcastRoom(room);
        });
        return;
      }

      if (action.startsWith('drawing/') && req.method === 'GET') {
        const [gameId, c, step] = action.slice(8).split('-');
        const entry = room.draw && room.draw.gameId === gameId ? room.draw.chains[Number(c)]?.entries[Number(step)] : null;
        const [, mime, data] = (entry?.type === 'draw' && entry.content.match(/^data:(image\/\w+);base64,(.+)$/)) || [];
        if (!data) return sendJson(res, 404, { error: 'Drawing not found.' });
        res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'private, max-age=86400, immutable' });
        return res.end(Buffer.from(data, 'base64'));
      }

      if (action === '' && req.method === 'GET') {
        const playerId = url.searchParams.get('playerId') || '';
        return sendJson(res, 200, { state: sanitizeRoomForPlayer(room, playerId) });
      }

      const body = req.method === 'POST' ? await readBody(req) : {};

      if (action === 'join' && req.method === 'POST') {
        const name = String(body.name || 'Guest').trim().slice(0, 20) || 'Guest';
        // A seat remembered from an earlier tab is only reused if that tab is gone
        const existingById = room.players.find(p => p.id === body.playerId)
          || room.players.find(p => p.id === body.lastPlayerId && p.clients.size === 0);
        if (existingById) {
          existingById.name = name;
          existingById.left = false;
          if (body.color) existingById.color = String(body.color).slice(0, 16);
          if (body.emoji) existingById.emoji = String(body.emoji).slice(0, 4);
          broadcastRoom(room);
          return sendJson(res, 200, { code, playerId: existingById.id, state: sanitizeRoomForPlayer(room, existingById.id) });
        }
        if (room.players.length >= 16) return sendJson(res, 400, { error: 'Room is full (16 max).' });
        // Latecomers can watch a drawing or board game and play the next one; Santa-gories and Nog-gle deal them in
        if (room.phase.startsWith('elfle_')) {
          return sendJson(res, 400, { error: 'A game is already in progress in this room. Join between rounds!' });
        }
        const playerId = crypto.randomBytes(8).toString('hex');
        room.players.push({
          id: playerId,
          name,
          color: String(body.color || '#B83B3A').slice(0, 16),
          emoji: String(body.emoji || '🎁').slice(0, 4),
          score: 0,
          clients: new Set(),
          disconnectedAt: Date.now()
        });
        // Left a running No Te Enojes game and came back: take the old seat over from the computer
        const oldSeat = room.phase === 'enojes_playing' && room.enojes.game.seats.find(s =>
          !s.bot && s.name === name && !room.players.some(p => p.id === s.id));
        if (oldSeat) oldSeat.id = playerId;
        const oldChair = room.phase === 'poker_playing' && room.poker.game.seats.find(s =>
          !s.bot && s.name === name && !room.players.some(p => p.id === s.id));
        if (oldChair) oldChair.id = playerId;
        if (room.phase.startsWith('cats_')) {
          const { seats } = room.cats;
          const mine = seats.find(s => s.name === name && !room.players.some(p => p.id === s.id));
          if (mine) mine.id = playerId;
          else if (room.phase === 'cats_writing') seats.push(catsSeat(room.players[room.players.length - 1]));
        }
        if (room.phase.startsWith('grid_')) {
          const { seats } = room.grid;
          const mine = seats.find(s => s.name === name && !room.players.some(p => p.id === s.id));
          if (mine) mine.id = playerId;
          else if (room.phase === 'grid_playing') seats.push(gridSeat(room.players[room.players.length - 1]));
        }
        broadcastRoom(room);
        return sendJson(res, 200, { code, playerId, state: sanitizeRoomForPlayer(room, playerId) });
      }

      const player = room.players.find(p => p.id === body.playerId);
      if (!player) return sendJson(res, 403, { error: 'Not a member of this room.' });
      const isHost = room.hostId === player.id;

      if (action === 'leave' && req.method === 'POST') {
        leaveRoom(room, player);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'settings' && req.method === 'POST') {
        if (!isHost) return sendJson(res, 403, { error: 'Only host can change settings.' });
        if (GAMES.includes(body.game)) room.settings.game = body.game;
        if (body.elfleRounds !== undefined) room.settings.elfleRounds = Math.min(Math.max(Number(body.elfleRounds) || 3, 1), 7);
        if (body.snowballs !== undefined) room.settings.snowballs = !!body.snowballs;
        if (body.drawTimer !== undefined) room.settings.drawTimer = Math.max(0, Math.min(Number(body.drawTimer) || 0, 180));
        if (body.enojesPieces !== undefined) room.settings.enojesPieces = Number(body.enojesPieces) === 4 ? 4 : 2;
        if (body.enojesExit !== undefined) room.settings.enojesExit = Number(body.enojesExit) === 5 ? 5 : 6;
        if (body.enojesBots !== undefined) room.settings.enojesBots = Math.max(0, Math.min(Math.floor(Number(body.enojesBots)) || 0, ENOJES.MAX_SEATS - 1));
        if (body.catsRounds !== undefined) room.settings.catsRounds = [1, 3, 5].includes(Number(body.catsRounds)) ? Number(body.catsRounds) : 3;
        if (body.catsTimer !== undefined) room.settings.catsTimer = [0, 60, 90, 120].includes(Number(body.catsTimer)) ? Number(body.catsTimer) : 90;
        if (body.gridRounds !== undefined) room.settings.gridRounds = [1, 3, 5].includes(Number(body.gridRounds)) ? Number(body.gridRounds) : 3;
        if (body.gridTimer !== undefined) room.settings.gridTimer = [60, 120, 180].includes(Number(body.gridTimer)) ? Number(body.gridTimer) : 120;
        if (body.gridShared !== undefined) room.settings.gridShared = !!body.gridShared;
        if (body.pokerEvery !== undefined) room.settings.pokerEvery = [0, 4, 8].includes(Number(body.pokerEvery)) ? Number(body.pokerEvery) : 8;
        if (body.pokerBots !== undefined) room.settings.pokerBots = Math.max(0, Math.min(Math.floor(Number(body.pokerBots)) || 0, POKER.COMPUTERS.length));
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'start' && req.method === 'POST') {
        if (!isHost) return sendJson(res, 403, { error: 'Only host can start the game.' });
        if (room.settings.game === 'telestrations') {
          if (!startTelestrations(room)) return sendJson(res, 400, { error: 'You need one more player. Send the invite, or try it solo from the home page!' });
        } else if (room.settings.game === 'enojes') {
          if (room.phase === 'enojes_playing') return sendJson(res, 200, { ok: true }); // double tap
          if (!startEnojes(room)) return sendJson(res, 400, { error: 'You need one more player. Send the invite, or add a computer player!' });
        } else if (room.settings.game === 'cats') {
          if (['cats_writing', 'cats_review', 'cats_scores'].includes(room.phase)) return sendJson(res, 200, { ok: true }); // double tap
          if (!startCats(room)) return sendJson(res, 400, { error: 'You need one more player. Send the invite, or try it solo from the home page!' });
        } else if (room.settings.game === 'grid') {
          if (['grid_playing', 'grid_scores'].includes(room.phase)) return sendJson(res, 200, { ok: true }); // double tap
          if (!startGrid(room)) return sendJson(res, 400, { error: 'You need one more player. Send the invite, or try it solo from the home page!' });
        } else if (room.settings.game === 'poker') {
          if (room.phase === 'poker_playing') return sendJson(res, 200, { ok: true }); // double tap
          if (!startPoker(room)) return sendJson(res, 400, { error: 'You need one more player. Send the invite, or add a computer player!' });
        } else {
          startElfleMatch(room);
        }
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'back-to-lobby' && req.method === 'POST') {
        if (!isHost) return sendJson(res, 403, { error: 'Only host can return to lobby.' });
        room.phase = 'lobby';
        room.players = room.players.filter(p => !p.left);
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true });
      }

      // ── Elf-le Actions ──
      if (action === 'elfle/guess' && req.method === 'POST') {
        if (room.phase !== 'elfle_playing' || !room.elfle) return sendJson(res, 400, { error: 'Round not active.' });
        const ps = room.elfle.states[player.id];
        if (!ps || ps.solved || ps.failed) return sendJson(res, 400, { error: 'You already finished this round.' });
        const guess = String(body.guess || '').trim().toUpperCase();
        if (!/^[A-Z]{5}$/.test(guess)) return sendJson(res, 400, { error: 'Enter exactly 5 letters.' });
        if (!DICTIONARY.has(guess) && guess !== room.elfle.targetWord && !store.familyWords.includes(guess)) {
          return sendJson(res, 400, { error: `${guess} is not in the dictionary. Try another word!` });
        }

        const evaluation = evaluateGuess(guess, room.elfle.targetWord);
        ps.guesses.push(guess);
        ps.statuses.push(evaluation);

        if (evaluation.every(s => s === 'correct')) {
          ps.solved = true;
          ps.solveTimeMs = Date.now() - room.elfle.roundStartedAt;
          const finishRank = room.players.filter(p => room.elfle.states[p.id]?.solved).length;
          const speedBonus = Math.max(0, 120 - Math.floor(ps.solveTimeMs / 1000));
          const guessPoints = (7 - ps.guesses.length) * 100;
          const rankBonus = finishRank === 1 ? 100 : finishRank === 2 ? 50 : finishRank === 3 ? 25 : 0;
          ps.roundPoints = guessPoints + speedBonus + rankBonus;
          player.score = (player.score || 0) + ps.roundPoints;
          broadcastEvent(room, 'toast', { text: `${player.emoji} ${player.name} solved it in ${ps.guesses.length}! (+${ps.roundPoints})`, tone: 'success' });
        } else if (ps.guesses.length >= 6) {
          ps.failed = true;
          broadcastEvent(room, 'toast', { text: `${player.emoji} ${player.name} ran out of guesses.`, tone: 'muted' });
        }

        checkElfleRoundComplete(room);
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true, evaluation, solved: ps.solved, failed: ps.failed });
      }

      if (action === 'elfle/snowball' && req.method === 'POST') {
        if (room.phase !== 'elfle_playing' || !room.settings.snowballs || !room.elfle) return sendJson(res, 400, { error: 'Snowballs unavailable.' });
        const ps = room.elfle.states[player.id];
        if (!ps || ps.snowballUsed || ps.guesses.length < 2 || ps.solved || ps.failed) {
          return sendJson(res, 400, { error: 'Make at least 2 guesses first (1 snowball per round).' });
        }
        const targetPlayer = room.players.find(p => p.id === body.targetId && p.id !== player.id);
        if (!targetPlayer) return sendJson(res, 400, { error: 'Pick another player to frost!' });
        const tps = room.elfle.states[targetPlayer.id];
        if (!tps || tps.solved || tps.failed) return sendJson(res, 400, { error: 'That player already finished.' });
        ps.snowballUsed = true;
        tps.frozenUntil = Date.now() + 6000;
        broadcastEvent(room, 'snowball', { fromName: player.name, toId: targetPlayer.id, toName: targetPlayer.name });
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'elfle/next' && req.method === 'POST') {
        if (!isHost || !room.elfle) return sendJson(res, 403, { error: 'Only host can advance.' });
        if (room.phase === 'elfle_playing') {
          // Host forces end of round
          room.phase = 'elfle_round_end';
          broadcastRoom(room);
          return sendJson(res, 200, { ok: true });
        }
        if (room.elfle.round >= room.elfle.totalRounds) {
          room.phase = 'elfle_gameover';
          // Record stats & winner trophy
          const sorted = [...room.players].sort((a, b) => (b.score || 0) - (a.score || 0));
          const topScore = sorted[0]?.score || 0;
          sorted.forEach(p => {
            recordPlayerStat(p.name, {
              gamesPlayed: 1,
              elflePoints: p.score || 0,
              elfleWins: (topScore > 0 && p.score === topScore) ? 1 : 0
            });
          });
          broadcastRoom(room);
        } else {
          room.elfle.round += 1;
          startElfleRound(room);
        }
        return sendJson(res, 200, { ok: true });
      }

      // ── Tinsel-strations Actions ──
      if (action === 'draw/submit' && req.method === 'POST') {
        if (room.phase !== 'draw_playing' || !room.draw) return sendJson(res, 400, { error: 'Not currently in a drawing step.' });
        const dr = room.draw;
        const myIdx = dr.order.findIndex(p => p.id === player.id);
        if (myIdx < 0) return sendJson(res, 400, { error: 'You’re in the next round. Sit back and enjoy this one!' });
        // The game may have moved on while this was being sent; never file it under the wrong step
        if (body.step !== undefined && body.step !== dr.step) {
          return sendJson(res, 200, { ok: true, late: true, state: sanitizeRoomForPlayer(room, player.id) });
        }
        const type = drawStepType(dr.step);
        let content = type === 'draw' ? cleanDrawing(body.content) : String(body.content || '').trim().slice(0, 120);
        if (body.draft) {
          // Saves can overtake each other on a slow connection; keep the newest
          const savedAt = Number(body.savedAt) || 0;
          if (type === 'draw' && savedAt >= (dr.drafts[player.id]?.savedAt || 0)) dr.drafts[player.id] = { content, savedAt };
          return sendJson(res, 200, { ok: true });
        }
        // An empty page at time-up (say, after a reload) never replaces a saved sketch
        if (type === 'draw' && !content) content = dr.drafts[player.id]?.content || '';
        dr.chains[drawChainIndex(myIdx, dr.step, dr.order.length)].entries[dr.step] = {
          type,
          content,
          skipped: !content,
          authorId: player.id,
          authorName: player.name,
          authorColor: player.color
        };

        advanceDraw(room);
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true, state: sanitizeRoomForPlayer(room, player.id) });
      }

      if (action === 'draw/force-next' && req.method === 'POST') {
        if (room.phase !== 'draw_playing' || !room.draw || body.step !== room.draw.step) return sendJson(res, 200, { ok: true });
        if (!isHost && Date.now() - room.draw.stepStartedAt < SKIP_AFTER_MS) return sendJson(res, 403, { error: 'Give them a minute first!' });
        if (advanceDraw(room, true)) broadcastRoom(room);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'draw/reveal' && req.method === 'POST') {
        if (!isHost || room.phase !== 'draw_reveal' || !room.draw) return sendJson(res, 403, { error: 'Only host controls the reveal.' });
        if (body.jumpChain !== undefined) {
          room.draw.revealChainIdx = Math.max(0, Math.min(Number(body.jumpChain), room.draw.chains.length - 1));
          room.draw.revealStepIdx = 0;
        } else {
          const curChain = room.draw.chains[room.draw.revealChainIdx];
          if (room.draw.revealStepIdx + 1 < curChain.entries.length) {
            room.draw.revealStepIdx += 1;
          } else if (room.draw.revealChainIdx + 1 < room.draw.chains.length) {
            room.draw.revealChainIdx += 1;
            room.draw.revealStepIdx = 0;
          }
        }
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'draw/react' && req.method === 'POST') {
        const emoji = String(body.emoji || '😂').slice(0, 4);
        broadcastEvent(room, 'reaction', { emoji, fromName: player.name });
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'draw/vote' && req.method === 'POST') {
        if (room.phase !== 'draw_reveal' || !room.draw) return sendJson(res, 400, { error: 'Not in reveal phase.' });
        const chainIdx = Number(body.chainIdx);
        if (isNaN(chainIdx) || !room.draw.chains[chainIdx]) return sendJson(res, 400, { error: 'Invalid chain.' });
        const prevVote = room.draw.votes[player.id];
        room.draw.votes[player.id] = chainIdx;
        if (prevVote === undefined) {
          const owner = room.draw.chains[chainIdx].ownerName;
          recordPlayerStat(owner, { telestrationsAwards: 1 });
        }
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'draw/save-chain' && req.method === 'POST') {
        if (!room.draw) return sendJson(res, 400, { error: 'No chains.' });
        const chainIdx = Number(body.chainIdx);
        const chain = room.draw.chains[chainIdx];
        if (!chain || chain.savedToGallery) return sendJson(res, 200, { ok: true, already: true });
        chain.savedToGallery = true;
        store.gallery.unshift({
          id: crypto.randomBytes(6).toString('hex'),
          title: chain.entries[0]?.content || 'Holiday Masterpiece',
          ownerName: chain.ownerName,
          entries: chain.entries,
          savedAt: Date.now()
        });
        if (store.gallery.length > 18) store.gallery = store.gallery.slice(0, 18);
        saveStore();
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true });
      }

      // ── No Te Enojes Actions ──
      if (action === 'enojes/play' && req.method === 'POST') {
        const game = room.enojes?.game;
        // turnSeq drops double taps and taps the computer beat to it
        if (room.phase === 'enojes_playing' && body.turnSeq === game.turnSeq) {
          if (game.seats[game.turn].id !== player.id) return sendJson(res, 403, { error: 'It’s not your turn yet.' });
          playEnojes(room, game.stage === 'roll' ? { type: 'roll' } : { type: 'move', token: Number(body.token) });
        }
        return sendJson(res, 200, { ok: true, state: sanitizeRoomForPlayer(room, player.id) });
      }

      if (action === 'enojes/skip' && req.method === 'POST') {
        const en = room.enojes;
        if (room.phase === 'enojes_playing' && body.turnSeq === en.game.turnSeq) {
          if (Date.now() - en.turnAt < SKIP_AFTER_MS) return sendJson(res, 403, { error: 'Give them a minute first!' });
          en.cover = en.game.turn;
          scheduleEnojes(room);
          broadcastRoom(room);
        }
        return sendJson(res, 200, { ok: true });
      }

      // ── Santa-gories Actions ──
      if (action.startsWith('cats/') && req.method === 'POST') {
        const ca = room.cats;
        const reply = () => sendJson(res, 200, { ok: true, state: sanitizeRoomForPlayer(room, player.id) });
        // Late or doubled taps from a screen the game has already left
        if (!ca || !room.phase.startsWith('cats_') || body.gameId !== ca.gameId || body.round !== ca.round) return reply();

        if (action === 'cats/answers') {
          const seat = ca.seats.find(s => s.id === player.id);
          if (room.phase !== 'cats_writing' || !seat) return reply();
          const saving = body.done === undefined; // saved while typing; may arrive after "I'm done"
          if (saving && seat.done) return reply();
          seat.answers = CATS.cleanAnswers(body.answers);
          if (!saving && !!body.done !== seat.done) {
            seat.done = !!body.done;
            advanceCats(room);
            broadcastRoom(room);
          }
          return reply();
        }

        if (action === 'cats/finish') {
          if (room.phase !== 'cats_writing') return reply();
          if (!isHost && Date.now() - ca.startedAt < CATS.INTRO_MS + SKIP_AFTER_MS) return sendJson(res, 403, { error: 'Give them a minute first!' });
          if (advanceCats(room, true)) broadcastRoom(room);
          return reply();
        }

        if (action === 'cats/vote') {
          const c = Number(body.category);
          const seatIdx = Number(body.seat);
          if (room.phase !== 'cats_review' || c !== ca.reviewIdx || !ca.seats[seatIdx]) return reply();
          if (ca.seats[seatIdx].id === player.id) return sendJson(res, 400, { error: 'You can’t vote on your own answer.' });
          const voteKey = `${c}-${seatIdx}`;
          ca.votes[voteKey] = ca.votes[voteKey] || new Set();
          if (body.no) ca.votes[voteKey].add(player.id);
          else ca.votes[voteKey].delete(player.id);
          broadcastRoom(room);
          return reply();
        }

        if (action === 'cats/review') {
          if (!isHost) return sendJson(res, 403, { error: 'Only the host moves on.' });
          if (room.phase !== 'cats_review' || body.from !== ca.reviewIdx) return reply();
          if (body.back) ca.reviewIdx = Math.max(0, ca.reviewIdx - 1);
          else if (ca.reviewIdx + 1 < ca.categories.length) ca.reviewIdx += 1;
          else scoreCatsRound(room);
          broadcastRoom(room);
          return reply();
        }

        if (action === 'cats/next-round') {
          if (!isHost) return sendJson(res, 403, { error: 'Only the host starts the next round.' });
          if (room.phase === 'cats_scores') startCatsRound(room);
          return reply();
        }
      }

      // ── Nog-gle Actions ──
      if (action.startsWith('grid/') && req.method === 'POST') {
        const gr = room.grid;
        const reply = () => sendJson(res, 200, { ok: true, state: sanitizeRoomForPlayer(room, player.id) });
        // Late or doubled taps from a screen the game has already left
        if (!gr || !room.phase.startsWith('grid_') || body.gameId !== gr.gameId || body.round !== gr.round) return reply();

        if (action === 'grid/words') {
          const seatIdx = gr.seats.findIndex(s => s.id === player.id);
          const seat = gr.seats[seatIdx];
          if (room.phase !== 'grid_playing' || !seat) return reply();
          // Phones send everything they have each time, so a lost message costs nothing
          const before = seat.words.size;
          for (const w of Array.isArray(body.words) ? body.words.slice(0, 1000) : []) {
            if (gr.board.valid.has(w)) seat.words.add(w);
          }
          const timeUp = Date.now() >= gr.endsAt - 1000; // a phone's clock may run a touch ahead
          if (body.done && timeUp && !seat.done) {
            seat.done = true;
            if (advanceGrid(room)) broadcastRoom(room);
          }
          if (room.phase === 'grid_playing' && seat.words.size !== before) {
            broadcastEvent(room, 'grid-count', { gameId: gr.gameId, round: gr.round, seat: seatIdx, count: seat.words.size });
          }
          return body.done ? reply() : sendJson(res, 200, { ok: true });
        }

        if (action === 'grid/finish') {
          if (!isHost) return sendJson(res, 403, { error: 'Only the host can stop the round.' });
          if (advanceGrid(room, true)) broadcastRoom(room);
          return reply();
        }

        if (action === 'grid/next-round') {
          if (!isHost) return sendJson(res, 403, { error: 'Only the host starts the next round.' });
          if (room.phase === 'grid_scores') startGridRound(room);
          return reply();
        }
      }

      // ── Texas Holly'em Actions ──
      if (action.startsWith('poker/') && req.method === 'POST') {
        const po = room.poker;
        const reply = () => sendJson(res, 200, { ok: true, state: sanitizeRoomForPlayer(room, player.id) });
        if (room.phase !== 'poker_playing' || body.gameId !== po.gameId) return reply();
        const { game } = po;

        if (action === 'poker/end') {
          if (!isHost) return sendJson(res, 403, { error: 'Only the host can end the game.' });
          game.ending = true;
          broadcastRoom(room);
          return reply();
        }
        // seq drops late and doubled taps
        if (body.seq !== game.seq) return reply();

        if (action === 'poker/act') {
          if (game.stage !== 'bet') return reply();
          if (game.seats[game.turn].id !== player.id) return sendJson(res, 403, { error: 'It’s not your turn yet.' });
          if (!POKER.act(game, body.type, body.to)) return sendJson(res, 400, { error: 'You can’t do that right now.' });
          pokerMoved(room);
          return reply();
        }

        if (action === 'poker/skip') {
          if (game.stage !== 'bet') return reply();
          if (Date.now() - po.turnAt < SKIP_AFTER_MS) return sendJson(res, 403, { error: 'Give them a minute first!' });
          po.cover = game.seq;
          schedulePoker(room);
          return reply();
        }

        if (action === 'poker/show') {
          if (POKER.show(game, game.seats.findIndex(s => s.id === player.id))) broadcastRoom(room);
          return reply();
        }

        if (action === 'poker/next') {
          if (!isHost) return sendJson(res, 403, { error: 'Only the host can deal early.' });
          if (game.stage === 'result') stepPoker(room);
          return reply();
        }
      }

      return sendJson(res, 404, { error: 'Unknown room endpoint.' });
    }

    // ── Static Files ──
    let safePath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
    safePath = path.normalize(safePath).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(PUBLIC_DIR, safePath);
    if (!filePath.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: 'Forbidden' });
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache' : 'public, max-age=86400'
    };
    if (ext === '.mp3') {
      // iPhones only play audio from servers that can send it in pieces
      const { size } = fs.statSync(filePath);
      headers['Accept-Ranges'] = 'bytes';
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (m && (m[1] || m[2])) {
        const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
        const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
        if (start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${size}` });
          return res.end();
        }
        res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
        return fs.createReadStream(filePath, { start, end }).pipe(res);
      }
      headers['Content-Length'] = size;
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLocalIpAddresses();
  console.log(`\n🎄 Hearth & Word Family Portal running!`);
  console.log(`   Local:   http://localhost:${PORT}`);
  ips.forEach(ip => console.log(`   Wi-Fi:   http://${ip}:${PORT}  (share with family!)`));
  console.log('');
});
