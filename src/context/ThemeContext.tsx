import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'dark' | 'light';
export type LookMode = 'modern' | 'classic';

interface ThemeContextType {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  isDark: boolean;
  look: LookMode;
  toggleLook: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = 'geochem_theme_preference';
const LOOK_STORAGE_KEY = 'geochem_look_preference';

const readLook = (): LookMode => {
  try {
    if (localStorage.getItem(LOOK_STORAGE_KEY) === 'classic') return 'classic';
  } catch {
    // Ignore localStorage errors
  }
  return 'modern';
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    // Check saved preference first
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        return saved;
      }
    } catch {
      // Ignore localStorage errors
    }

    // Default to dark theme for geochem / laboratory visual ergonomics
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
      root.style.colorScheme = 'light';
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    // Paper is white: print a dark-theme page in the light palette, then switch back.
    if (theme !== 'dark') return;
    const swap = (to: 'light' | 'dark') => () => {
      root.classList.remove(to === 'light' ? 'dark' : 'light');
      root.classList.add(to);
      root.style.colorScheme = to;
    };
    const toLight = swap('light'), toDark = swap('dark');
    window.addEventListener('beforeprint', toLight);
    window.addEventListener('afterprint', toDark);
    return () => { window.removeEventListener('beforeprint', toLight); window.removeEventListener('afterprint', toDark); };
  }, [theme]);

  // Visual style: the modern (Apple-inspired) skin in apple.css applies under html.apple.
  const [look, setLook] = useState<LookMode>(readLook);
  // Keep the mobile browser chrome in step with the header of the active look.
  useEffect(() => {
    const color = look === 'modern'
      ? (theme === 'dark' ? '#1c1c1e' : '#ffffff')
      : (theme === 'dark' ? '#1c1917' : '#fafaf9');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }, [theme, look]);
  useEffect(() => {
    document.documentElement.classList.toggle('apple', look === 'modern');
    try {
      localStorage.setItem(LOOK_STORAGE_KEY, look);
    } catch {
      // Ignore storage errors
    }
  }, [look]);
  const toggleLook = () => setLook((prev) => (prev === 'modern' ? 'classic' : 'modern'));

  const toggleTheme = () => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const setTheme = (newTheme: ThemeMode) => {
    setThemeState(newTheme);
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        isDark: theme === 'dark',
        look,
        toggleLook,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
