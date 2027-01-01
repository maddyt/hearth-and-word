/**
 * Tinsel-strations — Drawing + Word Telephone
 * Live rooms (SSE), single-device Pass-the-Phone, and a solo try-out.
 */
(function () {
  const { drawPlan, drawChainIndex, drawStepType, drawPrevIndex, TELESTRATIONS_PROMPTS } = window.HW_WORDS;
  const INKS = [
    ['#231F1A', 'Black'],
    ['#B83B3A', 'Red'],
    ['#1E4D3B', 'Green'],
    ['#C68B2C', 'Gold'],
    ['#3B6E9C', 'Blue'],
    ['#7D4F38', 'Brown'],
    ['#D97B4A', 'Orange'],
    ['#FFFFFF', 'White']
  ];
  const BLACK = INKS[0][0];
  const WHITE = '#FFFFFF';
  const ERASER = 'eraser'; // draws in whatever color the paper is, even if that changes later
  const PAPERS = [
    [WHITE, 'White'],
    ['#BFDDF0', 'Sky blue'],
    ['#DDBF94', 'Gingerbread'],
    ['#7C2328', 'Berry red', true],
    ['#163B2D', 'Pine green', true],
    ['#16233F', 'Night blue', true] // true: dark, so black ink would hardly show
  ];
  const BRUSH_SIZES = [[4, 'Thin'], [9, 'Medium'], [18, 'Thick']];
  const REACTIONS = ['😂', '🎄', '🤯', '🎨', '❤️'];
  const CANVAS_W = 640;
  const CANVAS_H = 480;

  let apiFn = null;
  let toastFn = null;
  let confettiFn = null;
  let onExitFn = null;
  let onStateFn = null;
  let spawnReactionFn = null;
  let refreshPortalFn = null;

  // Drawing canvas state
  let canvasCtx = null;
  let strokes = [];
  let paperColor = WHITE;
  let brushColor = BLACK;
  let brushSize = BRUSH_SIZES[1][0];
  let timerInterval = null;
  let skipTimeout = null;
  let saveDraft = null;
  let draftInterval = null;
  let retryTimeout = null;
  let inkVersion = 0; // goes up with every change to the sketch
  const DRAFT_EVERY_MS = 1500;
  const DRAFT_STUCK_MS = 5000; // stop waiting for a save that hangs on bad wifi

  // Live room: which step is on screen
  let lastMpKey = null;
  // One-device games
  let couch = null;
  let solo = null;

  function init(opts) {
    apiFn = opts.api;
    toastFn = opts.toast;
    confettiFn = opts.confetti;
    onExitFn = opts.onExit;
    onStateFn = opts.onState;
    spawnReactionFn = opts.spawnReaction;
    refreshPortalFn = opts.refreshPortal;
    // Phone locked or app switched mid-sketch: keep what's drawn so far
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && saveDraft) saveDraft();
    });
  }

  function clearTimer() {
    clearInterval(timerInterval);
    clearTimeout(skipTimeout);
    clearInterval(draftInterval);
    clearTimeout(retryTimeout);
    timerInterval = null;
    saveDraft = null;
  }

  function reset() {
    clearTimer();
    couch = null;
    solo = null;
    lastMpKey = null;
    document.getElementById('draw-content').innerHTML = '';
  }

  function exitDraw() {
    reset();
    if (onExitFn) onExitFn();
  }

  /** Leaving takes two taps, so a stray thumb can't end someone's game. */
  function armExit(root, onExit) {
    const btn = root.querySelector('#draw-exit-btn');
    const label = btn.textContent;
    let armed = null;
    btn.addEventListener('click', () => {
      if (armed) { clearTimeout(armed); onExit(); return; }
      btn.textContent = 'Tap again to leave';
      btn.classList.add('armed');
      armed = setTimeout(() => { armed = null; btn.textContent = label; btn.classList.remove('armed'); }, 3000);
    });
  }

  async function saveToGallery(chain) {
    await apiFn('/api/gallery', 'POST', {
      title: chain.entries[0]?.content || 'Holiday Masterpiece',
      ownerName: chain.ownerName,
      entries: chain.entries
    });
    chain.savedToGallery = true;
    toastFn('Saved to the Family Gallery! 🖼️', 'success');
    if (refreshPortalFn) refreshPortalFn();
  }

  /** Reveal for games that live on this device (couch and solo). */
  function renderLocalReveal(game, rerender, again) {
    renderRevealTheater(document.getElementById('draw-content'), {
      gameKey: game.key,
      isCouch: true,
      isHost: true,
      chains: game.chains,
      revealChainIdx: game.revealChainIdx,
      revealStepIdx: game.revealStepIdx,
      votes: {},
      onNextStep: () => {
        if (game.revealStepIdx + 1 < game.chains[game.revealChainIdx].entries.length) {
          game.revealStepIdx += 1;
        } else {
          game.revealChainIdx += 1;
          game.revealStepIdx = 0;
        }
        rerender();
      },
      onJumpChain: idx => {
        game.revealChainIdx = idx;
        game.revealStepIdx = 0;
        rerender();
      },
      onReact: emoji => spawnReactionFn(emoji),
      onSaveChain: async idx => { await saveToGallery(game.chains[idx]); rerender(); },
      onAgain: again,
      onFinish: exitDraw
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SOLO TRY-OUT: one quick go at writing, sketching and guessing
  // ═══════════════════════════════════════════════════════════════════════════
  const svg = body => 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"><rect width="640" height="480" fill="#fff"/><g fill="none" stroke="#231F1A" stroke-width="9" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`);
  const PIP_SKETCHES = [
    { prompt: 'Snowman melting in a hot tub', image: svg(`
      <circle cx="318" cy="128" r="52"/><path d="M236 262c4-60 40-84 84-82 48 0 80 28 84 84"/>
      <path d="M272 82h94M288 80l4-46 58 2 2 44"/><circle cx="300" cy="118" r="4"/><circle cx="338" cy="118" r="4"/>
      <path d="M318 130l40 10-38 6" stroke="#D97B4A"/><path d="M298 156c14 10 28 10 38 0"/>
      <path d="M120 268c60-20 340-22 402 0l-26 150c-80 24-270 24-350 0z" stroke="#7D4F38"/>
      <path d="M150 300c30-18 40 14 70 0s40 14 70 0 40 14 70 0 40 14 70 0 34 10 58 0" stroke="#3B6E9C"/>
      <path d="M160 226c-20-26 20-40 0-70M480 226c-20-26 20-40 0-70M524 216c-18-22 18-36 0-60" stroke="#3B6E9C"/>
      <path d="M262 212c-4 14-2 22 0 28M384 214c4 14 2 20 0 28" stroke="#3B6E9C"/>`) },
    { prompt: 'Cat climbing the Christmas tree', image: svg(`
      <path d="M330 60l-80 110h44l-90 110h56L150 400h360L396 280h54l-88-110h44z" stroke="#1E4D3B"/>
      <path d="M306 402v50h48v-50" stroke="#7D4F38"/><path d="M330 20v36M312 38h36" stroke="#C68B2C"/>
      <circle cx="250" cy="350" r="10" stroke="#B83B3A"/><circle cx="420" cy="360" r="10" stroke="#3B6E9C"/><circle cx="318" cy="130" r="9" stroke="#B83B3A"/>
      <circle cx="372" cy="218" r="30"/><path d="M348 200l-4-30 22 18M382 190l20-20 0 32"/>
      <circle cx="362" cy="214" r="3"/><circle cx="382" cy="214" r="3"/><path d="M366 228l6 4 6-4M340 222l-26-4M340 230l-24 6M404 222l26-4M404 230l24 6"/>
      <path d="M352 244c-24 40-20 74 6 88h40c22-20 18-60-8-88M398 326c50 14 70-20 52-50M352 262l-34-16M392 262l30-14"/>`) },
    { prompt: 'Santa parallel parking the sleigh', image: svg(`
      <path d="M210 210c10 90 40 110 200 104 40-4 46-50 40-96h-60l-10 44H290l-20-54z" stroke="#B83B3A"/>
      <path d="M180 352h300c26 0 34-20 24-36M250 316v34M400 316v34" stroke="#C68B2C"/>
      <circle cx="326" cy="146" r="32"/><path d="M296 134c10-50 50-60 84-22" stroke="#B83B3A"/><circle cx="386" cy="116" r="8"/>
      <circle cx="316" cy="142" r="3"/><circle cx="338" cy="142" r="3"/><path d="M298 160c6 46 50 46 58 0"/>
      <path d="M30 330v-40l24-34h60l24 34v40zM520 330v-40l24-34h50l24 34v40z" stroke="#3B6E9C"/>
      <circle cx="56" cy="334" r="14"/><circle cx="114" cy="334" r="14"/><circle cx="546" cy="334" r="14"/><circle cx="596" cy="334" r="14"/>
      <path d="M20 410h600M150 380l-30 30M500 380l30 30"/><path d="M168 230l-40 0 14-14M128 230l14 14"/>`) }
  ];
  const PIP_GUESSES = [
    'A potato at a disco',
    'Grandpa wrestling a noodle',
    'Two clouds having an argument',
    'A very disappointed sandwich',
    'The day the oven won'
  ];
  const pick = list => list[Math.floor(Math.random() * list.length)];

  function startSolo(name, familyPrompts) {
    reset();
    solo = {
      key: `solo-${Date.now()}`,
      name: name || 'You',
      familyPrompts,
      pip: pick(PIP_SKETCHES),
      step: 0,
      revealChainIdx: 0,
      revealStepIdx: 0,
      chains: []
    };
    renderSolo();
  }

  function renderSolo() {
    clearTimer();
    const root = document.getElementById('draw-content');
    const game = solo;
    const me = { authorName: game.name, authorColor: '#B83B3A' };
    const pip = { authorName: 'Pip the practice elf', authorColor: '#1E4D3B' };
    const next = () => { game.step += 1; renderSolo(); };

    if (game.step === 0) {
      renderPromptStep(root, {
        badge: 'Try it solo · 1 of 3',
        starters: [...(game.familyPrompts || []), ...TELESTRATIONS_PROMPTS].filter(p => p !== game.pip.prompt),
        onSubmit: content => {
          game.chains[0] = { ownerName: game.name, ownerColor: me.authorColor, entries: [{ type: 'prompt', content, ...me }] };
          next();
        },
        onExit: exitDraw
      });
    } else if (game.step === 1) {
      renderDrawStep(root, {
        badge: 'Try it solo · 2 of 3',
        label: 'Now draw it',
        promptText: game.chains[0].entries[0].content,
        onSubmit: content => {
          game.chains[0].entries.push({ type: 'draw', content, ...me }, { type: 'caption', content: pick(PIP_GUESSES), ...pip });
          next();
        },
        onExit: exitDraw
      });
    } else if (game.step === 2) {
      renderCaptionStep(root, {
        badge: 'Try it solo · 3 of 3',
        title: 'Pip drew this. What is it?',
        imageSrc: game.pip.image,
        onSubmit: content => {
          game.chains[1] = {
            ownerName: 'Pip', ownerColor: pip.authorColor, noSave: true,
            entries: [{ type: 'prompt', content: game.pip.prompt, ...pip }, { type: 'draw', content: game.pip.image, ...pip }, { type: 'caption', content, ...me }]
          };
          next();
        },
        onExit: exitDraw
      });
    } else {
      renderLocalReveal(game, renderSolo, () => startSolo(game.name, game.familyPrompts));
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // COUCH PASS-THE-PHONE MODE
  // ═══════════════════════════════════════════════════════════════════════════
  function startCouch(names, timerSec, familyPrompts) {
    reset();
    const colors = ['#1E4D3B', '#B83B3A', '#C68B2C', '#3B6E9C', '#7D4F38', '#4F6D5A', '#9C4A68', '#52606D'];
    const players = names.map((name, i) => ({ id: `c${i}`, name, color: colors[i % colors.length] }));
    couch = {
      key: `couch-${Date.now()}`,
      players,
      timerSec: Number(timerSec) || 0,
      familyPrompts,
      step: 0,
      turnIdx: 0,
      totalSteps: drawPlan(players.length).totalSteps,
      showCurtain: true,
      phase: 'play', // 'play' | 'reveal'
      revealChainIdx: 0,
      revealStepIdx: 0,
      chains: players.map(p => ({ ownerId: p.id, ownerName: p.name, ownerColor: p.color, savedToGallery: false, entries: [] }))
    };
    renderCouch();
  }

  function renderCouch() {
    clearTimer();
    const root = document.getElementById('draw-content');
    const game = couch;
    if (!game) return;

    if (game.phase === 'reveal') {
      renderLocalReveal(game, renderCouch, () => startCouch(game.players.map(p => p.name), game.timerSec, game.familyPrompts));
      return;
    }

    const n = game.players.length;
    const p = game.players[game.turnIdx];
    const step = game.step;
    const stepType = drawStepType(step);
    const entries = game.chains[drawChainIndex(game.turnIdx, step, n)].entries;
    const prev = entries[drawPrevIndex(entries, step)];
    const badge = `${p.name} · ${step + 1} of ${game.totalSteps}`;

    if (game.showCurtain) {
      const actionLabel = stepType === 'prompt' ? 'write something silly to draw' : stepType === 'draw' ? 'draw' : 'guess a drawing';
      root.innerHTML = `
        <div class="draw-header">
          <span class="step-pill">Round ${step + 1} of ${game.totalSteps}</span>
          <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Exit</button>
        </div>
        <div class="pass-curtain">
          <div style="font-size:2.4rem;">🎁</div>
          <p style="margin-bottom:4px; text-transform:uppercase; letter-spacing:0.1em; font-size:0.78rem;">Hand the phone to</p>
          <h2>${escapeHtml(p.name)}</h2>
          <p>Everyone else, no peeking! It’s your turn to <strong>${actionLabel}</strong>.</p>
          <button id="curtain-ready-btn" class="btn btn-lg" style="background:#FAF6F0; color:var(--pine); font-weight:700;" type="button">
            I’m ${escapeHtml(p.name)}, ready!
          </button>
        </div>
      `;
      armExit(root, exitDraw);
      root.querySelector('#curtain-ready-btn').addEventListener('click', () => {
        game.showCurtain = false;
        renderCouch();
      });
      return;
    }

    const submit = content => {
      entries[step] = { type: stepType, content, skipped: !content, authorId: p.id, authorName: p.name, authorColor: p.color };
      game.showCurtain = true;
      if (game.turnIdx + 1 < n) {
        game.turnIdx += 1;
      } else if (game.step + 1 < game.totalSteps) {
        game.step += 1;
        game.turnIdx = 0;
      } else {
        game.phase = 'reveal';
      }
      renderCouch();
    };

    if (stepType === 'prompt') {
      renderPromptStep(root, {
        badge,
        starters: [...(game.familyPrompts || []), ...TELESTRATIONS_PROMPTS],
        onSubmit: submit,
        onExit: exitDraw
      });
    } else if (stepType === 'draw') {
      renderDrawStep(root, {
        badge,
        label: step === 1 && drawPlan(n).ownSketch ? 'Draw your own idea' : 'Draw this',
        promptText: prev ? prev.content : 'Anything festive!',
        remainingMs: game.timerSec > 0 ? game.timerSec * 1000 : null,
        onSubmit: submit,
        onExit: exitDraw
      });
    } else {
      renderCaptionStep(root, { badge, imageSrc: prev ? prev.content : '', onSubmit: submit, onExit: exitDraw });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // LIVE MULTIPLAYER MODE
  // ═══════════════════════════════════════════════════════════════════════════
  function syncMultiplayer(roomState, myPlayerId) {
    couch = null;
    solo = null;
    const root = document.getElementById('draw-content');
    const dr = roomState.draw;
    if (!dr) return;
    const isHost = roomState.hostId === myPlayerId;
    const post = (action, body = {}) => apiFn(`/api/rooms/${roomState.code}/${action}`, 'POST', { playerId: myPlayerId, ...body });

    if (roomState.phase === 'draw_reveal') {
      clearTimer();
      lastMpKey = null;
      renderRevealTheater(root, {
        gameKey: dr.gameId,
        isCouch: false,
        isHost,
        chains: dr.chains,
        revealChainIdx: dr.revealChainIdx,
        revealStepIdx: dr.revealStepIdx,
        votes: dr.votes || {},
        myId: myPlayerId,
        onNextStep: () => post('draw/reveal'),
        onJumpChain: idx => post('draw/reveal', { jumpChain: idx }),
        onReact: emoji => post('draw/react', { emoji }),
        onVote: idx => post('draw/vote', { chainIdx: idx }),
        onSaveChain: async idx => {
          await post('draw/save-chain', { chainIdx: idx });
          toastFn('Saved to the Family Gallery! 🖼️', 'success');
          if (refreshPortalFn) refreshPortalFn();
        },
        onAgain: () => post('start'),
        onFinish: () => (isHost ? post('back-to-lobby') : exitDraw())
      });
      return;
    }

    if (dr.hasSubmitted || dr.watching) {
      clearTimer();
      lastMpKey = null;
      const waitingOn = dr.turns.filter(t => !t.done);
      const doing = dr.stepType === 'draw' ? 'drawing' : dr.stepType === 'prompt' ? 'writing' : 'guessing';
      root.innerHTML = `
        <div class="draw-header">
          <span class="step-pill">Room ${roomState.code} · ${dr.step + 1} of ${dr.totalSteps}</span>
          <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Leave</button>
        </div>
        <div class="card helper-center">
          <div style="font-size:2.4rem;">${dr.watching ? '🍿' : '🎄'}</div>
          <h2 class="mt-1">${dr.watching ? 'You’re in the next round!' : 'Got it!'}</h2>
          <p class="muted mt-1">${dr.watching
            ? 'This round already started. Stay here for the big reveal, then you’ll play too.'
            : `Still ${doing}: ${escapeHtml(waitingOn.map(t => t.name).join(', '))}`}</p>
          <div class="waiting-list">${dr.turns.map(t => `<span class="wait-badge ${t.done ? 'done' : ''}">${t.done ? '✓' : t.away ? '💤' : '…'} ${escapeHtml(t.name)}${!t.done && t.away ? ' (away)' : ''}</span>`).join('')}</div>
          <button id="draw-force-next" class="btn btn-outline mt-3" type="button" style="display:none;">Go on without them →</button>
        </div>
      `;
      armExit(root, exitDraw);
      const forceBtn = root.querySelector('#draw-force-next');
      forceBtn.addEventListener('click', () => {
        forceBtn.disabled = true;
        post('draw/force-next', { step: dr.step }).catch(err => { forceBtn.disabled = false; toastFn(err.message, 'error'); });
      });
      if (isHost) forceBtn.style.display = '';
      else if (!dr.watching) skipTimeout = setTimeout(() => { forceBtn.style.display = ''; }, dr.skipInMs + 500);
      return;
    }

    // Don't blow away what this player is writing or sketching when someone else submits
    const stepKey = `${roomState.code}-${dr.gameId}-${dr.step}`;
    if (lastMpKey === stepKey && document.getElementById('draw-submit-active')) return;
    lastMpKey = stepKey;
    clearTimer();

    const badge = `Room ${roomState.code} · ${dr.step + 1} of ${dr.totalSteps}`;
    const onSubmit = async content => {
      const res = await post('draw/submit', { step: dr.step, content });
      if (res.late) toastFn('Time was up, so the game moved on.');
      onStateFn(res.state);
    };

    if (dr.stepType === 'prompt') {
      renderPromptStep(root, { badge, starters: dr.starterPrompts, onSubmit, onExit: exitDraw });
    } else if (dr.stepType === 'draw') {
      renderDrawStep(root, {
        badge,
        label: dr.ownPrompt ? 'Draw your own idea' : 'Draw this',
        promptText: dr.prevEntry ? dr.prevEntry.content : 'Anything festive!',
        remainingMs: dr.remainingMs,
        onSubmit,
        sketchKey: `${stepKey}-${myPlayerId}`,
        onDraft: content => post('draw/submit', { step: dr.step, content, draft: true, savedAt: Date.now() }),
        onExit: exitDraw
      });
    } else {
      renderCaptionStep(root, { badge, imageSrc: dr.prevEntry ? dr.prevEntry.content : '', onSubmit, onExit: exitDraw });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP RENDERERS
  // ═══════════════════════════════════════════════════════════════════════════
  /**
   * Runs a submit once; if sending fails, the player keeps their work and can tap again.
   * While shouldRetry() says so, it first tries again by itself a few times.
   */
  function submitOnce(btn, send, shouldRetry = () => false) {
    let busy = false;
    let retriesLeft = 8;
    return async function submit(content) {
      if (busy) return;
      busy = true;
      btn.disabled = true;
      try {
        await send(content);
      } catch (err) {
        busy = false;
        if (shouldRetry() && retriesLeft > 0) {
          retriesLeft -= 1;
          btn.textContent = 'Sending again…';
          retryTimeout = setTimeout(() => submit(content), 1000);
          return;
        }
        btn.disabled = false;
        btn.textContent = 'Try sending again';
        toastFn(`That didn’t send (${err.message}). Tap to try again.`, 'error');
      }
    };
  }

  function renderPromptStep(root, opts) {
    const starters = opts.starters && opts.starters.length ? opts.starters : TELESTRATIONS_PROMPTS;
    root.innerHTML = `
      <div id="draw-submit-active" class="draw-header">
        <span class="step-pill">${escapeHtml(opts.badge)}</span>
        <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Exit</button>
      </div>
      <div class="card">
        <h2>Write something silly to draw</h2>
        <p class="muted mt-1">Stuck? Tap one of these ideas, or make up your own.</p>
        <div id="prompt-ideas" class="idea-list mt-2"></div>
        <button id="prompt-random-btn" class="btn btn-ghost btn-sm mt-1" type="button">🎲 Show other ideas</button>
        <input id="prompt-input" class="input mt-2" type="text" maxlength="90" placeholder="e.g. Santa failing a parallel park" aria-label="Your idea" autocomplete="off" enterkeyhint="done" />
        <button id="prompt-submit-btn" class="btn btn-cranberry btn-lg btn-block mt-2" type="button">Use This Idea →</button>
      </div>
    `;
    const input = root.querySelector('#prompt-input');
    const ideas = root.querySelector('#prompt-ideas');
    armExit(root, opts.onExit);

    let deck = [];
    const markPicked = () => ideas.querySelectorAll('.idea').forEach(b => b.classList.toggle('active', b.textContent === input.value));
    const deal = () => {
      if (deck.length < 3) deck = [...new Set(starters)].map(p => [Math.random(), p]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      ideas.innerHTML = deck.splice(0, 3).map(p => `<button class="idea" type="button">${escapeHtml(p)}</button>`).join('');
      ideas.querySelectorAll('.idea').forEach(b => b.addEventListener('click', () => { input.value = b.textContent; markPicked(); }));
    };
    deal();
    root.querySelector('#prompt-random-btn').addEventListener('click', deal);
    input.addEventListener('input', markPicked);

    const btn = root.querySelector('#prompt-submit-btn');
    const send = submitOnce(btn, opts.onSubmit);
    const go = () => {
      const val = input.value.trim();
      if (val.length < 2) { toastFn('Type an idea or tap one of the suggestions!', 'error'); return; }
      send(val);
    };
    btn.addEventListener('click', go);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  }

  function renderDrawStep(root, opts) {
    brushColor = BLACK;
    brushSize = BRUSH_SIZES[1][0];
    const kept = loadSketch(opts.sketchKey);
    strokes = kept.strokes;
    paperColor = kept.paper;
    inkVersion = strokes.length ? 1 : 0;
    const timed = opts.remainingMs !== null && opts.remainingMs !== undefined;
    const endsAt = timed ? Date.now() + opts.remainingMs : null;

    root.innerHTML = `
      <div class="draw-stage">
        <div id="draw-submit-active" class="draw-header">
          <span class="step-pill">${escapeHtml(opts.badge)}</span>
          <div style="display:flex; gap:8px; align-items:center;">
            ${timed ? `<span id="draw-timer-pill" class="timer-pill">--s</span>` : ''}
            <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Exit</button>
          </div>
        </div>
        <div class="prompt-banner${opts.promptText.length > 45 ? ' long' : ''}">
          <small>${escapeHtml(opts.label || 'Draw this')}</small>
          <strong>${escapeHtml(opts.promptText)}</strong>
        </div>
        <div class="canvas-fit">
          <div class="canvas-frame"><canvas id="draw-canvas" aria-label="Drawing area"></canvas></div>
        </div>
        <div class="toolbar">
          <div class="swatches" id="draw-swatches">
            ${INKS.map(([col, name], i) => `<button type="button" class="swatch${i === 0 ? ' active' : ''}" data-ink="${col}" style="background:${col}" aria-label="${name}"></button>`).join('')}
            <button type="button" class="swatch eraser" data-ink="${ERASER}">Eraser</button>
          </div>
          <div class="swatches papers" id="draw-papers" hidden>
            <span class="papers-label">Paper</span>
            ${PAPERS.map(([col, name]) => `<button type="button" class="swatch paper" data-paper="${col}" style="background:${col}" aria-label="${name} paper"></button>`).join('')}
          </div>
          <div class="brush-sizes" id="draw-sizes">
            ${BRUSH_SIZES.map(([sz, name], i) => `<button type="button" class="size-btn${i === 1 ? ' active' : ''}" data-size="${sz}" aria-label="${name} brush"><span class="size-dot" style="width:${sz + 3}px; height:${sz + 3}px;"></span></button>`).join('')}
          </div>
          <div class="tool-actions">
            <button id="draw-paper-btn" class="btn btn-outline btn-sm" type="button" aria-expanded="false"><span class="paper-chip"></span>Paper</button>
            <button id="draw-undo-btn" class="btn btn-outline btn-sm" type="button">Undo</button>
            <button id="draw-clear-btn" class="btn btn-outline btn-sm" type="button">Clear</button>
          </div>
        </div>
        <button id="draw-done-btn" class="btn btn-cranberry btn-lg btn-block" type="button">Done Drawing →</button>
      </div>
    `;

    armExit(root, opts.onExit);
    setupCanvas(root.querySelector('#draw-canvas'));

    const pickOne = (wrapSel, itemSel, onPick) => {
      const items = root.querySelectorAll(`${wrapSel} ${itemSel}`);
      items.forEach(btn => btn.addEventListener('click', () => {
        items.forEach(b => b.classList.toggle('active', b === btn));
        onPick(btn);
      }));
    };
    pickOne('#draw-swatches', '.swatch', b => { brushColor = b.dataset.ink; });
    pickOne('#draw-sizes', '.size-btn', b => { brushSize = Number(b.dataset.size); });

    // Paper colors take the place of the inks while picking, so the canvas keeps its size
    const inkRow = root.querySelector('#draw-swatches');
    const paperRow = root.querySelector('#draw-papers');
    const paperBtn = root.querySelector('#draw-paper-btn');
    const showPapers = open => {
      inkRow.hidden = open;
      paperRow.hidden = !open;
      paperBtn.setAttribute('aria-expanded', String(open));
    };
    const markPaper = () => {
      paperBtn.querySelector('.paper-chip').style.background = paperColor;
      paperRow.querySelectorAll('.paper').forEach(b => b.classList.toggle('active', b.dataset.paper === paperColor));
    };
    // Swap to an ink that shows up on this paper
    const matchInk = () => {
      const dark = PAPERS.find(([col]) => col === paperColor)?.[2];
      const better = dark && brushColor === BLACK ? WHITE : paperColor === WHITE && brushColor === WHITE ? BLACK : null;
      if (better) inkRow.querySelector(`[data-ink="${better}"]`).click();
    };
    markPaper();
    matchInk();
    paperBtn.addEventListener('click', () => showPapers(paperRow.hidden));
    paperRow.querySelectorAll('.paper').forEach(btn => btn.addEventListener('click', () => {
      paperColor = btn.dataset.paper;
      inkVersion += 1;
      redraw();
      markPaper();
      showPapers(false);
      matchInk();
    }));

    root.querySelector('#draw-undo-btn').addEventListener('click', () => { strokes.pop(); inkVersion += 1; redraw(); });
    root.querySelector('#draw-clear-btn').addEventListener('click', () => {
      // Kept as a step in the history, so Undo brings the sketch back
      if (hasInk()) { strokes.push({ clear: true }); inkVersion += 1; redraw(); }
    });

    const doneBtn = root.querySelector('#draw-done-btn');
    const send = submitOnce(doneBtn, opts.onSubmit, () => timed && Date.now() >= endsAt);
    const finish = () => {
      clearInterval(timerInterval);
      send(hasInk() ? exportDrawing() : '');
    };
    doneBtn.addEventListener('click', () => {
      if (!hasInk() && !(timed && Date.now() >= endsAt)) { toastFn('Draw something first, even a squiggle!', 'error'); return; }
      finish();
    });

    // Save the sketch as it grows, so a bad connection at the buzzer can't lose it
    if (opts.onDraft) {
      let savedVersion = 0;
      let savingSince = 0;
      saveDraft = async () => {
        if (inkVersion === savedVersion || Date.now() - savingSince < DRAFT_STUCK_MS) return;
        const version = inkVersion;
        const startedAt = savingSince = Date.now();
        keepSketch(opts.sketchKey);
        try {
          await opts.onDraft(hasInk() ? exportDrawing() : '');
          savedVersion = Math.max(savedVersion, version);
        } catch { /* the next round tries again */ }
        if (savingSince === startedAt) savingSince = 0;
      };
      draftInterval = setInterval(saveDraft, DRAFT_EVERY_MS);
    }

    if (timed) {
      const pill = root.querySelector('#draw-timer-pill');
      const tick = () => {
        const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
        pill.textContent = `${left}s`;
        pill.classList.toggle('urgent', left <= 10);
        if (left <= 0) finish();
      };
      timerInterval = setInterval(tick, 500);
      tick();
    }
  }

  function renderCaptionStep(root, opts) {
    root.innerHTML = `
      <div id="draw-submit-active" class="draw-header">
        <span class="step-pill">${escapeHtml(opts.badge)}</span>
        <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Exit</button>
      </div>
      <div class="card guess-card">
        <h2>${escapeHtml(opts.title || 'What is this drawing?')}</h2>
        <div class="canvas-frame guess-frame">
          ${opts.imageSrc
            ? `<img src="${escapeHtml(opts.imageSrc)}" alt="The drawing to guess" />`
            : `<p class="muted">No drawing made it to you this time. Write anything silly and keep it going!</p>`}
        </div>
        <div class="inline-form">
          <input id="caption-input" class="input" type="text" maxlength="90" placeholder="Type your best guess…" aria-label="Your guess" autocomplete="off" enterkeyhint="send" />
          <button id="caption-submit-btn" class="btn btn-pine" type="button">Send Guess</button>
        </div>
      </div>
    `;
    // A picture that fails to load on weak wifi gets a few more chances
    const img = root.querySelector('.guess-frame img');
    let reloads = 0;
    if (img && opts.imageSrc.startsWith('/')) {
      img.addEventListener('error', () => {
        if (reloads < 5) setTimeout(() => { reloads += 1; img.src = `${opts.imageSrc}?try=${reloads}`; }, 1000);
      });
    }
    const input = root.querySelector('#caption-input');
    const btn = root.querySelector('#caption-submit-btn');
    armExit(root, opts.onExit);
    const send = submitOnce(btn, opts.onSubmit);
    const go = () => {
      const val = input.value.trim();
      if (!val) { toastFn('Type a guess first!', 'error'); return; }
      send(val);
    };
    btn.addEventListener('click', go);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    // On phones the keyboard would cover the drawing before anyone has seen it
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) input.focus();
  }

  function revealEntryHtml(e) {
    const what = e.type === 'prompt' ? 'started with' : e.type === 'draw' ? 'drew' : 'guessed';
    const missed = e.skipped || (e.type === 'draw' && !e.content);
    return `
      <div class="chain-step">
        <div class="chain-step-meta">
          <span class="avatar-dot" style="background:${escapeHtml(e.authorColor || '#1E4D3B')}; width:22px; height:22px; font-size:0.7rem;">${e.type === 'draw' ? '🎨' : '💬'}</span>
          <strong>${escapeHtml(e.authorName || 'Player')}</strong>
          <span>${missed ? 'missed this turn' : what}</span>
        </div>
        ${missed ? '' : e.type === 'draw'
          ? `<img src="${escapeHtml(e.content)}" alt="Drawing by ${escapeHtml(e.authorName)}" />`
          : `<div class="chain-step-text">“${escapeHtml(e.content)}”</div>`}
      </div>`;
  }

  function renderRevealTheater(root, opts) {
    const chain = opts.chains[opts.revealChainIdx];
    if (!chain) return;
    const shown = chain.entries.slice(0, opts.revealStepIdx + 1);
    const atEndOfChain = opts.revealStepIdx + 1 >= (chain.total ?? chain.entries.length);
    const atVeryEnd = atEndOfChain && opts.revealChainIdx + 1 >= opts.chains.length;

    const voteCounts = {};
    Object.values(opts.votes || {}).forEach(idx => { voteCounts[idx] = (voteCounts[idx] || 0) + 1; });
    const votedHere = !!opts.myId && opts.votes?.[opts.myId] === opts.revealChainIdx;

    // Same chain as before: only add what's new, so pictures don't flicker and the page doesn't jump
    const viewKey = `${opts.gameKey}-${opts.revealChainIdx}`;
    let steps = root.querySelector('#reveal-steps');
    if (!steps || steps.dataset.key !== viewKey || steps.children.length > shown.length) {
      root.innerHTML = `
        <div class="draw-header" id="reveal-head"></div>
        <div id="reveal-tabs" class="reveal-tabs"></div>
        <div id="reveal-steps" class="reveal-chain"></div>
        <div id="reveal-controls" class="reveal-controls"></div>
      `;
      steps = root.querySelector('#reveal-steps');
      steps.dataset.key = viewKey;
      window.scrollTo({ top: 0 });
    }
    const already = steps.children.length;
    shown.slice(already).forEach(e => steps.insertAdjacentHTML('beforeend', revealEntryHtml(e)));
    if (already > 0 && shown.length > already) steps.lastElementChild.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (atVeryEnd && shown.length > already) confettiFn();

    root.querySelector('#reveal-head').innerHTML = `
      <div>
        <span class="step-pill">The big reveal · ${opts.revealChainIdx + 1} of ${opts.chains.length}</span>
        <h2 class="mt-1">${escapeHtml(chain.ownerName)}’s idea</h2>
      </div>
      <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">${opts.isCouch ? '← Exit' : opts.isHost ? 'End for everyone' : '← Leave'}</button>
    `;
    root.querySelector('#reveal-tabs').innerHTML = opts.isHost ? opts.chains.map((c, idx) => `
      <button class="btn btn-sm ${idx === opts.revealChainIdx ? 'btn-pine' : 'btn-outline'}" data-jump="${idx}" type="button">
        ${escapeHtml(c.ownerName)}${voteCounts[idx] ? ` (${voteCounts[idx]}★)` : ''}
      </button>`).join('') : '';
    root.querySelector('#reveal-controls').innerHTML = `
      <div class="reaction-bar">${REACTIONS.map(em => `<button class="react-btn" data-react="${em}" type="button" aria-label="React ${em}">${em}</button>`).join('')}</div>
      ${atEndOfChain && !(opts.isCouch && chain.noSave) ? `<div class="reveal-row">
        <button id="reveal-save-btn" class="btn btn-brass btn-sm" type="button" ${chain.savedToGallery ? 'disabled' : ''}>${chain.savedToGallery ? '✓ In the Gallery' : '🖼️ Save to Gallery'}</button>
        ${opts.isCouch ? '' : `<button id="reveal-vote-btn" class="btn ${votedHere ? 'btn-cranberry' : 'btn-outline'} btn-sm" type="button">${votedHere ? '★ Your favorite' : '☆ Vote favorite'}</button>`}
      </div>` : ''}
      ${!opts.isHost
        ? `<p class="muted" style="text-align:center;">${atVeryEnd ? 'That’s everyone! The host can start another round.' : 'The host is revealing each step…'}</p>`
        : atVeryEnd
          ? `<div class="reveal-row"><button id="reveal-finish-btn" class="btn btn-outline" type="button">${opts.isCouch ? 'Finish' : 'Back to Lobby'}</button><button id="reveal-again-btn" class="btn btn-pine" type="button">Play Again</button></div>`
          : `<button id="reveal-next-btn" class="btn btn-pine btn-lg btn-block" type="button">${atEndOfChain ? `Next: ${escapeHtml(opts.chains[opts.revealChainIdx + 1].ownerName)}’s idea →` : 'What happened next? →'}</button>`}
    `;

    armExit(root, () => guarded(opts.onFinish));
    const on = (sel, fn) => {
      const btn = root.querySelector(sel);
      if (btn) btn.addEventListener('click', () => guarded(fn, btn));
    };
    root.querySelectorAll('[data-jump]').forEach(btn => btn.addEventListener('click', () => guarded(() => opts.onJumpChain(Number(btn.dataset.jump)), btn)));
    root.querySelectorAll('[data-react]').forEach(btn => btn.addEventListener('click', () => guarded(() => opts.onReact(btn.dataset.react))));
    on('#reveal-next-btn', opts.onNextStep);
    on('#reveal-again-btn', opts.onAgain);
    on('#reveal-finish-btn', opts.onFinish);
    on('#reveal-save-btn', () => opts.onSaveChain(opts.revealChainIdx));
    on('#reveal-vote-btn', () => opts.onVote(opts.revealChainIdx));
  }

  /** Blocks double taps while a request is out, and says so if it fails. */
  async function guarded(fn, btn = null) {
    if (btn) btn.disabled = true;
    try { await fn(); } catch (err) { toastFn(err.message, 'error'); }
    if (btn) btn.disabled = false;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CANVAS: strokes are kept as lines, so Undo can go all the way back
  // ═══════════════════════════════════════════════════════════════════════════
  function setupCanvas(canvas) {
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    canvasCtx = canvas.getContext('2d');
    canvasCtx.lineCap = 'round';
    canvasCtx.lineJoin = 'round';
    redraw();

    let penId = null; // one finger draws; a resting palm or second finger is ignored
    const getPos = e => {
      const rect = canvas.getBoundingClientRect();
      return [((e.clientX - rect.left) / rect.width) * CANVAS_W, ((e.clientY - rect.top) / rect.height) * CANVAS_H];
    };
    canvas.addEventListener('pointerdown', e => {
      if (penId !== null) return;
      e.preventDefault();
      penId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      const pt = getPos(e);
      strokes.push({ color: brushColor, size: brushSize, pts: [pt] });
      inkVersion += 1;
      drawLine(pt, pt, inkOf(strokes[strokes.length - 1]), brushSize);
    });
    canvas.addEventListener('pointermove', e => {
      const stroke = strokes[strokes.length - 1];
      if (e.pointerId !== penId || !stroke || !stroke.pts) return;
      e.preventDefault();
      const pt = getPos(e);
      drawLine(stroke.pts[stroke.pts.length - 1], pt, inkOf(stroke), stroke.size);
      stroke.pts.push(pt);
      inkVersion += 1;
    });
    const lift = e => { if (e.pointerId === penId) penId = null; };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
  }

  function drawLine(a, b, color, size) {
    canvasCtx.strokeStyle = color;
    canvasCtx.lineWidth = size;
    canvasCtx.beginPath();
    canvasCtx.moveTo(a[0], a[1]);
    canvasCtx.lineTo(b[0] + 0.01, b[1]); // a zero-length line draws nothing, and taps should leave a dot
    canvasCtx.stroke();
  }

  function visibleStrokes() {
    return strokes.slice(strokes.map(s => !!s.clear).lastIndexOf(true) + 1);
  }

  function inkOf(stroke) {
    return stroke.color === ERASER ? paperColor : stroke.color;
  }

  function hasInk() {
    return visibleStrokes().some(s => inkOf(s) !== paperColor);
  }

  function redraw() {
    canvasCtx.fillStyle = paperColor;
    canvasCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    visibleStrokes().forEach(s => s.pts.forEach((pt, i) => drawLine(s.pts[Math.max(0, i - 1)], pt, inkOf(s), s.size)));
  }

  /** The sketch also stays in this tab, so a reloaded page picks up where it left off. */
  function keepSketch(key) {
    try { sessionStorage.setItem('hw_sketch', JSON.stringify({ key, strokes, paper: paperColor })); } catch {}
  }

  function loadSketch(key) {
    try {
      const kept = JSON.parse(sessionStorage.getItem('hw_sketch'));
      if (key && kept.key === key) return { strokes: kept.strokes, paper: kept.paper || WHITE };
    } catch {}
    return { strokes: [], paper: WHITE };
  }

  function exportDrawing() {
    return canvasCtx.canvas.toDataURL('image/jpeg', 0.72);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  window.HW_DRAW = {
    init,
    reset,
    startSolo,
    startCouch,
    syncMultiplayer
  };
})();
