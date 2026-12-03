import { input } from './input.js';
import { PUZZLE_ANSWER } from './missions.js';

const $ = (id) => document.getElementById(id);
const SPEAKER_COLORS = { Wes: '#7fd3e0', Nia: '#f4a261', Theo: '#c9e4a6', 'Dane Voss': '#e5604d', 'Sterling Voss': '#e5604d', 'Deputy Pike': '#9ec5ff', 'Mara Calder': '#ffd98a', 'Mara Calder (recording)': '#ffd98a', Guard: '#e5604d' };
const DIRS = ['N', 'E', 'S', 'W'];
const ARROW_DEG = { N: 0, E: 90, S: 180, W: 270 };

export class UI {
  constructor(game) {
    this.g = game;
    this.dlg = null;
    this.toastTimer = 0;
    this.mapImg = null;

    const advanceKeys = ['Space', 'Enter', 'KeyE'];
    window.addEventListener('keydown', (e) => {
      if (this.dlg && advanceKeys.includes(e.code) && !e.repeat) {
        input.pressed.delete(e.code);
        this._advance();
      }
    });
    window.addEventListener('mousedown', (e) => {
      if (this.dlg && (e.target.id === 'game' || e.target.closest('#dialogue'))) this._advance();
    });

    $('btn-journal-close').onclick = () => this.toggleJournal(false);
  }

  isOpen(id) { return !$(id).classList.contains('hidden'); }
  blocking() {
    return !!this.dlg || this.cardBlock || ['puzzle', 'journal', 'pause', 'fail', 'title', 'ending', 'chapter-done'].some((id) => this.isOpen(id));
  }
  needsCursor() { return ['puzzle', 'journal', 'pause', 'fail', 'title', 'ending', 'chapter-done'].some((id) => this.isOpen(id)); }

  show(id, on = true) { $(id).classList.toggle('hidden', !on); }

  loaded() { $('loading').classList.add('hidden'); }

  title(save) {
    this.show('hud', false);
    this.show('title');
    const c = $('btn-continue');
    c.classList.toggle('hidden', !save);
    if (save) c.textContent = `Continue · Chapter ${save.chapter}: ${save.title}`;
  }

  // title-screen progress while the 3D characters download; null = done (buttons unlock)
  setLoading(frac) {
    const box = $('load-status');
    const loading = frac != null;
    box.classList.toggle('hidden', !loading);
    if (loading) {
      $('load-fill').style.width = `${Math.round(frac * 100)}%`;
      $('load-text').textContent = `Loading the characters… ${Math.round(frac * 100)}%`;
    }
    document.querySelectorAll('#title .btn, #title .chapter-btn').forEach((b) => { b.disabled = loading; });
  }

  chapterList(chapters, onPick) {
    const box = $('chapter-list');
    box.innerHTML = '';
    for (const ch of chapters) {
      const b = document.createElement('button');
      b.className = 'chapter-btn';
      b.innerHTML = `<span class="cn">${ch.n}</span><span class="ct">${ch.title}</span>`;
      b.onclick = () => onPick(ch.n);
      box.appendChild(b);
    }
  }

  // big full-screen title when a chapter begins (blocks play for a few seconds)
  chapterCard(n, title, sub) {
    const el = $('chapter-card');
    el.querySelector('.cc-num').textContent = `CHAPTER ${['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN'][n] || n}`;
    el.querySelector('.cc-title').textContent = title;
    el.querySelector('.cc-sub').textContent = sub || '';
    el.classList.remove('hidden');
    this.cardBlock = true;
    return new Promise((r) => setTimeout(() => { el.classList.add('hidden'); this.cardBlock = false; r(); }, 3800));
  }

  chapterDone(n, title, next) {
    return new Promise((resolve) => {
      $('cd-title').textContent = title;
      $('cd-num').textContent = `CHAPTER ${n} COMPLETE`;
      $('cd-next').textContent = next ? `Next: Chapter ${next.n} · ${next.title}` : '';
      this.show('chapter-done');
      this.g.cursorChanged();
      $('btn-next-chapter').onclick = () => { this.show('chapter-done', false); resolve(); };
    });
  }

  setObjective(name, text) {
    $('mission-name').textContent = name;
    $('objective-text').textContent = text;
  }

  setHint(text) {
    const el = $('objective-hint');
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('hidden', !text);
  }

  prompt(text) {
    const el = $('prompt');
    if (!text) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.textContent = text;
  }

  toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  missionCard(num, title, sub) {
    const el = $('mission-card');
    el.classList.add('hidden');
    void el.offsetWidth;
    el.querySelector('.mc-num').textContent = typeof num === 'string' ? num : `MISSION ${num}`;
    el.querySelector('.mc-title').textContent = title;
    el.querySelector('.mc-sub').textContent = sub;
    el.classList.remove('hidden');
    clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(() => el.classList.add('hidden'), 3300);
  }

  fade(on) {
    $('fade').classList.toggle('on', on);
    return new Promise((r) => setTimeout(r, 650));
  }

  // ---------- dialogue ----------
  dialogue(lines) {
    return new Promise((resolve) => {
      this.dlg = { lines, i: -1, resolve, typing: null };
      this.show('dialogue');
      this._advance();
    });
  }
  _advance() {
    const d = this.dlg;
    if (!d) return;
    if (d.typing) { clearInterval(d.typing); d.typing = null; $('dlg-text').textContent = d.lines[d.i].text; return; }
    d.i++;
    if (d.i >= d.lines.length) {
      this.dlg = null;
      this.show('dialogue', false);
      d.resolve();
      return;
    }
    const line = d.lines[d.i];
    const who = $('dlg-who');
    who.textContent = line.who;
    who.style.color = SPEAKER_COLORS[line.who] || '#f3b23a';
    const el = $('dlg-text');
    el.textContent = '';
    let n = 0;
    d.typing = setInterval(() => {
      n += 2;
      el.textContent = line.text.slice(0, n);
      if (n >= line.text.length) { clearInterval(d.typing); d.typing = null; }
    }, 22);
  }

  // ---------- journal ----------
  _clueHTML(c) {
    return `<div class="clue"><div class="g">${c.glyph}</div><div><b>${c.name}</b><span>${c.text}</span></div></div>`;
  }
  toggleJournal(force) {
    const on = force ?? !this.isOpen('journal');
    if (on) {
      const list = this.g.clues;
      $('journal-list').innerHTML = list.length ? list.map((c) => this._clueHTML(c)).join('') : '<p class="muted">Nothing yet.</p>';
    }
    this.show('journal', on);
    this.g.cursorChanged();
  }

  // ---------- puzzle ----------
  puzzle(clues, opts = {}) {
    const answer = opts.answer || PUZZLE_ANSWER;
    this.puzzleAnswer = answer; // read by the automated tests
    $('puzzle').querySelector('.card-kicker').textContent = opts.kicker || "THE KEEPER'S DIAL";
    $('puzzle').querySelector('h2').textContent = opts.title || 'Set the four rings';
    $('btn-solve').textContent = opts.button || 'Turn the lens';
    return new Promise((resolve) => {
      const state = answer.map(() => 'N');
      const dials = $('dials');
      dials.innerHTML = '';
      state.forEach((_, i) => {
        const b = document.createElement('button');
        b.className = 'dial';
        b.innerHTML = `<span class="num">${['I', 'II', 'III', 'IV'][i]}</span><span class="arrow">⬆</span><span class="letter">N</span>`;
        b.onclick = () => {
          state[i] = DIRS[(DIRS.indexOf(state[i]) + 1) % 4];
          b.querySelector('.arrow').style.transform = `rotate(${ARROW_DEG[state[i]]}deg)`;
          b.querySelector('.letter').textContent = state[i];
          this.g.audio.chime(true);
          $('puzzle-msg').textContent = '';
        };
        dials.appendChild(b);
      });
      const shown = opts.clueIds ? clues.filter((c) => opts.clueIds.includes(c.id)) : clues;
      $('puzzle-clues').innerHTML = shown.map((c) => this._clueHTML(c)).join('');
      $('puzzle-msg').textContent = '';
      $('btn-hint').onclick = () => {
        $('puzzle-msg').style.color = '#b9c4c9';
        $('puzzle-msg').textContent = opts.hint || 'Ring I = the mark numbered I, ring II = mark II, ring III = mark III. Ring IV = where Mom always finishes.';
      };
      $('btn-solve').onclick = () => {
        if (state.every((s, i) => s === answer[i])) {
          this.show('puzzle', false);
          this.g.cursorChanged();
          resolve();
        } else {
          const card = $('puzzle').querySelector('.card');
          card.classList.remove('shake');
          void card.offsetWidth;
          card.classList.add('shake');
          $('puzzle-msg').style.color = '';
          $('puzzle-msg').textContent = 'The mechanism grinds, then locks. Not that order.';
          this.g.audio.chime(false);
        }
      };
      this.show('puzzle');
      this.g.cursorChanged();
    });
  }

  fail(msg) {
    return new Promise((resolve) => {
      $('fail-msg').textContent = msg;
      this.show('fail');
      this.g.cursorChanged();
      $('btn-retry').onclick = () => { this.show('fail', false); resolve(); };
    });
  }

  // ---------- HUD ----------
  hud({ inBoat, speed, meter, timeLeft }) {
    this.show('speedo', inBoat);
    if (inBoat) $('speed-val').textContent = Math.round(Math.abs(speed) * 1.94);
    this.show('chase', !!meter);
    if (meter) {
      $('chase-label').textContent = meter.label;
      $('chase-label').classList.toggle('danger', !!meter.danger);
      $('chase-fill').style.width = `${Math.round(meter.frac * 100)}%`;
    }
    this.show('timer', timeLeft != null);
    if (timeLeft != null) {
      const s = Math.max(0, Math.ceil(timeLeft));
      $('timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      $('timer').classList.toggle('danger', s <= 15);
    }
  }

  minimap(mapImg, worldSize, player, heading, marks, rival, guards = []) {
    const cv = $('minimap');
    const ctx = cv.getContext('2d');
    const W = cv.width, half = W / 2;
    const range = 520; // metres across
    const scale = W / range;
    const mpp = worldSize / mapImg.width;
    ctx.save();
    ctx.clearRect(0, 0, W, W);
    ctx.beginPath();
    ctx.arc(half, half, half, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#1c5a6a';
    ctx.fillRect(0, 0, W, W);
    const sx = (player.x + worldSize / 2) / mpp - range / mpp / 2;
    const sz = (player.z + worldSize / 2) / mpp - range / mpp / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(mapImg, sx, sz, range / mpp, range / mpp, 0, 0, W, W);

    const toMap = (p) => [half + (p.x - player.x) * scale, half + (p.z - player.z) * scale];
    for (const m of marks) {
      let [x, y] = toMap(m);
      const dx = x - half, dy = y - half, d = Math.hypot(dx, dy);
      if (d > half - 10) { x = half + dx / d * (half - 10); y = half + dy / d * (half - 10); }
      ctx.fillStyle = '#ffc94d';
      ctx.strokeStyle = '#3a2a00';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const gpos of guards) {
      const [x, y] = toMap(gpos);
      ctx.fillStyle = '#ff7b5c';
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
    if (rival) {
      const [x, y] = toMap(rival);
      ctx.fillStyle = '#e5604d';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.translate(half, half);
    ctx.rotate(heading);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0b1820';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', half, 16);
  }
}
