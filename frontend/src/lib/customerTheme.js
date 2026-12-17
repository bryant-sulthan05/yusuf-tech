import { createTheme } from '@mui/material/styles';

// Warna yang dipakai halaman publik (CustomerPortal & Pembayaran)
export const colors = {
  navy: '#101510',
  indigo50: '#f5f8f2',
  indigo100: '#e8f0e2',
  indigo400: '#a5d83a',
  indigo500: '#8bc900',
  indigo600: '#76b900',
  indigo700: '#5f9400',
  indigo800: '#487000',
  orange: '#ff6a00',
  emerald300: '#a5d83a',
  slate50: '#f5f7f2',
  slate100: '#eaf0e5',
  slate200: '#d6dfd1',
  slate300: '#b3c0ad',
  slate400: '#84927d',
  slate500: '#626d5d',
  slate600: '#3b4638',
  slate900: '#101510',
};

// Tema terang khusus halaman publik, terpisah dari tema admin (yang bisa dark mode)
export const customerTheme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: colors.indigo600, dark: colors.indigo700, contrastText: '#fffaf1' },
    secondary: { main: colors.orange, dark: '#d95700', contrastText: colors.navy },
    success: { main: '#2e7d32', dark: '#1b5e20' },
    text: { primary: colors.slate900, secondary: colors.slate600 },
    divider: colors.slate200,
    background: { default: colors.slate50, paper: '#ffffff' },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: 'Inter, system-ui, sans-serif',
    button: { textTransform: 'none', fontWeight: 600 },
  },
});
