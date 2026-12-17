import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AppBar, Box, Button, Drawer, IconButton, List, ListItemButton, ListItemIcon, ListItemText, ToggleButton, ToggleButtonGroup, Toolbar, Typography,
} from '@mui/material';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import PeopleOutlineIcon from '@mui/icons-material/PeopleOutline';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import CloseIcon from '@mui/icons-material/Close';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import { svc } from '../api/services';
import LogoutIcon from '@mui/icons-material/Logout';
import { auth } from '../api/client';
import { useThemeMode } from './ThemeModeProvider';

const DRAWER_WIDTH = 240;
const NAV = [
  ['/admin', 'Dashboard', DashboardOutlinedIcon], ['/admin/invoice', 'Invoice', DescriptionOutlinedIcon], ['/admin/pelanggan', 'Pelanggan & Paket', PeopleOutlineIcon],
  ['/admin/pengingat', 'Pengingat & Suspend', NotificationsActiveOutlinedIcon], ['/admin/chatbot', 'Chatbot WhatsApp', ChatBubbleOutlineIcon],
  ['/admin/faq', 'Kelola FAQ', MenuBookOutlinedIcon],
  ['/admin/produk', 'Produk', Inventory2OutlinedIcon],
  ['/admin/prediksi', 'Prediksi (Side Quest)', TrendingUpIcon], ['/admin/pengaturan', 'Pengaturan', SettingsOutlinedIcon],
];

const paperSx = { boxSizing: 'border-box', bgcolor: 'background.paper', borderRight: 1, borderColor: 'divider' };

export default function Layout() {
  const [open, setOpen] = useState(false);
  const { dark, setDark, setAccent } = useThemeMode();
  const loc = useLocation();
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => { svc.settings().then((s) => setAccent(s.theme?.accent)).catch(() => {}); }, []); // eslint-disable-line

  const side = (
    <Box component="nav" aria-label="Menu utama" sx={{ display: 'flex', height: '100%', flexDirection: 'column', p: 1.75 }}>
      <Box sx={{ px: 1, pb: 2, pt: 1 }}>
        <Typography sx={{ fontSize: 17, fontWeight: 700 }}>YusufTech Cloud</Typography>
        <Typography color="text.secondary" sx={{ fontSize: 11 }}>Invoice • Pengingat • Chatbot AI</Typography>
      </Box>
      <List disablePadding sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        {NAV.map(([to, label, Icon]) => (
          <ListItemButton
            key={to} component={NavLink} to={to} end={to === '/admin'}
            sx={{ borderRadius: 1, py: 1.25, px: 1.25, '&:hover': { bgcolor: 'action.hover' }, '&.active': { bgcolor: (t) => t.palette.hd } }}
          >
            <ListItemIcon sx={{ minWidth: 30, color: 'inherit' }}><Icon sx={{ fontSize: 18 }} /></ListItemIcon>
            <ListItemText primary={label} slotProps={{ primary: { sx: { fontSize: 14, fontWeight: 500 } } }} />
          </ListItemButton>
        ))}
      </List>
      <ToggleButtonGroup
        exclusive fullWidth size="small" value={dark ? 'dark' : 'light'}
        onChange={(_, v) => v && setDark(v === 'dark')} aria-label="Mode tampilan" sx={{ mt: 'auto', pt: 2 }}
      >
        <ToggleButton value="light"><LightModeOutlinedIcon sx={{ fontSize: 14 }} />Light</ToggleButton>
        <ToggleButton value="dark"><DarkModeOutlinedIcon sx={{ fontSize: 14 }} />Dark</ToggleButton>
      </ToggleButtonGroup>
      <Button
        fullWidth size="small" color="inherit" startIcon={<LogoutIcon sx={{ fontSize: 16 }} />}
        onClick={() => { auth.clear(); window.location.assign('/login'); }} sx={{ mt: 1 }}
      >
        Keluar
      </Button>
    </Box>
  );

  return (
    <Box sx={{ minHeight: '100vh', display: { lg: 'flex' } }}>
      <Drawer
        variant="permanent" open
        sx={{ display: { xs: 'none', lg: 'block' }, width: DRAWER_WIDTH, flexShrink: 0, '& .MuiDrawer-paper': { ...paperSx, width: DRAWER_WIDTH } }}
      >
        {side}
      </Drawer>

      <AppBar position="sticky" color="inherit" elevation={0} sx={{ display: { lg: 'none' }, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
        <Toolbar sx={{ justifyContent: 'space-between' }}>
          <Typography sx={{ fontWeight: 700 }}>YusufTech Cloud</Typography>
          <IconButton aria-label="Buka menu" edge="end" onClick={() => setOpen(true)}><MenuIcon /></IconButton>
        </Toolbar>
      </AppBar>

      <Drawer
        variant="temporary" open={open} onClose={() => setOpen(false)} ModalProps={{ keepMounted: true }}
        sx={{ display: { xs: 'block', lg: 'none' }, '& .MuiDrawer-paper': { ...paperSx, width: 256 } }}
      >
        <IconButton aria-label="Tutup menu" onClick={() => setOpen(false)} sx={{ position: 'absolute', right: 8, top: 8 }}><CloseIcon /></IconButton>
        {side}
      </Drawer>

      <Box component="main" sx={{ minWidth: 0, flex: 1, px: { xs: 2, sm: 4, lg: 4.5 }, py: { xs: 3, lg: 4 } }}><Outlet /></Box>
    </Box>
  );
}
