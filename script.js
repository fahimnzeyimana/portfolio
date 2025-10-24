(function () {
  const root = document.documentElement;
  const themeToggle = document.getElementById('theme-toggle');
  const printBtn = document.getElementById('btn-print');
  const yearEl = document.getElementById('year');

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

  initTheme();
})();
