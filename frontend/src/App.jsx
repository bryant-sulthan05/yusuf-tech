import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Invoice from './pages/Invoice';
import Pelanggan from './pages/Pelanggan';
import Pengingat from './pages/Pengingat';
import Chatbot from './pages/Chatbot';
import Prediksi from './pages/Prediksi';
import Pengaturan from './pages/Pengaturan';
import Login from './pages/Login';
import CustomerPortal from './pages/CustomerPortal';
import Pembayaran from './pages/Pembayaran';
import KelolaFaq from './pages/KelolaFaq';
import Produk from './pages/Produk';
import CustomerAccount from './pages/CustomerAccount';
import { auth, isMock } from './api/client';

// Halaman admin hanya bisa dibuka setelah login (mode mock dilewati)
function RequireAuth({ children }) {
  return isMock || auth.get() ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<CustomerPortal />} />
      <Route path="/customer" element={<CustomerPortal />} />
      <Route path="/customer/account" element={<CustomerAccount />} />
      <Route path="/pembayaran" element={<Pembayaran />} />
      <Route path="/admin" element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Dashboard />} />
        <Route path="invoice" element={<Invoice />} />
        <Route path="pelanggan" element={<Pelanggan />} />
        <Route path="pengingat" element={<Pengingat />} />
        <Route path="chatbot" element={<Chatbot />} />
        <Route path="faq" element={<KelolaFaq />} />
        <Route path="produk" element={<Produk />} />
        <Route path="prediksi" element={<Prediksi />} />
        <Route path="pengaturan" element={<Pengaturan />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
