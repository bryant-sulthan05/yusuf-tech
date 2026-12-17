import { useEffect, useState } from 'react';
import { Box, Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { svc } from '../api/services';
import { errMsg, fieldErrors } from '../api/client';
import { useAsync } from '../hooks/useAsync';
import { Alert, AsyncView, Card, Guide, Page } from '../components/ui';
import { useToast } from '../components/Toast';
import { useThemeMode } from '../components/ThemeModeProvider';

export default function Pengaturan() {
  const s = useAsync(svc.settings, []);
  return (
    <Page title="Pengaturan" sub="Kredensial cPanel, SMTP, token WhatsApp, aturan suspend, dan warna tema.">
      <Guide id="pengaturan">Isi data koneksi sekali saja. Kolom password/token yang dikosongkan tidak akan mengubah nilai yang sudah ada.</Guide>
      <AsyncView state={s}>{(data) => <Form initial={data} />}</AsyncView>
    </Page>
  );
}

const pwd = (placeholder) => ({ type: 'password', autoComplete: 'new-password', placeholder, slotProps: { inputLabel: { shrink: true } } });

function Form({ initial }) {
  const toast = useToast();
  const { setAccent } = useThemeMode();
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState('');
  useEffect(() => { setAccent(f.theme.accent); }, [f.theme.accent]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (g, k, v) => setF((x) => ({ ...x, [g]: { ...x[g], [k]: v } }));
  const E = (k) => errors[k];

  const save = async (e) => {
    e.preventDefault(); setSaving(true); setBanner(''); setErrors({});
    const t = toast.loading('Menyimpan pengaturan...');
    try { await svc.saveSettings(f); toast.success('Berhasil: pengaturan disimpan.', t); }
    catch (err) { setErrors(fieldErrors(err)); setBanner(errMsg(err)); toast.error('Gagal menyimpan pengaturan.', t); }
    finally { setSaving(false); }
  };

  return (
    <Stack component="form" onSubmit={save} noValidate spacing={2}>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
        <Stack spacing={2}>
          <Card title="Kredensial cPanel">
            <Stack spacing={1.75}>
              <TextField label="Host / URL" value={f.cpanel.host} error={!!E('cpanel.host')} helperText={E('cpanel.host')} onChange={(e) => set('cpanel', 'host', e.target.value)} />
              <TextField label="Username" value={f.cpanel.username} onChange={(e) => set('cpanel', 'username', e.target.value)} />
              <TextField label="API token" {...pwd('••••••••••••')} value={f.cpanel.token} onChange={(e) => set('cpanel', 'token', e.target.value)} />
            </Stack>
          </Card>
          <Card title="Token WhatsApp">
            <TextField label="API token / key" {...pwd('••••••••••••')} value={f.whatsapp.token} onChange={(e) => set('whatsapp', 'token', e.target.value)} />
          </Card>
          <Card title="Aturan suspend otomatis">
            <Stack spacing={1.75}>
              <TextField label="Masa tenggang (hari)" type="number" value={f.suspend.graceDays} helperText="Akun disuspend setelah lewat jatuh tempo + masa tenggang."
                slotProps={{ htmlInput: { min: 0 } }} onChange={(e) => set('suspend', 'graceDays', Number(e.target.value))} />
              <FormControlLabel control={<Checkbox checked={f.suspend.autoSuspend} onChange={(e) => set('suspend', 'autoSuspend', e.target.checked)} />} label="Aktifkan auto-suspend" />
            </Stack>
          </Card>
          <Card title="Warna tema">
            <Typography component="label" htmlFor="accent" sx={{ mb: 0.75, display: 'block', fontSize: 13, fontWeight: 500 }}>Warna utama</Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}>
              <Box
                component="input" id="accent" type="color" aria-label="Pilih warna utama" value={f.theme.accent} onChange={(e) => set('theme', 'accent', e.target.value)}
                sx={{ width: 48, height: 40, cursor: 'pointer', p: 0.5, borderRadius: 1, border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}
              />
              <Typography>{f.theme.accent.toUpperCase()}</Typography>
              <Button type="button" variant="contained">Pratinjau tombol</Button>
            </Box>
          </Card>
        </Stack>
        <Card title="Pengaturan SMTP server" sx={{ alignSelf: 'start' }}>
          <Stack spacing={1.75}>
            <TextField label="Host" value={f.smtp.host} error={!!E('smtp.host')} helperText={E('smtp.host')} onChange={(e) => set('smtp', 'host', e.target.value)} />
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
              <TextField label="Port" value={f.smtp.port} error={!!E('smtp.port')} helperText={E('smtp.port')} slotProps={{ htmlInput: { inputMode: 'numeric' } }} onChange={(e) => set('smtp', 'port', e.target.value)} />
              <TextField select label="Enkripsi" value={f.smtp.encryption} onChange={(e) => set('smtp', 'encryption', e.target.value)}>
                {['SSL', 'TLS', 'Tidak ada'].map((o) => <MenuItem key={o} value={o}>{o}</MenuItem>)}
              </TextField>
            </Box>
            <TextField label="Username" value={f.smtp.username} onChange={(e) => set('smtp', 'username', e.target.value)} />
            <TextField label="Password" {...pwd('••••••••••')} value={f.smtp.password} onChange={(e) => set('smtp', 'password', e.target.value)} />
            <TextField label="Email pengirim" type="email" value={f.smtp.from} error={!!E('smtp.from')} helperText={E('smtp.from')} onChange={(e) => set('smtp', 'from', e.target.value)} />
          </Stack>
        </Card>
      </Box>
      {banner && <Alert tone="red">{banner}</Alert>}
      <Box><Button type="submit" variant="contained" loading={saving}>Simpan pengaturan</Button></Box>
    </Stack>
  );
}
