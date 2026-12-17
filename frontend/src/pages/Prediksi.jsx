import { Box, Button, LinearProgress, TableCell, TableRow, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { svc } from '../api/services';
import { useAsync } from '../hooks/useAsync';
import { AsyncView, Badge, Card, Guide, Page, Table } from '../components/ui';

const LEVEL = { high: ['Tinggi', 'red'], medium: ['Sedang', 'yellow'], low: ['Rendah', 'green'] };

export default function Prediksi() {
  const p = useAsync(svc.predictions, []);
  return (
    <Page title="Prediksi (Side Quest)" sub="Perkiraan pelanggan yang berisiko terlambat membayar (hasil tim Data Science)."
      action={<Button variant="outlined" startIcon={<RefreshIcon />} loading={p.loading && !!p.data} onClick={p.reload}>Muat ulang</Button>}>
      <Guide id="prediksi">Skor makin tinggi = makin besar kemungkinan telat bayar. Kirim pengingat lebih awal ke pelanggan berisiko <b>Tinggi</b>.</Guide>
      <Card title="Risiko keterlambatan pembayaran">
        <AsyncView state={p}>
          {(rows) => (
            <Table heads={['Pelanggan', 'Skor risiko', 'Level', 'Alasan']}>
              {rows.map((r) => (
                <TableRow key={r.customerId}>
                  <TableCell>{r.name} <Typography component="span" color="text.secondary" sx={{ fontSize: 'inherit' }}>({r.customerId})</Typography></TableCell>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <LinearProgress variant="determinate" value={r.riskScore} aria-label={`Skor risiko ${r.riskScore}%`} sx={{ width: 96, height: 8, flexShrink: 0 }} />
                      {r.riskScore}%
                    </Box>
                  </TableCell>
                  <TableCell><Badge tone={LEVEL[r.level][1]}>{LEVEL[r.level][0]}</Badge></TableCell>
                  <TableCell sx={{ color: 'text.secondary' }}>{r.reason}</TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </AsyncView>
      </Card>
    </Page>
  );
}
