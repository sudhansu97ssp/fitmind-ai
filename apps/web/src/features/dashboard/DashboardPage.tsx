import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  Skeleton,
  Stack,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  ArrowForwardOutlined,
  CheckCircleOutlineOutlined,
  PersonOutlineOutlined,
  SecurityOutlined,
  SettingsOutlined,
} from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import { Link as RouterLink } from 'react-router-dom';
import {
  FITMIND_NAV_ITEMS,
  type ApiSuccessResponse,
  type HealthProfileDto,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

export function DashboardPage() {
  const theme = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const profileQuery = useQuery({
    queryKey: ['health-profile'],
    queryFn: async () => {
      const res = await apiClient.get<ApiSuccessResponse<HealthProfileDto | null>>(
        '/api/v1/health/profile',
      );
      return res.data.data;
    },
  });

  const healthQuery = useQuery({
    queryKey: ['api-ready'],
    queryFn: async () => {
      const res = await apiClient.get<{ status: string; database: string }>('/api/ready');
      return res.data;
    },
    staleTime: 30_000,
  });

  const profile = profileQuery.data;
  const activeCount = FITMIND_NAV_ITEMS.filter((i) => i.implemented).length;
  const totalCount = FITMIND_NAV_ITEMS.length;

  const handleResendVerification = async () => {
    try {
      const res = await apiClient.post<ApiSuccessResponse<{ emailSent: boolean }>>(
        '/api/v1/auth/resend-verification',
      );
      if (res.data.data.emailSent) {
        showToast('Verification email sent!', 'success');
      } else {
        showToast(
          'Email provider is not yet configured on this server (see PROJECT_STATUS.md).',
          'warning',
        );
      }
    } catch {
      showToast('Could not send verification email right now.', 'error');
    }
  };

  return (
    <Box>
      <PageHeader
        title={`Welcome, ${user?.name?.split(' ')[0] ?? 'there'}`}
        subtitle="Your real-time FitMind AI workspace. Every metric shown here comes directly from your account database — zero mock or placeholder numbers."
        badge={
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            label={`${activeCount}/${totalCount} modules live`}
          />
        }
        action={
          <Button
            component={RouterLink}
            to={profile ? '/app/profile' : '/onboarding'}
            variant="contained"
            endIcon={<ArrowForwardOutlined fontSize="small" />}
          >
            {profile ? 'Edit profile' : 'Complete onboarding'}
          </Button>
        }
      />

      <Stack spacing={2.5}>
        {!user?.emailVerified && (
          <Alert
            severity="info"
            action={
              <Button color="inherit" size="small" onClick={handleResendVerification}>
                Resend link
              </Button>
            }
          >
            Your email address is not yet verified. Email delivery requires configuring `RESEND_API_KEY` in production.
          </Alert>
        )}

        {!profileQuery.isLoading && !profile && (
          <Alert
            severity="warning"
            action={
              <Button component={RouterLink} to="/onboarding" color="inherit" size="small">
                Start setup
              </Button>
            }
          >
            Complete your health profile onboarding to unlock deterministic BMI/BMR/TDEE calculations (M2) and personalized AI diet plans (M3).
          </Alert>
        )}

        <Grid container spacing={2.5}>
          <Grid item xs={12} md={4}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 3 }}>
                <Typography variant="overline" color="text.secondary" fontWeight={700}>
                  Account Status
                </Typography>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1, mb: 1.5 }}>
                  <CheckCircleOutlineOutlined color="primary" fontSize="small" />
                  <Typography variant="h6">Authenticated</Typography>
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  Role: <strong>{user?.role}</strong> · Plan: <strong>{user?.planTier}</strong>
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                  Rotating HttpOnly refresh sessions active.
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 3 }}>
                <Typography variant="overline" color="text.secondary" fontWeight={700}>
                  Health Profile
                </Typography>
                {profileQuery.isLoading ? (
                  <Skeleton variant="text" height={40} />
                ) : profile ? (
                  <>
                    <Typography variant="h6" sx={{ mt: 1, mb: 1 }} className="tabular-nums">
                      {profile.currentWeightKg} kg → {profile.targetWeightKg} kg
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {profile.dietaryPreference.replace('_', ' ')} · {profile.heightCm} cm ·{' '}
                      {profile.preferredCuisines.join(', ')}
                    </Typography>
                  </>
                ) : (
                  <>
                    <Typography variant="h6" sx={{ mt: 1, mb: 1 }}>
                      Not completed
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      No profile record stored in MongoDB yet.
                    </Typography>
                  </>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 3 }}>
                <Typography variant="overline" color="text.secondary" fontWeight={700}>
                  Backend & Database
                </Typography>
                {healthQuery.isLoading ? (
                  <Skeleton variant="text" height={40} />
                ) : healthQuery.isError ? (
                  <Typography variant="h6" color="error.main" sx={{ mt: 1 }}>
                    Unreachable
                  </Typography>
                ) : (
                  <>
                    <Typography variant="h6" color="primary.main" sx={{ mt: 1, mb: 1 }}>
                      {healthQuery.data?.status === 'ready' ? 'Ready' : 'Degraded'}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      MongoDB: <strong>{healthQuery.data?.database ?? 'unknown'}</strong>
                    </Typography>
                  </>
                )}
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                  Live probe via <code>GET /api/ready</code>
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        <Card>
          <CardContent sx={{ p: 3 }}>
            <Typography variant="h6" sx={{ mb: 0.5 }}>
              Active M1 Actions
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              Every action below is wired end-to-end to the NestJS API and MongoDB.
            </Typography>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <Box
                  component={RouterLink}
                  to="/app/profile"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 2,
                    p: 2,
                    borderRadius: 3,
                    textDecoration: 'none',
                    color: 'inherit',
                    border: `1px solid ${theme.palette.divider}`,
                    '&:hover': {
                      borderColor: 'primary.main',
                      bgcolor: alpha(theme.palette.primary.main, 0.04),
                    },
                  }}
                >
                  <PersonOutlineOutlined color="primary" />
                  <Box>
                    <Typography variant="subtitle2">Health Profile</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Update goals, cuisines (incl. Odisha), allergies & schedule
                    </Typography>
                  </Box>
                </Box>
              </Grid>
              <Grid item xs={12} sm={6}>
                <Box
                  component={RouterLink}
                  to="/app/settings"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 2,
                    p: 2,
                    borderRadius: 3,
                    textDecoration: 'none',
                    color: 'inherit',
                    border: `1px solid ${theme.palette.divider}`,
                    '&:hover': {
                      borderColor: 'secondary.main',
                      bgcolor: alpha(theme.palette.secondary.main, 0.04),
                    },
                  }}
                >
                  <SettingsOutlined color="secondary" />
                  <Box>
                    <Typography variant="subtitle2">Sessions, Privacy & Export</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Manage devices, AI consents, JSON data export & account deletion
                    </Typography>
                  </Box>
                </Box>
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        <Card>
          <CardContent sx={{ p: 3 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
              <SecurityOutlined fontSize="small" color="secondary" />
              <Typography variant="h6">Next Milestone: M2 — Health Calculations & Weight Tracker</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              Coming next: deterministic BMI, Mifflin-St Jeor BMR, TDEE, safe calorie targets, weight logs, trend/plateau analysis, and body measurements.
            </Typography>
          </CardContent>
        </Card>
      </Stack>
    </Box>
  );
}
