(function () {
  const root = document.documentElement;
  const themeToggle = document.getElementById('theme-toggle');
  const adminBtn = document.getElementById('admin-btn');
  const printBtn = document.getElementById('btn-print');
  const cvBtn = document.getElementById('btn-cv');
  const yearEl = document.getElementById('year');
  const searchInput = document.getElementById('issue-search');
  const issueListEl = document.getElementById('issue-list');
  const filterChips = Array.from(document.querySelectorAll('.filter-chip'));
  const addIssueBtn = document.getElementById('btn-add-issue');
  const importBtn = document.getElementById('btn-import');
  const exportBtn = document.getElementById('btn-export');
  const importFileInput = document.getElementById('import-file');
  const modal = document.getElementById('issue-modal');
  const modalTitle = document.getElementById('issue-modal-title');
  const modalClose = document.getElementById('modal-close');
  const issueForm = document.getElementById('issue-form');
  const deleteBtn = document.getElementById('btn-delete-issue');

  // Admin modal elements
  const adminModal = document.getElementById('admin-modal');
  const adminModalClose = document.getElementById('admin-modal-close');
  const adminLoginView = document.getElementById('admin-login-view');
  const adminDashView = document.getElementById('admin-dash-view');
  const adminLoginBtn = document.getElementById('admin-login-btn');
  const adminLoginError = document.getElementById('admin-login-error');
  const adminPassInput = document.getElementById('admin-pass');
  const adminAddIssueBtn = document.getElementById('admin-add-issue');
  const adminImportBtn = document.getElementById('admin-import');
  const adminExportBtn = document.getElementById('admin-export');
  const adminPassCurrent = document.getElementById('admin-pass-current');
  const adminPassNew = document.getElementById('admin-pass-new');
  const adminPassNew2 = document.getElementById('admin-pass-new2');
  const adminPassMsg = document.getElementById('admin-pass-msg');
  const adminChangePassBtn = document.getElementById('admin-change-pass');
  const adminLogoutBtn = document.getElementById('admin-logout');

  // --- Runner game (Chrome Dino-style) ---
  const runnerEl = document.getElementById('runner');
  const canvas = /** @type {HTMLCanvasElement|null} */ (document.getElementById('runner-canvas'));
  const restartBtn = document.getElementById('runner-restart');
  const scoreEl = document.getElementById('runner-score');
  const hiWrapEl = document.getElementById('runner-hi');
  const hiScoreEl = document.getElementById('runner-hi-score');
  const helpEl = document.getElementById('runner-help');

  const RUNNER_HI_KEY = 'runner_hi_v1';

  /** @type {ReturnType<typeof requestAnimationFrame>|null} */
  let rafId = null;
  let lastTs = 0;
  let running = false;
  let gameOver = false;
  let speed = 360; // pixels per second
  let spawnMinMs = 650;
  let spawnMaxMs = 1400;
  let spawnTimer = 0;
  let score = 0;
  let hiScore = Number(localStorage.getItem(RUNNER_HI_KEY) || 0);

  // Scene metrics (recomputed on resize)
  let width = 0;
  let height = 0;
  let groundY = 0;

  // Parallax + animation state
  let animTime = 0; // seconds
  const parallax = { far: 0, mid: 0, near: 0 };

  // Player
  const player = {
    x: 48,
    y: 0, // top-left
    w: 44,
    h: 44,
    vy: 0,
    isOnGround: true,
  };

  // Obstacles
  /** @type {{x:number,y:number,w:number,h:number,type?:'rock'|'bamboo'}[]} */
  let obstacles = [];

  function getTheme() {
    return (document.documentElement.getAttribute('data-theme') || 'light');
  }

  function getCanvasColor() {
    const styles = getComputedStyle(document.documentElement);
    const text = styles.getPropertyValue('--text').trim() || '#e5e7eb';
    const muted = styles.getPropertyValue('--muted').trim() || '#94a3b8';
    return { text, muted };
  }

  function resizeCanvas() {
    if (!canvas || !runnerEl) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = runnerEl.getBoundingClientRect();
    width = Math.max(320, Math.floor(rect.width));
    height = Math.max(140, Math.floor(rect.height));
    // Set internal resolution for crispness
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    groundY = height - 22; // ground baseline
    // Keep player on ground when resizing
    if (player.isOnGround) player.y = groundY - player.h;
  }

  function resetGame() {
    running = false;
    gameOver = false;
    lastTs = 0;
    speed = 360;
    spawnMinMs = 650;
    spawnMaxMs = 1400;
    spawnTimer = 0;
    score = 0;
    obstacles = [];
    player.y = groundY - player.h;
    player.vy = 0;
    player.isOnGround = true;
    animTime = 0;
    parallax.far = parallax.mid = parallax.near = 0;
    updateScoreUi();
    hide(restartBtn);
    show(helpEl);
    loopStart();
  }

  function updateScoreUi() {
    if (scoreEl) scoreEl.textContent = pad5(Math.floor(score));
    if (hiScoreEl) hiScoreEl.textContent = pad5(Math.floor(hiScore));
    if (hiScore > 0) show(hiWrapEl);
  }

  function pad5(n) {
    const s = String(n);
    return s.length >= 5 ? s.slice(-5) : '0'.repeat(5 - s.length) + s;
  }

  function show(el) { if (el) el.removeAttribute('hidden'); }
  function hide(el) { if (el) el?.setAttribute('hidden', ''); }

  function startIfIdle() {
    if (gameOver) return;
    if (!running) {
      running = true;
      hide(helpEl);
    } else if (player.isOnGround) {
      // jump if already running
      jump();
    }
  }

  function jump() {
    if (!player.isOnGround) return;
    player.vy = -900; // jump impulse
    player.isOnGround = false;
  }

  function spawnObstacle() {
    const type = Math.random() < 0.55 ? 'rock' : 'bamboo';
    if (type === 'rock') {
      const h = randRange(16, 28);
      const w = randRange(24, 40);
      obstacles.push({ x: width + w, y: groundY - h, w, h, type });
    } else {
      const h = randRange(48, 74);
      const w = randRange(10, 16);
      obstacles.push({ x: width + w, y: groundY - h, w, h, type });
    }
  }

  function update(dt) {
    // Increase difficulty
    speed += dt * 12; // gradual speed up
    spawnMinMs = Math.max(420, spawnMinMs - dt * 40);
    spawnMaxMs = Math.max(900, spawnMaxMs - dt * 40);

    // Animation and parallax drift
    animTime += dt * Math.min(2.2, 0.9 + speed / 600);
    parallax.far = (parallax.far + dt * speed * 0.05) % (width || 1);
    parallax.mid = (parallax.mid + dt * speed * 0.12) % (width || 1);
    parallax.near = (parallax.near + dt * speed * 0.22) % (width || 1);

    // Player physics
    player.vy += 2400 * dt; // gravity
    player.y += player.vy * dt;
    if (player.y >= groundY - player.h) {
      player.y = groundY - player.h;
      player.vy = 0;
      player.isOnGround = true;
    }

    // Obstacles
    obstacles.forEach((o) => { o.x -= speed * dt; });
    obstacles = obstacles.filter((o) => o.x + o.w > -8);

    // Spawn
    spawnTimer -= dt * 1000;
    if (spawnTimer <= 0) {
      spawnObstacle();
      spawnTimer = randRange(spawnMinMs, spawnMaxMs);
    }

    // Collision
    for (let o of obstacles) {
      if (rectsOverlap(player.x, player.y, player.w, player.h, o.x, o.y, o.w, o.h)) {
        endGame();
        break;
      }
    }

    // Score
    score += dt * 10; // 10 points per second
    if (score > hiScore) {
      hiScore = Math.floor(score);
      localStorage.setItem(RUNNER_HI_KEY, String(hiScore));
    }
    updateScoreUi();
  }

  function draw() {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { text, muted } = getCanvasColor();
    const theme = getTheme();

    // Clear and sky
    ctx.clearRect(0, 0, width, height);
    drawSky(ctx, theme);

    // Parallax Rwanda mountain ranges
    const farColor = theme === 'dark' ? 'rgba(148,163,184,0.20)' : 'rgba(30,41,59,0.08)';
    const midColor = theme === 'dark' ? 'rgba(100,116,139,0.26)' : 'rgba(30,41,59,0.12)';
    const nearColor = theme === 'dark' ? 'rgba(71,85,105,0.30)' : 'rgba(30,41,59,0.18)';
    drawMountainLayer(ctx, width, height, groundY - 80, 180, 36, parallax.far, farColor);
    drawMountainLayer(ctx, width, height, groundY - 56, 140, 52, parallax.mid, midColor);
    drawMountainLayer(ctx, width, height, groundY - 36, 110, 40, parallax.near, nearColor);

    // Ground line
    ctx.strokeStyle = muted;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, groundY + 0.5);
    ctx.lineTo(width, groundY + 0.5);
    ctx.stroke();

    // Player (stylized gorilla)
    drawGorilla(ctx, player.x, player.y, player.w, player.h, animTime, text, theme, player.isOnGround ? 0 : (groundY - (player.y + player.h)));

    // Obstacles (rocks and bamboo)
    for (let o of obstacles) {
      if (o.type === 'bamboo') drawBamboo(ctx, o.x, o.y, o.w, o.h, text, theme);
      else drawRock(ctx, o.x, o.y, o.w, o.h, text, theme);
    }
  }

  function endGame() {
    running = false;
    gameOver = true;
    show(restartBtn);
  }

  function loopStart() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }
  function loop(ts) {
    rafId = requestAnimationFrame(loop);
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000); // clamp to 50ms
    lastTs = ts;
    if (running) update(dt);
    draw();
  }

  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }
  function randRange(min, max) { return Math.random() * (max - min) + min; }

  function roundRect(ctx, x, y, w, h, r, fill) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    if (fill) ctx.fill(); else ctx.stroke();
  }

  function drawSky(ctx, theme) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    if (theme === 'dark') {
      grad.addColorStop(0, 'rgba(2,6,23,0.85)');
      grad.addColorStop(1, 'rgba(15,23,42,0.85)');
    } else {
      grad.addColorStop(0, 'rgba(190,227,248,0.65)');
      grad.addColorStop(1, 'rgba(240,249,255,0.65)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  function drawMountainLayer(ctx, w, h, baseY, spacing, peakH, offset, color) {
    const startX = -((offset % spacing) + spacing);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(startX, baseY);
    for (let x = startX; x <= w + spacing * 2; x += spacing) {
      const peakX = x + spacing * 0.5;
      ctx.lineTo(peakX, baseY - peakH);
      ctx.lineTo(x + spacing, baseY);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  }

  function drawShadow(ctx, x, y, w, groundDist, theme) {
    if (groundDist <= 0) return;
    const scale = Math.max(0.6, 1 - groundDist / 120);
    const shadowW = w * 1.2 * scale;
    const shadowH = 6 * scale;
    const cx = x + w * 0.5;
    ctx.save();
    ctx.fillStyle = theme === 'dark' ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(cx, groundY - 2, shadowW, shadowH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGorilla(ctx, x, y, w, h, t, color, theme, groundDist) {
    // subtle bob when running on ground
    const bob = (Math.sin(t * 12) * (player.isOnGround ? 1.4 : 0.6));
    const baseX = x;
    const baseY = y + bob;

    // Shadow while airborne
    drawShadow(ctx, x, y, w, groundDist, theme);

    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;

    // Body
    const bodyW = w * 0.72;
    const bodyH = h * 0.78;
    const bodyX = baseX + w * 0.18;
    const bodyY = baseY + h * 0.22;
    roundRect(ctx, bodyX, bodyY, bodyW, bodyH, 10, true);

    // Head
    const headR = Math.min(w, h) * 0.28;
    const headCx = baseX + w * 0.35;
    const headCy = baseY + h * 0.28;
    ctx.beginPath();
    ctx.arc(headCx, headCy, headR, 0, Math.PI * 2);
    ctx.fill();

    // Face mask subtle lighter/darker area
    ctx.fillStyle = theme === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    roundRect(ctx, headCx - headR * 0.6, headCy - headR * 0.35, headR * 1.2, headR * 0.9, 8, true);

    // Eye
    ctx.fillStyle = theme === 'dark' ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.arc(headCx + headR * 0.2, headCy - headR * 0.08, headR * 0.14, 0, Math.PI * 2);
    ctx.fill();

    // Arms swing
    const swing = Math.sin(t * 12) * (player.isOnGround ? 10 : 5);
    ctx.fillStyle = color;
    ctx.save();
    ctx.translate(bodyX + bodyW * 0.18, bodyY + bodyH * 0.45);
    ctx.rotate((-18 + swing) * Math.PI / 180);
    roundRect(ctx, -6, -6, 12, bodyH * 0.55, 6, true);
    ctx.restore();

    ctx.save();
    ctx.translate(bodyX + bodyW * 0.82, bodyY + bodyH * 0.45);
    ctx.rotate((18 - swing) * Math.PI / 180);
    roundRect(ctx, -6, -6, 12, bodyH * 0.55, 6, true);
    ctx.restore();

    // Legs simple
    const legLift = Math.abs(Math.sin(t * 12)) * (player.isOnGround ? 5 : 2);
    roundRect(ctx, bodyX + bodyW * 0.2, bodyY + bodyH - 2 - legLift, 10, h * 0.3, 5, true);
    roundRect(ctx, bodyX + bodyW * 0.62, bodyY + bodyH - 2 - (6 - legLift), 10, h * 0.3, 5, true);

    ctx.restore();
  }

  function drawRock(ctx, x, y, w, h, color, theme) {
    ctx.save();
    ctx.fillStyle = theme === 'dark' ? 'rgba(226,232,240,0.9)' : 'rgba(51,65,85,0.85)';
    const r = Math.min(6, w * 0.3, h * 0.5);
    roundRect(ctx, x, y, w, h, r, true);
    // facets
    ctx.fillStyle = theme === 'dark' ? 'rgba(148,163,184,0.6)' : 'rgba(100,116,139,0.4)';
    const fx = x + w * 0.15;
    const fy = y + h * 0.2;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + w * 0.35, fy + h * 0.1);
    ctx.lineTo(fx + w * 0.1, fy + h * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBamboo(ctx, x, y, w, h, color, theme) {
    ctx.save();
    // stalk
    ctx.fillStyle = theme === 'dark' ? 'rgba(34,197,94,0.85)' : 'rgba(16,185,129,0.85)';
    roundRect(ctx, x + w * 0.25, y, w * 0.5, h, 4, true);
    // nodes
    ctx.fillStyle = theme === 'dark' ? 'rgba(21,128,61,0.9)' : 'rgba(5,122,85,0.9)';
    for (let yy = y + 8; yy < y + h; yy += 14) {
      ctx.fillRect(x + w * 0.18, yy, w * 0.64, 3);
    }
    // leaves
    ctx.fillStyle = theme === 'dark' ? 'rgba(74,222,128,0.9)' : 'rgba(34,197,94,0.9)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5, y + h * 0.25);
    ctx.quadraticCurveTo(x + w * 1.3, y + h * 0.1, x + w * 0.9, y + h * 0.35);
    ctx.quadraticCurveTo(x + w * 0.95, y + h * 0.38, x + w * 0.5, y + h * 0.25);
    ctx.fill();
    ctx.restore();
  }

  function onKeyDown(e) {
    if (e.repeat) return;
    if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) {
      e.preventDefault();
      if (!running) startIfIdle();
      else jump();
    } else if (e.code === 'ArrowDown') {
      // quick drop
      if (!player.isOnGround) player.vy += 600;
    }
  }
  function onPointerDown() {
    if (!running) startIfIdle();
    else jump();
  }

  function onRestart() {
    resetGame();
  }

  if (canvas && runnerEl) {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    // Also react to theme changes for colors
    const observer = new MutationObserver(() => { /* redraw to reflect theme */ draw(); });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    document.addEventListener('keydown', onKeyDown);
    runnerEl.addEventListener('pointerdown', onPointerDown);
    restartBtn?.addEventListener('click', onRestart);

    hide(restartBtn);
    updateScoreUi();
    loopStart();
    // Pause when hidden to save CPU
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) running = false;
    });
  }

  // Set current year in footer
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  // Theme handling
  const getSystemPref = () => window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const getStored = () => localStorage.getItem('theme');
  const setTheme = (t) => root.setAttribute('data-theme', t);

  const initTheme = () => {
    const saved = getStored();
    const theme = saved || getSystemPref();
    setTheme(theme);
    updateIcon(theme);
  };

  const updateIcon = (theme) => {
    const iconSpan = themeToggle?.querySelector('.icon');
    if (!iconSpan) return;
    iconSpan.textContent = theme === 'dark' ? '☀️' : '🌙';
  };

  themeToggle?.addEventListener('click', () => {
    const current = root.getAttribute('data-theme') || 'light';
    const next = current === 'light' ? 'dark' : 'light';
    setTheme(next);
    localStorage.setItem('theme', next);
    updateIcon(next);
  });

  // React to system changes if user hasn't chosen
  window.matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', (e) => {
      const saved = getStored();
      if (!saved) {
        const next = e.matches ? 'dark' : 'light';
        setTheme(next);
        updateIcon(next);
      }
    });

  // Print as PDF
  printBtn?.addEventListener('click', () => {
    window.print();
  });

  // Detect and enable CV download if present
  (function initCvDownload() {
    if (!cvBtn) return;
    const url = cvBtn.getAttribute('href');
    if (!url) return;
    // Probe existence
    fetch(url, { method: 'HEAD' }).then((res) => {
      if (res.ok) {
        cvBtn.removeAttribute('hidden');
      }
    }).catch(() => {
      // ignore
    });
  })();

  initTheme();

  // --- Troubleshooting Hub Logic ---
  const STORAGE_KEY = 'm365_issues_v1';
  const ADMIN_PASS_KEY = 'm365_admin_pass_v1';
  const ADMIN_SESSION_KEY = 'm365_admin_session_v1';

  /** @typedef {{ id: string, title: string, category: string, description: string, steps: string[], tags: string[], refs?: { label: string, url: string }[] }} Issue */

  /** @returns {Issue[]} */
  const loadIssues = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    // Seed with defaults on first load
    const seeded = getSeedIssues();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  };

  /** @param {Issue[]} issues */
  const saveIssues = (issues) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(issues));
  };

  /** @returns {Issue[]} */
  function getSeedIssues() {
    return [
      {
        id: cryptoRandomId(),
        title: 'Outlook not syncing new emails',
        category: 'Outlook',
        description: 'User reports Outlook desktop not receiving new emails while OWA shows latest messages.',
        steps: [
          'Check service health for Exchange Online incidents.',
          'Verify Cached Exchange Mode is enabled and profile is online.',
          'Run: outlook.exe /safe and disable problematic add-ins.',
          'Repair mailbox profile: Control Panel → Mail → Profiles.',
          'Reset OST by closing Outlook and renaming .ost file.',
        ],
        tags: ['sync', 'cache', 'profile', 'ost'],
        refs: [
          { label: 'Microsoft Docs — Fix sync issues', url: 'https://learn.microsoft.com/outlook/troubleshoot' },
        ],
      },
      {
        id: cryptoRandomId(),
        title: 'Teams sign-in loop or white screen',
        category: 'Teams',
        description: 'Teams desktop app stuck on loading or keeps asking to sign in repeatedly.',
        steps: [
          'Check service health for Microsoft Teams.',
          'Clear Teams cache: %AppData%/Microsoft/Teams and relaunch.',
          'Ensure WebView2 is installed and up-to-date.',
          'Validate Entra ID device compliance and Conditional Access.',
          'Try web client to isolate device/app issue.',
        ],
        tags: ['signin', 'white-screen', 'cache', 'webview2', 'conditional-access'],
      },
      {
        id: cryptoRandomId(),
        title: 'OneDrive not syncing — status stuck',
        category: 'OneDrive',
        description: 'User has items pending sync with exclamation icon; changes not uploading.',
        steps: [
          'Check if Known Folder Move is enabled and healthy.',
          'Sign out and back in to OneDrive client.',
          'Reset OneDrive: onedrive.exe /reset, then start OneDrive.',
          'Exclude long path or invalid characters; ensure path < 400 chars.',
          'Review disk space and filesystem permissions.',
        ],
        tags: ['sync', 'kfm', 'reset', 'path-length'],
      },
      {
        id: cryptoRandomId(),
        title: 'SharePoint access denied for user',
        category: 'SharePoint',
        description: 'User cannot access SharePoint site despite being in group.',
        steps: [
          'Confirm site permissions and group membership are synced.',
          'Re-check Conditional Access policies and location/device filters.',
          'Review Entra ID sign-in logs for policy results.',
          'Test direct file URL vs. site URL.',
        ],
        tags: ['permissions', 'conditional-access', 'entra-id'],
      },
      {
        id: cryptoRandomId(),
        title: 'Exchange mailbox full: send/receive fails',
        category: 'Exchange',
        description: 'Mailbox has exceeded quota; sending and receiving blocked.',
        steps: [
          'Increase quota or move to higher license SKU.',
          'Enable archive mailbox and turn on auto-expanding archive.',
          'Create retention policy to move old items to archive.',
          'Instruct user to empty Deleted Items and Junk.',
        ],
        tags: ['quota', 'archive', 'retention'],
      },
      {
        id: cryptoRandomId(),
        title: 'License assignment blocked by conflicting services',
        category: 'Licensing',
        description: 'Assigning license fails due to service plan conflicts or org-wide limits.',
        steps: [
          'Check available licenses and service plans in M365 Admin Center.',
          'Disable conflicting service plans and re-assign.',
          'Use PowerShell to assign granular service plans.',
        ],
        tags: ['license', 'service-plan', 'conflict'],
      },
      {
        id: cryptoRandomId(),
        title: 'MFA prompts every sign-in (Entra ID)',
        category: 'Entra ID',
        description: 'User sees MFA at every login despite “remember” setting.',
        steps: [
          'Enforce device registration and compliant device requirement.',
          'Adjust sign-in frequency in Conditional Access -> Session.',
          'Verify token lifetimes and remember MFA settings.',
          'Check app-specific settings (e.g., legacy auth).',
        ],
        tags: ['mfa', 'conditional-access', 'token'],
      },
      {
        id: cryptoRandomId(),
        title: 'Suspicious inbox rules and forwarding',
        category: 'Security',
        description: 'Compromised mailbox with malicious rules forwarding mail.',
        steps: [
          'Block user sign-in and require password reset.',
          'Remove malicious forwarding/inbox rules.',
          'Review audit logs and sign-ins for IP anomalies.',
          'Enable security defaults or CA; enforce MFA.',
        ],
        tags: ['compromise', 'forwarding', 'rules', 'mfa'],
      },
    ];
  }

  function cryptoRandomId() {
    // Fallback if crypto not available
    if (window.crypto?.getRandomValues) {
      const buf = new Uint32Array(4);
      window.crypto.getRandomValues(buf);
      return Array.from(buf).map((n) => n.toString(16)).join('');
    }
    return Math.random().toString(16).slice(2) + Date.now().toString(16);
  }

  /** Rendering */
  let issues = loadIssues();
  let activeCategory = 'all';
  let query = '';
  let editingId = null;
  let isAdmin = Boolean(sessionStorage.getItem(ADMIN_SESSION_KEY));

  const normalize = (s) => (s || '').toLowerCase();

  function renderIssues() {
    if (!issueListEl) return;
    const q = normalize(query);
    const list = issues.filter((it) => {
      const inCategory = activeCategory === 'all' || it.category === activeCategory;
      if (!q) return inCategory;
      const hay = [
        it.title,
        it.category,
        it.description,
        ...(it.steps || []),
        ...(it.tags || []),
      ].join(' ').toLowerCase();
      return inCategory && hay.includes(q);
    });

    if (list.length === 0) {
      issueListEl.innerHTML = `<div class="empty-state">No issues found. Try different keywords or category.</div>`;
      return;
    }

    issueListEl.innerHTML = list.map(issueToHtml).join('');
    // Attach expand/copy listeners
    list.forEach((it) => attachIssueHandlers(it.id));
  }

  function issueToHtml(it) {
    const tags = (it.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');
    const refs = (it.refs || [])
      .map((r) => `<a href="${encodeURI(r.url)}" target="_blank" rel="noopener">${escapeHtml(r.label)}</a>`) 
      .join(' · ');
    const steps = (it.steps || [])
      .map((s, i) => `<li><span class="muted">${i + 1}.</span> ${escapeHtml(s)}</li>`) 
      .join('');

    return `
      <article class="issue-card" id="issue-${it.id}">
        <div class="issue-header">
          <div>
            <h3 class="issue-title">${escapeHtml(it.title)}</h3>
            <div class="issue-meta">${escapeHtml(it.category)}</div>
          </div>
          <div class="issue-actions">
            <button class="small-btn" data-action="toggle" data-id="${it.id}">Details</button>
            <button class="small-btn" data-action="edit" data-id="${it.id}">Edit</button>
            <button class="small-btn primary" data-action="copy" data-id="${it.id}">Copy steps</button>
          </div>
        </div>
        <div class="issue-body" hidden>
          <p>${escapeHtml(it.description)}</p>
          ${steps ? `<ol>${steps}</ol>` : ''}
          ${tags ? `<div class="issue-tags">${tags}</div>` : ''}
          ${refs ? `<p class="issue-refs">${refs}</p>` : ''}
        </div>
      </article>
    `;
  }

  function attachIssueHandlers(id) {
    const rootEl = document.getElementById(`issue-${id}`);
    if (!rootEl) return;
    const toggleBtn = rootEl.querySelector('[data-action="toggle"]');
    const copyBtn = rootEl.querySelector('[data-action="copy"]');
    const editBtn = rootEl.querySelector('[data-action="edit"]');
    const body = rootEl.querySelector('.issue-body');
    toggleBtn?.addEventListener('click', () => {
      if (!body) return;
      const isHidden = body.hasAttribute('hidden');
      if (isHidden) body.removeAttribute('hidden');
      else body.setAttribute('hidden', '');
    });
    copyBtn?.addEventListener('click', async () => {
      const issue = issues.find((x) => x.id === id);
      if (!issue) return;
      const text = formatIssueForCopy(issue);
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = 'Copied';
        setTimeout(() => (copyBtn.textContent = 'Copy steps'), 1200);
      } catch {}
    });
    editBtn?.addEventListener('click', () => {
      if (!isAdmin) return;
      openModalForEdit(id);
    });
  }

  function formatIssueForCopy(it) {
    const lines = [
      `Title: ${it.title}`,
      `Category: ${it.category}`,
      `Description: ${it.description}`,
      `Steps:`,
      ...(it.steps || []).map((s, i) => `${i + 1}. ${s}`),
      it.tags?.length ? `Tags: ${it.tags.join(', ')}` : '',
      it.refs?.length ? `Refs: ${it.refs.map((r) => `${r.label} <${r.url}>`).join(' | ')}` : '',
    ].filter(Boolean);
    return lines.join('\n');
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Bind controls
  searchInput?.addEventListener('input', (e) => {
    query = e.target.value;
    renderIssues();
  });

  filterChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      filterChips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      activeCategory = chip.dataset.category || 'all';
      renderIssues();
    });
  });

  // Initial render if section exists
  if (issueListEl) {
    renderIssues();
  }

  // Modal helpers
  function openModal() {
    if (!modal) return;
    modal.removeAttribute('hidden');
  }
  function closeModal() {
    if (!modal) return;
    modal.setAttribute('hidden', '');
    issueForm?.reset();
    editingId = null;
    deleteBtn?.setAttribute('hidden', '');
  }
  function openModalForAdd() {
    if (!modalTitle) return;
    modalTitle.textContent = 'Add issue';
    openModal();
  }
  function openModalForEdit(id) {
    if (!modalTitle || !issueForm) return;
    const it = issues.find((x) => x.id === id);
    if (!it) return;
    editingId = id;
    modalTitle.textContent = 'Edit issue';
    issueForm.elements['id'].value = it.id;
    issueForm.elements['title'].value = it.title;
    issueForm.elements['category'].value = it.category;
    issueForm.elements['description'].value = it.description || '';
    issueForm.elements['steps'].value = (it.steps || []).join('\n');
    issueForm.elements['tags'].value = (it.tags || []).join(', ');
    issueForm.elements['refs'].value = (it.refs || [])
      .map((r) => `${r.label}|${r.url}`)
      .join('\n');
    deleteBtn?.removeAttribute('hidden');
    openModal();
  }

  // Wire modal events
  addIssueBtn?.addEventListener('click', openModalForAdd);
  addIssueBtn?.addEventListener('click', () => { if (!isAdmin) return; });
  modalClose?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    const target = e.target;
    if (target?.dataset?.close === 'modal') closeModal();
  });

  issueForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const formData = new FormData(form);
    const id = (formData.get('id') || '').toString();
    const title = (formData.get('title') || '').toString().trim();
    const category = (formData.get('category') || '').toString();
    const description = (formData.get('description') || '').toString().trim();
    const steps = (formData.get('steps') || '').toString().split(/\r?\n/).map((s) => s.replace(/^\d+\.\s*/, '').trim()).filter(Boolean);
    const tags = (formData.get('tags') || '').toString().split(',').map((s) => s.trim()).filter(Boolean);
    const refs = (formData.get('refs') || '').toString().split(/\r?\n/).map((line) => {
      const [label, url] = line.split('|').map((s) => (s || '').trim());
      if (!label || !url) return null;
      return { label, url };
    }).filter(Boolean);

    if (!title) return;

    if (editingId && id === editingId) {
      // Update
      issues = issues.map((it) => it.id === id ? { ...it, title, category, description, steps, tags, refs } : it);
    } else {
      // Create
      const newIssue = { id: cryptoRandomId(), title, category, description, steps, tags, refs };
      issues = [newIssue, ...issues];
    }
    saveIssues(issues);
    renderIssues();
    closeModal();
  });

  deleteBtn?.addEventListener('click', () => {
    if (!editingId) return;
    issues = issues.filter((it) => it.id !== editingId);
    saveIssues(issues);
    renderIssues();
    closeModal();
  });

  // Import/Export (guarded by admin)
  exportBtn?.addEventListener('click', () => {
    if (!isAdmin) return;
    const blob = new Blob([JSON.stringify(issues, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'm365-issues.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  importBtn?.addEventListener('click', () => {
    if (!isAdmin) return;
    importFileInput?.click();
  });
  importFileInput?.addEventListener('change', () => {
    const file = importFileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (Array.isArray(parsed)) {
          // Ensure each has id
          const normalized = parsed.map((it) => ({
            id: it.id || cryptoRandomId(),
            title: String(it.title || 'Untitled'),
            category: String(it.category || 'Outlook'),
            description: String(it.description || ''),
            steps: Array.isArray(it.steps) ? it.steps.map(String) : [],
            tags: Array.isArray(it.tags) ? it.tags.map(String) : [],
            refs: Array.isArray(it.refs) ? it.refs.map((r) => ({ label: String(r.label || ''), url: String(r.url || '') })).filter((r) => r.label && r.url) : [],
          }));
          issues = normalized;
          saveIssues(issues);
          renderIssues();
        }
      } catch {}
      importFileInput.value = '';
    };
    reader.readAsText(file);
  });

  // --- Admin authentication & dashboard ---
  function getStoredAdminPass() {
    const existing = localStorage.getItem(ADMIN_PASS_KEY);
    if (existing) return existing;
    // Initialize default passcode if not set
    const defaultPass = 'admin123';
    localStorage.setItem(ADMIN_PASS_KEY, defaultPass);
    return defaultPass;
  }

  function setAdminActive(active) {
    isAdmin = active;
    if (active) sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
    else sessionStorage.removeItem(ADMIN_SESSION_KEY);
    // Toggle UI affordances
    if (active) document.body.classList.add('admin-active');
    else document.body.classList.remove('admin-active');
    // Re-render to ensure edit buttons handlers respect admin
    renderIssues();
  }

  // Initialize admin UI state on load
  if (isAdmin) {
    document.body.classList.add('admin-active');
  }

  function openAdminModal() {
    if (!adminModal) return;
    adminModal.removeAttribute('hidden');
    // Choose view
    if (isAdmin) {
      adminLoginView?.setAttribute('hidden', '');
      adminDashView?.removeAttribute('hidden');
    } else {
      adminDashView?.setAttribute('hidden', '');
      adminLoginView?.removeAttribute('hidden');
      adminPassInput?.focus();
    }
  }
  function closeAdminModal() {
    if (!adminModal) return;
    adminModal.setAttribute('hidden', '');
    adminLoginError?.setAttribute('hidden', '');
    adminPassMsg?.setAttribute('hidden', '');
    if (adminPassInput) adminPassInput.value = '';
    if (adminPassCurrent) adminPassCurrent.value = '';
    if (adminPassNew) adminPassNew.value = '';
    if (adminPassNew2) adminPassNew2.value = '';
  }

  adminBtn?.addEventListener('click', openAdminModal);
  adminModalClose?.addEventListener('click', closeAdminModal);
  adminModal?.addEventListener('click', (e) => {
    const target = e.target;
    if (target?.dataset?.close === 'admin-modal') closeAdminModal();
  });

  adminLoginBtn?.addEventListener('click', () => {
    const pass = adminPassInput?.value || '';
    const stored = getStoredAdminPass();
    if (pass && pass === stored) {
      setAdminActive(true);
      adminLoginError?.setAttribute('hidden', '');
      // Switch to dashboard view
      adminLoginView?.setAttribute('hidden', '');
      adminDashView?.removeAttribute('hidden');
    } else {
      adminLoginError?.removeAttribute('hidden');
    }
  });

  adminAddIssueBtn?.addEventListener('click', () => { if (isAdmin) openModalForAdd(); });
  adminImportBtn?.addEventListener('click', () => { if (isAdmin) importBtn?.click(); });
  adminExportBtn?.addEventListener('click', () => { if (isAdmin) exportBtn?.click(); });

  adminChangePassBtn?.addEventListener('click', () => {
    const curr = adminPassCurrent?.value || '';
    const next = adminPassNew?.value || '';
    const next2 = adminPassNew2?.value || '';
    const stored = getStoredAdminPass();
    if (!curr || !next || next !== next2 || curr !== stored) {
      adminPassMsg && (adminPassMsg.textContent = 'Failed to change passcode. Check inputs.');
      adminPassMsg?.removeAttribute('hidden');
      return;
    }
    localStorage.setItem(ADMIN_PASS_KEY, next);
    adminPassMsg && (adminPassMsg.textContent = 'Passcode updated.');
    adminPassMsg?.removeAttribute('hidden');
    // Clear inputs
    if (adminPassCurrent) adminPassCurrent.value = '';
    if (adminPassNew) adminPassNew.value = '';
    if (adminPassNew2) adminPassNew2.value = '';
  });

  adminLogoutBtn?.addEventListener('click', () => {
    setAdminActive(false);
    closeAdminModal();
  });

  // --- Scroll reveal animations ---
  (function initReveal() {
    const candidates = Array.from(document.querySelectorAll('.hero-text, .section h2, .card, .timeline-item, .issues-grid, .contact-card'));
    candidates.forEach((el) => el.classList.add('reveal'));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.classList.add('reveal-visible');
      });
    }, { threshold: 0.12 });
    candidates.forEach((el) => io.observe(el));
  })();

  // --- Certifications Carousel & Admin ---
  const CERTS_KEY = 'portfolio_certs_v1';
  const AI_PROVIDER_KEY = 'ai_provider_v1';
  const AI_OPENAI_KEY = 'ai_openai_key_v1';
  const AI_OPENAI_MODEL_KEY = 'ai_openai_model_v1';

  /** @typedef {{ id: string, title: string, issuer?: string, date?: string, description?: string, tags?: string[], link?: string, attachment?: { name: string, mime: string, dataUrl: string } }} Cert */

  // Elements
  const certsTrack = document.getElementById('certs-track');
  const certsPrevBtn = document.getElementById('certs-prev');
  const certsNextBtn = document.getElementById('certs-next');
  const addCertBtn = document.getElementById('btn-add-cert');
  const importCertsBtn = document.getElementById('btn-import-certs');
  const exportCertsBtn = document.getElementById('btn-export-certs');
  const importCertsFile = document.getElementById('import-certs-file');

  const certModal = document.getElementById('cert-modal');
  const certModalTitle = document.getElementById('cert-modal-title');
  const certModalClose = document.getElementById('cert-modal-close');
  const certForm = document.getElementById('cert-form');
  const certDeleteBtn = document.getElementById('btn-delete-cert');
  const aiSuggestBtn = document.getElementById('btn-ai-suggest-cert');

  // AI settings in Admin modal
  const aiProviderSel = document.getElementById('ai-provider');
  const aiOpenAiKeyInput = document.getElementById('ai-openai-key');
  const aiOpenAiModelInput = document.getElementById('ai-openai-model');
  const aiSettingsMsg = document.getElementById('ai-settings-msg');
  const aiSaveBtn = document.getElementById('ai-save-settings');
  const aiTestBtn = document.getElementById('ai-test-settings');

  /** @type {Cert[]} */
  let certs = [];
  let editingCertId = null;

  function loadCerts() {
    try {
      const raw = localStorage.getItem(CERTS_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    const seeded = getSeedCerts();
    localStorage.setItem(CERTS_KEY, JSON.stringify(seeded));
    return seeded;
  }

  function saveCerts(next) {
    localStorage.setItem(CERTS_KEY, JSON.stringify(next));
  }

  function getSeedCerts() {
    return [
      {
        id: cryptoRandomId(),
        title: 'Certificate of Recognition — Microsoft 365 Line of Business',
        issuer: 'Tek Experts Rwanda',
        date: '2024-01-01',
        tags: ['Microsoft 365'],
      },
      {
        id: cryptoRandomId(),
        title: 'Microsoft 365 Technical Concierge Product Training',
        issuer: 'Microsoft',
        date: '2023-01-01',
        tags: ['Microsoft 365', 'Training'],
      },
      {
        id: cryptoRandomId(),
        title: 'React JS Training',
        issuer: 'SolvIt Rwanda',
        date: '2022-01-01',
        tags: ['React', 'JavaScript'],
      },
      {
        id: cryptoRandomId(),
        title: 'Huawei Seeds for the Future — Cloud Computing, 5G, AI',
        issuer: 'Huawei',
        date: '2022-01-01',
        tags: ['Cloud', '5G', 'AI'],
      },
      {
        id: cryptoRandomId(),
        title: 'User Interface Design Workshop — Figma, Photoshop, Web Design',
        issuer: 'Workshop',
        date: '2022-01-01',
        tags: ['Figma', 'Photoshop', 'Web Design'],
      },
      {
        id: cryptoRandomId(),
        title: 'Product Development & Innovation',
        issuer: 'ACCES Rwanda',
        date: '2022-01-01',
        tags: ['Product', 'Innovation'],
      },
    ];
  }

  function renderCerts() {
    if (!certsTrack) return;
    if (!certs || certs.length === 0) {
      certsTrack.innerHTML = '<div class="empty-state">No certifications yet.</div>';
      return;
    }
    certsTrack.innerHTML = certs.map(certToHtml).join('');
    certs.forEach((c) => attachCertHandlers(c.id));
  }

  function certToHtml(c) {
    const tags = (c.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');
    const metaParts = [c.issuer || null, formatDate(c.date)].filter(Boolean).join(' · ');
    const hasImage = c.attachment && c.attachment.mime.startsWith('image/');
    const isPdf = c.attachment && c.attachment.mime === 'application/pdf';
    const attachHtml = c.attachment
      ? (hasImage
        ? `<img class="cert-thumb" src="${c.attachment.dataUrl}" alt="${escapeHtml(c.title)} thumbnail" />`
        : `<div class="cert-attachment">📄 <a class="cert-link" href="${c.attachment.dataUrl}" target="_blank" rel="noopener" download="${encodeURIComponent(c.attachment.name)}">View PDF</a></div>`)
      : '';
    const linkHtml = c.link ? `<a class="cert-link" href="${encodeURI(c.link)}" target="_blank" rel="noopener">Open link</a>` : '';
    return `
      <article class="cert-card" id="cert-${c.id}">
        <div>
          <h3 class="cert-title">${escapeHtml(c.title)}</h3>
          <div class="cert-meta">${escapeHtml(metaParts)}</div>
        </div>
        ${c.description ? `<div class="cert-body">${escapeHtml(c.description)}</div>` : ''}
        ${tags ? `<div class="cert-tags">${tags}</div>` : ''}
        ${attachHtml}
        <div class="cert-actions">
          ${linkHtml}
          <button class="small-btn" data-action="edit" data-id="${c.id}">Edit</button>
        </div>
      </article>
    `;
  }

  function attachCertHandlers(id) {
    const rootEl = document.getElementById(`cert-${id}`);
    if (!rootEl) return;
    const editBtn = rootEl.querySelector('[data-action="edit"]');
    editBtn?.addEventListener('click', () => {
      if (!isAdmin) return;
      openCertModalForEdit(id);
    });
  }

  function openCertModal() {
    certModal?.removeAttribute('hidden');
  }
  function closeCertModal() {
    certModal?.setAttribute('hidden', '');
    certForm?.reset();
    editingCertId = null;
    certDeleteBtn?.setAttribute('hidden', '');
  }
  function openCertModalForAdd() {
    if (!certModalTitle) return;
    certModalTitle.textContent = 'Add certificate';
    openCertModal();
  }
  function openCertModalForEdit(id) {
    if (!certModalTitle || !certForm) return;
    const c = certs.find((x) => x.id === id);
    if (!c) return;
    editingCertId = id;
    certModalTitle.textContent = 'Edit certificate';
    certForm.elements['id'].value = c.id;
    certForm.elements['title'].value = c.title || '';
    certForm.elements['issuer'].value = c.issuer || '';
    certForm.elements['date'].value = c.date || '';
    certForm.elements['description'].value = c.description || '';
    certForm.elements['tags'].value = (c.tags || []).join(', ');
    certForm.elements['link'].value = c.link || '';
    certDeleteBtn?.removeAttribute('hidden');
    openCertModal();
  }

  function onCertFormSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const data = new FormData(form);
    const id = (data.get('id') || '').toString();
    const title = (data.get('title') || '').toString().trim();
    const issuer = (data.get('issuer') || '').toString().trim();
    const date = (data.get('date') || '').toString();
    const description = (data.get('description') || '').toString().trim();
    const tags = (data.get('tags') || '').toString().split(',').map((s) => s.trim()).filter(Boolean);
    const link = (data.get('link') || '').toString().trim();
    /** @type {File|null} */
    const file = form.elements['file']?.files?.[0] || null;
    if (!title) return;

    const current = editingCertId && id === editingCertId ? certs.find((x) => x.id === id) : null;
    const persist = (attachment) => {
      if (editingCertId && id === editingCertId) {
        certs = certs.map((c) => c.id === id ? { ...c, title, issuer, date, description, tags, link, attachment: attachment ?? c.attachment } : c);
      } else {
        const next = { id: cryptoRandomId(), title, issuer, date, description, tags, link };
        if (attachment) next.attachment = attachment;
        certs = [next, ...certs];
      }
      saveCerts(certs);
      renderCerts();
      closeCertModal();
    };

    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result?.toString() || '';
        const attachment = { name: file.name, mime: file.type || 'application/octet-stream', dataUrl };
        persist(attachment);
      };
      reader.readAsDataURL(file);
    } else {
      // Keep existing attachment if editing, otherwise none
      persist(null);
    }
  }

  function onCertDelete() {
    if (!editingCertId) return;
    certs = certs.filter((c) => c.id !== editingCertId);
    saveCerts(certs);
    renderCerts();
    closeCertModal();
  }

  function onCertsPrev() {
    if (!certsTrack) return;
    certsTrack.scrollBy({ left: -certsTrack.clientWidth, behavior: 'smooth' });
  }
  function onCertsNext() {
    if (!certsTrack) return;
    certsTrack.scrollBy({ left: certsTrack.clientWidth, behavior: 'smooth' });
  }

  function onCertsKey(e) {
    if (!certsTrack) return;
    if (e.key === 'ArrowRight') onCertsNext();
    else if (e.key === 'ArrowLeft') onCertsPrev();
  }

  // Import/Export
  function exportCerts() {
    if (!isAdmin) return;
    const blob = new Blob([JSON.stringify(certs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'certifications.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function importCertsClick() { if (isAdmin) importCertsFile?.click(); }
  function importCertsChanged() {
    const file = importCertsFile?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (Array.isArray(parsed)) {
          const normalized = parsed.map((c) => ({
            id: c.id || cryptoRandomId(),
            title: String(c.title || 'Untitled'),
            issuer: c.issuer ? String(c.issuer) : undefined,
            date: c.date ? String(c.date) : undefined,
            description: c.description ? String(c.description) : undefined,
            tags: Array.isArray(c.tags) ? c.tags.map(String) : [],
            link: c.link ? String(c.link) : undefined,
            attachment: c.attachment && c.attachment.dataUrl ? {
              name: String(c.attachment.name || 'attachment'),
              mime: String(c.attachment.mime || 'application/octet-stream'),
              dataUrl: String(c.attachment.dataUrl)
            } : undefined,
          }));
          certs = normalized;
          saveCerts(certs);
          renderCerts();
        }
      } catch {}
      if (importCertsFile) importCertsFile.value = '';
    };
    reader.readAsText(file);
  }

  // AI settings helpers
  function loadAiSettingsIntoUi() {
    if (!aiProviderSel) return;
    aiProviderSel.value = localStorage.getItem(AI_PROVIDER_KEY) || 'none';
    if (aiOpenAiKeyInput) aiOpenAiKeyInput.value = localStorage.getItem(AI_OPENAI_KEY) || '';
    if (aiOpenAiModelInput) aiOpenAiModelInput.value = localStorage.getItem(AI_OPENAI_MODEL_KEY) || 'gpt-4o-mini';
  }
  function saveAiSettings() {
    if (!aiProviderSel) return;
    localStorage.setItem(AI_PROVIDER_KEY, aiProviderSel.value || 'none');
    if (aiOpenAiKeyInput) localStorage.setItem(AI_OPENAI_KEY, aiOpenAiKeyInput.value || '');
    if (aiOpenAiModelInput) localStorage.setItem(AI_OPENAI_MODEL_KEY, aiOpenAiModelInput.value || 'gpt-4o-mini');
    if (aiSettingsMsg) { aiSettingsMsg.textContent = 'AI settings saved.'; aiSettingsMsg.removeAttribute('hidden'); setTimeout(() => aiSettingsMsg.setAttribute('hidden', ''), 1500); }
  }
  async function testAiSettings() {
    if (!aiProviderSel) return;
    const provider = aiProviderSel.value || 'none';
    if (provider !== 'openai') { if (aiSettingsMsg) { aiSettingsMsg.textContent = 'No provider configured.'; aiSettingsMsg.removeAttribute('hidden'); } return; }
    const key = aiOpenAiKeyInput?.value || '';
    const model = aiOpenAiModelInput?.value || 'gpt-4o-mini';
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${key}`,
        },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with: OK' }], max_tokens: 3, temperature: 0 }),
      });
      if (res.ok) {
        if (aiSettingsMsg) { aiSettingsMsg.textContent = 'AI test succeeded.'; aiSettingsMsg.removeAttribute('hidden'); setTimeout(() => aiSettingsMsg.setAttribute('hidden', ''), 1500); }
      } else {
        if (aiSettingsMsg) { aiSettingsMsg.textContent = 'AI test failed.'; aiSettingsMsg.removeAttribute('hidden'); }
      }
    } catch {
      if (aiSettingsMsg) { aiSettingsMsg.textContent = 'AI test failed (network).'; aiSettingsMsg.removeAttribute('hidden'); }
    }
  }

  async function aiSuggestForCert() {
    const provider = (aiProviderSel?.value || localStorage.getItem(AI_PROVIDER_KEY) || 'none');
    if (provider !== 'openai') return;
    const key = aiOpenAiKeyInput?.value || localStorage.getItem(AI_OPENAI_KEY) || '';
    const model = aiOpenAiModelInput?.value || localStorage.getItem(AI_OPENAI_MODEL_KEY) || 'gpt-4o-mini';
    if (!key) return;
    if (!certForm) return;
    const title = certForm.elements['title']?.value || '';
    const issuer = certForm.elements['issuer']?.value || '';
    const description = certForm.elements['description']?.value || '';
    const prompt = `Given a certification entry with title "${title}" and issuer "${issuer}", write a concise 1-2 sentence summary and propose up to 5 short, lowercase tags. Return JSON with keys: description, tags (array).`;
    try {
      aiSuggestBtn && (aiSuggestBtn.textContent = 'AI…');
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.2 }),
      });
      const json = await res.json();
      const content = json.choices?.[0]?.message?.content || '';
      let parsed = null;
      try { parsed = JSON.parse(content); } catch {}
      if (parsed && typeof parsed === 'object') {
        if (parsed.description && !description) certForm.elements['description'].value = parsed.description;
        if (Array.isArray(parsed.tags)) certForm.elements['tags'].value = parsed.tags.join(', ');
      }
    } catch {}
    finally {
      aiSuggestBtn && (aiSuggestBtn.textContent = 'AI suggest');
    }
  }

  function formatDate(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    } catch { return iso; }
  }

  // Wire cert UI if present
  if (certsTrack) {
    certs = loadCerts();
    renderCerts();
    certsTrack.addEventListener('keydown', onCertsKey);
  }
  certsPrevBtn?.addEventListener('click', onCertsPrev);
  certsNextBtn?.addEventListener('click', onCertsNext);
  addCertBtn?.addEventListener('click', () => { if (isAdmin) openCertModalForAdd(); });
  exportCertsBtn?.addEventListener('click', exportCerts);
  importCertsBtn?.addEventListener('click', importCertsClick);
  importCertsFile?.addEventListener('change', importCertsChanged);

  certModalClose?.addEventListener('click', closeCertModal);
  certModal?.addEventListener('click', (e) => {
    const target = e.target; if (target?.dataset?.close === 'cert-modal') closeCertModal();
  });
  certForm?.addEventListener('submit', onCertFormSubmit);
  certDeleteBtn?.addEventListener('click', onCertDelete);
  aiSuggestBtn?.addEventListener('click', aiSuggestForCert);

  // Load AI settings into Admin modal when opened
  if (adminBtn) {
    adminBtn.addEventListener('click', () => {
      // Delay to allow modal to mount
      setTimeout(loadAiSettingsIntoUi, 0);
    });
  }
  aiSaveBtn?.addEventListener('click', saveAiSettings);
  aiTestBtn?.addEventListener('click', testAiSettings);
})();
