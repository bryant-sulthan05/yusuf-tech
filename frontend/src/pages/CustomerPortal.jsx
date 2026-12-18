import { Badge, Box, Button, Container, Divider, Drawer, IconButton, Stack, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import ArrowForward from '@mui/icons-material/ArrowForward';
import Bolt from '@mui/icons-material/Bolt';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import CloudOutlined from '@mui/icons-material/CloudOutlined';
import CreditCard from '@mui/icons-material/CreditCard';
import Dns from '@mui/icons-material/Dns';
import Headphones from '@mui/icons-material/Headphones';
import Public from '@mui/icons-material/Public';
import PersonOutline from '@mui/icons-material/PersonOutline';
import Verified from '@mui/icons-material/Verified';
import VerifiedUser from '@mui/icons-material/VerifiedUser';
import WhatsApp from '@mui/icons-material/WhatsApp';
import Send from '@mui/icons-material/Send';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import ShoppingCartOutlined from '@mui/icons-material/ShoppingCartOutlined';
import { customerAuth, errMsg } from '../api/client';
import { svc } from '../api/services';
import { colors, customerTheme } from '../lib/customerTheme';
import { METHOD_PARTNER_LOGOS } from '../components/PaymentLogos';

// Nomor bot WhatsApp (format internasional, tanpa 0 di depan)
const WA_LINK = 'https://wa.me/6285353723420';
const WA_NUMBER = '0853-5372-3420';
const CART_STORAGE_KEY = 'yusuftech_customer_cart_v1';

const BENEFITS = [
  ['Backup mingguan', 'Database dicadangkan setiap minggu.', VerifiedUser],
  ['Website lebih aman', 'SSL gratis untuk melindungi koneksi website.', Verified],
  ['Siap untuk project', 'Storage 10GB dan bandwidth unlimited.', Bolt],
  ['Banyak pilihan teknologi', 'Dukungan WordPress dan beragam bahasa pemrograman.', Public],
];

const SERVICES = [
  {
    icon: Dns,
    title: 'Web Hosting',
    description: 'Jalankan website dan project dengan storage 10GB, SSL gratis, dan backup database mingguan.',
    label: 'Langganan Sekarang',
  },
  {
    icon: Public,
    title: 'Domain',
    description: 'Gunakan nama domain sendiri untuk identitas online yang lebih profesional.',
    label: 'Langganan Sekarang',
  },
  {
    icon: Headphones,
    title: 'Bantuan pelanggan',
    description: 'Butuh bantuan? Tanya bot kami lewat WhatsApp.',
    label: 'Hari kerja · 07.00–18.00 WIB',
  },
];

const gutter = { px: { xs: 2, sm: 3, lg: 4 } };
const waLink = { href: WA_LINK, target: '_blank', rel: 'noreferrer' };
const PACKAGE_FEATURES = [
  ['Storage', '10GB'], ['Bandwidth', 'Unlimited'], ['SSL', 'Gratis'],
  ['Backup database', 'Mingguan'], ['Email profesional + domain', 'Termasuk'],
  ['WordPress & beragam bahasa', 'Didukung'],
];
const PAYMENT_LOGOS = [...new Set(Object.values(METHOD_PARTNER_LOGOS).flat())];
const formatRp = (amount) => `Rp${Number(amount || 0).toLocaleString('id-ID')}`;

function readCart() {
  try {
    const value = JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) || '[]');
    return Array.isArray(value)
      ? value.filter((item) => item?.productId && ['domain', 'hosting'].includes(item.type))
      : [];
  } catch {
    return [];
  }
}

function Reveal({ children, delay = 0 }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.unobserve(node); }
    }, { threshold: 0.12, rootMargin: '0px 0px -28px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <Box ref={ref} sx={{ opacity: visible ? 1 : 0, transform: visible ? 'translateY(0)' : 'translateY(20px)', transition: `opacity 600ms ease ${delay}ms, transform 600ms cubic-bezier(.2,.7,.2,1) ${delay}ms`, '@media (prefers-reduced-motion: reduce)': { opacity: 1, transform: 'none', transition: 'none' } }}>{children}</Box>;
}

export default function CustomerPortal() {
  const [cart, setCart] = useState(readCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  useEffect(() => {
    let active = true;
    svc.catalog()
      .then((items) => { if (active) setCatalog(Array.isArray(items) ? items : []); })
      .catch((error) => { if (active) setCatalogError(errMsg(error)); })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, []);

  const domainProducts = catalog
    .filter((item) => item.type === 'domain')
    .sort((a, b) => Number(a.priceStart) - Number(b.priceStart) || a.name.localeCompare(b.name))
    .slice(0, 5);
  const hostingProduct = catalog
    .filter((item) => item.type === 'hosting')
    .sort((a, b) => Number(a.priceStart) - Number(b.priceStart))[0];

  useEffect(() => {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (catalogLoading || catalogError) return;
    const productIds = new Set(catalog.map((item) => String(item.id)));
    setCart((items) => items.filter((item) => productIds.has(String(item.productId))));
  }, [catalog, catalogError, catalogLoading]);

  useEffect(() => {
    const syncCart = (event) => {
      if (event.key === CART_STORAGE_KEY) setCart(readCart());
    };
    window.addEventListener('storage', syncCart);
    return () => window.removeEventListener('storage', syncCart);
  }, []);

  const addToCart = (item) => {
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setCart((items) => [...items, { ...item, id }]);
    setCartOpen(true);
  };
  const removeFromCart = (id) => setCart((items) => items.filter((item) => item.id !== id));
  const cartTotal = cart.reduce((sum, item) => sum + Number(item.price || 0), 0);

  return (
    <ThemeProvider theme={customerTheme}>
      <Box sx={{ minHeight: '100vh', bgcolor: colors.slate50, color: 'text.primary' }}>
        {/* Header */}
        <Box component="header" sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: colors.slate50 }}>
          <Container maxWidth="lg" sx={{ ...gutter, minHeight: 72, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: { xs: 1, sm: 2 } }}>
            <Stack component="a" href="/customer" aria-label="YusufTech Cloud beranda" direction="row" alignItems="center" spacing={{ xs: 1, sm: 1.5 }} sx={{ color: 'text.primary', textDecoration: 'none', flexShrink: 0 }}>
              <Box sx={{ display: 'grid', placeItems: 'center', width: 42, height: 42, borderRadius: 1.5, bgcolor: 'primary.main', color: '#fff' }}>
                <CloudOutlined fontSize="small" />
              </Box>
              <Box>
                <Typography noWrap fontWeight={700} letterSpacing="-0.01em" lineHeight={1.3}>YusufTech Cloud</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>Hosting untuk tumbuh</Typography>
              </Box>
            </Stack>

            <Stack component="nav" direction="row" alignItems="center" spacing={{ xs: 0.25, sm: 1 }} sx={{ flexShrink: 0 }}>
              <Stack direction="row" spacing={0.5} sx={{ display: { xs: 'none', md: 'flex' } }}>
                <Button component="a" href="#harga-domain" color="inherit" size="small">Harga</Button>
                <Button component="a" href="#bantuan" color="inherit" size="small">Bantuan</Button>
              </Stack>
              <Button
                component="a"
                href="#metode-pembayaran"
                color="inherit"
                size="small"
                startIcon={<CreditCard fontSize="small" />}
                sx={{ minWidth: { xs: 36, sm: 'auto' }, px: { xs: 1, sm: 1.5 }, '& .MuiButton-startIcon': { mr: { xs: 0, sm: 1 } } }}
              >
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Pembayaran</Box>
              </Button>
              <Button component="a" href="/customer/account" color="inherit" size="small" startIcon={<PersonOutline fontSize="small" sx={{ display: { xs: 'block', sm: 'none' } }} />} sx={{ minWidth: { xs: 36, sm: 'auto' }, px: { xs: 1, sm: 1.5 } }}>
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>{customerAuth.get() ? 'Akun & invoice' : 'Masuk'}</Box>
              </Button>
              <IconButton aria-label={`Keranjang, ${cart.length} item`} onClick={() => setCartOpen(true)} color="primary" size="small">
                <Badge badgeContent={cart.length} color="error"><ShoppingCartOutlined /></Badge>
              </IconButton>
              <Button component="a" {...waLink} aria-label="Hubungi kami lewat WhatsApp" variant="contained" color="success" size="small" startIcon={<WhatsApp fontSize="small" />} disableElevation sx={{ minWidth: { xs: 36, sm: 'auto' }, width: { xs: 36, sm: 'auto' }, height: 36, px: { xs: 1, sm: 1.5 }, '& .MuiButton-startIcon': { mr: { xs: 0, sm: 1 } } }}>
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>WhatsApp</Box>
              </Button>
            </Stack>
          </Container>
        </Box>

        <Drawer anchor="right" open={cartOpen} onClose={() => setCartOpen(false)}>
          <Box sx={{ width: { xs: 'min(100vw, 380px)', sm: 400 }, p: 3 }} role="presentation">
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
              <Typography component="h2" sx={{ fontSize: 20, fontWeight: 800 }}>Keranjang ({cart.length})</Typography>
              <IconButton aria-label="Tutup keranjang" onClick={() => setCartOpen(false)}><span aria-hidden="true">×</span></IconButton>
            </Stack>
            <Divider />
            {cart.length === 0 ? (
              <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>Keranjangmu masih kosong.</Typography>
            ) : (
              <>
                <Stack spacing={1.5} sx={{ py: 2, maxHeight: '55vh', overflowY: 'auto' }}>
                  {cart.map((item) => (
                    <Stack key={item.id} direction="row" alignItems="center" spacing={1.5} sx={{ p: 1.5, border: 1, borderColor: 'divider', borderRadius: 1.5 }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontSize: 14, fontWeight: 700 }}>{item.name}</Typography>
                        <Typography sx={{ mt: 0.25, fontSize: 12, color: 'text.secondary' }}>{formatRp(item.price)} / {item.duration}</Typography>
                      </Box>
                      <IconButton aria-label={`Hapus ${item.name}`} size="small" onClick={() => removeFromCart(item.id)} color="error"><DeleteOutline fontSize="small" /></IconButton>
                    </Stack>
                  ))}
                </Stack>
                <Divider />
                <Stack direction="row" justifyContent="space-between" sx={{ py: 2 }}>
                  <Typography fontWeight={700}>Total</Typography><Typography fontWeight={700}>{formatRp(cartTotal)}</Typography>
                </Stack>
                <Button fullWidth variant="contained" color="secondary" disableElevation onClick={() => { const firstItem = cart[0]; const productId = firstItem.productId ? `&product_id=${encodeURIComponent(firstItem.productId)}` : ''; window.location.href = `/pembayaran?layanan=${firstItem.type === 'domain' ? 'domain' : 'hosting'}${productId}`; }}>
                  Lanjut ke pembayaran
                </Button>
                <Typography sx={{ mt: 1, fontSize: 12, color: 'text.secondary', textAlign: 'center' }}>Checkout dilakukan per layanan; item lain tetap tersimpan.</Typography>
              </>
            )}
          </Box>
        </Drawer>

        <main>
          {/* Hero */}
          <Box component="section" sx={{ bgcolor: colors.slate100, color: 'text.primary', overflow: 'hidden' }}>
            <Container
              maxWidth="lg"
              sx={{
                ...gutter,
                py: { xs: 8, md: 12 },
                display: 'grid',
                alignItems: 'center',
                gap: { xs: 6, md: 8 },
                gridTemplateColumns: { xs: '1fr', md: '1.05fr .95fr' },
              }}
            >
              <Box>
                <Typography component="h1" sx={{ maxWidth: 650, fontSize: { xs: 36, sm: 52, lg: 60 }, fontWeight: 800, lineHeight: 1.08, letterSpacing: '-0.02em' }}>
                  Website kamu, siap melaju.
                </Typography>
                <Typography sx={{ mt: 3, maxWidth: 560, fontSize: { xs: 16, sm: 18 }, lineHeight: 1.8, color: colors.slate600 }}>
                  Hosting andal dengan fitur penting untuk mulai membangun, menjalankan, dan mengembangkan website.
                </Typography>
                <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1.5} sx={{ mt: 4 }}>
                  <Button component="a" href="#layanan" variant="contained" color="primary" size="large" endIcon={<ArrowForward />} disableElevation>
                    Lihat layanan
                  </Button>
                  <Button component="a" {...waLink} variant="contained" color="success" size="large" startIcon={<WhatsApp />} disableElevation>
                    Chat via WhatsApp
                  </Button>
                </Stack>
                <Stack direction="row" flexWrap="wrap" useFlexGap columnGap={3} rowGap={1.5} sx={{ mt: 4, fontSize: 14, color: colors.slate600 }}>
                  {['SSL gratis', 'Backup database mingguan', 'Support banyak teknologi'].map((item) => (
                    <Stack key={item} direction="row" alignItems="center" spacing={1}>
                      <CheckCircleOutline sx={{ fontSize: 17, color: colors.emerald300 }} />
                      <span>{item}</span>
                    </Stack>
                  ))}
                </Stack>
              </Box>

              {/* Kartu paket */}
              <Box sx={{ p: { xs: 3, sm: 4 }, borderRadius: 2, border: '1px solid rgba(255,255,255,.1)', bgcolor: colors.navy, color: '#fff', boxShadow: 6 }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
                  <Stack direction="row" alignItems="center" spacing={1.5}>
                    <Box sx={{ display: 'grid', placeItems: 'center', p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(129,140,248,.2)', color: '#c7d2fe' }}>
                      <Dns fontSize="small" />
                    </Box>
                    <Box>
                      <Typography fontWeight={700}>Paket Hosting</Typography>
                      <Typography variant="caption" sx={{ color: colors.slate400 }}>Semua kebutuhan website</Typography>
                    </Box>
                  </Stack>
                  <Box sx={{ px: 1.5, py: 0.5, borderRadius: 99, bgcolor: 'rgba(52,211,153,.1)', color: '#a7f3d0', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
                    Siap digunakan
                  </Box>
                </Stack>
                <Box sx={{ my: 3, borderTop: '1px solid rgba(255,255,255,.1)' }} />
                <Typography variant="body2" sx={{ color: colors.slate400 }}>Mulai dari</Typography>
                <Typography sx={{ mt: 0.5, fontSize: { xs: 36, sm: 40 }, fontWeight: 800, letterSpacing: '-0.02em' }}>
                  Rp35.000
                  <Box component="span" sx={{ ml: 1, fontSize: 15, fontWeight: 500, letterSpacing: 0, color: colors.slate400 }}>/ bulan</Box>
                </Typography>
                <Stack spacing={1.5} sx={{ mt: 3, p: 2.5, borderRadius: 1.5, bgcolor: 'rgba(2,6,23,.5)' }}>
                  {['Storage 10GB', 'Bandwidth unlimited', 'Email profesional + domain', 'Dukungan SSL gratis'].map((item) => (
                    <Stack key={item} direction="row" alignItems="center" spacing={1} sx={{ fontSize: 14, color: colors.slate200 }}>
                      <CheckCircleOutline sx={{ fontSize: 18, color: colors.emerald300 }} />
                      <span>{item}</span>
                    </Stack>
                  ))}
                </Stack>
                <Button component="a" href="/customer#metode-pembayaran" fullWidth variant="contained" color="secondary" size="large" endIcon={<ArrowForward />} disableElevation sx={{ mt: 3 }}>
                  Lihat metode pembayaran
                </Button>
              </Box>
            </Container>

            <Box sx={{ borderTop: 1, borderColor: 'divider' }}>
              <Container maxWidth="lg" sx={{ ...gutter, py: 3, display: 'grid', gap: 2, textAlign: 'center', gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' } }}>
                {[['10GB', 'Storage'], ['Unlimited', 'Bandwidth'], ['Gratis', 'SSL'], ['Mingguan', 'Backup database']].map(([value, label]) => (
                  <Box key={label}>
                    <Typography fontWeight={700}>{value}</Typography>
                    <Typography variant="caption" sx={{ color: colors.slate400 }}>{label}</Typography>
                  </Box>
                ))}
              </Container>
            </Box>
          </Box>

          {/* Harga domain */}
          <Box component="section" id="harga-domain" sx={{ scrollMarginTop: 80, py: { xs: 6, md: 7 } }}>
            <Container maxWidth="lg" sx={{ ...gutter, display: 'grid', alignItems: 'center', gap: { xs: 4, md: 8 }, gridTemplateColumns: { xs: '1fr', md: '1.15fr .85fr' } }}>
              <Reveal>
                <Box>
                  <Typography component="h2" sx={{ fontSize: { xs: 28, sm: 34 }, fontWeight: 800, letterSpacing: '-0.02em' }}>Cari domain untuk websitemu</Typography>
                  <Typography color="text.secondary" sx={{ mt: 1.5, maxWidth: 460, fontSize: 14, lineHeight: 1.75 }}>
                    Pilih nama domain yang cocok untuk website pertamamu. Harga domain dibayar per tahun.
                  </Typography>
                  <Button component="a" href="/pembayaran?layanan=domain" variant="contained" color="secondary" size="small" endIcon={<ArrowForward />} disableElevation sx={{ mt: 2.5 }}>
                    Pesan domain
                  </Button>
                </Box>
              </Reveal>
              <Reveal delay={120}>
                <Box>
                  <Typography sx={{ pb: 0.75, borderBottom: 1, borderColor: colors.slate500, fontSize: 14, fontWeight: 700 }}>Harga domain per tahun</Typography>
                  {catalogLoading && <Typography sx={{ py: 2, fontSize: 13 }} color="text.secondary">Memuat harga domain...</Typography>}
                  {!catalogLoading && catalogError && <Typography sx={{ py: 2, fontSize: 13 }} color="error">{catalogError}</Typography>}
                  {!catalogLoading && !catalogError && domainProducts.length === 0 && <Typography sx={{ py: 2, fontSize: 13 }} color="text.secondary">Belum ada produk domain yang tersedia.</Typography>}
                  {domainProducts.map((item) => (
                    <Stack key={item.id} direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ py: 0.5, borderBottom: 1, borderColor: 'divider' }}>
                      <Typography sx={{ flex: 1, fontSize: 13 }}>{item.name}</Typography>
                      <Typography sx={{ fontSize: 13, fontWeight: 700 }}>{formatRp(item.priceStart)}</Typography>
                      <Button size="small" color="secondary" onClick={() => addToCart({ productId: item.id, type: 'domain', name: item.name, price: Number(item.priceStart), duration: item.duration || '12 Bulan' })} sx={{ minWidth: 0, ml: 1 }}>Tambah</Button>
                    </Stack>
                  ))}
                  <Typography sx={{ mt: 0.75, fontSize: 11, color: 'text.secondary' }}>Menampilkan 5 domain termurah yang tersedia.</Typography>
                </Box>
              </Reveal>
            </Container>
          </Box>

          {/* Paket hosting */}
          <Box component="section" id="layanan" sx={{ scrollMarginTop: 80, bgcolor: colors.indigo50, py: { xs: 6, md: 7 } }}>
            <Container maxWidth="lg" sx={{ ...gutter, display: 'grid', alignItems: 'start', gap: { xs: 4, md: 8 }, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
              <Reveal>
                <Box>
                  <Typography component="h2" sx={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>Paket Web Hosting</Typography>
                  {hostingProduct ? <Typography sx={{ mt: 1, color: colors.indigo700, fontWeight: 700 }}>{formatRp(hostingProduct.priceStart)} / {hostingProduct.duration || '1 Bulan'}</Typography> : <Typography sx={{ mt: 1, color: 'text.secondary' }}>{catalogLoading ? 'Memuat paket...' : 'Paket hosting belum tersedia'}</Typography>}
                  <Button disabled={!hostingProduct} onClick={() => hostingProduct && addToCart({ productId: hostingProduct.id, type: 'hosting', name: hostingProduct.name, price: Number(hostingProduct.priceStart), duration: hostingProduct.duration || '1 Bulan' })} variant="contained" color="secondary" size="small" disableElevation sx={{ mt: 1.5 }}>Tambah ke keranjang</Button>
                </Box>
              </Reveal>
              <Box>
                {PACKAGE_FEATURES.map(([label, value], index) => (
                  <Reveal key={label} delay={index * 65}>
                    <Stack direction="row" justifyContent="space-between" sx={{ py: 1, borderBottom: 1, borderColor: 'divider' }}>
                      <Typography sx={{ fontSize: 13 }}>{label}</Typography><Typography sx={{ fontSize: 13, fontWeight: 700 }}>{value}</Typography>
                    </Stack>
                  </Reveal>
                ))}
              </Box>
            </Container>
          </Box>

          {/* Metode pembayaran */}
          <Box component="section" id="metode-pembayaran" sx={{ scrollMarginTop: 80, py: { xs: 5, md: 6 }, overflow: 'hidden' }}>
            <Container maxWidth="lg" sx={gutter}>
              <Reveal>
                <Box sx={{ mb: 3, textAlign: 'center' }}>
                  <Typography component="h2" sx={{ fontSize: { xs: 22, sm: 28 }, fontWeight: 800 }}>Metode pembayaran tersedia</Typography>
                  <Typography color="text.secondary" sx={{ mt: 1, fontSize: 14 }}>Pilih pembayaran yang nyaman saat checkout.</Typography>
                </Box>
              </Reveal>
            </Container>
            <Box sx={{ overflow: 'hidden', width: '100%', maskImage: 'linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)' }}>
              <Box sx={{
                display: 'flex', width: 'max-content', animation: 'paymentMarquee 28s linear infinite',
                '&:hover': { animationPlayState: 'paused' },
                '@keyframes paymentMarquee': { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(-50%)' } },
                '@media (prefers-reduced-motion: reduce)': { animation: 'none', width: '100%', justifyContent: 'center', flexWrap: 'wrap' },
              }}>
                {[0, 1].map((copy) => (
                  <Stack key={copy} aria-hidden={copy === 1 ? 'true' : undefined} direction="row" alignItems="center" spacing={2} sx={{ px: 1, pr: 2, flexShrink: 0 }}>
                    {PAYMENT_LOGOS.map((Logo, index) => <Box key={`${copy}-${index}`} sx={{ p: 1.25, bgcolor: '#fff', border: 1, borderColor: 'divider', borderRadius: 1.5 }}><Logo /></Box>)}
                  </Stack>
                ))}
              </Box>
            </Box>
          </Box>

          {/* Bantuan */}
          <Container component="section" id="bantuan" maxWidth="lg" sx={{ ...gutter, scrollMarginTop: 80, py: { xs: 7, md: 9 } }}>
            <Box sx={{ display: 'grid', alignItems: 'center', gap: { xs: 4, md: 8 }, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
              <Reveal>
                <Box>
                  <Typography component="h2" sx={{ fontSize: { xs: 27, sm: 32 }, fontWeight: 800, letterSpacing: '-0.02em' }}>Tanya dulu sebelum berlangganan</Typography>
                  <Typography color="text.secondary" sx={{ mt: 1.5, maxWidth: 440, fontSize: 14, lineHeight: 1.8 }}>Masih bingung memilih hosting atau domain? Hubungi kami lewat WhatsApp. Tim customer service tersedia hari kerja, pukul 07.00–18.00 WIB.</Typography>
                </Box>
              </Reveal>
              <Reveal delay={120}>
                <Box sx={{ p: { xs: 2.5, sm: 3 }, border: 1, borderColor: 'divider', borderRadius: 2, boxShadow: '0 12px 36px rgba(15,23,42,.06)' }}>
                  <Stack direction="row" alignItems="center" spacing={1.5} sx={{ pb: 2, borderBottom: 1, borderColor: 'divider' }}>
                    <Box sx={{ display: 'grid', placeItems: 'center', width: 36, height: 36, borderRadius: '50%', bgcolor: '#dcfce7', color: '#15803d' }}><WhatsApp fontSize="small" /></Box>
                    <Box><Typography sx={{ fontSize: 14, fontWeight: 700 }}>Customer Service YusufTech</Typography><Typography sx={{ fontSize: 12, color: 'text.secondary' }}>WhatsApp {WA_NUMBER}</Typography></Box>
                  </Stack>
                  <Box sx={{ my: 2, p: 1.5, borderRadius: 1.5, bgcolor: colors.slate50, fontSize: 13, lineHeight: 1.65 }}>Halo kak! Ada yang ingin ditanyakan tentang hosting atau domain? Kami siap bantu 😊</Box>
                  <Button component="a" {...waLink} fullWidth variant="contained" color="success" size="large" endIcon={<Send />} disableElevation>Tanya lewat WhatsApp</Button>
                </Box>
              </Reveal>
            </Box>
          </Container>
        </main>

        <Box component="footer" sx={{ borderTop: 1, borderColor: 'divider', py: 3 }}>
          <Container maxWidth="lg" sx={{ ...gutter, display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', gap: 1, fontSize: 14, color: 'text.secondary' }}>
            <p style={{ margin: 0 }}>© {new Date().getFullYear()} YusufTech Cloud</p>
            <p style={{ margin: 0 }}>Hosting dan domain untuk kebutuhan website-mu.</p>
          </Container>
        </Box>
      </Box>
    </ThemeProvider>
  );
}
