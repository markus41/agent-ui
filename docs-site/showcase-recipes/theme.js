try {
  const saved = localStorage.getItem('aui-docs-theme');
  if (saved === 'light' || saved === 'dark' || saved === 'truedark') {
    document.documentElement.dataset.theme = saved;
  }
} catch {
  // The system theme works when storage is unavailable.
}
