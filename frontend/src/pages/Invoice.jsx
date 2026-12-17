import { useState } from 'react';
import { Button, Link, MenuItem, Stack, TableCell, TableRow, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { svc } from '../api/services';
import { errMsg, fieldErrors } from '../api/client';
import { useAsync } from '../hooks/useAsync';
import { Alert, AsyncView, Badge, Card, EmptyState, Guide, Modal, Page, Table, Tabs } from '../components/ui';
import { useToast } from '../components/Toast';
import { INVOICE_STATUS, isEmail, rupiah, tanggal } from '../lib/format';

const FILTERS = [['all', 'Semua'], ['pending', 'Menunggu'], ['overdue', 'Menunggak'], ['paid', 'Lunas']];
const emptyForm = { customerId: '', packageId: '', amount: '', dueDate: '', email: '' };

export default function Invoice() {
  const toast = useToast();
  const [filter, setFilter] = useState('all');
  const list = useAsync(() => svc.invoices(filter), [filter]);
  const refs = useAsync(() => Promise.all([svc.customers(), svc.packages()]), []);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState(null); // {tone, text}
  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editSaving, setEditSaving] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const openModal = () => { setForm(emptyForm); setErrors({}); setBanner(null); setOpen(true); };

  const pickCustomer = (id) => {
    const [customers, packages] = refs.data;
    const c = customers.find((x) => x.id === id);
    const pkg = packages.find((p) => p.id === c?.packageId);
    setForm((f) => ({ ...f, customerId: id, email: c?.email || '', packageId: c?.packageId || f.packageId, amount: pkg ? String(pkg.price) : f.amount }));
  };
  const pickPackage = (id) => {
    const pkg = refs.data[1].find((p) => p.id === id);
    setForm((f) => ({ ...f, packageId: id, amount: pkg ? String(pkg.price) : f.amount }));
  };

  const validate = () => {
    const e = {};
    if (!form.customerId) e.customerId = 'Pelanggan belum dipilih.';
    if (!(Number(form.amount) > 0)) e.amount = 'Nominal harus lebih dari 0.';
    if (!form.dueDate) e.dueDate = 'Pilih tanggal jatuh tempo.';
    if (!isEmail(form.email)) e.email = 'Format email belum benar.';
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    setBanner(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) { setBanner({ tone: 'red', text: e.customerId ? 'Gagal: pelanggan belum dipilih. Invoice tidak disimpan.' : 'Gagal: periksa isian yang bertanda merah. Invoice tidak disimpan.' }); return; }
    setSaving(true);
    try {
      const inv = await svc.createInvoice({ ...form, amount: Number(form.amount) });
      setOpen(false);
      toast.success(`Berhasil: ${inv.id} dibuat dan masuk riwayat.`);
      list.reload();
    } catch (err) {
      setErrors(fieldErrors(err));
      setBanner({ tone: 'red', text: errMsg(err) });
    } finally { setSaving(false); }
  };

  const pay = async (inv) => {
    setPaying(inv.id);
    const t = toast.loading(`Menandai ${inv.id} lunas...`);
    try { await svc.payInvoice(inv.id); toast.success(`Berhasil: ${inv.id} ditandai lunas.`, t); list.reload(); }
    catch (err) { toast.error(errMsg(err), t); }
    finally { setPaying(null); }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    setEditSaving(true);
    try {
      await svc.updateInvoice(editing.id, { dueDate: editing.dueDate, status: editing.status });
      setEditing(null); toast.success(`Invoice ${editing.id} diperbarui.`); list.reload();
    } catch (err) { toast.error(errMsg(err)); }
    finally { setEditSaving(false); }
  };

  return (
    <Page title="Invoice" sub="Input data → invoice dibuat otomatis → tandai lunas → lihat riwayat."
      action={<Button variant="contained" startIcon={<AddIcon />} onClick={openModal}>Buat invoice baru</Button>}>
      <Guide id="invoice">Klik <b>Buat invoice baru</b>, pilih pelanggan, lalu simpan. Setelah pelanggan transfer, klik <b>Tandai lunas</b> di baris invoice-nya.</Guide>
      <Card title="Riwayat invoice & transaksi">
        <Tabs tabs={FILTERS} value={filter} onChange={setFilter} />
        <AsyncView state={list}>
          {(rows) => rows.length === 0 ? <EmptyState text="Belum ada invoice di kategori ini." /> : (
            <Table heads={['Invoice', 'Pelanggan', 'Nominal', 'Tenggat', 'Status', 'Aksi']}>
              {rows.map((i) => (
                <TableRow key={i.id}>
                  <TableCell>{i.id}</TableCell><TableCell>{i.customerName}</TableCell><TableCell>{rupiah(i.amount)}</TableCell><TableCell>{tanggal(i.dueDate)}</TableCell>
                  <TableCell><Badge tone={INVOICE_STATUS[i.status][1]}>{INVOICE_STATUS[i.status][0]}</Badge></TableCell>
                  <TableCell>
                    <Button variant="outlined" size="small" onClick={() => setEditing({ id: i.id, dueDate: i.dueDate, status: i.status })}>Edit</Button>
                    {i.status === 'paid' ? (
                      <Typography component="span" color="text.secondary">—</Typography>
                    ) : (
                      <Stack direction="row" spacing={1}>
                        <Button variant="outlined" size="small" loading={paying === i.id} onClick={() => pay(i)}>Tandai lunas</Button>
                        {i.payUrl && <Button size="small" href={i.payUrl} target="_blank" rel="noreferrer">Bayar online</Button>}
                      </Stack>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </AsyncView>
      </Card>

      <Modal open={open} onClose={() => !saving && setOpen(false)} title="Buat invoice baru">
        {refs.loading && !refs.data ? <Typography color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>Menyiapkan data pelanggan...</Typography>
          : refs.error && !refs.data ? <Alert tone="red">{refs.error} <Link component="button" type="button" color="inherit" underline="always" sx={{ fontSize: 'inherit', verticalAlign: 'baseline' }} onClick={refs.reload}>Coba lagi</Link></Alert>
          : (
            <Stack component="form" onSubmit={submit} noValidate spacing={1.75}>
              <TextField select label="Pelanggan" value={form.customerId} error={!!errors.customerId} helperText={errors.customerId} onChange={(e) => pickCustomer(e.target.value)}>
                {refs.data[0].map((c) => <MenuItem key={c.id} value={c.id}>{c.id} · {c.name}</MenuItem>)}
              </TextField>
              <TextField select label="Paket hosting" value={form.packageId} onChange={(e) => pickPackage(e.target.value)}>
                {refs.data[1].map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
              </TextField>
              <TextField label="Nominal (Rp)" type="number" value={form.amount} error={!!errors.amount} helperText={errors.amount || 'Terisi otomatis dari paket, bisa diubah.'}
                slotProps={{ htmlInput: { inputMode: 'numeric', min: 0 } }} onChange={(e) => set('amount', e.target.value)} />
              <TextField label="Jatuh tempo" type="date" value={form.dueDate} error={!!errors.dueDate} helperText={errors.dueDate}
                slotProps={{ inputLabel: { shrink: true } }} onChange={(e) => set('dueDate', e.target.value)} />
              <TextField label="Email pelanggan" type="email" placeholder="nama@perusahaan.id" value={form.email} error={!!errors.email} helperText={errors.email}
                slotProps={{ inputLabel: { shrink: true } }} onChange={(e) => set('email', e.target.value)} />
              <Button type="submit" variant="contained" fullWidth loading={saving}>{saving ? 'Menyimpan...' : 'Simpan & buat invoice'}</Button>
              {banner && <Alert tone={banner.tone}>{banner.text}</Alert>}
            </Stack>
          )}
      </Modal>
      <Modal open={!!editing} onClose={() => !editSaving && setEditing(null)} title="Ubah invoice">
        {editing && <Stack component="form" onSubmit={saveEdit} spacing={1.75}>
          <TextField label="Jatuh tempo" type="date" value={editing.dueDate} onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField select label="Status" value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
            <MenuItem value="pending">Menunggu</MenuItem><MenuItem value="overdue">Menunggak</MenuItem><MenuItem value="paid">Lunas</MenuItem>
          </TextField>
          <Button type="submit" variant="contained" loading={editSaving}>Simpan perubahan</Button>
        </Stack>}
      </Modal>
    </Page>
  );
}
