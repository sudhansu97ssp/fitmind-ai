import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Grid,
  IconButton,
  Stack,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  ArrowForwardOutlined,
  AutoAwesomeOutlined,
  DarkModeOutlined,
  LightModeOutlined,
  MicNoneOutlined,
  PhotoCameraOutlined,
  RestaurantMenuOutlined,
  SecurityOutlined,
  TimelineOutlined,
  TrendingDownOutlined,
} from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { FitMindLogo } from '../../components/FitMindLogo';
import { useUiStore } from '../../stores/ui.store';

const PILLARS = [
  {
    icon: <TrendingDownOutlined />,
    title: 'Deterministic Health Engine',
    body: 'Verified BMI, Mifflin-St Jeor BMR, TDEE, safe calorie targets, and trend-based plateau math — never invented by AI.',
  },
  {
    icon: <RestaurantMenuOutlined />,
    title: 'Indian & Odisha Diet Planning',
    body: 'Structured meal plans tailored to your goals, allergies, dietary preference, budget, and preferred regional cuisines.',
  },
  {
    icon: <AutoAwesomeOutlined />,
    title: 'AI Daily Health Orchestrator',
    body: 'Context-aware daily action plans grounded in your real weight, food, hydration, activity, and sleep records.',
  },
  {
    icon: <MicNoneOutlined />,
    title: 'Voice & Photo Logging',
    body: 'Log meals, water, weight, or sleep naturally with confirmation-gated voice intents and multimodal food recognition.',
  },
  {
    icon: <TimelineOutlined />,
    title: 'Unified Health Timeline',
    body: 'Every milestone, meal, workout, lab report, and AI insight organized chronologically with idempotent tracking.',
  },
  {
    icon: <SecurityOutlined />,
    title: 'Privacy & Consent First',
    body: 'Rotating refresh sessions, per-user isolation, granular AI & medical-document consents, JSON export, and full deletion.',
  },
];

export function LandingPage() {
  const theme = useTheme();
  const themeMode = useUiStore((s) => s.themeMode);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: 'background.default',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Ambient Emerald/Teal gradient glow */}
      <Box
        sx={{
          position: 'absolute',
          top: -180,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 1100,
          height: 520,
          borderRadius: '50%',
          background:
            themeMode === 'dark'
              ? 'radial-gradient(ellipse at center, rgba(16,185,129,0.2) 0%, rgba(13,148,136,0.08) 45%, transparent 72%)'
              : 'radial-gradient(ellipse at center, rgba(16,185,129,0.16) 0%, rgba(13,148,136,0.06) 45%, transparent 72%)',
          pointerEvents: 'none',
        }}
      />

      {/* Navbar */}
      <Box
        component="header"
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 100,
          backdropFilter: 'blur(14px)',
          bgcolor: alpha(theme.palette.background.default, 0.8),
          borderBottom: `1px solid ${theme.palette.divider}`,
        }}
      >
        <Container maxWidth="lg">
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ py: 2 }}
          >
            <FitMindLogo size={34} />
            <Stack direction="row" spacing={1.25} alignItems="center">
              <IconButton onClick={toggleTheme} aria-label="Toggle color theme" size="small">
                {themeMode === 'dark' ? (
                  <LightModeOutlined fontSize="small" />
                ) : (
                  <DarkModeOutlined fontSize="small" />
                )}
              </IconButton>
              <Button component={RouterLink} to="/login" variant="text" color="inherit">
                Sign in
              </Button>
              <Button
                component={RouterLink}
                to="/register"
                variant="contained"
                color="primary"
                endIcon={<ArrowForwardOutlined fontSize="small" />}
              >
                Get started
              </Button>
            </Stack>
          </Stack>
        </Container>
      </Box>

      {/* Hero */}
      <Container maxWidth="lg" sx={{ position: 'relative', pt: { xs: 8, md: 12 }, pb: { xs: 8, md: 10 } }}>
        <Stack spacing={3} alignItems="center" textAlign="center" sx={{ maxWidth: 820, mx: 'auto' }}>
          <Chip
            icon={<AutoAwesomeOutlined fontSize="small" />}
            label="Personal Health, Nutrition & Weight Intelligence"
            variant="outlined"
            sx={{
              px: 1,
              borderColor: alpha(theme.palette.primary.main, 0.35),
              bgcolor: alpha(theme.palette.primary.main, 0.08),
              color: 'primary.main',
            }}
          />
          <Typography variant="h1" sx={{ fontSize: { xs: '2.4rem', sm: '3.4rem', md: '4rem' } }}>
            Your calm, intelligent{' '}
            <Box
              component="span"
              sx={{
                background: 'linear-gradient(135deg, #10B981 0%, #2DD4BF 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              health companion
            </Box>
          </Typography>
          <Typography
            variant="h6"
            color="text.secondary"
            sx={{ fontWeight: 400, maxWidth: 650, lineHeight: 1.6 }}
          >
            FitMind AI unites deterministic health science, regional Indian & Odisha nutrition planning,
            weight trend analytics, voice & photo logging, and Google Gemini coaching inside one secure platform.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ pt: 1 }}>
            <Button
              component={RouterLink}
              to="/register"
              variant="contained"
              size="large"
              endIcon={<ArrowForwardOutlined />}
              sx={{ px: 3.5, py: 1.35 }}
            >
              Create your account
            </Button>
            <Button
              component={RouterLink}
              to="/login"
              variant="outlined"
              size="large"
              sx={{ px: 3.5, py: 1.35 }}
            >
              Sign in to workspace
            </Button>
          </Stack>
          <Stack
            direction="row"
            spacing={3}
            justifyContent="center"
            flexWrap="wrap"
            sx={{ pt: 2, color: 'text.secondary' }}
          >
            <Stack direction="row" spacing={0.75} alignItems="center">
              <SecurityOutlined fontSize="small" color="primary" />
              <Typography variant="caption" fontWeight={600}>
                Strict user data isolation
              </Typography>
            </Stack>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <PhotoCameraOutlined fontSize="small" color="secondary" />
              <Typography variant="caption" fontWeight={600}>
                Confirmation-gated AI logging
              </Typography>
            </Stack>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <TrendingDownOutlined fontSize="small" color="primary" />
              <Typography variant="caption" fontWeight={600}>
                No fake metrics or diagnoses
              </Typography>
            </Stack>
          </Stack>
        </Stack>
      </Container>

      {/* Feature Pillars */}
      <Container maxWidth="lg" sx={{ pb: { xs: 8, md: 12 } }}>
        <Grid container spacing={2.5}>
          {PILLARS.map((pillar) => (
            <Grid item xs={12} sm={6} md={4} key={pillar.title}>
              <Card
                sx={{
                  height: '100%',
                  transition: 'transform 180ms ease, border-color 180ms ease',
                  '&:hover': {
                    transform: 'translateY(-3px)',
                    borderColor: alpha(theme.palette.primary.main, 0.4),
                  },
                }}
              >
                <CardContent sx={{ p: 3 }}>
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 2.5,
                      bgcolor: alpha(theme.palette.primary.main, 0.12),
                      color: 'primary.main',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      mb: 2,
                    }}
                  >
                    {pillar.icon}
                  </Box>
                  <Typography variant="h6" sx={{ mb: 1, fontSize: '1.05rem' }}>
                    {pillar.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                    {pillar.body}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>

        <Box
          sx={{
            mt: 8,
            pt: 4,
            borderTop: `1px solid ${theme.palette.divider}`,
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 2,
          }}
        >
          <Typography variant="caption" color="text.secondary">
            FitMind AI provides wellness guidance and educational insights — not medical diagnosis or treatment.
          </Typography>
          <Typography variant="caption" color="text.secondary">
            © {new Date().getFullYear()} FitMind AI
          </Typography>
        </Box>
      </Container>
    </Box>
  );
}
