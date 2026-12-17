import { useState } from 'react';
import { Button, MenuItem, Stack, TableCell, TableRow, TextField, Typography } from '@mui/material';
import PersonAddAltIcon from '@mui/icons-material/PersonAddAlt';
import { svc } from '../api/services';
import { errMsg, fieldErrors } from '../api/client';
import { useAsync } from '../hooks/useAsync';
import { Alert, AsyncView, Card, EmptyState, Guide, Modal, Page, Table } from '../components/ui';
import { useToast } from '../components/Toast';
import { rupiah } from '../lib/format';

const empty = { name: '', email: '', packageId: '', hostingAccount: '' };

export default function Pelanggan() {
  const toast = useToast();
  const data = useAsync(() => Promise.all([svc.customers(), svc.packages()]), []);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [credentialTarget, setCredentialTarget] = useState(null);
  const [credentialForm, setCredentialForm] = useState({ username: '', password: '', message: '' });
  const [credentialSaving, setCredentialSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setBanner('');
    try {
      const c = await svc.createCustomer(form);
      setOpen(false); toast.success(`Berhasil: ${c.name} (${c.id}) ditambahkan.`); data.reload();
    } catch (err) { setErrors(fieldErrors(err)); setBanner(errMsg(err)); }
    finally { setSaving(false); }
  };

  const saveWebsite = async (e) => {
    e.preventDefault();
    setEditSaving(true);
    try {
      await svc.updateCustomer(editing.id, { domainName: editing.domainName });
      setEditing(null); toast.success(`Nama website ${editing.name} diperbarui.`); data.reload();
    } catch (err) { toast.error(errMsg(err)); }
    finally { setEditSaving(false); }
  };

  const sendCredentials = async (e) => {
    e.preventDefault();
    setCredentialSaving(true);
    try {
      const result = await svc.sendCpanelCredentials(credentialTarget.id, credentialForm);
      toast.success(result.message);
      setCredentialTarget(null);
      setCredentialForm({ username: '', password: '', message: '' });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setCredentialSaving(false);
    }
  };

  const closeCredentialForm = () => {
    if (credentialSaving) return;
    setCredentialTarget(null);
    setCredentialForm({ username: '', password: '', message: '' });
  };

  return (
    <Page title="Pelanggan & Paket" sub="Data pelanggan dan paket hosting yang mereka pakai."
      action={<Button variant="contained" startIcon={<PersonAddAltIcon />} onClick={() => { setForm(empty); setErrors({}); setBanner(''); setOpen(true); }}>Tambah pelanggan</Button>}>
      <Guide id="pelanggan">Pastikan <b>email</b> dan <b>akun hosting (cPanel)</b> benar. Email dipakai untuk pengingat dan pengiriman kredensial; username/password cPanel yang Anda kirim tidak disimpan ke database.</Guide>
      <AsyncView state={data}>
        {([customers, packages]) => (
          <Stack spacing={2}>
            <Card title="Daftar pelanggan">
              {customers.length === 0 ? <EmptyState text="Belum ada pelanggan." /> : (
                <Table heads={['ID', 'Pelanggan', 'Paket', 'Akun hosting', 'Website (API suspend)', 'Email', 'Aksi']}>
                  {customers.map((c) => <TableRow key={c.id}><TableCell>{c.id}</TableCell><TableCell>{c.name}</TableCell><TableCell>{c.packageName}</TableCell><TableCell>{c.hostingAccount}</TableCell><TableCell>{c.domainName || '—'}</TableCell><TableCell>{c.email}</TableCell><TableCell><Stack direction="row" spacing={1}><Button size="small" variant="outlined" onClick={() => setEditing({ id: c.id, name: c.name, domainName: c.domainName || '' })}>Edit website</Button><Button size="small" variant="contained" onClick={() => { setCredentialForm({ username: '', password: '', message: '' }); setCredentialTarget(c); }}>Kirim kredensial</Button></Stack></TableCell></TableRow>)}
                </Table>
              )}
            </Card>
            <Card title="Paket hosting">
              <Table heads={['Paket', 'Harga awal / durasi']}>{packages.map((p) => <TableRow key={p.id}><TableCell>{p.name}</TableCell><TableCell>{rupiah(p.price)} / {p.duration || 'durasi tidak diatur'}</TableCell></TableRow>)}</Table>
            </Card>
            <Modal open={open} onClose={() => !saving && setOpen(false)} title="Tambah pelanggan">
              <Stack component="form" onSubmit={submit} noValidate spacing={1.75}>
                <TextField label="Nama pelanggan" value={form.name} error={!!errors.name} helperText={errors.name} onChange={(e) => set('name', e.target.value)} />
                <TextField label="Email" type="email" value={form.email} error={!!errors.email} helperText={errors.email} onChange={(e) => set('email', e.target.value)} />
                <TextField select label="Paket hosting" value={form.packageId} error={!!errors.packageId} helperText={errors.packageId} onChange={(e) => set('packageId', e.target.value)}>
                  {packages.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
                </TextField>
                <TextField label="Akun hosting (cPanel)" placeholder="contoh: cust010_host" value={form.hostingAccount} error={!!errors.hostingAccount} helperText={errors.hostingAccount}
                  slotProps={{ inputLabel: { shrink: true } }} onChange={(e) => set('hostingAccount', e.target.value)} />
                <Button type="submit" variant="contained" fullWidth loading={saving}>Simpan pelanggan</Button>
                {banner && <Alert tone="red">{banner}</Alert>}
              </Stack>
            </Modal>
            <Modal open={!!editing} onClose={() => !editSaving && setEditing(null)} title="Ubah nama website">
              {editing && <Stack component="form" onSubmit={saveWebsite} spacing={1.75}>
                <TextField label="websiteName untuk API UMKM" value={editing.domainName} helperText="Nilai ini dikirim sebagai websiteName saat suspend/unsuspend." onChange={(e) => setEditing({ ...editing, domainName: e.target.value })} />
                <Button type="submit" variant="contained" loading={editSaving}>Simpan website</Button>
              </Stack>}
            </Modal>
            <Modal open={!!credentialTarget} onClose={closeCredentialForm} title="Kirim kredensial cPanel">
              {credentialTarget && <Stack component="form" onSubmit={sendCredentials} spacing={1.75}>
                <Typography variant="body2" color="text.secondary">Email tujuan: {credentialTarget.email}. Username dan password hanya digunakan untuk pengiriman ini, tidak disimpan ke database.</Typography>
                <TextField label="Username cPanel" required autoComplete="off" value={credentialForm.username} onChange={(e) => setCredentialForm({ ...credentialForm, username: e.target.value })} />
                <TextField label="Password cPanel" required type="password" autoComplete="new-password" value={credentialForm.password} onChange={(e) => setCredentialForm({ ...credentialForm, password: e.target.value })} />
                <TextField label="Pesan tambahan (opsional)" multiline minRows={3} value={credentialForm.message} onChange={(e) => setCredentialForm({ ...credentialForm, message: e.target.value })} />
                <Button type="submit" variant="contained" loading={credentialSaving}>Kirim email</Button>
              </Stack>}
            </Modal>
          </Stack>
        )}
      </AsyncView>
    </Page>
  );
}
