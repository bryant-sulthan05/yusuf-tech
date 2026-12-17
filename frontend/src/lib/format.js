export const rupiah = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
export const tanggal = (iso, withYear = false) => {
  if (!iso) return '-';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
};
export const waktu = (iso) =>
  new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const INVOICE_STATUS = {
  paid: ['Lunas', 'green'],
  pending: ['Menunggu', 'yellow'],
  overdue: ['Menunggak', 'red'],
};
export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s || '');
