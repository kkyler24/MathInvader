"use strict";

// Adjust round length, target range, and scoring here.
const ROUND_SECONDS = 60;
const MIN_TARGET = 5;
const MAX_TARGET = 12;
const CORRECT_POINTS = 3;
const WRONG_POINTS = 2;
const WIDTH = 800;
const HEIGHT = 700;
const SHIP_Y = 625;
const PLAYER_SPEED = 470;
const LASER_SPEED = 760;
const ALIEN_SPEED = 29;
const SHOT_COOLDOWN = 0.35;

const game = document.querySelector("#Game");
const panel = document.querySelector("#round-panel");
const startButton = document.querySelector("#start");
const buttons = [...document.querySelectorAll(".game-controls button")];
const keys = new Set();
const pointers = new Map();
const controls = { ArrowLeft: "left", ArrowRight: "right", Space: "space" };
const state = {
  running: false, frame: 0, score: 0, target: null, first: null,
  x: WIDTH / 2, cooldown: 0, aliens: [], lasers: [], waveTime: 0,
  nextWaveAt: null, lastFrame: 0, endsAt: 0
};
const asset = {
  ship: "./jsFolder/pictures/MathApics/spaceship/spaceship3.png",
  alien: "./jsFolder/pictures/MathApics/invaders_png/angerangryalien1.png",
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

function clearWave() {
  for (const entity of [...state.aliens, ...state.lasers]) entity.el.remove();
  state.aliens = [];
  state.lasers = [];
}

// Every wave has a valid pair plus four other numbers. Shuffle positions,
// then keep each value unchanged until the player sees a new wave.
function spawnWave() {
  clearWave();
  const previous = state.target;
  let target = randomInt(MIN_TARGET, MAX_TARGET);
  if (target === previous) target = target === MAX_TARGET ? MIN_TARGET : target + 1;
  state.target = target;
  state.first = null;
  state.waveTime = 0;
  state.nextWaveAt = null;

  const first = randomInt(1, target - 1);
  const values = [first, target - first];
  while (values.length < 6) values.push(randomInt(1, MAX_TARGET));
  for (let i = values.length - 1; i > 0; i--) {
    const j = randomInt(0, i);
    [values[i], values[j]] = [values[j], values[i]];
  }
  state.aliens = values.map((value, i) => {
    const el = document.createElement("div");
    el.className = "enemy";
    const label = document.createElement("span");
    label.textContent = value;
    el.append(image(asset.alien), label);
    const x = 90 + 124 * i;
    position(el, x, 85);
    game.append(el);
    return { x, y: 85, lane: x, value, el };
  });
  document.querySelector("#target").textContent = target;
  document.querySelector("#pair").textContent = "Pick two numbers";
}

function feedback(text) {
  document.querySelector("#feedback").textContent = text;
}

function updateScore() {
  document.querySelector("#score").textContent = state.score;
}

// A hit collects one number. Only the second hit scores the pair.
function collect(alien, now) {
  alien.el.remove();
  state.aliens = state.aliens.filter(other => other !== alien);
  const pair = document.querySelector("#pair");
  if (state.first === null) {
    state.first = alien.value;
    pair.textContent = `${alien.value} + ?`;
    feedback("Shoot one more alien.");
    return;
  }

  const sum = state.first + alien.value;
  const correct = sum === state.target;
  const previousScore = state.score;
  state.score = Math.max(0, state.score + (correct ? CORRECT_POINTS : -WRONG_POINTS));
  pair.textContent = `${state.first} + ${alien.value} = ${sum}`;
  const lost = previousScore - state.score;
  feedback(correct ? `Correct! +${CORRECT_POINTS} points` :
    lost ? `Not quite. −${lost} ${lost === 1 ? "point" : "points"}` : "Not quite. Try the next pair.");
  updateScore();
  clearWave();
  state.nextWaveAt = now + 1350;
}

function movePlayer(distance) {
  state.x = Math.max(30, Math.min(WIDTH - 30, state.x + distance));
  position(state.ship, state.x, SHIP_Y);
}

function shoot() {
  if (!state.running || state.nextWaveAt !== null || state.cooldown > 0) return;
  const el = image(asset.laser, "laser");
  const y = SHIP_Y - 28;
  position(el, state.x, y);
  game.append(el);
  state.lasers.push({ x: state.x, y, el });
  state.cooldown = SHOT_COOLDOWN;
}

function updateAliens(dt) {
  state.waveTime += dt;
  const sway = Math.sin(state.waveTime * 1.45) * 22;
  for (const alien of state.aliens) {
    alien.x = alien.lane + sway;
    alien.y += ALIEN_SPEED * dt;
    position(alien.el, alien.x, alien.y);
  }
}

// Use board coordinates for hits so the rules are the same on every screen.
function updateLasers(dt, now) {
  for (const laser of [...state.lasers]) {
    const before = laser.y;
    laser.y -= LASER_SPEED * dt;
    const hit = state.aliens.find(alien =>
      Math.abs(alien.x - laser.x) <= 33 &&
      laser.y <= alien.y + 23 && before >= alien.y - 23
    );
    if (hit || laser.y < -20) {
      laser.el.remove();
      state.lasers = state.lasers.filter(other => other !== laser);
      if (hit) collect(hit, now);
      if (state.nextWaveAt !== null) break;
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
  clearWave();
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
  if (state.nextWaveAt !== null && now >= state.nextWaveAt) spawnWave();
  if (held("space")) shoot();

  if (state.nextWaveAt === null) {
    updateAliens(dt);
    updateLasers(dt, now);
    for (const alien of state.aliens) {
      if (Math.abs(alien.x - state.x) < 51 && Math.abs(alien.y - SHIP_Y) < 39) {
        return endRound("crash");
      }
    }
    state.aliens = state.aliens.filter(alien => {
      if (alien.y < HEIGHT + 50) return true;
      alien.el.remove();
      return false;
    });
    if (state.aliens.length === 0 && state.nextWaveAt === null) {
      feedback("Those aliens flew past. Try the next pair!");
      spawnWave();
    }
  }
  state.frame = requestAnimationFrame(tick);
}

function startRound() {
  if (state.running) return;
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
  spawnWave();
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
