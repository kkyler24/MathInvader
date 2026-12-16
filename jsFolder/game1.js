"use strict";

// Adjust difficulty, round length, and scoring here.
const ROUND_SECONDS = 60;
const LEVELS = {
  "1": { min: 5, max: 12, extra: 0 },
  "2": { min: 13, max: 20, extra: 2 }
};
const CORRECT_POINTS = 3;
const WRONG_POINTS = 2;
const MAX_NUMBERS = 4;
const WIDTH = 800;
const HEIGHT = 700;
const SHIP_Y = 625;
const PLAYER_SPEED = 470;
const LASER_SPEED = 760;
const ALIEN_SPEED = 23;
const SHOT_COOLDOWN = 0.35;
const ROW_COUNT = 3;
const ROW_SPACING = 120;
const ROW_TOP = 54;
const COLUMNS = 8;

const game = document.querySelector("#Game");
const panel = document.querySelector("#round-panel");
const startButton = document.querySelector("#start");
const buttons = [...document.querySelectorAll(".game-controls button")];
const keys = new Set();
const pointers = new Map();
const controls = { ArrowLeft: "left", ArrowRight: "right", Space: "space" };
const state = {
  running: false, frame: 0, level: "1", score: 0, target: null, numbers: [],
  x: WIDTH / 2, cooldown: 0, aliens: [], lasers: [], effects: [], elapsed: 0,
  nextRow: 0, rowTravel: 0, firstTimeRow: 0, lastBlastRow: -10, lastFrame: 0, endsAt: 0
};
const asset = {
  ship: "./jsFolder/pictures/MathApics/spaceship/spaceship3.png",
  laser: "./jsFolder/pictures/img/laser-blue-1.png"
};

function position(el, x, y) {
  el.style.left = `${x / WIDTH * 100}%`;
  el.style.top = `${y / HEIGHT * 100}%`;
}

function image(src, className = "") {
  const el = document.createElement("img");
  el.src = src;
  el.alt = "";
  el.className = className;
  return el;
}

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function clearBoard() {
  for (const entity of [...state.aliens, ...state.lasers, ...state.effects]) entity.el.remove();
  state.aliens = [];
  state.lasers = [];
  state.effects = [];
}

// Put one time alien somewhere in the starting group. After that,
// roll for bonuses; space out the rare blasts so they do not cluster.
function rowBonus(row) {
  if (row === state.firstTimeRow) {
    const seconds = Math.random() < .7 ? 2 : 3;
    return { kind: "time", seconds, label: "+" + seconds + "s" };
  }
  if (row < ROW_COUNT) return null;
  const roll = Math.random();
  if (roll < .09 && row - state.lastBlastRow >= 5) {
    state.lastBlastRow = row;
    return { kind: "blast", label: "✹" };
  }
  if (roll < .38 && roll >= .09) {
    const timeRoll = Math.random();
    const seconds = timeRoll < .6 ? 2 : timeRoll < .93 ? 3 : 5;
    return { kind: "time", seconds, label: "+" + seconds + "s" };
  }
  return null;
}

// Prime gets its own silhouette, even when it is also odd (or is 2).
// The remaining values use the odd or even shell. This only changes artwork.
function alienShell({ kind, value }) {
  if (kind !== "number") return kind;
  if (value >= 2) {
    let divisor = 2;
    while (divisor * divisor <= value && value % divisor !== 0) divisor++;
    if (divisor * divisor > value) return "prime";
  }
  return value % 2 === 0 ? "even" : "odd";
}

// Fill every slot. The guaranteed pair and one random number are
// mixed among plain aliens. Only hits can open gaps in a live row.
function addRow(y, sway = 0) {
  const row = state.nextRow++;
  const value = randomInt(1, state.target - 1);
  const partner = state.target - value;
  const max = state.target - 1 + LEVELS[state.level].extra;
  const candidates = Array.from({ length: max }, (_, i) => i + 1)
    .filter(candidate => candidate !== value && candidate !== partner);
  const choices = [
    { kind: "number", value },
    { kind: "number", value: partner },
    { kind: "number", value: candidates[randomInt(0, candidates.length - 1)] }
  ];
  const bonus = rowBonus(row);
  if (bonus) choices.push(bonus);
  while (choices.length < COLUMNS) choices.push({ kind: "blank" });
  for (let i = choices.length - 1; i > 0; i--) {
    const j = randomInt(0, i);
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  choices.forEach((choice, column) => {
    const el = document.createElement("div");
    const shell = alienShell(choice);
    el.className = "enemy enemy-" + shell;
    if (choice.seconds) el.classList.add("time-" + choice.seconds);
    el.append(image("./jsFolder/aliens/" + shell + ".svg?v=2"));
    if (choice.kind === "blank") {
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", "Blank alien");
    } else {
      const label = document.createElement("span");
      label.textContent = choice.label ?? choice.value;
      if (choice.kind === "blast") label.setAttribute("aria-label", "Blast");
      el.append(label);
    }
    const lane = 70 + 94 * column;
    const x = lane + sway;
    position(el, x, y);
    game.append(el);
    state.aliens.push({ ...choice, x, y, lane, row, column, el });
  });
}

function startBoard() {
  const previous = state.target;
  const { min, max } = LEVELS[state.level];
  let target = randomInt(min, max);
  if (target === previous) target = target === max ? min : target + 1;
  state.target = target;
  state.numbers = [];
  state.elapsed = 0;
  state.nextRow = 0;
  state.rowTravel = 0;
  state.firstTimeRow = randomInt(0, ROW_COUNT - 1);
  state.lastBlastRow = -10;
  for (let i = ROW_COUNT - 1; i >= 0; i--) addRow(ROW_TOP + i * ROW_SPACING);
  document.querySelector("#target").textContent = target;
  document.querySelector("#level-display").textContent = "Level " + state.level;
  document.querySelector("#sum").textContent = "Use up to " + MAX_NUMBERS + " numbers";
}

function feedback(text) {
  document.querySelector("#feedback").textContent = text;
}

function updateScore() {
  document.querySelector("#score").textContent = state.score;
}

function removeAlien(alien) {
  alien.el.remove();
  state.aliens = state.aliens.filter(other => other !== alien);
}

// The blast clears the eight neighboring slots. Cleared aliens never count
// toward a sum and cannot chain-trigger another power-up.
function blast(alien, now) {
  const ring = document.createElement("div");
  ring.className = "blast-ring";
  ring.setAttribute("aria-hidden", "true");
  position(ring, alien.x, alien.y);
  game.append(ring);
  state.effects.push({ el: ring, expires: now + 430 });
  const neighbors = state.aliens.filter(other =>
    Math.abs(other.row - alien.row) <= 1 && Math.abs(other.column - alien.column) <= 1
  );
  for (const other of neighbors) removeAlien(other);
  feedback("Blast! Nearby aliens cleared.");
}

// Power-ups never interrupt an unfinished sum.
function collect(alien, now) {
  removeAlien(alien);
  if (alien.kind === "blank") {
    feedback("Path cleared!");
    return;
  }
  if (alien.kind === "time") {
    state.endsAt += alien.seconds * 1000;
    feedback("+" + alien.seconds + " seconds!");
    return;
  }
  if (alien.kind === "blast") {
    blast(alien, now);
    return;
  }
  // Keep collecting while the sum is below the target and slots remain.
  // Resolve immediately on an exact hit, an overshoot, or the fourth number.
  state.numbers.push(alien.value);
  const count = state.numbers.length;
  const total = state.numbers.reduce((sum, value) => sum + value, 0);
  document.querySelector("#sum").textContent = state.numbers.join(" + ") + " = " + total;
  if (total < state.target && count < MAX_NUMBERS) {
    feedback("Keep adding (" + count + "/" + MAX_NUMBERS + ")");
    return;
  }

  const correct = total === state.target;
  const previousScore = state.score;
  state.score = Math.max(0, state.score + (correct ? CORRECT_POINTS : -WRONG_POINTS));
  const lost = previousScore - state.score;
  const reason = total > state.target ? "Over the target!" : "Still short after four!";
  feedback(correct ? "Correct! +" + CORRECT_POINTS + " points" :
    reason + (lost ? " −" + lost + (lost === 1 ? " point" : " points") : " Try again."));
  updateScore();
  state.numbers = [];
}

function movePlayer(distance) {
  state.x = Math.max(30, Math.min(WIDTH - 30, state.x + distance));
  position(state.ship, state.x, SHIP_Y);
}

function shoot() {
  if (!state.running || state.cooldown > 0) return;
  const el = image(asset.laser, "laser");
  const y = SHIP_Y - 28;
  position(el, state.x, y);
  game.append(el);
  state.lasers.push({ x: state.x, y, el });
  state.cooldown = SHOT_COOLDOWN;
}

function updateAliens(dt) {
  state.elapsed += dt;
  const sway = Math.sin(state.elapsed * 1.45) * 22;
  const travel = ALIEN_SPEED * dt;
  for (const alien of state.aliens) {
    alien.x = alien.lane + sway;
    alien.y += travel;
    position(alien.el, alien.x, alien.y);
  }
  // The conveyor keeps running even when a sum scores or a row is cleared.
  state.rowTravel += travel;
  while (state.rowTravel >= ROW_SPACING) {
    state.rowTravel -= ROW_SPACING;
    addRow(ROW_TOP + state.rowTravel, sway);
  }
}

// Use board coordinates for hits so the rules are the same on every screen.
function updateLasers(dt, now) {
  for (const laser of [...state.lasers]) {
    const before = laser.y;
    laser.y -= LASER_SPEED * dt;
    // When more than one row is lined up, hit the closest alien first.
    const hit = state.aliens.reduce((nearest, alien) =>
      Math.abs(alien.x - laser.x) <= 33 &&
      laser.y <= alien.y + 26 && before >= alien.y - 24 &&
      (!nearest || alien.y > nearest.y) ? alien : nearest, null
    );
    if (hit || laser.y < -20) {
      laser.el.remove();
      state.lasers = state.lasers.filter(other => other !== laser);
      if (hit) collect(hit, now);
    } else {
      position(laser.el, laser.x, laser.y);
    }
  }
}

function endRound(reason) {
  state.running = false;
  cancelAnimationFrame(state.frame);
  keys.clear();
  pointers.clear();
  clearBoard();
  if (reason === "crash") state.ship.remove();
  for (const button of buttons) button.disabled = true;
  document.querySelector("#round-title").textContent = reason === "crash" ? "Ship hit!" : "Time’s up!";
  document.querySelector("#round-summary").textContent = `Final score: ${state.score}`;
  startButton.textContent = "Play again";
  panel.hidden = false;
  startButton.focus({ preventScroll: true });
}

function tick(now) {
  if (!state.running) return;
  const dt = Math.min(Math.max(0, now - state.lastFrame) / 1000, 0.05);
  state.lastFrame = now;
  const remaining = Math.max(0, Math.ceil((state.endsAt - now) / 1000));
  const timer = document.querySelector("#time");
  if (timer.textContent !== `${remaining}s`) timer.textContent = `${remaining}s`;
  if (remaining === 0) return endRound("time");

  const held = control => keys.has(control) || [...pointers.values()].includes(control);
  movePlayer((Number(held("right")) - Number(held("left"))) * PLAYER_SPEED * dt);
  state.cooldown = Math.max(0, state.cooldown - dt);
  if (held("space")) shoot();

  updateAliens(dt);
  updateLasers(dt, now);
  for (const alien of state.aliens) {
    if (Math.abs(alien.x - state.x) < 42 && Math.abs(alien.y - SHIP_Y) < 34) {
      return endRound("crash");
    }
  }
  state.aliens = state.aliens.filter(alien => {
    if (alien.y < HEIGHT + 50) return true;
    alien.el.remove();
    return false;
  });
  state.effects = state.effects.filter(effect => {
    if (now < effect.expires) return true;
    effect.el.remove();
    return false;
  });
  state.frame = requestAnimationFrame(tick);
}

function startRound() {
  if (state.running) return;
  const selected = document.querySelector("#level-select").value;
  state.level = Object.hasOwn(LEVELS, selected) ? selected : "1";
  state.score = 0;
  state.cooldown = 0;
  state.lastFrame = performance.now();
  state.endsAt = state.lastFrame + ROUND_SECONDS * 1000;
  state.ship?.remove();
  state.ship = image(asset.ship, "player");
  game.append(state.ship);
  state.running = true;
  updateScore();
  document.querySelector("#time").textContent = `${ROUND_SECONDS}s`;
  feedback("");
  movePlayer(WIDTH / 2 - state.x);
  startBoard();
  panel.hidden = true;
  for (const button of buttons) button.disabled = false;
  game.focus({ preventScroll: true });
  state.frame = requestAnimationFrame(tick);
}

startButton.addEventListener("click", startRound);
window.addEventListener("keydown", event => {
  const control = controls[event.code];
  if (!state.running || !control || event.target.closest?.("button, a")) return;
  event.preventDefault();
  keys.add(control);
  if (control === "space" && !event.repeat) shoot();
});
window.addEventListener("keyup", event => keys.delete(controls[event.code]));

// Pointer capture keeps held touch controls working when fingers slide.
for (const button of buttons) {
  button.disabled = true;
  button.addEventListener("pointerdown", event => {
    if (!state.running || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    const key = button.dataset.key;
    pointers.set(event.pointerId, key);
    if (key === "space") shoot();
    else movePlayer(key === "left" ? -12 : 12);
    game.focus({ preventScroll: true });
  });
  button.addEventListener("click", event => {
    if (!state.running || event.detail !== 0) return;
    const key = button.dataset.key;
    if (key === "space") shoot();
    else movePlayer(key === "left" ? -42 : 42);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(type, event => pointers.delete(event.pointerId));
  }
}
window.addEventListener("blur", () => { keys.clear(); pointers.clear(); });
