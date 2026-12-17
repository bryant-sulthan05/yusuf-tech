import Box from '@mui/material/Box';

function LogoChip({ children, color = 'text.primary', gap = 0, px = '8px', sx }) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: 24,
        gap: `${gap}px`,
        px,
        color,
        bgcolor: '#fff',
        border: '1px solid #e2e8f0',
        borderRadius: '4px',
        boxShadow: '0 1px 1px rgba(15,23,42,0.04)',
        fontSize: 11,
        fontWeight: 700,
        lineHeight: 1,
        ...sx,
      }}
    >
      {children}
    </Box>
  );
}

const tight = { letterSpacing: '-0.025em' };
const dot = (bg) => <Box component="span" aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: bg }} />;
const bar = (bg) => <Box component="span" aria-hidden="true" sx={{ width: 12, height: 6, borderRadius: '2px', bgcolor: bg }} />;

export function MidtransBadge() {
  return (
    <LogoChip color="#002855" gap={6} px="10px">
      <svg viewBox="0 0 16 16" width="14" height="14" style={{ flexShrink: 0 }} aria-hidden="true">
        <rect x="1.5" y="4" width="3" height="8" rx="1.5" fill="#0099D8" />
        <rect x="6.5" y="2" width="3" height="12" rx="1.5" fill="#002855" />
        <rect x="11.5" y="5" width="3" height="6" rx="1.5" fill="#0099D8" />
      </svg>
      <span>Midtrans</span>
    </LogoChip>
  );
}

export function QrisLogo() {
  return (
    <LogoChip color="#0f172a" gap={4}>
      <svg viewBox="0 0 16 16" width="14" height="14" style={{ flexShrink: 0 }} aria-hidden="true">
        <rect x="1" y="1" width="5.5" height="5.5" rx="1" fill="none" stroke="#111827" strokeWidth="1.5" />
        <rect x="2.75" y="2.75" width="2" height="2" fill="#E11D48" />
        <rect x="9.5" y="1" width="5.5" height="5.5" rx="1" fill="none" stroke="#111827" strokeWidth="1.5" />
        <rect x="11.25" y="2.75" width="2" height="2" fill="#111827" />
        <rect x="1" y="9.5" width="5.5" height="5.5" rx="1" fill="none" stroke="#111827" strokeWidth="1.5" />
        <rect x="2.75" y="11.25" width="2" height="2" fill="#111827" />
        <path d="M9.5 9.5h2v2h-2zm3.5 0h2v2h-2zm-3.5 3.5h2v2h-2zm3.5 0h2v2h-2z" fill="#111827" />
      </svg>
      <span style={tight}>QRIS</span>
    </LogoChip>
  );
}

export function BcaLogo() {
  return <LogoChip color="#00529C" sx={tight}>BCA</LogoChip>;
}

export function BniLogo() {
  return <LogoChip color="#F15A22" sx={tight}>BNI</LogoChip>;
}

export function BriLogo() {
  return <LogoChip color="#00529C" sx={tight}>BRI</LogoChip>;
}

export function MandiriLogo() {
  return (
    <LogoChip color="#003D79" gap={4}>
      {dot('#FDB913')}
      <span style={{ ...tight, textTransform: 'lowercase' }}>mandiri</span>
    </LogoChip>
  );
}

export function PermataLogo() {
  return <LogoChip color="#008B4B">Permata</LogoChip>;
}

export function GopayLogo() {
  return (
    <LogoChip color="#00880F" gap={4}>
      {dot('#00AED6')}
      <span style={{ textTransform: 'lowercase' }}>gopay</span>
    </LogoChip>
  );
}

export function ShopeePayLogo() {
  return <LogoChip color="#EE4D2D">ShopeePay</LogoChip>;
}

export function VisaLogo() {
  return <LogoChip color="#1A1F71" sx={{ fontStyle: 'italic', ...tight }}>VISA</LogoChip>;
}

export function MastercardLogo() {
  return (
    <LogoChip color="#1e293b" gap={4}>
      <svg viewBox="0 0 24 14" width="20" height="14" style={{ flexShrink: 0 }} aria-hidden="true">
        <circle cx="8.5" cy="7" r="6" fill="#EB001B" />
        <circle cx="15.5" cy="7" r="6" fill="#F79E1B" fillOpacity="0.9" />
      </svg>
      <span>Mastercard</span>
    </LogoChip>
  );
}

export function JcbLogo() {
  return (
    <LogoChip color="#0f172a" gap={4}>
      <svg viewBox="0 0 18 12" width="16" height="12" style={{ flexShrink: 0 }} aria-hidden="true">
        <rect x="0" y="0" width="5.5" height="12" rx="1.5" fill="#0B4EA2" />
        <rect x="6.25" y="0" width="5.5" height="12" rx="1.5" fill="#E60012" />
        <rect x="12.5" y="0" width="5.5" height="12" rx="1.5" fill="#007B43" />
      </svg>
      <span>JCB</span>
    </LogoChip>
  );
}

export function AlfamartLogo() {
  return (
    <LogoChip color="#D9232E" gap={4}>
      {bar('#005BAC')}
      <span>Alfamart</span>
    </LogoChip>
  );
}

export function IndomaretLogo() {
  return (
    <LogoChip color="#005BAA" gap={4}>
      {bar('#ED1C24')}
      <span>Indomaret</span>
    </LogoChip>
  );
}

export const METHOD_PARTNER_LOGOS = {
  all: [QrisLogo, BcaLogo, BniLogo, MandiriLogo, GopayLogo, VisaLogo],
  qris: [QrisLogo, GopayLogo, ShopeePayLogo],
  va: [BcaLogo, BniLogo, BriLogo, MandiriLogo, PermataLogo],
  ewallet: [GopayLogo, ShopeePayLogo],
  credit_card: [VisaLogo, MastercardLogo, JcbLogo],
  cstore: [AlfamartLogo, IndomaretLogo],
};