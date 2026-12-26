'use strict';
// Star Catcher Plus — pengembangan dari Star Catcher (HTML5 Canvas, tanpa library).
// Ubah nilai di CONFIG / LEVELS untuk menyetel permainan.
const CONFIG = {
  duration: 60, speed: 430, spawnEvery: 0.60, meteorChance: 0.24, starScore: 10,
  heartChance: 0.05, gemChance: 0.06, gemScore: 30, maxLives: 5, maxCombo: 5, comboEvery: 5
};
const LEVELS = {            // fitur baru: tingkat kesulitan
  mudah:  { fall: 0.8,  meteor: 0.16, lives: 4 },
  normal: { fall: 1.0,  meteor: 0.24, lives: 3 },
  sulit:  { fall: 1.25, meteor: 0.32, lives: 3 }
};
const W = 800, H = 450, KEY = 'starCatcherPlus.best';

const $ = s => document.querySelector(s);
const canvas = $('#game'), ctx = canvas.getContext('2d');
const hud = { score: $('#score'), best: $('#best'), combo: $('#combo'), lives: $('#lives'),
  time: $('#time'), status: $('#status'), start: $('#start'), pause: $('#pause'), mute: $('#mute'), level: $('#level') };
const starImage = new Image(); starImage.src = './assets/star.svg';

let running = false, paused = false, ended = false, muted = false;
let score = 0, lives = 3, elapsed = 0, spawn = 0, streak = 0, shake = 0, newRecord = false;
let items = [], particles = [], player = 400, last = 0, cfg = LEVELS.normal;
let best = 0; const keys = new Set();
try { best = +localStorage.getItem(KEY) || 0; } catch (e) {}

// ---------- Suara (Web Audio, tanpa file) ----------
let audio = null;
function tone(freq, dur, type = 'sine', to = freq, vol = 0.12) {
  if (muted || !audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + dur);
}
const sfx = {
  star: () => tone(660, .12, 'triangle', 990), gem: () => { tone(880, .1, 'square', 1320); tone(1320, .15, 'triangle', 1760); },
  heart: () => tone(440, .25, 'sine', 880), hit: () => tone(180, .3, 'sawtooth', 60, .18),
  over: () => tone(400, .6, 'triangle', 90), start: () => tone(520, .15, 'square', 780, .08)
};

// ---------- Alur permainan ----------
function startGame() {
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) {}
  cfg = LEVELS[hud.level.value] || LEVELS.normal;
  running = true; paused = false; ended = false; newRecord = false;
  score = 0; lives = cfg.lives; elapsed = 0; spawn = 0; streak = 0; shake = 0;
  items = []; particles = []; player = 400; keys.clear();
  hud.status.textContent = 'Permainan berlangsung. Tangkap bintang, hindari meteor!';
  hud.start.textContent = 'Mulai ulang'; hud.level.disabled = true;
  sfx.start(); updateHud();
}
function endGame() {
  running = false; ended = true; keys.clear(); hud.level.disabled = false;
  if (score > best) { best = score; newRecord = score > 0; try { localStorage.setItem(KEY, best); } catch (e) {} }
  hud.status.textContent = (newRecord ? 'Rekor baru! ' : 'Selesai! ') + 'Skor akhir ' + score + '. Tekan Mulai ulang untuk mencoba lagi.';
  sfx.over(); updateHud();
}
function togglePause() {
  if (!running) return;
  paused = !paused; keys.clear();
  hud.pause.textContent = paused ? 'Lanjut (P)' : 'Jeda (P)';
  hud.status.textContent = paused ? 'Permainan dijeda.' : 'Permainan berlangsung. Tangkap bintang, hindari meteor!';
}
function toggleMute() { muted = !muted; hud.mute.textContent = 'Suara: ' + (muted ? 'mati' : 'nyala') + ' (M)'; }
const multiplier = () => Math.min(CONFIG.maxCombo, 1 + Math.floor(streak / CONFIG.comboEvery));
function updateHud() {
  hud.score.textContent = 'Skor ' + score;
  hud.best.textContent = 'Rekor ' + best;
  hud.combo.textContent = 'Kombo x' + multiplier();
  hud.lives.textContent = 'Nyawa ' + '♥'.repeat(Math.max(0, lives));
  hud.time.textContent = Math.max(0, Math.ceil(CONFIG.duration - elapsed)) + ' detik';
}

// ---------- Logika per frame ----------
function burst(x, y, color, n = 12) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = 60 + Math.random() * 160;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.5 + Math.random() * 0.3, color });
  }
}
function pickType() {
  const r = Math.random();
  if (r < cfg.meteor) return 'meteor';
  if (r < cfg.meteor + CONFIG.heartChance) return 'heart';
  if (r < cfg.meteor + CONFIG.heartChance + CONFIG.gemChance) return 'gem';
  return 'star';
}
function collect(a) {
  if (a.type === 'meteor') {
    lives--; streak = 0; shake = 0.35; burst(a.x, a.y, '#f07865', 16); sfx.hit();
  } else if (a.type === 'heart') {
    lives = Math.min(CONFIG.maxLives, lives + 1); burst(a.x, a.y, '#ff7a90'); sfx.heart();
  } else if (a.type === 'gem') {
    score += CONFIG.gemScore; burst(a.x, a.y, '#6fb7ff'); sfx.gem();
  } else {
    score += CONFIG.starScore * multiplier(); streak++; burst(a.x, a.y, '#f7c35e'); sfx.star();
  }
}
function step(dt) {
  shake = Math.max(0, shake - dt);
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  if (!running || paused) return;
  elapsed += dt; spawn += dt;
  const dir = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
  player = Math.max(40, Math.min(760, player + dir * CONFIG.speed * dt));
  if (spawn >= CONFIG.spawnEvery) {
    spawn = 0;
    items.push({ x: 25 + Math.random() * 750, y: -25, type: pickType(),
      speed: (130 + elapsed * 2 + Math.random() * 65) * cfg.fall });
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const a = items[i]; a.y += a.speed * dt;
    if (a.y >= 374 && a.y <= 418 && Math.abs(a.x - player) < 51) { collect(a); items.splice(i, 1); }
    else if (a.y > 480) items.splice(i, 1);
  }
  updateHud();
  if (lives <= 0 || elapsed >= CONFIG.duration) endGame();
}

// ---------- Gambar ----------
function heartPath(x, y, s) {
  ctx.beginPath(); ctx.moveTo(x, y + s * .9);
  ctx.bezierCurveTo(x - s * 1.4, y - s * .1, x - s * .6, y - s * 1.1, x, y - s * .35);
  ctx.bezierCurveTo(x + s * .6, y - s * 1.1, x + s * 1.4, y - s * .1, x, y + s * .9); ctx.fill();
}
function drawItem(a) {
  if (a.type === 'meteor') {
    ctx.fillStyle = '#f07865'; ctx.beginPath(); ctx.arc(a.x, a.y, 17, 0, 7); ctx.fill();
    ctx.fillStyle = '#833f43'; ctx.beginPath(); ctx.arc(a.x - 5, a.y - 3, 4, 0, 7); ctx.fill();
  } else if (a.type === 'heart') {
    ctx.fillStyle = '#ff5d7a'; heartPath(a.x, a.y, 15);
  } else if (a.type === 'gem') {
    ctx.fillStyle = '#6fb7ff'; ctx.strokeStyle = '#d6ecff'; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(a.x, a.y - 20); ctx.lineTo(a.x + 15, a.y); ctx.lineTo(a.x, a.y + 20); ctx.lineTo(a.x - 15, a.y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (starImage.complete && starImage.naturalWidth) ctx.drawImage(starImage, a.x - 20, a.y - 20, 40, 40);
  else { ctx.fillStyle = '#f7c35e'; ctx.beginPath(); ctx.arc(a.x, a.y, 14, 0, 7); ctx.fill(); }
}
function banner(title, sub) {
  ctx.fillStyle = '#081321c9'; ctx.fillRect(160, 148, 480, 128);
  ctx.textAlign = 'center'; ctx.fillStyle = '#f7c35e'; ctx.font = 'bold 30px system-ui'; ctx.fillText(title, 400, 197);
  ctx.fillStyle = '#e6f3ff'; ctx.font = '18px system-ui'; ctx.fillText(sub, 400, 235);
}
function draw() {
  ctx.save(); ctx.clearRect(0, 0, W, H);
  if (shake > 0) ctx.translate((Math.random() - .5) * 10 * shake / .35, (Math.random() - .5) * 10 * shake / .35);
  for (let i = 0; i < 45; i++) { ctx.fillStyle = i % 3 ? '#24435f' : '#557188'; ctx.beginPath(); ctx.arc((i * 173) % 800, (i * 79) % 350, 1.2, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#132e47'; ctx.fillRect(0, 420, W, 30);
  items.forEach(drawItem);
  for (const p of particles) { ctx.globalAlpha = Math.max(0, p.life * 2); ctx.fillStyle = p.color; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#61e1dd'; ctx.beginPath(); ctx.moveTo(player - 42, 390); ctx.lineTo(player + 42, 390);
  ctx.lineTo(player + 29, 415); ctx.lineTo(player - 29, 415); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#c3ffff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(player - 44, 388); ctx.lineTo(player + 44, 388); ctx.stroke();
  if (running && multiplier() > 1) { ctx.textAlign = 'center'; ctx.fillStyle = '#c3ffff'; ctx.font = 'bold 16px system-ui'; ctx.fillText('x' + multiplier(), player, 376); }
  ctx.restore();
  if (paused) banner('Dijeda', 'Tekan P atau Esc untuk lanjut');
  else if (!running) banner(ended ? (newRecord ? 'Rekor baru!' : 'Permainan selesai') : 'Siap menangkap bintang?',
    ended ? 'Skor akhir: ' + score + ' · Rekor: ' + best : 'Pilih tingkat lalu klik Mulai permainan');
}
function frame(now) {
  const dt = Math.min((now - last) / 1000 || 0, .035); last = now;
  step(dt); draw(); requestAnimationFrame(frame);
}

// ---------- Input ----------
const LEFT = ['ArrowLeft', 'a', 'A'], RIGHT = ['ArrowRight', 'd', 'D'];
window.addEventListener('keydown', e => {
  if ([...LEFT, ...RIGHT, 'Enter', 'p', 'P', 'm', 'M', 'Escape'].includes(e.key) && e.target.tagName !== 'SELECT') e.preventDefault();
  if (e.key === 'Enter') { if (!e.repeat) startGame(); return; }
  if (e.repeat) { if (LEFT.includes(e.key)) keys.add('left'); if (RIGHT.includes(e.key)) keys.add('right'); return; }
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') togglePause();
  else if (e.key === 'm' || e.key === 'M') toggleMute();
  else if (LEFT.includes(e.key)) keys.add('left');
  else if (RIGHT.includes(e.key)) keys.add('right');
});
window.addEventListener('keyup', e => {
  if (LEFT.includes(e.key)) keys.delete('left');
  if (RIGHT.includes(e.key)) keys.delete('right');
});
window.addEventListener('blur', () => { keys.clear(); if (running && !paused) togglePause(); });
for (const side of ['left', 'right']) {
  const b = $('#' + side);
  b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); keys.add(side); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => keys.delete(side));
}
// Fitur baru: geser jari / mouse langsung pada arena
function dragTo(e) { const r = canvas.getBoundingClientRect(); player = Math.max(40, Math.min(760, (e.clientX - r.left) * W / r.width)); }
canvas.addEventListener('pointerdown', e => { if (running && !paused) { canvas.setPointerCapture(e.pointerId); dragTo(e); } });
canvas.addEventListener('pointermove', e => { if (running && !paused && canvas.hasPointerCapture(e.pointerId)) dragTo(e); });
hud.start.onclick = startGame; hud.pause.onclick = togglePause; hud.mute.onclick = toggleMute;
updateHud(); requestAnimationFrame(frame);
