import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Alert, CircularProgress, Stack } from '@mui/material';

const Ctx = createContext(null);
export const useToast = () => useContext(Ctx);

const SEVERITY = { success: 'success', error: 'error', loading: 'info' };

// Penanda jelas: sedang diproses (loading), berhasil (success), gagal (error)
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const remove = useCallback((id) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const show = useCallback((type, text, id = Math.random().toString(36).slice(2)) => {
    setItems((l) => [...l.filter((t) => t.id !== id), { id, type, text }]);
    if (type !== 'loading') setTimeout(() => remove(id), type === 'error' ? 6000 : 3500);
    return id;
  }, [remove]);
  const api = useMemo(() => ({
    loading: (t) => show('loading', t),
    success: (t, id) => show('success', t, id),
    error: (t, id) => show('error', t, id),
    dismiss: remove,
  }), [show, remove]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <Stack
        aria-live="polite" spacing={1}
        sx={{ pointerEvents: 'none', position: 'fixed', left: 0, right: 0, bottom: 16, zIndex: (t) => t.zIndex.snackbar, px: 2, pr: { sm: 3 }, alignItems: { xs: 'center', sm: 'flex-end' } }}
      >
        {items.map((t) => (
          <Alert
            key={t.id} role="status" severity={SEVERITY[t.type]}
            icon={t.type === 'loading' ? <CircularProgress size={16} color="inherit" sx={{ mt: '2px' }} /> : undefined}
            onClose={t.type !== 'loading' ? () => remove(t.id) : undefined} closeText="Tutup"
            sx={{ pointerEvents: 'auto', width: '100%', maxWidth: 384, fontSize: 14, boxShadow: 6, border: 1, borderColor: 'divider' }}
          >
            {t.text}
          </Alert>
        ))}
      </Stack>
    </Ctx.Provider>
  );
}
