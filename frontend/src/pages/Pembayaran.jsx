import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, ButtonBase, CircularProgress, Container, IconButton, InputAdornment, MenuItem, Paper,
  Stack, Step, StepLabel, Stepper, Tab, Tabs, TextField, Typography,
} from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import AccountBalance from '@mui/icons-material/AccountBalance';
import AccountBalanceWallet from '@mui/icons-material/AccountBalanceWallet';
import ArrowBack from '@mui/icons-material/ArrowBack';
import ArrowForward from '@mui/icons-material/ArrowForward';
import AutoAwesome from '@mui/icons-material/AutoAwesome';
import BusinessOutlined from '@mui/icons-material/BusinessOutlined';
import CreditCard from '@mui/icons-material/CreditCard';
import Dns from '@mui/icons-material/Dns';
import HowToReg from '@mui/icons-material/HowToReg';
import PersonAddAlt1 from '@mui/icons-material/PersonAddAlt1';
import PersonOutline from '@mui/icons-material/PersonOutline';
import Public from '@mui/icons-material/Public';
import QrCode2 from '@mui/icons-material/QrCode2';
import Refresh from '@mui/icons-material/Refresh';
import ShieldOutlined from '@mui/icons-material/ShieldOutlined';
import Storefront from '@mui/icons-material/Storefront';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import { customerAuth, errMsg } from '../api/client';
import { svc } from '../api/services';
import { METHOD_PARTNER_LOGOS, MidtransBadge } from '../components/PaymentLogos';
import { colors, customerTheme } from '../lib/customerTheme';

const gutter = { px: { xs: 2, sm: 3, lg: 4 } };

// Kartu pilihan (layanan / metode pembayaran) yang bisa diklik
function OptionCard({ selected, onClick, role, icon, iconSize = 42, children, sx }) {
  return (
    <ButtonBase
      type="button"
      role={role}
      aria-checked={role ? selected : undefined}
      onClick={onClick}
      sx={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 1.75,
        width: '100%',
        p: 2,
        textAlign: 'left',
        borderRadius: 2,
        border: 1,
        borderColor: selected ? 'primary.main' : 'divider',
        boxShadow: selected ? `0 0 0 1px ${colors.indigo600}` : 'none',
        bgcolor: selected ? 'rgba(238,242,255,.6)' : '#fff',
        transition: 'background-color .15s, border-color .15s',
        '&:hover': { borderColor: selected ? 'primary.main' : colors.slate300, bgcolor: selected ? 'rgba(238,242,255,.6)' : colors.slate50 },
        ...sx,
      }}
    >
      <Box sx={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: iconSize, height: iconSize, borderRadius: 1.5, bgcolor: selected ? 'primary.main' : colors.indigo50, color: selected ? '#fff' : 'primary.main' }}>
        {icon}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>{children}</Box>
    </ButtonBase>
  );
}

function SummaryRow({ label, children }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={1} sx={{ fontSize: 14 }}>
      <Box component="span" sx={{ color: 'text.secondary' }}>{label}</Box>
      <Box component="span" sx={{ textAlign: 'right', fontWeight: 500 }}>{children}</Box>
    </Stack>
  );
}

const formatRp = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;
const DOMAIN_REGEX = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const checkoutSecretKey = (id) => `yt_checkout_${id}`;
let snapLoader = null;

function loadMidtransSnap(clientKey, isProduction) {
  const configId = `${isProduction ? 'production' : 'sandbox'}:${clientKey}`;
  if (window.snap?.pay && window.__yusuftechMidtransConfig === configId) return Promise.resolve();
  if (snapLoader?.configId === configId) return snapLoader.promise;
  if (snapLoader) return Promise.reject(new Error('Konfigurasi Midtrans sedang dimuat. Coba lagi sebentar.'));

  const script = document.createElement('script');
  script.src = isProduction
    ? 'https://app.midtrans.com/snap/snap.js'
    : 'https://app.sandbox.midtrans.com/snap/snap.js';
  script.dataset.clientKey = clientKey;
  script.async = true;
  const promise = new Promise((resolve, reject) => {
    script.onload = () => {
      if (!window.snap?.pay) {
        snapLoader = null;
        reject(new Error('Layanan pembayaran Midtrans gagal dimuat. Coba lagi.'));
        return;
      }
      window.__yusuftechMidtransConfig = configId;
      resolve();
    };
    script.onerror = () => {
      snapLoader = null;
      script.remove();
      reject(new Error('Tidak dapat memuat pembayaran Midtrans. Periksa koneksi internet lalu coba lagi.'));
    };
  });
  snapLoader = { configId, promise };
  document.head.appendChild(script);
  return promise;
}

const PAYMENT_METHODS = [
  {
    id: 'all',
    label: 'Semua metode (Midtrans)',
    description: 'Tampilkan semua opsi pembayaran yang aktif di halaman Midtrans.',
    Icon: AutoAwesome,
  },
  {
    id: 'qris',
    label: 'QRIS',
    description: 'Scan QR dari mobile banking atau e-wallet (DANA, OVO, GoPay, ShopeePay).',
    Icon: QrCode2,
  },
  {
    id: 'va',
    label: 'Transfer Bank (Virtual Account)',
    description: 'BCA, BNI, BRI, Mandiri, Permata, dan bank lainnya.',
    Icon: AccountBalance,
  },
  {
    id: 'ewallet',
    label: 'E-Wallet',
    description: 'Bayar cepat langsung lewat aplikasi GoPay atau ShopeePay.',
    Icon: AccountBalanceWallet,
  },
  {
    id: 'credit_card',
    label: 'Kartu Kredit / Debit',
    description: 'Visa, Mastercard, dan JCB dengan verifikasi 3DS.',
    Icon: CreditCard,
  },
  {
    id: 'cstore',
    label: 'Minimarket',
    description: 'Bayar tunai di gerai Alfamart atau Indomaret terdekat.',
    Icon: Storefront,
  },
];

function paymentStatusNotice(transactionStatus, fraudStatus) {
  if (transactionStatus === 'settlement' || (transactionStatus === 'capture' && fraudStatus === 'accept')) {
    return { tone: 'success', text: 'Pembayaran berhasil diverifikasi oleh Midtrans.' };
  }
  if (transactionStatus === 'pending' || transactionStatus === 'capture') {
    return { tone: 'warning', text: 'Pembayaran masih menunggu konfirmasi Midtrans.' };
  }
  if (['deny', 'cancel', 'expire'].includes(transactionStatus)) {
    return { tone: 'error', text: 'Pembayaran belum berhasil. Silakan buat transaksi baru.' };
  }
  return { tone: 'info', text: `Status pembayaran: ${transactionStatus}.` };
}

export default function Pembayaran() {
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const initialProduct = params.get('layanan') === 'domain' ? 'domain' : 'hosting';
  const initialProductId = params.get('product_id');
  const orderId = params.get('order_id');

  const [notice, setNotice] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [paymentDone, setPaymentDone] = useState(false);
  const [showExistingPassword, setShowExistingPassword] = useState(false);
  const [product, setProduct] = useState(initialProduct);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [catalog, setCatalog] = useState([]);
  const [catalogError, setCatalogError] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [signedInCustomer, setSignedInCustomer] = useState(null);
  const [checkingCustomerSession, setCheckingCustomerSession] = useState(Boolean(customerAuth.get()));
  const [domainName, setDomainName] = useState('');
  const [domainAvailability, setDomainAvailability] = useState(null);
  const [checkingDomain, setCheckingDomain] = useState(false);
  const [accountTab, setAccountTab] = useState('new'); // 'new' | 'existing'
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [account, setAccount] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    customerType: 'personal',
  });
  const [existingAccount, setExistingAccount] = useState({
    email: '',
    password: '',
  });

  const cleanDomainName = domainName.trim().toLowerCase();
  const selectedProduct = catalog.find((item) => item.id === selectedProductId);
  const domainRequired = selectedProduct?.type === 'domain';
  const domainValid = domainRequired
    ? DOMAIN_REGEX.test(cleanDomainName)
    : !cleanDomainName || DOMAIN_REGEX.test(cleanDomainName);
  const domainAvailable = !cleanDomainName || domainAvailability?.domainName !== cleanDomainName || domainAvailability.available;

  const activeEmail = accountTab === 'new' ? account.email.trim() : existingAccount.email.trim();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(activeEmail);
  const passwordValid = accountTab === 'new'
    ? account.password.length >= 8
    : existingAccount.password.length >= 8;
  const accountValid = signedInCustomer
    ? Boolean(selectedProduct && domainValid && domainAvailable && !checkingDomain)
    : accountTab === 'new'
      ? Boolean(selectedProduct && account.name.trim() && emailValid && passwordValid && domainValid && domainAvailable && !checkingDomain)
      : Boolean(selectedProduct && emailValid && passwordValid && domainValid && domainAvailable && !checkingDomain);
  const totalAmount = selectedProduct?.priceStart || 0;

  useEffect(() => {
    let active = true;
    svc.catalog().then((items) => {
      if (!active) return;
      setCatalog(items);
      const preferred = initialProductId
        ? items.find((item) => item.id === initialProductId && item.type === initialProduct)
        : items.find((item) => item.type === initialProduct) || items[0];
      setProduct(preferred?.type || initialProduct);
      setSelectedProductId(preferred?.id || '');
    }).catch((error) => {
      if (active) setCatalogError(errMsg(error));
    }).finally(() => {
      if (active) setCatalogLoading(false);
    });
    return () => { active = false; };
  }, [initialProduct, initialProductId]);

  useEffect(() => {
    setDomainAvailability(null);
    if (!DOMAIN_REGEX.test(cleanDomainName)) {
      setCheckingDomain(false);
      return undefined;
    }
    let active = true;
    setCheckingDomain(true);
    const timer = setTimeout(() => {
      svc.checkDomainAvailability(cleanDomainName).then((result) => {
        if (active) setDomainAvailability(result);
      }).catch(() => {
        if (active) setDomainAvailability({ domainName: cleanDomainName, available: false, error: true });
      }).finally(() => {
        if (active) setCheckingDomain(false);
      });
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [cleanDomainName]);

  useEffect(() => {
    if (!customerAuth.get()) { setCheckingCustomerSession(false); return undefined; }
    let active = true;
    svc.customerAccount().then((result) => {
      if (active) setSignedInCustomer(result.account);
    }).catch(() => {
      customerAuth.clear();
    }).finally(() => {
      if (active) setCheckingCustomerSession(false);
    });
    return () => { active = false; };
  }, []);

  const checkStatus = useCallback(async (targetOrderId, isCancelled = () => false) => {
    if (!targetOrderId) return;
    setIsCheckingStatus(true);
    try {
      const checkoutSecret = sessionStorage.getItem(checkoutSecretKey(targetOrderId));
      if (!checkoutSecret) {
        setNotice({ tone: 'error', text: 'Sesi checkout tidak ditemukan. Masuk dengan email dan password untuk melihat status serta invoice.' });
        return;
      }
      const { transactionStatus, fraudStatus, customerToken, emailStatus, invoiceId } = await svc.paymentStatus(targetOrderId, checkoutSecret);
      if (isCancelled()) return;
      const nextNotice = paymentStatusNotice(transactionStatus, fraudStatus);
      setNotice(nextNotice);
      setPaymentDone(nextNotice.tone === 'success');
      if (nextNotice.tone === 'success' && customerToken) {
        customerAuth.set(customerToken);
        sessionStorage.removeItem(checkoutSecretKey(targetOrderId));
        if (emailStatus === 'failed') {
          sessionStorage.setItem('yt_customer_email_warning', 'Email akses gagal dikirim; invoice tetap tersedia di akun customer.');
        }
        navigate(`/customer/account${invoiceId ? `?invoice_id=${encodeURIComponent(invoiceId)}` : ''}`, { replace: true });
      }
    } catch (error) {
      if (!isCancelled()) {
        setNotice({ tone: 'error', text: errMsg(error) });
        setPaymentDone(false);
      }
    } finally {
      if (!isCancelled()) setIsCheckingStatus(false);
    }
  }, [navigate]);

  useEffect(() => {
    if (!orderId) return undefined;
    let cancelled = false;
    checkStatus(orderId, () => cancelled);
    return () => { cancelled = true; };
  }, [orderId, checkStatus]);

  const continuePayment = async () => {
    if (!selectedProduct) {
      setNotice({ tone: 'error', text: 'Pilih produk yang tersedia di katalog.' });
      return;
    }
    if (!domainValid) {
      setNotice({ tone: 'error', text: 'Masukkan domain lengkap yang valid, misalnya tokoku.id.' });
      return;
    }
    if (cleanDomainName && (domainAvailability?.domainName !== cleanDomainName || checkingDomain)) {
      setNotice({ tone: 'info', text: 'Tunggu sampai pengecekan domain selesai.' });
      return;
    }
    if (cleanDomainName && domainAvailability?.error) {
      setNotice({ tone: 'error', text: 'Domain belum dapat diperiksa. Coba lagi.' });
      return;
    }
    if (cleanDomainName && !domainAvailability.available) {
      setNotice({ tone: 'error', text: 'Alamat domain sudah tersedia.' });
      return;
    }
    if (!accountValid) {
      setNotice({
        tone: 'error',
        text: accountTab === 'new'
          ? 'Lengkapi nama, email valid, dan password minimal 8 karakter.'
          : 'Masukkan email dan password akun terdaftar (minimal 8 karakter).',
      });
      return;
    }
    setIsSubmitting(true);
    setNotice(null);
    try {
      const { clientKey, isProduction } = await svc.paymentConfig();
      if (!clientKey) {
        setNotice({ tone: 'error', text: 'Client Key Midtrans belum dikonfigurasi di backend.' });
        setIsSubmitting(false);
        return;
      }
      const { orderId: createdOrderId, snapToken, checkoutSecret } = await svc.createPayment({
        packageId: selectedProduct.id,
        domainName: cleanDomainName,
        paymentMethod,
        ...(signedInCustomer ? {} : {
          accountMode: accountTab,
          ...(accountTab === 'new' ? {
            name: account.name.trim(),
            phone: account.phone.trim(),
            customerType: account.customerType,
          } : {}),
          email: activeEmail,
          password: accountTab === 'new' ? account.password : existingAccount.password,
        }),
      });
      sessionStorage.setItem(checkoutSecretKey(createdOrderId), checkoutSecret);
      if (!snapToken) throw new Error('Token pembayaran Midtrans tidak tersedia. Coba lagi.');
      await loadMidtransSnap(clientKey, isProduction);
      window.snap.pay(snapToken, {
        onSuccess: () => {
          setIsSubmitting(false);
          setNotice({ tone: 'info', text: 'Pembayaran berhasil dikirim. Sedang memverifikasi status transaksi…' });
          checkStatus(createdOrderId);
        },
        onPending: () => {
          setIsSubmitting(false);
          setNotice({ tone: 'warning', text: 'Pembayaran menunggu konfirmasi. Status transaksi sedang diperiksa…' });
          checkStatus(createdOrderId);
        },
        onError: () => {
          setIsSubmitting(false);
          setNotice({ tone: 'error', text: 'Pembayaran belum berhasil. Status transaksi sedang diperiksa…' });
          checkStatus(createdOrderId);
        },
        onClose: () => {
          setIsSubmitting(false);
          setNotice({ tone: 'info', text: 'Jendela pembayaran ditutup. Kamu bisa melanjutkan pembayaran lagi.' });
          checkStatus(createdOrderId);
        },
      });
    } catch (error) {
      setNotice({ tone: 'error', text: error?.response?.data?.message || error?.message || errMsg(error) });
      setIsSubmitting(false);
    }
  };

  const updateAccount = (field) => (event) => {
    setAccount((current) => ({ ...current, [field]: event.target.value }));
    setNotice(null);
  };

  const updateExistingAccount = (field) => (event) => {
    setExistingAccount((current) => ({ ...current, [field]: event.target.value }));
    setNotice(null);
  };

  const activeStep = paymentDone ? 2 : 1;
  const selectedMethodObj = PAYMENT_METHODS.find((m) => m.id === paymentMethod) || PAYMENT_METHODS[0];

  return (
    <ThemeProvider theme={customerTheme}>
      <Box sx={{ minHeight: '100vh', bgcolor: colors.slate50, color: 'text.primary' }}>
        <Box component="header" sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: '#fff' }}>
          <Container maxWidth="lg" sx={{ ...gutter, minHeight: 72, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
            <Stack component="a" href="/customer" direction="row" alignItems="center" spacing={1.5} sx={{ color: 'text.primary', textDecoration: 'none' }}>
              <Box sx={{ display: 'grid', placeItems: 'center', width: 42, height: 42, borderRadius: 1.5, bgcolor: 'primary.main', color: '#fff' }}>
                <CreditCard fontSize="small" />
              </Box>
              <Box>
                <Typography fontWeight={700} letterSpacing="-0.01em" lineHeight={1.3}>YusufTech Cloud</Typography>
                <Typography variant="caption" color="text.secondary">Pilih metode pembayaran</Typography>
              </Box>
            </Stack>
            <Button component="a" href="/customer" size="small" startIcon={<ArrowBack fontSize="small" />} sx={{ color: colors.indigo700 }}>
              Kembali<Box component="span" sx={{ display: { xs: 'none', sm: 'inline' }, whiteSpace: 'pre' }}> ke layanan</Box>
            </Button>
          </Container>
        </Box>

        <Container component="main" maxWidth="lg" sx={{ ...gutter, py: { xs: 3, md: 5 } }}>
          <Box sx={{ mb: 4 }}>
            <Typography component="h1" sx={{ fontSize: { xs: 28, sm: 34 }, fontWeight: 800, letterSpacing: '-0.02em' }}>Pilih metode pembayaran</Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>Pilih cara pembayaran yang paling nyaman untukmu.</Typography>
          </Box>

          <Stepper activeStep={activeStep} alternativeLabel aria-label="Status pesanan" sx={{
            mx: 'auto', mb: 5, maxWidth: 620,
            '& .MuiStepIcon-root.Mui-active, & .MuiStepIcon-root.Mui-completed': { color: colors.orange },
            '& .MuiStepConnector-root.Mui-active .MuiStepConnector-line, & .MuiStepConnector-root.Mui-completed .MuiStepConnector-line': { borderColor: colors.orange },
            '& .MuiStepLabel-label.Mui-active': { color: colors.navy },
          }}>
            {['Pesanan', 'Pembayaran', 'Selesai'].map((step) => (
              <Step key={step}><StepLabel>{step}</StepLabel></Step>
            ))}
          </Stepper>

          <Box sx={{ display: 'grid', alignItems: 'start', gap: 3, gridTemplateColumns: { xs: '1fr', md: '1.35fr .85fr' } }}>
            <Stack spacing={3}>
              {/* Pilih layanan */}
              <section>
                <Typography component="h2" sx={{ mb: 1.5, fontSize: 18, fontWeight: 700 }}>Pilih layanan</Typography>
                <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' } }}>
                  {[
                    { id: 'hosting', title: 'Web Hosting', Icon: Dns },
                    { id: 'domain', title: 'Domain', Icon: Public },
                  ].map(({ id, title, Icon }) => (
                    catalog.some((item) => item.type === id) && (
                      <OptionCard
                        key={id}
                        role="radio"
                        selected={product === id}
                        onClick={() => {
                          setProduct(id);
                          setSelectedProductId(catalog.find((item) => item.type === id)?.id || '');
                          setNotice(null);
                        }}
                        icon={<Icon fontSize="small" />}
                        iconSize={40}
                        sx={{ alignItems: 'center' }}
                      >
                        <Typography fontWeight={700}>{title}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {catalog.filter((item) => item.type === id).length} produk tersedia
                        </Typography>
                      </OptionCard>
                    )
                  ))}
                </Box>

                {catalogError && <Alert severity="error">{catalogError}</Alert>}
                {!catalogLoading && !catalogError && catalog.length === 0 && (
                  <Alert severity="warning">Belum ada produk yang dapat dipesan. Hubungi admin.</Alert>
                )}
                {catalog.length > 0 && (
                  <TextField
                    select
                    label="Produk"
                    value={selectedProductId}
                    onChange={(event) => {
                      setSelectedProductId(event.target.value);
                      setNotice(null);
                    }}
                    fullWidth
                    sx={{ mt: 1.5 }}
                  >
                    {catalog.filter((item) => item.type === product).map((item) => (
                      <MenuItem key={item.id} value={item.id}>
                        {item.name} — {formatRp(item.priceStart)} / {item.duration || 'durasi belum diatur'}
                      </MenuItem>
                    ))}
                  </TextField>
                )}

                <Paper variant="outlined" sx={{ mt: 1.5, p: { xs: 2.5, sm: 3 }, borderRadius: 2 }}>
                  <Typography sx={{ mb: 1.5, fontSize: 14, fontWeight: 600 }}>
                    {product === 'domain' ? 'Domain yang ingin didaftarkan' : 'Domain untuk layanan hosting'}
                  </Typography>
                  <TextField
                    label={domainRequired ? 'Nama domain lengkap' : 'Nama domain (opsional)'}
                    placeholder="contoh: tokoku.id"
                    value={domainName}
                    onChange={(event) => { setDomainName(event.target.value); setNotice(null); }}
                    error={Boolean(domainName) && !domainValid}
                    required={domainRequired}
                    helperText={domainName && !domainValid
                      ? 'Masukkan domain lengkap yang valid, misalnya tokoku.id.'
                      : checkingDomain
                        ? 'Memeriksa domain...'
                        : domainAvailability?.domainName === cleanDomainName && domainAvailability.error
                          ? 'Domain belum dapat diperiksa. Coba lagi.'
                          : domainAvailability?.domainName === cleanDomainName && !domainAvailability.available
                            ? 'Alamat domain sudah tersedia.'
                            : domainAvailability?.domainName === cleanDomainName
                              ? 'Domain belum terdaftar dan dapat dipesan.'
                              : domainRequired
                                ? 'Registrasi domain diproses manual pada mode percobaan ini.'
                                : 'Untuk hosting, boleh dikosongkan atau isi domain yang sudah kamu miliki.'}
                    fullWidth
                  />
                </Paper>
              </section>

              {/* Data akun */}
              <section>
                <Typography component="h2" sx={{ mb: 1.5, fontSize: 18, fontWeight: 700 }}>Data akun &amp; pembayaran</Typography>
                {checkingCustomerSession ? <Alert severity="info">Memeriksa sesi akun customer...</Alert> : signedInCustomer ? (
                  <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 2 }}>
                    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1.5}>
                      <Box>
                        <Typography fontWeight={700}>Checkout sebagai customer yang login</Typography>
                        <Typography variant="body2" color="text.secondary">{signedInCustomer.name} · {signedInCustomer.email}</Typography>
                      </Box>
                      <Button size="small" onClick={() => { customerAuth.clear(); setSignedInCustomer(null); setNotice(null); }}>Ganti akun</Button>
                    </Stack>
                  </Paper>
                ) : (
                <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 2 }}>
                  <Tabs
                    value={accountTab}
                    onChange={(_, value) => { setAccountTab(value); setNotice(null); }}
                    variant="fullWidth"
                    aria-label="Jenis akun pelanggan"
                    sx={{ mb: 3, minHeight: 44, bgcolor: colors.slate100, borderRadius: 1.5, p: 0.5, '& .MuiTabs-indicator': { display: 'none' } }}
                  >
                    {[
                      ['new', 'Belum punya akun', <PersonAddAlt1 key="n" fontSize="small" />],
                      ['existing', 'Sudah punya akun', <HowToReg key="e" fontSize="small" />],
                    ].map(([value, label, icon]) => (
                      <Tab
                        key={value}
                        value={value}
                        label={label}
                        icon={icon}
                        iconPosition="start"
                        sx={{
                          minHeight: 36,
                          borderRadius: 1,
                          color: 'text.secondary',
                          '&.Mui-selected': { bgcolor: '#fff', color: colors.indigo700, boxShadow: 1 },
                        }}
                      />
                    ))}
                  </Tabs>

                  {accountTab === 'new' ? (
                    <Stack spacing={2.5}>
                      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
                        Isi data diri untuk pendaftaran akun baru sekaligus melanjutkan pembayaran.
                      </Typography>
                      <Box role="radiogroup" aria-label="Jenis customer" sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' } }}>
                        <OptionCard
                          role="radio"
                          selected={account.customerType === 'personal'}
                          onClick={() => { setAccount((current) => ({ ...current, customerType: 'personal' })); setNotice(null); }}
                          icon={<PersonOutline fontSize="small" />}
                          iconSize={40}
                          sx={{ alignItems: 'center' }}
                        >
                          <Typography fontWeight={700}>Perorangan</Typography>
                          <Typography variant="caption" color="text.secondary">Untuk penggunaan pribadi</Typography>
                        </OptionCard>
                        <OptionCard
                          role="radio"
                          selected={account.customerType === 'company'}
                          onClick={() => { setAccount((current) => ({ ...current, customerType: 'company' })); setNotice(null); }}
                          icon={<BusinessOutlined fontSize="small" />}
                          iconSize={40}
                          sx={{ alignItems: 'center' }}
                        >
                          <Typography fontWeight={700}>PT</Typography>
                          <Typography variant="caption" color="text.secondary">Untuk kebutuhan perusahaan</Typography>
                        </OptionCard>
                      </Box>
                      <TextField label={account.customerType === 'company' ? 'Nama PT' : 'Nama lengkap'} required autoComplete="name" placeholder={account.customerType === 'company' ? 'Nama perusahaan sesuai dokumen' : 'Nama lengkap Anda'} value={account.name} onChange={updateAccount('name')} slotProps={{ htmlInput: { maxLength: 100 } }} fullWidth />
                      <TextField
                        label="Email"
                        required
                        type="email"
                        autoComplete="email"
                        placeholder="nama@email.com"
                        value={account.email}
                        onChange={updateAccount('email')}
                        error={Boolean(account.email) && !emailValid}
                        helperText={account.email && !emailValid ? 'Masukkan alamat email yang valid.' : undefined}
                        fullWidth
                      />
                      <TextField label="Nomor WhatsApp (opsional)" type="tel" autoComplete="tel" placeholder="0812xxxxxxxx" value={account.phone} onChange={updateAccount('phone')} fullWidth />
                      <TextField
                        label="Buat password"
                        required
                        type="password"
                        autoComplete="new-password"
                        placeholder="Minimal 8 karakter"
                        value={account.password}
                        onChange={updateAccount('password')}
                        error={Boolean(account.password) && account.password.length < 8}
                        helperText={account.password && account.password.length < 8 ? 'Password minimal 8 karakter.' : undefined}
                        fullWidth
                      />
                    </Stack>
                  ) : (
                    <Stack spacing={2.5}>
                      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
                        Masukkan email dan password akun Anda yang sudah terdaftar untuk melanjutkan pembayaran.
                      </Typography>
                      <TextField
                        label="Email terdaftar"
                        required
                        type="email"
                        autoComplete="email"
                        placeholder="nama@email.com"
                        value={existingAccount.email}
                        onChange={updateExistingAccount('email')}
                        error={Boolean(existingAccount.email) && !emailValid}
                        helperText={existingAccount.email && !emailValid ? 'Masukkan alamat email yang valid.' : undefined}
                        fullWidth
                      />
                      <TextField
                        label="Password"
                        required
                        type={showExistingPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Masukkan password Anda"
                        value={existingAccount.password}
                        onChange={updateExistingAccount('password')}
                        slotProps={{ input: { endAdornment: <InputAdornment position="end"><IconButton aria-label={showExistingPassword ? 'Sembunyikan password' : 'Tampilkan password'} onClick={() => setShowExistingPassword((visible) => !visible)} edge="end">{showExistingPassword ? <VisibilityOff /> : <Visibility />}</IconButton></InputAdornment> } }}
                        fullWidth
                      />
                    </Stack>
                  )}
                </Paper>
                )}
              </section>

              {/* Metode pembayaran */}
              <Paper component="section" variant="outlined" sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 2 }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5} sx={{ mb: 2 }}>
                  <Typography component="h2" sx={{ fontSize: 18, fontWeight: 700 }}>Metode pembayaran</Typography>
                  <MidtransBadge />
                </Stack>
                <Box role="radiogroup" aria-label="Metode pembayaran" sx={{ display: 'grid', gap: 1.5 }}>
                  {PAYMENT_METHODS.map(({ id, label, description, Icon }) => {
                    const selected = paymentMethod === id;
                    const partnerLogos = METHOD_PARTNER_LOGOS[id] || [];
                    return (
                      <OptionCard
                        key={id}
                        role="radio"
                        selected={selected}
                        onClick={() => { setPaymentMethod(id); setNotice(null); }}
                        icon={<Icon fontSize="small" />}
                      >
                        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                          <Typography fontWeight={600}>{label}</Typography>
                          <Box sx={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: 16, height: 16, borderRadius: '50%', border: 1, borderColor: selected ? 'primary.main' : colors.slate300, bgcolor: selected ? 'primary.main' : '#fff' }}>
                            {selected && <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#fff' }} />}
                          </Box>
                        </Stack>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, lineHeight: 1.6 }}>{description}</Typography>
                        {partnerLogos.length > 0 && (
                          <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} alignItems="center" sx={{ mt: 1.25 }}>
                            {partnerLogos.map((Logo, idx) => <Logo key={`${id}-logo-${idx}`} />)}
                          </Stack>
                        )}
                      </OptionCard>
                    );
                  })}
                </Box>
              </Paper>

              {isCheckingStatus && (
                <Alert severity="info" icon={<CircularProgress size={16} />} role="status">
                  Memeriksa status pembayaran untuk pesanan <Box component="span" sx={{ fontFamily: 'monospace', fontWeight: 600 }}>{orderId}</Box>...
                </Alert>
              )}

              {notice && (
                <Alert
                  severity={notice.tone}
                  role="status"
                  action={orderId && notice.tone === 'warning' ? (
                    <Button color="inherit" size="small" disabled={isCheckingStatus} onClick={() => checkStatus(orderId)} startIcon={<Refresh fontSize="small" />}>
                      Cek ulang
                    </Button>
                  ) : undefined}
                >
                  {notice.text}
                  {orderId && (
                    <Typography variant="caption" sx={{ display: 'block', mt: 0.25, opacity: 0.8 }}>
                      ID Pesanan: <Box component="span" sx={{ fontFamily: 'monospace' }}>{orderId}</Box>
                    </Typography>
                  )}
                </Alert>
              )}
            </Stack>

            {/* Ringkasan pesanan */}
            <Paper component="aside" variant="outlined" sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 2, position: { md: 'sticky' }, top: { md: 24 } }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5}>
                <Typography component="h2" sx={{ fontSize: 18, fontWeight: 700 }}>Ringkasan pesanan</Typography>
                <Box sx={{ px: 1.25, py: 0.5, borderRadius: 99, bgcolor: '#d1fae5', color: '#064e3b', fontSize: 12, fontWeight: 600 }}>Snap</Box>
              </Stack>

              <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mt: 2.5, p: 2, border: 1, borderColor: 'divider', borderRadius: 1.5 }}>
                <Box sx={{ display: 'grid', placeItems: 'center', width: 44, height: 44, borderRadius: 1, bgcolor: colors.indigo50, color: 'primary.main' }}>
                  {product === 'domain' ? <Public fontSize="small" /> : <Dns fontSize="small" />}
                </Box>
                <Box>
                  <Typography fontWeight={700}>
                    {selectedProduct?.name || (product === 'domain' ? 'Paket domain' : 'Paket hosting')}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {cleanDomainName || 'Domain belum diisi'} · {selectedProduct?.duration || 'durasi belum diatur'}
                  </Typography>
                </Box>
              </Stack>

              <Stack spacing={2} sx={{ mt: 3 }}>
                <SummaryRow label="Akun">{signedInCustomer ? signedInCustomer.name : accountTab === 'new' ? 'Daftar akun baru' : 'Akun terdaftar'}</SummaryRow>
                <SummaryRow label="Metode">{selectedMethodObj.label}</SummaryRow>
                <SummaryRow label="Subtotal">{formatRp(totalAmount)}</SummaryRow>
                <SummaryRow label="Biaya layanan">Rp0</SummaryRow>
                <Box sx={{ borderTop: 1, borderColor: 'divider' }} />
                <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                  <Typography fontWeight={700}>Total pembayaran</Typography>
                  <Typography sx={{ fontSize: 18, fontWeight: 800, color: colors.indigo800 }}>{formatRp(totalAmount)}</Typography>
                </Stack>
              </Stack>

              <Button
                type="button"
                fullWidth
                variant="contained"
                size="large"
                disabled={!accountValid || isSubmitting}
                onClick={continuePayment}
                endIcon={<ArrowForward />}
                disableElevation
                sx={{ mt: 3 }}
              >
                {isSubmitting ? 'Membuka pembayaran...' : 'Bayar dengan Midtrans'}
              </Button>
              <Stack direction="row" spacing={1} alignItems="flex-start" sx={{ mt: 2, fontSize: 12, lineHeight: 1.7, color: 'text.secondary' }}>
                <ShieldOutlined sx={{ mt: '2px', fontSize: 18, flexShrink: 0 }} />
                <span>Jangan bagikan kode OTP atau PIN kepada siapa pun. Pembayaran dibuka dalam modal aman Midtrans.</span>
              </Stack>
            </Paper>
          </Box>
        </Container>

        <Box component="footer" sx={{ mt: 4, borderTop: 1, borderColor: 'divider', bgcolor: '#fff', py: 3 }}>
          <Container maxWidth="lg" sx={{ ...gutter, fontSize: 14, color: 'text.secondary' }}>
            © {new Date().getFullYear()} YusufTech Cloud · Pembayaran aman dengan Midtrans
          </Container>
        </Box>
      </Box>
    </ThemeProvider>
  );
}
