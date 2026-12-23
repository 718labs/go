import "./pwa.js?v=20261223-go00001";
import {
  BLACK, WHITE, EMPTY, createGame, checkMove, playMove, passTurn, resign,
  resumeFromScoring, score, finishScoring, groupAndLiberties, serialize, deserialize,
} from "./engine.js";

const $ = (id) => document.getElementById(id);
const SAVE_KEY = "go-save-v1", STATS_KEY = "go-stats-v1", PREFS_KEY = "go-prefs-v1";
const LETTERS = "ABCDEFGHJKLMNOPQRST";

let state = createGame(9);
let snapshots = []; // undo stack of serialized states
let dead = new Set();
let statsCounted = false;
let prefs = { theme: "dark", sound: true, names: { black: "Black", white: "White" } };
let stats = { games: 0, blackWins: 0, whiteWins: 0, resigns: 0, biggestMargin: 0 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS_KEY) || "{}")); } catch {}
try { Object.assign(stats, JSON.parse(localStorage.getItem(STATS_KEY) || "{}")); } catch {}
const saved = deserialize(localStorage.getItem(SAVE_KEY) || "");
if (saved && !saved.over) state = saved;

let audioCtx = null;
function tone(freq, dur = 0.08, type = "sine", gain = 0.12, delay = 0) {
  if (!prefs.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime + delay;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t + dur);
  } catch {}
}
const sfx = {
  place: () => { tone(180, 0.07, "triangle", 0.2); tone(90, 0.09, "sine", 0.15); },
  capture: (n) => { for (let i = 0; i < Math.min(n, 5); i++) tone(500 + i * 120, 0.09, "triangle", 0.12, i * 0.06); },
  pass: () => tone(330, 0.12, "sine", 0.1),
  error: () => tone(140, 0.15, "square", 0.06),
  win: () => [523, 659, 784].forEach((f, i) => tone(f, 0.18, "triangle", 0.12, i * 0.12)),
};

let toastTimer = null;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {} }
function saveStats() { try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch {} }
function saveGame() {
  try {
    if (state.over) localStorage.removeItem(SAVE_KEY);
    else localStorage.setItem(SAVE_KEY, serialize(state));
  } catch {}
}
function nameOf(color) {
  return (color === BLACK ? $("name-black").value : $("name-white").value).trim()
    || (color === BLACK ? "Black" : "White");
}

function hoshiPoints(size) {
  if (size === 9) return [2, 4, 6].flatMap((y) => [2, 4, 6].map((x) => [x, y]));
  return [3, 6, 9].flatMap((y) => [3, 6, 9].map((x) => [x, y]));
}

function renderBoard() {
  const size = state.size, pad = 34, step = 56;
  const dim = pad * 2 + step * (size - 1);
  const r = step * 0.47;
  let svg = `<svg viewBox="0 0 ${dim} ${dim}" role="presentation">`;
  svg += `<defs>
    <radialGradient id="gb" cx="35%" cy="30%"><stop offset="0%" stop-color="#64748B"/><stop offset="70%" stop-color="#020617"/></radialGradient>
    <radialGradient id="gw" cx="35%" cy="30%"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="75%" stop-color="#CBD5E1"/></radialGradient>
  </defs>`;
  for (let i = 0; i < size; i++) {
    const p = pad + i * step;
    svg += `<line x1="${pad}" y1="${p}" x2="${dim - pad}" y2="${p}" stroke="#5B3A12" stroke-width="1.6"/>`;
    svg += `<line x1="${p}" y1="${pad}" x2="${p}" y2="${dim - pad}" stroke="#5B3A12" stroke-width="1.6"/>`;
    svg += `<text x="${p}" y="${pad - 14}" text-anchor="middle" font-size="15" font-family="JetBrains Mono,monospace" fill="#5B3A12">${LETTERS[i]}</text>`;
    svg += `<text x="${pad - 16}" y="${p + 5}" text-anchor="middle" font-size="15" font-family="JetBrains Mono,monospace" fill="#5B3A12">${size - i}</text>`;
  }
  for (const [x, y] of hoshiPoints(size)) {
    svg += `<circle cx="${pad + x * step}" cy="${pad + y * step}" r="4.5" fill="#5B3A12"/>`;
  }
  for (let idx = 0; idx < size * size; idx++) {
    const x = pad + (idx % size) * step, y = pad + Math.floor(idx / size) * step;
    const v = state.board[idx];
    svg += `<circle class="hit" data-idx="${idx}" cx="${x}" cy="${y}" r="${step / 2}"/>`;
    if (v === EMPTY && !state.over && !state.scoring) {
      svg += `<circle class="ghost" cx="${x}" cy="${y}" r="${r}" fill="url(#${state.turn === BLACK ? "gb" : "gw"})"/>`;
    }
    if (v !== EMPTY) {
      const cls = "stone" + (dead.has(idx) ? " dead" : "");
      svg += `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}" fill="url(#${v === BLACK ? "gb" : "gw"})" stroke="rgba(0,0,0,.25)"/>`;
      if (dead.has(idx)) {
        svg += `<path d="M ${x - 8} ${y - 8} L ${x + 8} ${y + 8} M ${x + 8} ${y - 8} L ${x - 8} ${y + 8}" stroke="#EF4444" stroke-width="3" stroke-linecap="round" pointer-events="none"/>`;
      }
      if (idx === state.lastMove) {
        svg += `<circle cx="${x}" cy="${y}" r="${r * 0.42}" fill="none" stroke="#F59E0B" stroke-width="3" pointer-events="none"/>`;
      }
    }
    if (idx === state.ko && !state.over) {
      svg += `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" fill="none" stroke="#EF4444" stroke-width="2.5" pointer-events="none"/>`;
    }
  }
  svg += "</svg>";
  $("board").innerHTML = svg;
  for (const hit of $("board").querySelectorAll(".hit")) {
    hit.addEventListener("pointerdown", (e) => { e.preventDefault(); onPoint(Number(hit.dataset.idx)); });
  }
}

function render() {
  renderBoard();
  $("cap-black").textContent = state.captures[BLACK];
  $("cap-white").textContent = state.captures[WHITE];
  $("card-black").classList.toggle("active", !state.over && state.turn === BLACK);
  $("card-white").classList.toggle("active", !state.over && state.turn === WHITE);
  $("size-state").textContent = state.size + "×" + state.size;
  $("turn-label").textContent = state.over ? "Game over"
    : state.scoring ? "Scoring"
    : nameOf(state.turn) + " to move";
  $("scoring-bar").hidden = !state.scoring;
  if (state.scoring) {
    const s = score(state, dead);
    $("live-score").textContent =
      `${nameOf(BLACK)} ${s.black} — ${nameOf(WHITE)} ${s.white} + 7.5 komi = ${s.whiteTotal}`;
  }
  $("pass-btn").disabled = state.over || state.scoring;
  $("resign-btn").disabled = state.over || state.scoring;
  $("undo-btn").disabled = snapshots.length === 0;
  $("move-count").textContent = state.history.length ? `(${state.history.length})` : "";
  $("history").innerHTML = state.history.map((m, i) =>
    `<li>${m.color === BLACK ? "●" : "○"} ${m.notation}${m.captured.length ? ` ×${m.captured.length}` : ""}</li>`).join("");
  saveGame();
}

function pushSnapshot() { snapshots.push(serialize(state)); if (snapshots.length > 400) snapshots.shift(); }

function onPoint(idx) {
  if (state.over) return;
  if (state.scoring) {
    if (state.board[idx] === EMPTY) return;
    const group = groupAndLiberties(state.board, state.size, idx).stones;
    const marking = !dead.has(idx);
    for (const s of group) marking ? dead.add(s) : dead.delete(s);
    tone(marking ? 300 : 420, 0.07, "triangle", 0.1);
    render();
    return;
  }
  const check = checkMove(state, idx);
  if (!check.ok) {
    sfx.error();
    toast(check.reason === "ko" ? "Ko — play elsewhere first"
      : check.reason === "suicide" ? "No liberties — that stone would die"
      : "That point is taken");
    return;
  }
  pushSnapshot();
  const { state: next, captured } = playMove(state, idx);
  state = next;
  sfx.place();
  if (captured.length) { sfx.capture(captured.length); toast(`${nameOf(state.turn === BLACK ? WHITE : BLACK)} captured ${captured.length}`); }
  render();
}

function endGame(detail) {
  if (!statsCounted) {
    stats.games++;
    if (state.winner === BLACK) stats.blackWins++; else stats.whiteWins++;
    if (state.resignedBy) stats.resigns++;
    saveStats();
    statsCounted = true;
  }
  $("over-title").textContent = `${nameOf(state.winner)} wins`;
  $("over-detail").textContent = detail;
  $("over-overlay").hidden = false;
  sfx.win();
  render();
}

function newGame(size = state.size) {
  state = createGame(size);
  snapshots = []; dead = new Set(); statsCounted = false;
  $("over-overlay").hidden = true;
  render();
}

$("pass-btn").addEventListener("click", () => {
  if (state.over || state.scoring) return;
  pushSnapshot();
  const who = nameOf(state.turn);
  state = passTurn(state).state;
  sfx.pass();
  if (state.scoring) { dead = new Set(); toast("Both passed — mark dead stones"); }
  else toast(`${who} passes`);
  render();
});
$("resign-btn").addEventListener("click", () => {
  if (state.over || state.scoring) return;
  if (!confirm(`${nameOf(state.turn)} resigns?`)) return;
  pushSnapshot();
  const loser = nameOf(state.turn);
  state = resign(state).state;
  endGame(`${loser} resigned.`);
});
$("undo-btn").addEventListener("click", () => {
  const prev = snapshots.pop();
  if (!prev) return;
  const restored = deserialize(prev);
  if (!restored) return;
  if (state.over && statsCounted) { // un-count finished game
    stats.games = Math.max(0, stats.games - 1);
    if (state.winner === BLACK) stats.blackWins = Math.max(0, stats.blackWins - 1);
    else stats.whiteWins = Math.max(0, stats.whiteWins - 1);
    if (state.resignedBy) stats.resigns = Math.max(0, stats.resigns - 1);
    saveStats(); statsCounted = false;
  }
  state = restored; dead = new Set();
  $("over-overlay").hidden = true;
  tone(360, 0.07, "triangle", 0.08);
  render();
});
$("size-btn").addEventListener("click", () => {
  const next = state.size === 9 ? 13 : 9;
  if (state.history.length && !confirm(`Start a new ${next}×${next} game?`)) return;
  newGame(next);
  toast(`${next}×${next} board`);
});
$("restart-btn").addEventListener("click", () => {
  if (state.history.length && !confirm("Restart this game?")) return;
  newGame(state.size);
});
$("confirm-score-btn").addEventListener("click", () => {
  pushSnapshot();
  const { state: next, result } = finishScoring(state, dead);
  state = next;
  if (result.margin > stats.biggestMargin) { stats.biggestMargin = result.margin; }
  endGame(`${nameOf(BLACK)} ${result.black} — ${nameOf(WHITE)} ${result.white} + 7.5 komi = ${result.whiteTotal}. Margin ${result.margin}.`);
});
$("resume-btn").addEventListener("click", () => {
  pushSnapshot();
  state = resumeFromScoring(state);
  dead = new Set();
  toast("Play resumes — settle it on the board");
  render();
});
$("rematch-btn").addEventListener("click", () => newGame(state.size));
$("review-btn").addEventListener("click", () => { $("over-overlay").hidden = true; });

for (const [id, key] of [["name-black", "black"], ["name-white", "white"]]) {
  $(id).value = prefs.names[key] || $(id).value;
  $(id).addEventListener("input", () => { prefs.names[key] = $(id).value; savePrefs(); render(); });
}

const THEMES = ["dark", "felt", "light"];
document.documentElement.dataset.theme = prefs.theme || "dark";
$("theme-btn").addEventListener("click", () => {
  const next = THEMES[(THEMES.indexOf(document.documentElement.dataset.theme) + 1) % THEMES.length];
  document.documentElement.dataset.theme = next;
  prefs.theme = next; savePrefs();
});
$("sound-btn").textContent = prefs.sound ? "♪" : "∅";
$("sound-btn").addEventListener("click", () => {
  prefs.sound = !prefs.sound; savePrefs();
  $("sound-btn").textContent = prefs.sound ? "♪" : "∅";
  if (prefs.sound) sfx.place();
});
$("rules-btn").addEventListener("click", () => $("rules-dialog").showModal());
$("stats-btn").addEventListener("click", () => {
  $("stats-body").innerHTML = [
    ["Games finished", stats.games],
    ["Black wins", stats.blackWins],
    ["White wins", stats.whiteWins],
    ["Ended by resignation", stats.resigns],
    ["Biggest margin", stats.biggestMargin || "—"],
  ].map(([k, v]) => `<div class="stat-row"><span>${k}</span><strong>${v}</strong></div>`).join("");
  $("stats-dialog").showModal();
});
for (const btn of document.querySelectorAll("[data-close]")) {
  btn.addEventListener("click", () => btn.closest("dialog").close());
}

render();
