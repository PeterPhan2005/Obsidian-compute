(() => {
  try {
    if (window.localStorage.getItem("obsidian-theme") === "light") {
      document.documentElement.dataset.theme = "light";
      document.querySelector('meta[name="color-scheme"]').content = "light";
      document.querySelector('meta[name="theme-color"]').content = "#f6f6f7";
    }
  } catch {
    // Storage can be unavailable even when the page itself can be rendered.
  }
})();
