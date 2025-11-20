// Dark's Physics RPG — FULL FINAL WITH DIFFICULTY SYSTEM + 3D Background + Transparent Cars
// Features: Day/Night + Sun/Moon + Rain + Shadows + Main Menu + Armor + Shop + Boss "MegaDumb"
// Difficulty: Easy / Normal / Hard

let gameState = "menu"; // menu, playing, boss, shop, levelup, gameover
let difficulty = "Normal"; // Easy, Normal, Hard
let diffMultiplier = 1.0;

let player;
let enemies = [];
let projectiles = [];
let pickups = [];
let particles = [];
let waves = 0;
let score = 0;
let gold = 0;
let timeOfDay = 0;
let isRaining = false;
let rainTimer = 0;
let boss = null;
let sun = {x:0, y:0};
let moon = {x:0, y:0};
let cityBuildings = [];

// Story and physics
let storyText = "You wake up in a dim, narrow alley. The city whispers above you — headlights, rain, and the distant hum of engines.\nYour goal: survive the waves and find MegaDumb. Tap or click to lunge (cooldown).";
const GRAVITY = 0.8;

// Player upgrades
let armor = 0;
let upgrades = { dmg: 0, speed: 0, drag: 0, health: 0 };
let skillOptions = [];
let skillSelected = false;

// World / map dimensions (bigger than the canvas)
let MAP_WIDTH = 2400;
let MAP_HEIGHT = 1200;
let WORLD = { left: 0, top: 0, right: MAP_WIDTH, bottom: MAP_HEIGHT };
let DIFFICULTIES;

// Camera
let camX = 400, camY = 300;
const CAM_LERP = 0.12;

// Player equipment
// player.hasGun will be set when picking up a gun

let canDrag = true;
// charging jump
let isCharging = false;
let chargeStart = 0;
const SHORT_CLICK_MS = 200;
const MAX_CHARGE_MS = 2000;
const MAX_CHARGE_POWER = 26;

// boss static at edge
let megaDumbStatic = null;
let bossMessage = "";
let bossMessageTime = 0;

// levels
let currentLevel = 1;
let islands = []; // for level 2
let bombs = [];
// time-slow power
let timeSlowActive = false;
let timeSlowTimer = 0;
const TIME_SLOW_DURATION = 4000;
const TIME_SLOW_FACTOR = 0.22; // how much slower everyone else becomes
let lastTimeSlow = -99999;
const TIME_SLOW_COOLDOWN = 12000; // ms
// upgrade / wave flow helpers
let killsSinceLastUpgrade = 0;
let pendingWaveEnd = false;
let pendingWaveAction = null; // 'nextWave' or 'boss' or null for kill-triggered
// dash mechanics
const DASH_SPEED = 18;
const DASH_DURATION = 180; // ms
const DASH_COOLDOWN = 1000; // ms

// tutorial
let tutorialMode = false;
let tutorialPlatform = null;
let tutorialPickup = null;
let tutorialComplete = false;

// World selection / modes
let worldSelectOpen = false;
let selectedWorld = 'City Trouble';
let worldMode = 'city'; // 'city', 'cloud99', 'cosmos'
let worldPortal = null; // generic portal object {x,y,w,h,target}
let debris = [];
let cosmosEndY = -1200; // relative to WORLD.top
let finalPortal = null; // portal that leads to gray room
let stars = [];

function setup() {
  createCanvas(window.innerWidth, window.innerHeight);
  angleMode(DEGREES);
  rectMode(CENTER);
  textFont('Arial');
  setupBackground();
  noStroke(); 
  // generate static stars for the cosmos background
  for (let i = 0; i < 140; i++) stars.push({ x: random(0, width), y: random(0, height), r: random(0.6, 2.4) });
  DIFFICULTIES = {
    Easy:   { mul: 0.7,  enemyHP: 0.8, spawn: 0.8, mageFreq: 0.7, bossHP: 0.7, gold: 1.3, nameColor: color(100,255,100) },
    Normal: { mul: 1.0,  enemyHP: 1.0, spawn: 1.0, mageFreq: 1.0, bossHP: 1.0, gold: 1.0, nameColor: color(255,255,100) },
    Hard:   { mul: 1.5,  enemyHP: 1.4, spawn: 1.4, mageFreq: 1.6, bossHP: 2.0, gold: 0.7, nameColor: color(255,100,100) }
  };
}

function draw() {
  updateTimeAndWeather();
  // sky & lighting (screen-space)
  drawSkyAndLighting();
  // draw sun/moon only in city mode
  if (worldMode === 'city') drawSunMoon();
  // particles such as rain are screen-space
  drawParticles();

  // camera follows player (if exists)
  if (player) {
    camX = lerp(camX, player.pos.x, CAM_LERP);
    camY = lerp(camY, player.pos.y, CAM_LERP);
    // clamp camera to world bounds so edges don't show past map
    camX = constrain(camX, width/2, WORLD.right - width/2);
    camY = constrain(camY, height/2, WORLD.bottom - height/2);
  }

  // World-space drawing: background and objects
  push();
  translate(width/2 - camX, height/2 - camY);
  // update building windows (every 2000ms cadence) before drawing
  updateBuildingWindows();
  drawBackground();
  // draw passive MegaDumb at edge if present
  if (megaDumbStatic) {
    drawShadow(megaDumbStatic.torso, 60, 50);
    megaDumbStatic.render();
  }
  // When playing or boss fight, update game (physics + render). During story/menu, render player in world so modal overlays the world.
  if (gameState === "playing" || gameState === "boss") {
    updateGame();
  } else {
    // draw static world objects so the player sees the alley behind the UI
    for (let b of cityBuildings) {
      // already drawn by drawBackground, nothing extra here
    }
    if (player) {
      drawShadow(player, 20, 15);
      player.render();
      drawHealthBar(player, true);
    }
    for (let e of enemies) {
      e.render();
    }
  }
  pop();

  // UI / menus / overlays (screen-space)
  if (gameState === "menu") drawMainMenu();
  else if (gameState === "shop") drawShop();
  else if (gameState === "story") drawStory();
  else if (gameState === "levelup") drawLevelUp();
  else if (gameState === "gameover") drawGameOver();
  else if (gameState === "demo") drawGrayRoom();

  // HUD (screen-space) for playing/boss/levelup
  if (gameState === "playing" || gameState === "boss" || gameState === "levelup") {
    fill(255);
    textSize(18);
    textAlign(LEFT, TOP);
    text(`Score: ${score}  Wave: ${waves}  Gold: ${gold}  Armor: ${armor}`, 10, 10);
    fill(DIFFICULTIES[difficulty].nameColor);
    text(`Difficulty: ${difficulty}`, 10, 32);
    // show if player has a gun
    if (player && player.hasGun) {
      fill(255,200,60);
      textAlign(RIGHT, TOP);
      text(`Gun: READY (F to shoot)`, width - 10, 10);
    }
  }
  // boss passive message overlay
  if (bossMessage && millis() - bossMessageTime < 3000) {
    fill(0,0,0,200);
    rect(width/2, 80, 520, 60, 10);
    fill(255);
    textAlign(CENTER, CENTER);
    textSize(18);
    text(bossMessage, width/2, 80);
  }
}

// ───────────────────── TIME & WEATHER ─────────────────────
function updateTimeAndWeather() {
  timeOfDay = (timeOfDay + 0.25) % 24000;
  let hour = timeOfDay / 1000;

  if (random() < 0.0004 + (hour > 18 || hour < 6 ? 0.001 : 0)) {
    isRaining = true;
    rainTimer = 900;
    for (let i = 0; i < 400; i++) particles.push(new RainDrop());
  }
  if (rainTimer > 0) rainTimer--;
  else isRaining = false;
}

function drawSkyAndLighting() {
  // special backgrounds for alternate worlds
  if (worldMode === 'cloud99') {
    // bright sky blue gradient
    let top = color(173, 216, 255);
    let bottom = color(135, 206, 250);
    for (let y = 0; y < height; y++) {
      let n = y / height;
      let col = lerpColor(top, bottom, n);
      stroke(col);
      line(0, y, width, y);
    }
    noStroke();
    return;
  }
  if (worldMode === 'cosmos') {
    // black background with static stars
    background(6, 6, 10);
    push();
    noStroke();
    fill(255);
    for (let s of stars) {
      ellipse(s.x, s.y, s.r, s.r);
    }
    pop();
    return;
  }
  let hour = timeOfDay / 1000;
  let t = (hour + 6) % 24 / 24; 
  let sunHeight = sin(map(hour, 0, 24, -90, 270));

  let c1 = color(135, 206, 255);
  let night = color(10, 10, 40);
  let skyTop = lerpColor(c1, night, max(0, (hour < 6 || hour > 18) ? 1 : 0));
  if (hour > 6 && hour < 18) skyTop = c1;
  let skyBottom = lerpColor(color(255, 220, 180), night, max(0, (hour < 6 || hour > 18) ? 1 : 0));

  for (let y = 0; y < height; y++) {
    let n = y / height;
    let col = lerpColor(skyTop, skyBottom, n);
    stroke(col);
    line(0, y, width, y);
  }
  noStroke();

  let light = map(sunHeight, -1, 1, 40, 255);
  light = constrain(light, 30, 255);
  fill(0, 0, 0, 255 - light);
  rect(width/2, height/2, width, height);
}

function drawSunMoon() {
  let hour = timeOfDay / 1000;
  let angle = map(hour, 0, 24, -90, 270);
  let r = 450;
  sun.x = width/2 + cos(angle) * r;
  sun.y = height/2 + sin(angle) * r;
  moon.x = width/2 + cos(angle + 180) * r;
  moon.y = height/2 + sin(angle + 180) * r;

  if (sin(angle) > 0) {
    fill(255, 220, 100);
    ellipse(sun.x, sun.y, 90);
    fill(255, 240, 180, 80);
    ellipse(sun.x, sun.y, 130);
  } else {
    fill(240, 240, 255);
    ellipse(moon.x, moon.y, 70);
  }
}

// ───────────────────── RAIN ─────────────────────
class RainDrop {
  constructor() {
    this.x = random(width);
    this.y = random(-height, -10);
    this.z = random(0, 20);
    this.len = map(this.z, 0, 20, 10, 20);
    this.yspeed = map(this.z, 0, 20, 8, 20);
  }
  fall() {
    this.y += this.yspeed;
    if (this.y > height) this.y = random(-200, -100);
  }
  show() {
    let thick = map(this.z, 0, 20, 1, 3);
    stroke(138, 180, 255, 180);
    strokeWeight(thick);
    line(this.x, this.y, this.x, this.y + this.len);
  }
}

function drawParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    let p = particles[i];
    p.fall();
    p.show();
    if (p.dead) particles.splice(i, 1);
  }
}

// ───────────────────── MENU & SHOP ─────────────────────
function drawMainMenu() {
  fill(255);
  textAlign(CENTER, CENTER);
  textSize(48);
  text("Indie", width/2, 140);
  textSize(24);
  text("made by aiden!", width/2, 190);

  button("PLAY", width/2, 300, () => startGame());
  button("SHOP", width/2, 370, () => gameState = "shop");
  button("TUTORIAL", width/2, 440, () => startTutorial());

  textSize(22);
  fill(200);
  text("Select Difficulty:", width/2, 440);
  difficultyButton("EASY", width/2-180, 480, "Easy");
  difficultyButton("NORMAL", width/2, 480, "Normal");
  difficultyButton("HARD", width/2+180, 480, "Hard");

  fill(DIFFICULTIES[difficulty].nameColor);
  textSize(26);
  text("Current: " + difficulty, width/2, 530);

  textSize(16);
  fill(220);
  text("Drag or Arrow Keys • Smash Enemies • Survive 3 Waves → Fight MegaDumb!", width/2, 570);

  // Worlds button (top-right)
  push();
  let bx = width - 80, by = 40, bw = 140, bh = 36;
  let over = mouseX > bx-bw/2 && mouseX < bx+bw/2 && mouseY > by-bh/2 && mouseY < by+bh/2;
  fill(over ? 90 : 60);
  rect(bx, by, bw, bh, 8);
  fill(255);
  textSize(14);
  textAlign(CENTER, CENTER);
  text("Worlds", bx, by);
  pop();

  if (worldSelectOpen) drawWorldSelectUI();
}

function difficultyButton(label, x, y, mode) {
  let w = 140, h = 60;
  let over = mouseX > x-w/2 && mouseX < x+w/2 && mouseY > y-h/2 && mouseY < y+h/2;
  let selected = difficulty === mode;
  fill(selected ? DIFFICULTIES[mode].nameColor : (over ? 90 : 60));
  rect(x, y, w, h, 15);
  fill(255);
  textSize(24);
  text(label, x, y+6);
  if (over && mouseIsPressed) difficulty = mode;
}

function button(label, x, y, action) {
  let w = 220, h = 70;
  let over = mouseX > x-w/2 && mouseX < x+w/2 && mouseY > y-h/2 && mouseY < y+h/2;
  fill(over ? 90 : 50);
  rect(x, y, w, h, 15);
  fill(255);
  textSize(32);
  text(label, x, y+8);
  if (over && mouseIsPressed) action();
}

function drawShop() {
  fill(0, 0, 0, 220);
  rect(width/2, height/2, 720, 520, 20);
  fill(255);
  textSize(40);
  textAlign(CENTER, CENTER);
  text("UPGRADE SHOP", width/2, 80);
  textSize(28);
  text("Gold: " + gold, width/2, 130);

  let y = 200;
  shopItem("Damage +1", 50 + upgrades.dmg*30, 200, y, () => { if (gold >= 50) { gold -= 50; upgrades.dmg++; } });
  shopItem("Speed +0.2", 70 + upgrades.speed*40, 400, y, () => { if (gold >= 50) { gold -= 50; upgrades.speed++; } });
  shopItem("Drag Power +2", 60 + upgrades.drag*35, 600, y, () => { if (gold >= 50) { gold -= 50; upgrades.drag++; } });
  y += 100;
  shopItem("Max Health +50", 90 + upgrades.health*50, 200, y, () => { if (gold >= 50) { gold -= 50; upgrades.health++; player.maxHealth += 50; player.health += 50; } });
  shopItem("Armor +1", 120 + armor*80, 400, y, () => { if (gold >= 50) { gold -= 50; armor++; } });

  button("BACK", width/2, 500, () => gameState = "menu");
}

// World selection UI drawn from main menu
function drawWorldSelectUI() {
  push();
  // overlay panel
  let w = 560, h = 380;
  let x = width - w/2 - 20, y = h/2 + 40;
  fill(0, 180);
  rect(x, y, w, h, 12);
  fill(255);
  textAlign(LEFT, TOP);
  textSize(20);
  text("Worlds", x - w/2 + 20, y - h/2 + 16);

  // world list
  let opts = [
    {id: 'city', title: '1. City Trouble', desc: 'The alley & city waves you already play.'},
    {id: 'cloud99', title: '2. Cloud 99', desc: 'Parkour on clouds that boost you upward; grass acts as normal solid. Reach the portal to the Cosmos.'},
    {id: 'cosmos', title: '3. The Cosmos', desc: 'Launch from Cloud 99 into zero-gravity—dodge debris as you ascend. End with a portal to the demo room.'}
  ];

  let startY = y - h/2 + 60;
  for (let i = 0; i < opts.length; i++) {
    let oy = startY + i*100;
    // box
    fill(40);
    rect(x - w/2 + 20 + 220, oy + 20, 520, 84, 8);
    fill(220);
    textSize(16);
    text(opts[i].title, x - w/2 + 30, oy + 6);
    textSize(12);
    text(opts[i].desc, x - w/2 + 30, oy + 30, 480, 60);
    // start button
    let bx = x + w/2 - 80, by = oy + 24, bw = 120, bh = 36;
    let over = mouseX > bx-bw/2 && mouseX < bx+bw/2 && mouseY > by-bh/2 && mouseY < by+bh/2;
    fill(over ? 100 : 70);
    rect(bx, by, bw, bh, 6);
    fill(255);
    textAlign(CENTER, CENTER);
    textSize(14);
    text('Start', bx, by);
    // click handling
    if (over && mouseIsPressed) {
      // debounce by clearing worldSelectOpen to avoid immediate re-click
      worldSelectOpen = false;
      startWorld(opts[i].id);
    }
  }

  // close small X
  let cx = x + w/2 - 18, cy = y - h/2 + 18, cr = 18;
  fill(80);
  ellipse(cx, cy, cr*2);
  fill(255);
  textAlign(CENTER, CENTER);
  textSize(12);
  text('X', cx, cy);
  if (mouseIsPressed && mouseX > cx-cr && mouseX < cx+cr && mouseY > cy-cr && mouseY < cy+cr) {
    worldSelectOpen = false;
  }

  pop();
}

function shopItem(label, baseCost, x, y, action) {
  let can = gold >= baseCost;
  fill(can ? 70 : 40);
  rect(x, y, 180, 80, 12);
  fill(can ? 255 : 150);
  textSize(18);
  text(label, x, y-10);
  text("Cost: " + baseCost, x, y+15);
  if (can && mouseIsPressed && dist(mouseX, mouseY, x, y) < 100) action();
}

// ───────────────────── GAME LOGIC ─────────────────────
function startGame() {
  let d = DIFFICULTIES[difficulty];
  diffMultiplier = d.mul;
  // initialize game state but show story first
  waves = 1; score = 0;
  gold = difficulty === "Easy" ? 100 : difficulty === "Hard" ? 30 : 50;
  enemies = []; projectiles = []; pickups = []; particles = []; boss = null;
  setupPlayer();
  // clear tutorial state when starting the real game
  tutorialMode = false;
  tutorialPlatform = null;
  tutorialPickup = null;
  tutorialComplete = false;
  // Don't spawn enemies yet — show the alley/story modal first
  gameState = "story";
  // create a passive MegaDumb at the far right of the world that blocks progress until boss fight
  megaDumbStatic = new MegaDumb();
  megaDumbStatic.torso.pos.x = WORLD.right - 200;
  megaDumbStatic.torso.pos.y = WORLD.bottom - 200;
  megaDumbStatic.passive = true;
}

function startTutorial() {
  // initialize a small tutorial set-up
  enemies = []; projectiles = []; pickups = []; particles = [];
  setupPlayer();
  tutorialMode = true;
  tutorialComplete = false;
  // place player at left area
  player.pos.x = WORLD.left + 160;
  player.pos.y = WORLD.bottom - 140;
  // create a small platform that requires a dash to reach
  tutorialPlatform = { x: player.pos.x + 260, y: player.pos.y - 120, w: 180, h: 20 };
  // a pickup on the platform as the goal
  tutorialPickup = { x: tutorialPlatform.x, y: tutorialPlatform.y - 18, type: 'tutorial' };
  gameState = 'story';
}

function setupPlayer() {
  let baseHP = 200 + upgrades.health * 50;
  // Spawn the player in an alley (near bottom, slightly left)
  // place spawn in world coordinates (left alley)
  player = new PRigidRect(WORLD.left + 200, WORLD.bottom - 140, 0.5, 0.98, 0.995, 0.8, 50, 50, baseHP);
  // enable gravity for the player so they can fall
  player.useGravity = true;
  player.hasGun = false;
  player.onGround = false;
  player.touchingWallLeft = false;
  player.touchingWallRight = false;
  player.isPlayer = true;
  player.landTime = 0;
  player.justLanded = false;
  player.health = player.maxHealth;
  player.level = 1;
  player.exp = 0;
  player.dragStrength = 8 + upgrades.drag * 2;
  // lower base speed for less twitchy movement; upgrades slightly increase it
  player.speed = 0.32 + upgrades.speed * 0.12;
  player.maxSpeed = 6; // clamp horizontal velocity
  player.weaponPower = 1 + upgrades.dmg;
  player.holdingBomb = null; // if player catches a bomb
  player.canTimeSlow = true;
  // dash state
  player.isDashing = false;
  player.lastDash = -99999;
  player.dashEnd = 0;
  player.invulnerable = false;
  player.facing = 1; // 1 = right, -1 = left
  player.didDash = false; // used by tutorial to know if player used dash
  // legs / IK
  player.thighLen = 30;
  player.shinLen = 30;
  player.legTargets = [{x: player.pos.x - 12, y: player.pos.y + 80}, {x: player.pos.x + 12, y: player.pos.y + 80}];
  player.legPhase = 0;
  // balance/instability — pressing arrows makes you lose balance; decays over time
  player.instability = 0;
  player.instabilityMax = 1.2;
  // leg stiffness base (0 loose, 1 rigid)
  player.legStiffBase = 0.25;
  player.legStiff = player.legStiffBase;
  // key charge for jump
  player.keyCharging = false;
  player.keyChargeStart = 0;
  // crouch
  player.crouching = false;
}

function updateGame() {
  handlePlayerControls();
  // handle time-slow duration expiration
  if (timeSlowActive && millis() - timeSlowTimer > TIME_SLOW_DURATION) {
    timeSlowActive = false;
  }

  player.physics();
  // clamp horizontal speed so player can't go too fast
  if (abs(player.v.x) > player.maxSpeed) player.v.x = player.maxSpeed * (player.v.x < 0 ? -1 : 1);
  // decay instability (regain balance slowly)
  player.instability = lerp(player.instability, 0, 0.03);

  // in Cloud99 there's no floor at WORLD.bottom, so allow falling through; otherwise collide normally
  let collideBottom = (worldMode === 'cloud99') ? WORLD.bottom + 100000 : WORLD.bottom;
  player.collide(WORLD.left, WORLD.top, WORLD.right, collideBottom);
  // if in Cloud99 and player falls far below the visible world, trigger death (void)
  if (worldMode === 'cloud99' && player.pos.y > WORLD.bottom + 360) {
    // player falls into void -> gameover
    gameState = 'gameover';
    try { playExplosion(); } catch(e) {}
    return;
  }
  // dash termination
  if (player.isDashing && millis() > player.dashEnd) {
    player.isDashing = false;
    player.invulnerable = false;
    // small post-dash slowdown
    player.v.x *= 0.45;
  }
  // if passive MegaDumb is present, act as a barrier at the end of the map
  if (megaDumbStatic) {
    let barrierX = megaDumbStatic.torso.pos.x - 120;
    if (player.pos.x > barrierX) {
      player.pos.x = barrierX;
      // small pushback to discourage trying to go further
      player.v.x = min(player.v.x, -2);
    }
  }
  // apply crouch effects
  if (player.crouching) {
    // reduce collision height visually by shrinking in render; as simple effect, increase drag
    player.v.x *= 0.92;
  }
  // Wall hold / slide: if touching a wall and holding toward it, slow descent
  if (player.useGravity && !player.onGround && (player.touchingWallLeft || player.touchingWallRight)) {
    // if player is pressing toward the wall, allow hold/slow-slide
    if ((player.touchingWallLeft && (keyIsDown(LEFT_ARROW) || keyIsDown(65))) ||
        (player.touchingWallRight && (keyIsDown(RIGHT_ARROW) || keyIsDown(68)))) {
      player.v.y = min(player.v.y, 2.5); // slow slide
      player.v.x *= 0.9; // slight stick
    } else {
      // sliding without holding
      player.v.y = min(player.v.y, 6);
    }
  }
  drawShadow(player, 20, 15);
  // update procedural legs before render
  updatePlayerLegs(player);
  player.render();
  drawHealthBar(player, true);

  // draw held bomb if player caught one
  if (player.holdingBomb) {
    push();
    fill(220,90,40);
    ellipse(player.pos.x, player.pos.y - player.h/2 - 12, 22);
    pop();
  }

  // tutorial platform and pickup (rendered in world space)
  if (tutorialMode && tutorialPlatform) {
    push();
    fill(140,120,80);
    rect(tutorialPlatform.x, tutorialPlatform.y, tutorialPlatform.w, tutorialPlatform.h, 6);
    // pickup
    if (!tutorialComplete && tutorialPickup) {
      fill(255,215,0);
      ellipse(tutorialPickup.x, tutorialPickup.y, 20);
    }
    pop();
  }

  // platform collisions for level 2 (islands)
  if (currentLevel === 2 && islands.length > 0) {
    for (let isl of islands) {
      // simple top-only collision
      let left = isl.x - isl.w/2;
      let right = isl.x + isl.w/2;
      let top = isl.y - isl.h/2;
      if (player.pos.x > left && player.pos.x < right) {
        // if falling and crossing the top
        if (player.pos.y + player.h/2 > top && player.pos.y + player.h/2 < top + 20 && player.v.y >= 0) {
          if (isl.type === 'cloud') {
            // cloud bounce: apply an upward boost but don't become 'onGround'
            player.v.y = -10;
            try { playJump(); } catch(e) {}
          } else {
            // normal grass/platform
            player.pos.y = top - player.h/2;
            player.v.y = 0;
            player.onGround = true;
          }
        }
      }
    }
  }

  // Cloud99 portal collision -> enter Cosmos
  if (worldMode === 'cloud99' && worldPortal) {
    if (player && abs(player.pos.x - worldPortal.x) < worldPortal.w/2 + player.w/2 && abs(player.pos.y - worldPortal.y) < worldPortal.h/2 + player.h/2) {
      // enter cosmos via portal
      worldMode = 'cosmos';
      currentLevel = 3;
      // position player at portal and launch
      player.pos.x = worldPortal.x;
      player.pos.y = worldPortal.y - 20;
      setupCosmos(true);
    }
  }

  // Cosmos mode: update debris and final portal spawning
  if (worldMode === 'cosmos') {
    // spawn more debris occasionally
    if (random() < 0.03) {
      let dx = random(WORLD.left + 100, WORLD.right - 100);
      let dy = player.pos.y + random(200, 800);
      debris.push({ x: dx, y: dy, w: random(18, 60), h: random(12, 48), vx: random(-2, 2), vy: random(-0.6, 0.6) });
    }
    // update debris positions
    for (let i = debris.length - 1; i >= 0; i--) {
      let d = debris[i];
      d.x += d.vx;
      d.y += d.vy;
      // render debris
      push(); fill(120); rect(d.x, d.y, d.w, d.h); pop();
      // collision with player
      if (abs(d.x - player.pos.x) < (d.w/2 + player.w/2) && abs(d.y - player.pos.y) < (d.h/2 + player.h/2)) {
        playerTakeDamage(12);
        debris.splice(i, 1);
      }
      // cleanup if far away above or below
      if (d.y < WORLD.top - 2000 || d.y > WORLD.bottom + 2000) debris.splice(i, 1);
    }

    // create final portal when player has ascended far enough
    if (!finalPortal && player.pos.y < WORLD.top - 900) {
      finalPortal = { x: player.pos.x, y: player.pos.y - 600, w: 160, h: 220, target: 'grayroom' };
    }
    if (finalPortal) {
      push(); fill(180,180,200,200); ellipse(finalPortal.x, finalPortal.y, finalPortal.w, finalPortal.h); pop();
      if (abs(player.pos.x - finalPortal.x) < finalPortal.w/2 + player.w/2 && abs(player.pos.y - finalPortal.y) < finalPortal.h/2 + player.h/2) {
        // arrive in gray room demo
        gameState = 'demo';
        // ensure player is stationary
        player.v.set(0,0);
      }
    }
  }

  // tutorial platform collision (top-only)
  if (tutorialMode && tutorialPlatform) {
    let left = tutorialPlatform.x - tutorialPlatform.w/2;
    let right = tutorialPlatform.x + tutorialPlatform.w/2;
    let top = tutorialPlatform.y - tutorialPlatform.h/2;
    if (player.pos.x > left && player.pos.x < right) {
      if (player.pos.y + player.h/2 > top && player.pos.y + player.h/2 < top + 20 && player.v.y >= 0) {
        player.pos.y = top - player.h/2;
        player.v.y = 0;
        player.onGround = true;
      }
    }
  }

  if (gameState === "boss" && boss) {
    boss.update();
    boss.render();
    drawHealthBar(boss.torso, false, "BOSS");
    if (!boss.alive) {
      score += 1000;
      gold += 300;
      // boss defeated - advance to level 2 (floating islands)
      currentLevel = 2;
      setupLevel2();
      // spawn player on first island
      if (islands.length > 0) {
        player.pos.x = islands[0].x;
        player.pos.y = islands[0].y - islands[0].h/2 - player.h/2 - 2;
        player.v.set(0,0);
      }
      waves = 1; enemies = []; pickups = []; particles = [];
      gameState = "playing";
    }
  }

  for (let i = enemies.length-1; i >= 0; i--) {
    let e = enemies[i];
    e.update();
    e.render();
    drawShadow(e.torso, 12, 10);
    drawHealthBar(e.torso, false, e.type);
    if (rectRectCollision(player, e.torso)) {
      if (player.v.mag() > 3) {
        e.takeDamage(player.v.mag() * 0.6 * player.weaponPower);
        player.exp += 5;
      } else {
        e.proximityTimer += deltaTime;
        if (e.proximityTimer > 2000) {
          playerTakeDamage(6);
          e.proximityTimer = 0;
        }
      }
    }
    if (!e.alive) {
      score += 10;
      if (random() < 0.35) gold += 5;
      maybeDropLoot(e);
      enemies.splice(i, 1);
      // count kills toward the next upgrade
      killsSinceLastUpgrade++;
      try { playEnemyDeath(); } catch (err) {}
      // if player killed 3 enemies, present the upgrade menu (pause spawning)
      if (killsSinceLastUpgrade >= 3 && gameState === "playing" && !pendingWaveEnd) {
        skillOptions = generateSkillOptions();
        skillSelected = false;
        // mark this as a kill-triggered upgrade (no pending wave action)
        pendingWaveEnd = true;
        pendingWaveAction = null;
        gameState = "levelup";
        // don't continue processing further enemies this frame
        return;
      }
    }
  }

  // update bombs
  for (let i = bombs.length-1; i >= 0; i--) {
    let b = bombs[i];
    b.update();
    b.render();
    if (b.dead) bombs.splice(i, 1);
  }

  if (enemies.length === 0) {
    // progress waves; show upgrade menu at wave end before spawning the next wave or boss
    if (!pendingWaveEnd && gameState === "playing") {
      // set pending wave-end upgrade and pause spawning until player chooses
      pendingWaveEnd = true;
      pendingWaveAction = (waves >= 5) ? 'boss' : 'nextWave';
      skillOptions = generateSkillOptions();
      skillSelected = false;
      gameState = "levelup";
    }
    // if pendingWaveEnd is true we wait until the player finishes the upgrade; spawning happens in finishLevelUp()
  }

  for (let i = pickups.length-1; i >= 0; i--) {
    let p = pickups[i];
    fill(255, 215, 0);
    ellipse(p.x, p.y, 22);
    if (dist(player.pos.x, player.pos.y, p.x, p.y) < 40) {
      if (p.type === "health") player.health = min(player.maxHealth, player.health + 60);
      else if (p.type === "coin") gold += 25;
      else if (p.type === "gun") { player.hasGun = true; }
      try { playPickup(); } catch(e) {}
      pickups.splice(i, 1);
    }
  }

  // tutorial pickup check
  if (tutorialMode && !tutorialComplete && tutorialPickup) {
    if (dist(player.pos.x, player.pos.y, tutorialPickup.x, tutorialPickup.y) < 30) {
      tutorialComplete = true;
      // reward: small gold and mark tutorial done
      gold += 25;
      try { playPickup(); } catch(e) {}
    }
  }

  for (let i = projectiles.length-1; i >= 0; i--) {
    let pr = projectiles[i];
    pr.update();
    pr.render();
    if (pr.dead) projectiles.splice(i, 1);
  }

  if (player.exp >= player.level * 60) {
    player.level++;
    player.exp = 0;
    skillOptions = generateSkillOptions();
    skillSelected = false;
    gameState = "levelup";
  }

}

// compute leg targets for procedural IK animation
function updatePlayerLegs(p) {
  if (!p) return;
  // gait/phase
  let speed = constrain(abs(p.v.x), 0, 12);
  let speedFactor = map(speed, 0, 12, 0, 1);
  p.legPhase += 0.12 + 0.18 * speedFactor;
  let baseStride = 22 + 36 * speedFactor + (p.isDashing ? 18 : 0);

  // temporary targets before collision/spacing corrections
  let feet = [{}, {}];
  for (let i = 0; i < 2; i++) {
    let side = i === 0 ? -1 : 1;
    let ph = p.legPhase + (i * PI);
    let offsetX = sin(ph) * baseStride;
    let hipX = p.pos.x + side * p.w * 0.22;
    let hipY = p.pos.y + p.h * 0.45;
    let footX = hipX + offsetX - p.v.x * 0.6;
    // choose a sensible ground reference; keep feet above a small clearance
    let groundY = WORLD.bottom - 10;
    let footY;
    if (p.onGround) {
      footY = groundY;
    } else {
      // when airborne, allow the foot to trail below hip but not too far
      footY = hipY + p.thighLen + p.shinLen - min(40, abs(p.v.y) * 4);
    }
    feet[i].x = footX;
    feet[i].y = footY;
    feet[i].hipX = hipX;
    feet[i].hipY = hipY;
  }

  // prevent legs from colliding/crossing: enforce a minimum horizontal separation
  let minSep = 14;
  let dx = feet[1].x - feet[0].x;
  if (abs(dx) < minSep) {
    let adjust = (minSep - abs(dx)) / 2;
    feet[0].x -= adjust;
    feet[1].x += adjust;
  }

  // clamp feet to ground level so they don't sink below the floor
  for (let i = 0; i < 2; i++) {
    let footGroundLimit = WORLD.bottom - 8;
    if (feet[i].y > footGroundLimit) feet[i].y = footGroundLimit;
  }

  // If either foot is on/near ground, push the player's hip up so the torso is supported
  let footTouchThreshold = WORLD.bottom - 16;
  let anyOnGround = feet.some(f => f.y >= footTouchThreshold - 0.1);
  if (anyOnGround) {
    // rest length keeps a little bend in the legs
    let restLeg = p.thighLen + p.shinLen - 6;
    // use the lowest foot (closest to ground) to compute support
    let lowestFootY = min(feet[0].y, feet[1].y);
    let desiredHipY = lowestFootY - restLeg;
    let currentHipY = p.pos.y + p.h * 0.45;
    // if player's hip is lower (numerically larger) than desiredHipY, raise the player
    if (currentHipY > desiredHipY + 0.5) {
      let targetPosY = desiredHipY - p.h * 0.45;
      // smooth correction to avoid pops
      p.pos.y = lerp(p.pos.y, targetPosY, 0.55);
      // zero vertical velocity if we're being supported
      if (p.v.y > 0) p.v.y = 0;
    }
  }

  // commit targets for renderer/IK steps
  // compute leg stiffness based on falling vs stability
  // falling (large vertical velocity or torso tilt) -> stiffer legs
  let fallFactor = constrain(map(abs(p.v.y), 0, 16, 0, 1) + map(abs(p.angle), 0, 60, 0, 1), 0, 1);
  let instabilityFactor = constrain((p.instability || 0) / (p.instabilityMax || 1), 0, 1);
  // legs stiffen when falling; instability (losing balance from arrow presses) reduces stiffness
  let stiffness = lerp(p.legStiffBase || 0.25, 0.95, fallFactor * (1 - instabilityFactor));
  p.legStiff = stiffness;

  for (let i = 0; i < 2; i++) {
    // blend the dynamic foot target with a planted/default foot position based on stiffness
    let hipX = feet[i].hipX;
    let hipY = feet[i].hipY;
    let planted = { x: hipX, y: min(feet[i].y, hipY + p.thighLen + p.shinLen) };
    let old = (p.legTargets && p.legTargets[i]) ? p.legTargets[i] : planted;
    // when very stiff, prefer planted; when loose, prefer dynamic
    let finalX = lerp(feet[i].x, old.x, stiffness);
    let finalY = lerp(feet[i].y, old.y, stiffness);
    p.legTargets[i] = { x: finalX, y: finalY };
  }
  // final safety: ensure feet don't cross after blending
  let minSep2 = 14;
  let dx2 = p.legTargets[1].x - p.legTargets[0].x;
  if (abs(dx2) < minSep2) {
    let adjust = (minSep2 - abs(dx2)) / 2;
    p.legTargets[0].x -= adjust;
    p.legTargets[1].x += adjust;
  }
}


// ───────────────────── INPUT ─────────────────────
function handlePlayerControls() {
  // Movement: use arrow keys / A/D for directional force but reduced so player isn't too fast
  let lateralForce = player.speed * 0.9; // scaled by base speed
  let verticalForce = 0.6;
  // left / right
  if (keyIsDown(LEFT_ARROW) || keyIsDown(65)) {
    player.applyForce(createVector(-lateralForce, 0));
    player.facing = -1;
    // pressing arrows destabilizes balance a bit
    player.instability = min(player.instability + 0.12, player.instabilityMax);
  }
  if (keyIsDown(RIGHT_ARROW) || keyIsDown(68)) {
    player.applyForce(createVector(lateralForce, 0));
    player.facing = 1;
    player.instability = min(player.instability + 0.12, player.instabilityMax);
  }
  // Up arrow used for jump (handled in keyPressed), but allow a small upward nudge only when on ground
  if (keyIsDown(UP_ARROW) && player.onGround) {
    player.applyForce(createVector(0, -verticalForce * 0.6));
    player.instability = min(player.instability + 0.06, player.instabilityMax);
  }
  // Down arrow applies a small downward shove/stance
  if (keyIsDown(DOWN_ARROW)) {
    player.applyForce(createVector(0, verticalForce * 0.6));
    player.instability = min(player.instability + 0.04, player.instabilityMax);
  }

  // Touch/drag impulse with cooldown (keeps existing behavior but also supports touches)
  if (canDrag && touches.length > 0 && gameState === "playing") {
    let t = touches[0];
    let dir = p5.Vector.sub(createVector(t.x, t.y), player.pos).limit(player.dragStrength);
    player.v.add(dir);
    canDrag = false;
    setTimeout(() => canDrag = true, 400);
  }
}

// Apply impulse when mouse is pressed (desktop). Only in playing state.
function mousePressed() {
  // menu: toggle world selector if clicking the Worlds button
  if (gameState === 'menu') {
    let bx = width - 80, by = 40, bw = 140, bh = 36;
    if (mouseX > bx-bw/2 && mouseX < bx+bw/2 && mouseY > by-bh/2 && mouseY < by+bh/2) {
      worldSelectOpen = !worldSelectOpen;
      return;
    }
  }
  // allow clicking on MegaDumb (world-space click) to interact even if charging logic exists
  // convert screen mouse to world coords
  let worldMouseX = mouseX + camX - width/2;
  let worldMouseY = mouseY + camY - height/2;
  if (megaDumbStatic && dist(worldMouseX, worldMouseY, megaDumbStatic.torso.pos.x, megaDumbStatic.torso.pos.y) < 180) {
    // mirror the E-key interaction: message, kickback, and summon minions
    if (player) {
      bossMessage = "Me no like you you get kicked";
      bossMessageTime = millis();
      player.pos.x = WORLD.left + 200;
      player.pos.y = WORLD.bottom - 140;
      player.v.set(-6, -6);
      spawnMinions(megaDumbStatic.torso.pos.x - 120, megaDumbStatic.torso.pos.y, 4);
    }
    return;
  }

  if (gameState !== "playing") return;
  // start charging on press (we'll decide on release whether it's a short lunge or a charged jump)
  if (mouseButton === LEFT) {
    isCharging = true;
    chargeStart = millis();
  }
}

function mouseReleased() {
  if (gameState !== "playing") return;
  if (!isCharging) return;
  let held = millis() - chargeStart;
  isCharging = false;
  // short click => lunge (if allowed by drag cooldown)
  if (held < SHORT_CLICK_MS) {
    if (!canDrag) return;
    let worldMouseX = mouseX + camX - width/2;
    let worldMouseY = mouseY + camY - height/2;
    let dir = p5.Vector.sub(createVector(worldMouseX, worldMouseY), player.pos).limit(player.dragStrength);
    player.v.add(dir);
    canDrag = false;
    setTimeout(() => canDrag = true, 400);
    return;
  }
  // charged jump: only if on ground or touching wall
  if (player.onGround || player.touchingWallLeft || player.touchingWallRight) {
    let t = constrain(held, SHORT_CLICK_MS, MAX_CHARGE_MS);
    let power = map(t, SHORT_CLICK_MS, MAX_CHARGE_MS, 6, MAX_CHARGE_POWER);
    // apply mostly vertical jump and slight horizontal toward mouse
    let worldMouseX = mouseX + camX - width/2;
    let dirX = constrain((worldMouseX - player.pos.x) * 0.04, -8, 8);
    player.v.y = -power;
    player.v.x += dirX;
    player.onGround = false;
    try { playJump(); } catch(e) {}
  }
}

function keyPressed() {
  if (!player) return;
  // Time-slow activation: Q key (4s duration, cooldown)
  if (key === 'q' || key === 'Q') {
    if (!timeSlowActive && millis() - lastTimeSlow > TIME_SLOW_COOLDOWN) {
      timeSlowActive = true;
      timeSlowTimer = millis();
      lastTimeSlow = millis();
      try { playTimeSlowStart(); } catch(e) {}
    }
  }
  // Dash with Shift (or double-tap could be implemented later)
  if (key === 'Shift' || keyCode === 16) {
    // direction = current facing
    startDash(player.facing);
  }
  // Jump: allow Up arrow or Space to perform an immediate jump (wall-jump supported)
  if (keyCode === UP_ARROW || keyCode === 32) {
    performPlayerJump();
  }
  // W starts charge-jump (hold to charge, release to jump)
  if (key === 'w' || key === 'W') {
    if (!player.keyCharging) {
      player.keyCharging = true;
      player.keyChargeStart = millis();
    }
  }

  // Shoot (F) if player has a gun
  if (key === 'f' || key === 'F') {
    if (player.hasGun) {
      // shoot a projectile toward mouse (convert screen mouse to world coords)
      let worldMouseX = mouseX + camX - width/2;
      let worldMouseY = mouseY + camY - height/2;
      let dir = p5.Vector.sub(createVector(worldMouseX, worldMouseY), player.pos).setMag(12);
      projectiles.push(new Projectile(player.pos.x, player.pos.y, dir.x, dir.y));
      try { playShoot(); } catch(e) {}
    }
  }

  // Interact / steal: E key - steal gun if near an enemy (gives player a gun without killing)
  if (key === 'e' || key === 'E') {
    // if holding a bomb, throw it at the boss
    if (player.holdingBomb) {
      if (boss) {
        // throw bomb toward boss
        let dir = p5.Vector.sub(boss.torso.pos, player.pos).setMag(14);
        bombs.push(new Bomb(player.pos.x, player.pos.y - 6, dir.x, dir.y, 'player'));
        try { playBombThrow(); } catch(e) {}
        player.holdingBomb = null;
      }
      return;
    }
    // if time-slow active, allow catching nearby bombs
    if (timeSlowActive) {
      for (let i = bombs.length - 1; i >= 0; i--) {
        let b = bombs[i];
        if (dist(player.pos.x, player.pos.y, b.pos.x, b.pos.y) < 80) {
          // catch the bomb
          player.holdingBomb = b;
          bombs.splice(i, 1);
          try { playPickup(); } catch(e) {}
          return;
        }
      }
    }
    // If near the passive MegaDumb, interact (he kicks you back)
    if (megaDumbStatic) {
      let dB = dist(player.pos.x, player.pos.y, megaDumbStatic.torso.pos.x, megaDumbStatic.torso.pos.y);
      if (dB < 180) {
        bossMessage = "Me no like you you get kicked";
        bossMessageTime = millis();
        // knock player back to beginning
        player.pos.x = WORLD.left + 200;
        player.pos.y = WORLD.bottom - 140;
        player.v.set(-6, -6);
        // summon some minions as retaliation
        spawnMinions(megaDumbStatic.torso.pos.x - 120, megaDumbStatic.torso.pos.y, 4);
        return;
      }
    }
    // otherwise try to steal a gun from a nearby enemy
    let nearest = null; let nd = 99999;
    for (let e of enemies) {
      let d = dist(player.pos.x, player.pos.y, e.torso.pos.x, e.torso.pos.y);
      if (d < 80 && d < nd) { nearest = e; nd = d; }
    }
    if (nearest) {
      // steal: give player a gun and reduce enemy health a bit as struggle
      player.hasGun = true;
      nearest.torso.health -= 10;
      if (nearest.torso.health <= 0) nearest.alive = false;
    }
  }
}

// helper to centralize player jump logic (used by keys and other actions)
function performPlayerJump() {
  if (!player) return;
  // wall-jump if touching wall and not on ground
  if (player.touchingWallLeft && !player.onGround) {
    player.v.y = -12;
    player.v.x = 8;
    try { playJump(); } catch(e) {}
  } else if (player.touchingWallRight && !player.onGround) {
    player.v.y = -12;
    player.v.x = -8;
    try { playJump(); } catch(e) {}
  } else if (player.onGround) {
    player.v.y = -14;
    player.onGround = false;
    try { playJump(); } catch(e) {}
  }
}

function keyReleased() {
  if (!player) return;
  // release W to perform charged jump
  if (key === 'w' || key === 'W') {
    if (player.keyCharging) {
      let held = millis() - player.keyChargeStart;
      player.keyCharging = false;
      // use same mapping as mouse charge
      if (player.onGround || player.touchingWallLeft || player.touchingWallRight) {
        let t = constrain(held, SHORT_CLICK_MS, MAX_CHARGE_MS);
        let power = map(t, SHORT_CLICK_MS, MAX_CHARGE_MS, 6, MAX_CHARGE_POWER);
        // jump mostly vertical
        player.v.y = -power;
        // slight forward push based on facing
        player.v.x += player.facing * (power * 0.08);
        player.onGround = false;
        try { playJump(); } catch(e) {}
      }
    }
  }
  // crouch end on S release
  if (key === 's' || key === 'S') {
    player.crouching = false;
  }
}

function startDash(dir) {
  if (!player) return;
  let now = millis();
  if (now - player.lastDash < DASH_COOLDOWN) return; // cooldown
  player.isDashing = true;
  player.lastDash = now;
  player.dashEnd = now + DASH_DURATION;
  player.v.x = dir * DASH_SPEED;
  player.invulnerable = true;
  player.didDash = true;
  try { playBombThrow(); } catch(e) {} // small whoosh sound (reuse bomb throw sfx)
}

// ───────────────────── BOSS: MegaDumb ─────────────────────
class MegaDumb {
  constructor() {
    let d = DIFFICULTIES[difficulty];
    let size = difficulty === "Hard" ? 220 : difficulty === "Easy" ? 140 : 180;
    let hp = 1200 * d.bossHP;
    this.torso = new PRigidRect(width/2, -200, 0.5, 0.98, 0.995, 0.4, size, size, hp);
    this.alive = true;
    this.smartness = difficulty === "Hard" ? 0.12 : difficulty === "Easy" ? 0.04 : 0.07;
    this.lastBomb = 0;
    this.bombInterval = 2200; // base interval
    this.throwsBombs = false; // set at spawn time depending on waves defeated
  }
  update() {
    if (!this.alive) return;
    let ts = timeSlowActive ? TIME_SLOW_FACTOR : 1;
    let dir = p5.Vector.sub(player.pos, this.torso.pos).mult(this.smartness * ts);
    this.torso.v.add(dir);
    this.torso.v.mult(0.97);

    // bomb throwing behavior if enabled
    if (this.throwsBombs && millis() - this.lastBomb > this.bombInterval) {
      this.lastBomb = millis() + random(-300,300);
      // create a bomb aimed at the player's current position
      let target = player.pos.copy();
      let bx = this.torso.pos.x - this.torso.w/2;
      let by = this.torso.pos.y - 40;
      let bdir = p5.Vector.sub(target, createVector(bx, by)).setMag(8);
      bombs.push(new Bomb(bx, by, bdir.x, bdir.y));
      try { playBombThrow(); } catch(e) {}
    }

    if (rectRectCollision(player, this.torso)) {
      playerTakeDamage(40 - armor * 4);
    }
  }
  render() {
    push();
    translate(this.torso.pos.x, this.torso.pos.y);
    rotate(this.torso.angle);
    fill(60,0,0); rect(0,0,this.torso.w,this.torso.h);
    fill(180,0,50); rect(0,0,this.torso.w*0.88,this.torso.h*0.88);
    fill(255); ellipse(-this.torso.w/4, -this.torso.h/4, 50,60);
    ellipse(this.torso.w/4, -this.torso.h/4, 50,60);
    fill(0); ellipse(-this.torso.w/4 + this.torso.v.x*3, -this.torso.h/4, 25);
    ellipse(this.torso.w/4 + this.torso.v.x*3, -this.torso.h/4, 25);
    pop();
    drawShadow(this.torso, 60, 50);
  }
}

// ───────────────────── SHADOWS & UTILITIES ─────────────────────
function drawShadow(obj, wOffset, hOffset) {
  push();
  fill(0, 50);
  ellipse(obj.pos.x, obj.pos.y + hOffset, obj.w + wOffset, obj.h/2 + hOffset/2);
  pop();
}

function drawHealthBar(obj, isPlayer=false, label="") {
  push();
  let x = obj.pos.x - obj.w/2;
  let y = obj.pos.y - obj.h/2 - 10;
  let w = obj.w;
  let h = 6;
  stroke(0);
  strokeWeight(1);
  fill(80);
  rect(x + w/2, y, w, h);
  fill(isPlayer ? color(50,200,50) : color(200,50,50));
  let hpRatio = max(0, obj.health / obj.maxHealth);
  rect(x + w/2 - (1-hpRatio)*w/2, y, w*hpRatio, h);
  noStroke();
  if (label) {
    fill(255);
    textSize(12);
    textAlign(CENTER, BOTTOM);
    text(label, obj.pos.x, y - 2);
  }
  pop();
}

// ───────────────────── PHYSICS OBJECT ─────────────────────
class PRigidRect {
  constructor(x, y, mass=1, friction=0.98, drag=0.995, elasticity=0.8, w=50, h=50, hp=100) {
    this.pos = createVector(x,y);
    this.v = createVector(0,0);
    this.acc = createVector(0,0);
    this.mass = mass;
    this.friction = friction;
    this.drag = drag;
    this.elasticity = elasticity;
    this.w = w;
    this.h = h;
    this.health = hp;
    this.maxHealth = hp;
    this.angle = 0;
    this.proximityTimer = 0;
  }
  physics() {
    this.v.add(this.acc);
    this.v.mult(this.friction);
    this.pos.add(this.v);
    this.acc.mult(0);
    // gravity for objects that opt-in
    if (this.useGravity) this.v.y += GRAVITY;
    // simple rotation based on velocity for a nice tilt effect
    this.angle = this.v.x * 6 + this.v.y * 0.3;
  }
  applyForce(f) {
    this.acc.add(p5.Vector.div(f, this.mass));
  }
  collide(left, top, right, bottom) {
    // left
    if (this.pos.x - this.w/2 < left) {
      this.pos.x = left + this.w/2;
      this.v.x *= -this.elasticity;
      this.touchingWallLeft = true;
    } else this.touchingWallLeft = false;
    // right
    if (this.pos.x + this.w/2 > right) {
      this.pos.x = right - this.w/2;
      this.v.x *= -this.elasticity;
      this.touchingWallRight = true;
    } else this.touchingWallRight = false;
    // top
    if (this.pos.y - this.h/2 < top) {
      this.pos.y = top + this.h/2;
      this.v.y *= -this.elasticity;
    }
    // bottom
    if (this.pos.y + this.h/2 > bottom) {
      // landing detection
      if (!this.onGround) {
        this.justLanded = true;
        this.landTime = millis();
          // play landing sound only for player
          try { if (this.isPlayer) playLand(); } catch(e) {}
      }
      this.pos.y = bottom - this.h/2;
      this.v.y *= -this.elasticity;
      this.onGround = true;
    } else this.onGround = false;
  }
  render() {
    push();
    // draw legs first (world-space) so they appear under the torso
    // legs rendering uses player.legTargets computed each frame
    if (this.isPlayer) {
      // draw legs using IK
      let hips = [createVector(this.pos.x - this.w*0.22, this.pos.y + this.h*0.45), createVector(this.pos.x + this.w*0.22, this.pos.y + this.h*0.45)];
      for (let li = 0; li < 2; li++) {
        let hip = hips[li];
        let tgt = this.legTargets && this.legTargets[li] ? createVector(this.legTargets[li].x, this.legTargets[li].y) : createVector(hip.x, hip.y + this.thighLen + this.shinLen);
        // perform 2-segment IK from hip to target
        let L1 = this.thighLen;
        let L2 = this.shinLen;
        let dx = tgt.x - hip.x;
        let dy = tgt.y - hip.y;
        let d = sqrt(dx*dx + dy*dy);
        d = constrain(d, 0.0001, L1 + L2 - 0.001);
        let angleToTarget = atan2(dy, dx);
        // law of cosines
        let cosA = (L1*L1 + d*d - L2*L2) / (2 * L1 * d);
        cosA = constrain(cosA, -1, 1);
        let angleA = acos(cosA);
        let thighAngle = angleToTarget - angleA;
        let knee = createVector(hip.x + cos(thighAngle) * L1, hip.y + sin(thighAngle) * L1);
        // draw segments
        push();
        stroke(30);
        strokeWeight(8);
        line(hip.x, hip.y, knee.x, knee.y);
        line(knee.x, knee.y, tgt.x, tgt.y);
        // foot
        noStroke();
        fill(40);
        ellipse(tgt.x, tgt.y, 12, 8);
        pop();
      }
    }
    translate(this.pos.x, this.pos.y);
    // jelly animation for player
    if (this.isPlayer) {
      // scale based on vertical velocity and a landing wobble
      let mag = this.v.mag();
      let stretchY = constrain(1 - this.v.y * 0.03, 0.6, 1.4);
      let stretchX = constrain(1 + (1 - stretchY) * 0.5, 0.7, 1.6);
      // landing wobble decays
      let wobble = 0;
      if (this.justLanded && this.landTime) {
        wobble = 6 * exp(-((millis() - this.landTime) / 600));
        if (millis() - this.landTime > 1400) this.justLanded = false;
      }
  let instabilityTilt = (this.instability || 0) * 18; // degrees add
  rotate(this.angle + sin(millis() * 0.02) * 0.6 + instabilityTilt);
      scale(stretchX + sin(millis() * 0.01) * wobble * 0.002, stretchY - cos(millis() * 0.012) * wobble * 0.002);
      let alpha = (waves > 1) ? 220 : 255;
      fill(90,160,255, alpha);
      // torso is drawn as a slit-mouth at top and an eye
      rect(0,0,this.w,this.h, 8);
      // mouth slit on top of torso
      fill(20);
      rect(0, -this.h*0.28, this.w*0.6, 6, 3);
      // eye
      fill(255);
      ellipse(-this.w*0.18, -this.h*0.36, 10, 10);
      fill(0);
      ellipse(-this.w*0.18 + this.v.x*0.6, -this.h*0.36, 4, 4);
      // jelly highlights
      fill(255,255,255,80);
      ellipse(-this.w/6, -this.h/6, this.w/4, this.h/6);
    } else {
      rotate(this.angle);
      let alpha = (waves > 1) ? 180 : 255; // Slight transparency after first wave
      if (this.color) {
        // use stored color but respect alpha
        fill(red(this.color), green(this.color), blue(this.color), alpha);
      } else {
        fill(100,150,255, alpha);
      }
      rect(0,0,this.w,this.h);
    }

    pop();
  }
}

// ───────────────────── COLLISIONS ─────────────────────
function rectRectCollision(a,b) {
  return (abs(a.pos.x - b.pos.x)*2 < (a.w + b.w)) &&
         (abs(a.pos.y - b.pos.y)*2 < (a.h + b.h));
}

// ───────────────────── PLAYER DAMAGE & LOOT ─────────────────────
function playerTakeDamage(amount) {
  player.health -= max(0, amount - armor*2);
  if (player.health <= 0) {
    gameState = "gameover";
  }
}

function maybeDropLoot(e) {
  if (random() < 0.25) pickups.push({x:e.torso.pos.x, y:e.torso.pos.y, type:"coin"});
  if (random() < 0.1) pickups.push({x:e.torso.pos.x, y:e.torso.pos.y, type:"health"});
  // small chance to drop a gun that the player can pick up
  if (random() < 0.06) pickups.push({x:e.torso.pos.x, y:e.torso.pos.y, type:"gun"});
}

// ───────────────────── ENEMY SPAWN ─────────────────────
function spawnEnemies(count) {
  for (let i=0;i<count*2;i++) {
    // spread enemies across the map width, spawn from top quarter of the map
    let x = random(50, WORLD.right - 50);
    let y = random(50, WORLD.bottom/3);
    enemies.push(new Enemy(x, y));
  }
}

// ───────────────────── ENEMY ─────────────────────
class Enemy {
  constructor(x, y) {
    // assign a type with small behavioral differences and visual accessories
    this.type = random() < 0.12 ? 'mage' : (random() < 0.25 ? 'shield' : 'grunt');
    let baseHP = 60 * DIFFICULTIES[difficulty].enemyHP;
    if (this.type === 'shield') baseHP *= 1.6;
    if (this.type === 'mage') baseHP *= 0.8;
    // make enemies taller: taller torso and longer legs for a more distinct silhouette
    this.torso = new PRigidRect(x, y, 0.5, 0.98, 0.995, 0.8, 40, 72, baseHP);
    this.torso.useGravity = true;
    // color tint for torso so PRigidRect.render can draw correct color
    if (this.type === 'shield') this.torso.color = color(100,120,200);
    else if (this.type === 'mage') this.torso.color = color(160,90,220);
    else this.torso.color = color(200,50,50);
    // give enemies longer legs to match taller torso
    this.torso.thighLen = 34;
    this.torso.shinLen = 34;
    this.torso.legTargets = [
      { x: this.torso.pos.x - 12, y: this.torso.pos.y + this.torso.h/2 + this.torso.thighLen + this.torso.shinLen - 6 },
      { x: this.torso.pos.x + 12, y: this.torso.pos.y + this.torso.h/2 + this.torso.thighLen + this.torso.shinLen - 6 }
    ];
    this.torso.legPhase = random(0, PI*2);
    this.torso.legStiffBase = 0.35;
    this.torso.legStiff = this.torso.legStiffBase;
    this.torso.instability = 0;
    this.alive = true;
    this.proximityTimer = 0;
    // visual accessory state
    this.hasHelmet = (this.type === 'shield');
    this.hasHood = (this.type === 'mage');
    this.moveSpeed = this.type === 'mage' ? 0.18 * diffMultiplier : (this.type === 'shield' ? 0.22 * diffMultiplier : 0.32 * diffMultiplier);
    this.lastCast = 0;
    // jumping behavior for enemies
    this.lastJump = 0;
    this.jumpInterval = random(900, 2600);
    this.jumpStrength = this.type === 'mage' ? 10 : (this.type === 'shield' ? 8 : 12);
  }
  update() {
    if (!this.alive) return;
    let ts = timeSlowActive ? TIME_SLOW_FACTOR : 1;
    // mages sometimes cast a slowing projectile (or a magic bolt)
    if (this.type === 'mage' && millis() - this.lastCast > 1800 / diffMultiplier) {
      this.lastCast = millis();
      // cast a small slow projectile toward player
      let dir = p5.Vector.sub(player.pos, this.torso.pos).setMag(6);
  projectiles.push(new Projectile(this.torso.pos.x, this.torso.pos.y, dir.x * 0.45, dir.y * 0.45, 'enemy'));
      try { playEnemyShoot(); } catch(e) {}
    }
    let dir = p5.Vector.sub(player.pos, this.torso.pos).setMag(this.moveSpeed * ts);
    this.torso.v.add(dir);
    this.torso.v.mult(0.97);
    // simple AI jump: occasionally hop toward the player when on the ground
    try {
      let dToPlayer = dist(this.torso.pos.x, this.torso.pos.y, player.pos.x, player.pos.y);
      if (this.torso.onGround && millis() - this.lastJump > this.jumpInterval) {
        // higher chance to jump when nearer to the player
        let closeFactor = constrain(map(dToPlayer, 0, 400, 1, 0.05), 0.05, 1);
        let baseChance = this.type === 'grunt' ? 0.22 : (this.type === 'mage' ? 0.12 : 0.08);
        if (random() < baseChance * closeFactor) {
          this.torso.v.y = -this.jumpStrength;
          // give a quick horizontal nudge toward the player
          let horiz = player.pos.x > this.torso.pos.x ? 1 : -1;
          this.torso.v.x += horiz * (this.moveSpeed * 36);
          this.lastJump = millis();
          this.jumpInterval = random(800, 2600);
        }
      }
    } catch (e) {}
    this.torso.physics();
    // collide with the world so enemies land on the floor/platforms
    this.torso.collide(WORLD.left, WORLD.top, WORLD.right, WORLD.bottom);
  }
  render() {
    push();
    translate(this.torso.pos.x, this.torso.pos.y);
    rotate(this.torso.angle);

    let alpha = (waves > 1) ? 180 : 255; // Slight transparency after first wave
    // color by type
    if (this.type === 'shield') fill(100,120,200, alpha);
    else if (this.type === 'mage') fill(160,90,220, alpha);
    else fill(200,50,50, alpha);
    rect(0, 0, this.torso.w, this.torso.h);
    // accessories
    if (this.hasHelmet) {
      fill(80);
      rect(0, -this.torso.h/2 + 8, this.torso.w*0.9, 10, 4);
    }
    if (this.hasHood) {
      fill(30, 10, 50);
      arc(0, -this.torso.h/2 + 6, this.torso.w*0.9, this.torso.h*0.5, 180, 360);
    }

    pop();
  }
  takeDamage(amount) {
    this.torso.health -= amount;
    if (this.torso.health <= 0) this.alive = false;
  }
}

// Simple projectile class (for guns)
class Projectile {
  constructor(x, y, vx, vy, owner='player') {
    this.pos = createVector(x, y);
    this.v = createVector(vx, vy);
    this.r = 6;
    this.dead = false;
    this.life = 240;
    this.owner = owner;
  }
  update() {
    // projectiles are affected by time slow (everyone but the player)
    let ts = timeSlowActive ? TIME_SLOW_FACTOR : 1;
    this.pos.add(p5.Vector.mult(this.v, ts));
    this.life--;
    if (this.life <= 0) this.dead = true;
    // collide with world bounds
    if (this.pos.x < WORLD.left || this.pos.x > WORLD.right || this.pos.y < WORLD.top || this.pos.y > WORLD.bottom) this.dead = true;
    // hit logic: player-owned projectiles hit enemies, enemy-owned hit player
    if (this.owner === 'player') {
      for (let e of enemies) {
        if (!e.alive) continue;
        if (abs(this.pos.x - e.torso.pos.x) * 2 < (this.r + e.torso.w) && abs(this.pos.y - e.torso.pos.y) * 2 < (this.r + e.torso.h)) {
          e.takeDamage(30 + upgrades.dmg * 5);
          this.dead = true;
          break;
        }
      }
    } else {
      if (player && abs(this.pos.x - player.pos.x) * 2 < (this.r + player.w) && abs(this.pos.y - player.pos.y) * 2 < (this.r + player.h)) {
        playerTakeDamage(18);
        this.dead = true;
      }
    }
  }
  render() {
    push();
    fill(255,200,60);
    ellipse(this.pos.x, this.pos.y, this.r*2);
    pop();
  }
}

// Bomb / grenade class thrown by MegaDumb
class Bomb {
  constructor(x, y, vx, vy, owner='boss') {
    this.pos = createVector(x, y);
    this.v = createVector(vx, vy);
    this.r = 12;
    this.life = 3000; // ms until auto-explode
    this.spawnTime = millis();
    this.dead = false;
    this.timer = 0;
    this.owner = owner;
  }
  update() {
    // bombs are affected by gravity and time slow
    let ts = timeSlowActive ? TIME_SLOW_FACTOR : 1;
    // gravity
    this.v.y += GRAVITY * ts * 0.8;
    this.pos.add(p5.Vector.mult(this.v, ts));
    // life check
    if (millis() - this.spawnTime > this.life) {
      this.explode();
    }
    // collide with ground
    if (this.pos.y > WORLD.bottom - 40) {
      this.pos.y = WORLD.bottom - 40;
      this.v.set(0,0);
    }
  }
  explode() {
    // damage nearby entities
    // simple radial damage
    for (let i = enemies.length-1; i>=0; i--) {
      let e = enemies[i];
      let d = dist(this.pos.x, this.pos.y, e.torso.pos.x, e.torso.pos.y);
      if (d < 120) e.takeDamage(80);
    }
    if (boss && dist(this.pos.x, this.pos.y, boss.torso.pos.x, boss.torso.pos.y) < 160) {
      boss.torso.health -= 180;
    }
    // damage player if close
    if (player && dist(this.pos.x, this.pos.y, player.pos.x, player.pos.y) < 120) {
      playerTakeDamage(90);
    }
    this.dead = true;
    try { playExplosion(); } catch(e) {}
  }
  render() {
    push();
    translate(this.pos.x, this.pos.y);
    fill(200,80,30);
    ellipse(0,0,this.r*2);
    fill(60);
    rect(this.r/2, -this.r/2, 6, 10);
    pop();
  }
}

// ───────────────────── LEVEL-UP SYSTEM ─────────────────────
function generateSkillOptions() {
  let skills = [];
  let possible = ["Increase Damage","Increase Speed","Increase Drag","Increase Max Health","Increase Armor"];
  while(skills.length<3){
    let s = random(possible);
    if (!skills.includes(s)) skills.push(s);
  }
  return skills;
}

function finishLevelUp() {
  // apply level increase and clear counters
  if (player) {
    player.level++;
    player.exp = 0;
  }
  killsSinceLastUpgrade = 0;
  // resume gameplay
  let action = pendingWaveAction;
  pendingWaveEnd = false;
  pendingWaveAction = null;
  skillSelected = true;
  // if this was a wave-end upgrade, perform the next wave or boss spawn
  if (action === 'boss') {
    gameState = 'boss';
    boss = new MegaDumb();
    boss.torso.pos.x = WORLD.right - 200;
    boss.torso.pos.y = WORLD.bottom - 200;
    // if player cleared at least 3 waves before boss, enable bomb-throwing behavior
    boss.throwsBombs = (waves >= 3);
    megaDumbStatic = null;
  } else if (action === 'nextWave') {
    waves++;
    spawnEnemies(waves);
    gameState = 'playing';
  } else {
    // kill-triggered upgrade or none: just resume playing
    gameState = 'playing';
  }
}

function drawLevelUp() {
  fill(0,0,0,220);
  rect(width/2,height/2,700,500,20);
  fill(255);
  textAlign(CENTER,CENTER);
  textSize(36);
  text("LEVEL UP!", width/2, 80);
  textSize(24);
  text(`Choose 1 skill`, width/2, 140);
  for (let i=0;i<skillOptions.length;i++){
    let x = 200 + i*200;
    let y = 300;
    fill(100,100,255);
    rect(x,y,180,80,12);
    fill(255);
    textSize(18);
    text(skillOptions[i],x,y);
    if (!skillSelected && mouseIsPressed && dist(mouseX,mouseY,x,y)<90){
      applySkill(skillOptions[i]);
      // finalize level up and resume wave/boss if pending
      finishLevelUp();
    }
  }
}

function applySkill(skill) {
  if (skill==="Increase Damage") upgrades.dmg++;
  else if (skill==="Increase Speed") upgrades.speed++;
  else if (skill==="Increase Drag") upgrades.drag++;
  else if (skill==="Increase Max Health") { upgrades.health++; player.maxHealth += 50; player.health += 50; }
  else if (skill==="Increase Armor") armor++;
}

// ───────────────────── GAME OVER ─────────────────────
function drawGameOver() {
  fill(0,0,0,220);
  rect(width/2,height/2,700,500,20);
  fill(255);
  textAlign(CENTER,CENTER);
  textSize(48);
  text("GAME OVER", width/2, height/2 - 40);
  textSize(24);
  text(`Score: ${score}`, width/2, height/2 + 10);
  button("MAIN MENU", width/2, height/2 + 100, () => gameState="menu");
}

// ───────────────────── BACKGROUND ─────────────────────
function setupBackground() {
  cityBuildings = [];
  cityBuildings = [];
    cityBuildings = [];
    // generate many buildings across the world with window grids and colors
    let cols = 60;
    for (let i=0;i<cols;i++){
      let bx = i * (WORLD.right / cols) + random(-20,20);
      let bh = random(120, 600);
      let bw = random(80, 160);
      let depth = random(0.6, 1.4);
      // decide window grid
      let winCols = floor(map(bw, 80, 160, 3, 6));
      let winRows = floor(map(bh, 120, 600, 6, 18));
      let baseColor = color(random(30,80), random(30,80), random(30,120));
      // initialize window states
      let windows = [];
      for (let wi = 0; wi < winCols; wi++) {
        windows[wi] = [];
        for (let wj = 0; wj < winRows; wj++) windows[wi][wj] = (random() < 0.22);
      }
      cityBuildings.push({x:bx, h: bh, w: bw, depth: depth, winCols: winCols, winRows: winRows, baseColor: baseColor, windows: windows, lastWinUpdate: millis() + floor(random(0,2000))});
    }
}

function updateBuildingWindows() {
  let now = millis();
  for (let b of cityBuildings) {
    if (!b.lastWinUpdate) b.lastWinUpdate = now;
    if (now - b.lastWinUpdate > 2000) {
      for (let i = 0; i < b.winCols; i++) {
        for (let j = 0; j < b.winRows; j++) {
          b.windows[i][j] = (random() < 0.22);
        }
      }
      // stagger next update a little
      b.lastWinUpdate = now + floor(random(-400,400));
    }
  }
}

function drawBackground() {
  // special world backgrounds: skip city elements when in alternate worlds
  if (worldMode === 'cloud99') {
    // only draw islands/portals (islands drawn later when currentLevel===2)
    if (currentLevel === 2) {
      drawIslands();
      if (worldPortal) {
        push(); translate(worldPortal.x, worldPortal.y);
        fill(120,200,255,180); ellipse(0,0,worldPortal.w, worldPortal.h);
        fill(255,255,255,200); ellipse(0,0,worldPortal.w*0.6, worldPortal.h*0.6);
        pop();
      }
    }
    return;
  }
  if (worldMode === 'cosmos') {
    // cosmos-specific: don't draw city ground/buildings here
    return;
  }
  // ground / road
  push();
  noStroke();
  // ground fill
  fill(40,40,45);
  rect(WORLD.right/2, WORLD.bottom - 40, WORLD.right, 160);
  // road center line pattern
  stroke(220,200,60);
  strokeWeight(4);
  for (let x = 0; x < WORLD.right; x += 120) {
    line(x + 30, WORLD.bottom - 40, x + 80, WORLD.bottom - 40);
  }
  pop();

  // draw buildings with simple window grids and parallax depth
  for (let b of cityBuildings){
    let depthScale = b.depth;
    let bx = b.x;
    let bh = b.h * depthScale;
    let bw = b.w * depthScale;
    let by = WORLD.bottom - 40 - bh/2;
    push();
    translate(bx, by);
    // building base
    fill(b.baseColor);
    rect(0, 0, bw, bh);
    // windows
    let wc = b.winCols;
    let wr = b.winRows;
    let padX = bw * 0.12;
    let padY = bh * 0.08;
    let winW = (bw - padX*2) / wc - 6;
    let winH = (bh - padY*2) / wr - 6;
    for (let i = 0; i < wc; i++){
      for (let j = 0; j < wr; j++){
        let wx = -bw/2 + padX + i * (winW + 6) + winW/2;
        let wy = -bh/2 + padY + j * (winH + 6) + winH/2;
        let lit = b.windows && b.windows[i] && b.windows[i][j];
        fill(lit ? color(255,220,140) : color(20,30,40));
        rect(wx, wy, winW, winH);
      }
    }
    pop();
  }

  // Simple alley walls near the world edges
  push();
  fill(30);
  rect(120, WORLD.bottom - 200, 180, 400); // left wall (world coords)
  // right wall replaced by MegaDumb barrier when present
  if (!megaDumbStatic) rect(WORLD.right - 120, WORLD.bottom - 200, 180, 400); // right wall
  pop();
  // if on level 2, draw islands instead of regular ground elements
  if (currentLevel === 2) {
    drawIslands();
    // draw world portal if present (for Cloud99 end)
    if (worldMode === 'cloud99' && worldPortal) {
      push();
      translate(worldPortal.x, worldPortal.y);
      fill(120,200,255,180);
      ellipse(0, 0, worldPortal.w, worldPortal.h);
      fill(255,255,255,200);
      ellipse(0, 0, worldPortal.w*0.6, worldPortal.h*0.6);
      pop();
    }
  }
}

// spawn N minions near x,y, with slight random offsets and a push toward the player
function spawnMinions(x, y, count) {
  for (let i = 0; i < count; i++) {
    let rx = x + random(-80, 80);
    let ry = y - random(20, 80);
    let e = new Enemy(rx, ry);
    // give an initial nudge toward the player so they move into the scene
    if (player) {
      let dir = p5.Vector.sub(player.pos, e.torso.pos).setMag(2 + random());
      e.torso.v.add(dir);
    }
    enemies.push(e);
  }
}

// Level 2 setup: floating islands
function setupLevel2() {
  islands = [];
  // keep same world size but create islands in upper area
  for (let i = 0; i < 12; i++) {
    let ix = 150 + i * (WORLD.right - 300) / 12 + random(-80,80);
    let iy = WORLD.bottom - 220 - i%4 * 80 - random(0, 200);
    let iw = random(120, 260);
    let ih = 20 + random(8, 30);
    islands.push({x: ix, y: iy, w: iw, h: ih});
  }
}

function drawIslands() {
  for (let isl of islands) {
    push();
    translate(isl.x, isl.y);
    if (isl.type === 'cloud') {
      // draw a fluffy cloud platform
      noStroke();
      fill(240, 250, 255);
      ellipse(-isl.w*0.25, -isl.h*0.2, isl.w*0.6, isl.h*1.2);
      ellipse(isl.w*0.25, -isl.h*0.2, isl.w*0.6, isl.h*1.2);
      fill(210,230,255,200);
      rect(0, isl.h*0.05, isl.w*0.9, isl.h*0.6, 8);
    } else {
      fill(90,120,80);
      rect(0, 0, isl.w, isl.h, 6);
      // little top grass
      fill(80,160,60);
      rect(0, -isl.h/2, isl.w*0.9, isl.h*0.6, 6);
    }
    pop();
  }
}

// Start a world selected from the menu
function startWorld(id) {
  if (id === 'city') {
    // normal game
    worldMode = 'city';
    startGame();
  } else if (id === 'cloud99') {
    worldMode = 'cloud99';
    setupCloud99();
    currentLevel = 2;
    // place player at start of course
    if (!player) setupPlayer();
    // prefer spawning above a grass island; otherwise use the first island
    let spawnIsl = islands.find(isl => isl.type === 'grass') || islands[0];
    if (spawnIsl) {
      // spawn ~120px (approx 10 feet) above the top of that island
      player.pos.x = spawnIsl.x;
      player.pos.y = spawnIsl.y - spawnIsl.h/2 - player.h/2 - 120;
    } else {
      player.pos.x = WORLD.left + 120;
      player.pos.y = WORLD.bottom - 160;
    }
    player.v.set(0,0);
    // center camera on player immediately so the course is visible
    camX = player.pos.x;
    camY = player.pos.y;
    gameState = 'playing';
  } else if (id === 'cosmos') {
    worldMode = 'cosmos';
    currentLevel = 3;
    setupCosmos(false);
    if (!player) setupPlayer();
    gameState = 'playing';
  }
}

function setupCloud99() {
  // build a parkour course of clouds and occasional grass islands
  islands = [];
  let cx = 140;
  for (let i = 0; i < 14; i++) {
    let iw = random(80, 200);
    let ih = 20 + random(6, 16);
    // alternate cloud and grass but mostly cloud
    let t = random() < 0.72 ? 'cloud' : 'grass';
    let cy = WORLD.bottom - 180 - (i%3) * 40 - random(-30, 60);
    islands.push({ x: cx, y: cy, w: iw, h: ih, type: t });
    cx += iw + random(40, 160);
  }
  // portal at the end
  let last = islands[islands.length-1];
  worldPortal = { x: last.x + last.w/2 + 160, y: last.y - 30, w: 64, h: 96, target: 'cosmos' };
}

function setupCosmos(fromCloud=true) {
  // zero gravity feel: disable gravity on player and launch upward
  debris = [];
  finalPortal = null;
  // place player near bottom center or at portal location
  if (!player) setupPlayer();
  player.useGravity = false;
  player.v.set(0, -14);
  // spawn a few initial debris pieces
  for (let i = 0; i < 8; i++) {
    let dx = random(WORLD.left + 100, WORLD.right - 100);
    let dy = WORLD.bottom - random(200, 800);
    debris.push({ x: dx, y: dy, w: random(18, 40), h: random(12, 36), vx: random(-1.6, 1.6), vy: random(-0.6, 0.6) });
  }
  // set the threshold for final portal appearance
  finalPortal = null;
}

function drawGrayRoom() {
  // full-screen gray room with demo text
  fill(40);
  rect(width/2, height/2, width-80, height-140, 8);
  fill(220);
  textAlign(CENTER, CENTER);
  textSize(28);
  text("The game is unfinished — this is just the demo.", width/2, height/2 - 20);
  textSize(16);
  text("Thanks for playing the preview!", width/2, height/2 + 30);
}

// -------------------- Sound effects (p5.sound) --------------------
function safeOsc(freq, type='sine') {
  try {
    let o = new p5.Oscillator(type);
    o.freq(freq);
    o.start();
    return o;
  } catch (e) {
    return null;
  }
}

function playSine(freq, dur=200, amp=0.6, type='sine') {
  try {
    let o = safeOsc(freq, type);
    if (!o) return;
    o.amp(0,0);
    o.amp(amp, 0.01);
    setTimeout(()=>{ o.amp(0, 0.2); setTimeout(()=>{ try{o.stop(); o.dispose();}catch(e){} }, 220); }, dur);
  } catch(e){}
}

function playNoise(dur=160, amp=0.6) {
  try {
    let n = new p5.Noise('white');
    n.start();
    n.amp(amp, 0.01);
    setTimeout(()=>{ n.amp(0, 0.2); setTimeout(()=>{ try{n.stop(); n.dispose();}catch(e){} }, 220); }, dur);
  } catch(e){}
}

function playJump(){ playSine(520,140,0.45,'triangle'); }
function playLand(){ playNoise(120, 0.25); }
function playEnemyDeath(){ playSine(220, 260, 0.45, 'sawtooth'); }
function playExplosion(){ try{ playSine(110, 420, 0.8, 'sine'); playNoise(420, 0.7);}catch(e){} }
function playBombThrow(){ playSine(340, 120, 0.35, 'square'); }
function playPickup(){ playSine(880, 120, 0.28, 'sine'); }
function playShoot(){ playSine(640, 90, 0.32, 'triangle'); }
function playEnemyShoot(){ playSine(360, 140, 0.28, 'sawtooth'); }

// time-slow start sound
function playTimeSlowStart(){ playSine(420, 300, 0.5, 'triangle'); playSine(760, 300, 0.28, 'sine'); }


// Story modal shown before gameplay
function drawStory() {
  fill(0,0,0,220);
  rect(width/2, height/2, 700, 500, 20);
  fill(255);
  textAlign(CENTER, CENTER);
  textSize(28);
  if (tutorialMode) {
    if (!tutorialComplete) {
      text("Tutorial: Dashing", width/2, 120);
      textSize(18);
      text("Press SHIFT to dash. Use dash to reach the golden pickup on the platform.", width/2, 170);
      text("Move with A/D or arrow keys. Jump with W or Up.", width/2, 200);
      // small prompt
      textSize(16);
      text("When you're ready, press CONTINUE to try the tutorial (the world is behind this overlay).", width/2, 260);
      button("CONTINUE", width/2, height/2 + 120, () => { gameState = "playing"; });
    } else {
      text("Tutorial Complete!", width/2, 140);
      textSize(18);
      text("Great — you dashed to the pickup. You earned 25 gold.", width/2, 180);
      button("START GAME", width/2, height/2 + 80, () => { startGame(); });
      button("REPLAY TUTORIAL", width/2, height/2 + 160, () => { startTutorial(); });
    }
  } else {
    textSize(28);
    let lines = storyText.split('\n');
    for (let i = 0; i < lines.length; i++) {
      text(lines[i], width/2, 160 + i*28);
    }
    textSize(20);
    text("You are in a narrow alley. Click 'Continue' when you're ready.", width/2, height/2 + 60);
    button("CONTINUE", width/2, height/2 + 140, () => { spawnEnemies(waves); gameState = "playing"; });
  }
}
