/**
 * Hearth & Word — Main Portal Controller
 */
(function () {
  const EMOJIS = ['🎄', '🧣', '🦌', '☕', '🎁', '⛄', '✨', '🍪', '🔔', '🦉', '🍷', '🎿'];
  const COLORS = ['#1E4D3B', '#B83B3A', '#C68B2C', '#3B6E9C', '#7D4F38', '#4F6D5A', '#9C4A68', '#52606D'];

  // Typical game length for 2 to 6 players, from simulated games at 4 seconds a roll
  const ENOJES_MINUTES = { 2: [5, 7, 10, 15, 20], 4: [10, 20, 35, 55, 85] };

  let profile = loadProfile();
  let portalData = { familyWords: [], familyPrompts: [], leaderboard: [], gallery: [], dailyMeta: null, dailySolvers: [] };
  let activeRoomCode = null;
  let activePlayerId = null;
  let activeRoomState = null;
  let sse = null;
  let deferredInstallPrompt = null;

  // ── API Helper ──
  async function api(path, method = 'GET', body = null) {
    const opts = { method, headers: {} };
    if (body !== null) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  // ── Profile Storage ──
  function loadProfile() {
    try {
      const raw = localStorage.getItem('hw_profile');
      if (raw) return JSON.parse(raw);
    } catch {}
    return { name: '', emoji: '🎄', color: '#1E4D3B' };
  }
  function saveProfile(p) {
    profile = p;
    try { localStorage.setItem('hw_profile', JSON.stringify(p)); } catch {}
    renderProfileChip();
  }
  function renderProfileChip() {
    const av = document.getElementById('profile-avatar');
    const nm = document.getElementById('profile-name');
    av.textContent = profile.emoji || '🎄';
    av.style.background = profile.color || '#1E4D3B';
    nm.textContent = profile.name || 'Set Name';
  }

  function ensureProfile(callback) {
    if (profile.name && profile.name.trim()) {
      callback();
    } else {
      openProfileModal(callback);
    }
  }

  let pendingProfileCb = null;
  function openProfileModal(cb = null) {
    pendingProfileCb = cb;
    document.getElementById('input-player-name').value = profile.name || '';
    const ep = document.getElementById('emoji-picker');
    ep.innerHTML = '';
    let selEmoji = profile.emoji || EMOJIS[0];
    EMOJIS.forEach(em => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'emoji-opt' + (em === selEmoji ? ' active' : '');
      b.textContent = em;
      b.addEventListener('click', () => {
        selEmoji = em;
        ep.querySelectorAll('.emoji-opt').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        b.dataset.selected = '1';
      });
      if (em === selEmoji) b.dataset.selected = '1';
      ep.appendChild(b);
    });

    const cp = document.getElementById('color-picker');
    cp.innerHTML = '';
    let selColor = profile.color || COLORS[0];
    COLORS.forEach(col => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch' + (col === selColor ? ' active' : '');
      b.style.background = col;
      b.addEventListener('click', () => {
        selColor = col;
        cp.querySelectorAll('.swatch').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
      });
      cp.appendChild(b);
    });

    document.getElementById('modal-profile').dataset.emoji = selEmoji;
    document.getElementById('modal-profile').dataset.color = selColor;
    ep.onclick = e => { if (e.target.classList.contains('emoji-opt')) document.getElementById('modal-profile').dataset.emoji = e.target.textContent; };
    cp.onclick = e => {
      if (e.target.classList.contains('swatch')) {
        const idx = Array.from(cp.children).indexOf(e.target);
        if (idx >= 0) document.getElementById('modal-profile').dataset.color = COLORS[idx];
      }
    };

    document.getElementById('modal-profile').classList.add('open');
    setTimeout(() => document.getElementById('input-player-name').focus(), 50);
  }

  // ── Views ──
  function showView(name) {
    const el = document.getElementById(`view-${name}`);
    window.HW_MUSIC.setLobby(name === 'lobby');
    // Live room updates re-show the current view; don't yank the player's scroll
    if (el && el.classList.contains('active')) return;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    if (el) el.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ── Toasts, Confetti & Reactions ──
  function toast(text, tone = '') {
    const wrap = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = 'toast' + (tone ? ` ${tone}` : '');
    el.textContent = text;
    wrap.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 220); }, 2800);
  }

  function spawnReaction(emoji) {
    const el = document.createElement('div');
    el.className = 'floating-reaction';
    el.textContent = emoji;
    el.style.left = `${15 + Math.random() * 70}%`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1900);
  }

  function burstConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#1E4D3B', '#B83B3A', '#C68B2C', '#FAF6F0', '#5C8FB8'];
    const pieces = Array.from({ length: 70 }, () => ({
      x: canvas.width / 2 + (Math.random() - 0.5) * 160,
      y: canvas.height * 0.35,
      vx: (Math.random() - 0.5) * 14,
      vy: -Math.random() * 11 - 4,
      size: 6 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));
    let frames = 0;
    function frame() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(p => {
        p.x += p.vx; p.y += p.vy; p.vy += 0.34; p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      });
      if (++frames < 110) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(frame);
  }

  // ── Portal Data Refresh ──
  async function refreshPortal() {
    try {
      const today = new Date().toLocaleDateString('en-CA');
      portalData = await api(`/api/portal?date=${today}`);
      renderDailyCard();
      renderLeaderboard();
      renderWordPack();
      renderGallery();
    } catch (err) {
      console.warn('Portal refresh failed:', err.message);
    }
  }

  function renderDailyCard() {
    const today = new Date().toLocaleDateString('en-CA');
    const prog = window.HW_ELFLE.loadDailyProgress(today);
    const meta = document.getElementById('daily-feature-meta');
    const btn = document.getElementById('home-play-daily-btn');
    if (portalData.dailyMeta) {
      meta.textContent = `Daily Elf-le #${portalData.dailyMeta.dayNum} · ${today}`;
    }
    if (prog && (prog.solved || prog.failed)) {
      btn.textContent = prog.solved ? `Solved in ${prog.guesses.length}/6 · View Grid` : 'Finished · View Word';
    } else {
      btn.textContent = 'Play Daily Elf-le';
    }
  }

  function renderLeaderboard() {
    const list = document.getElementById('leaderboard-list');
    const badge = document.getElementById('daily-solvers-badge');
    const solvers = portalData.dailySolvers || [];
    if (solvers.length > 0) {
      badge.style.display = 'inline-flex';
      badge.textContent = `${solvers.length} played today’s Elf-le`;
    } else {
      badge.style.display = 'none';
    }

    const lb = portalData.leaderboard || [];
    if (lb.length === 0) {
      list.innerHTML = `<div class="helper-center muted">No scores yet! Finish today’s Daily Elf-le or start a game night to claim the first trophy.</div>`;
      return;
    }
    list.innerHTML = lb.map((e, i) => `
      <div class="lb-row">
        <span class="lb-rank">${i === 0 ? '👑' : i + 1}</span>
        <div>
          <div class="lb-name">${escapeHtml(e.name)}</div>
          <div class="lb-stats">
            <span>🔥 ${e.dailyStreak || 0} streak</span>
            <span>🟩 ${e.elfleWins || 0} race wins</span>
            <span>🎨 ${e.telestrationsAwards || 0} awards</span>
            <span>🎲 ${e.enojesWins || 0} board wins</span>
            <span>🎅 ${e.catsWins || 0} category wins</span>
            <span>🥛 ${e.gridWins || 0} grid wins</span>
            <span>🃏 ${e.pokerWins || 0} poker wins</span>
          </div>
        </div>
        <strong style="font-family:var(--font-mono); font-size:0.9rem; color:var(--pine);">${(e.dailySolved || 0)} daily</strong>
      </div>
    `).join('');
  }

  function renderWordPack() {
    const wl = document.getElementById('custom-words-list');
    wl.innerHTML = (portalData.familyWords || []).map(w => `
      <span class="word-chip mono">${escapeHtml(w)} <button class="chip-x" data-del-word="${escapeHtml(w)}" type="button" aria-label="Remove ${escapeHtml(w)}">×</button></span>
    `).join('') || `<span class="muted">No custom words yet — add family nicknames or inside jokes!</span>`;

    const pl = document.getElementById('custom-prompts-list');
    pl.innerHTML = (portalData.familyPrompts || []).map(p => `
      <span class="word-chip">${escapeHtml(p)} <button class="chip-x" data-del-prompt="${escapeHtml(p)}" type="button" aria-label="Remove prompt">×</button></span>
    `).join('') || `<span class="muted">No custom prompts yet.</span>`;

    wl.querySelectorAll('[data-del-word]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await api('/api/words', 'DELETE', { type: 'word', value: btn.dataset.delWord });
        refreshPortal();
      });
    });
    pl.querySelectorAll('[data-del-prompt]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await api('/api/words', 'DELETE', { type: 'prompt', value: btn.dataset.delPrompt });
        refreshPortal();
      });
    });
  }

  function renderGallery() {
    const grid = document.getElementById('gallery-grid');
    const items = portalData.gallery || [];
    if (items.length === 0) {
      grid.innerHTML = `<div class="helper-center muted" style="grid-column:1/-1;">No saved chains yet! Finish a round of <strong>Tinsel-strations</strong> and hit “Save Chain” to hang masterpieces here.</div>`;
      return;
    }
    grid.innerHTML = items.map((g, idx) => {
      const firstImg = (g.entries || []).find(e => e.type === 'draw' && e.content);
      return `
        <div class="gallery-card" data-gallery-idx="${idx}">
          <div class="gallery-thumb">
            ${firstImg ? `<img src="${escapeHtml(firstImg.content)}" alt="${escapeHtml(g.title)}" />` : `<span class="muted">Sketch</span>`}
          </div>
          <div class="gallery-caption">
            <strong>“${escapeHtml(g.title)}”</strong>
            <span>Started by ${escapeHtml(g.ownerName)} · ${g.entries?.length || 0} steps</span>
          </div>
        </div>
      `;
    }).join('');
    grid.querySelectorAll('[data-gallery-idx]').forEach(card => {
      card.addEventListener('click', () => openGalleryModal(items[Number(card.dataset.galleryIdx)]));
    });
  }

  function openGalleryModal(item) {
    if (!item) return;
    document.getElementById('gallery-modal-title').textContent = `“${item.title}”`;
    document.getElementById('gallery-modal-body').innerHTML = (item.entries || []).map(e => `
      <div class="chain-step">
        <div class="chain-step-meta">
          <strong>${escapeHtml(e.authorName || 'Player')}</strong> · ${e.type === 'prompt' ? 'Prompt' : e.type === 'draw' ? 'Sketch' : 'Guess'}
        </div>
        ${e.type === 'draw'
          ? (e.content ? `<img src="${escapeHtml(e.content)}" alt="Drawing" />` : `<span class="muted">(missed this turn)</span>`)
          : e.skipped ? `<span class="muted">(missed this turn)</span>` : `<div class="chain-step-text">“${escapeHtml(e.content)}”</div>`}
      </div>
    `).join('');
    document.getElementById('modal-gallery').classList.add('open');
  }

  // ── Multiplayer Room Management ──
  async function createRoom(preferredGame = 'elfle') {
    ensureProfile(async () => {
      try {
        const res = await api('/api/rooms', 'POST', {
          name: profile.name,
          color: profile.color,
          emoji: profile.emoji,
          game: preferredGame
        });
        connectRoom(res.code, res.playerId, res.state);
        toast(`Room ${res.code} created! Share the code with family.`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  function loadLastSeat(code) {
    try {
      const seat = JSON.parse(localStorage.getItem('hw_last_seat'));
      return seat && seat.code === code ? seat.playerId : null;
    } catch { return null; }
  }

  async function joinRoom(codeRaw) {
    const code = String(codeRaw || '').trim().toUpperCase();
    if (code.length !== 4) { toast('Enter a 4-letter room code.', 'error'); return; }
    ensureProfile(async () => {
      try {
        const savedPid = sessionStorage.getItem(`hw_pid_${code}`) || null;
        const res = await api(`/api/rooms/${code}/join`, 'POST', {
          name: profile.name,
          color: profile.color,
          emoji: profile.emoji,
          playerId: savedPid,
          lastPlayerId: loadLastSeat(code)
        });
        connectRoom(res.code, res.playerId, res.state);
        toast(`Joined Room ${res.code}!`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  function connectRoom(code, playerId, initialState) {
    if (sse) { sse.close(); sse = null; }
    activeRoomCode = code;
    activePlayerId = playerId;
    sessionStorage.setItem(`hw_pid_${code}`, playerId);
    try { localStorage.setItem('hw_last_seat', JSON.stringify({ code, playerId })); } catch {}

    document.getElementById('header-room-chip').style.display = 'inline-flex';
    document.getElementById('header-room-code').textContent = code;

    const newUrl = new URL(window.location.href);
    newUrl.searchParams.set('room', code);
    window.history.replaceState({}, '', newUrl.toString());

    activeRoomState = null;
    handleRoomState(initialState);
    openStream();
  }

  function openStream() {
    if (sse) sse.close();
    const code = activeRoomCode;
    const playerId = activePlayerId;
    sse = new EventSource(`/api/rooms/${code}/stream?playerId=${encodeURIComponent(playerId)}`);
    sse.addEventListener('state', e => {
      handleRoomState(JSON.parse(e.data));
    });
    sse.addEventListener('error', () => {
      if (sse && sse.readyState === EventSource.CLOSED) setTimeout(resyncRoom, 1500);
    });
    sse.addEventListener('toast', e => {
      const d = JSON.parse(e.data);
      toast(d.text, d.tone);
    });
    sse.addEventListener('snowball', e => {
      window.HW_ELFLE.applySnowballNotice(JSON.parse(e.data), activePlayerId);
    });
    sse.addEventListener('grid-count', e => {
      window.HW_GRID.applyCount(JSON.parse(e.data));
    });
    sse.addEventListener('reaction', e => {
      spawnReaction(JSON.parse(e.data).emoji);
    });
  }

  // The stream reconnects by itself after a hiccup, but not once the server has said no
  // (room gone after a restart) or while a phone was asleep. Ask directly in those cases.
  async function resyncRoom() {
    const code = activeRoomCode;
    const playerId = activePlayerId;
    if (!code) return;
    let res;
    try { res = await fetch(`/api/rooms/${code}?playerId=${encodeURIComponent(playerId)}`); } catch { return; }
    const data = await res.json().catch(() => null);
    if (activeRoomCode !== code || activePlayerId !== playerId) return;
    if (res.status === 404 || (res.ok && data && !data.state.players.some(p => p.id === playerId))) {
      closeRoom();
      toast(`Room ${code} has ended. Start a new one to keep playing!`, 'error');
    } else if (res.ok && data) {
      handleRoomState(data.state);
      if (!sse || sse.readyState === EventSource.CLOSED) openStream();
    }
  }

  function leaveRoom() {
    if (activeRoomCode) api(`/api/rooms/${activeRoomCode}/leave`, 'POST', { playerId: activePlayerId }).catch(() => {});
    closeRoom();
  }

  function closeRoom() {
    if (sse) { sse.close(); sse = null; }
    if (activeRoomCode) {
      sessionStorage.removeItem(`hw_pid_${activeRoomCode}`);
      try { localStorage.removeItem('hw_last_seat'); } catch {}
    }
    window.HW_DRAW.reset();
    window.HW_ENOJES.reset();
    window.HW_CATS.reset();
    window.HW_GRID.reset();
    window.HW_POKER.reset();
    activeRoomCode = null;
    activePlayerId = null;
    activeRoomState = null;
    document.getElementById('header-room-chip').style.display = 'none';
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.delete('room');
    window.history.replaceState({}, '', newUrl.toString());
    showView('home');
    refreshPortal();
  }

  function handleRoomState(rs) {
    // Replies and the live stream can arrive out of order; never step backwards
    if (!activeRoomCode || rs.code !== activeRoomCode) return;
    if (activeRoomState && rs.rev < activeRoomState.rev) return;
    activeRoomState = rs;
    if (rs.phase === 'lobby') {
      renderLobby(rs);
      showView('lobby');
      window.HW_MUSIC.setLobby(true, rs.hostId === activePlayerId);
    } else if (rs.phase.startsWith('elfle_')) {
      showView('elfle');
      window.HW_ELFLE.syncMultiplayer(rs, activePlayerId);
    } else if (rs.phase.startsWith('draw_')) {
      showView('draw');
      window.HW_DRAW.syncMultiplayer(rs, activePlayerId);
    } else if (rs.phase.startsWith('enojes_')) {
      showView('enojes');
      window.HW_ENOJES.syncMultiplayer(rs, activePlayerId);
    } else if (rs.phase.startsWith('cats_')) {
      showView('cats');
      window.HW_CATS.syncMultiplayer(rs, activePlayerId);
    } else if (rs.phase.startsWith('grid_')) {
      showView('grid');
      window.HW_GRID.syncMultiplayer(rs, activePlayerId);
    } else if (rs.phase.startsWith('poker_')) {
      showView('poker');
      window.HW_POKER.syncMultiplayer(rs, activePlayerId);
    }
  }

  function renderLobby(rs) {
    const isHost = rs.hostId === activePlayerId;
    document.getElementById('lobby-room-code').textContent = rs.code;
    document.getElementById('lobby-player-count').textContent = `(${rs.players.length})`;

    const roster = document.getElementById('lobby-roster');
    roster.innerHTML = rs.players.map(p => `
      <div class="roster-card ${p.connected ? '' : 'offline'}">
        <span class="roster-avatar" style="background:${p.color};">${p.emoji}</span>
        <div class="roster-info">
          <strong>${escapeHtml(p.name)}${p.id === activePlayerId ? ' (You)' : ''}</strong>
          <span>${p.id === rs.hostId ? '👑 Host' : p.connected ? 'Ready' : 'Reconnecting…'}</span>
        </div>
      </div>
    `).join('');

    const { game } = rs.settings;
    for (const [id, name] of [['elfle', 'elfle'], ['draw', 'telestrations'], ['enojes', 'enojes'], ['cats', 'cats'], ['grid', 'grid'], ['poker', 'poker']]) {
      document.getElementById(`set-game-${id}`).classList.toggle('active', game === name);
      document.getElementById(`settings-${id}`).style.display = game === name ? '' : 'none';
    }
    document.getElementById('set-elfle-rounds').value = String(rs.settings.elfleRounds || 3);
    document.getElementById('set-elfle-snowballs').checked = !!rs.settings.snowballs;
    document.getElementById('set-draw-timer').value = String(rs.settings.drawTimer ?? 60);
    document.getElementById('set-enojes-pieces').value = String(rs.settings.enojesPieces);
    document.getElementById('set-enojes-exit').value = String(rs.settings.enojesExit);
    document.getElementById('set-enojes-bots').value = String(rs.settings.enojesBots);

    document.getElementById('set-cats-rounds').value = String(rs.settings.catsRounds);
    document.getElementById('set-cats-timer').value = String(rs.settings.catsTimer);
    document.getElementById('set-grid-rounds').value = String(rs.settings.gridRounds);
    document.getElementById('set-grid-timer').value = String(rs.settings.gridTimer);
    document.getElementById('set-grid-shared').value = rs.settings.gridShared ? 'yes' : 'no';

    document.getElementById('set-poker-every').value = String(rs.settings.pokerEvery);
    document.getElementById('set-poker-bots').value = String(rs.settings.pokerBots);

    ['set-game-elfle', 'set-game-draw', 'set-game-enojes', 'set-game-cats', 'set-cats-rounds', 'set-cats-timer', 'set-game-grid', 'set-grid-rounds', 'set-grid-timer', 'set-grid-shared', 'set-game-poker', 'set-poker-every', 'set-poker-bots', 'set-elfle-rounds', 'set-elfle-snowballs', 'set-draw-timer',
      'set-enojes-pieces', 'set-enojes-exit', 'set-enojes-bots'].forEach(id => {
      document.getElementById(id).disabled = !isHost;
    });
    document.getElementById('lobby-start-btn').style.display = isHost ? '' : 'none';
    document.getElementById('lobby-nonhost-msg').style.display = isHost ? 'none' : '';
    document.getElementById('lobby-host-note').textContent = isHost ? 'You’re the host — pick the game and press Start!' : 'The host is picking tonight’s game.';
    const startBtn = document.getElementById('lobby-start-btn');
    const seated = rs.players.filter(p => p.connected).length + ({ enojes: rs.settings.enojesBots, poker: rs.settings.pokerBots }[game] || 0);
    const atTable = Math.min(Math.max(seated, 2), 6);
    document.getElementById('enojes-length').textContent = `About ${ENOJES_MINUTES[rs.settings.enojesPieces][atTable - 2]} minutes with ${atTable} players.`;
    const needsFriend = game !== 'elfle' && seated < 2;
    startBtn.disabled = needsFriend;
    startBtn.textContent = needsFriend ? 'Waiting for 1 more player…' : 'Start Game';
  }

  async function updateRoomSetting(patch) {
    if (!activeRoomCode || !activePlayerId) return;
    await api(`/api/rooms/${activeRoomCode}/settings`, 'POST', { playerId: activePlayerId, ...patch });
  }

  async function copyShareLink(code = null) {
    const u = new URL(window.location.origin);
    if (code) u.searchParams.set('room', code);
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: 'Hearth & Word', text: code ? `Come play with us! Room ${code}` : 'Family game night!', url: u.toString() });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(u.toString());
      toast(code ? `Invite link for Room ${code} copied!` : 'Portal invite link copied!', 'success');
    } catch {
      toast(`Share: ${u.toString()}`, 'success');
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ── Boot ──
  window.HW_APP = {
    getPlayerId: () => activePlayerId,
    getFamilyWords: () => portalData.familyWords || [],
    getFamilyPrompts: () => portalData.familyPrompts || []
  };

  document.addEventListener('DOMContentLoaded', () => {
    renderProfileChip();

    window.HW_ELFLE.init({
      api, toast, confetti: burstConfetti,
      getProfile: () => profile,
      refreshPortal,
      onExit: () => {
        if (activeRoomState && activeRoomState.phase.startsWith('elfle_')) {
          if (activeRoomState.hostId === activePlayerId) {
            api(`/api/rooms/${activeRoomCode}/back-to-lobby`, 'POST', { playerId: activePlayerId });
          } else {
            leaveRoom();
          }
        } else {
          showView('home');
          refreshPortal();
        }
      }
    });

    window.HW_DRAW.init({
      api, toast, confetti: burstConfetti, spawnReaction, refreshPortal,
      onState: handleRoomState,
      onExit: () => {
        if (activeRoomState && activeRoomState.phase.startsWith('draw_')) leaveRoom();
        else { showView('home'); refreshPortal(); }
      }
    });

    window.HW_ENOJES.init({
      api, toast, confetti: burstConfetti,
      onState: handleRoomState,
      onExit: () => {
        if (activeRoomState && activeRoomState.phase.startsWith('enojes_')) leaveRoom();
        else { showView('home'); refreshPortal(); }
      }
    });

    window.HW_CATS.init({
      api, toast, confetti: burstConfetti,
      onState: handleRoomState,
      onExit: () => {
        if (activeRoomState && activeRoomState.phase.startsWith('cats_')) leaveRoom();
        else { showView('home'); refreshPortal(); }
      }
    });

    window.HW_GRID.init({
      api, toast, confetti: burstConfetti,
      onState: handleRoomState,
      onExit: () => {
        if (activeRoomState && activeRoomState.phase.startsWith('grid_')) leaveRoom();
        else { showView('home'); refreshPortal(); }
      }
    });

    window.HW_POKER.init({
      api, toast, confetti: burstConfetti,
      onState: handleRoomState,
      onExit: () => {
        if (activeRoomState && activeRoomState.phase.startsWith('poker_')) leaveRoom();
        else { showView('home'); refreshPortal(); }
      }
    });

    // Header actions
    document.getElementById('brand-home-btn').addEventListener('click', () => { showView('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); refreshPortal(); });
    document.getElementById('header-room-chip').addEventListener('click', () => { if (activeRoomState) handleRoomState(activeRoomState); });
    document.getElementById('profile-btn').addEventListener('click', () => openProfileModal());

    // Profile modal
    document.getElementById('profile-cancel-btn').addEventListener('click', () => document.getElementById('modal-profile').classList.remove('open'));
    document.getElementById('profile-save-btn').addEventListener('click', () => {
      const name = document.getElementById('input-player-name').value.trim();
      if (!name) { toast('Please enter a name!', 'error'); return; }
      const modal = document.getElementById('modal-profile');
      saveProfile({ name, emoji: modal.dataset.emoji || '🎄', color: modal.dataset.color || '#1E4D3B' });
      modal.classList.remove('open');
      toast(`Welcome, ${name}!`, 'success');
      if (pendingProfileCb) { const cb = pendingProfileCb; pendingProfileCb = null; cb(); }
    });

    // Home actions
    document.getElementById('home-create-room-btn').addEventListener('click', () => createRoom('elfle'));
    document.getElementById('home-join-room-btn').addEventListener('click', () => joinRoom(document.getElementById('home-join-code').value));
    document.getElementById('home-join-code').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(e.target.value); });
    document.getElementById('home-play-daily-btn').addEventListener('click', () => { showView('elfle'); window.HW_ELFLE.startDaily(portalData.familyWords); });
    document.getElementById('card-daily-elfle-btn').addEventListener('click', () => { showView('elfle'); window.HW_ELFLE.startDaily(portalData.familyWords); });
    document.getElementById('card-solo-elfle-btn').addEventListener('click', () => { showView('elfle'); window.HW_ELFLE.startBotPractice(portalData.familyWords); });
    document.getElementById('card-host-elfle-btn').addEventListener('click', () => createRoom('elfle'));
    document.getElementById('card-host-draw-btn').addEventListener('click', () => createRoom('telestrations'));
    document.getElementById('card-solo-draw-btn').addEventListener('click', () => {
      showView('draw');
      window.HW_DRAW.startSolo(profile.name, portalData.familyPrompts);
    });
    document.getElementById('card-host-enojes-btn').addEventListener('click', () => createRoom('enojes'));
    document.getElementById('card-solo-enojes-btn').addEventListener('click', () => {
      showView('enojes');
      window.HW_ENOJES.startSolo(profile);
    });
    document.getElementById('card-host-cats-btn').addEventListener('click', () => createRoom('cats'));
    document.getElementById('card-solo-cats-btn').addEventListener('click', () => {
      showView('cats');
      window.HW_CATS.startSolo();
    });
    document.getElementById('card-host-grid-btn').addEventListener('click', () => createRoom('grid'));
    document.getElementById('card-solo-grid-btn').addEventListener('click', () => {
      showView('grid');
      window.HW_GRID.startSolo();
    });
    document.getElementById('card-host-poker-btn').addEventListener('click', () => createRoom('poker'));
    document.getElementById('card-solo-poker-btn').addEventListener('click', () => {
      showView('poker');
      window.HW_POKER.startSolo(profile);
    });
    for (const id of ['card-help-poker-btn', 'lobby-help-poker-btn']) document.getElementById(id).addEventListener('click', window.HW_POKER.openHelp);
    document.getElementById('share-portal-btn').addEventListener('click', () => copyShareLink(null));

    // Couch modal
    let couchGame = 'draw';
    const openCouch = game => {
      couchGame = game;
      const isDraw = game === 'draw';
      document.getElementById('couch-sub').textContent = isDraw
        ? 'Play Tinsel-strations on one device around the couch. Add everyone’s name (2–12 players), then pass the phone when it asks.'
        : 'Play No Te Enojes with the phone in the middle of the table. Add everyone’s name (2–6 players).';
      document.getElementById('couch-names-input').placeholder = isDraw ? 'Alex, Maya, Jordan, Sam, Riley, Mom, Dad, Aunt Sue' : 'Alex, Maya, Mom, Dad';
      document.getElementById('couch-draw-options').style.display = isDraw ? '' : 'none';
      document.getElementById('couch-enojes-options').style.display = isDraw ? 'none' : '';
      document.getElementById('modal-couch').classList.add('open');
    };
    document.getElementById('card-couch-draw-btn').addEventListener('click', () => openCouch('draw'));
    document.getElementById('card-couch-enojes-btn').addEventListener('click', () => openCouch('enojes'));
    document.getElementById('couch-cancel-btn').addEventListener('click', () => document.getElementById('modal-couch').classList.remove('open'));
    document.getElementById('couch-start-btn').addEventListener('click', () => {
      const raw = document.getElementById('couch-names-input').value;
      const names = raw.split(/[\n,]+/).map(s => s.trim()).filter(Boolean).slice(0, 12);
      if (names.length < 2) { toast('Add at least 2 player names!', 'error'); return; }
      if (couchGame === 'enojes') {
        if (names.length > 6) { toast('Six players at most for this one!', 'error'); return; }
        document.getElementById('modal-couch').classList.remove('open');
        showView('enojes');
        window.HW_ENOJES.startCouch(names, Number(document.getElementById('couch-pieces-select').value));
        return;
      }
      const timer = Number(document.getElementById('couch-timer-select').value);
      document.getElementById('modal-couch').classList.remove('open');
      showView('draw');
      window.HW_DRAW.startCouch(names, timer, portalData.familyPrompts);
    });

    // Gallery modal
    document.getElementById('gallery-close-btn').addEventListener('click', () => document.getElementById('modal-gallery').classList.remove('open'));

    // Lobby controls
    document.getElementById('lobby-copy-link-btn').addEventListener('click', () => copyShareLink(activeRoomCode));
    document.getElementById('lobby-leave-btn').addEventListener('click', leaveRoom);
    document.getElementById('set-game-elfle').addEventListener('click', () => updateRoomSetting({ game: 'elfle' }));
    document.getElementById('set-game-draw').addEventListener('click', () => updateRoomSetting({ game: 'telestrations' }));
    document.getElementById('set-game-enojes').addEventListener('click', () => updateRoomSetting({ game: 'enojes' }));
    document.getElementById('set-game-cats').addEventListener('click', () => updateRoomSetting({ game: 'cats' }));
    document.getElementById('set-cats-rounds').addEventListener('change', e => updateRoomSetting({ catsRounds: Number(e.target.value) }));
    document.getElementById('set-cats-timer').addEventListener('change', e => updateRoomSetting({ catsTimer: Number(e.target.value) }));
    document.getElementById('set-game-grid').addEventListener('click', () => updateRoomSetting({ game: 'grid' }));
    document.getElementById('set-grid-rounds').addEventListener('change', e => updateRoomSetting({ gridRounds: Number(e.target.value) }));
    document.getElementById('set-grid-timer').addEventListener('change', e => updateRoomSetting({ gridTimer: Number(e.target.value) }));
    document.getElementById('set-grid-shared').addEventListener('change', e => updateRoomSetting({ gridShared: e.target.value === 'yes' }));
    document.getElementById('set-game-poker').addEventListener('click', () => updateRoomSetting({ game: 'poker' }));
    document.getElementById('set-poker-every').addEventListener('change', e => updateRoomSetting({ pokerEvery: Number(e.target.value) }));
    document.getElementById('set-poker-bots').addEventListener('change', e => updateRoomSetting({ pokerBots: Number(e.target.value) }));
    document.getElementById('set-enojes-pieces').addEventListener('change', e => updateRoomSetting({ enojesPieces: Number(e.target.value) }));
    document.getElementById('set-enojes-exit').addEventListener('change', e => updateRoomSetting({ enojesExit: Number(e.target.value) }));
    document.getElementById('set-enojes-bots').addEventListener('change', e => updateRoomSetting({ enojesBots: Number(e.target.value) }));
    document.getElementById('set-elfle-rounds').addEventListener('change', e => updateRoomSetting({ elfleRounds: Number(e.target.value) }));
    document.getElementById('set-elfle-snowballs').addEventListener('change', e => updateRoomSetting({ snowballs: e.target.checked }));
    document.getElementById('set-draw-timer').addEventListener('change', e => updateRoomSetting({ drawTimer: Number(e.target.value) }));
    document.getElementById('lobby-start-btn').addEventListener('click', async () => {
      try { await api(`/api/rooms/${activeRoomCode}/start`, 'POST', { playerId: activePlayerId }); }
      catch (err) { toast(err.message, 'error'); }
    });

    // Portal lower tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      });
    });

    // Custom Word Pack forms
    document.getElementById('add-word-form').addEventListener('submit', async e => {
      e.preventDefault();
      const input = document.getElementById('custom-word-input');
      try {
        await api('/api/words', 'POST', { type: 'word', value: input.value });
        input.value = '';
        toast('Custom word added to Elf-le!', 'success');
        refreshPortal();
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('add-prompt-form').addEventListener('submit', async e => {
      e.preventDefault();
      const input = document.getElementById('custom-prompt-input');
      try {
        await api('/api/words', 'POST', { type: 'prompt', value: input.value });
        input.value = '';
        toast('Prompt added to Tinsel-strations!', 'success');
        refreshPortal();
      } catch (err) { toast(err.message, 'error'); }
    });

    // PWA install prompt + Service Worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredInstallPrompt = e;
      document.getElementById('install-pwa-btn').style.display = 'inline-flex';
    });
    document.getElementById('install-pwa-btn').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      document.getElementById('install-pwa-btn').style.display = 'none';
    });

    // Back from a locked phone or another app: catch up at once. The slow check also
    // keeps the free server from dozing off while a room is open.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) resyncRoom(); });
    setInterval(() => { if (!document.hidden) resyncRoom(); }, 60000);

    // Initial load + URL room deep link
    refreshPortal();
    const urlRoom = new URLSearchParams(window.location.search).get('room');
    if (urlRoom && /^[A-Za-z0-9]{4}$/.test(urlRoom)) {
      document.getElementById('home-join-code').value = urlRoom.toUpperCase();
      joinRoom(urlRoom);
    }
  });
})();
