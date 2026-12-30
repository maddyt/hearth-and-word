/**
 * Christmas music for the waiting room.
 * Plays while the lobby is on screen and stops when a game starts. It begins by itself on the
 * host's phone only: several phones in one living room would play over each other. Everyone
 * else can turn it on with the button, and each phone remembers its choice.
 */
(function () {
  const PREF_KEY = 'hw_music';
  const VOLUME = 0.5; // iPhones ignore this and use the phone's own volume

  let audio = null;
  let order = [];
  let pos = 0;
  let inLobby = false;
  let isHost = false;
  let blocked = false; // the browser wants a tap before it allows sound
  let failures = 0;
  let pref = null;
  try { pref = localStorage.getItem(PREF_KEY); } catch {}

  const tracks = () => window.HW_TRACKS || [];
  const isOn = () => (pref ? pref === 'on' : isHost);
  const shouldPlay = () => inLobby && isOn() && !document.hidden && tracks().length > 0;

  function shuffle() {
    const last = order[order.length - 1];
    order = tracks().map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order.length > 1 && order[0] === last) order.push(order.shift());
    pos = 0;
  }

  function load() {
    audio.src = tracks()[order[pos]].src;
  }

  function next() {
    pos += 1;
    if (pos >= order.length) shuffle();
    load();
    update();
  }

  // One element for every song: iPhones only trust the element that was started by a tap
  function ensureAudio() {
    if (audio) return;
    audio = new Audio();
    audio.preload = 'none';
    audio.volume = VOLUME;
    audio.addEventListener('ended', next);
    audio.addEventListener('playing', () => { failures = 0; blocked = false; render(); });
    audio.addEventListener('error', () => {
      failures += 1;
      if (failures < tracks().length) next();
      else render();
    });
    shuffle();
    load();
  }

  function update() {
    if (shouldPlay()) {
      ensureAudio();
      if (audio.paused) {
        audio.play().catch(err => {
          if (err.name === 'NotAllowedError') { blocked = true; render(); }
        });
      }
    } else if (audio) {
      audio.pause();
    }
    render();
  }

  function render() {
    const btn = document.getElementById('lobby-music-btn');
    const label = document.getElementById('lobby-music-title');
    if (!btn) return;
    document.getElementById('lobby-music').style.display = tracks().length ? '' : 'none';
    const on = isOn();
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? '🔊 Music on' : '🔇 Music off';
    const track = audio && tracks()[order[pos]];
    label.textContent = !on ? 'Tap for Christmas songs while you wait'
      : failures >= tracks().length ? 'The songs couldn’t load'
      : blocked ? 'Tap anywhere to start the music'
      : track ? `♪ ${track.title}` : '';
  }

  function toggle() {
    pref = isOn() ? 'off' : 'on';
    try { localStorage.setItem(PREF_KEY, pref); } catch {}
    failures = 0;
    update();
  }

  /** Called whenever the view or the room changes. */
  function setLobby(showing, host = isHost) {
    if (showing === inLobby && host === isHost) return;
    if (showing && !inLobby) failures = 0;
    inLobby = showing;
    isHost = host;
    update();
  }

  document.addEventListener('visibilitychange', update);
  // Any tap in the lobby unlocks sound; the button handles its own
  document.addEventListener('click', e => {
    if (blocked && !e.target.closest('#lobby-music-btn')) update();
  });
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('lobby-music-btn').addEventListener('click', () => {
      if (blocked && isOn()) update(); // they tapped to start it, not to turn it off
      else toggle();
    });
    render();
  });

  window.HW_MUSIC = { setLobby };
})();
