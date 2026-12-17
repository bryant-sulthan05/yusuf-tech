import { createTheme } from '@mui/material/styles';

// Palet asli desain (sebelumnya CSS variable di index.css), sekarang jadi theme MUI.
const BASE = {
  light: {
    bg: '#f2f1ed', sf: '#f8f7f4', tx: '#30302d', mu: '#85837c', bd: '#e6e4de', hd: '#eeece7', l2: '#a1a1aa', ac: '#18181b',
    tones: {
      green: { bg: '#dcfce7', tx: '#166534' }, yellow: { bg: '#fef3c7', tx: '#92400e' },
      red: { bg: '#fee2e2', tx: '#991b1b' }, blue: { bg: '#dbeafe', tx: '#1e40af' },
    },
  },
  dark: {
    bg: '#0b0b0c', sf: '#161618', tx: '#f4f4f5', mu: '#a1a1aa', bd: '#2a2a2e', hd: '#1d1d20', l2: '#71717a', ac: '#f4f4f5',
    tones: {
      green: { bg: '#14301f', tx: '#86efac' }, yellow: { bg: '#3a2e0e', tx: '#fcd34d' },
      red: { bg: '#3b1414', tx: '#fca5a5' }, blue: { bg: '#14264a', tx: '#93c5fd' },
    },
  },
};

export const isHex = (s) => /^#[0-9a-f]{6}$/i.test(s || '');

// Teks tombol otomatis kontras terhadap warna utama
export function contrastText(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#18181b' : '#ffffff';
}

const TONE_BY_SEVERITY = { error: 'red', success: 'green', info: 'blue', warning: 'yellow' };

export function buildTheme(mode, accent) {
  const c = BASE[mode];
  const main = isHex(accent) ? accent : c.ac;
  return createTheme({
    palette: {
      mode,
      primary: { main, contrastText: contrastText(main) },
      error: { main: c.tones.red.tx },
      background: { default: c.bg, paper: c.sf },
      text: { primary: c.tx, secondary: c.mu },
      divider: c.bd,
      hd: c.hd,
      line2: c.l2,
      tones: c.tones,
    },
    shape: { borderRadius: 8 },
    typography: {
      fontFamily: 'Inter, system-ui, sans-serif',
      body1: { fontSize: '0.875rem' },
      body2: { fontSize: '0.8125rem' },
      button: { textTransform: 'none', fontWeight: 600 },
    },
    components: {
      MuiCssBaseline: { styleOverrides: { html: { colorScheme: mode }, 'html, body, #root': { minHeight: '100%' } } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 8 },
          sizeMedium: { padding: '10px 16px', fontSize: 14 },
          sizeSmall: { padding: '6px 12px', fontSize: 13 },
          outlined: ({ theme }) => ({
            borderColor: theme.palette.divider, color: theme.palette.text.primary, backgroundColor: theme.palette.background.paper,
            '&:hover': { backgroundColor: theme.palette.hd, borderColor: theme.palette.divider },
          }),
          text: ({ theme }) => ({ color: theme.palette.text.primary, '&:hover': { backgroundColor: theme.palette.hd } }),
        },
      },
      MuiTextField: { defaultProps: { fullWidth: true, size: 'small' } },
      MuiOutlinedInput: {
        styleOverrides: {
          root: ({ theme }) => ({ borderRadius: 8, backgroundColor: theme.palette.background.paper, fontSize: 14 }),
          notchedOutline: ({ theme }) => ({ borderColor: theme.palette.divider }),
        },
      },
      MuiInputLabel: { styleOverrides: { root: { fontSize: 14 } } },
      MuiAlert: {
        styleOverrides: {
          root: ({ ownerState, theme }) => {
            const t = theme.palette.tones[TONE_BY_SEVERITY[ownerState.severity]] || theme.palette.tones.blue;
            return {
              backgroundColor: t.bg, color: t.tx, borderRadius: 8, fontSize: 13, padding: '6px 12px',
              '& .MuiAlert-icon': { color: t.tx, fontSize: 18, padding: '7px 0' },
              '& .MuiAlert-message': { padding: '8px 0' },
              '& .MuiAlert-action': { color: t.tx, padding: '2px 0 0 12px' },
            };
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          outlined: ({ theme }) => ({ borderColor: theme.palette.divider, '&:hover': { backgroundColor: theme.palette.hd } }),
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: ({ theme }) => ({ fontSize: 13, padding: '12px', borderBottom: `1px solid ${theme.palette.divider}` }),
          head: ({ theme }) => ({
            backgroundColor: theme.palette.hd, color: theme.palette.text.secondary, fontSize: 12, fontWeight: 500, padding: '10px 12px', borderBottom: 'none',
            '&:first-of-type': { borderTopLeftRadius: 6, borderBottomLeftRadius: 6 },
            '&:last-of-type': { borderTopRightRadius: 6, borderBottomRightRadius: 6 },
          }),
        },
      },
      MuiTableRow: { styleOverrides: { root: { '&:last-child td': { borderBottom: 0 } } } },
      MuiTabs: {
        styleOverrides: {
          root: ({ theme }) => ({ minHeight: 40, borderBottom: `1px solid ${theme.palette.divider}` }),
          indicator: ({ theme }) => ({ backgroundColor: theme.palette.text.primary }),
        },
      },
      MuiTab: {
        styleOverrides: {
          root: ({ theme }) => ({
            minHeight: 40, minWidth: 0, padding: '8px 0', marginRight: 24, fontSize: 14, fontWeight: 500, color: theme.palette.text.secondary,
            '&.Mui-selected': { color: theme.palette.text.primary },
          }),
        },
      },
      MuiDialog: { styleOverrides: { paper: ({ theme }) => ({ borderRadius: 16, border: `1px solid ${theme.palette.divider}` }) } },
      MuiToggleButton: {
        styleOverrides: {
          root: ({ theme }) => ({
            fontSize: 12, textTransform: 'none', gap: 6, padding: '6px 8px', color: theme.palette.text.primary, borderColor: theme.palette.divider,
            '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: theme.palette.primary.main, color: theme.palette.primary.contrastText },
          }),
        },
      },
      MuiLinearProgress: { styleOverrides: { root: ({ theme }) => ({ backgroundColor: theme.palette.hd, borderRadius: 999 }) } },
    },
  });
}
