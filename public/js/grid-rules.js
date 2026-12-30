/**
 * Nog-gle: finding words on the letter grid and scoring them, shared by the server (live
 * rooms) and the browser (instant feedback and solo rounds).
 *
 * House rules in force:
 *  - Words run through touching tiles, corners included, and use each tile once.
 *  - Three letters or more. Plurals and tenses count; names don't.
 *  - Longer words are worth more: 3-4 letters 1, 5 letters 2, 6 letters 3, 7 letters 5, 8+ letters 11.
 *  - Everyone who finds a word scores it, unless the host picks the cutthroat rule, where a word
 *    found by two people scores for nobody.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HW_GRID_RULES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const SIZE = 4;
  const TILES = SIZE * SIZE;
  const MIN_LETTERS = 3;
  const INTRO_MS = 3500; // "get ready" before the letters show and the clock starts

  const touching = (a, b) => a !== b
    && Math.abs(a % SIZE - b % SIZE) <= 1
    && Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE)) <= 1;
  const NEIGHBORS = Array.from({ length: TILES }, (_, a) =>
    Array.from({ length: TILES }, (_, b) => b).filter(b => touching(a, b)));

  /** The tiles that spell `word`, or null. A tile can hold two letters ("QU"). */
  function findPath(tiles, word) {
    const path = [];
    const step = (tile, at) => {
      if (path.includes(tile) || !word.startsWith(tiles[tile], at)) return false;
      path.push(tile);
      const next = at + tiles[tile].length;
      if (next === word.length || NEIGHBORS[tile].some(n => step(n, next))) return true;
      path.pop();
      return false;
    };
    return word && tiles.some((_, i) => step(i, 0)) ? path : null;
  }

  function points(word) {
    const n = word.length;
    return n < MIN_LETTERS ? 0 : n <= 4 ? 1 : n === 5 ? 2 : n === 6 ? 3 : n === 7 ? 5 : 11;
  }

  /**
   * A short code for a word on one board. Phones get these codes instead of the answers, so
   * they can say yes or no at once without the answers being there to read.
   */
  function code(word, salt) {
    let h = 0x811c9dc5;
    for (const ch of `${salt}:${word}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
    return (h >>> 0).toString(36);
  }

  /**
   * Scores a round. `lists` has one array of valid words per player.
   * Returns { points: [per player], words: [{ word, points, seats }] }, best words first.
   */
  function score(lists, sharedScores) {
    const found = new Map();
    lists.forEach((list, seat) => new Set(list).forEach(word => {
      if (!found.has(word)) found.set(word, []);
      found.get(word).push(seat);
    }));
    const totals = lists.map(() => 0);
    const words = [...found].map(([word, seats]) => {
      const worth = seats.length > 1 && !sharedScores ? 0 : points(word);
      seats.forEach(s => { totals[s] += worth; });
      return { word, points: worth, seats };
    }).sort((a, b) => b.word.length - a.word.length || (a.word < b.word ? -1 : 1));
    return { points: totals, words };
  }

  return { SIZE, TILES, MIN_LETTERS, INTRO_MS, NEIGHBORS, touching, findPath, points, code, score };
});
