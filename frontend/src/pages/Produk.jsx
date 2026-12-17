import { useState } from 'react';
import { Button, Chip, IconButton, MenuItem, Stack, TableCell, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { svc } from '../api/services';
import { errMsg, fieldErrors } from '../api/client';
import { useAsync } from '../hooks/useAsync';
import { Alert, AsyncView, Card, EmptyState, Guide, Modal, Page, Table } from '../components/ui';
import { useToast } from '../components/Toast';
import { rupiah } from '../lib/format';

const EMPTY_FORM = { name: '', type: 'hosting', priceStart: '', duration: '1 Bulan', priceNext: '', description: '' };
const TYPE_LABEL = { hosting: 'Hosting', domain: 'Domain' };

export default function Produk() {
  const toast = useToast();
  const products = useAsync(svc.products, []);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState('');

  const openCreate = () => {
    setEditing(null);
    setOpen(true);
    setForm(EMPTY_FORM);
    setErrors({});
    setBanner(null);
  };

  const openEdit = (product) => {
    setEditing(product);
    setOpen(true);
    setForm({
      name: product.name,
      type: product.type || 'hosting',
      priceStart: String(product.priceStart ?? product.price ?? ''),
      duration: product.duration || (product.type === 'domain' ? '12 Bulan' : '1 Bulan'),
      priceNext: product.priceNext == null ? '' : String(product.priceNext),
      description: product.description || '',
    });
    setErrors({});
    setBanner(null);
  };

  const close = () => {
    if (!saving) setOpen(false);
  };

  const setField = (field) => (event) => {
    const value = event.target.value;
    setForm((current) => ({
      ...current,
      [field]: value,
      ...(field === 'type' ? { duration: value === 'domain' ? '12 Bulan' : '1 Bulan' } : {}),
    }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setBanner(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setBanner(null);
    setErrors({});
    const toastId = toast.loading(editing ? 'Menyimpan perubahan produk...' : 'Menambahkan produk...');
    try {
      const body = {
        ...form,
        name: form.name.trim(),
        priceStart: Number(form.priceStart),
        priceNext: form.priceNext === '' ? null : Number(form.priceNext),
      };
      const result = editing
        ? await svc.updateProduct(editing.id, body)
        : await svc.createProduct(body);
      setOpen(false);
      toast.success(`Produk ${result.name} berhasil ${editing ? 'diperbarui' : 'ditambahkan'}.`, toastId);
      await products.reload();
    } catch (error) {
      const message = errMsg(error);
      setErrors(fieldErrors(error));
      setBanner({ tone: 'red', text: message });
      toast.error(message, toastId);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (product) => {
    if (!window.confirm(`Hapus produk "${product.name}"?`)) return;
    setDeleting(product.id);
    const toastId = toast.loading('Menghapus produk...');
    try {
      await svc.deleteProduct(product.id);
      toast.success(`Produk ${product.name} berhasil dihapus.`, toastId);
      await products.reload();
    } catch (error) {
      const message = errMsg(error);
      toast.error(message, toastId);
    } finally {
      setDeleting('');
    }
  };

  return (
    <Page
      title="Produk"
      sub="Kelola produk hosting dan domain yang tersimpan di database."
      action={<Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>Tambah produk</Button>}
    >
      <Guide id="produk">Durasi mengikuti pilihan 1 atau 12 bulan. Produk yang dipakai pelanggan, layanan, atau invoice tidak dapat dihapus.</Guide>
      <Card title="Daftar produk">
        <AsyncView state={products}>
          {(rows) => rows.length === 0 ? (
            <EmptyState text="Belum ada produk di database. Tambahkan produk untuk mulai." />
          ) : (
            <Table heads={['Nama produk', 'Jenis', 'Harga awal / durasi', 'Aksi']}>
              {rows.map((product) => (
                <TableRow key={product.id}>
                  <TableCell>{product.name}</TableCell>
                  <TableCell><Chip size="small" variant="outlined" label={TYPE_LABEL[product.type] || product.type} /></TableCell>
                  <TableCell>
                    {rupiah(product.priceStart ?? product.price)} / {product.duration || 'durasi tidak diatur'}
                    {product.priceNext != null && product.priceNext !== '' && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        Perpanjangan: {rupiah(product.priceNext)}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <Tooltip title={`Edit ${product.name}`}>
                      <IconButton aria-label={`Edit ${product.name}`} size="small" onClick={() => openEdit(product)}>
                        <EditOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={`Hapus ${product.name}`}>
                      <span>
                        <IconButton
                          aria-label={`Hapus ${product.name}`}
                          size="small"
                          color="error"
                          disabled={deleting === product.id}
                          onClick={() => remove(product)}
                        >
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </AsyncView>
      </Card>
      <Modal open={open} onClose={close} title={editing ? 'Edit produk' : 'Tambah produk'}>
        <Stack component="form" onSubmit={submit} spacing={1.5}>
          <TextField
            required
            label="Nama produk"
            value={form.name}
            error={!!errors.name}
            helperText={errors.name}
            onChange={setField('name')}
          />
          <TextField
            select
            label="Jenis produk"
            value={form.type}
            error={!!errors.type}
            helperText={errors.type}
            onChange={setField('type')}
          >
            <MenuItem value="hosting">Hosting</MenuItem>
            <MenuItem value="domain">Domain</MenuItem>
          </TextField>
          <TextField
            required
            label="Harga awal (Rp)"
            type="number"
            value={form.priceStart}
            error={!!errors.priceStart}
            helperText={errors.priceStart}
            slotProps={{ htmlInput: { min: 1, step: 1, inputMode: 'numeric' } }}
            onChange={setField('priceStart')}
          />
          <TextField
            select
            label="Durasi"
            value={form.duration}
            error={!!errors.duration}
            helperText={errors.duration}
            onChange={setField('duration')}
          >
            <MenuItem value="1 Bulan">1 Bulan</MenuItem>
            <MenuItem value="12 Bulan">12 Bulan</MenuItem>
          </TextField>
          <TextField
            label="Harga perpanjangan (opsional)"
            type="number"
            value={form.priceNext}
            error={!!errors.priceNext}
            helperText={errors.priceNext}
            slotProps={{ htmlInput: { min: 1, step: 1, inputMode: 'numeric' } }}
            onChange={setField('priceNext')}
          />
          <TextField
            label="Deskripsi"
            multiline
            minRows={2}
            value={form.description}
            error={!!errors.description}
            helperText={errors.description}
            onChange={setField('description')}
          />
          {banner && <Alert tone={banner.tone}>{banner.text}</Alert>}
          <Button type="submit" variant="contained" loading={saving}>
            {editing ? 'Simpan perubahan' : 'Simpan produk'}
          </Button>
        </Stack>
      </Modal>
    </Page>
  );
}
