/**
 * Curated holiday & cozy word banks shared across server and browser.
 * Secret Elf-le words are 5-letter dictionary words in their base form:
 * no plurals, no verb tenses (-S, -ED, -ING, irregular pasts), no names.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.HW_WORDS = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const ELFLE_WORDS = [
    'ADORE', 'AGREE', 'ALARM', 'ALIVE', 'AMBER', 'AMUSE', 'ANGEL', 'APPLE',
    'APRON', 'ARGUE', 'AROMA', 'AWAKE', 'AWARD', 'BACON', 'BADGE', 'BAGEL',
    'BAKER', 'BASIL', 'BEACH', 'BEARD', 'BEGIN', 'BENCH', 'BERRY', 'BIRCH',
    'BLANK', 'BLAZE', 'BLEND', 'BLISS', 'BLOOM', 'BLUSH', 'BOARD', 'BOAST',
    'BONUS', 'BOOST', 'BOUGH', 'BRAID', 'BRAIN', 'BRAVE', 'BREAD', 'BRICK',
    'BRING', 'BRISK', 'BROOM', 'BROWN', 'BRUSH', 'BUILD', 'BUNCH', 'BUNNY',
    'CABIN', 'CABLE', 'CAMEL', 'CANDY', 'CARGO', 'CAROL', 'CARRY', 'CATCH',
    'CEDAR', 'CHAIR', 'CHALK', 'CHARM', 'CHASE', 'CHEER', 'CHESS', 'CHEST',
    'CHIEF', 'CHILD', 'CHILL', 'CHIME', 'CHOIR', 'CIDER', 'CINCH', 'CLEAN',
    'CLEAR', 'CLIMB', 'CLOAK', 'CLOCK', 'CLOTH', 'CLOUD', 'CLOVE', 'COAST',
    'COCOA', 'COLOR', 'COUCH', 'COUNT', 'COVER', 'CRACK', 'CRAFT', 'CREAM',
    'CRISP', 'CROWN', 'CRUMB', 'CRUST', 'CURRY', 'DAIRY', 'DAISY', 'DANCE',
    'DECOR', 'DOUGH', 'DREAM', 'DRESS', 'DRIFT', 'DRINK', 'DRIVE', 'EAGER',
    'EAGLE', 'EARLY', 'EARTH', 'EIGHT', 'ELBOW', 'EMBER', 'EMPTY', 'ENJOY',
    'EVENT', 'EXTRA', 'FAIRY', 'FAITH', 'FANCY', 'FEAST', 'FIELD', 'FIRST',
    'FLAKE', 'FLAME', 'FLOAT', 'FLOOR', 'FLOUR', 'FLUFF', 'FLUTE', 'FOCUS',
    'FOGGY', 'FRESH', 'FROST', 'FROWN', 'FRUIT', 'FUDGE', 'FUNNY', 'GHOST',
    'GIANT', 'GLASS', 'GLEAM', 'GLIDE', 'GLINT', 'GLOBE', 'GLOVE', 'GNOME',
    'GRACE', 'GRAIN', 'GRAND', 'GRAPE', 'GRAVY', 'GREAT', 'GREEN', 'GREET',
    'GRILL', 'GROUP', 'GUESS', 'GUEST', 'HAPPY', 'HAVEN', 'HAZEL', 'HEART',
    'HEDGE', 'HELLO', 'HOLLY', 'HONEY', 'HORSE', 'HOTEL', 'HOUSE', 'ICILY',
    'IMAGE', 'IVORY', 'JELLY', 'JEWEL', 'JOLLY', 'JUICE', 'JUMBO', 'KAYAK',
    'KNEEL', 'KNOCK', 'LARGE', 'LAUGH', 'LEARN', 'LEAVE', 'LEMON', 'LIGHT',
    'LINEN', 'LODGE', 'LOGIC', 'LUCKY', 'LUNCH', 'MAGIC', 'MANGO', 'MAPLE',
    'MARCH', 'MARRY', 'MERRY', 'MIDST', 'MINCE', 'MIRTH', 'MOCHA', 'MODEL',
    'MONEY', 'MONTH', 'MOOSE', 'MOUSE', 'MUSIC', 'NEIGH', 'NEWLY', 'NIGHT',
    'NOBLE', 'NOISE', 'NORTH', 'NOVEL', 'NURSE', 'NUTTY', 'OASIS', 'OCEAN',
    'OFFER', 'OFTEN', 'OLIVE', 'ONION', 'OPERA', 'ORBIT', 'ORDER', 'OTTER',
    'OUTER', 'PAINT', 'PANDA', 'PANEL', 'PAPER', 'PARTY', 'PASTA', 'PASTE',
    'PATCH', 'PEACE', 'PEACH', 'PEARL', 'PECAN', 'PERCH', 'PHOTO', 'PIANO',
    'PIECE', 'PIZZA', 'PLAID', 'PLANT', 'PLATE', 'POINT', 'POLAR', 'PORCH',
    'POUND', 'PRANK', 'PRESS', 'PRIZE', 'PROUD', 'PUNCH', 'PUPPY', 'QUEEN',
    'QUICK', 'QUIET', 'QUILL', 'QUILT', 'QUOTA', 'QUOTE', 'RADIO', 'RAINY',
    'RAISE', 'RANCH', 'RAVEN', 'REACH', 'READY', 'RELAX', 'RHYME', 'RIDER',
    'RIVER', 'ROAST', 'ROBIN', 'ROOST', 'ROUND', 'ROUTE', 'ROYAL', 'RUGBY',
    'SALAD', 'SAUCE', 'SCALE', 'SCARE', 'SCARF', 'SCENE', 'SCENT', 'SCOOP',
    'SCORE', 'SCOUT', 'SHADE', 'SHAKE', 'SHALL', 'SHAPE', 'SHARE', 'SHARP',
    'SHAWL', 'SHEEP', 'SHEET', 'SHELF', 'SHELL', 'SHINE', 'SHIRT', 'SHOCK',
    'SHORT', 'SHOUT', 'SIGHT', 'SILKY', 'SIXTH', 'SKATE', 'SKILL', 'SKIRT',
    'SKUNK', 'SLEEP', 'SLEET', 'SLICE', 'SLIDE', 'SLOPE', 'SLUSH', 'SMALL',
    'SMART', 'SMILE', 'SMIRK', 'SMOKE', 'SNACK', 'SNAIL', 'SNOWY', 'SOLID',
    'SOUTH', 'SPACE', 'SPARK', 'SPEAK', 'SPELL', 'SPEND', 'SPICE', 'SPILL',
    'SPOON', 'SPORT', 'SPRAY', 'STACK', 'STAGE', 'STAMP', 'STAND', 'START',
    'STATE', 'STEAM', 'STEED', 'STICK', 'STILL', 'STOCK', 'STONE', 'STOOL',
    'STOOP', 'STORE', 'STORM', 'STORY', 'STOVE', 'STRAW', 'STRIP', 'STUDY',
    'STUFF', 'STYLE', 'SUGAR', 'SUITE', 'SUNNY', 'SUPER', 'SWEAR', 'SWEET',
    'SWING', 'SWIRL', 'SYRUP', 'TABLE', 'TASTE', 'TEACH', 'TEASE', 'THANK',
    'THEME', 'THICK', 'THING', 'THINK', 'THREE', 'THROW', 'THUMB', 'THYME',
    'TIGER', 'TIMER', 'TITLE', 'TOAST', 'TODAY', 'TOKEN', 'TOOTH', 'TOPAZ',
    'TORCH', 'TOTAL', 'TOUCH', 'TOUGH', 'TOWEL', 'TOWER', 'TRACE', 'TRACK',
    'TRADE', 'TRAIL', 'TRAIN', 'TRAIT', 'TREAT', 'TRICK', 'TRULY', 'TRUST',
    'TRUTH', 'TULIP', 'TWICE', 'TWIRL', 'TWIST', 'UNCLE', 'UNDER', 'UNION',
    'UNITE', 'UNITY', 'UNTIL', 'UPPER', 'UPSET', 'URBAN', 'USAGE', 'USUAL',
    'UTTER', 'VALUE', 'VAULT', 'VERGE', 'VERSE', 'VIDEO', 'VIGOR', 'VISIT',
    'VISOR', 'VITAL', 'VIVID', 'VOCAL', 'VODKA', 'VOICE', 'VOTER', 'WAGON',
    'WAIST', 'WALTZ', 'WATCH', 'WATER', 'WEARY', 'WEAVE', 'WHEEL', 'WHERE',
    'WHICH', 'WHILE', 'WHISK', 'WHITE', 'WHOLE', 'WHOSE', 'WINDY', 'WITCH',
    'WITTY', 'WOODY', 'WORLD', 'WORRY', 'WORTH', 'WRIST', 'WRITE', 'WRONG',
    'YEARN', 'YEAST', 'YIELD', 'YODEL', 'YOUNG', 'YOUTH', 'YUMMY', 'ZEBRA',
    'ZESTY'
  ];

  // Extra festive/core words for Daily rotation (curated high-joy words)
  const DAILY_WORDS = [
    'SNOWY', 'FROST', 'COCOA', 'MERRY', 'HOLLY', 'CAROL', 'FEAST', 'CIDER',
    'PLAID', 'SCARF', 'CANDY', 'CABIN', 'CHEER', 'SPARK', 'TOAST', 'QUIET',
    'BLAZE', 'SUGAR', 'CEDAR', 'CRISP', 'GNOME', 'JOLLY', 'LIGHT', 'MAPLE',
    'MOCHA', 'MOOSE', 'NORTH', 'PEACE', 'POLAR', 'QUILT', 'ROAST', 'SKATE',
    'SLOPE', 'SPICE', 'STOCK', 'STORM', 'SWEET', 'SWIRL', 'TABLE', 'TWIRL',
    'UNCLE', 'WALTZ', 'WATCH', 'YOUNG', 'APPLE', 'BAKER', 'BERRY', 'BOUGH',
    'BREAD', 'CHIME', 'CLOVE', 'CROWN', 'DOUGH', 'DRIFT', 'EMBER', 'FLAKE',
    'FLAME', 'GLEAM', 'GLIDE', 'GLOVE', 'GRAND', 'GREET', 'HEART', 'HONEY',
    'HOUSE', 'LAUGH', 'LODGE', 'MAGIC', 'MIRTH', 'MUSIC', 'NIGHT', 'PARTY',
    'PECAN', 'PHOTO', 'PIANO', 'PORCH', 'PRANK', 'ROBIN', 'SHARE', 'SHAWL',
    'SHINE', 'SLEEP', 'SMILE', 'SNACK', 'SPOON', 'STORY', 'STOVE', 'THANK',
    'THYME', 'TREAT', 'WINDY', 'FLUFF', 'FOGGY', 'FRESH', 'GUEST', 'HAPPY',
    'IVORY', 'KNOCK', 'OTTER', 'PLATE', 'PRIZE', 'PUNCH', 'RHYME', 'SCENT',
    'SHEEP', 'SLEET', 'SLICE', 'SLIDE', 'SPELL', 'STAGE', 'SUNNY', 'TWIST',
    'WHISK', 'WHITE', 'YUMMY', 'AMBER', 'APRON', 'BIRCH', 'BLISS', 'BUNNY',
    'CHARM', 'CHOIR', 'CLOAK', 'CRUMB', 'CRUST', 'DREAM', 'FAIRY', 'FUDGE',
    'GLOBE', 'GRAVY', 'JELLY', 'JEWEL', 'PUPPY', 'SCOOP', 'SLUSH', 'SYRUP',
    'CREAM', 'SAUCE', 'SHARP', 'TOKEN', 'TRAIN', 'WAGON'
  ];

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

  /**
   * Tinsel-strations rotation, shared by live rooms and Pass-the-Phone.
   * Every chain ends on a guess and nobody guesses a chain whose prompt they know.
   * Small even groups sketch their own prompt first, so the passes still come out right
   * (with 2 players: write, sketch your own, then guess the other person's).
   */
  function drawPlan(n) {
    const ownSketch = n % 2 === 0 && n <= 6;
    return { ownSketch, totalSteps: ownSketch ? n + 1 : Math.min(n, 7) };
  }
  function drawChainIndex(playerIdx, step, n) {
    const shift = drawPlan(n).ownSketch ? Math.max(0, step - 1) : step;
    return (((playerIdx - shift) % n) + n) % n;
  }
  function drawStepType(step) {
    return step === 0 ? 'prompt' : (step % 2 === 1 ? 'draw' : 'caption');
  }
  /** What the next player works from: the latest real drawing or text, looking past missed turns. */
  function drawPrevIndex(entries, step) {
    const wantDrawing = drawStepType(step) === 'caption';
    for (let i = step - 1; i >= 0; i--) {
      const e = entries[i];
      if (e && !e.skipped && e.content && (e.type === 'draw') === wantDrawing) return i;
    }
    return -1;
  }

  const UNIQUE_WORDS = Array.from(new Set(ELFLE_WORDS));

  return {
    ELFLE_WORDS: UNIQUE_WORDS,
    DAILY_WORDS,
    TELESTRATIONS_PROMPTS,
    drawPlan,
    drawChainIndex,
    drawStepType,
    drawPrevIndex,
    getDailyWord,
    evaluateGuess
  };
});
