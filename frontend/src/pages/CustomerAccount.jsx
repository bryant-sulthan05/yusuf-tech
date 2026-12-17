import { useEffect, useRef, useState } from 'react';
import { Alert, Avatar, Box, Button, Chip, Container, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputAdornment, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { customerAuth, errMsg } from '../api/client';
import { svc } from '../api/services';
import { colors, customerTheme } from '../lib/customerTheme';
import { rupiah } from '../lib/format';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';

const STATUS = {
  paid: ['Lunas', 'success'],
  pending: ['Menunggu', 'warning'],
  overdue: ['Terlambat', 'error'],
  cancelled: ['Dibatalkan', 'default'],
  refunded: ['Dikembalikan', 'default'],
};
const SERVICE_STATUS = {
  unsuspend: ['Aktif', 'success'], active: ['Aktif', 'success'],
  pending: ['Menunggu', 'warning'], suspend: ['Ditangguhkan', 'error'],
  suspended: ['Ditangguhkan', 'error'], cancelled: ['Dibatalkan', 'default'],
};
const PROJECT_STATUS = {
  simulated: 'Disiapkan (simulasi)', manual_registration: 'Menunggu registrasi domain',
  pending: 'Menunggu proses', active: 'Siap digunakan', failed: 'Perlu bantuan',
};
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const money = (value) => `Rp${Number(value || 0).toLocaleString('id-ID')}`;

export default function CustomerAccount() {
  const invoiceFocusId = new URLSearchParams(window.location.search).get('invoice_id');
  const authGeneration = useRef(0);
  const [form, setForm] = useState({ email: '', password: '' });
  const [activationForm, setActivationForm] = useState({ email: '', code: '', password: '' });
  const [activationStep, setActivationStep] = useState(0);
  const [activationNotice, setActivationNotice] = useState('');
  const [account, setAccount] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() => {
    const message = sessionStorage.getItem('yt_customer_email_warning') || '';
    sessionStorage.removeItem('yt_customer_email_warning');
    return message;
  });
  const [noticeTone, setNoticeTone] = useState('warning');
  const [resendingEmail, setResendingEmail] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetStep, setResetStep] = useState(0);
  const [resetForm, setResetForm] = useState({ email: '', code: '', password: '' });
  const [resetNotice, setResetNotice] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileForm, setProfileForm] = useState({ name: '', phone: '', customerType: 'personal' });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const resendFulfillmentEmail = async () => {
    setResendingEmail(true);
    try {
      const result = await svc.resendCustomerFulfillmentEmail();
      setNotice(result.message);
      setNoticeTone('success');
    } catch (requestError) {
      setNotice(errMsg(requestError));
      setNoticeTone('error');
    } finally {
      setResendingEmail(false);
    }
  };

  const loadAccount = async (expectedToken = customerAuth.get(), expectedGeneration = authGeneration.current) => {
    if (!expectedToken || customerAuth.get() !== expectedToken) return;
    setLoading(true);
    setError('');
    try {
      const result = await svc.customerAccount();
      if (customerAuth.get() !== expectedToken || authGeneration.current !== expectedGeneration) return;
      setAccount(result);
      setProfileForm({
        name: result.account.name || '',
        phone: result.account.phone || '',
        customerType: result.account.customerType || 'personal',
      });
    } catch (requestError) {
      if (authGeneration.current === expectedGeneration && (!customerAuth.get() || customerAuth.get() === expectedToken)) {
        if (customerAuth.get() === expectedToken) customerAuth.clear();
        setAccount(null);
        setError(errMsg(requestError));
      }
    } finally {
      if (authGeneration.current === expectedGeneration) setLoading(false);
    }
  };

  useEffect(() => {
    if (customerAuth.get()) loadAccount();
  }, []);

  useEffect(() => {
    if (!account || !invoiceFocusId) return undefined;
    const timer = window.setTimeout(() => document.getElementById(`invoice-${invoiceFocusId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
    return () => window.clearTimeout(timer);
  }, [account, invoiceFocusId]);

  const login = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const result = await svc.customerLogin(form.email, form.password);
      authGeneration.current += 1;
      customerAuth.set(result.token);
      setAccount(null);
      await loadAccount(result.token, authGeneration.current);
      setForm((current) => ({ ...current, password: '' }));
    } catch (requestError) {
      setError(errMsg(requestError));
      setLoading(false);
    }
  };

  const requestActivation = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setActivationNotice('');
    try {
      await svc.requestCustomerActivation(activationForm.email);
      setActivationStep(2);
      setActivationNotice('Jika email tersebut terdaftar sebagai akun lama, kode aktivasi akan dikirim. Periksa inbox dan folder spam.');
    } catch (requestError) {
      setError(errMsg(requestError));
    } finally {
      setLoading(false);
    }
  };

  const activateAccount = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const result = await svc.activateCustomer(activationForm.email, activationForm.code, activationForm.password);
      authGeneration.current += 1;
      customerAuth.set(result.token);
      setActivationForm((current) => ({ ...current, code: '', password: '' }));
      await loadAccount();
    } catch (requestError) {
      setError(errMsg(requestError));
      setLoading(false);
    }
  };

  const requestPasswordReset = async (event) => {
    event?.preventDefault?.();
    setLoading(true);
    setError('');
    setResetNotice('');
    try {
      const result = await svc.requestCustomerPasswordReset(resetForm.email);
      setResetStep(2);
      setResetNotice(result.message);
    } catch (requestError) {
      setError(errMsg(requestError));
    } finally {
      setLoading(false);
    }
  };

  const completePasswordReset = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setResetNotice('');
    try {
      const result = await svc.resetCustomerPassword(resetForm.email, resetForm.code, resetForm.password);
      setForm({ email: resetForm.email, password: '' });
      setResetForm((current) => ({ ...current, code: '', password: '' }));
      setResetStep(0);
      setResetNotice(result.message);
    } catch (requestError) {
      setError(errMsg(requestError));
    } finally {
      setLoading(false);
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setProfileSaving(true);
    setProfileError('');
    try {
      const result = await svc.updateCustomerProfile(profileForm);
      setAccount(result);
      setProfileOpen(false);
      setNotice('Profil berhasil diperbarui.');
      setNoticeTone('success');
    } catch (requestError) {
      setProfileError(errMsg(requestError));
    } finally {
      setProfileSaving(false);
    }
  };

  const printInvoice = (invoice) => {
    const printWindow = window.open('', '_blank', 'width=760,height=900');
    if (!printWindow) {
      setError('Izinkan pop-up browser untuk mencetak invoice.');
      return;
    }
    const status = STATUS[invoice.status]?.[0] || invoice.status;
    const rows = [
      ['Nomor invoice', invoice.id], ['Tanggal terbit', invoice.createdAt ? new Date(invoice.createdAt).toLocaleDateString('id-ID') : '—'],
      ['Jatuh tempo', invoice.dueDate || '—'], ['Customer', account?.account.name], ['Email', account?.account.email],
      ['Produk', invoice.productName], ['Domain', invoice.domainName || '—'], ['Status', status],
    ];
    printWindow.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Invoice ${escapeHtml(invoice.id)}</title><style>body{font:15px Arial,sans-serif;color:#17211b;margin:48px auto;max-width:760px;padding:0 28px}header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #76b900;padding-bottom:20px;margin-bottom:28px}.brand{font-size:22px;font-weight:800}.label{color:#5f6b60;font-size:12px;text-transform:uppercase;letter-spacing:.08em}table{width:100%;border-collapse:collapse;margin-top:22px}td{padding:13px 10px;border-bottom:1px solid #dce4d8}td:first-child{color:#596457}td:last-child{text-align:right;font-weight:600}.total{display:flex;justify-content:space-between;margin-top:28px;padding:20px;background:#f2f6ed;font-size:18px;font-weight:800}@media print{body{margin:0 auto;padding:18px}}</style></head><body><header><div><div class="brand">YusufTech Cloud</div><div class="label">Invoice layanan</div></div><div class="label">${escapeHtml(invoice.id)}</div></header><h1>Invoice</h1><table>${rows.map(([label, value]) => `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`).join('')}</table><div class="total"><span>Total</span><span>${money(invoice.amount)}</span></div><script>window.onload=()=>{window.focus();window.print()}</script></body></html>`);
    printWindow.document.close();
  };

  const logout = () => {
    authGeneration.current += 1;
    customerAuth.clear();
    setAccount(null);
    setLoading(false);
    setError('');
    setActivationStep(0);
    setActivationNotice('');
  };

  return (
    <ThemeProvider theme={customerTheme}>
      <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: { xs: 3, md: 6 } }}>
        <Container maxWidth="md">
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
            <Box>
              <Typography component="h1" variant="h4" fontWeight={800}>Akun customer</Typography>
              <Typography color="text.secondary">Lihat layanan dan invoice pesananmu.</Typography>
            </Box>
            <Button component="a" href="/customer">Beranda</Button>
          </Stack>

          {notice && (
            <Alert
              severity={noticeTone}
              sx={{ mb: 2 }}
              action={noticeTone !== 'success' && customerAuth.get() ? (
                <Button color="inherit" size="small" disabled={resendingEmail} onClick={resendFulfillmentEmail}>
                  {resendingEmail ? 'Mengirim...' : 'Kirim ulang email'}
                </Button>
              ) : undefined}
            >
              {notice}
            </Alert>
          )}
          {activationNotice && <Alert severity="info" sx={{ mb: 2 }}>{activationNotice}</Alert>}
          {resetNotice && <Alert severity="info" sx={{ mb: 2 }}>{resetNotice}</Alert>}
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

          {!account ? (
            <Paper
              component="form"
              variant="outlined"
              onSubmit={resetStep === 1 ? requestPasswordReset : resetStep === 2 ? completePasswordReset : activationStep === 0 ? login : activationStep === 1 ? requestActivation : activateAccount}
              sx={{ maxWidth: 440, p: { xs: 2.5, sm: 4 }, mx: 'auto' }}
            >
              <Stack spacing={2}>
                {resetStep > 0 ? (
                  <>
                    <Typography variant="h6" fontWeight={700}>{resetStep === 1 ? 'Lupa password?' : 'Buat password baru'}</Typography>
                    <Typography variant="body2" color="text.secondary">{resetStep === 1 ? 'Kami akan mengirim kode OTP ke email akunmu.' : 'Masukkan kode OTP dari email dan password baru.'}</Typography>
                    <TextField required type="email" label="Email akun" autoComplete="email" value={resetForm.email} onChange={(event) => setResetForm((current) => ({ ...current, email: event.target.value }))} disabled={resetStep === 2} />
                    {resetStep === 2 && (
                      <>
                        <TextField required label="Kode OTP" inputProps={{ inputMode: 'numeric', maxLength: 6, pattern: '[0-9]{6}' }} value={resetForm.code} onChange={(event) => setResetForm((current) => ({ ...current, code: event.target.value.replace(/\D/g, '').slice(0, 6) }))} />
                        <TextField required type="password" label="Password baru" autoComplete="new-password" helperText="Minimal 8 karakter." value={resetForm.password} onChange={(event) => setResetForm((current) => ({ ...current, password: event.target.value }))} />
                      </>
                    )}
                    <Button type="submit" variant="contained" disabled={loading}>{loading ? 'Memproses...' : resetStep === 1 ? 'Kirim kode OTP' : 'Simpan password baru'}</Button>
                    {resetStep === 2 && <Button type="button" disabled={loading} onClick={() => requestPasswordReset()} >Kirim ulang kode</Button>}
                    <Button type="button" onClick={() => { setResetStep(0); setResetNotice(''); setError(''); }}>Kembali ke login</Button>
                  </>
                ) : activationStep === 0 ? (
                  <>
                    <Typography variant="h6" fontWeight={700}>Masuk untuk melihat invoice</Typography>
                    <TextField
                      required
                      type="email"
                      label="Email"
                      autoComplete="email"
                      value={form.email}
                      onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                    />
                    <TextField
                      required
                      type={showPassword ? 'text' : 'password'}
                      label="Password"
                      autoComplete="current-password"
                      value={form.password}
                      onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                      slotProps={{
                        input: {
                          endAdornment: (
                            <InputAdornment position="end">
                              <IconButton aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'} onClick={() => setShowPassword((visible) => !visible)} edge="end">
                                {showPassword ? <VisibilityOff /> : <Visibility />}
                              </IconButton>
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                    <Button type="submit" variant="contained" disabled={loading}>
                      {loading ? 'Memeriksa...' : 'Masuk'}
                    </Button>
                    <Button type="button" onClick={() => { setResetForm((current) => ({ ...current, email: form.email })); setResetStep(1); setResetNotice(''); setError(''); }}>
                      Lupa password?
                    </Button>
                    <Button
                      type="button"
                      onClick={() => {
                        setActivationForm((current) => ({ ...current, email: form.email }));
                        setActivationStep(1);
                        setError('');
                        setActivationNotice('');
                      }}
                    >
                      Aktivasi akun customer lama
                    </Button>
                  </>
                ) : (
                  <>
                    <Typography variant="h6" fontWeight={700}>
                      {activationStep === 1 ? 'Aktivasi akun lama' : 'Masukkan kode aktivasi'}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Kami akan mengirim kode ke email akun customer lama yang terdaftar.
                    </Typography>
                    <TextField
                      required
                      type="email"
                      label="Email terdaftar"
                      autoComplete="email"
                      value={activationForm.email}
                      onChange={(event) => setActivationForm((current) => ({ ...current, email: event.target.value }))}
                    />
                    {activationStep === 2 && (
                      <>
                        <TextField
                          required
                          label="Kode aktivasi"
                          inputProps={{ inputMode: 'numeric', maxLength: 6, pattern: '[0-9]{6}' }}
                          value={activationForm.code}
                          onChange={(event) => setActivationForm((current) => ({ ...current, code: event.target.value.replace(/\D/g, '').slice(0, 6) }))}
                        />
                        <TextField
                          required
                          type="password"
                          label="Buat password"
                          autoComplete="new-password"
                          helperText="Minimal 8 karakter."
                          value={activationForm.password}
                          onChange={(event) => setActivationForm((current) => ({ ...current, password: event.target.value }))}
                        />
                      </>
                    )}
                    <Button type="submit" variant="contained" disabled={loading}>
                      {loading ? 'Memproses...' : activationStep === 1 ? 'Kirim kode aktivasi' : 'Aktifkan akun'}
                    </Button>
                    {activationStep === 2 && (
                      <Button type="button" disabled={loading} onClick={requestActivation}>
                        Kirim ulang kode
                      </Button>
                    )}
                    <Button
                      type="button"
                      onClick={() => {
                        setActivationStep(0);
                        setActivationNotice('');
                        setError('');
                      }}
                    >
                      Kembali ke login
                    </Button>
                  </>
                )}
              </Stack>
            </Paper>
          ) : (
            <Stack spacing={2.5}>
              <Paper variant="outlined" sx={{ p: 2.5, bgcolor: colors.navy, color: '#fff', borderColor: colors.navy }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1}>
                  <Stack direction="row" alignItems="center" spacing={2}>
                    <Avatar sx={{ width: 52, height: 52, bgcolor: 'primary.main', color: colors.navy, fontWeight: 800 }}>{account.account.name?.slice(0, 1)?.toUpperCase() || 'Y'}</Avatar>
                    <Box>
                      <Typography variant="h6" fontWeight={700}>{account.account.name}</Typography>
                      <Typography sx={{ color: 'rgba(255,255,255,.78)' }}>{account.account.email}</Typography>
                      <Typography variant="body2" sx={{ mt: 0.5, color: 'rgba(255,255,255,.7)' }}>
                        {account.account.customerType === 'company' ? `PT · ${account.account.companyName}` : 'Perorangan'}
                        {account.account.phone ? ` · ${account.account.phone}` : ''}
                      </Typography>
                    </Box>
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <Button variant="outlined" onClick={() => setProfileOpen(true)} sx={{ color: '#fff', borderColor: 'rgba(255,255,255,.5)' }}>Edit profil</Button>
                    <Button onClick={logout} sx={{ color: '#fff' }}>Keluar</Button>
                  </Stack>
                </Stack>
              </Paper>

              <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' } }}>
                {[
                  ['Proyek', account.services.length],
                  ['Layanan aktif', account.services.filter((service) => ['active', 'unsuspend'].includes(String(service.status).toLowerCase())).length],
                  ['Invoice belum lunas', account.invoices.filter((invoice) => invoice.status !== 'paid').length],
                ].map(([label, value]) => (
                  <Paper key={label} variant="outlined" sx={{ p: 2.5, bgcolor: 'background.paper' }}>
                    <Typography variant="body2" color="text.secondary">{label}</Typography>
                    <Typography sx={{ mt: 0.5, fontSize: 28, fontWeight: 800 }}>{value}</Typography>
                  </Paper>
                ))}
              </Box>

              <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 } }}>
                <Typography variant="h6" fontWeight={700} sx={{ mb: 2 }}>Layanan</Typography>
                {account.services.length === 0 ? (
                  <Typography color="text.secondary">Belum ada layanan yang aktif.</Typography>
                ) : (
                  <Stack spacing={1.5}>
                    {account.services.map((service) => (
                      <Box key={service.id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, alignItems: 'center', border: 1, borderColor: 'divider', borderRadius: 1.5, p: 2 }}>
                        <Box>
                          <Typography fontWeight={600}>{service.packageName}</Typography>
                          <Typography variant="body2" color="text.secondary">{service.domainName || 'Domain belum ditentukan'}</Typography>
                          <Typography variant="caption" color="text.secondary">Berikutnya: {service.nextDueAt ? new Date(service.nextDueAt).toLocaleDateString('id-ID') : 'Belum dijadwalkan'}</Typography>
                          <Typography variant="caption" display="block" color="text.secondary">Status proyek: {PROJECT_STATUS[service.provisioningStatus] || service.provisioningStatus}</Typography>
                        </Box>
                        <Chip size="small" color={(SERVICE_STATUS[String(service.status).toLowerCase()] || [service.status, 'default'])[1]} label={(SERVICE_STATUS[String(service.status).toLowerCase()] || [service.status, 'default'])[0]} />
                      </Box>
                    ))}
                  </Stack>
                )}
              </Paper>

              <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 }, overflowX: 'auto' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 2 }}>
                  <Typography variant="h6" fontWeight={700}>Invoice</Typography>
                  <Button size="small" disabled={loading} onClick={loadAccount}>{loading ? 'Memeriksa...' : 'Perbarui status pembayaran'}</Button>
                </Stack>
                {account.invoices.length === 0 ? (
                  <Typography color="text.secondary">Belum ada invoice.</Typography>
                ) : (
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Invoice</TableCell>
                        <TableCell>Produk</TableCell>
                        <TableCell>Jumlah</TableCell>
                        <TableCell>Jatuh tempo</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell>Aksi</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {account.invoices.map((invoice) => {
                        const [label, color] = STATUS[invoice.status] || [invoice.status, 'default'];
                        return (
                          <TableRow id={`invoice-${invoice.id}`} key={invoice.id} sx={invoice.id === invoiceFocusId ? { bgcolor: 'rgba(118,185,0,.12)' } : undefined}>
                            <TableCell>{invoice.id}</TableCell>
                            <TableCell>
                              {invoice.productName}
                              {invoice.domainName ? <Typography variant="caption" display="block" color="text.secondary">{invoice.domainName}</Typography> : null}
                            </TableCell>
                            <TableCell>{rupiah(invoice.amount)}</TableCell>
                            <TableCell>{invoice.dueDate}</TableCell>
                            <TableCell><Chip size="small" color={color} label={label} /></TableCell>
                            <TableCell>
                              <Stack direction="row" spacing={0.5}>
                                {invoice.payUrl && <Button size="small" href={invoice.payUrl} target="_blank" rel="noreferrer">Bayar</Button>}
                                <Button size="small" onClick={() => printInvoice(invoice)}>Cetak</Button>
                              </Stack>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </Paper>
            </Stack>
          )}
          <Dialog open={profileOpen} onClose={() => !profileSaving && setProfileOpen(false)} fullWidth maxWidth="sm">
            <Box component="form" onSubmit={saveProfile}>
              <DialogTitle>Edit profil</DialogTitle>
              <DialogContent>
                <Stack spacing={2} sx={{ pt: 1 }}>
                  {profileError && <Alert severity="error">{profileError}</Alert>}
                  <TextField label="Email" value={account?.account.email || ''} disabled fullWidth />
                  <TextField label={profileForm.customerType === 'company' ? 'Nama PT' : 'Nama lengkap'} required value={profileForm.name} onChange={(event) => setProfileForm((current) => ({ ...current, name: event.target.value }))} fullWidth />
                  <TextField label="Nomor WhatsApp" value={profileForm.phone} onChange={(event) => setProfileForm((current) => ({ ...current, phone: event.target.value }))} fullWidth />
                  <TextField select label="Jenis customer" value={profileForm.customerType} onChange={(event) => setProfileForm((current) => ({ ...current, customerType: event.target.value }))} fullWidth>
                    <MenuItem value="personal">Perorangan</MenuItem>
                    <MenuItem value="company">PT</MenuItem>
                  </TextField>
                </Stack>
              </DialogContent>
              <DialogActions sx={{ px: 3, pb: 2.5 }}>
                <Button type="button" disabled={profileSaving} onClick={() => setProfileOpen(false)}>Batal</Button>
                <Button type="submit" variant="contained" disabled={profileSaving}>{profileSaving ? 'Menyimpan...' : 'Simpan profil'}</Button>
              </DialogActions>
            </Box>
          </Dialog>
        </Container>
      </Box>
    </ThemeProvider>
  );
}
