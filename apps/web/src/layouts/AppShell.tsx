import {
  Alert,
  Avatar,
  Box,
  Chip,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Snackbar,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  alpha,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  AdminPanelSettingsOutlined,
  AutoAwesomeOutlined,
  BedtimeOutlined,
  CalendarTodayOutlined,
  DarkModeOutlined,
  DashboardOutlined,
  DescriptionOutlined,
  DirectionsRunOutlined,
  FitnessCenterOutlined,
  LightModeOutlined,
  LogoutOutlined,
  MenuOutlined,
  NotificationsNoneOutlined,
  PersonOutlineOutlined,
  PsychologyOutlined,
  RestaurantMenuOutlined,
  RestaurantOutlined,
  ScaleOutlined,
  SettingsOutlined,
  ShoppingCartOutlined,
  TimelineOutlined,
  TrackChangesOutlined,
  WaterDropOutlined,
  AssessmentOutlined,
  MenuBookOutlined,
} from '@mui/icons-material';
import { useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { FITMIND_NAV_ITEMS, type AppNavItem } from '@fitmind/shared';
import { FitMindLogo } from '../components/FitMindLogo';
import { apiClient } from '../lib/api';
import { useAuthStore } from '../stores/auth.store';
import { useUiStore } from '../stores/ui.store';

const DRAWER_WIDTH = 272;

const NAV_ICONS: Record<string, ReactNode> = {
  dashboard: <DashboardOutlined fontSize="small" />,
  profile: <PersonOutlineOutlined fontSize="small" />,
  weight: <ScaleOutlined fontSize="small" />,
  diet: <RestaurantMenuOutlined fontSize="small" />,
  food: <RestaurantOutlined fontSize="small" />,
  water: <WaterDropOutlined fontSize="small" />,
  activity: <DirectionsRunOutlined fontSize="small" />,
  workouts: <FitnessCenterOutlined fontSize="small" />,
  sleep: <BedtimeOutlined fontSize="small" />,
  coach: <PsychologyOutlined fontSize="small" />,
  'daily-plan': <AutoAwesomeOutlined fontSize="small" />,
  timeline: <TimelineOutlined fontSize="small" />,
  habits: <TrackChangesOutlined fontSize="small" />,
  journal: <MenuBookOutlined fontSize="small" />,
  grocery: <ShoppingCartOutlined fontSize="small" />,
  documents: <DescriptionOutlined fontSize="small" />,
  reports: <AssessmentOutlined fontSize="small" />,
  notifications: <NotificationsNoneOutlined fontSize="small" />,
  settings: <SettingsOutlined fontSize="small" />,
};

export function AppShell() {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
  const location = useLocation();
  const navigate = useNavigate();

  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);

  const themeMode = useUiStore((s) => s.themeMode);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const mobileNavOpen = useUiStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen);
  const toast = useUiStore((s) => s.toast);
  const clearToast = useUiStore((s) => s.clearToast);
  const showToast = useUiStore((s) => s.showToast);

  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  const activeItems = FITMIND_NAV_ITEMS.filter((i) => i.implemented);
  const plannedItems = FITMIND_NAV_ITEMS.filter((i) => !i.implemented);

  const handleNav = (path: string) => {
    navigate(path);
    setMobileNavOpen(false);
  };

  const handleLogout = async () => {
    setAnchorEl(null);
    try {
      await apiClient.post('/api/v1/auth/logout');
    } catch {
      // clear local session regardless
    }
    clearSession();
    showToast('Signed out safely', 'info');
    navigate('/login');
  };

  const renderNavItem = (item: AppNavItem) => {
    const selected =
      item.path === '/app'
        ? location.pathname === '/app'
        : location.pathname.startsWith(item.path);

    return (
      <ListItemButton
        key={item.key}
        selected={selected}
        onClick={() => handleNav(item.path)}
        sx={{
          borderRadius: 2.25,
          mx: 1.25,
          mb: 0.35,
          py: 0.85,
          px: 1.5,
          color: selected ? 'primary.main' : 'text.secondary',
          bgcolor: selected ? alpha(theme.palette.primary.main, 0.1) : 'transparent',
          '&.Mui-selected': {
            bgcolor: alpha(theme.palette.primary.main, 0.12),
            '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.16) },
          },
          '&:hover': {
            bgcolor: alpha(theme.palette.text.primary, 0.04),
            color: 'text.primary',
          },
        }}
      >
        <ListItemIcon
          sx={{
            minWidth: 34,
            color: selected ? 'primary.main' : 'text.secondary',
          }}
        >
          {NAV_ICONS[item.key] ?? <CalendarTodayOutlined fontSize="small" />}
        </ListItemIcon>
        <ListItemText
          primary={item.label}
          primaryTypographyProps={{
            fontSize: '0.86rem',
            fontWeight: selected ? 650 : 500,
            noWrap: true,
          }}
        />
        {!item.implemented && (
          <Chip
            size="small"
            label={item.milestone}
            sx={{
              height: 19,
              fontSize: '0.65rem',
              px: 0.25,
              bgcolor: alpha(theme.palette.text.primary, 0.06),
              color: 'text.secondary',
            }}
          />
        )}
      </ListItemButton>
    );
  };

  const drawerContent = (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.paper',
        borderRight: `1px solid ${theme.palette.divider}`,
      }}
    >
      <Box sx={{ px: 2.25, py: 2.25, cursor: 'pointer' }} onClick={() => handleNav('/app')}>
        <FitMindLogo size={32} />
      </Box>
      <Divider />
      <Box sx={{ flex: 1, overflowY: 'auto', py: 1.5 }}>
        <Typography
          variant="overline"
          sx={{ px: 2.5, display: 'block', mb: 0.75, color: 'text.secondary', fontWeight: 700 }}
        >
          Active Workspace
        </Typography>
        <List disablePadding>{activeItems.map(renderNavItem)}</List>

        {user?.role === 'admin' && (
          <Box sx={{ mt: 1.5 }}>
            <Typography
              variant="overline"
              sx={{ px: 2.5, display: 'block', mb: 0.75, color: 'text.secondary', fontWeight: 700 }}
            >
              Administration
            </Typography>
            <ListItemButton
              selected={location.pathname.startsWith('/admin')}
              onClick={() => handleNav('/admin')}
              sx={{
                borderRadius: 2.25,
                mx: 1.25,
                mb: 0.35,
                py: 0.85,
                px: 1.5,
                color: location.pathname.startsWith('/admin') ? 'secondary.main' : 'text.secondary',
              }}
            >
              <ListItemIcon sx={{ minWidth: 34, color: 'inherit' }}>
                <AdminPanelSettingsOutlined fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="Admin Console"
                primaryTypographyProps={{ fontSize: '0.86rem', fontWeight: 600 }}
              />
            </ListItemButton>
          </Box>
        )}

        <Divider sx={{ my: 1.75, mx: 2 }} />
        <Typography
          variant="overline"
          sx={{ px: 2.5, display: 'block', mb: 0.75, color: 'text.secondary', fontWeight: 700 }}
        >
          Planned Roadmap
        </Typography>
        <List disablePadding>{plannedItems.map(renderNavItem)}</List>
      </Box>
      <Divider />
      <Box sx={{ p: 2 }}>
        <Stack
          direction="row"
          spacing={1.25}
          alignItems="center"
          sx={{
            p: 1.25,
            borderRadius: 2.5,
            bgcolor: alpha(theme.palette.primary.main, 0.06),
            border: `1px solid ${alpha(theme.palette.primary.main, 0.16)}`,
          }}
        >
          <Avatar
            sx={{
              width: 34,
              height: 34,
              fontSize: '0.85rem',
              fontWeight: 700,
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
            }}
          >
            {user?.name?.charAt(0).toUpperCase() ?? 'U'}
          </Avatar>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="body2" fontWeight={600} noWrap>
              {user?.name ?? 'Member'}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap display="block">
              {user?.planTier === 'premium' ? 'Premium Plan' : 'Free Plan'} · M4
            </Typography>
          </Box>
        </Stack>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      {isDesktop ? (
        <Box sx={{ width: DRAWER_WIDTH, flexShrink: 0 }}>
          <Box
            sx={{
              position: 'fixed',
              top: 0,
              left: 0,
              width: DRAWER_WIDTH,
              height: '100vh',
            }}
          >
            {drawerContent}
          </Box>
        </Box>
      ) : (
        <Drawer
          open={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
          ModalProps={{ keepMounted: true }}
          PaperProps={{ sx: { width: DRAWER_WIDTH, border: 'none' } }}
        >
          {drawerContent}
        </Drawer>
      )}

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <Box
          component="header"
          sx={{
            position: 'sticky',
            top: 0,
            zIndex: 1100,
            bgcolor: alpha(theme.palette.background.paper, 0.85),
            backdropFilter: 'blur(14px)',
            borderBottom: `1px solid ${theme.palette.divider}`,
          }}
        >
          <Toolbar sx={{ justifyContent: 'space-between', px: { xs: 2, md: 3.5 } }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              {!isDesktop && (
                <IconButton
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="Open navigation menu"
                  edge="start"
                >
                  <MenuOutlined />
                </IconButton>
              )}
              {!isDesktop && <FitMindLogo size={28} />}
              {isDesktop && (
                <Chip
                  size="small"
                  variant="outlined"
                  label="Milestone 4 · AI Coach & Daily Plan"
                  sx={{
                    borderColor: alpha(theme.palette.primary.main, 0.35),
                    color: 'primary.main',
                    bgcolor: alpha(theme.palette.primary.main, 0.06),
                  }}
                />
              )}
            </Stack>

            <Stack direction="row" spacing={1} alignItems="center">
              <Tooltip title={`Switch to ${themeMode === 'dark' ? 'light' : 'dark'} theme`}>
                <IconButton onClick={toggleTheme} aria-label="Toggle theme">
                  {themeMode === 'dark' ? (
                    <LightModeOutlined fontSize="small" />
                  ) : (
                    <DarkModeOutlined fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
              <IconButton
                onClick={(e) => setAnchorEl(e.currentTarget)}
                aria-label="Open account menu"
                sx={{ p: 0.5 }}
              >
                <Avatar
                  sx={{
                    width: 34,
                    height: 34,
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    bgcolor: 'secondary.main',
                    color: 'secondary.contrastText',
                  }}
                >
                  {user?.name?.charAt(0).toUpperCase() ?? 'U'}
                </Avatar>
              </IconButton>
              <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={() => setAnchorEl(null)}
                transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
              >
                <Box sx={{ px: 2, py: 1 }}>
                  <Typography variant="subtitle2">{user?.name}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {user?.email}
                  </Typography>
                </Box>
                <Divider />
                <MenuItem
                  onClick={() => {
                    setAnchorEl(null);
                    navigate('/app/profile');
                  }}
                >
                  <ListItemIcon>
                    <PersonOutlineOutlined fontSize="small" />
                  </ListItemIcon>
                  Health Profile
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setAnchorEl(null);
                    navigate('/app/settings');
                  }}
                >
                  <ListItemIcon>
                    <SettingsOutlined fontSize="small" />
                  </ListItemIcon>
                  Settings & Privacy
                </MenuItem>
                <Divider />
                <MenuItem onClick={handleLogout} sx={{ color: 'error.main' }}>
                  <ListItemIcon sx={{ color: 'inherit' }}>
                    <LogoutOutlined fontSize="small" />
                  </ListItemIcon>
                  Sign out
                </MenuItem>
              </Menu>
            </Stack>
          </Toolbar>
        </Box>

        <Box
          component="main"
          sx={{
            flex: 1,
            width: '100%',
            maxWidth: 1280,
            mx: 'auto',
            px: { xs: 2, sm: 3, md: 4 },
            py: { xs: 3, md: 4 },
          }}
        >
          <Outlet />
        </Box>
      </Box>

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={4500}
        onClose={clearToast}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        {toast ? (
          <Alert severity={toast.severity} onClose={clearToast} variant="filled" sx={{ borderRadius: 2.5 }}>
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
