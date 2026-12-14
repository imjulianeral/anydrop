(function initializeTheme() {
  let stored;
  try {
    stored =
      localStorage.getItem("phemera.theme") ??
      localStorage.getItem("anyshare.theme");
  } catch {
    stored = null;
  }
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark =
    stored === "dark" ||
    ((stored === null || stored === "system") && prefersDark);
  document.documentElement.classList.toggle("dark", dark);
})();
