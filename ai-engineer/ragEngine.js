import data from './ragData.js';

const TOP_K = 3;
const MAX_THRESHOLD = 0.55;
const TOKEN_RE = /\.[a-z]{2,}(?:\.[a-z]{2,})*|[a-z0-9_]+/g;
const STOPWORDS = new Set(`apa apakah yang di ke dari untuk dan atau tetapi karena ini itu saya aku kamu anda dia kalian kita kami
kak kakak bang bro gan bos om pak bu mas mbak min mimin admin sis suhu gua gue gw lu lo elu
ya sih dong nih deh kah lah pun kok kan yak mau tanya mohon informasi tolong ada adalah dengan juga saja
nya the a an is halo hai dalam pada oleh sini situ sana belum sudah masih akan lagi paling sekaligus sendiri biar
agar supaya kalau jika misal tiap setiap depan nanti terus lalu tentang sekitar kira sangat memang seperti begitu
begini sampai sekarang besok kemarin benar seumpama umpama seandainya andai misalkan semisal contoh rencana
kebetulan maksud punya milik pribadi model tipe jenis macam soal terkait mengenai seputar`.split(/\s+/));
const QUESTION_TAG_RE = /\b(bisa|sabi|boleh|ada|support|kuat|mampu|standby|naik|nambah|tambah)\s+(ga|gak|gk|ngga|nggak|kaga|kagak|enggak|tidak)\b/g;
const FINAL_TAG_RE = /\s+(ga|gak|gk|ngga|nggak|kaga|kagak|enggak)(\s+(kak|kakak|bang|bg|bro|gan|bos|om|pak|bu|mas|mbak|min|mimin|ya|yah))*\s*\?*$/;
const POST_PAY_RE = /\b(sudah|udah|udh|sdh|habis|abis|setelah|sesudah|selesai|barusan)\s+(melakukan\s+|selesai\s+)?(bayar|pembayaran|payment|transfer|tf|order|lunas)\b/g;
const REQUIRED_SUBJECTS = {
  'FAQ-05': new Set(['panel', 'login', 'kredensial', 'masuk', 'akses', 'pasca_bayar', 'langkah', 'laku', 'lakukan']),
  'FAQ-07': new Set(['subdomain']),
  'FAQ-08': new Set(['wordpress', 'cms', 'blog']),
  'FAQ-10': new Set(['henti', 'berhenti', 'penghentian', 'dihentikan', 'stop', 'lanjut', 'putus', 'lapor', 'melapor', 'biar', 'dibiarkan', 'tutup', 'hapus']),
  'FAQ-11': new Set(['email', 'pesan', 'balas', 'kirim', 'terima', 'inbox', 'webmail']),
  'FAQ-13': new Set(['traffic', 'user', 'pengunjung', 'ramai', 'sama', 'bersamaan', 'concurrent', 'performa', 'mampu', 'kuat', '50', 'padat']),
  'FAQ-14': new Set(['customer', 'service', 'cs', 'operasional', 'kerja', 'buka', 'standby', 'aktif', '24', '7', 'jadwal', 'jam', 'kendala', 'bantu', 'bantuan', 'support', 'gangguan', 'masalah']),
  'FAQ-15': new Set(['flat', 'naik', 'tetap', 'dua', 'kedua', 'mahal', 'selisih', 'beda', 'berbeda', 'tambah', 'menambah', 'ubah']),
  'FAQ-16': new Set(['metode', 'bank', 'dki', 'jago', 'seabank', 'ewallet', 'wallet', 'gopay', 'dana', 'ovo', 'rekening', 'norek', 'dompet', 'lewat', 'transfer']),
  'FAQ-17': new Set(['qris', 'scan', 'barcode']),
};
const SERVICE_CONTEXT_TEXT = `hosting domain server panel website web subdomain ssl database backup bandwidth storage email
wordpress invoice langganan jasa pelayanan layanan perusahaan kerjasama bisnis kantor instansi aplikasi sistem akun klien customer owner
ssh sftp golang python php laravel nextjs reactjs traffic trafik pengunjung user cs operasional perpanjangan perpanjang ekstensi admin
support bantuan kendala kuota pasca_bayar payment kredensial metode bank dki jago seabank ewallet wallet gopay dana ovo
rekening norek qris scan barcode transfer`;
const GREETING_RE = /\b(?:assalamu\s?alaikum(?:\s+warahmatullahi)?(?:\s+wabarakatuh)?|salam(?:\s+sejahtera)?|selamat\s+(?:pagi|siang|sore|malam)|permisi|punten|halo+|hai+|hello|hi|hey|terima\s+kasih|makasih|thanks?|thx)\b/gi;
const GREETING_MESSAGE = 'Halo kak, selamat datang! Ada yang bisa kami bantu seputar hosting dan domain?';
const CLARIFICATION_MESSAGE = 'Maaf kak, saya belum menemukan FAQ yang cukup sesuai. Boleh diperjelas pertanyaannya, misalnya tentang harga, panel, domain, atau hosting?';

function rawTokens(text) {
  return String(text || '').toLowerCase().replace(/https?:\/\/\S+/g, ' ').match(TOKEN_RE) || [];
}

function buildVocabulary() {
  const source = data.faqs.flatMap((faq) => [
    faq.question,
    faq.answer,
    ...faq.keywords,
    ...faq.synonyms,
  ]).concat(data.alerts.ownerTriggers, Object.values(data.slangMap));
  const vocabulary = new Set();
  for (const token of source.flatMap(rawTokens)) {
    const word = token.length >= 6 && token.endsWith('nya') ? token.slice(0, -3) : token;
    if (word.length >= 4 && !word.startsWith('.') && !/^\d+$/.test(word)) vocabulary.add(word);
  }
  return [...vocabulary].sort();
}

const DOMAIN_VOCAB = buildVocabulary();
const DOMAIN_VOCAB_SET = new Set(DOMAIN_VOCAB);
const typoCache = new Map();
const normalizedCache = new Map();
const tokenCache = new Map();

function cacheValue(cache, key, value) {
  if (cache.size >= 5000) cache.clear();
  cache.set(key, value);
  return value;
}

function longestMatch(a, aStart, aEnd, b, bStart, bEnd) {
  let best = { aStart, bStart, size: 0 };
  let previous = new Array(bEnd - bStart + 1).fill(0);
  for (let i = aStart; i < aEnd; i += 1) {
    const current = new Array(previous.length).fill(0);
    for (let j = bStart; j < bEnd; j += 1) {
      if (a[i] === b[j]) {
        const size = previous[j - bStart] + 1;
        current[j - bStart + 1] = size;
        if (size > best.size) best = { aStart: i - size + 1, bStart: j - size + 1, size };
      }
    }
    previous = current;
  }
  return best;
}

function sequenceRatio(a, b) {
  const pending = [[0, a.length, 0, b.length]];
  let matches = 0;
  while (pending.length) {
    const [aStart, aEnd, bStart, bEnd] = pending.pop();
    const block = longestMatch(a, aStart, aEnd, b, bStart, bEnd);
    if (!block.size) continue;
    matches += block.size;
    pending.push(
      [block.aStart + block.size, aEnd, block.bStart + block.size, bEnd],
      [aStart, block.aStart, bStart, block.bStart],
    );
  }
  return 2 * matches / (a.length + b.length);
}

function correctToken(value) {
  if (typoCache.has(value)) return typoCache.get(value);
  const slang = data.slangMap;
  let token = value;
  if (slang[token]) {
    return cacheValue(typoCache, value, slang[token]);
  }
  if (token.length >= 6 && token.endsWith('nya') && !token.startsWith('.')) {
    token = token.slice(0, -3);
    if (slang[token]) return cacheValue(typoCache, value, slang[token]);
  }
  if (DOMAIN_VOCAB_SET.has(token) || STOPWORDS.has(token) || token.length < 4 || token.startsWith('.') || /^\d+$/.test(token)) {
    return cacheValue(typoCache, value, token);
  }
  if (token.length >= 6 && token.endsWith('in')) {
    const base = token.slice(0, -2);
    if (slang[base] || DOMAIN_VOCAB_SET.has(base)) return cacheValue(typoCache, value, slang[base] || base);
  }
  if (token.length >= 6 && token.startsWith('nge')) {
    const base = token.slice(3);
    if (slang[base] || DOMAIN_VOCAB_SET.has(base)) return cacheValue(typoCache, value, slang[base] || base);
  }

  let closest = '';
  let closestRatio = 0.8;
  for (const candidate of DOMAIN_VOCAB) {
    if (candidate[0] !== token[0] || Math.abs(candidate.length - token.length) > 2) continue;
    const ratio = sequenceRatio(token, candidate);
    if (ratio > closestRatio) {
      closest = candidate;
      closestRatio = ratio;
    }
  }
  const corrected = closest ? slang[closest] || closest : token;
  return cacheValue(typoCache, value, corrected);
}

function normalizeText(text) {
  const raw = String(text || '').toLowerCase().replace(/https?:\/\/\S+/g, ' ');
  if (normalizedCache.has(raw)) return normalizedCache.get(raw);
  const prepared = raw
    .replace(POST_PAY_RE, 'pasca_bayar $3')
    .replace(QUESTION_TAG_RE, '$1')
    .replace(FINAL_TAG_RE, ' ');
  const normalized = (prepared.match(TOKEN_RE) || [])
    .map((token) => correctToken(token.startsWith('.') ? token : token.replace(/([a-z])\1{2,}/g, '$1')))
    .filter(Boolean)
    .join(' ');
  return cacheValue(normalizedCache, raw, normalized);
}

function tokenize(text, removeStopwords = true) {
  const normalized = normalizeText(text);
  const cacheKey = `${removeStopwords ? '1' : '0'}:${normalized}`;
  if (tokenCache.has(cacheKey)) return tokenCache.get(cacheKey);
  const tokens = (normalized.match(TOKEN_RE) || [])
    .flatMap((token) => (data.slangMap[token] ?? token).split(/\s+/))
    .filter((token) => token && (!removeStopwords || !STOPWORDS.has(token)));
  return cacheValue(tokenCache, cacheKey, tokens);
}

function buildIndex(excludedQuestion = null) {
  const docs = data.faqs.map((faq) => {
    const trainingQuestions = data.trainingQuestions
      .filter((item) => item.faqId === faq.id && item.question !== excludedQuestion)
      .map((item) => item.question);
    const text = [
      faq.question,
      faq.answer,
      ...faq.keywords,
      ...faq.keywords,
      ...faq.synonyms,
      ...faq.synonyms,
      ...trainingQuestions,
    ].join(' ');
    const counts = new Map();
    const tokens = tokenize(text);
    for (const token of tokens) counts.set(token, (counts.get(token) || 0) + 1);
    return { counts, length: tokens.length };
  });
  const averageLength = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length;
  const frequencies = new Map();
  for (const doc of docs) {
    for (const token of doc.counts.keys()) frequencies.set(token, (frequencies.get(token) || 0) + 1);
  }
  const idf = new Map([...frequencies].map(([token, count]) => [
    token,
    Math.log(1 + (docs.length - count + 0.5) / (count + 0.5)),
  ]));
  return { docs, averageLength, idf };
}

function search(query, index = INDEX) {
  const queryTokens = tokenize(query);
  const allQueryTokens = new Set([...tokenize(query, false), ...queryTokens]);
  const scores = index.docs.map(({ counts, length }, faqIndex) => {
    let score = 0;
    for (const token of queryTokens) {
      const frequency = counts.get(token) || 0;
      const idf = index.idf.get(token);
      if (!frequency || idf === undefined) continue;
      score += idf * frequency * 2.5 / (
        frequency + 1.5 * (1 - 0.75 + 0.75 * length / index.averageLength)
      );
    }
    const required = REQUIRED_SUBJECTS[data.faqs[faqIndex].id];
    return required && ![...allQueryTokens].some((token) => required.has(token))
      ? score * 0.15
      : score;
  });
  const maxScore = Math.max(...scores, 0);
  const ranked = scores.map((score, faqIndex) => {
    const faq = data.faqs[faqIndex];
    return { faq, score: maxScore ? score / maxScore : 0, bm25: score };
  }).sort((a, b) => b.score - a.score).slice(0, TOP_K);
  const topIndex = data.faqs.indexOf(ranked[0].faq);
  return { confidence: coverage(queryTokens, topIndex, index), results: ranked };
}

function coverage(queryTokens, faqIndex, index) {
  const document = index.docs[faqIndex];
  const tokens = queryTokens.filter((token) => index.idf.has(token) || token.length >= 3);
  if (!tokens.length) return 0;
  const matched = tokens.filter((token) => index.idf.has(token) && document.counts.has(token));
  const hit = matched.reduce((sum, token) => sum + index.idf.get(token), 0);
  const hasAnchor = matched.some((token) => index.idf.get(token) >= 1.2);
  const strongIntent = (hasAnchor && matched.length >= 2) || (hit >= 1.5 && matched.length >= 2);
  const missWeight = strongIntent ? 0.25 * Math.max(...index.idf.values()) : Math.max(...index.idf.values());
  const total = hit + tokens.reduce((sum, token) => (
    sum + (document.counts.has(token) ? 0 : missWeight)
  ), 0);
  return total ? hit / total : 0;
}

const INDEX = buildIndex();
const OWNER_TRIGGER_PHRASES = data.alerts.ownerTriggers
  .filter((phrase) => phrase.includes(' '))
  .map(normalizeText);
const OWNER_TRIGGER_TOKENS = new Set(data.alerts.ownerTriggers
  .filter((phrase) => !phrase.includes(' '))
  .flatMap((phrase) => tokenize(phrase, false)));
const SERVICE_CONTEXT_TOKENS = new Set(tokenize(SERVICE_CONTEXT_TEXT, false));

function findOwnerTriggers(query) {
  const normalized = ` ${normalizeText(query)} `;
  const tokens = new Set(tokenize(query, false));
  const phrases = OWNER_TRIGGER_PHRASES.filter((phrase) => normalized.includes(` ${phrase} `));
  return [...new Set([...phrases, ...tokens].filter((value) =>
    phrases.includes(value) || OWNER_TRIGGER_TOKENS.has(value)))];
}

function isServiceContext(query) {
  const tokens = new Set(tokenize(query, false));
  return [...tokens].some((token) => SERVICE_CONTEXT_TOKENS.has(token) || OWNER_TRIGGER_TOKENS.has(token));
}

function calibrateThreshold() {
  const inScopeScores = data.trainingQuestions.map(({ question }) => (
    search(question, buildIndex(question)).confidence
  ));
  const outOfScopeQuestions = data.outOfScopeTrainingQuestions
    .filter((question) => findOwnerTriggers(question).length === 0);
  const outOfScopeScores = (outOfScopeQuestions.length ? outOfScopeQuestions : data.outOfScopeTrainingQuestions)
    .map((question) => search(question).confidence);
  const candidates = [...new Set([...inScopeScores, ...outOfScopeScores])].sort((a, b) => a - b);
  let threshold = candidates[0] || 0;
  let bestAccuracy = -1;
  for (const candidate of candidates) {
    const accuracy = (
      inScopeScores.filter((score) => score >= candidate).length / inScopeScores.length
      + outOfScopeScores.filter((score) => score < candidate).length / outOfScopeScores.length
    ) / 2;
    if (accuracy > bestAccuracy) {
      threshold = candidate;
      bestAccuracy = accuracy;
    }
  }
  return Math.min(MAX_THRESHOLD, threshold);
}

const FAQ_THRESHOLD = calibrateThreshold();

function result(text, intent, confidence, extra = {}) {
  return { text, intent, confidence: Number(confidence.toFixed(3)), ...extra };
}

export function answerWithRag(input) {
  let query = String(input || '');
  const hasGreeting = [...query.matchAll(GREETING_RE)].length > 0;
  const retrievalQuery = query.replace(GREETING_RE, ' ').trim();

  if (hasGreeting && tokenize(retrievalQuery).length === 0) {
    return result(GREETING_MESSAGE, 'GREETING', 1, { mode: 'sapaan', source: 'SAPAAN', topics: [] });
  }
  if (hasGreeting) query = retrievalQuery;

  const retrieval = search(query);
  const ownerTriggers = findOwnerTriggers(query);
  if (!isServiceContext(query)) {
    return result(data.alerts.outOfContextMessage, 'OUT_OF_CONTEXT', retrieval.confidence, {
      mode: 'alert_out_of_context',
      source: 'ALERT-01',
      topics: [],
    });
  }

  if (ownerTriggers.length) {
    return result(data.alerts.ownerHandoffMessage, 'OWNER_HANDOFF', retrieval.confidence, {
      mode: 'alert_owner_wa',
      source: 'ALERT-02',
      topics: [],
      ownerWhatsappLink: data.alerts.ownerWhatsappLink,
      ownerWhatsappNumber: data.alerts.ownerWhatsappNumber,
    });
  }

  if (retrieval.confidence < FAQ_THRESHOLD) {
    return result(CLARIFICATION_MESSAGE, 'NEEDS_CLARIFICATION', retrieval.confidence, {
      mode: 'clarification',
      source: 'FAQ_MATCH_WEAK',
      topics: [],
    });
  }

  const topFaq = retrieval.results[0].faq;
  return result(topFaq.answer, 'IN_SCOPE_FAQ', retrieval.confidence, {
    mode: 'ekstraktif',
    source: topFaq.id,
    topics: [{ id: topFaq.id, category: topFaq.category }],
  });
}
