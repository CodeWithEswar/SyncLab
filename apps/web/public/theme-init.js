// Resolve the saved preference before the app stylesheet and React load.
(() => {
  let mode;
  try {
    mode = localStorage.getItem('synclab-theme');
  } catch {
    // Storage is optional. Keep the same fallback as ThemeProvider.
    mode = 'dark';
  }
  const light =
    mode === 'light' ||
    (mode === 'system' && window.matchMedia?.('(prefers-color-scheme: light)').matches);
  const root = document.documentElement;
  root.dataset.theme = light ? 'light' : 'dark';
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload')
    root.dataset.reload = 'true';
  // This fallback still works if the module entry itself cannot be fetched.
  document.addEventListener('DOMContentLoaded', () => {
    const stage = document.getElementById('sl-stage');
    if (!stage) return;
    if (root.dataset.reload) stage.textContent = 'Restoring SyncLab…';
    const timeout = window.setTimeout(() => {
      if (stage.isConnected) {
        const fallback = document.getElementById('startup-recovery');
        if (fallback) stage.closest('.sl-boot')?.replaceWith(fallback);
      }
    }, 20000);
    const observer = new MutationObserver(() => {
      if (!stage.isConnected) {
        clearTimeout(timeout);
        observer.disconnect();
      }
    });
    observer.observe(document.getElementById('root'), { childList: true });
  });
  root.style.colorScheme = root.dataset.theme;
})();
