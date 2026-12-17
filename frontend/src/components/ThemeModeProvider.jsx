import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { buildTheme, isHex } from '../theme';

const Ctx = createContext(null);
export const useThemeMode = () => useContext(Ctx);

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* abaikan */ } };

// Mode terang/gelap + warna utama (accent) dari Pengaturan, disimpan di localStorage
export function ThemeModeProvider({ children }) {
  const [dark, setDarkState] = useState(() => {
    const s = read('yt_theme');
    return s ? s === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const [accent, setAccentState] = useState(() => (isHex(read('yt_accent')) ? read('yt_accent') : null));

  const setDark = useCallback((v) => { setDarkState(v); write('yt_theme', v ? 'dark' : 'light'); }, []);
  const setAccent = useCallback((hex) => {
    if (isHex(hex)) { write('yt_accent', hex); setAccentState(hex); } else setAccentState(null);
  }, []);

  const theme = useMemo(() => buildTheme(dark ? 'dark' : 'light', accent), [dark, accent]);
  const value = useMemo(() => ({ dark, setDark, accent, setAccent }), [dark, setDark, accent, setAccent]);

  return (
    <Ctx.Provider value={value}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </Ctx.Provider>
  );
}
