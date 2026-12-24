// Follows the system dark/light setting. Kept in a file because the site's CSP blocks inline scripts.
(function() {
  try {
    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    function updateTheme(e) {
      if (e.matches) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
    updateTheme(darkQuery);
    if (typeof darkQuery.addEventListener === 'function') {
      darkQuery.addEventListener('change', updateTheme);
    } else if (typeof darkQuery.addListener === 'function') {
      darkQuery.addListener(updateTheme);
    }
  } catch (err) {
    console.error('Failed to set theme:', err);
  }
})();
