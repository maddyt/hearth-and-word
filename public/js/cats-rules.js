/**
 * Santa-gories: letters, categories and scoring, shared by the server (live rooms) and the
 * browser (solo rounds and as-you-type hints).
 *
 * House rules in force:
 *  - An answer must start with the round's letter. A leading "a", "an" or "the" doesn't count.
 *  - Two people with the same answer both get nothing. Capitals, accents, punctuation and
 *    plurals are ignored when comparing.
 *  - The table can vote an answer out: it takes more than half of the other players.
 *  - Everything left standing is worth one point.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HW_CATS_RULES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const LETTERS = 'ABCDEFGHJKLMNOPRSTW'; // no I, Q, U, V, X, Y or Z: too few answers
  const PER_ROUND = 6;
  const MAX_ANSWER = 40;
  const INTRO_MS = 3500; // the letter is shown on its own before the clock starts

  const CATEGORIES = [
    // Holidays
    'Something on a holiday table', 'A gift for a grandparent', 'A terrible gift', 'Something in a stocking',
    'A word in a Christmas song', 'Something you do in winter', 'Something made of snow or ice', 'A holiday decoration',
    'A new name for a reindeer', 'Something Santa needs', 'A holiday movie or show', 'Something that smells like the holidays',
    'A reason to be on the naughty list', 'Something you wear in winter', 'A New Year’s resolution', 'A job for an elf',
    // Food and drink
    'A food', 'A fruit or vegetable', 'A dessert', 'A pizza topping', 'A drink', 'A breakfast food', 'A sandwich filling',
    'Something in the fridge', 'A snack', 'A spice or sauce', 'An ice cream flavor', 'Something you’d find in soup',
    'A food you eat with your hands', 'A restaurant',
    // Places
    'A country', 'A city', 'A place to go on vacation', 'Something at the beach', 'Something in an airport',
    'Something in a school', 'Something in a hospital', 'Something in a park', 'Something in a supermarket',
    'A place you have to be quiet', 'Somewhere you’d hate to get lost', 'A river, lake or mountain', 'Something in a big city',
    'A place to hide',
    // Around the house
    'Something in the kitchen', 'Something in the bathroom', 'Something in the garage', 'Something under the bed',
    'Something in a purse or backpack', 'Something in a junk drawer', 'A piece of clothing', 'Something with buttons',
    'Something you plug in', 'Something you’d find in an attic', 'A tool', 'A piece of furniture',
    // Nature
    'An animal', 'A bird', 'A sea creature', 'An insect or crawly thing', 'A flower or tree', 'An animal in a zoo',
    'Something in the sky', 'A good name for a dog', 'A good name for a cat', 'Something you’d see on a farm',
    // People
    'A first name', 'A job', 'A famous person', 'A singer or band', 'A cartoon character', 'A superhero or villain',
    'A movie star', 'Something Grandma would say', 'A nickname', 'A word that describes someone in this room',
    'Something people collect', 'A person in a story or fairy tale', 'A name for a pirate',
    // Fun and culture
    'A movie', 'A TV show', 'A song', 'A book', 'A sport', 'A board or card game', 'A toy', 'A hobby',
    'A musical instrument', 'A video game', 'Something at a party', 'A dance or dance move', 'Something you’d win',
    // Things
    'Something cold', 'Something hot', 'Something round', 'Something sticky', 'Something loud', 'Something tiny',
    'Something red', 'Something green', 'Something you can’t buy', 'Something that flies', 'Something with wheels',
    'Something that breaks easily', 'Something expensive', 'Something that smells bad', 'Something soft',
    'Something that makes you smile', 'Something with a tail', 'Something older than you', 'Something you throw away',
    'A brand', 'A kind of vehicle', 'Something you’d take camping',
    // Silly
    'An excuse for being late', 'Something you shouldn’t touch', 'Something people are afraid of',
    'Something you’d shout', 'A reason to call in sick', 'Something you do every morning', 'A bad habit',
    'Something you’d never lend', 'A bad name for a baby', 'Something you’d do on a long car ride',
    'Something kids argue about', 'Something that takes forever', 'A bad thing to say on a first date'
  ];

  /** Lower case, no accents or punctuation, and no leading article unless that's all there is. */
  function words(answer) {
    const list = String(answer || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/['’]/g, '')
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
    return list.length > 1 && /^(a|an|the)$/.test(list[0]) ? list.slice(1) : list;
  }

  function fits(answer, letter) {
    const [first] = words(answer);
    return !!first && first[0] === letter.toLowerCase();
  }

  /** What a word could be the plural of, itself included: "berries" gives berries, berrie and berry. */
  function singulars(word) {
    const forms = [word];
    if (word.length > 3 && /[^su]s$/.test(word)) forms.push(word.slice(0, -1));
    if (word.length > 4 && /ies$/.test(word)) forms.push(word.slice(0, -3) + 'y');
    if (/(o|ss|x|z|ch|sh)es$/.test(word)) forms.push(word.slice(0, -2));
    return forms;
  }

  /** Whether two people wrote the same thing, give or take capitals, spacing and plurals. */
  function same(a, b) {
    const [x, y] = [a, b].map(answer => singulars(words(answer).join('')));
    return x[0] !== '' && x.some(form => y.includes(form));
  }

  /**
   * Judges one category. `answers` has one entry per player.
   * Returns 'ok', 'blank', 'letter' (wrong letter) or 'same' (someone else wrote it too).
   */
  function judge(answers, letter) {
    return answers.map((a, i) => {
      if (!String(a || '').trim()) return 'blank';
      if (!fits(a, letter)) return 'letter';
      return answers.some((b, j) => j !== i && same(a, b)) ? 'same' : 'ok';
    });
  }

  /** Votes it takes to throw an answer out, given how many other people are here. */
  function votesNeeded(others) {
    return Math.floor(others / 2) + 1;
  }

  function cleanAnswers(list) {
    return Array.from({ length: PER_ROUND }, (_, i) =>
      String((Array.isArray(list) && list[i]) || '').replace(/\s+/g, ' ').trim().slice(0, MAX_ANSWER));
  }

  /** Draws `count` items not in `used`, which it updates. Starts over once everything has come up. */
  function draw(pool, count, used, random = Math.random) {
    const picked = [];
    while (picked.length < count) {
      let left = pool.filter(x => !used.has(x) && !picked.includes(x));
      if (!left.length) {
        used.clear();
        left = pool.filter(x => !picked.includes(x));
      }
      picked.push(left[Math.floor(random() * left.length)]);
    }
    picked.forEach(x => used.add(x));
    return picked;
  }

  const drawLetter = (used, random) => draw([...LETTERS], 1, used, random)[0];
  const drawCategories = (used, random) => draw(CATEGORIES, PER_ROUND, used, random);

  return { LETTERS, CATEGORIES, PER_ROUND, MAX_ANSWER, INTRO_MS, fits, same, judge, votesNeeded, cleanAnswers, drawLetter, drawCategories };
});
