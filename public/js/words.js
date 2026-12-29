/**
 * Curated holiday & cozy word banks shared across server and browser.
 * Keeping every secret Elf-le word strictly 5 uppercase A-Z letters.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.HW_WORDS = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const ELFLE_WORDS = [
    'ANGEL', 'APPLE', 'BAKER', 'BELLS', 'BERRY', 'BLAZE', 'BOUGH', 'BRAID',
    'BREAD', 'BRISK', 'CABIN', 'CANDY', 'CAROL', 'CEDAR', 'CHAIR', 'CHEER',
    'CHILL', 'CHIME', 'CHOCO', 'CIDER', 'CINCH', 'CLAUS', 'CLOVE', 'COAST',
    'COCOA', 'COZY',  'CRACK', 'CRAFT', 'CREAM', 'CRISP', 'CROWN', 'CUPID',
    'DAISY', 'DANCE', 'DATES', 'DECOR', 'DOUGH', 'DRESS', 'DRIFT', 'DRINK',
    'EAGER', 'ELVES', 'EMBER', 'ENJOY', 'EVENS', 'FEAST', 'FIELD', 'FIRES',
    'FIRST', 'FLAKE', 'FLAME', 'FLOUR', 'FLUFF', 'FOGGY', 'FOLKS', 'FORKS',
    'FOUND', 'FRESH', 'FROST', 'FRUIT', 'FUNNY', 'GAMES', 'GHOST', 'GIFTS',
    'GLACE', 'GLASS', 'GLEAM', 'GLIDE', 'GLINT', 'GLOVE', 'GLOWS', 'GNOME',
    'GOODS', 'GRACE', 'GRAND', 'GRAPE', 'GREAT', 'GREEN', 'GREET', 'GRILL',
    'GRINS', 'GROUP', 'GUESS', 'GUEST', 'HAPPY', 'HEARD', 'HEART', 'HEDGE',
    'HELLO', 'HERBS', 'HIKES', 'HOLLY', 'HOMES', 'HONEY', 'HOPES', 'HORSE',
    'HOURS', 'HOUSE', 'HUGGY', 'ICING', 'ICILY', 'IMAGE', 'IVORY', 'JOLLY',
    'JOYED', 'JUMBO', 'KNITS', 'KNOCK', 'KNOTS', 'LAMPS', 'LAUGH', 'LEAVE',
    'LEMON', 'LIGHT', 'LINEN', 'LISTS', 'LIVES', 'LODGE', 'LOGIC', 'LOVED',
    'LUCK',  'MAGIC', 'MAPLE', 'MARCH', 'MELTS', 'MERRY', 'MIDST', 'MINCE',
    'MINTS', 'MIRTH', 'MITTS', 'MOCHA', 'MONEY', 'MONTH', 'MOOSE', 'MUSIC',
    'NAILS', 'NAMES', 'NEIGH', 'NEWLY', 'NIGHT', 'NOBLE', 'NOISE', 'NORTH',
    'NOTES', 'NOVEL', 'NUTTY', 'OASIS', 'OCEAN', 'OFFER', 'OFTEN', 'OLDER',
    'OLIVE', 'ONION', 'OPERA', 'ORBIT', 'ORDER', 'OTTER', 'OUTER', 'OVENS',
    'PAINT', 'PANEL', 'PAPER', 'PARTY', 'PASTA', 'PATCH', 'PEACE', 'PEARL',
    'PECAN', 'PHOTO', 'PIANO', 'PIECE', 'PINES', 'PIZZA', 'PLAID', 'PLATE',
    'PLAYS', 'PLUMS', 'POEMS', 'POLAR', 'PORCH', 'POUND', 'PRANK', 'PRESS',
    'PRIZE', 'PROUD', 'PUNCH', 'QUILT', 'QUIET', 'QUILL', 'QUOTA', 'QUOTE',
    'RADIO', 'RAINY', 'RAISE', 'RANCH', 'REACH', 'READY', 'RELAX', 'RHYME',
    'RIBBY', 'RIDER', 'RINGS', 'RIVER', 'ROAST', 'ROBIN', 'ROCKS', 'ROOMS',
    'ROOST', 'ROSES', 'ROUND', 'ROUTE', 'ROYAL', 'RUGBY', 'RULES', 'SANTA',
    'SAUCE', 'SCALE', 'SCARF', 'SCENT', 'SCENE', 'SCORE', 'SCOUT', 'SEATS',
    'SHADE', 'SHAKE', 'SHALL', 'SHARE', 'SHARP', 'SHAWL', 'SHEEP', 'SHEET',
    'SHELF', 'SHELL', 'SHINE', 'SHIRT', 'SHOCK', 'SHOES', 'SHOPS', 'SHORT',
    'SHOUT', 'SHOWN', 'SIGHT', 'SIGNS', 'SILKY', 'SINGS', 'SISTER','SIXTH',
    'SKATE', 'SKIES', 'SKILL', 'SKIRT', 'SLEEP', 'SLEET', 'SLICE', 'SLIDE',
    'SLOPE', 'SMALL', 'SMART', 'SMILE', 'SMIRK', 'SMOKE', 'SNACK', 'SNAIL',
    'SNOWY', 'SOCKS', 'SOFAS', 'SONGS', 'SOUPS', 'SOUTH', 'SPACE', 'SPARK',
    'SPELL', 'SPICE', 'SPILL', 'SPOON', 'SPORT', 'SPRAY', 'STACK', 'STAGE',
    'STAMP', 'STAND', 'STARS', 'START', 'STATE', 'STAYS', 'STEAM', 'STEED',
    'STEPS', 'STEWS', 'STICK', 'STILL', 'STOCK', 'STOOP', 'STORE', 'STORM',
    'STORY', 'STOVE', 'STRAW', 'STRIP', 'STUCK', 'STUDY', 'STUFF', 'STYLE',
    'SUGAR', 'SUITE', 'SUNNY', 'SUPER', 'SWEAR', 'SWEET', 'SWEPT', 'SWING',
    'SWIRL', 'TABLE', 'TALES', 'TASTE', 'TEACH', 'TEAMS', 'TEARS', 'THANK',
    'THEME', 'THICK', 'THING', 'THINK', 'THREE', 'THROW', 'THUMB', 'THYME',
    'TILES', 'TIMER', 'TIMES', 'TINY',  'TITLE', 'TOAST', 'TODAY', 'TOKEN',
    'TONES', 'TOOLS', 'TOOTH', 'TOPPY', 'TORCH', 'TOTAL', 'TOUCH', 'TOUGH',
    'TOURS', 'TOWEL', 'TOWER', 'TOWNS', 'TRACE', 'TRACK', 'TRADE', 'TRAIL',
    'TRAIN', 'TRAIT', 'TREAS', 'TREAT', 'TREES', 'TRICK', 'TRIED', 'TRIES',
    'TRIMS', 'TRIPS', 'TRULY', 'TRUST', 'TRUTH', 'TUNES', 'TURNS', 'TWICE',
    'TWINS', 'TWIRL', 'TWIST', 'UNCLE', 'UNDER', 'UNION', 'UNITE', 'UNITY',
    'UNTIL', 'UPPER', 'UPSET', 'URBAN', 'USAGE', 'USUAL', 'UTTER', 'VALUE',
    'VAULT', 'VERGE', 'VERSE', 'VIDEO', 'VIGOR', 'VINES', 'VISIT', 'VITAL',
    'VIVID', 'VOCAL', 'VOICE', 'VOTER', 'WAGON', 'WAIST', 'WALKS', 'WALLS',
    'WALTS', 'WALTZ', 'WARMS', 'WATCH', 'WATER', 'WAVES', 'WEARY', 'WEAVE',
    'WEEKLY','WEEKS','WHEEL', 'WHERE', 'WHICH', 'WHILE', 'WHISK', 'WHITE',
    'WHOLE', 'WHOSE', 'WIDER', 'WINDS', 'WINDY', 'WINES', 'WINGS', 'WINKS',
    'WIPED', 'WIRED', 'WISES', 'WISHY', 'WITCH', 'WOMEN', 'WOODS', 'WOODY',
    'WOOLS', 'WORDS', 'WORKS', 'WORLD', 'WORRY', 'WORSE', 'WORST', 'WORTH',
    'WOULD', 'WOUND', 'WRAPS', 'WRIST', 'WRITE', 'WRONG', 'WROTE', 'YARDS',
    'YARNS', 'YEARN', 'YEARS', 'YEAST', 'YIELD', 'YOUNG', 'YOURS', 'YOUTH',
    'YUMMY', 'ZEBRA', 'ZESTY', 'ZONED'
  ].filter(w => /^[A-Z]{5}$/.test(w));

  // Extra festive/core words for Daily rotation (curated high-joy words)
  const DAILY_WORDS = [
    'SNOWY', 'FROST', 'COCOA', 'MERRY', 'HOLLY', 'CAROL', 'FEAST', 'GIFTS',
    'CIDER', 'PLAID', 'SCARF', 'BELLS', 'CANDY', 'CABIN', 'CHEER', 'SPARK',
    'TOAST', 'QUIET', 'HEARD', 'BLAZE', 'SUGAR', 'SWEPT', 'CEDAR', 'CRISP',
    'GLOWS', 'GNOME', 'ICING', 'JOLLY', 'LIGHT', 'MAPLE', 'MINTS', 'MOCHA',
    'MOOSE', 'NORTH', 'PEACE', 'PINES', 'POLAR', 'QUILT', 'ROAST', 'SANTA',
    'SKATE', 'SLOPE', 'SPICE', 'STARS', 'STOCK', 'STORM', 'SWEET', 'SWIRL',
    'TABLE', 'TREES', 'TWIRL', 'UNCLE', 'WALTZ', 'WATCH', 'WOODS', 'WRAPS',
    'YOUNG', 'APPLE', 'BAKER', 'BERRY', 'BOUGH', 'BREAD', 'CHIME', 'CLAUS',
    'CLOVE', 'CROWN', 'DOUGH', 'DRIFT', 'ELVES', 'EMBER', 'FLAKE', 'FLAME',
    'FOLKS', 'GAMES', 'GLEAM', 'GLIDE', 'GLOVE', 'GRAND', 'GREET', 'HEART',
    'HONEY', 'HOUSE', 'KNITS', 'LAUGH', 'LODGE', 'MAGIC', 'MIRTH', 'MUSIC',
    'NIGHT', 'PARTY', 'PECAN', 'PHOTO', 'PIANO', 'PORCH', 'PRANK', 'RIBBY',
    'ROBIN', 'SHARE', 'SHAWL', 'SHINE', 'SLEEP', 'SMILE', 'SNACK', 'SONGS',
    'SPOON', 'STORY', 'STOVE', 'TALES', 'THANK', 'THYME', 'TREAT', 'TUNES'
  ].filter(w => /^[A-Z]{5}$/.test(w));

  const TELESTRATIONS_PROMPTS = [
    'Reindeer stuck in airport security',
    'Santa losing at family Monopoly',
    'Snowman melting in a hot tub',
    'Cat climbing the Christmas tree',
    'Grandma aggressively wrapping a gift',
    'Dog eating the entire gingerbread house',
    'Trying to untangle 100 holiday lights',
    'Elf accidentally delivering coal to Santa',
    'Family photo where nobody looks at the camera',
    'Burnt cookies passed off as crispy',
    'Sledding downhill with way too much confidence',
    'Awkward White Elephant gift reveal',
    'Carrying all the grocery bags in one trip',
    'Hot cocoa mustache emergency',
    'Polar bear ice skating badly',
    'Uncle napping on the couch at 3 PM',
    'Singing karaoke way too seriously',
    'Snowball fight ambush from behind a bush',
    'Wrapping a basketball so nobody guesses it',
    'Yeti shopping for an ugly sweater',
    'Penguin slipping on black ice',
    'Fighting over the last slice of pie',
    'Building IKEA furniture on Christmas Eve',
    'Two cousins arguing over the thermostat',
    'Santa parallel parking the sleigh',
    'Turkey escaping from the kitchen',
    'Opening socks and pretending to be thrilled',
    'Gingerbread man running for his life',
    'Nutcracker doing yoga',
    'Roasting marshmallows a little too close',
    'Getting snowed in with only board games',
    'Moose admiring himself in a frozen lake',
    'Midnight snack raid in fuzzy slippers',
    'New Year’s countdown three minutes late'
  ];

  // Deterministic daily index based on YYYY-MM-DD (UTC or local passed in)
  function getDailyWord(dateStr, extraWords) {
    const str = dateStr || new Date().toISOString().slice(0, 10);
    const pool = DAILY_WORDS.slice();
    if (Array.isArray(extraWords)) {
      extraWords.forEach(w => {
        const clean = String(w || '').trim().toUpperCase();
        if (/^[A-Z]{5}$/.test(clean) && !pool.includes(clean)) pool.push(clean);
      });
    }
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % pool.length;
    const dayNum = Math.floor((new Date(str + 'T00:00:00Z') - new Date('2026-12-01T00:00:00Z')) / 86400000) + 1;
    return { word: pool[idx], date: str, dayNum: Math.max(1, dayNum) };
  }

  /**
   * Standard Wordle two-pass evaluation (handles duplicate letters accurately).
   * Returns array of 5 statuses: 'correct' | 'present' | 'absent'
   */
  function evaluateGuess(guess, target) {
    const g = guess.toUpperCase().split('');
    const t = target.toUpperCase().split('');
    const result = ['absent', 'absent', 'absent', 'absent', 'absent'];
    const remaining = {};

    for (let i = 0; i < 5; i++) {
      if (g[i] === t[i]) {
        result[i] = 'correct';
      } else {
        remaining[t[i]] = (remaining[t[i]] || 0) + 1;
      }
    }
    for (let i = 0; i < 5; i++) {
      if (result[i] === 'correct') continue;
      if (remaining[g[i]] > 0) {
        result[i] = 'present';
        remaining[g[i]]--;
      }
    }
    return result;
  }

  const UNIQUE_WORDS = Array.from(new Set(ELFLE_WORDS));

  return {
    ELFLE_WORDS: UNIQUE_WORDS,
    DAILY_WORDS,
    TELESTRATIONS_PROMPTS,
    getDailyWord,
    evaluateGuess
  };
});
