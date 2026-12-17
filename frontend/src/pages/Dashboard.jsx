import { Box, Paper, Stack, TableCell, TableRow, Typography, useTheme } from '@mui/material';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { svc } from '../api/services';
import { useAsync } from '../hooks/useAsync';
import { AsyncView, Badge, Card, Guide, Page, Table } from '../components/ui';
import { INVOICE_STATUS, rupiah, tanggal } from '../lib/format';

const LEVEL = { high: ['Tinggi', 'red'], medium: ['Sedang', 'yellow'], low: ['Rendah', 'green'] };

function Kpi({ label, value }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 1.5, p: 1.75 }}>
      <Typography color="text.secondary" sx={{ fontSize: 12 }}>{label}</Typography>
      <Typography sx={{ mt: 0.5, fontSize: { xs: 18, sm: 22 }, fontWeight: 700 }}>{value}</Typography>
    </Paper>
  );
}

function LegendLine({ label, dashed }) {
  return (
    <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
      <Box component="i" sx={{ display: 'inline-block', width: 18, borderTop: '3px', borderTopStyle: dashed ? 'dashed' : 'solid', borderColor: dashed ? 'text.secondary' : 'text.primary' }} />
      {label}
    </Box>
  );
}

export default function Dashboard() {
  const theme = useTheme();
  const { divider, text, background, line2 } = theme.palette;
  const s = useAsync(() => Promise.all([svc.summary(), svc.invoices(), svc.predictions()]), []);
  return (
    <Page title="Dashboard Keuangan" sub="Pengingat invoice, pemasukan, dan status pembayaran pelanggan.">
      <Guide id="dashboard">Di sini kamu bisa lihat uang yang sudah masuk, tagihan yang menunggak, dan pelanggan yang berisiko telat bayar.</Guide>
      <AsyncView state={s}>
        {([sum, inv, pred]) => (
          <Stack spacing={2}>
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' } }}>
              {[['Tagihan total', sum.billed], ['Terbayar', sum.paid], ['Menunggak', sum.overdue]].map(([l, v]) => <Kpi key={l} label={l} value={rupiah(v)} />)}
              <Kpi label="Invoice aktif" value={sum.active} />
            </Box>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: '1fr 340px' } }}>
              <Card title="Pemasukan per bulan (juta Rp)">
                <div role="img" aria-label="Grafik garis pemasukan per bulan: terbayar dan menunggak">
                  <ResponsiveContainer width="100%" height={260}>
                    <LineChart data={sum.monthly} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                      <CartesianGrid stroke={divider} vertical={false} />
                      <XAxis dataKey="month" tick={{ fill: text.secondary, fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: text.secondary, fontSize: 12 }} axisLine={false} tickLine={false} domain={[0, (m) => Math.ceil(m) + 1]} />
                      <Tooltip contentStyle={{ background: background.paper, border: `1px solid ${divider}`, borderRadius: 8, color: text.primary, fontSize: 12 }} formatter={(v, n) => [`${Number(v).toFixed(2)} juta`, n]} />
                      <Line type="monotone" dataKey="overdue" name="Menunggak" stroke={line2} strokeWidth={2.5} strokeDasharray="6 5" dot={{ r: 4, fill: background.paper, strokeWidth: 2 }} />
                      <Line type="monotone" dataKey="paid" name="Terbayar" stroke={text.primary} strokeWidth={2.5} dot={{ r: 4, fill: background.paper, strokeWidth: 2 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <Box sx={{ mt: 1, display: 'flex', gap: 2.5, fontSize: 12, color: 'text.secondary' }}>
                  <LegendLine label="Terbayar" />
                  <LegendLine label="Menunggak" dashed />
                </Box>
              </Card>
              <Card title="Prediksi risiko tertunda (Side Quest)">
                <Table heads={['Pelanggan', 'Skor', 'Level']}>
                  {pred.slice(0, 3).map((p) => (
                    <TableRow key={p.customerId}><TableCell>{p.name}</TableCell><TableCell>{p.riskScore}%</TableCell><TableCell><Badge tone={LEVEL[p.level][1]}>{LEVEL[p.level][0]}</Badge></TableCell></TableRow>
                  ))}
                </Table>
              </Card>
            </Box>
            <Card title="Invoice terbaru">
              <Table heads={['Invoice', 'Pelanggan', 'Nominal', 'Tenggat', 'Status']}>
                {inv.slice(0, 5).map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>{i.id}</TableCell><TableCell>{i.customerName}</TableCell><TableCell>{rupiah(i.amount)}</TableCell><TableCell>{tanggal(i.dueDate)}</TableCell>
                    <TableCell><Badge tone={INVOICE_STATUS[i.status][1]}>{INVOICE_STATUS[i.status][0]}</Badge></TableCell>
                  </TableRow>
                ))}
              </Table>
            </Card>
          </Stack>
        )}
      </AsyncView>
    </Page>
  );
}
