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
  let windTime = 0;

  const keys = new Set();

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

  // Wind-powered mechanical environment structures
  const gears = [
    { x: 110, y: 110, r: 58, teeth: 14, speed: 0.55, angle: 0, color: "#7c5c2e", rim: "#b68b48" },
    { x: 204, y: 142, r: 38, teeth: 10, speed: -0.84, angle: 0.3, color: "#684b24", rim: "#a0773b" },
    { x: 785, y: 120, r: 64, teeth: 16, speed: -0.45, angle: 0.1, color: "#73542a", rim: "#b68b48" },
    { x: 690, y: 168, r: 34, teeth: 9, speed: 0.85, angle: 0.5, color: "#5e4320", rim: "#966f35" },
    { x: 150, y: 455, r: 52, teeth: 12, speed: -0.6, angle: 0, color: "#6c4f26", rim: "#a67d3f" },
    { x: 760, y: 445, r: 56, teeth: 14, speed: 0.5, angle: 0.2, color: "#75572c", rim: "#b68b48" },
  ];

  const cranks = [
    { cx: 110, cy: 110, r: 30, rodLen: 110, angle: 0, speed: 0.55, axis: "x" },
    { cx: 785, cy: 120, r: 32, rodLen: 105, angle: 1.2, speed: -0.45, axis: "y" },
  ];

  const conveyors = [
    { x: 230, y: 135, width: 440, height: 22, speed: 48, offset: 0, dir: 1 },
    { x: 210, y: 415, width: 480, height: 22, speed: 54, offset: 0, dir: -1 },
  ];

  const relayStations = [
    { x: 95, y: 280, pulse: 0, rotorAngle: 0 },
    { x: 805, y: 280, pulse: 1.8, rotorAngle: 0 },
  ];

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
    const margin = 55;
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

  function triggerDash() {
    if (state !== GAME_STATE.PLAYING) return;
    if (player.dashCooldownTimer > 0 || player.dashTimer > 0) return;
    player.dashTimer = player.dashDuration;
    player.dashCooldownTimer = player.dashCooldown;
    emitParticles(player.x, player.y, "#f5d076", 10);
  }

  function updateEnvironment(dt) {
    windTime += dt;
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
    for (const c of cranks) {
      c.angle += c.speed * windFactor * dt;
    }
    for (const belt of conveyors) {
      belt.offset = (belt.offset + belt.speed * windFactor * belt.dir * dt) % 24;
    }
    for (const relay of relayStations) {
      relay.pulse += dt * 3.2;
      relay.rotorAngle += 2.6 * windFactor * dt;
    }
  }

  function update(dt) {
    updateEnvironment(dt);

    if (state !== GAME_STATE.PLAYING) return;

    elapsedTime += dt;
    player.vaneAngle += dt * (player.dashTimer > 0 ? 18 : 6);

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

    // Gentle conveyor belt drift when player overlaps a belt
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

    // Inner spokes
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

  function drawCrank(c) {
    const pinX = c.cx + Math.cos(c.angle) * c.r;
    const pinY = c.cy + Math.sin(c.angle) * c.r;
    const pistonX = c.axis === "x" ? pinX + c.rodLen : c.cx;
    const pistonY = c.axis === "y" ? pinY + c.rodLen : c.cy;

    // Piston housing
    ctx.fillStyle = "#2d241b";
    ctx.strokeStyle = "#8c6a38";
    ctx.lineWidth = 2;
    ctx.fillRect(pistonX - 14, pistonY - 14, 28, 28);
    ctx.strokeRect(pistonX - 14, pistonY - 14, 28, 28);

    // Connecting rod
    ctx.strokeStyle = "#cfa14e";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(pinX, pinY);
    ctx.lineTo(pistonX, pistonY);
    ctx.stroke();

    // Crank pin
    ctx.fillStyle = "#f5d076";
    ctx.beginPath();
    ctx.arc(pinX, pinY, 5, 0, Math.PI * 2);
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

    // Moving belt treads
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

    // End rollers
    for (const rx of [belt.x + 11, belt.x + belt.width - 11]) {
      ctx.fillStyle = "#b68b48";
      ctx.beginPath();
      ctx.arc(rx, belt.y + belt.height / 2, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRelayStation(relay) {
    ctx.save();
    ctx.translate(relay.x, relay.y);

    // Brass base plate
    ctx.fillStyle = "#2b2218";
    ctx.strokeStyle = "#a87e3e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Spinning wind-vane rotor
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

    // Pulsing relay lamp
    const glow = 0.5 + 0.5 * Math.sin(relay.pulse);
    ctx.fillStyle = `rgba(94, 234, 212, ${0.25 + glow * 0.35})`;
    ctx.beginPath();
    ctx.arc(0, 0, 10 + glow * 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#5eead4";
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();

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

    for (const g of gears) drawGear(g);
    for (const c of cranks) drawCrank(c);
    for (const belt of conveyors) drawConveyor(belt);
    for (const relay of relayStations) drawRelayStation(relay);

    // Collectible Aether Springs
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

    // Overheated Spark Cogs (hazards)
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

    // Player Wind-Gyro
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

      // Spinning gyro vanes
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

      // Direction pointer
      ctx.strokeStyle = "#f5d076";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(player.facingX * (player.radius + 7), player.facingY * (player.radius + 7));
      ctx.stroke();

      ctx.restore();
    }

    if (state === GAME_STATE.MENU) {
      drawOverlay("KINETIC CHRONOGRAPH", "Press Enter to Start • WASD / Arrows to Move • Space to Dash");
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

  initWind();
  resizeCanvas();
  updateHud();
  requestAnimationFrame(gameLoop);
})();
