(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("scoreValue");
  const highScoreEl = document.getElementById("highScoreValue");
  const livesEl = document.getElementById("livesValue");
  const statusEl = document.getElementById("statusValue");

  const LOGICAL_WIDTH = 900;
  const LOGICAL_HEIGHT = 560;
  const STORAGE_KEY = "kinetic_chronograph_high_score";

  const GAME_STATE = {
    MENU: "MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    GAME_OVER: "GAME_OVER",
  };

  let state = GAME_STATE.MENU;
  let score = 0;
  let highScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  let lives = 3;
  let elapsedTime = 0;
  let lastTimestamp = 0;
  let spawnHazardTimer = 0;
  let spawnCoreTimer = 0;

  const keys = new Set();

  const player = {
    x: LOGICAL_WIDTH / 2,
    y: LOGICAL_HEIGHT / 2,
    vx: 0,
    vy: 0,
    radius: 14,
    speed: 320,
    dashSpeed: 760,
    dashDuration: 0.14,
    dashCooldown: 0.9,
    dashTimer: 0,
    dashCooldownTimer: 0,
    invulnTimer: 0,
    facingX: 1,
    facingY: 0,
  };

  let hazards = [];
  let cores = [];
  let particles = [];
  let stars = [];

  function initStars() {
    stars = Array.from({ length: 55 }, () => ({
      x: Math.random() * LOGICAL_WIDTH,
      y: Math.random() * LOGICAL_HEIGHT,
      r: Math.random() * 1.6 + 0.5,
      alpha: Math.random() * 0.5 + 0.2,
      speed: Math.random() * 18 + 8,
    }));
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = LOGICAL_WIDTH * dpr;
    canvas.height = LOGICAL_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function updateHud() {
    scoreEl.textContent = String(score);
    highScoreEl.textContent = String(highScore);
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
    } else if (state === GAME_STATE.PAUSED) {
      state = GAME_STATE.PLAYING;
    }
    updateHud();
  }

  function spawnCore() {
    const margin = 40;
    cores.push({
      x: margin + Math.random() * (LOGICAL_WIDTH - margin * 2),
      y: margin + Math.random() * (LOGICAL_HEIGHT - margin * 2),
      radius: 10,
      pulse: Math.random() * Math.PI * 2,
    });
  }

  function spawnHazard() {
    const side = Math.floor(Math.random() * 4);
    const speed = 120 + Math.min(elapsedTime * 4, 220) + Math.random() * 60;
    const radius = 12 + Math.random() * 8;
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

  function triggerDash() {
    if (state !== GAME_STATE.PLAYING) return;
    if (player.dashCooldownTimer > 0 || player.dashTimer > 0) return;
    player.dashTimer = player.dashDuration;
    player.dashCooldownTimer = player.dashCooldown;
    emitParticles(player.x, player.y, "#38bdf8", 10);
  }

  function update(dt) {
    for (const star of stars) {
      star.y += star.speed * dt;
      if (star.y > LOGICAL_HEIGHT) {
        star.y = 0;
        star.x = Math.random() * LOGICAL_WIDTH;
      }
    }

    if (state !== GAME_STATE.PLAYING) return;

    elapsedTime += dt;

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
    if (player.dashTimer > 0) {
      player.vx = player.facingX * activeSpeed;
      player.vy = player.facingY * activeSpeed;
    } else {
      player.vx = moveX * activeSpeed;
      player.vy = moveY * activeSpeed;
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
        emitParticles(core.x, core.y, "#facc15", 14);
        updateHud();
      }
    }

    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      h.x += h.vx * dt;
      h.y += h.vy * dt;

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
          emitParticles(player.x, player.y, "#f43f5e", 18);
          if (lives <= 0) {
            state = GAME_STATE.GAME_OVER;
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

  function drawGrid() {
    ctx.strokeStyle = "rgba(56, 189, 248, 0.06)";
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

  function drawOverlay(title, subtitle) {
    ctx.fillStyle = "rgba(7, 11, 18, 0.72)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.textAlign = "center";
    ctx.fillStyle = "#e6edf7";
    ctx.font = "700 36px system-ui, sans-serif";
    ctx.fillText(title, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 - 18);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 18px system-ui, sans-serif";
    ctx.fillText(subtitle, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 + 22);
  }

  function render() {
    ctx.fillStyle = "#070b12";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    drawGrid();

    for (const star of stars) {
      ctx.fillStyle = `rgba(226, 232, 240, ${star.alpha})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const core of cores) {
      const glow = 1 + Math.sin(core.pulse) * 0.2;
      ctx.fillStyle = "rgba(250, 204, 21, 0.2)";
      ctx.beginPath();
      ctx.arc(core.x, core.y, core.radius * 1.8 * glow, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(core.x, core.y, core.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const h of hazards) {
      ctx.fillStyle = "rgba(244, 63, 94, 0.22)";
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius * 1.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
      ctx.fill();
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
      ctx.fillStyle = player.dashTimer > 0 ? "#bae6fd" : "#38bdf8";
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.lineTo(
        player.x + player.facingX * (player.radius + 6),
        player.y + player.facingY * (player.radius + 6)
      );
      ctx.stroke();
    }

    if (state === GAME_STATE.MENU) {
      drawOverlay("KINETIC CHRONOGRAPH", "Press Enter to Start • WASD / Arrows to Move • Space to Dash");
    } else if (state === GAME_STATE.PAUSED) {
      drawOverlay("PAUSED", "Press P or Esc to Resume");
    } else if (state === GAME_STATE.GAME_OVER) {
      drawOverlay("GAME OVER", `Final Score: ${score} • Press Enter to Play Again`);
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

  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);

    if (e.code === "Enter" && (state === GAME_STATE.MENU || state === GAME_STATE.GAME_OVER)) {
      startGame();
    } else if (e.code === "KeyP" || e.code === "Escape") {
      togglePause();
    } else if (e.code === "Space") {
      triggerDash();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  window.addEventListener("resize", resizeCanvas);

  initStars();
  resizeCanvas();
  updateHud();
  requestAnimationFrame(gameLoop);
})();
