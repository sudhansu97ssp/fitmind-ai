import {
  Alert,
  Avatar,
  Box,
  Chip,
  Collapse,
  Dialog,
  Divider,
  Drawer,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Snackbar,
  Stack,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  alpha,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  AccessibilityNewOutlined,
  AdminPanelSettingsOutlined,
  AssessmentOutlined,
  AutoAwesomeOutlined,
  BedtimeOutlined,
  CalendarTodayOutlined,
  ChevronLeftOutlined,
  ChevronRightOutlined,
  DarkModeOutlined,
  DashboardOutlined,
  DescriptionOutlined,
  DirectionsRunOutlined,
  ExpandMoreOutlined,
  FastfoodOutlined,
  FitnessCenterOutlined,
  GroupsOutlined,
  BiotechOutlined,
  FactCheckOutlined,
  BoltOutlined,
  HubOutlined,
  InsightsOutlined,
  KitchenOutlined,
  LightModeOutlined,
  LogoutOutlined,
  MenuBookOutlined,
  MenuOutlined,
  MicNoneOutlined,
  NotificationsNoneOutlined,
  PersonOutlineOutlined,
  PsychologyOutlined,
  RestaurantMenuOutlined,
  RestaurantOutlined,
  ScaleOutlined,
  ScienceOutlined,
  SearchOutlined,
  SettingsOutlined,
  ShoppingCartOutlined,
  SpaOutlined,
  TimelineOutlined,
  TrackChangesOutlined,
  WaterDropOutlined,
} from '@mui/icons-material';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { FITMIND_NAV_ITEMS, type AppNavItem } from '@fitmind/shared';
import { FitMindLogo } from '../components/FitMindLogo';
import { VoiceLogDialog } from '../features/voice-logging/VoiceLogDialog';
import { apiClient } from '../lib/api';
import { useAuthStore } from '../stores/auth.store';
import { useUiStore } from '../stores/ui.store';

const DRAWER_WIDTH = 264;
const RAIL_WIDTH = 76;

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
  'digital-twin': <HubOutlined fontSize="small" />,
  simulator: <ScienceOutlined fontSize="small" />,
  insights: <InsightsOutlined fontSize="small" />,
  pantry: <KitchenOutlined fontSize="small" />,
  restaurant: <FastfoodOutlined fontSize="small" />,
  recovery: <SpaOutlined fontSize="small" />,
  calendar: <CalendarTodayOutlined fontSize="small" />,
  challenges: <GroupsOutlined fontSize="small" />,
  'workout-form': <AccessibilityNewOutlined fontSize="small" />,
  metrics: <BiotechOutlined fontSize="small" />,
  scorecard: <FactCheckOutlined fontSize="small" />,
  'command-centre': <BoltOutlined fontSize="small" />,
};

interface NavSection {
  id: string;
  label: string;
  icon: ReactNode;
  keys: string[];
}

const PINNED_KEYS = ['dashboard', 'daily-plan', 'coach'];

const NAV_SECTIONS: NavSection[] = [
  {
    id: 'nutrition',
    label: 'Nutrition & Pantry',
    icon: <RestaurantMenuOutlined sx={{ fontSize: 17 }} />,
    keys: ['diet', 'food', 'water', 'pantry', 'restaurant', 'grocery'],
  },
  {
    id: 'fitness',
    label: 'Fitness & Recovery',
    icon: <FitnessCenterOutlined sx={{ fontSize: 17 }} />,
    keys: ['activity', 'workouts', 'workout-form', 'sleep', 'recovery'],
  },
  {
    id: 'intelligence',
    label: 'Insights & AI Tools',
    icon: <InsightsOutlined sx={{ fontSize: 17 }} />,
    keys: ['command-centre', 'scorecard', 'digital-twin', 'simulator', 'insights', 'reports'],
  },
  {
    id: 'tracking',
    label: 'Progress & Social',
    icon: <TimelineOutlined sx={{ fontSize: 17 }} />,
    keys: ['weight', 'metrics', 'timeline', 'habits', 'journal', 'challenges', 'documents'],
  },
  {
    id: 'account',
    label: 'Schedule & Account',
    icon: <CalendarTodayOutlined sx={{ fontSize: 17 }} />,
    keys: ['calendar', 'notifications', 'profile', 'settings'],
  },
];

function isPathSelected(item: AppNavItem, pathname: string): boolean {
  return item.path === '/app'
    ? pathname === '/app'
    : pathname.startsWith(item.path);
}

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
  const setVoiceDialogOpen = useUiStore((s) => s.setVoiceDialogOpen);
  const toast = useUiStore((s) => s.toast);
  const clearToast = useUiStore((s) => s.clearToast);
  const showToast = useUiStore((s) => s.showToast);

  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');

  const itemByKey = useMemo(
    () => new Map(FITMIND_NAV_ITEMS.map((item) => [item.key, item])),
    [],
  );

  const pinnedItems = useMemo(
    () => PINNED_KEYS.map((k) => itemByKey.get(k)).filter((i): i is AppNavItem => Boolean(i)),
    [itemByKey],
  );

  // Determine which section owns the active route so it stays cleanly expanded
  const activeSectionId = useMemo(() => {
    for (const sec of NAV_SECTIONS) {
      if (
        sec.keys.some((k) => {
          const item = itemByKey.get(k);
          return item ? isPathSelected(item, location.pathname) : false;
        })
      ) {
        return sec.id;
      }
    }
    return null;
  }, [itemByKey, location.pathname]);

  // Keep only the active section (or user-clicked section) expanded by default — zero giant scroll!
  const [openSectionId, setOpenSectionId] = useState<string | null>(activeSectionId ?? 'nutrition');

  useEffect(() => {
    if (activeSectionId) setOpenSectionId(activeSectionId);
  }, [activeSectionId]);

  // Keyboard shortcut: Ctrl+K / Cmd+K opens quick command jump palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredCommandItems = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    if (!q) return FITMIND_NAV_ITEMS;
    return FITMIND_NAV_ITEMS.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q),
    );
  }, [commandQuery]);

  const effectiveWidth = isDesktop && sidebarCollapsed ? RAIL_WIDTH : DRAWER_WIDTH;
  const isRail = isDesktop && sidebarCollapsed;

  const handleNav = (path: string) => {
    navigate(path);
    setMobileNavOpen(false);
    setCommandOpen(false);
    setCommandQuery('');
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

  const renderNavItem = (item: AppNavItem, nested = false) => {
    const selected = isPathSelected(item, location.pathname);

    const button = (
      <ListItemButton
        key={item.key}
        selected={selected}
        onClick={() => handleNav(item.path)}
        sx={{
          position: 'relative',
          borderRadius: 2.25,
          mx: isRail ? 1 : 1.25,
          ml: !isRail && nested ? 2.25 : undefined,
          mb: 0.25,
          py: isRail ? 1.05 : 0.65,
          px: isRail ? 0 : 1.25,
          justifyContent: isRail ? 'center' : 'flex-start',
          color: selected ? 'primary.main' : 'text.secondary',
          bgcolor: selected ? alpha(theme.palette.primary.main, 0.1) : 'transparent',
          transition: 'all 160ms ease',
          '&::before':
            selected && !isRail
              ? {
                  content: '""',
                  position: 'absolute',
                  left: 0,
                  top: '22%',
                  bottom: '22%',
                  width: 3,
                  borderRadius: 99,
                  bgcolor: 'primary.main',
                }
              : undefined,
          '&.Mui-selected': {
            bgcolor: alpha(theme.palette.primary.main, 0.11),
            '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.16) },
          },
          '&:hover': {
            bgcolor: alpha(theme.palette.text.primary, 0.045),
            color: 'text.primary',
          },
        }}
      >
        <ListItemIcon
          sx={{
            minWidth: isRail ? 0 : 30,
            color: selected ? 'primary.main' : 'text.secondary',
            justifyContent: 'center',
          }}
        >
          {NAV_ICONS[item.key] ?? <CalendarTodayOutlined fontSize="small" />}
        </ListItemIcon>
        {!isRail && (
          <ListItemText
            primary={item.label}
            primaryTypographyProps={{
              fontSize: '0.83rem',
              fontWeight: selected ? 650 : 500,
              noWrap: true,
            }}
          />
        )}
        {!isRail && item.key === 'daily-plan' && (
          <Chip
            size="small"
            label="AI"
            sx={{
              height: 18,
              fontSize: '0.62rem',
              fontWeight: 700,
              bgcolor: alpha(theme.palette.primary.main, 0.14),
              color: 'primary.main',
            }}
          />
        )}
      </ListItemButton>
    );

    if (isRail) {
      return (
        <Tooltip key={item.key} title={item.label} placement="right" arrow>
          {button}
        </Tooltip>
      );
    }
    return button;
  };

  const drawerContent = (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.paper',
        borderRight: `1px solid ${theme.palette.divider}`,
        overflow: 'hidden',
      }}
    >
      {/* Brand + Collapse Toggle */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent={isRail ? 'center' : 'space-between'}
        sx={{ px: isRail ? 1 : 2, py: 1.75, minHeight: 64 }}
      >
        <Box
          onClick={() => handleNav('/app')}
          sx={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
        >
          <FitMindLogo size={30} showText={!isRail} />
        </Box>
        {isDesktop && !isRail && (
          <Tooltip title="Collapse sidebar" placement="right">
            <IconButton
              size="small"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              sx={{ color: 'text.secondary' }}
            >
              <ChevronLeftOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Stack>

      {isDesktop && isRail && (
        <Box sx={{ display: 'flex', justifyContent: 'center', pb: 1 }}>
          <Tooltip title="Expand sidebar" placement="right">
            <IconButton
              size="small"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              sx={{ color: 'text.secondary' }}
            >
              <ChevronRightOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      )}

      <Divider />

      {/* Main Scrollable Area (clean & compact!) */}
      <Box
        sx={{
          flex: 1,
          overflowY: 'auto',
          py: 1.25,
          '&::-webkit-scrollbar': { width: 4 },
          '&::-webkit-scrollbar-thumb': {
            bgcolor: alpha(theme.palette.text.secondary, 0.2),
            borderRadius: 99,
          },
        }}
      >
        {/* Pinned Essentials */}
        {!isRail && (
          <Typography
            variant="overline"
            sx={{
              px: 2.25,
              display: 'block',
              mb: 0.5,
              color: 'text.secondary',
              fontSize: '0.66rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
            }}
          >
            Essentials
          </Typography>
        )}
        <List disablePadding>{pinnedItems.map((i) => renderNavItem(i, false))}</List>

        <Divider sx={{ my: 1.25, mx: isRail ? 1.5 : 2 }} />

        {/* Collapsible Categories on Expanded Sidebar / Grouped Icons on Rail */}
        {isRail ? (
          <List disablePadding>
            {NAV_SECTIONS.flatMap((sec) => sec.keys)
              .map((k) => itemByKey.get(k))
              .filter((i): i is AppNavItem => Boolean(i))
              .map((i) => renderNavItem(i, false))}
          </List>
        ) : (
          <Stack spacing={0.25}>
            {NAV_SECTIONS.map((sec) => {
              const isOpen = openSectionId === sec.id;
              const hasActiveChild = activeSectionId === sec.id;
              const items = sec.keys
                .map((k) => itemByKey.get(k))
                .filter((i): i is AppNavItem => Boolean(i));

              return (
                <Box key={sec.id}>
                  <ListItemButton
                    onClick={() => setOpenSectionId(isOpen ? null : sec.id)}
                    sx={{
                      mx: 1.25,
                      borderRadius: 2,
                      py: 0.7,
                      px: 1.25,
                      color: hasActiveChild ? 'text.primary' : 'text.secondary',
                      '&:hover': {
                        bgcolor: alpha(theme.palette.text.primary, 0.04),
                        color: 'text.primary',
                      },
                    }}
                  >
                    <ListItemIcon
                      sx={{
                        minWidth: 28,
                        color: hasActiveChild ? 'primary.main' : 'text.secondary',
                      }}
                    >
                      {sec.icon}
                    </ListItemIcon>
                    <ListItemText
                      primary={sec.label}
                      primaryTypographyProps={{
                        fontSize: '0.78rem',
                        fontWeight: hasActiveChild ? 700 : 600,
                        letterSpacing: '0.01em',
                        noWrap: true,
                      }}
                    />
                    {hasActiveChild && !isOpen && (
                      <Box
                        sx={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          bgcolor: 'primary.main',
                          mr: 0.75,
                        }}
                      />
                    )}
                    <ExpandMoreOutlined
                      sx={{
                        fontSize: 16,
                        opacity: 0.65,
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 200ms ease',
                      }}
                    />
                  </ListItemButton>
                  <Collapse in={isOpen} timeout={180} unmountOnExit>
                    <List disablePadding sx={{ pt: 0.25, pb: 0.5 }}>
                      {items.map((item) => renderNavItem(item, true))}
                    </List>
                  </Collapse>
                </Box>
              );
            })}
          </Stack>
        )}

        {user?.role === 'admin' && (
          <Box sx={{ mt: 1 }}>
            <Divider sx={{ my: 1.25, mx: isRail ? 1.5 : 2 }} />
            <ListItemButton
              selected={location.pathname.startsWith('/admin')}
              onClick={() => handleNav('/admin')}
              sx={{
                borderRadius: 2.25,
                mx: isRail ? 1 : 1.25,
                py: 0.7,
                px: isRail ? 0 : 1.25,
                justifyContent: isRail ? 'center' : 'flex-start',
                color: location.pathname.startsWith('/admin') ? 'secondary.main' : 'text.secondary',
              }}
            >
              <ListItemIcon sx={{ minWidth: isRail ? 0 : 30, color: 'inherit', justifyContent: 'center' }}>
                <AdminPanelSettingsOutlined fontSize="small" />
              </ListItemIcon>
              {!isRail && (
                <ListItemText
                  primary="Admin Console"
                  primaryTypographyProps={{ fontSize: '0.83rem', fontWeight: 600 }}
                />
              )}
            </ListItemButton>
          </Box>
        )}
      </Box>

      <Divider />

      {/* User Card */}
      <Box sx={{ p: isRail ? 1.25 : 1.5 }}>
        <Tooltip title={isRail ? user?.name ?? 'Account' : 'Manage settings'} placement="right">
          <Stack
            direction="row"
            spacing={1.25}
            alignItems="center"
            justifyContent={isRail ? 'center' : 'flex-start'}
            onClick={() => handleNav('/app/settings')}
            sx={{
              p: isRail ? 0.75 : 1,
              borderRadius: 2.5,
              cursor: 'pointer',
              bgcolor: alpha(theme.palette.primary.main, 0.06),
              border: `1px solid ${alpha(theme.palette.primary.main, 0.16)}`,
              transition: 'background-color 150ms ease',
              '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.12) },
            }}
          >
            <Avatar
              sx={{
                width: 32,
                height: 32,
                fontSize: '0.82rem',
                fontWeight: 700,
                bgcolor: 'primary.main',
                color: 'primary.contrastText',
              }}
            >
              {user?.name?.charAt(0).toUpperCase() ?? 'U'}
            </Avatar>
            {!isRail && (
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography variant="body2" fontWeight={600} noWrap>
                  {user?.name ?? 'Member'}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap display="block">
                  {user?.planTier === 'premium' ? 'Premium Plan' : 'Free Plan'}
                </Typography>
              </Box>
            )}
          </Stack>
        </Tooltip>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      {isDesktop ? (
        <Box
          sx={{
            width: effectiveWidth,
            flexShrink: 0,
            transition: 'width 200ms cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        >
          <Box
            sx={{
              position: 'fixed',
              top: 0,
              left: 0,
              width: effectiveWidth,
              height: '100vh',
              transition: 'width 200ms cubic-bezier(0.4, 0, 0.2, 1)',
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
          <Toolbar
            sx={{
              justifyContent: 'space-between',
              px: { xs: 1.5, sm: 3, md: 3.5 },
              minHeight: { xs: 58, md: 64 },
              gap: 1,
            }}
          >
            <Stack
              direction="row"
              spacing={{ xs: 1, sm: 1.5 }}
              alignItems="center"
              sx={{ flex: 1, minWidth: 0, maxWidth: 420 }}
            >
              {!isDesktop && (
                <IconButton
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="Open navigation menu"
                  edge="start"
                  size="small"
                  sx={{ p: 1 }}
                >
                  <MenuOutlined />
                </IconButton>
              )}
              {!isDesktop && <FitMindLogo size={26} />}
              {isDesktop && (
                <Box
                  component="button"
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    px: 1.5,
                    py: 0.85,
                    borderRadius: 2.5,
                    border: `1px solid ${theme.palette.divider}`,
                    bgcolor: alpha(theme.palette.text.primary, 0.025),
                    color: 'text.secondary',
                    cursor: 'pointer',
                    transition: 'all 150ms ease',
                    '&:hover': {
                      borderColor: alpha(theme.palette.primary.main, 0.45),
                      bgcolor: alpha(theme.palette.primary.main, 0.04),
                    },
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center">
                    <SearchOutlined sx={{ fontSize: 18 }} />
                    <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.84rem' }}>
                      Jump to any page…
                    </Typography>
                  </Stack>
                  <Chip
                    size="small"
                    label="Ctrl K"
                    sx={{
                      height: 20,
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      bgcolor: alpha(theme.palette.text.primary, 0.06),
                      color: 'text.secondary',
                    }}
                  />
                </Box>
              )}
            </Stack>

            <Stack direction="row" spacing={{ xs: 0.25, sm: 0.75 }} alignItems="center" sx={{ flexShrink: 0 }}>
              {!isDesktop && (
                <Tooltip title="Quick jump">
                  <IconButton onClick={() => setCommandOpen(true)} aria-label="Quick search" size="small" sx={{ p: 0.9 }}>
                    <SearchOutlined fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
              {isDesktop && (
                <Tooltip title="Voice health logging">
                  <IconButton
                    onClick={() => setVoiceDialogOpen(true)}
                    aria-label="Open voice logging"
                    color="primary"
                  >
                    <MicNoneOutlined fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip title={`Switch to ${themeMode === 'dark' ? 'light' : 'dark'} theme`}>
                <IconButton onClick={toggleTheme} aria-label="Toggle theme" size={isDesktop ? 'medium' : 'small'} sx={{ p: isDesktop ? undefined : 0.9 }}>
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
            maxWidth: 1320,
            overflowX: 'hidden',
            mx: 'auto',
            px: { xs: 1.5, sm: 3, md: 4 },
            pt: { xs: 2, sm: 2.5, md: 3.5 },
            pb: { xs: 'calc(92px + env(safe-area-inset-bottom))', lg: 4 },
          }}
        >
          <Outlet />
        </Box>
      </Box>

      {/* Command Palette (Ctrl+K / Cmd+K) */}
      <Dialog
        open={commandOpen}
        onClose={() => {
          setCommandOpen(false);
          setCommandQuery('');
        }}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            borderRadius: 3,
            overflow: 'hidden',
            mt: { xs: 4, sm: 10 },
            alignSelf: 'flex-start',
          },
        }}
      >
        <Box sx={{ p: 1.5, borderBottom: `1px solid ${theme.palette.divider}` }}>
          <TextField
            autoFocus
            fullWidth
            size="small"
            variant="standard"
            placeholder="Search pages — diet, sleep, pantry, simulator, calendar…"
            value={commandQuery}
            onChange={(e) => setCommandQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredCommandItems.length > 0) {
                handleNav(filteredCommandItems[0].path);
              }
            }}
            InputProps={{
              disableUnderline: true,
              startAdornment: (
                <InputAdornment position="start">
                  <SearchOutlined fontSize="small" color="action" />
                </InputAdornment>
              ),
              sx: { fontSize: '0.95rem', py: 0.5 },
            }}
          />
        </Box>
        <List sx={{ maxHeight: 360, overflowY: 'auto', py: 0.75 }}>
          {filteredCommandItems.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>
              No matching pages for &ldquo;{commandQuery}&rdquo;.
            </Typography>
          ) : (
            filteredCommandItems.map((item) => (
              <ListItemButton
                key={item.key}
                onClick={() => handleNav(item.path)}
                sx={{ mx: 1, borderRadius: 2, py: 0.9 }}
              >
                <ListItemIcon sx={{ minWidth: 36, color: 'primary.main' }}>
                  {NAV_ICONS[item.key] ?? <CalendarTodayOutlined fontSize="small" />}
                </ListItemIcon>
                <ListItemText
                  primary={item.label}
                  secondary={item.description}
                  primaryTypographyProps={{ fontSize: '0.88rem', fontWeight: 600 }}
                  secondaryTypographyProps={{ fontSize: '0.76rem', noWrap: true }}
                />
              </ListItemButton>
            ))
          )}
        </List>
      </Dialog>

      {/* Mobile Bottom Navigation Bar (exact 5-column grid so center Voice FAB stays dead-center) */}
      {!isDesktop && (
        <Box
          component="nav"
          aria-label="Mobile navigation"
          sx={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 1200,
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            alignItems: 'center',
            justifyItems: 'center',
            bgcolor: alpha(theme.palette.background.paper, 0.96),
            backdropFilter: 'blur(16px)',
            borderTop: `1px solid ${theme.palette.divider}`,
            px: 0.5,
            pt: 0.75,
            pb: 'calc(0.5rem + env(safe-area-inset-bottom))',
          }}
        >
          {[
            { label: 'Home', path: '/app', icon: <DashboardOutlined fontSize="small" /> },
            { label: 'Food', path: '/app/food', icon: <RestaurantOutlined fontSize="small" /> },
          ].map((nav) => {
            const active =
              nav.path === '/app'
                ? location.pathname === '/app'
                : location.pathname.startsWith(nav.path);
            return (
              <Box
                key={nav.path}
                component="button"
                type="button"
                onClick={() => handleNav(nav.path)}
                sx={{
                  width: '100%',
                  minHeight: 48,
                  background: 'none',
                  border: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 0.25,
                  py: 0.5,
                  borderRadius: 2,
                  cursor: 'pointer',
                  color: active ? 'primary.main' : 'text.secondary',
                }}
              >
                {nav.icon}
                <Typography variant="caption" sx={{ fontSize: '0.68rem', fontWeight: active ? 700 : 500, lineHeight: 1 }}>
                  {nav.label}
                </Typography>
              </Box>
            );
          })}

          <IconButton
            onClick={() => setVoiceDialogOpen(true)}
            aria-label="Quick voice log"
            sx={{
              width: 50,
              height: 50,
              mt: -2.75,
              color: '#FFFFFF',
              background: 'linear-gradient(135deg, #059669 0%, #0D9488 100%)',
              boxShadow: '0 6px 18px rgba(5,150,105,0.42)',
              border: `3px solid ${theme.palette.background.paper}`,
              '&:hover': { filter: 'brightness(1.06)' },
            }}
          >
            <MicNoneOutlined />
          </IconButton>

          <Box
            component="button"
            type="button"
            onClick={() => handleNav('/app/weight')}
            sx={{
              width: '100%',
              minHeight: 48,
              background: 'none',
              border: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.25,
              py: 0.5,
              borderRadius: 2,
              cursor: 'pointer',
              color: location.pathname.startsWith('/app/weight') ? 'primary.main' : 'text.secondary',
            }}
          >
            <ScaleOutlined fontSize="small" />
            <Typography variant="caption" sx={{ fontSize: '0.68rem', fontWeight: location.pathname.startsWith('/app/weight') ? 700 : 500, lineHeight: 1 }}>
              Weight
            </Typography>
          </Box>

          <Box
            component="button"
            type="button"
            onClick={() => setMobileNavOpen(true)}
            sx={{
              width: '100%',
              minHeight: 48,
              background: 'none',
              border: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.25,
              py: 0.5,
              borderRadius: 2,
              cursor: 'pointer',
              color: 'text.secondary',
            }}
          >
            <MenuOutlined fontSize="small" />
            <Typography variant="caption" sx={{ fontSize: '0.68rem', fontWeight: 500, lineHeight: 1 }}>
              More
            </Typography>
          </Box>
        </Box>
      )}

      <VoiceLogDialog />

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
