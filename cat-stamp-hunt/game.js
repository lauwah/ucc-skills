(() => {
  'use strict';

  const Logic = globalThis.UCCGameLogic;
  if (!Logic) throw new Error('Game logic failed to load');

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const ui = {
    floorLabel: document.getElementById('floor-label'),
    stampLabel: document.getElementById('stamp-label'),
    fishLabel: document.getElementById('fish-label'),
    timeLabel: document.getElementById('time-label'),
    scoreLabel: document.getElementById('score-label'),
    stampTrack: document.getElementById('stamp-track'),
    objective: document.getElementById('objective'),
    startOverlay: document.getElementById('start-overlay'),
    pauseOverlay: document.getElementById('pause-overlay'),
    floorOverlay: document.getElementById('floor-overlay'),
    winOverlay: document.getElementById('win-overlay'),
    floorOptions: document.getElementById('floor-options'),
    startBest: document.getElementById('start-best'),
    finalScore: document.getElementById('final-score'),
    finalTime: document.getElementById('final-time'),
    finalFish: document.getElementById('final-fish'),
    finalBest: document.getElementById('final-best'),
    soundButton: document.getElementById('sound-button'),
    pauseButton: document.getElementById('pause-button'),
    actionButton: document.getElementById('action-button'),
    joystick: document.getElementById('joystick'),
    joystickKnob: document.getElementById('joystick-knob')
  };

  const state = {
    mode: 'start',
    floor: 0,
    stamps: 0,
    fish: 0,
    elapsed: 0,
    collectedFish: new Set(),
    player: {
      x: 100,
      y: 100,
      radius: 13,
      facingX: 0,
      facingY: 1,
      walkPhase: 0
    },
    keys: new Set(),
    joystick: {
      active: false,
      pointerId: null,
      x: 0,
      y: 0
    },
    particles: [],
    floaters: [],
    banner: null,
    screenShake: 0,
    moving: false,
    sound: true,
    audio: null,
    musicStep: 0,
    nextNoteTime: 0,
    lastTime: 0
  };

  const palettes = [
    { floorA: '#e9dfc7', floorB: '#e2d5b8', wall: '#596279', accent: '#c97552' },
    { floorA: '#dce8df', floorB: '#d2e1d6', wall: '#52677a', accent: '#4f9b8a' },
    { floorA: '#e6dff0', floorB: '#dcd2e8', wall: '#625a7c', accent: '#8b6bb1' }
  ];

  function currentMap() {
    return Logic.MAPS[state.floor];
  }

  function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function getBestScore() {
    try {
      return Number.parseInt(localStorage.getItem('ucc-cat-stamp-best') || '0', 10) || 0;
    } catch {
      return 0;
    }
  }

  function saveBestScore(score) {
    const best = Math.max(getBestScore(), score);
    try {
      localStorage.setItem('ucc-cat-stamp-best', String(best));
    } catch {
      return best;
    }
    return best;
  }

  function updateBestLabels() {
    const best = getBestScore();
    setText(ui.startBest, String(best));
    setText(ui.finalBest, String(best));
  }

  function buildStampTrack() {
    ui.stampTrack.replaceChildren();
    for (let number = 1; number <= 6; number += 1) {
      const dot = document.createElement('span');
      dot.className = 'stamp-dot';
      dot.textContent = String(number);
      ui.stampTrack.append(dot);
    }
  }

  function resetJoystick() {
    state.joystick.active = false;
    state.joystick.pointerId = null;
    state.joystick.x = 0;
    state.joystick.y = 0;
    ui.joystickKnob.style.transform = 'translate(0px, 0px)';
  }

  function resetGame() {
    const start = Logic.findChar(Logic.MAPS[0], 'P');
    state.floor = 0;
    state.stamps = 0;
    state.fish = 0;
    state.elapsed = 0;
    state.collectedFish.clear();
    state.player.x = start.x;
    state.player.y = start.y;
    state.player.facingX = 0;
    state.player.facingY = 1;
    state.player.walkPhase = 0;
    state.keys.clear();
    state.particles = [];
    state.floaters = [];
    state.banner = null;
    state.screenShake = 0;
    state.moving = false;
    state.musicStep = 0;
    state.nextNoteTime = 0;
    resetJoystick();
  }

  function hideOverlays() {
    ui.startOverlay.classList.add('hidden');
    ui.pauseOverlay.classList.add('hidden');
    ui.floorOverlay.classList.add('hidden');
    ui.winOverlay.classList.add('hidden');
  }

  function ensureAudio() {
    if (!state.sound) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!state.audio) state.audio = new AudioContextClass();
    if (state.audio.state === 'suspended') state.audio.resume();
  }

  function tone(frequency, duration = 0.12, type = 'sine', volume = 0.08, delay = 0) {
    if (!state.sound) return;
    ensureAudio();
    if (!state.audio) return;
    const start = state.audio.currentTime + delay;
    const oscillator = state.audio.createOscillator();
    const gain = state.audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(state.audio.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
  }

  function playClick() {
    tone(440, 0.06, 'square', 0.035);
  }

  function playFish() {
    tone(880, 0.1, 'sine', 0.08);
    tone(1320, 0.14, 'sine', 0.07, 0.07);
  }

  function playStamp() {
    [523.25, 659.25, 783.99, 1046.5].forEach((note, index) => {
      tone(note, 0.2, 'triangle', 0.11, index * 0.08);
    });
  }

  function playWin() {
    [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5].forEach((note, index) => {
      tone(note, 0.28, 'triangle', 0.1, index * 0.12);
    });
  }

  function updateMusic() {
    if (!state.sound || state.mode !== 'playing' || !state.audio) return;
    const now = state.audio.currentTime;
    if (state.nextNoteTime < now - 1) state.nextNoteTime = now;
    if (now < state.nextNoteTime) return;
    const notes = [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23];
    tone(notes[state.musicStep % notes.length], 0.24, 'sine', 0.018);
    state.musicStep += 1;
    state.nextNoteTime = now + 0.34;
  }

  function toggleSound() {
    state.sound = !state.sound;
    ui.soundButton.textContent = state.sound ? '聲音：開' : '聲音：關';
    ui.soundButton.setAttribute('aria-pressed', String(state.sound));
    if (state.sound) {
      ensureAudio();
      playClick();
    }
  }

  function showBanner(text) {
    state.banner = { text, time: 2.4, maxTime: 2.4 };
  }

  function addFloater(x, y, text, color = '#ffd166') {
    state.floaters.push({ x, y, text, color, life: 1.25, maxLife: 1.25 });
  }

  function spawnBurst(x, y, colors, count = 18) {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 150;
      const life = 0.65 + Math.random() * 0.55;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 50,
        gravity: 190,
        size: 3 + Math.random() * 5,
        color: colors[index % colors.length],
        life,
        maxLife: life,
        shape: index % 3 === 0 ? 'rect' : 'circle'
      });
    }
  }

  function spawnConfetti() {
    const colors = ['#ffd166', '#ef6461', '#55c1b3', '#f7f3e8', '#8b6bb1'];
    for (let index = 0; index < 90; index += 1) {
      const life = 2.4 + Math.random() * 1.4;
      state.particles.push({
        x: Math.random() * Logic.CANVAS_WIDTH,
        y: -20 - Math.random() * 120,
        vx: -40 + Math.random() * 80,
        vy: 70 + Math.random() * 100,
        gravity: 35,
        size: 4 + Math.random() * 6,
        color: colors[index % colors.length],
        life,
        maxLife: life,
        shape: 'rect'
      });
    }
  }

  function updateEffects(dt) {
    state.particles.forEach((particle) => {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += particle.gravity * dt;
    });
    state.particles = state.particles.filter((particle) => particle.life > 0);
    state.floaters.forEach((floater) => {
      floater.life -= dt;
      floater.y -= 28 * dt;
    });
    state.floaters = state.floaters.filter((floater) => floater.life > 0);
    if (state.banner) {
      state.banner.time -= dt;
      if (state.banner.time <= 0) state.banner = null;
    }
    state.screenShake = Math.max(0, state.screenShake - dt * 24);
  }

  function nearbyStamp() {
    const target = Logic.getStampTarget(state.stamps);
    if (!target || target.floorIndex !== state.floor) return null;
    const dx = state.player.x - target.x;
    const dy = state.player.y - target.y;
    if (dx * dx + dy * dy <= 64 * 64) return target;
    return null;
  }

  function nearbyStairs() {
    const stairs = Logic.findChar(currentMap(), 'S');
    if (!stairs) return null;
    const dx = state.player.x - stairs.x;
    const dy = state.player.y - stairs.y;
    if (dx * dx + dy * dy <= 54 * 54) return stairs;
    return null;
  }

  function collectFish() {
    const map = currentMap();
    Logic.findAll(map, 'f').forEach((item) => {
      const key = `${state.floor}:${item.row}:${item.col}`;
      if (state.collectedFish.has(key)) return;
      const dx = state.player.x - item.x;
      const dy = state.player.y - item.y;
      if (dx * dx + dy * dy > 27 * 27) return;
      state.collectedFish.add(key);
      state.fish += 1;
      spawnBurst(item.x, item.y, ['#ffd166', '#f4a261', '#fff3c4'], 10);
      addFloater(item.x, item.y - 18, '+100 魚餅', '#ffd166');
      playFish();
    });
  }

  function collectStamp(target) {
    if (state.mode !== 'playing') return;
    const previousMaximum = Logic.maxUnlockedFloor(state.stamps);
    state.stamps += 1;
    const newMaximum = Logic.maxUnlockedFloor(state.stamps);
    spawnBurst(target.x, target.y, ['#ef6461', '#ffd166', '#f7f3e8'], 26);
    addFloater(target.x, target.y - 24, `印章 ${state.stamps} / 6！`, '#ffd166');
    state.screenShake = 8;
    playStamp();
    if (state.stamps >= 6) {
      winGame();
    } else if (newMaximum > previousMaximum) {
      showBanner(`解鎖${Logic.FLOOR_NAMES[newMaximum]}！`);
    } else {
      showBanner(`印章 ${state.stamps} / 6 集齊！`);
    }
    updateHUD();
  }

  function interact() {
    if (state.mode !== 'playing') return;
    const stamp = nearbyStamp();
    if (stamp) {
      collectStamp(stamp);
      return;
    }
    if (nearbyStairs()) {
      openFloorSelect();
      return;
    }
    addFloater(state.player.x, state.player.y - 30, '靠近發光攤位或樓梯', '#f7f3e8');
    playClick();
  }

  function buildFloorOptions() {
    ui.floorOptions.replaceChildren();
    const maximum = Logic.maxUnlockedFloor(state.stamps);
    for (let floorIndex = 0; floorIndex <= maximum; floorIndex += 1) {
      const button = document.createElement('button');
      const collected = Math.max(0, Math.min(2, state.stamps - floorIndex * 2));
      button.type = 'button';
      button.className = 'floor-option';
      button.disabled = floorIndex === state.floor;
      button.textContent = `${Logic.FLOOR_NAMES[floorIndex]} · ${collected} / 2 枚印章${floorIndex === state.floor ? ' · 當前樓層' : ''}`;
      button.addEventListener('click', () => changeFloor(floorIndex));
      ui.floorOptions.append(button);
    }
  }

  function openFloorSelect() {
    state.mode = 'floorSelect';
    state.keys.clear();
    resetJoystick();
    buildFloorOptions();
    ui.floorOverlay.classList.remove('hidden');
    playClick();
    updateHUD();
  }

  function closeFloorSelect() {
    if (state.mode !== 'floorSelect') return;
    state.mode = 'playing';
    ui.floorOverlay.classList.add('hidden');
    updateHUD();
  }

  function changeFloor(floorIndex) {
    if (floorIndex === state.floor || floorIndex > Logic.maxUnlockedFloor(state.stamps)) return;
    state.floor = floorIndex;
    const stairs = Logic.findChar(currentMap(), 'S');
    state.player.x = stairs.x;
    state.player.y = stairs.y;
    state.player.facingX = 0;
    state.player.facingY = 1;
    state.mode = 'playing';
    ui.floorOverlay.classList.add('hidden');
    showBanner(Logic.FLOOR_NAMES[floorIndex]);
    playClick();
    updateHUD();
  }

  function pauseGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    state.keys.clear();
    resetJoystick();
    ui.pauseOverlay.classList.remove('hidden');
    updateHUD();
  }

  function resumeGame() {
    if (state.mode !== 'paused') return;
    state.mode = 'playing';
    ui.pauseOverlay.classList.add('hidden');
    playClick();
    updateHUD();
  }

  function startGame() {
    ensureAudio();
    resetGame();
    state.mode = 'playing';
    hideOverlays();
    showBanner('地下大堂 · 找到第一枚印章！');
    playClick();
    updateHUD();
  }

  function winGame() {
    state.mode = 'won';
    state.keys.clear();
    resetJoystick();
    const finalScore = Logic.calculateScore(state.stamps, state.fish, state.elapsed);
    const best = saveBestScore(finalScore);
    setText(ui.finalScore, String(finalScore));
    setText(ui.finalTime, Logic.formatTime(state.elapsed));
    setText(ui.finalFish, `${state.fish} / 9`);
    setText(ui.finalBest, String(best));
    ui.winOverlay.classList.remove('hidden');
    spawnConfetti();
    playWin();
    updateHUD();
  }

  function getObjective() {
    if (state.mode === 'start') return '按「開始探險」出發！';
    if (state.mode === 'paused') return '遊戲暫停中';
    if (state.mode === 'floorSelect') return '選擇要前往的樓層';
    if (state.mode === 'won') return '六枚印章全收集，挑戰完成！';
    const target = Logic.getStampTarget(state.stamps);
    if (!target) return '全部印章集齊！';
    if (target.floorIndex === state.floor) {
      return `下一站：${Logic.FLOOR_NAMES[target.floorIndex]} · 印章 ${target.stampNumber}（靠近後按 E／互動）`;
    }
    return `下一站：${Logic.FLOOR_NAMES[target.floorIndex]} · 先到樓梯切換樓層`;
  }

  function updateHUD() {
    setText(ui.floorLabel, Logic.FLOOR_NAMES[state.floor]);
    setText(ui.stampLabel, `${state.stamps} / 6`);
    setText(ui.fishLabel, `${state.fish} / 9`);
    setText(ui.timeLabel, Logic.formatTime(state.elapsed));
    setText(ui.scoreLabel, String(Logic.calculateScore(state.stamps, state.fish, state.elapsed)));
    setText(ui.objective, getObjective());
    setText(ui.pauseButton, state.mode === 'paused' ? '繼續' : '暫停');
    const stamp = nearbyStamp();
    const stairs = nearbyStairs();
    setText(ui.actionButton, stamp ? '蓋章' : stairs ? '樓層' : '互動');
    Array.from(ui.stampTrack.children).forEach((dot, index) => {
      const number = index + 1;
      dot.classList.toggle('collected', number <= state.stamps);
      dot.classList.toggle('active', number === state.stamps + 1 && state.stamps < 6);
    });
  }

  function getMoveVector() {
    let x = 0;
    let y = 0;
    if (state.keys.has('ArrowLeft') || state.keys.has('KeyA')) x -= 1;
    if (state.keys.has('ArrowRight') || state.keys.has('KeyD')) x += 1;
    if (state.keys.has('ArrowUp') || state.keys.has('KeyW')) y -= 1;
    if (state.keys.has('ArrowDown') || state.keys.has('KeyS')) y += 1;
    x += state.joystick.x;
    y += state.joystick.y;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    return { x, y };
  }

  function update(dt) {
    updateEffects(dt);
    if (state.mode === 'playing') {
      state.elapsed += dt;
      const move = getMoveVector();
      state.moving = Math.hypot(move.x, move.y) > 0.08;
      if (state.moving) {
        const distance = 190 * dt;
        const nextX = state.player.x + move.x * distance;
        const nextY = state.player.y + move.y * distance;
        if (Logic.canOccupy(currentMap(), nextX, state.player.y, state.player.radius)) {
          state.player.x = nextX;
        }
        if (Logic.canOccupy(currentMap(), state.player.x, nextY, state.player.radius)) {
          state.player.y = nextY;
        }
        state.player.facingX = move.x;
        state.player.facingY = move.y;
        state.player.walkPhase += dt * 12;
      }
      collectFish();
      updateMusic();
    } else {
      state.moving = false;
    }
    updateHUD();
  }

  function roundedRect(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawWall(x, y, palette) {
    ctx.fillStyle = palette.wall;
    ctx.fillRect(x, y, Logic.TILE_SIZE, Logic.TILE_SIZE);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(x, y, Logic.TILE_SIZE, 5);
    ctx.strokeStyle = 'rgba(13, 21, 39, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + 20);
    ctx.lineTo(x + Logic.TILE_SIZE, y + 20);
    ctx.moveTo(x + 20, y);
    ctx.lineTo(x + 20, y + 20);
    ctx.moveTo(x + 10, y + 20);
    ctx.lineTo(x + 10, y + 40);
    ctx.moveTo(x + 30, y + 20);
    ctx.lineTo(x + 30, y + 40);
    ctx.stroke();
  }

  function drawDesk(x, y) {
    ctx.fillStyle = '#8a5a3b';
    roundedRect(x + 4, y + 8, 32, 24, 5);
    ctx.fill();
    ctx.fillStyle = '#b87a4f';
    roundedRect(x + 6, y + 6, 28, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#6d422d';
    ctx.fillRect(x + 7, y + 30, 4, 7);
    ctx.fillRect(x + 29, y + 30, 4, 7);
  }

  function drawBookshelf(x, y) {
    ctx.fillStyle = '#604633';
    roundedRect(x + 3, y + 3, 34, 34, 4);
    ctx.fill();
    const colors = ['#ef6461', '#ffd166', '#55c1b3', '#f7f3e8'];
    for (let row = 0; row < 2; row += 1) {
      ctx.fillStyle = '#3f2f25';
      ctx.fillRect(x + 6, y + 17 + row * 14, 28, 3);
      for (let book = 0; book < 5; book += 1) {
        ctx.fillStyle = colors[(book + row) % colors.length];
        ctx.fillRect(x + 7 + book * 5, y + 7 + row * 14, 3, 9);
      }
    }
  }

  function drawPlant(x, y) {
    ctx.fillStyle = '#b56745';
    roundedRect(x + 12, y + 23, 16, 13, 4);
    ctx.fill();
    ctx.fillStyle = '#3f8f6b';
    [[20, 15, 8], [13, 18, 6], [27, 18, 6], [20, 9, 6]].forEach(([cx, cy, radius]) => {
      ctx.beginPath();
      ctx.arc(x + cx, y + cy, radius, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawSofa(x, y) {
    ctx.fillStyle = '#347f78';
    roundedRect(x + 2, y + 7, 36, 27, 7);
    ctx.fill();
    ctx.fillStyle = '#55c1b3';
    roundedRect(x + 5, y + 5, 30, 15, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(13, 21, 39, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 20, y + 20);
    ctx.lineTo(x + 20, y + 32);
    ctx.stroke();
  }

  function drawTable(x, y) {
    ctx.fillStyle = '#9a6a45';
    ctx.beginPath();
    ctx.ellipse(x + 20, y + 21, 17, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c28b5c';
    ctx.beginPath();
    ctx.ellipse(x + 20, y + 18, 15, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawStairs(x, y) {
    const unlocked = Logic.maxUnlockedFloor(state.stamps) > state.floor;
    ctx.save();
    ctx.translate(x + 20, y + 20);
    if (unlocked) {
      ctx.shadowColor = '#ffd166';
      ctx.shadowBlur = 18;
    }
    for (let step = 0; step < 4; step += 1) {
      ctx.fillStyle = step % 2 === 0 ? '#a8b0c2' : '#c5ccd9';
      ctx.fillRect(-16 + step * 2, -16 + step * 8, 32 - step * 4, 6);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = unlocked ? '#ffd166' : '#f7f3e8';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(7, -11);
    ctx.lineTo(-7, -11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBooth(x, y, number) {
    const active = number === state.stamps + 1;
    const collected = number <= state.stamps;
    const bounce = active ? Math.sin(performance.now() / 180) * 2 : 0;
    ctx.save();
    ctx.translate(x + 20, y + 20 + bounce);
    ctx.globalAlpha = collected ? 0.62 : active ? 1 : 0.5;
    if (active) {
      ctx.shadowColor = '#ffd166';
      ctx.shadowBlur = 22;
    }
    ctx.fillStyle = '#f7f3e8';
    roundedRect(-16, -10, 32, 28, 4);
    ctx.fill();
    ctx.shadowBlur = 0;
    for (let stripe = 0; stripe < 4; stripe += 1) {
      ctx.fillStyle = stripe % 2 === 0 ? '#ef6461' : '#f7f3e8';
      ctx.fillRect(-18 + stripe * 9, -20, 9, 10);
    }
    ctx.fillStyle = collected ? '#55c1b3' : active ? '#ffd166' : '#a8b0c2';
    ctx.beginPath();
    ctx.arc(0, 3, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#17233c';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(collected ? '✓' : String(number), 0, 4);
    ctx.restore();
  }

  function drawMap() {
    const map = currentMap();
    const palette = palettes[state.floor];
    for (let row = 0; row < map.length; row += 1) {
      for (let col = 0; col < map[row].length; col += 1) {
        const char = map[row][col];
        const x = col * Logic.TILE_SIZE;
        const y = row * Logic.TILE_SIZE;
        ctx.fillStyle = (row + col) % 2 === 0 ? palette.floorA : palette.floorB;
        ctx.fillRect(x, y, Logic.TILE_SIZE, Logic.TILE_SIZE);
        if ((row * 17 + col * 31) % 7 === 0) {
          ctx.fillStyle = 'rgba(23, 35, 60, 0.06)';
          ctx.fillRect(x + 9, y + 11, 3, 3);
        }
        if (char === '#') drawWall(x, y, palette);
        else if (char === 'd') drawDesk(x, y);
        else if (char === 'b') drawBookshelf(x, y);
        else if (char === 'p') drawPlant(x, y);
        else if (char === 'c') drawSofa(x, y);
        else if (char === 't') drawTable(x, y);
        else if (char === 'S') drawStairs(x, y);
        else if (/^[1-6]$/.test(char)) drawBooth(x, y, Number(char));
      }
    }
  }

  function drawFishItems() {
    Logic.findAll(currentMap(), 'f').forEach((item) => {
      const key = `${state.floor}:${item.row}:${item.col}`;
      if (state.collectedFish.has(key)) return;
      const bob = Math.sin(performance.now() / 260 + item.col) * 3;
      ctx.save();
      ctx.translate(item.x, item.y + bob);
      ctx.fillStyle = 'rgba(23, 35, 60, 0.18)';
      ctx.beginPath();
      ctx.ellipse(0, 13 - bob, 13, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4a261';
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(-19, -8);
      ctx.lineTo(-19, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#17233c';
      ctx.beginPath();
      ctx.arc(6, -2, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawPlayer() {
    const player = state.player;
    const bob = state.moving ? Math.sin(player.walkPhase) * 2 : Math.sin(performance.now() / 450) * 0.6;
    const tailWag = Math.sin(performance.now() / 160) * 4;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.fillStyle = 'rgba(13, 21, 39, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 17, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(0, bob);
    if (player.facingX < -0.2) ctx.scale(-1, 1);
    ctx.strokeStyle = '#d97941';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, 5);
    ctx.quadraticCurveTo(-25, 2 + tailWag, -20, -12 + tailWag);
    ctx.stroke();
    const step = state.moving ? Math.sin(player.walkPhase) * 3 : 0;
    ctx.fillStyle = '#c96f3d';
    ctx.beginPath();
    ctx.ellipse(-7, 10 + step, 5, 7, 0, 0, Math.PI * 2);
    ctx.ellipse(7, 10 - step, 5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e88b4a';
    ctx.beginPath();
    ctx.ellipse(0, 3, 14, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe0b2';
    ctx.beginPath();
    ctx.ellipse(0, 6, 8, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e88b4a';
    ctx.beginPath();
    ctx.moveTo(-12, -17);
    ctx.lineTo(-10, -29);
    ctx.lineTo(-2, -21);
    ctx.closePath();
    ctx.moveTo(12, -17);
    ctx.lineTo(10, -29);
    ctx.lineTo(2, -21);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f7b2a0';
    ctx.beginPath();
    ctx.moveTo(-9, -19);
    ctx.lineTo(-9, -25);
    ctx.lineTo(-5, -21);
    ctx.closePath();
    ctx.moveTo(9, -19);
    ctx.lineTo(9, -25);
    ctx.lineTo(5, -21);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e88b4a';
    ctx.beginPath();
    ctx.arc(0, -12, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c96f3d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-5, -25);
    ctx.lineTo(-3, -20);
    ctx.moveTo(2, -26);
    ctx.lineTo(2, -20);
    ctx.moveTo(8, -24);
    ctx.lineTo(5, -19);
    ctx.stroke();
    ctx.fillStyle = '#17233c';
    ctx.beginPath();
    ctx.arc(-5, -13, 2.2, 0, Math.PI * 2);
    ctx.arc(5, -13, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef8f8f';
    ctx.beginPath();
    ctx.moveTo(-2, -8);
    ctx.lineTo(2, -8);
    ctx.lineTo(0, -5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(23, 35, 60, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-7, -7);
    ctx.lineTo(-17, -9);
    ctx.moveTo(-7, -4);
    ctx.lineTo(-17, -2);
    ctx.moveTo(7, -7);
    ctx.lineTo(17, -9);
    ctx.moveTo(7, -4);
    ctx.lineTo(17, -2);
    ctx.stroke();
    ctx.restore();
  }

  function drawNavigation() {
    if (state.mode !== 'playing') return;
    const target = Logic.getStampTarget(state.stamps);
    let targetX;
    let targetY;
    if (target && target.floorIndex === state.floor) {
      targetX = target.x;
      targetY = target.y;
    } else {
      const stairs = Logic.findChar(currentMap(), 'S');
      if (!stairs) return;
      targetX = stairs.x;
      targetY = stairs.y;
    }
    const dx = targetX - state.player.x;
    const dy = targetY - state.player.y;
    if (Math.hypot(dx, dy) < 70) return;
    ctx.save();
    ctx.translate(state.player.x, state.player.y - 36);
    ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = '#17233c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawEffects() {
    state.particles.forEach((particle) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      if (particle.shape === 'rect') {
        ctx.fillRect(particle.x, particle.y, particle.size, particle.size * 0.65);
      } else {
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
    state.floaters.forEach((floater) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, floater.life / floater.maxLife);
      ctx.fillStyle = floater.color;
      ctx.strokeStyle = '#17233c';
      ctx.lineWidth = 4;
      ctx.font = '800 18px "Noto Sans TC", "PingFang TC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText(floater.text, floater.x, floater.y);
      ctx.fillText(floater.text, floater.x, floater.y);
      ctx.restore();
    });
  }

  function drawBanner() {
    if (!state.banner) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.banner.time * 2);
    ctx.font = '800 20px "Noto Sans TC", "PingFang TC", system-ui, sans-serif';
    const width = ctx.measureText(state.banner.text).width + 44;
    ctx.fillStyle = 'rgba(13, 21, 39, 0.88)';
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
    ctx.lineWidth = 2;
    roundedRect(Logic.CANVAS_WIDTH / 2 - width / 2, 14, width, 46, 23);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.banner.text, Logic.CANVAS_WIDTH / 2, 38);
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, Logic.CANVAS_WIDTH, Logic.CANVAS_HEIGHT);
    ctx.save();
    if (state.screenShake > 0) {
      ctx.translate((Math.random() - 0.5) * state.screenShake, (Math.random() - 0.5) * state.screenShake);
    }
    drawMap();
    drawFishItems();
    drawPlayer();
    drawNavigation();
    drawEffects();
    ctx.restore();
    drawBanner();
  }

  function updateJoystick(event) {
    const rect = ui.joystick.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    let dx = event.clientX - centerX;
    let dy = event.clientY - centerY;
    const maximum = rect.width * 0.32;
    const distance = Math.hypot(dx, dy);
    if (distance > maximum) {
      dx = dx / distance * maximum;
      dy = dy / distance * maximum;
    }
    state.joystick.x = dx / maximum;
    state.joystick.y = dy / maximum;
    ui.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  document.getElementById('start-button').addEventListener('click', startGame);
  document.getElementById('resume-button').addEventListener('click', resumeGame);
  document.getElementById('restart-button').addEventListener('click', startGame);
  document.getElementById('replay-button').addEventListener('click', startGame);
  document.getElementById('floor-cancel').addEventListener('click', closeFloorSelect);
  ui.pauseButton.addEventListener('click', () => {
    if (state.mode === 'paused') resumeGame();
    else pauseGame();
  });
  ui.soundButton.addEventListener('click', toggleSound);
  ui.actionButton.addEventListener('click', interact);

  ui.joystick.addEventListener('pointerdown', (event) => {
    if (state.mode !== 'playing') return;
    state.joystick.active = true;
    state.joystick.pointerId = event.pointerId;
    ui.joystick.setPointerCapture(event.pointerId);
    updateJoystick(event);
    event.preventDefault();
  });

  ui.joystick.addEventListener('pointermove', (event) => {
    if (!state.joystick.active || event.pointerId !== state.joystick.pointerId) return;
    updateJoystick(event);
    event.preventDefault();
  });

  function endJoystick(event) {
    if (event.pointerId !== state.joystick.pointerId) return;
    resetJoystick();
  }

  ui.joystick.addEventListener('pointerup', endJoystick);
  ui.joystick.addEventListener('pointercancel', endJoystick);

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    state.keys.add(event.code);
    if (event.repeat) return;
    if (event.code === 'KeyE' || event.code === 'Space') interact();
    if (event.code === 'Escape') {
      if (state.mode === 'playing') pauseGame();
      else if (state.mode === 'paused') resumeGame();
      else if (state.mode === 'floorSelect') closeFloorSelect();
    }
    if (event.code === 'KeyM') toggleSound();
  });

  window.addEventListener('keyup', (event) => {
    state.keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    state.keys.clear();
    resetJoystick();
    if (state.mode === 'playing') pauseGame();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.mode === 'playing') pauseGame();
  });

  function loop(timestamp) {
    const dt = state.lastTime ? Math.min(0.05, (timestamp - state.lastTime) / 1000) : 0;
    state.lastTime = timestamp;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  buildStampTrack();
  resetGame();
  updateBestLabels();
  updateHUD();
  requestAnimationFrame(loop);
})();
