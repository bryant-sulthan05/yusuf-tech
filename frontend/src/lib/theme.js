// Warna utama (accent) dari pengaturan; teks tombol otomatis kontras
export function applyAccent(hex, dark) {
  const root = document.documentElement;
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) { root.style.removeProperty('--ac'); root.style.removeProperty('--ac-tx'); return; }
  localStorage.setItem('yt_accent', hex);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  root.style.setProperty('--ac', hex);
  root.style.setProperty('--ac-tx', lum > 0.6 ? '#18181b' : '#ffffff');
}
