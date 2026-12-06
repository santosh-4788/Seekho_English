// Apply the saved theme before first paint to avoid a flash. An external file (not inline) so the
// Content-Security-Policy can forbid inline scripts.
try {
  var t = localStorage.getItem('seekho-theme') || 'System'
  if (t === 'Dark' || (t === 'System' && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark')
} catch (e) {}
