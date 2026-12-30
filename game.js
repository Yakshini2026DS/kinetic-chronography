(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelEl = document.getElementById("levelValue");
  const activationsEl = document.getElementById("activationsValue");
  const scoreEl = document.getElementById("scoreValue");
  const livesEl = document.getElementById("livesValue");
  const statusEl = document.getElementById("statusValue");
  const menuOverlay = document.getElementById("menuOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const gameOverStatsEl = document.getElementById("gameOverStats");
  const victoryOverlay = document.getElementById("victoryOverlay");
  const victoryTitleEl = document.getElementById("victoryTitle");
  const victoryStatsEl = document.getElementById("victoryStats");
  const playBtn = document.getElementById("playBtn");
  const resumeBtn = document.getElementById("resumeBtn");
  const pauseRestartBtn = document.getElementById("pauseRestartBtn");
  const pauseMenuBtn = document.getElementById("pauseMenuBtn");
  const gameOverRestartBtn = document.getElementById("gameOverRestartBtn");
  const gameOverMenuBtn = document.getElementById("gameOverMenuBtn");
  const retryBtn = document.getElementById("retryBtn");
  const nextLevelBtn = document.getElementById("nextLevelBtn");
  const victoryMenuBtn = document.getElementById("victoryMenuBtn");
  const soundToggleBtn = document.getElementById("soundToggleBtn");
  const levelBtns = document.querySelectorAll(".level-btn");

  // Web Audio API Mechanical Sound Synthesizer
  let soundEnabled = true;
  let audioCtx = null;
  let lastCrankTickTime = 0;

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "triangle", gainVal = 0.08, endFreq = freq) {
    const ac = ensureAudio();
    if (!ac) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), ac.currentTime + duration);
    }
    gain.gain.setValueAtTime(gainVal, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + duration);
  }

  const sfx = {
    crankTick() {
      const now = performance.now();
      if (now - lastCrankTickTime < 55) return;
      lastCrankTickTime = now;
      playTone(320, 0.04, "square", 0.03, 180);
    },
    activateSuccess() {
      playTone(440, 0.14, "triangle", 0.09, 660);
      setTimeout(() => playTone(660, 0.18, "sine", 0.08, 880), 60);
    },
    activateFail() {
      playTone(150, 0.18, "sawtooth", 0.08, 85);
    },
    gustWarning() {
      playTone(260, 0.22, "sine", 0.05, 390);
    },
    victory() {
      playTone(523, 0.14, "triangle", 0.09);
      setTimeout(() => playTone(659, 0.14, "triangle", 0.09), 110);
      setTimeout(() => playTone(784, 0.26, "triangle", 0.1), 220);
    },
  };

  const LOGICAL_WIDTH = 900;
  const LOGICAL_HEIGHT = 560;
  const STORAGE_KEY = "kinetic_chronograph_high_score";

  const GAME_STATE = {
    MENU: "MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    GAME_OVER: "GAME_OVER",
    VICTORY: "VICTORY",
  };

  let state = GAME_STATE.MENU;
  let score = 0;
  let highScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  let lives = 3;
  let elapsedTime = 0;
  let lastTimestamp = 0;
  let spawnHazardTimer = 0;
  let spawnCoreTimer = 0;
  let windTime = 0;

  const keys = new Set();

  // Mouse & interaction state
  const pointer = { x: 0, y: 0, down: false, draggingCrank: null, lastAngle: 0 };
  let hoveredCrankIndex = -1;
  let selectedCrankIndex = 0;
  let feedbackToasts = [];
  let pulses = [];
  let momentum = 100;

  const masterBeat = {
    phase: 0,
    bpm: 48,
    windowHalfWidth: 0.22,
    syncCount: 0,
  };

  const levelConfig = {
    number: 1,
    name: "LEVEL 1: BASIC TRAINING",
    targetSyncs: 3,
    completed: false,
  };

  const player = {
    x: LOGICAL_WIDTH / 2,
    y: LOGICAL_HEIGHT / 2,
    vx: 0,
    vy: 0,
    radius: 15,
    speed: 310,
    dashSpeed: 760,
    dashDuration: 0.14,
    dashCooldown: 0.9,
    dashTimer: 0,
    dashCooldownTimer: 0,
    invulnTimer: 0,
    facingX: 1,
    facingY: 0,
    vaneAngle: 0,
  };

  let hazards = [];
  let cores = [];
  let particles = [];
  let windStreaks = [];
  let lullZones = [];
  let spawnLullTimer = 4.5;

  // Wind-powered mechanical environment structures
  const gears = [
    { x: 110, y: 110, r: 58, teeth: 14, speed: 0.55, angle: 0, color: "#7c5c2e", rim: "#b68b48" },
    { x: 204, y: 142, r: 38, teeth: 10, speed: -0.84, angle: 0.3, color: "#684b24", rim: "#a0773b" },
    { x: 785, y: 120, r: 64, teeth: 16, speed: -0.45, angle: 0.1, color: "#73542a", rim: "#b68b48" },
    { x: 690, y: 168, r: 34, teeth: 9, speed: 0.85, angle: 0.5, color: "#5e4320", rim: "#966f35" },
    { x: 150, y: 455, r: 52, teeth: 12, speed: -0.6, angle: 0, color: "#6c4f26", rim: "#a67d3f" },
    { x: 760, y: 445, r: 56, teeth: 14, speed: 0.5, angle: 0.2, color: "#75572c", rim: "#b68b48" },
  ];

  let cranks = [];
  let conveyors = [];
  let relayStations = [];

  function setupLevel(levelNum) {
    levelConfig.number = levelNum;
    levelConfig.completed = false;
    masterBeat.syncCount = 0;

    if (levelNum === 1) {
      levelConfig.name = "LEVEL 1: BASIC TRAINING";
      levelConfig.targetSyncs = 3;
      masterBeat.bpm = 48;
      masterBeat.windowHalfWidth = 0.22;

      cranks = [
        {
          id: 1,
          label: "CRANK A",
          cx: 220,
          cy: 280,
          r: 34,
          rodLen: 115,
          angle: 0,
          angularVelocity: 0,
          targetAngle: Math.PI * 0.25,
          tolerance: 0.34,
          speed: 0.22,
          axis: "x",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 0,
          conveyorIndex: 0,
        },
      ];
      conveyors = [
        { x: 230, y: 135, width: 440, height: 22, speed: 36, offset: 0, dir: 1 },
      ];
      relayStations = [
        { x: 680, y: 280, pulse: 0, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY A" },
      ];
    } else if (levelNum === 2) {
      levelConfig.name = "LEVEL 2: CONVEYOR SYSTEM";
      levelConfig.targetSyncs = 5;
      masterBeat.bpm = 64;
      masterBeat.windowHalfWidth = 0.19;

      cranks = [
        {
          id: 1,
          label: "CRANK A",
          cx: 130,
          cy: 120,
          r: 30,
          rodLen: 110,
          angle: 0,
          angularVelocity: 0,
          targetAngle: Math.PI * 0.25,
          tolerance: 0.3,
          speed: 0.35,
          axis: "x",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 0,
          conveyorIndex: 0,
        },
        {
          id: 2,
          label: "CRANK B",
          cx: 770,
          cy: 120,
          r: 32,
          rodLen: 105,
          angle: 1.2,
          angularVelocity: 0,
          targetAngle: -Math.PI * 0.65,
          tolerance: 0.3,
          speed: -0.32,
          axis: "y",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 1,
          conveyorIndex: 1,
        },
      ];
      conveyors = [
        { x: 210, y: 155, width: 480, height: 24, speed: 68, offset: 0, dir: 1 },
        { x: 210, y: 400, width: 480, height: 24, speed: 74, offset: 0, dir: -1 },
      ];
      relayStations = [
        { x: 105, y: 300, pulse: 0, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY A" },
        { x: 795, y: 300, pulse: 1.8, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY B" },
      ];
    } else if (levelNum === 3) {
      levelConfig.name = "LEVEL 3: TWIN RELAYS";
      levelConfig.targetSyncs = 4;
      masterBeat.bpm = 76;
      masterBeat.windowHalfWidth = 0.17;

      cranks = [
        {
          id: 1,
          label: "CRANK A",
          cx: 150,
          cy: 140,
          r: 30,
          rodLen: 110,
          angle: 0,
          angularVelocity: 0,
          targetAngle: Math.PI * 0.35,
          tolerance: 0.28,
          speed: 0.4,
          axis: "x",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 0,
          conveyorIndex: 0,
        },
        {
          id: 2,
          label: "CRANK B",
          cx: 750,
          cy: 140,
          r: 32,
          rodLen: 105,
          angle: 1.4,
          angularVelocity: 0,
          targetAngle: -Math.PI * 0.55,
          tolerance: 0.28,
          speed: -0.38,
          axis: "y",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 1,
          conveyorIndex: 1,
        },
      ];
      conveyors = [
        { x: 220, y: 185, width: 460, height: 22, speed: 64, offset: 0, dir: 1 },
        { x: 220, y: 390, width: 460, height: 22, speed: 64, offset: 0, dir: -1 },
      ];
      relayStations = [
        { x: 120, y: 360, pulse: 0, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY A", beatCenter: 0.28, windowHalfWidth: 0.13, syncCount: 0, targetSyncs: 2 },
        { x: 780, y: 360, pulse: 1.8, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY B", beatCenter: 0.72, windowHalfWidth: 0.13, syncCount: 0, targetSyncs: 2 },
      ];
    } else if (levelNum === 4) {
      levelConfig.name = "LEVEL 4: STORM CHALLENGE";
      levelConfig.targetSyncs = 6;
      masterBeat.bpm = 92;
      masterBeat.windowHalfWidth = 0.11;

      cranks = [
        {
          id: 1,
          label: "CRANK A",
          cx: 130,
          cy: 125,
          r: 28,
          rodLen: 100,
          angle: 0,
          angularVelocity: 0,
          targetAngle: Math.PI * 0.3,
          tolerance: 0.26,
          speed: 0.48,
          axis: "x",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 0,
          conveyorIndex: 0,
        },
        {
          id: 2,
          label: "CRANK B",
          cx: 770,
          cy: 125,
          r: 28,
          rodLen: 100,
          angle: 1.3,
          angularVelocity: 0,
          targetAngle: -Math.PI * 0.55,
          tolerance: 0.26,
          speed: -0.45,
          axis: "y",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 1,
          conveyorIndex: 1,
        },
        {
          id: 3,
          label: "CRANK C",
          cx: 450,
          cy: 455,
          r: 28,
          rodLen: 95,
          angle: 2.1,
          angularVelocity: 0,
          targetAngle: Math.PI * 0.8,
          tolerance: 0.26,
          speed: 0.5,
          axis: "x",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 2,
          conveyorIndex: 2,
        },
      ];
      conveyors = [
        { x: 200, y: 155, width: 500, height: 22, speed: 82, offset: 0, dir: 1 },
        { x: 200, y: 270, width: 500, height: 22, speed: 88, offset: 0, dir: -1 },
        { x: 200, y: 380, width: 500, height: 22, speed: 80, offset: 0, dir: 1 },
      ];
      relayStations = [
        { x: 105, y: 320, pulse: 0, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY A", beatCenter: 0.2, windowHalfWidth: 0.11, syncCount: 0, targetSyncs: 2 },
        { x: 795, y: 320, pulse: 1.4, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY B", beatCenter: 0.5, windowHalfWidth: 0.11, syncCount: 0, targetSyncs: 2 },
        { x: 450, y: 105, pulse: 2.8, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY C", beatCenter: 0.8, windowHalfWidth: 0.11, syncCount: 0, targetSyncs: 2 },
      ];
    } else {
      levelConfig.name = `LEVEL ${levelNum}: MASTER CHRONOGRAPH`;
      levelConfig.targetSyncs = 9;
      masterBeat.bpm = Math.min(120, 104 + (levelNum - 5) * 6);
      masterBeat.windowHalfWidth = 0.1;

      cranks = [
        {
          id: 1,
          label: "CRANK A",
          cx: 130,
          cy: 125,
          r: 28,
          rodLen: 100,
          angle: 0,
          angularVelocity: 0,
          targetAngle: Math.PI * 0.3,
          tolerance: 0.24,
          speed: 0.55,
          axis: "x",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 0,
          conveyorIndex: 0,
        },
        {
          id: 2,
          label: "CRANK B",
          cx: 770,
          cy: 125,
          r: 28,
          rodLen: 100,
          angle: 1.3,
          angularVelocity: 0,
          targetAngle: -Math.PI * 0.55,
          tolerance: 0.24,
          speed: -0.52,
          axis: "y",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 1,
          conveyorIndex: 1,
        },
        {
          id: 3,
          label: "CRANK C",
          cx: 450,
          cy: 455,
          r: 28,
          rodLen: 95,
          angle: 2.1,
          angularVelocity: 0,
          targetAngle: Math.PI * 0.8,
          tolerance: 0.24,
          speed: 0.58,
          axis: "x",
          charge: 0,
          activeTimer: 0,
          failTimer: 0,
          relayIndex: 2,
          conveyorIndex: 2,
        },
      ];
      conveyors = [
        { x: 200, y: 155, width: 500, height: 22, speed: 92, offset: 0, dir: 1 },
        { x: 200, y: 270, width: 500, height: 22, speed: 96, offset: 0, dir: -1 },
        { x: 200, y: 380, width: 500, height: 22, speed: 90, offset: 0, dir: 1 },
      ];
      relayStations = [
        { x: 105, y: 320, pulse: 0, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY A", beatCenter: 0.18, windowHalfWidth: 0.1, syncCount: 0, targetSyncs: 3 },
        { x: 795, y: 320, pulse: 1.4, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY B", beatCenter: 0.5, windowHalfWidth: 0.1, syncCount: 0, targetSyncs: 3 },
        { x: 450, y: 105, pulse: 2.8, rotorAngle: 0, overdriveTimer: 0, synced: false, label: "RELAY C", beatCenter: 0.82, windowHalfWidth: 0.1, syncCount: 0, targetSyncs: 3 },
      ];
    }
    selectedCrankIndex = 0;
  }

  setupLevel(1);

  function initWind() {
    windStreaks = Array.from({ length: 28 }, () => ({
      x: Math.random() * LOGICAL_WIDTH,
      y: Math.random() * LOGICAL_HEIGHT,
      len: 40 + Math.random() * 75,
      speed: 90 + Math.random() * 110,
      alpha: 0.06 + Math.random() * 0.09,
    }));
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = LOGICAL_WIDTH * dpr;
    canvas.height = LOGICAL_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function getCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  }

  function addToast(text, x, y, color = "#f5d076") {
    feedbackToasts.push({ text, x, y, color, life: 1.25, maxLife: 1.25 });
  }

  function addPulse(x, y, color = "#5eead4") {
    pulses.push({ x, y, r: 10, maxR: 130, color, life: 0.5, maxLife: 0.5 });
  }

  function hideAllOverlays() {
    if (menuOverlay) menuOverlay.classList.add("hidden");
    if (pauseOverlay) pauseOverlay.classList.add("hidden");
    if (gameOverOverlay) gameOverOverlay.classList.add("hidden");
    if (victoryOverlay) victoryOverlay.classList.add("hidden");
  }

  function showMainMenu() {
    state = GAME_STATE.MENU;
    hideAllOverlays();
    if (menuOverlay) menuOverlay.classList.remove("hidden");
    updateHud();
  }

  function triggerGameOver() {
    state = GAME_STATE.GAME_OVER;
    hideAllOverlays();
    if (gameOverStatsEl) gameOverStatsEl.textContent = `Final Torque: ${score}`;
    if (gameOverOverlay) gameOverOverlay.classList.remove("hidden");
    updateHud();
  }

  function updateHud() {
    if (levelEl) levelEl.textContent = `${levelConfig.number}`;
    if (activationsEl) activationsEl.textContent = `${masterBeat.syncCount} / ${levelConfig.targetSyncs}`;
    scoreEl.textContent = String(score);
    livesEl.textContent = String(lives);
    statusEl.textContent = state === GAME_STATE.PLAYING ? "ACTIVE" : state.replace("_", " ");
  }

  function resetGame() {
    score = 0;
    lives = 3;
    elapsedTime = 0;
    spawnHazardTimer = 0.6;
    spawnCoreTimer = 0.2;
    hazards = [];
    cores = [];
    particles = [];
    feedbackToasts = [];
    pulses = [];
    lullZones = [];
    spawnLullTimer = 4.0;
    momentum = 100;

    setupLevel(levelConfig.number);
    hideAllOverlays();

    player.x = LOGICAL_WIDTH / 2;
    player.y = LOGICAL_HEIGHT / 2;
    player.vx = 0;
    player.vy = 0;
    player.dashTimer = 0;
    player.dashCooldownTimer = 0;
    player.invulnTimer = 0;
    player.facingX = 1;
    player.facingY = 0;

    spawnCore();
    spawnCore();
    updateHud();
  }

  function startGame() {
    resetGame();
    state = GAME_STATE.PLAYING;
    updateHud();
  }

  function togglePause() {
    if (state === GAME_STATE.PLAYING) {
      state = GAME_STATE.PAUSED;
      if (pauseOverlay) pauseOverlay.classList.remove("hidden");
    } else if (state === GAME_STATE.PAUSED) {
      state = GAME_STATE.PLAYING;
      if (pauseOverlay) pauseOverlay.classList.add("hidden");
    }
    updateHud();
  }

  function spawnCore() {
    const margin = 55;
    let x = LOGICAL_WIDTH / 2;
    let y = LOGICAL_HEIGHT / 2;
    for (let attempt = 0; attempt < 12; attempt++) {
      x = margin + Math.random() * (LOGICAL_WIDTH - margin * 2);
      y = margin + Math.random() * (LOGICAL_HEIGHT - margin * 2);
      const nearCrank = cranks.some((c) => Math.hypot(x - c.cx, y - c.cy) < c.r + 36);
      const nearRelay = relayStations.some((r) => Math.hypot(x - r.x, y - r.y) < 42);
      if (!nearCrank && !nearRelay) break;
    }
    cores.push({
      x,
      y,
      radius: 10,
      pulse: Math.random() * Math.PI * 2,
    });
  }

  function spawnHazard() {
    const side = Math.floor(Math.random() * 4);
    const speed = 120 + Math.min(elapsedTime * 4, 220) + Math.random() * 60;
    const radius = 12 + Math.random() * 7;
    let x = 0;
    let y = 0;

    if (side === 0) {
      x = Math.random() * LOGICAL_WIDTH;
      y = -radius;
    } else if (side === 1) {
      x = LOGICAL_WIDTH + radius;
      y = Math.random() * LOGICAL_HEIGHT;
    } else if (side === 2) {
      x = Math.random() * LOGICAL_WIDTH;
      y = LOGICAL_HEIGHT + radius;
    } else {
      x = -radius;
      y = Math.random() * LOGICAL_HEIGHT;
    }

    const angle = Math.atan2(player.y - y, player.x - x) + (Math.random() - 0.5) * 0.45;
    hazards.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius,
      spin: Math.random() * Math.PI * 2,
    });
  }

  function emitParticles(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 160;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        radius: 2 + Math.random() * 2.5,
        color,
      });
    }
  }

  function normalizeAngleDiff(a, b) {
    let diff = (a - b) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff);
  }

  function isCrankAligned(c) {
    return normalizeAngleDiff(c.angle, c.targetAngle) <= c.tolerance;
  }

  function isInBeatWindow(relay) {
    const center = relay && relay.beatCenter !== undefined ? relay.beatCenter : 0.5;
    const halfW = relay && relay.windowHalfWidth !== undefined ? relay.windowHalfWidth : masterBeat.windowHalfWidth;
    return Math.abs(masterBeat.phase - center) <= halfW;
  }

  function rotateCrank(index, deltaAngle) {
    const c = cranks[index];
    if (!c) return;
    c.angle += deltaAngle;
    c.angularVelocity = Math.max(-8, Math.min(8, c.angularVelocity + deltaAngle * 4.5));
    c.charge = Math.min(1, c.charge + Math.abs(deltaAngle) * 0.16);

    const pinX = c.cx + Math.cos(c.angle) * c.r;
    const pinY = c.cy + Math.sin(c.angle) * c.r;
    emitParticles(pinX, pinY, "#f5d076", 2);
    sfx.crankTick();
  }

  function activateMechanism(index) {
    const c = cranks[index];
    if (!c) return;
    const relay = relayStations[c.relayIndex];
    const belt = conveyors[c.conveyorIndex];

    if (!isCrankAligned(c)) {
      c.failTimer = 0.6;
      c.angularVelocity = -c.angularVelocity * 0.5;
      if (levelConfig.number >= 4) momentum = Math.max(0, momentum - 20);
      addPulse(c.cx, c.cy, "#f43f5e");
      emitParticles(c.cx, c.cy, "#f43f5e", 14);
      addToast("MISALIGNED!", c.cx, c.cy - 44, "#f43f5e");
      sfx.activateFail();
      return;
    }

    if (!isInBeatWindow(relay)) {
      c.failTimer = 0.6;
      c.angularVelocity = -c.angularVelocity * 0.4;
      if (levelConfig.number >= 4) momentum = Math.max(0, momentum - 20);
      addPulse(c.cx, c.cy, "#fb923c");
      emitParticles(c.cx, c.cy, "#fb923c", 14);
      addToast("OFF BEAT!", c.cx, c.cy - 44, "#fb923c");
      sfx.activateFail();
      return;
    }

    if (levelConfig.number >= 5) {
      const gustBlocked = lullZones.some(
        (lz) =>
          lz.warningTimer <= 0 &&
          (Math.hypot(lz.x - c.cx, lz.y - c.cy) < lz.r + c.r ||
            Math.hypot(lz.x - relay.x, lz.y - relay.y) < lz.r + 24)
      );
      if (gustBlocked) {
        c.failTimer = 0.6;
        momentum = Math.max(0, momentum - 15);
        addPulse(c.cx, c.cy, "#38bdf8");
        emitParticles(c.cx, c.cy, "#38bdf8", 14);
        addToast("GUST INTERRUPTED!", c.cx, c.cy - 44, "#38bdf8");
        sfx.activateFail();
        return;
      }
    }

    c.activeTimer = 2.5;
    c.charge = 0;
    c.targetAngle = (Math.random() - 0.5) * Math.PI * 2;
    relay.overdriveTimer = 2.5;
    if (levelConfig.number >= 4) momentum = Math.min(100, momentum + 25);
    if (levelConfig.number >= 3) {
      relay.syncCount = Math.min(relay.targetSyncs, (relay.syncCount || 0) + 1);
      relay.synced = relay.syncCount >= relay.targetSyncs;
      masterBeat.syncCount = relayStations.reduce((sum, r) => sum + (r.syncCount || 0), 0);
    } else {
      masterBeat.syncCount += 1;
    }
    score += 250;

    if (levelConfig.number >= 2 && masterBeat.syncCount % 3 === 0) {
      for (const b of conveyors) {
        b.dir *= -1;
        addPulse(b.x + b.width / 2, b.y + b.height / 2, "#f5d076");
      }
      addToast("CONVEYORS REVERSED!", LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 - 30, "#f5d076");
    } else if (levelConfig.number === 1) {
      belt.dir *= -1;
    }

    const isComplete =
      levelConfig.number >= 3
        ? relayStations.every((r) => r.synced)
        : masterBeat.syncCount >= levelConfig.targetSyncs;

    if (isComplete && !levelConfig.completed) {
      levelConfig.completed = true;
      state = GAME_STATE.VICTORY;
      victoryTitleEl.textContent =
        levelConfig.number >= 5
          ? "MASTER CHRONOGRAPH COMPLETE!"
          : `LEVEL ${levelConfig.number} COMPLETE!`;
      victoryStatsEl.textContent = `Successful Activations: ${masterBeat.syncCount} / ${levelConfig.targetSyncs} • Torque: ${score}`;
      if (nextLevelBtn) {
        nextLevelBtn.textContent = levelConfig.number >= 5 ? "Play Again (LVL 1)" : "Next Level";
      }
      victoryOverlay.classList.remove("hidden");
      sfx.victory();
      updateHud();
    }

    addPulse(c.cx, c.cy, "#34d399");
    addPulse(relay.x, relay.y, "#5eead4");
    emitParticles(relay.x, relay.y, "#34d399", 18);
    addToast(`RELAY SYNCED! +250`, c.cx, c.cy - 44, "#34d399");
    sfx.activateSuccess();

    // Clear hazards near the activated relay station
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      if (Math.hypot(h.x - relay.x, h.y - relay.y) < 140) {
        emitParticles(h.x, h.y, "#5eead4", 10);
        hazards.splice(i, 1);
        score += 50;
      }
    }
    if (score > highScore) {
      highScore = score;
      localStorage.setItem(STORAGE_KEY, String(highScore));
    }
    updateHud();
  }

  function triggerDash() {
    if (state !== GAME_STATE.PLAYING) return;
    if (player.dashCooldownTimer > 0 || player.dashTimer > 0) return;
    player.dashTimer = player.dashDuration;
    player.dashCooldownTimer = player.dashCooldown;
    emitParticles(player.x, player.y, "#f5d076", 10);
  }

  function updateEnvironment(dt) {
    windTime += dt;
    masterBeat.phase = (masterBeat.phase + (masterBeat.bpm / 60) * dt) % 1;
    const windFactor = 1 + Math.sin(windTime * 0.7) * 0.22;

    for (const streak of windStreaks) {
      streak.x += streak.speed * windFactor * dt;
      if (streak.x > LOGICAL_WIDTH + streak.len) {
        streak.x = -streak.len;
        streak.y = Math.random() * LOGICAL_HEIGHT;
      }
    }

    for (const g of gears) {
      g.angle += g.speed * windFactor * dt;
    }
    masterBeat.syncCount = 0;
    levelConfig.completed = false;
    victoryOverlay.classList.add("hidden");

    for (const c of cranks) {
      const boost = c.activeTimer > 0 ? 2.4 : 1;
      c.angle += (c.speed * windFactor * boost + c.angularVelocity) * dt;
      c.angularVelocity *= Math.pow(0.08, dt);
      if (Math.abs(c.angularVelocity) < 0.01) c.angularVelocity = 0;
      if (c.activeTimer > 0) c.activeTimer = Math.max(0, c.activeTimer - dt);
      if (c.failTimer > 0) c.failTimer = Math.max(0, c.failTimer - dt);
    }
    for (const belt of conveyors) {
      let beltSlow = 1;
      for (const lz of lullZones) {
        if (
          lz.warningTimer <= 0 &&
          lz.x + lz.r > belt.x &&
          lz.x - lz.r < belt.x + belt.width &&
          lz.y + lz.r > belt.y &&
          lz.y - lz.r < belt.y + belt.height
        ) {
          beltSlow = lz.type === "surge" ? 1.65 : 0.3;
          break;
        }
      }
      belt.slowFactor = beltSlow;
      belt.offset = (belt.offset + belt.speed * beltSlow * windFactor * belt.dir * dt) % 24;
    }

    if (state === GAME_STATE.PLAYING && levelConfig.number >= 2) {
      const maxZones = levelConfig.number >= 4 ? 3 : 2;
      spawnLullTimer -= dt;
      if (spawnLullTimer <= 0 && lullZones.length < maxZones) {
        const laneY =
          conveyors.length > 0
            ? conveyors[Math.floor(Math.random() * conveyors.length)].y + 11
            : 280;
        const fromLeft = Math.random() < 0.5;
        const isSurge = levelConfig.number >= 4 && Math.random() < 0.5;
        lullZones.push({
          x: fromLeft ? 160 : LOGICAL_WIDTH - 160,
          y: laneY,
          r: 68,
          vx: (fromLeft ? 1 : -1) * (levelConfig.number >= 4 ? 55 : 40),
          vy: 0,
          type: isSurge ? "surge" : "lull",
          warningTimer: 1.6,
          activeTimer: 7.5,
        });
        sfx.gustWarning();
        spawnLullTimer = levelConfig.number >= 4 ? 4.5 : 7.5;
      }
    }

    for (let i = lullZones.length - 1; i >= 0; i--) {
      const lz = lullZones[i];
      if (lz.warningTimer > 0) {
        lz.warningTimer = Math.max(0, lz.warningTimer - dt);
      } else {
        lz.x += lz.vx * dt;
        lz.y += lz.vy * dt;
        lz.activeTimer -= dt;
        if (lz.activeTimer <= 0 || lz.x < -lz.r || lz.x > LOGICAL_WIDTH + lz.r) {
          lullZones.splice(i, 1);
        }
      }
    }
    for (const relay of relayStations) {
      const boost = relay.overdriveTimer > 0 ? 2.8 : 1;
      relay.pulse += dt * 3.2 * boost;
      relay.rotorAngle += 2.6 * windFactor * boost * dt;
      if (relay.overdriveTimer > 0) relay.overdriveTimer = Math.max(0, relay.overdriveTimer - dt);
    }

    for (let i = feedbackToasts.length - 1; i >= 0; i--) {
      const t = feedbackToasts[i];
      t.y -= 22 * dt;
      t.life -= dt;
      if (t.life <= 0) feedbackToasts.splice(i, 1);
    }

    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      p.life -= dt;
      p.r = p.maxR * (1 - p.life / p.maxLife);
      if (p.life <= 0) pulses.splice(i, 1);
    }
  }

  function update(dt) {
    updateEnvironment(dt);

    // Keyboard crank rotation
    if (state === GAME_STATE.PLAYING) {
      if (keys.has("KeyQ")) rotateCrank(selectedCrankIndex, -3.2 * dt);
      if (keys.has("KeyE")) rotateCrank(selectedCrankIndex, 3.2 * dt);
    }

    if (state !== GAME_STATE.PLAYING) return;

    elapsedTime += dt;
    player.vaneAngle += dt * (player.dashTimer > 0 ? 18 : 6);

    if (levelConfig.number >= 4) {
      momentum = Math.max(0, momentum - 2.2 * dt);
      if (momentum <= 0) {
        triggerGameOver();
        return;
      }
    }

    if (player.dashTimer > 0) player.dashTimer = Math.max(0, player.dashTimer - dt);
    if (player.dashCooldownTimer > 0) player.dashCooldownTimer = Math.max(0, player.dashCooldownTimer - dt);
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);

    let moveX = 0;
    let moveY = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) moveX -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) moveX += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) moveY -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) moveY += 1;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      moveX /= len;
      moveY /= len;
      player.facingX = moveX;
      player.facingY = moveY;
    }

    const activeSpeed = player.dashTimer > 0 ? player.dashSpeed : player.speed;
    player.vx = (player.dashTimer > 0 ? player.facingX : moveX) * activeSpeed;
    player.vy = (player.dashTimer > 0 ? player.facingY : moveY) * activeSpeed;

    for (const belt of conveyors) {
      if (
        player.x >= belt.x &&
        player.x <= belt.x + belt.width &&
        player.y >= belt.y - player.radius &&
        player.y <= belt.y + belt.height + player.radius
      ) {
        player.vx += belt.dir * belt.speed * 0.85;
      }
    }

    player.x = Math.max(player.radius, Math.min(LOGICAL_WIDTH - player.radius, player.x + player.vx * dt));
    player.y = Math.max(player.radius, Math.min(LOGICAL_HEIGHT - player.radius, player.y + player.vy * dt));

    spawnHazardTimer -= dt;
    if (spawnHazardTimer <= 0) {
      spawnHazard();
      spawnHazardTimer = Math.max(0.32, 1.15 - elapsedTime * 0.015);
    }

    spawnCoreTimer -= dt;
    if (spawnCoreTimer <= 0 && cores.length < 4) {
      spawnCore();
      spawnCoreTimer = 2.2;
    }

    for (let i = cores.length - 1; i >= 0; i--) {
      const core = cores[i];
      core.pulse += dt * 4;
      const dist = Math.hypot(player.x - core.x, player.y - core.y);
      if (dist < player.radius + core.radius) {
        cores.splice(i, 1);
        score += 100;
        if (score > highScore) {
          highScore = score;
          localStorage.setItem(STORAGE_KEY, String(highScore));
        }
        emitParticles(core.x, core.y, "#f5d076", 14);
        addToast("+100 TORQUE", core.x, core.y - 14, "#f5d076");
        updateHud();
      }
    }

    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.spin += dt * 5;

      if (
        h.x < -60 ||
        h.x > LOGICAL_WIDTH + 60 ||
        h.y < -60 ||
        h.y > LOGICAL_HEIGHT + 60
      ) {
        hazards.splice(i, 1);
        continue;
      }

      if (player.invulnTimer <= 0 && player.dashTimer <= 0) {
        const dist = Math.hypot(player.x - h.x, player.y - h.y);
        if (dist < player.radius + h.radius - 2) {
          hazards.splice(i, 1);
          lives -= 1;
          player.invulnTimer = 1.25;
          emitParticles(player.x, player.y, "#e05a36", 18);
          addToast("HULL HIT!", player.x, player.y - 20, "#e05a36");
          if (lives <= 0) {
            triggerGameOver();
          }
          updateHud();
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }
  }

  function drawBlueprintGrid() {
    ctx.strokeStyle = "rgba(212, 166, 74, 0.05)";
    ctx.lineWidth = 1;
    const step = 45;
    for (let x = 0; x <= LOGICAL_WIDTH; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= LOGICAL_HEIGHT; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
      ctx.stroke();
    }
  }

  function drawConduits() {
    masterBeat.syncCount = 0;
    levelConfig.completed = false;
    victoryOverlay.classList.add("hidden");

    for (const c of cranks) {
      const relay = relayStations[c.relayIndex];
      ctx.strokeStyle = c.activeTimer > 0 ? "#5eead4" : "rgba(182, 139, 72, 0.28)";
      ctx.lineWidth = c.activeTimer > 0 ? 3 : 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(c.cx, c.cy);
      ctx.lineTo(relay.x, relay.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawGear(g) {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle);

    const toothDepth = 7;
    const outerR = g.r + toothDepth;
    ctx.fillStyle = g.color;
    ctx.strokeStyle = g.rim;
    ctx.lineWidth = 2;

    ctx.beginPath();
    for (let i = 0; i < g.teeth; i++) {
      const a0 = (i / g.teeth) * Math.PI * 2;
      const a1 = ((i + 0.35) / g.teeth) * Math.PI * 2;
      const a2 = ((i + 0.5) / g.teeth) * Math.PI * 2;
      const a3 = ((i + 0.85) / g.teeth) * Math.PI * 2;
      if (i === 0) ctx.moveTo(Math.cos(a0) * g.r, Math.sin(a0) * g.r);
      else ctx.lineTo(Math.cos(a0) * g.r, Math.sin(a0) * g.r);
      ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
      ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
      ctx.lineTo(Math.cos(a3) * g.r, Math.sin(a3) * g.r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(17, 15, 13, 0.7)";
    ctx.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
      ctx.lineTo(Math.cos(a) * (g.r - 10), Math.sin(a) * (g.r - 10));
      ctx.stroke();
    }

    ctx.fillStyle = "#2b2218";
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = g.rim;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  function drawCrank(c, index) {
    const isSelected = index === selectedCrankIndex;
    const isHovered = index === hoveredCrankIndex;
    const aligned = isCrankAligned(c);

    const pinX = c.cx + Math.cos(c.angle) * c.r;
    const pinY = c.cy + Math.sin(c.angle) * c.r;
    const pistonX = c.axis === "x" ? pinX + c.rodLen : c.cx;
    const pistonY = c.axis === "y" ? pinY + c.rodLen : c.cy;

    // Target alignment notch on outer ring
    const targetX = c.cx + Math.cos(c.targetAngle) * (c.r + 16);
    const targetY = c.cy + Math.sin(c.targetAngle) * (c.r + 16);
    ctx.save();
    ctx.fillStyle = c.failTimer > 0 ? "#f43f5e" : aligned ? "#34d399" : "#f5d076";
    ctx.beginPath();
    ctx.arc(targetX, targetY, aligned ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Selection / Hover / Status ring
    if (isSelected || isHovered || c.failTimer > 0 || aligned) {
      ctx.save();
      ctx.strokeStyle =
        c.failTimer > 0
          ? "#f43f5e"
          : aligned
          ? "#34d399"
          : isSelected
          ? "#5eead4"
          : "#f5d076";
      ctx.lineWidth = isSelected || aligned || c.failTimer > 0 ? 2.5 : 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, c.r + 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (isSelected || isHovered) {
        ctx.fillStyle = aligned ? "#34d399" : isSelected ? "#5eead4" : "#f5d076";
        ctx.font = "700 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(aligned ? `${c.label} [READY]` : c.label, c.cx, c.cy - c.r - 22);
      }
      ctx.restore();
    }

    // Piston housing
    ctx.fillStyle = "#2d241b";
    ctx.strokeStyle = "#8c6a38";
    ctx.lineWidth = 2;
    ctx.fillRect(pistonX - 14, pistonY - 14, 28, 28);
    ctx.strokeRect(pistonX - 14, pistonY - 14, 28, 28);

    // Connecting rod
    ctx.strokeStyle = c.activeTimer > 0 ? "#5eead4" : "#cfa14e";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(pinX, pinY);
    ctx.lineTo(pistonX, pistonY);
    ctx.stroke();

    // Crank pin
    ctx.fillStyle = isSelected ? "#5eead4" : "#f5d076";
    ctx.beginPath();
    ctx.arc(pinX, pinY, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawConveyor(belt) {
    ctx.save();
    ctx.fillStyle = "rgba(38, 31, 24, 0.88)";
    ctx.strokeStyle = "#8c6a38";
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.roundRect(belt.x, belt.y, belt.width, belt.height, belt.height / 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(212, 166, 74, 0.35)";
    ctx.lineWidth = 2;
    const step = 24;
    for (let x = belt.x + 14 + belt.offset; x < belt.x + belt.width - 14; x += step) {
      if (x < belt.x + 12) continue;
      ctx.beginPath();
      ctx.moveTo(x, belt.y + 4);
      ctx.lineTo(x + belt.dir * 6, belt.y + belt.height / 2);
      ctx.lineTo(x, belt.y + belt.height - 4);
      ctx.stroke();
    }

    for (const rx of [belt.x + 11, belt.x + belt.width - 11]) {
      ctx.fillStyle = "#b68b48";
      ctx.beginPath();
      ctx.arc(rx, belt.y + belt.height / 2, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = belt.slowFactor > 1 ? "#38bdf8" : belt.slowFactor < 1 ? "#94a3b8" : "#f5d076";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    const modText = belt.slowFactor > 1 ? " (SURGE)" : belt.slowFactor < 1 ? " (SLOWED)" : "";
    ctx.fillText(
      (belt.dir > 0 ? "DIR: >>>" : "DIR: <<<") + modText,
      belt.x + belt.width / 2,
      belt.y - 6
    );
    ctx.restore();
  }

  function drawRelayStation(relay) {
    ctx.save();
    ctx.translate(relay.x, relay.y);

    ctx.fillStyle = "#2b2218";
    ctx.strokeStyle = relay.overdriveTimer > 0 ? "#5eead4" : "#a87e3e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.rotate(relay.rotorAngle);
    ctx.strokeStyle = "#d4a64a";
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18);
      ctx.stroke();
      ctx.fillStyle = "#f5d076";
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 18, Math.sin(a) * 18, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const glow = 0.5 + 0.5 * Math.sin(relay.pulse);
    ctx.fillStyle = `rgba(94, 234, 212, ${0.25 + glow * 0.35})`;
    ctx.beginPath();
    ctx.arc(0, 0, 10 + glow * 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#5eead4";
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();

    if (relay.label) {
      ctx.fillStyle = relay.synced ? "#34d399" : "#b5a48b";
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      const labelText =
        levelConfig.number >= 3
          ? `${relay.label} (${relay.syncCount || 0}/${relay.targetSyncs || 2})`
          : relay.synced
          ? `${relay.label} [SYNCED]`
          : relay.label;
      ctx.fillText(labelText, 0, 38);

      if (levelConfig.number >= 3) {
        const pw = 56;
        const pct = Math.min(1, (relay.syncCount || 0) / (relay.targetSyncs || 2));
        ctx.fillStyle = "rgba(27, 23, 19, 0.85)";
        ctx.fillRect(-pw / 2, 44, pw, 5);
        ctx.fillStyle = relay.synced ? "#34d399" : "#5eead4";
        ctx.fillRect(-pw / 2, 44, pw * pct, 5);
      }
    }

    ctx.restore();
  }

  function drawWindStreaks() {
    ctx.strokeStyle = "#f4ebd9";
    ctx.lineWidth = 1.5;
    for (const s of windStreaks) {
      ctx.globalAlpha = s.alpha;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + s.len, s.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawMasterBeat() {
    const barW = 280;
    const barH = 14;
    const x = (LOGICAL_WIDTH - barW) / 2;
    const y = 18;
    const inWindow =
      levelConfig.number >= 3
        ? relayStations.some((r) => isInBeatWindow(r))
        : isInBeatWindow();

    ctx.save();
    // Outer brass housing
    ctx.fillStyle = "rgba(27, 23, 19, 0.9)";
    ctx.strokeStyle = inWindow ? "#34d399" : "#8c6a38";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, 7);
    ctx.fill();
    ctx.stroke();

    // Sync window zone(s)
    if (levelConfig.number >= 3) {
      for (const r of relayStations) {
        const winW = barW * (r.windowHalfWidth * 2);
        const winX = x + r.beatCenter * barW - winW / 2;
        const rIn = isInBeatWindow(r);
        ctx.fillStyle = rIn ? "rgba(52, 211, 153, 0.5)" : "rgba(94, 234, 212, 0.22)";
        ctx.fillRect(winX, y + 2, winW, barH - 4);
        ctx.fillStyle = rIn ? "#34d399" : "#f5d076";
        ctx.font = "700 9px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(r.label.slice(-1), x + r.beatCenter * barW, y + 10);
      }
    } else {
      const winW = barW * (masterBeat.windowHalfWidth * 2);
      const winX = x + (barW - winW) / 2;
      ctx.fillStyle = inWindow ? "rgba(52, 211, 153, 0.45)" : "rgba(94, 234, 212, 0.22)";
      ctx.fillRect(winX, y + 2, winW, barH - 4);
    }

    // Moving timing needle
    const needleX = x + masterBeat.phase * barW;
    ctx.fillStyle = inWindow ? "#34d399" : "#f5d076";
    ctx.beginPath();
    ctx.roundRect(needleX - 3, y - 3, 6, barH + 6, 3);
    ctx.fill();

    // Label & Level Progress Bar
    ctx.fillStyle = inWindow ? "#34d399" : "#b5a48b";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      `LVL ${levelConfig.number} • ACTIVATIONS: ${masterBeat.syncCount} / ${levelConfig.targetSyncs}`,
      LOGICAL_WIDTH / 2,
      y + barH + 14
    );

    const progW = 160;
    const progX = (LOGICAL_WIDTH - progW) / 2;
    const progY = y + barH + 20;
    ctx.fillStyle = "rgba(27, 23, 19, 0.85)";
    ctx.fillRect(progX, progY, progW, 6);
    ctx.fillStyle = "#34d399";
    ctx.fillRect(progX, progY, progW * Math.min(1, masterBeat.syncCount / levelConfig.targetSyncs), 6);
    ctx.restore();
  }

  function drawLullZones() {
    for (const lz of lullZones) {
      ctx.save();
      const isSurge = lz.type === "surge";
      if (lz.warningTimer > 0) {
        const blink = Math.floor(lz.warningTimer * 8) % 2 === 0;
        ctx.strokeStyle = blink ? (isSurge ? "#38bdf8" : "#fb923c") : "#f5d076";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(lz.x, lz.y, lz.r, 0, Math.PI * 2);
        ctx.stroke();

        // Predictable trajectory preview line
        const dir = lz.vx >= 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(lz.x, lz.y);
        ctx.lineTo(lz.x + dir * 130, lz.y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = isSurge ? "#38bdf8" : "#fb923c";
        ctx.font = "700 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(
          (isSurge ? "SURGE GUST INCOMING " : "GUST-LULL INCOMING ") + (dir > 0 ? ">>>" : "<<<"),
          lz.x,
          lz.y - lz.r - 8
        );
      } else {
        ctx.fillStyle = isSurge ? "rgba(56, 189, 248, 0.14)" : "rgba(148, 163, 184, 0.14)";
        ctx.strokeStyle = isSurge ? "rgba(56, 189, 248, 0.55)" : "rgba(148, 163, 184, 0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(lz.x, lz.y, lz.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isSurge ? "#7dd3fc" : "#cbd5e1";
        ctx.font = "700 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(isSurge ? "TAILWIND SURGE" : "GUST-LULL ZONE", lz.x, lz.y - lz.r - 8);
      }
      ctx.restore();
    }
  }

  function drawMomentumMeter() {
    if (levelConfig.number < 4) return;
    const barW = 160;
    const barH = 10;
    const x = 18;
    const y = 18;
    const pct = Math.max(0, Math.min(1, momentum / 100));
    const isLow = momentum < 30;
    const blink = isLow && Math.floor(windTime * 8) % 2 === 0;

    ctx.save();
    ctx.fillStyle = "rgba(27, 23, 19, 0.9)";
    ctx.strokeStyle = isLow ? "#f43f5e" : "#8c6a38";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isLow ? (blink ? "#f43f5e" : "#fb7185") : momentum < 55 ? "#f5d076" : "#34d399";
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, Math.max(0, (barW - 4) * pct), barH - 4, 3);
    ctx.fill();

    ctx.fillStyle = isLow ? "#f43f5e" : "#f4ebd9";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      isLow ? `LOW MOMENTUM! (${Math.ceil(momentum)}%)` : `MOMENTUM: ${Math.ceil(momentum)}%`,
      x,
      y + barH + 14
    );
    ctx.restore();
  }

  function drawTrainingGuide() {
    if (state !== GAME_STATE.PLAYING) return;
    let hint = "";
    let color = "#f5d076";

    if (levelConfig.number === 1) {
      const crank = cranks[0];
      const aligned = isCrankAligned(crank);
      hint = "STEP 1: Rotate CRANK A (Drag, Scroll, or Q/E) to align with the gold notch.";
      if (levelConfig.completed) {
        hint = "TRAINING COMPLETE! Keep practicing or press P to pause.";
        color = "#34d399";
      } else if (aligned) {
        hint = "STEP 2: Wait for the Master Beat needle in the green zone, then press F or Right-Click!";
        color = "#5eead4";
      }
    } else if (levelConfig.number >= 5) {
      const syncedCount = relayStations.filter((r) => r.synced).length;
      hint = `FINAL OBJECTIVE: Synchronize all 3 relays (${syncedCount}/3 complete) • Maintain Momentum & Avoid Gusts`;
      color = syncedCount === 3 ? "#34d399" : "#f5d076";
    } else {
      return;
    }

    ctx.save();
    ctx.fillStyle = "rgba(17, 15, 13, 0.82)";
    ctx.strokeStyle = "#5c4627";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(110, LOGICAL_HEIGHT - 44, LOGICAL_WIDTH - 220, 30, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(hint, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT - 24);
    ctx.restore();
  }

  function drawOverlay(title, subtitle) {
    ctx.fillStyle = "rgba(17, 15, 13, 0.78)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.textAlign = "center";
    ctx.fillStyle = "#f5d076";
    ctx.font = "700 36px system-ui, sans-serif";
    ctx.fillText(title, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 - 18);

    ctx.fillStyle = "#d6c7b2";
    ctx.font = "500 18px system-ui, sans-serif";
    ctx.fillText(subtitle, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 + 22);
  }

  function render() {
    ctx.fillStyle = "#120f0c";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    drawBlueprintGrid();
    drawWindStreaks();
    drawConduits();
    drawMasterBeat();
    drawMomentumMeter();
    drawTrainingGuide();

    for (const g of gears) drawGear(g);
    cranks.forEach((c, idx) => drawCrank(c, idx));
    for (const belt of conveyors) drawConveyor(belt);
    drawLullZones();
    for (const relay of relayStations) drawRelayStation(relay);

    for (const p of pulses) {
      ctx.save();
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const core of cores) {
      const glow = 1 + Math.sin(core.pulse) * 0.2;
      ctx.fillStyle = "rgba(245, 208, 118, 0.22)";
      ctx.beginPath();
      ctx.arc(core.x, core.y, core.radius * 1.8 * glow, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#f5d076";
      ctx.strokeStyle = "#8c6a38";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(core.x, core.y, core.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    for (const h of hazards) {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(h.spin);
      ctx.fillStyle = "rgba(224, 90, 54, 0.24)";
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * 1.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#e05a36";
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const blink = player.invulnTimer > 0 && Math.floor(player.invulnTimer * 16) % 2 === 0;
    if (!blink) {
      ctx.save();
      ctx.translate(player.x, player.y);

      ctx.fillStyle = player.dashTimer > 0 ? "#fef08a" : "#d4a64a";
      ctx.strokeStyle = "#f4ebd9";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.rotate(player.vaneAngle);
      ctx.strokeStyle = "#2b2218";
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (player.radius - 3), Math.sin(a) * (player.radius - 3));
        ctx.stroke();
      }
      ctx.restore();

      ctx.strokeStyle = "#f5d076";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(player.facingX * (player.radius + 7), player.facingY * (player.radius + 7));
      ctx.stroke();

      ctx.restore();
    }

    for (const t of feedbackToasts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
      ctx.fillStyle = t.color;
      ctx.font = "700 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    if (state === GAME_STATE.MENU) {
      drawOverlay("KINETIC CHRONOGRAPH", "Press Enter to Start • Click/Tab Cranks • Q/E or Drag to Rotate • F to Activate");
    } else if (state === GAME_STATE.PAUSED) {
      drawOverlay("PAUSED", "Press P or Esc to Resume");
    } else if (state === GAME_STATE.GAME_OVER) {
      drawOverlay("SYSTEM HALTED", `Final Torque: ${score} • Press Enter to Restart`);
    }
  }

  function gameLoop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min((timestamp - lastTimestamp) / 1000, 0.05);
    lastTimestamp = timestamp;

    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  // Mouse Controls
  canvas.addEventListener("mousemove", (e) => {
    const pos = getCanvasCoords(e.clientX, e.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;

    hoveredCrankIndex = cranks.findIndex(
      (c) => Math.hypot(pos.x - c.cx, pos.y - c.cy) <= c.r + 22
    );
    canvas.style.cursor = hoveredCrankIndex !== -1 ? "grab" : "default";

    if (pointer.down && pointer.draggingCrank !== null && state === GAME_STATE.PLAYING) {
      canvas.style.cursor = "grabbing";
      const c = cranks[pointer.draggingCrank];
      const newAngle = Math.atan2(pos.y - c.cy, pos.x - c.cx);
      let delta = newAngle - pointer.lastAngle;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      rotateCrank(pointer.draggingCrank, delta);
      pointer.lastAngle = newAngle;
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    if (state !== GAME_STATE.PLAYING) return;
    const pos = getCanvasCoords(e.clientX, e.clientY);
    const idx = cranks.findIndex(
      (c) => Math.hypot(pos.x - c.cx, pos.y - c.cy) <= c.r + 22
    );
    if (idx !== -1) {
      selectedCrankIndex = idx;
      if (e.button === 2) {
        activateMechanism(idx);
        return;
      }
      pointer.down = true;
      pointer.draggingCrank = idx;
      pointer.lastAngle = Math.atan2(pos.y - cranks[idx].cy, pos.x - cranks[idx].cx);
      addToast(`SELECTED ${cranks[idx].label}`, cranks[idx].cx, cranks[idx].cy - 36, "#5eead4");
    }
  });

  window.addEventListener("mouseup", () => {
    pointer.down = false;
    pointer.draggingCrank = null;
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener(
    "wheel",
    (e) => {
      if (state !== GAME_STATE.PLAYING) return;
      e.preventDefault();
      const target = hoveredCrankIndex !== -1 ? hoveredCrankIndex : selectedCrankIndex;
      rotateCrank(target, e.deltaY > 0 ? 0.25 : -0.25);
    },
    { passive: false }
  );

  // Keyboard Controls
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);

    if (e.code === "Enter" && (state === GAME_STATE.MENU || state === GAME_STATE.GAME_OVER)) {
      startGame();
    } else if (e.code === "KeyP" || e.code === "Escape") {
      togglePause();
    } else if (e.code === "Space") {
      triggerDash();
    } else if (e.code === "Tab" && state === GAME_STATE.PLAYING) {
      selectedCrankIndex = (selectedCrankIndex + 1) % cranks.length;
      const c = cranks[selectedCrankIndex];
      addToast(`SELECTED ${c.label}`, c.cx, c.cy - 36, "#5eead4");
    } else if (e.code === "KeyF" && state === GAME_STATE.PLAYING) {
      activateMechanism(selectedCrankIndex);
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  window.addEventListener("resize", resizeCanvas);

  if (playBtn) playBtn.addEventListener("click", () => { setupLevel(1); startGame(); });
  levelBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const lvl = Number(btn.dataset.level || 1);
      setupLevel(lvl);
      startGame();
    });
  });

  if (resumeBtn) resumeBtn.addEventListener("click", () => togglePause());
  if (pauseRestartBtn) pauseRestartBtn.addEventListener("click", () => startGame());
  if (pauseMenuBtn) pauseMenuBtn.addEventListener("click", () => showMainMenu());
  if (gameOverRestartBtn) gameOverRestartBtn.addEventListener("click", () => startGame());
  if (gameOverMenuBtn) gameOverMenuBtn.addEventListener("click", () => showMainMenu());
  if (victoryMenuBtn) victoryMenuBtn.addEventListener("click", () => showMainMenu());

  retryBtn.addEventListener("click", () => {
    startGame();
  });

  nextLevelBtn.addEventListener("click", () => {
    const nextLvl = levelConfig.number >= 5 ? 1 : levelConfig.number + 1;
    setupLevel(nextLvl);
    startGame();
  });

  if (soundToggleBtn) {
    soundToggleBtn.addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      soundToggleBtn.textContent = soundEnabled ? "Sound: ON" : "Sound: OFF";
    });
  }

  initWind();
  resizeCanvas();
  updateHud();
  requestAnimationFrame(gameLoop);
})();
