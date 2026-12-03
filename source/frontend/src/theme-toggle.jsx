import { useEffect, useRef, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const root = document.documentElement;
  const [isLight, setIsLight] = useState(() => root.dataset.theme === "light");
  const transitionTimer = useRef();

  useEffect(() => () => {
    window.clearTimeout(transitionTimer.current);
    delete root.dataset.themeTransition;
  }, [root]);

  function toggleTheme() {
    const nextTheme = isLight ? "dark" : "light";
    window.clearTimeout(transitionTimer.current);
    root.dataset.themeTransition = "active";
    root.dataset.theme = nextTheme;
    document.querySelector('meta[name="color-scheme"]').content = nextTheme;
    document.querySelector('meta[name="theme-color"]').content = isLight
      ? "#09090b"
      : "#f6f6f7";
    transitionTimer.current = window.setTimeout(() => {
      delete root.dataset.themeTransition;
    }, 300);
    setIsLight(!isLight);
    try {
      window.localStorage.setItem("obsidian-theme", nextTheme);
    } catch {
      // Keep the selected theme for this visit even without storage.
    }
  }

  return (
    <button
      type="button"
      className="icon-button theme-toggle"
      aria-label="Light mode"
      aria-pressed={isLight}
      title={isLight ? "Switch to dark mode" : "Switch to light mode"}
      onClick={toggleTheme}
    >
      {isLight ? <Moon size={17} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
    </button>
  );
}
