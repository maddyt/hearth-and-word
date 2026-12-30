/**
 * Nog-gle: deals boards. Server only, so phones never download the big word list.
 */
const fs = require('fs');
const path = require('path');
const RULES = require('./public/js/grid-rules.js');

// Roughly how often letters turn up in short English words, with the awkward ones kept rare
const LETTERS = [...'EEEEEEEEEEEEAAAAAAAAAOOOOOOOIIIIIIIUUUTTTTTTTSSSSSSSRRRRRRRNNNNNNLLLLLLDDDDHHHCCCMMMPPPGGGBBWWFFYYKKV', 'J', 'X', 'Z', 'QU'];
const VOWELS = /[AEIOU]/;
const EVERYDAY = { min: 60, max: 180 }; // everyday words on a good board
const LONG_WORD = 6; // and at least one of them this long

const maskOf = word => {
  let mask = 0;
  for (let i = 0; i < word.length; i++) mask |= 1 << (word.charCodeAt(i) - 65);
  return mask;
};

const DICTIONARY = fs.readFileSync(path.join(__dirname, 'words', 'words.txt'), 'utf8')
  .split(/\r?\n/)
  .map(line => ({ word: line.replace('+', '').trim().toUpperCase(), everyday: line.startsWith('+') }))
  .filter(({ word }) => /^[A-Z]{3,17}$/.test(word))
  .map(entry => ({ ...entry, mask: maskOf(entry.word) }));

/** Every dictionary word on the board, and which of those are everyday ones. */
function solve(tiles) {
  const have = maskOf(tiles.join(''));
  const words = [];
  const everyday = [];
  for (const entry of DICTIONARY) {
    if ((entry.mask & ~have) !== 0 || !RULES.findPath(tiles, entry.word)) continue;
    words.push(entry.word);
    if (entry.everyday) everyday.push(entry.word);
  }
  return { words, everyday };
}

function shake(random) {
  while (true) {
    const tiles = Array.from({ length: RULES.TILES }, () => LETTERS[Math.floor(random() * LETTERS.length)]);
    const vowels = tiles.filter(t => VOWELS.test(t)).length;
    const most = Math.max(...tiles.map(t => tiles.filter(u => u === t).length));
    if (vowels >= 5 && vowels <= 7 && most <= 3) return tiles;
  }
}

/** Shakes until there is a board with plenty to find, for new spellers and word sharks alike. */
function deal(random = Math.random) {
  let best = null;
  for (let i = 0; i < 40; i++) {
    const tiles = shake(random);
    const board = { tiles, ...solve(tiles) };
    const n = board.everyday.length;
    if (n >= EVERYDAY.min && n <= EVERYDAY.max && board.everyday.some(w => w.length >= LONG_WORD)) return board;
    if (!best || n > best.everyday.length) best = board;
  }
  return best;
}

module.exports = { deal, solve };
