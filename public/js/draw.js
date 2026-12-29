/**
 * Tinsel-strations — Drawing + Word Telephone
 * Supports BOTH Live Multiplayer (SSE room) AND single-device Pass-the-Phone Couch Mode.
 */
(function () {
  const PALETTE = [
    '#231F1A', // Charcoal Ink
    '#B83B3A', // Cranberry
    '#1E4D3B', // Evergreen Pine
    '#C68B2C', // Honey Brass
    '#3B6E9C', // Winter Sky
    '#7D4F38', // Cocoa Brown
    '#D97B4A', // Gingerbread
    '#FFFFFF'  // Eraser / Snow
  ];
  const BRUSH_SIZES = [4, 9, 18];
  const REACTIONS = ['😂', '🎄', '🤯', '🎨', '❤️'];

  let apiFn = null;
  let toastFn = null;
  let confettiFn = null;
  let onExitFn = null;
  let spawnReactionFn = null;
  let refreshPortalFn = null;

  // Drawing canvas state
  let activeCanvas = null;
  let canvasCtx = null;
  let isDrawing = false;
  let lastPt = null;
  let strokeHistory = [];
  let brushColor = PALETTE[0];
  let brushSize = BRUSH_SIZES[1];
  let timerInterval = null;

  // Multiplayer state
  let mpRoom = null;
  let lastMpKey = null;

  // Couch (Pass-the-Phone) state
  let couch = null;

  function init(opts) {
    apiFn = opts.api;
    toastFn = opts.toast;
    confettiFn = opts.confetti;
    onExitFn = opts.onExit;
    spawnReactionFn = opts.spawnReaction;
    refreshPortalFn = opts.refreshPortal;
  }

  function clearTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  }

  function exitDraw() {
    clearTimer();
    couch = null;
    mpRoom = null;
    lastMpKey = null;
    if (onExitFn) onExitFn();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // COUCH PASS-THE-PHONE MODE
  // ═══════════════════════════════════════════════════════════════════════════
  function startCouch(names, timerSec, familyPrompts) {
    clearTimer();
    mpRoom = null;
    const colors = ['#1E4D3B', '#B83B3A', '#C68B2C', '#3B6E9C', '#7D4F38', '#4F6D5A', '#9C4A68', '#52606D'];
    const players = names.map((name, i) => ({
      id: `c${i}`,
      name,
      color: colors[i % colors.length]
    }));
    const n = players.length;
    const totalSteps = Math.max(3, Math.min(n, 8));
    couch = {
      players,
      timerSec: Number(timerSec) || 0,
      step: 0,
      turnIdx: 0,
      totalSteps,
      showCurtain: true,
      phase: 'play', // 'play' | 'reveal'
      revealChainIdx: 0,
      revealStepIdx: 0,
      prompts: [...(familyPrompts || []), ...window.HW_WORDS.TELESTRATIONS_PROMPTS],
      chains: players.map(p => ({
        ownerId: p.id,
        ownerName: p.name,
        ownerColor: p.color,
        savedToGallery: false,
        entries: []
      }))
    };
    renderCouch();
  }

  function renderCouch() {
    clearTimer();
    const root = document.getElementById('draw-content');
    if (!couch) return;

    if (couch.phase === 'reveal') {
      renderRevealTheater(root, {
        isCouch: true,
        isHost: true,
        chains: couch.chains,
        revealChainIdx: couch.revealChainIdx,
        revealStepIdx: couch.revealStepIdx,
        votes: {},
        onNextStep: () => {
          const ch = couch.chains[couch.revealChainIdx];
          if (couch.revealStepIdx + 1 < ch.entries.length) {
            couch.revealStepIdx += 1;
          } else if (couch.revealChainIdx + 1 < couch.chains.length) {
            couch.revealChainIdx += 1;
            couch.revealStepIdx = 0;
          } else {
            confettiFn();
            toastFn('That’s a wrap! Save your favorite chains to the Gallery!', 'success');
          }
          renderCouch();
        },
        onJumpChain: idx => {
          couch.revealChainIdx = idx;
          couch.revealStepIdx = 0;
          renderCouch();
        },
        onReact: emoji => spawnReactionFn(emoji),
        onSaveChain: async idx => {
          const ch = couch.chains[idx];
          if (!ch || ch.savedToGallery) return;
          ch.savedToGallery = true;
          try {
            await apiFn('/api/gallery', 'POST', {
              title: ch.entries[0]?.content || 'Holiday Masterpiece',
              ownerName: ch.ownerName,
              entries: ch.entries
            });
            toastFn('Saved to the Family Gallery! 🖼️', 'success');
            if (refreshPortalFn) refreshPortalFn();
          } catch (e) { toastFn(e.message, 'error'); }
          renderCouch();
        },
        onFinish: exitDraw
      });
      return;
    }

    const n = couch.players.length;
    const p = couch.players[couch.turnIdx];
    const step = couch.step;
    const stepType = step === 0 ? 'prompt' : (step % 2 === 1 ? 'draw' : 'caption');
    const chainIdx = (couch.turnIdx - step + n * 10) % n;
    const prevEntry = step > 0 ? couch.chains[chainIdx].entries[step - 1] : null;

    if (couch.showCurtain) {
      const actionLabel = stepType === 'prompt' ? 'write a prompt' : stepType === 'draw' ? 'draw a clue' : 'guess the drawing';
      root.innerHTML = `
        <div class="row-between">
          <span class="step-pill">Pass-the-Phone · Round ${step + 1} of ${couch.totalSteps}</span>
          <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Exit</button>
        </div>
        <div class="pass-curtain">
          <div style="font-size:2.4rem;">🎁</div>
          <p style="margin-bottom:4px; text-transform:uppercase; letter-spacing:0.1em; font-size:0.78rem;">Hand the device to</p>
          <h2>${escapeHtml(p.name)}</h2>
          <p>No peeking! You’re up to <strong>${actionLabel}</strong>.</p>
          <button id="curtain-ready-btn" class="btn btn-lg" style="background:#FAF6F0; color:var(--pine); font-weight:700;" type="button">
            I’m ${escapeHtml(p.name)} — Ready!
          </button>
        </div>
      `;
      root.querySelector('#draw-exit-btn').addEventListener('click', exitDraw);
      root.querySelector('#curtain-ready-btn').addEventListener('click', () => {
        couch.showCurtain = false;
        renderCouch();
      });
      return;
    }

    const submitCouch = (content) => {
      couch.chains[chainIdx].entries[step] = {
        type: stepType,
        content,
        authorId: p.id,
        authorName: p.name,
        authorColor: p.color
      };
      if (couch.turnIdx + 1 < n) {
        couch.turnIdx += 1;
        couch.showCurtain = true;
      } else if (couch.step + 1 < couch.totalSteps) {
        couch.step += 1;
        couch.turnIdx = 0;
        couch.showCurtain = true;
      } else {
        couch.phase = 'reveal';
        couch.revealChainIdx = 0;
        couch.revealStepIdx = 0;
      }
      renderCouch();
    };

    if (stepType === 'prompt') {
      renderPromptStep(root, {
        badge: `${p.name} · Step 1 of ${couch.totalSteps}`,
        starters: couch.prompts,
        onSubmit: submitCouch,
        onExit: exitDraw
      });
    } else if (stepType === 'draw') {
      renderDrawStep(root, {
        badge: `${p.name} · Sketch (${step + 1}/${couch.totalSteps})`,
        promptText: prevEntry ? prevEntry.content : 'Draw something festive!',
        endsAt: couch.timerSec > 0 ? Date.now() + couch.timerSec * 1000 : null,
        onSubmit: submitCouch,
        onExit: exitDraw
      });
    } else {
      renderCaptionStep(root, {
        badge: `${p.name} · Guess (${step + 1}/${couch.totalSteps})`,
        imageSrc: prevEntry ? prevEntry.content : '',
        onSubmit: submitCouch,
        onExit: exitDraw
      });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // LIVE MULTIPLAYER MODE
  // ═══════════════════════════════════════════════════════════════════════════
  function syncMultiplayer(roomState, myPlayerId) {
    mpRoom = roomState;
    couch = null;
    const root = document.getElementById('draw-content');
    const dr = roomState.draw;
    if (!dr) return;
    const isHost = roomState.hostId === myPlayerId;

    if (roomState.phase === 'draw_reveal') {
      clearTimer();
      renderRevealTheater(root, {
        isCouch: false,
        isHost,
        chains: dr.chains,
        revealChainIdx: dr.revealChainIdx,
        revealStepIdx: dr.revealStepIdx,
        votes: dr.votes || {},
        myId: myPlayerId,
        onNextStep: () => apiFn(`/api/rooms/${roomState.code}/draw/reveal`, 'POST', { playerId: myPlayerId }),
        onJumpChain: idx => apiFn(`/api/rooms/${roomState.code}/draw/reveal`, 'POST', { playerId: myPlayerId, jumpChain: idx }),
        onReact: emoji => apiFn(`/api/rooms/${roomState.code}/draw/react`, 'POST', { playerId: myPlayerId, emoji }),
        onVote: idx => apiFn(`/api/rooms/${roomState.code}/draw/vote`, 'POST', { playerId: myPlayerId, chainIdx: idx }),
        onSaveChain: async idx => {
          await apiFn(`/api/rooms/${roomState.code}/draw/save-chain`, 'POST', { playerId: myPlayerId, chainIdx: idx });
          toastFn('Saved to the Family Gallery! 🖼️', 'success');
          if (refreshPortalFn) refreshPortalFn();
        },
        onFinish: () => {
          if (isHost) apiFn(`/api/rooms/${roomState.code}/back-to-lobby`, 'POST', { playerId: myPlayerId });
          else exitDraw();
        }
      });
      return;
    }

    // Play phase
    if (dr.hasSubmitted) {
      clearTimer();
      const badges = roomState.players.map(pl => {
        const done = dr.submittedIds.includes(pl.id);
        return `<span class="wait-badge ${done ? 'done' : ''}">${done ? '✓' : '…'} ${escapeHtml(pl.name)}</span>`;
      }).join('');
      root.innerHTML = `
        <div class="row-between">
          <span class="step-pill">Room ${roomState.code} · Step ${dr.step + 1} of ${dr.totalSteps}</span>
          <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Leave</button>
        </div>
        <div class="card helper-center">
          <div style="font-size:2.4rem;">🎄</div>
          <h2 class="mt-1">Locked in!</h2>
          <p class="muted mt-1">Waiting for everyone else to finish this step…</p>
          <div class="waiting-list">${badges}</div>
          ${isHost ? `<button id="draw-force-next" class="btn btn-outline btn-sm mt-3" type="button">Skip Remaining &amp; Advance →</button>` : ''}
        </div>
      `;
      root.querySelector('#draw-exit-btn').addEventListener('click', exitDraw);
      const forceBtn = root.querySelector('#draw-force-next');
      if (forceBtn) forceBtn.addEventListener('click', () => apiFn(`/api/rooms/${roomState.code}/draw/force-next`, 'POST', { playerId: myPlayerId }));
      return;
    }

    // Don't blow away active canvas while the same step is still running & another player just submitted!
    const stepKey = `${roomState.code}-${dr.step}-${dr.stepStartedAt}`;
    if (lastMpKey === stepKey && document.getElementById('draw-submit-active')) {
      return;
    }
    lastMpKey = stepKey;

    const submitMp = async (content) => {
      try {
        await apiFn(`/api/rooms/${roomState.code}/draw/submit`, 'POST', { playerId: myPlayerId, content });
      } catch (err) { toastFn(err.message, 'error'); }
    };

    if (dr.stepType === 'prompt') {
      renderPromptStep(root, {
        badge: `Room ${roomState.code} · Prompt (1/${dr.totalSteps})`,
        starters: dr.starterPrompts || window.HW_WORDS.TELESTRATIONS_PROMPTS,
        onSubmit: submitMp,
        onExit: exitDraw
      });
    } else if (dr.stepType === 'draw') {
      renderDrawStep(root, {
        badge: `Room ${roomState.code} · Sketch (${dr.step + 1}/${dr.totalSteps})`,
        promptText: dr.prevEntry ? dr.prevEntry.content : 'Draw something festive!',
        endsAt: dr.stepEndsAt,
        onSubmit: submitMp,
        onExit: exitDraw
      });
    } else {
      renderCaptionStep(root, {
        badge: `Room ${roomState.code} · Guess (${dr.step + 1}/${dr.totalSteps})`,
        imageSrc: dr.prevEntry ? dr.prevEntry.content : '',
        onSubmit: submitMp,
        onExit: exitDraw
      });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP RENDERERS
  // ═══════════════════════════════════════════════════════════════════════════
  function renderPromptStep(root, opts) {
    root.innerHTML = `
      <div id="draw-submit-active" class="draw-header">
        <span class="step-pill">${escapeHtml(opts.badge)}</span>
        <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Exit</button>
      </div>
      <div class="card">
        <h2>Write a funny holiday prompt</h2>
        <p class="muted mt-1">Something delightfully hard to draw. Inside jokes strongly encouraged!</p>
        <input id="prompt-input" class="input mt-2" type="text" maxlength="90" placeholder="e.g. Santa failing a parallel park" autocomplete="off" />
        <div class="mt-2" style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="prompt-random-btn" class="btn btn-outline btn-sm" type="button">🎲 Surprise Me</button>
          <button id="prompt-submit-btn" class="btn btn-cranberry" type="button" style="margin-left:auto;">Lock In Prompt →</button>
        </div>
      </div>
    `;
    const input = root.querySelector('#prompt-input');
    root.querySelector('#draw-exit-btn').addEventListener('click', opts.onExit);
    root.querySelector('#prompt-random-btn').addEventListener('click', () => {
      const list = opts.starters || window.HW_WORDS.TELESTRATIONS_PROMPTS;
      input.value = list[Math.floor(Math.random() * list.length)];
      input.focus();
    });
    const doSubmit = () => {
      const val = input.value.trim();
      if (val.length < 2) {
        toastFn('Type a prompt (or tap Surprise Me)!', 'error');
        return;
      }
      opts.onSubmit(val);
    };
    root.querySelector('#prompt-submit-btn').addEventListener('click', doSubmit);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') doSubmit(); });
  }

  function renderDrawStep(root, opts) {
    brushColor = PALETTE[0];
    brushSize = BRUSH_SIZES[1];
    strokeHistory = [];

    root.innerHTML = `
      <div id="draw-submit-active" class="draw-header">
        <span class="step-pill">${escapeHtml(opts.badge)}</span>
        <div style="display:flex; gap:8px; align-items:center;">
          ${opts.endsAt ? `<span id="draw-timer-pill" class="timer-pill">--s</span>` : ''}
          <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Exit</button>
        </div>
      </div>

      <div class="prompt-banner">
        <small>Draw this prompt</small>
        <strong>${escapeHtml(opts.promptText)}</strong>
      </div>

      <div class="canvas-frame">
        <canvas id="draw-canvas"></canvas>
      </div>

      <div class="toolbar">
        <div class="swatches" id="draw-swatches"></div>
        <div class="brush-sizes" id="draw-sizes"></div>
        <div class="tool-actions">
          <button id="draw-undo-btn" class="btn btn-outline btn-sm" type="button">Undo</button>
          <button id="draw-clear-btn" class="btn btn-outline btn-sm" type="button">Clear</button>
        </div>
      </div>

      <button id="draw-done-btn" class="btn btn-cranberry btn-lg btn-block" type="button">
        Done Drawing →
      </button>
    `;

    root.querySelector('#draw-exit-btn').addEventListener('click', opts.onExit);
    setupCanvas(root.querySelector('#draw-canvas'));

    // Swatches
    const swWrap = root.querySelector('#draw-swatches');
    PALETTE.forEach((col, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch' + (i === 0 ? ' active' : '');
      btn.style.background = col;
      btn.title = col === '#FFFFFF' ? 'Eraser' : col;
      btn.addEventListener('click', () => {
        brushColor = col;
        swWrap.querySelectorAll('.swatch').forEach(s => s.classList.remove('active'));
        btn.classList.add('active');
      });
      swWrap.appendChild(btn);
    });

    // Brush sizes
    const szWrap = root.querySelector('#draw-sizes');
    BRUSH_SIZES.forEach((sz, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'size-btn' + (i === 1 ? ' active' : '');
      btn.innerHTML = `<span class="size-dot" style="width:${sz + 3}px; height:${sz + 3}px;"></span>`;
      btn.addEventListener('click', () => {
        brushSize = sz;
        szWrap.querySelectorAll('.size-btn').forEach(s => s.classList.remove('active'));
        btn.classList.add('active');
      });
      szWrap.appendChild(btn);
    });

    root.querySelector('#draw-undo-btn').addEventListener('click', () => {
      if (strokeHistory.length > 0) {
        strokeHistory.pop();
        restoreCanvasSnapshot(strokeHistory[strokeHistory.length - 1] || null);
      }
    });

    root.querySelector('#draw-clear-btn').addEventListener('click', () => {
      fillCanvasWhite();
      strokeHistory = [];
    });

    let submitted = false;
    const finish = () => {
      if (submitted) return;
      submitted = true;
      clearTimer();
      opts.onSubmit(exportCompactPng());
    };
    root.querySelector('#draw-done-btn').addEventListener('click', finish);

    if (opts.endsAt) {
      const pill = root.querySelector('#draw-timer-pill');
      const tick = () => {
        const left = Math.max(0, Math.ceil((opts.endsAt - Date.now()) / 1000));
        if (pill) {
          pill.textContent = `${left}s`;
          pill.classList.toggle('urgent', left <= 10);
        }
        if (left <= 0) finish();
      };
      tick();
      timerInterval = setInterval(tick, 500);
    }
  }

  function renderCaptionStep(root, opts) {
    root.innerHTML = `
      <div id="draw-submit-active" class="draw-header">
        <span class="step-pill">${escapeHtml(opts.badge)}</span>
        <button id="draw-exit-btn" class="btn btn-ghost btn-sm" type="button">← Exit</button>
      </div>
      <div class="card">
        <h2>What on earth is this?</h2>
        <p class="muted mt-1">Guess the drawing in words—be bold, be literal, or be hilarious.</p>
        <div class="canvas-frame mt-2" style="background:#fff; padding:8px; text-align:center;">
          ${opts.imageSrc
            ? `<img src="${opts.imageSrc}" alt="Previous player's sketch" style="margin:0 auto; max-height:360px; object-fit:contain;" />`
            : `<p class="muted" style="padding:48px 0;">(Looks like they drew invisible snow!)</p>`}
        </div>
        <div class="inline-form mt-2">
          <input id="caption-input" class="input" type="text" maxlength="90" placeholder="Type your best guess…" autocomplete="off" />
          <button id="caption-submit-btn" class="btn btn-pine" type="button">Submit Guess</button>
        </div>
      </div>
    `;
    const input = root.querySelector('#caption-input');
    root.querySelector('#draw-exit-btn').addEventListener('click', opts.onExit);
    const go = () => {
      const val = input.value.trim();
      if (!val) { toastFn('Enter a guess first!', 'error'); return; }
      opts.onSubmit(val);
    };
    root.querySelector('#caption-submit-btn').addEventListener('click', go);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    input.focus();
  }

  function renderRevealTheater(root, opts) {
    const chain = opts.chains[opts.revealChainIdx];
    if (!chain) return;
    const shownEntries = chain.entries.slice(0, opts.revealStepIdx + 1);
    const atEndOfChain = opts.revealStepIdx + 1 >= chain.entries.length;
    const atVeryEnd = atEndOfChain && opts.revealChainIdx + 1 >= opts.chains.length;

    const voteCounts = {};
    Object.values(opts.votes || {}).forEach(idx => { voteCounts[idx] = (voteCounts[idx] || 0) + 1; });
    const myVote = opts.myId ? opts.votes?.[opts.myId] : null;

    const tabs = opts.chains.map((c, idx) => `
      <button class="btn btn-sm ${idx === opts.revealChainIdx ? 'btn-pine' : 'btn-outline'}" data-jump="${idx}" type="button">
        ${escapeHtml(c.ownerName)}${voteCounts[idx] ? ` (${voteCounts[idx]}★)` : ''}
      </button>
    `).join('');

    const stepsHtml = shownEntries.map((e, i) => `
      <div class="chain-step">
        <div class="chain-step-meta">
          <span class="avatar-dot" style="background:${e.authorColor || '#1E4D3B'}; width:22px; height:22px; font-size:0.7rem;">${e.type === 'draw' ? '🎨' : '💬'}</span>
          <strong>${escapeHtml(e.authorName || 'Player')}</strong>
          <span>· ${e.type === 'prompt' ? 'Original Prompt' : e.type === 'draw' ? 'Sketched' : 'Guessed'}</span>
        </div>
        ${e.type === 'draw'
          ? (e.content ? `<img src="${e.content}" alt="Drawing by ${escapeHtml(e.authorName)}" />` : `<p class="muted">(blank canvas)</p>`)
          : `<div class="chain-step-text">“${escapeHtml(e.content)}”</div>`}
      </div>
    `).join('');

    root.innerHTML = `
      <div class="draw-header">
        <div>
          <span class="step-pill">🎭 Reveal Theater · Chain ${opts.revealChainIdx + 1} of ${opts.chains.length}</span>
          <h2 class="mt-1">${escapeHtml(chain.ownerName)}’s Chain</h2>
        </div>
        <button id="reveal-exit-btn" class="btn btn-ghost btn-sm" type="button">${opts.isCouch ? 'Finish' : 'Back to Lobby'}</button>
      </div>

      <div style="display:flex; gap:6px; flex-wrap:wrap;">${opts.isHost ? tabs : ''}</div>

      <div class="reveal-chain">${stepsHtml}</div>

      <div class="reaction-bar mt-1">
        ${REACTIONS.map(em => `<button class="react-btn" data-react="${em}" type="button">${em}</button>`).join('')}
      </div>

      <div class="card" style="display:flex; gap:10px; justify-content:space-between; align-items:center; flex-wrap:wrap; padding:14px 18px;">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${atEndOfChain ? `<button id="reveal-save-btn" class="btn btn-brass btn-sm" type="button" ${chain.savedToGallery ? 'disabled' : ''}>${chain.savedToGallery ? '✓ Saved to Gallery' : '🖼️ Save Chain'}</button>` : ''}
          ${(!opts.isCouch && atEndOfChain) ? `<button id="reveal-vote-btn" class="btn ${myVote === opts.revealChainIdx ? 'btn-cranberry' : 'btn-outline'} btn-sm" type="button">${myVote === opts.revealChainIdx ? '★ Voted Favorite' : '☆ Vote Best Chain'}</button>` : ''}
        </div>
        ${opts.isHost
          ? (atVeryEnd
              ? `<button id="reveal-finish-btn" class="btn btn-pine" type="button">Finish Game Night</button>`
              : `<button id="reveal-next-btn" class="btn btn-pine" type="button">${atEndOfChain ? 'Next Chain →' : 'Reveal Next Step →'}</button>`)
          : `<span class="muted">Host is revealing step by step…</span>`}
      </div>
    `;

    root.querySelector('#reveal-exit-btn').addEventListener('click', opts.onFinish);
    root.querySelectorAll('[data-jump]').forEach(btn => {
      btn.addEventListener('click', () => opts.onJumpChain(Number(btn.dataset.jump)));
    });
    root.querySelectorAll('[data-react]').forEach(btn => {
      btn.addEventListener('click', () => opts.onReact(btn.dataset.react));
    });
    const nextBtn = root.querySelector('#reveal-next-btn');
    if (nextBtn) nextBtn.addEventListener('click', opts.onNextStep);
    const finBtn = root.querySelector('#reveal-finish-btn');
    if (finBtn) finBtn.addEventListener('click', opts.onFinish);
    const saveBtn = root.querySelector('#reveal-save-btn');
    if (saveBtn) saveBtn.addEventListener('click', () => opts.onSaveChain(opts.revealChainIdx));
    const voteBtn = root.querySelector('#reveal-vote-btn');
    if (voteBtn) voteBtn.addEventListener('click', () => opts.onVote(opts.revealChainIdx));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SMOOTH HIGH-DPI CANVAS
  // ═══════════════════════════════════════════════════════════════════════════
  function setupCanvas(canvas) {
    activeCanvas = canvas;
    canvasCtx = canvas.getContext('2d');
    const logicalW = 640;
    const logicalH = 480;
    canvas.width = logicalW;
    canvas.height = logicalH;
    fillCanvasWhite();

    const getPos = e => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * logicalW,
        y: ((e.clientY - rect.top) / rect.height) * logicalH
      };
    };

    const startStroke = e => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      isDrawing = true;
      lastPt = getPos(e);
      canvasCtx.beginPath();
      canvasCtx.fillStyle = brushColor;
      canvasCtx.arc(lastPt.x, lastPt.y, brushSize / 2, 0, Math.PI * 2);
      canvasCtx.fill();
    };

    const moveStroke = e => {
      if (!isDrawing) return;
      e.preventDefault();
      const pt = getPos(e);
      canvasCtx.beginPath();
      canvasCtx.strokeStyle = brushColor;
      canvasCtx.lineWidth = brushSize;
      canvasCtx.lineCap = 'round';
      canvasCtx.lineJoin = 'round';
      canvasCtx.moveTo(lastPt.x, lastPt.y);
      canvasCtx.lineTo(pt.x, pt.y);
      canvasCtx.stroke();
      lastPt = pt;
    };

    const endStroke = e => {
      if (!isDrawing) return;
      isDrawing = false;
      try { strokeHistory.push(canvas.toDataURL('image/png')); } catch {}
      if (strokeHistory.length > 20) strokeHistory.shift();
    };

    canvas.addEventListener('pointerdown', startStroke);
    canvas.addEventListener('pointermove', moveStroke);
    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);
    canvas.addEventListener('pointerleave', endStroke);
  }

  function fillCanvasWhite() {
    if (!canvasCtx || !activeCanvas) return;
    canvasCtx.fillStyle = '#FFFFFF';
    canvasCtx.fillRect(0, 0, activeCanvas.width, activeCanvas.height);
  }

  function restoreCanvasSnapshot(dataUrl) {
    fillCanvasWhite();
    if (!dataUrl || !activeCanvas) return;
    const img = new Image();
    img.onload = () => canvasCtx.drawImage(img, 0, 0, activeCanvas.width, activeCanvas.height);
    img.src = dataUrl;
  }

  function exportCompactPng() {
    if (!activeCanvas) return '';
    return activeCanvas.toDataURL('image/jpeg', 0.72);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  window.HW_DRAW = {
    init,
    startCouch,
    syncMultiplayer
  };
})();
