import { useEffect, useRef, useState } from 'react';
import { Box, Button, Chip, TextField, Typography } from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import { svc } from '../api/services';
import { errMsg } from '../api/client';
import { useAsync } from '../hooks/useAsync';
import { Alert, AsyncView, Card, Guide, Page } from '../components/ui';

const QUICK = ['Berapa harga hosting per bulan?', 'Hosting bisa dipakai untuk beberapa website?', 'Jam operasional CS kapan?'];

const Bubble = ({ bot, children }) => (
  <Box sx={{ display: 'flex', justifyContent: bot ? 'flex-end' : 'flex-start' }}>
    <Box
      sx={(t) => ({
        maxWidth: { xs: '85%', sm: '75%' }, borderRadius: 1.5, px: 1.5, py: 1, fontSize: 14, whiteSpace: 'pre-line',
        bgcolor: bot ? t.palette.tones.green.bg : t.palette.hd, color: bot ? t.palette.tones.green.tx : 'text.primary',
      })}
    >
      {children}
    </Box>
  </Box>
);

export default function Chatbot() {
  const hist = useAsync(svc.chatHistory, []);
  return (
    <Page title="Chatbot WhatsApp" sub="Uji chatbot FAQ hosting dan domain dengan pencarian RAG dan eskalasi ke Owner.">
      <Guide id="chatbot">Bot mencari jawaban di basis FAQ dan mengarahkan pertanyaan di luar cakupan atau yang perlu keputusan Owner.</Guide>
      <AsyncView state={hist}>{(h) => <Chat initial={h} />}</AsyncView>
    </Page>
  );
}

function Chat({ initial }) {
  const [msgs, setMsgs] = useState(initial);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [last, setLast] = useState([...initial].reverse().find((m) => m.role === 'bot') || null);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, sending]);

  const send = async (msg) => {
    const m = (msg ?? text).trim();
    if (!m || sending) return;
    setSending(true); setError(''); setText('');
    setMsgs((l) => [...l, { id: 'tmp', role: 'user', text: m }]);
    try {
      const { user, bot } = await svc.sendChat(m);
      setMsgs((l) => [...l.filter((x) => x.id !== 'tmp'), user, bot]); setLast(bot);
    } catch (e) {
      setMsgs((l) => l.filter((x) => x.id !== 'tmp'));
      setError(errMsg(e)); setText(m);
    } finally { setSending(false); }
  };

  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: '1fr 320px' } }}>
      <Card title="Percakapan (mode uji)">
        <Box aria-live="polite" sx={{ mb: 1.5, display: 'flex', maxHeight: 420, minHeight: 240, flexDirection: 'column', gap: 1.5, overflowY: 'auto' }}>
          {msgs.length === 0 && <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>Belum ada percakapan. Coba salah satu pertanyaan di bawah.</Typography>}
          {msgs.map((m, i) => (
            <Bubble key={m.id + i} bot={m.role === 'bot'}>
              {m.text}
              {m.ownerWhatsappLink && <Box component="a" href={m.ownerWhatsappLink} target="_blank" rel="noreferrer" sx={{ display: 'block', mt: 1, fontWeight: 600, textDecoration: 'underline' }}>Hubungi Owner via WhatsApp</Box>}
            </Bubble>
          ))}
          {sending && <Bubble bot>Bot sedang mengetik...</Bubble>}
          <div ref={end} />
        </Box>
        {error && <Alert tone="red" sx={{ mb: 1.5 }}>{error}</Alert>}
        <Box sx={{ mb: 1.5, display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {QUICK.map((q) => <Chip key={q} label={q} variant="outlined" size="small" clickable disabled={sending} onClick={() => send(q)} />)}
        </Box>
        <Box component="form" sx={{ display: 'flex', gap: 1 }} onSubmit={(e) => { e.preventDefault(); send(); }}>
          <TextField value={text} onChange={(e) => setText(e.target.value)} placeholder="Tulis pesan uji..." slotProps={{ htmlInput: { 'aria-label': 'Pesan uji' } }} />
          <Button type="submit" variant="contained" loading={sending} disabled={!text.trim()} startIcon={<SendIcon />} sx={{ flexShrink: 0 }}>Kirim</Button>
        </Box>
      </Card>
      <Card title="Hasil retrieval RAG">
        {last ? (
          <Box component="dl" sx={{ m: 0, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            <Box><Typography component="dt" color="text.secondary" sx={{ fontSize: 12 }}>Intent terdeteksi</Typography><Typography component="dd" sx={{ m: 0, fontSize: 16, fontWeight: 600 }}>{last.intent}</Typography></Box>
            <Box><Typography component="dt" color="text.secondary" sx={{ fontSize: 12 }}>Confidence</Typography><Typography component="dd" sx={{ m: 0, fontSize: 16, fontWeight: 600 }}>{String(last.confidence).replace('.', ',')}</Typography></Box>
            {last.topics?.length > 0 && <Box><Typography component="dt" color="text.secondary" sx={{ fontSize: 12 }}>Topik FAQ</Typography><Typography component="dd" sx={{ m: 0 }}>{last.topics.map((topic) => `${topic.id} — ${topic.category}`).join(', ')}</Typography></Box>}
            {last.mode && <Box><Typography component="dt" color="text.secondary" sx={{ fontSize: 12 }}>Mode</Typography><Typography component="dd" sx={{ m: 0 }}>{last.mode}</Typography></Box>}
          </Box>
        ) : <Typography color="text.secondary">Kirim pesan dulu untuk melihat hasilnya.</Typography>}
      </Card>
    </Box>
  );
}
