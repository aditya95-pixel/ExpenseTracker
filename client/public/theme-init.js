// Applies the saved (or OS) colour theme before first paint so there is no light/dark flash.
// This is an external, render-blocking script on purpose: the production server sends a strict
// Content-Security-Policy (script-src 'self') that forbids inline scripts.
try {
  var saved = localStorage.getItem('theme');
  var dark = saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.classList.toggle('dark', dark);
} catch (e) {}
