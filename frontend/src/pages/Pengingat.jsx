import { useState } from 'react';
import { Box, Button, Stack, TableCell, TableRow, Typography } from '@mui/material';
import { svc } from '../api/services';
import { errMsg } from '../api/client';
import { useAsync } from '../hooks/useAsync';
import { Alert, AsyncView, Badge, Card, EmptyState, Guide, Page, Table, Tabs } from '../components/ui';
import { useToast } from '../components/Toast';
import { rupiah, tanggal, waktu } from '../lib/format';

const SEND = { sent: ['Terkirim', 'green'], pending: ['Menunggu', 'yellow'], failed: ['Gagal kirim', 'red'] };
const ACT = { suspend: ['Suspend', 'red'], unsuspend: ['Unsuspend', 'blue'] };
const RES = { success: ['Berhasil', 'green'], failed: ['Gagal', 'red'], processing: ['Diproses', 'yellow'] };
const actionInfo = (action) => ACT[String(action || '').toLowerCase()] || [action || 'Aksi lain', 'gray'];
const resultInfo = (result) => RES[String(result || '').toLowerCase()] || [result || 'Tidak diketahui', 'gray'];

const Dash = () => <Typography component="span" color="text.secondary">—</Typography>;

export default function Pengingat() {
  const toast = useToast();
  const [tab, setTab] = useState('email');
  const rem = useAsync(svc.reminders, []);
  const logs = useAsync(() => Promise.all([svc.suspendLogs(), svc.settings()]), []);
  const [busy, setBusy] = useState(null);
  const [failMsg, setFailMsg] = useState('');

  const send = async (r) => {
    setBusy(r.id); setFailMsg('');
    const t = toast.loading(`Mengirim pengingat ke ${r.customerName}...`);
    try { await svc.sendReminder(r.id); toast.success(`Berhasil: pengingat terkirim ke ${r.email}.`, t); }
    catch (e) { const m = errMsg(e); setFailMsg(m); toast.error(m, t); }
    finally { setBusy(null); rem.reload(); }
  };

  return (
    <Page title="Pengingat & Suspend" sub="Pengingat email sebelum jatuh tempo dan suspend/unsuspend otomatis via API cPanel.">
      <Guide id="pengingat">Pengingat dikirim otomatis lewat email. Kalau ada yang <b>Gagal kirim</b>, perbaiki email pelanggan di menu Pelanggan lalu klik <b>Kirim manual</b>.</Guide>
      <Tabs tabs={[['email', 'Pengingat email'], ['suspend', 'Suspend / Unsuspend']]} value={tab} onChange={(nextTab) => { setTab(nextTab); if (nextTab === 'suspend') logs.reload(); }} />
      {tab === 'email' ? (
        <Card title="Pengingat pembayaran (email)">
          <AsyncView state={rem}>
            {(rows) => rows.length === 0 ? <EmptyState text="Tidak ada pengingat yang perlu dikirim." /> : (
              <Stack spacing={1.5}>
                <Table heads={['Pelanggan', 'Invoice', 'Jatuh tempo', 'Nominal', 'Status kirim', 'Aksi']}>
                  {rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>{r.customerName} <Typography component="span" color="text.secondary" sx={{ fontSize: 'inherit' }}>({r.customerId})</Typography></TableCell>
                      <TableCell>{r.invoiceId}</TableCell><TableCell>{tanggal(r.dueDate, true)}</TableCell><TableCell>{rupiah(r.amount)}</TableCell>
                      <TableCell><Badge tone={SEND[r.status][1]}>{SEND[r.status][0]}</Badge></TableCell>
                      <TableCell>{r.status === 'sent' ? <Dash /> : <Button variant="outlined" size="small" loading={busy === r.id} onClick={() => send(r)}>Kirim manual</Button>}</TableCell>
                    </TableRow>
                  ))}
                </Table>
                {(failMsg || rows.some((r) => r.status === 'failed')) && (
                  <Alert tone="red">{failMsg || 'Ada pengingat yang gagal dikirim. Periksa email pelanggan atau kirim manual.'}</Alert>
                )}
              </Stack>
            )}
          </AsyncView>
        </Card>
      ) : (
        <Card title="Log suspend / unsuspend (cPanel API)">
          <AsyncView state={logs}>
            {([rows, st]) => (
              <Stack spacing={1.5}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, fontSize: 13, color: 'text.secondary' }}>
                  Masa tenggang: <Badge tone="blue">{st?.suspend?.graceDays ?? '—'} hari</Badge> Auto-suspend: <Badge tone={st?.suspend?.autoSuspend ? 'green' : 'gray'}>{st?.suspend?.autoSuspend ? 'Aktif' : 'Nonaktif'}</Badge>
                  <Typography component="span" sx={{ fontSize: 12 }}>(ubah di menu Pengaturan)</Typography>
                  <Button size="small" onClick={() => logs.reload()}>Muat ulang log</Button>
                </Box>
                {rows.some((l) => l.result === 'failed') && <Alert tone="yellow">Ada aksi yang gagal. Biasanya token API cPanel salah — periksa di menu Pengaturan.</Alert>}
                <Table heads={['Waktu', 'Akun hosting', 'Aksi', 'Hasil', 'Keterangan']}>
                  {rows.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{waktu(l.at)}</TableCell><TableCell>{l.account}</TableCell>
                      <TableCell><Badge tone={actionInfo(l.action)[1]}>{actionInfo(l.action)[0]}</Badge></TableCell>
                      <TableCell><Badge tone={resultInfo(l.result)[1]}>{resultInfo(l.result)[0]}</Badge></TableCell><TableCell>{l.note || '—'}</TableCell>
                    </TableRow>
                  ))}
                </Table>
              </Stack>
            )}
          </AsyncView>
        </Card>
      )}
    </Page>
  );
}
