import { useState } from 'react';
import {
  Alert as MuiAlert, Box, Button, Chip, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton, Paper,
  Tab, Table as MuiTable, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs as MuiTabs, Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined';
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbOutlined';

export function Card({ title, action, children, sx }) {
  return (
    <Paper component="section" variant="outlined" sx={[{ borderRadius: 1.5, p: { xs: 2, sm: '18px' } }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {(title || action) && (
        <Box sx={{ mb: 1.75, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          {title && <Typography component="h3" sx={{ fontSize: 15, fontWeight: 600 }}>{title}</Typography>}
          {action}
        </Box>
      )}
      {children}
    </Paper>
  );
}

export function Badge({ tone = 'gray', children }) {
  return (
    <Chip
      size="small"
      label={children}
      sx={(t) => {
        const c = tone === 'gray' ? { bg: t.palette.hd, tx: t.palette.text.secondary } : t.palette.tones[tone];
        return { bgcolor: c.bg, color: c.tx, height: 22, fontSize: 12, fontWeight: 500 };
      }}
    />
  );
}

const SEVERITY = { red: 'error', green: 'success', blue: 'info', yellow: 'warning' };
export function Alert({ tone = 'blue', children, sx }) {
  return <MuiAlert severity={SEVERITY[tone]} role={tone === 'red' ? 'alert' : 'status'} sx={sx}>{children}</MuiAlert>;
}

export function Modal({ open, onClose, title, children }) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" aria-label={title}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 18, fontWeight: 600, pb: 1 }}>
        {title}
        <IconButton aria-label="Tutup" onClick={onClose} size="small" sx={{ color: 'text.secondary' }}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent sx={{ pt: '8px !important' }}>{children}</DialogContent>
    </Dialog>
  );
}

export const Spinner = ({ label = 'Memuat data...' }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, py: 6, fontSize: 14, color: 'text.secondary' }}>
    <CircularProgress size={16} color="inherit" />{label}
  </Box>
);

export const EmptyState = ({ text }) => (
  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, py: 5, fontSize: 14, color: 'text.secondary' }}>
    <InboxOutlinedIcon />{text}
  </Box>
);

export const ErrorState = ({ message, onRetry }) => (
  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, py: 5, textAlign: 'center', fontSize: 14 }}>
    <WarningAmberIcon color="error" />
    <Typography color="text.secondary" sx={{ maxWidth: 384 }}>{message}</Typography>
    {onRetry && <Button variant="outlined" size="small" onClick={onRetry}>Coba lagi</Button>}
  </Box>
);

// Tampilkan Spinner / Error / konten sesuai status useAsync
export function AsyncView({ state, children }) {
  if (state.loading && !state.data) return <Spinner />;
  if (state.error && !state.data) return <ErrorState message={state.error} onRetry={state.reload} />;
  return children(state.data);
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <MuiTabs value={value} onChange={(_, v) => onChange(v)} variant="scrollable" scrollButtons={false} sx={{ mb: 2 }}>
      {tabs.map(([k, label]) => <Tab key={k} value={k} label={label} />)}
    </MuiTabs>
  );
}

// Isi baris pakai <TableRow> dan <TableCell> dari @mui/material
export function Table({ heads, children }) {
  return (
    <TableContainer>
      <MuiTable sx={{ minWidth: 560 }}>
        <TableHead><TableRow>{heads.map((h) => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
        <TableBody>{children}</TableBody>
      </MuiTable>
    </TableContainer>
  );
}

export function Page({ title, sub, action, children }) {
  return (
    <Box>
      <Box sx={{ mb: 2.5, display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: 24, sm: 28 }, fontWeight: 700, lineHeight: 1.2 }}>{title}</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>{sub}</Typography>
        </Box>
        {action}
      </Box>
      {children}
    </Box>
  );
}

// Panduan singkat untuk pelaku UMKM; bisa ditutup dan diingat per halaman
export function Guide({ id, children }) {
  const key = `yt_guide_${id}`;
  const [show, setShow] = useState(() => localStorage.getItem(key) !== 'off');
  if (!show) return null;
  return (
    <Paper variant="outlined" sx={{ mb: 2, display: 'flex', alignItems: 'flex-start', gap: 1, borderRadius: 1.5, px: 2, py: 1.5, fontSize: 13 }}>
      <LightbulbOutlinedIcon sx={(t) => ({ mt: '2px', fontSize: 16, flexShrink: 0, color: t.palette.tones.yellow.tx })} />
      <Box sx={{ flex: 1 }}><b>Panduan singkat.</b> {children}</Box>
      <IconButton aria-label="Sembunyikan panduan" size="small" sx={{ p: 0, color: 'text.secondary' }} onClick={() => { localStorage.setItem(key, 'off'); setShow(false); }}>
        <CloseIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Paper>
  );
}
