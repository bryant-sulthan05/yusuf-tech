import { useMemo, useState } from 'react';
import { Box, Button, Chip, Stack, TextField, Typography } from '@mui/material';
import InputAdornment from '@mui/material/InputAdornment';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import { svc } from '../api/services';
import { errMsg } from '../api/client';
import { useAsync } from '../hooks/useAsync';
import { Alert, AsyncView, Card, Guide, Page } from '../components/ui';
import { useToast } from '../components/Toast';

const EMPTY_FORM = {
  topic: '',
  question: '',
  answer: '',
  keywords: '',
  synonyms: '',
  related_faq: '',
  variations: '',
};

export default function KelolaFaq() {
  const toast = useToast();
  const faqs = useAsync(svc.chatFaqs, []);
  const [form, setForm] = useState(EMPTY_FORM);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);

  const filtered = useMemo(() => {
    const rows = Array.isArray(faqs.data) ? faqs.data : [];
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((item) =>
      [item.faq_id, item.topic, item.question, item.answer, item.keywords, item.synonyms]
        .some((value) => String(value || '').toLowerCase().includes(query)),
    );
  }, [faqs.data, search]);

  const setField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setBanner(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    const question = form.question.trim();
    const answer = form.answer.trim();
    if (question.length < 3 || answer.length < 3) {
      setBanner({ tone: 'red', text: 'Pertanyaan dan jawaban masing-masing minimal 3 karakter.' });
      return;
    }

    setSaving(true);
    const toastId = toast.loading('Menambahkan FAQ dan memperbarui chatbot...');
    try {
      const result = await svc.createChatFaq({
        ...form,
        topic: form.topic.trim(),
        question,
        answer,
        variations: form.variations.split('\n').map((item) => item.trim()).filter(Boolean),
      });
      setForm(EMPTY_FORM);
      setBanner({ tone: 'green', text: `FAQ ${result.faq_id || 'baru'} berhasil disimpan.` });
      toast.success(`FAQ ${result.faq_id || 'baru'} berhasil ditambahkan.`, toastId);
      faqs.reload();
    } catch (error) {
      const message = errMsg(error);
      setBanner({ tone: 'red', text: message });
      toast.error(message, toastId);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page
      title="Kelola FAQ Chatbot"
      sub="Tambah FAQ dengan kategori, kata kunci, sinonim, dan variasi pertanyaan."
    >
      <Guide id="kelola-faq">
        FAQ baru akan masuk ke indeks chatbot saat layanan RAG Python dikonfigurasi.
      </Guide>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: '440px 1fr' } }}>
        <Card title="Tambah FAQ baru">
          <Stack component="form" onSubmit={submit} spacing={1.5}>
            <TextField label="Kategori / topik" value={form.topic} onChange={setField('topic')} />
            <TextField required label="Pertanyaan utama" value={form.question} onChange={setField('question')} />
            <TextField required multiline minRows={4} label="Jawaban" value={form.answer} onChange={setField('answer')} />
            <TextField label="Kata kunci" value={form.keywords} onChange={setField('keywords')} helperText="Pisahkan dengan koma atau titik koma." />
            <TextField label="Sinonim / bahasa gaul" value={form.synonyms} onChange={setField('synonyms')} helperText="Pisahkan dengan titik koma." />
            <TextField label="FAQ terkait" value={form.related_faq} onChange={setField('related_faq')} />
            <TextField multiline minRows={3} label="Variasi pertanyaan" value={form.variations} onChange={setField('variations')} helperText="Satu variasi per baris." />
            {banner && <Alert tone={banner.tone}>{banner.text}</Alert>}
            <Button type="submit" variant="contained" loading={saving} startIcon={<AddIcon />}>
              Simpan FAQ
            </Button>
          </Stack>
        </Card>

        <Card
          title="Daftar FAQ"
          action={
            <TextField
              size="small"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari FAQ..."
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> } }}
            />
          }
        >
          <AsyncView state={faqs}>
            {() => filtered.length === 0 ? (
              <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
                {search ? 'Tidak ada FAQ yang cocok.' : 'Belum ada data FAQ.'}
              </Typography>
            ) : (
              <Stack spacing={1.5}>
                <Typography variant="caption" color="text.secondary">Menampilkan {filtered.length} FAQ</Typography>
                {filtered.map((item, index) => (
                  <Box key={item.faq_id || index} sx={{ border: 1, borderColor: 'divider', borderRadius: 1.5, p: 2 }}>
                    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: 1 }}>
                      {item.faq_id && <Chip size="small" label={item.faq_id} />}
                      {item.topic && <Chip size="small" variant="outlined" label={item.topic} />}
                      {item.is_custom && <Chip size="small" color="success" label="Tambahan Admin" />}
                    </Stack>
                    <Typography fontWeight={600}>{item.question}</Typography>
                    <Typography color="text.secondary" sx={{ mt: 0.5, whiteSpace: 'pre-line' }}>{item.answer}</Typography>
                    {(item.keywords || item.synonyms) && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                        {item.keywords && `Kata kunci: ${item.keywords} `}
                        {item.synonyms && `Sinonim: ${item.synonyms}`}
                      </Typography>
                    )}
                  </Box>
                ))}
              </Stack>
            )}
          </AsyncView>
        </Card>
      </Box>
    </Page>
  );
}
