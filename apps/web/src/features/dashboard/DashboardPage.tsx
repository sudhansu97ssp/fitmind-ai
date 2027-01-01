import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  LinearProgress,
  Skeleton,
  Stack,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  ArrowForwardOutlined,
  LocalFireDepartmentOutlined,
  MonitorWeightOutlined,
  PersonOutlineOutlined,
  ScaleOutlined,
  SettingsOutlined,
} from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import { Link as RouterLink } from 'react-router-dom';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  FITMIND_NAV_ITEMS,
  type ApiSuccessResponse,
  type DailyNutritionTotalsDto,
  type HealthCalculationResult,
  type HealthProfileDto,
  type WaterSummaryDto,
  type WeightSummaryDto,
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
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<HealthProfileDto | null>>('/api/v1/health/profile'))
        .data.data,
  });

  const calcQuery = useQuery({
    queryKey: ['health-calculations'],
    queryFn: async () =>
      (
        await apiClient.get<ApiSuccessResponse<HealthCalculationResult | null>>(
          '/api/v1/health/calculations',
        )
      ).data.data,
  });

  const weightQuery = useQuery({
    queryKey: ['weight-summary'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<WeightSummaryDto>>('/api/v1/weight/summary')).data
        .data,
  });

  const foodQuery = useQuery({
    queryKey: ['food-daily'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<DailyNutritionTotalsDto>>('/api/v1/food/logs')).data
        .data,
  });

  const waterQuery = useQuery({
    queryKey: ['water-summary'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<WaterSummaryDto>>('/api/v1/water/summary')).data
        .data,
  });

  const profile = profileQuery.data;
  const calc = calcQuery.data;
  const weight = weightQuery.data;
  const activeCount = FITMIND_NAV_ITEMS.filter((i) => i.implemented).length;
  const totalCount = FITMIND_NAV_ITEMS.length;

  const handleResendVerification = async () => {
    try {
      const res = await apiClient.post<ApiSuccessResponse<{ emailSent: boolean }>>(
        '/api/v1/auth/resend-verification',
      );
      showToast(
        res.data.data.emailSent
          ? 'Verification email sent!'
          : 'Email provider is not yet configured on this server.',
        res.data.data.emailSent ? 'success' : 'warning',
      );
    } catch {
      showToast('Could not send verification email right now.', 'error');
    }
  };

  return (
    <Box>
      <PageHeader
        title={`Welcome, ${user?.name?.split(' ')[0] ?? 'there'}`}
        subtitle="Your live FitMind AI health command center — all values come deterministically from your MongoDB records."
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
            to={profile ? '/app/weight' : '/onboarding'}
            variant="contained"
            endIcon={<ArrowForwardOutlined fontSize="small" />}
          >
            {profile ? 'Log weight' : 'Complete onboarding'}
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
            Your email is unverified. Live email delivery requires configuring <code>RESEND_API_KEY</code>.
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
            Complete onboarding to unlock deterministic BMI, Mifflin-St Jeor BMR, TDEE, and safe macro targets.
          </Alert>
        )}

        {/* Deterministic KPI Cards */}
        <Grid container spacing={2.5}>
          <Grid item xs={12} sm={6} md={3}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 2.75 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    BMI
                  </Typography>
                  <MonitorWeightOutlined fontSize="small" color="primary" />
                </Stack>
                {calcQuery.isLoading ? (
                  <Skeleton height={42} width="55%" />
                ) : calc ? (
                  <>
                    <Typography variant="h4" className="tabular-nums" sx={{ mt: 0.5 }}>
                      {calc.bmi.value}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {calc.bmi.label} · {calc.bmi.healthyRangeMinKg}–{calc.bmi.healthyRangeMaxKg} kg
                    </Typography>
                  </>
                ) : (
                  <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>
                    —
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 2.75 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    Daily Target
                  </Typography>
                  <LocalFireDepartmentOutlined fontSize="small" color="primary" />
                </Stack>
                {calcQuery.isLoading ? (
                  <Skeleton height={42} width="65%" />
                ) : calc ? (
                  <>
                    <Typography variant="h4" className="tabular-nums" sx={{ mt: 0.5 }}>
                      {calc.calories.targetKcal}
                      <Typography component="span" variant="body2" color="text.secondary">
                        {' '}kcal
                      </Typography>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      TDEE {calc.tdee.valueKcal} · BMR {calc.bmr.valueKcal}
                    </Typography>
                  </>
                ) : (
                  <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>
                    —
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 2.75 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    Protein Target
                  </Typography>
                  <Chip size="small" label={calc ? `${calc.macros.proteinPct}%` : '—'} />
                </Stack>
                {calcQuery.isLoading ? (
                  <Skeleton height={42} width="55%" />
                ) : calc ? (
                  <>
                    <Typography variant="h4" className="tabular-nums" sx={{ mt: 0.5 }}>
                      {calc.macros.proteinG}
                      <Typography component="span" variant="body2" color="text.secondary">
                        {' '}g
                      </Typography>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      C {calc.macros.carbsG}g · F {calc.macros.fatG}g · Fibre {calc.macros.fiberG}g
                    </Typography>
                  </>
                ) : (
                  <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>
                    —
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 2.75 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    Weight Progress
                  </Typography>
                  <ScaleOutlined fontSize="small" color="secondary" />
                </Stack>
                {weightQuery.isLoading ? (
                  <Skeleton height={42} width="65%" />
                ) : weight?.currentWeightKg != null ? (
                  <>
                    <Typography variant="h4" className="tabular-nums" sx={{ mt: 0.5 }}>
                      {weight.currentWeightKg}
                      <Typography component="span" variant="body2" color="text.secondary">
                        {' '}kg
                      </Typography>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Target {weight.targetWeightKg ?? '—'} kg
                      {weight.goalCompletionPct != null ? ` · ${weight.goalCompletionPct}% done` : ''}
                    </Typography>
                  </>
                ) : (
                  <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>
                    —
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Trend Sparkline + Quick Actions */}
        <Grid container spacing={2.5}>
          <Grid item xs={12} md={4}>
            <Card>
              <CardContent sx={{ p: 2.5 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    Today&apos;s Calories
                  </Typography>
                  <Button component={RouterLink} to="/app/food" size="small">
                    Log
                  </Button>
                </Stack>
                <Typography variant="h5" className="tabular-nums">
                  {foodQuery.data?.totals.calories ?? 0}{' '}
                  <Typography component="span" variant="caption" color="text.secondary">
                    / {calc?.calories.targetKcal ?? 2000} kcal
                  </Typography>
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={Math.min(
                    100,
                    Math.round(
                      ((foodQuery.data?.totals.calories ?? 0) /
                        Math.max(1, calc?.calories.targetKcal ?? 2000)) *
                        100,
                    ),
                  )}
                  sx={{ height: 7, borderRadius: 999, mt: 1.25 }}
                />
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={4}>
            <Card>
              <CardContent sx={{ p: 2.5 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    Today&apos;s Protein
                  </Typography>
                  <Button component={RouterLink} to="/app/diet" size="small">
                    Plan
                  </Button>
                </Stack>
                <Typography variant="h5" className="tabular-nums">
                  {foodQuery.data?.totals.proteinG ?? 0}{' '}
                  <Typography component="span" variant="caption" color="text.secondary">
                    / {calc?.macros.proteinG ?? 100} g
                  </Typography>
                </Typography>
                <LinearProgress
                  variant="determinate"
                  color="secondary"
                  value={Math.min(
                    100,
                    Math.round(
                      ((foodQuery.data?.totals.proteinG ?? 0) /
                        Math.max(1, calc?.macros.proteinG ?? 100)) *
                        100,
                    ),
                  )}
                  sx={{ height: 7, borderRadius: 999, mt: 1.25 }}
                />
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={4}>
            <Card>
              <CardContent sx={{ p: 2.5 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    Today&apos;s Water
                  </Typography>
                  <Button component={RouterLink} to="/app/water" size="small">
                    Add
                  </Button>
                </Stack>
                <Typography variant="h5" className="tabular-nums">
                  {((waterQuery.data?.consumedMl ?? 0) / 1000).toFixed(2)}{' '}
                  <Typography component="span" variant="caption" color="text.secondary">
                    / {((waterQuery.data?.dailyTargetMl ?? 2500) / 1000).toFixed(2)} L
                  </Typography>
                </Typography>
                <LinearProgress
                  variant="determinate"
                  color="info"
                  value={waterQuery.data?.progressPct ?? 0}
                  sx={{ height: 7, borderRadius: 999, mt: 1.25 }}
                />
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        <Grid container spacing={2.5}>
          <Grid item xs={12} md={7}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 3 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Box>
                    <Typography variant="h6">Weight Rolling Trend</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {weight?.plateau.message}
                    </Typography>
                  </Box>
                  <Button component={RouterLink} to="/app/weight" size="small">
                    Open tracker
                  </Button>
                </Stack>
                {weight?.trend?.length ? (
                  <Box sx={{ width: '100%', height: 220 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={weight.trend.slice(-21)}>
                        <defs>
                          <linearGradient id="fmGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={theme.palette.primary.main} stopOpacity={0.3} />
                            <stop offset="95%" stopColor={theme.palette.primary.main} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="dateLocal" stroke={theme.palette.text.secondary} fontSize={11} />
                        <YAxis domain={['auto', 'auto']} stroke={theme.palette.text.secondary} fontSize={11} />
                        <RechartsTooltip
                          contentStyle={{
                            backgroundColor: theme.palette.background.paper,
                            borderColor: theme.palette.divider,
                            borderRadius: 10,
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="movingAvg7d"
                          name="7d avg (kg)"
                          stroke={theme.palette.primary.main}
                          strokeWidth={2.5}
                          fill="url(#fmGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </Box>
                ) : (
                  <Alert severity="info">
                    No weight logs yet. Log your first entry in <strong>Weight Tracker</strong> to visualize your trend.
                  </Alert>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={5}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  Quick Actions & Macro Split
                </Typography>
                {calc && (
                  <Stack spacing={1.25} sx={{ mb: 3 }}>
                    {[
                      { label: 'Protein', pct: calc.macros.proteinPct, g: calc.macros.proteinG, color: 'primary' as const },
                      { label: 'Carbs', pct: calc.macros.carbsPct, g: calc.macros.carbsG, color: 'secondary' as const },
                      { label: 'Fats', pct: calc.macros.fatPct, g: calc.macros.fatG, color: 'warning' as const },
                    ].map((m) => (
                      <Box key={m.label}>
                        <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.4 }}>
                          <Typography variant="caption" fontWeight={600}>
                            {m.label}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" className="tabular-nums">
                            {m.g}g ({m.pct}%)
                          </Typography>
                        </Stack>
                        <LinearProgress
                          variant="determinate"
                          value={Math.min(100, m.pct)}
                          color={m.color}
                          sx={{ height: 6, borderRadius: 999 }}
                        />
                      </Box>
                    ))}
                  </Stack>
                )}
                <Stack spacing={1.25}>
                  {[
                    { to: '/app/weight', icon: <ScaleOutlined color="primary" />, title: 'Weight & Body Tracker', desc: 'Logs, plateau analysis & measurements' },
                    { to: '/app/profile', icon: <PersonOutlineOutlined color="secondary" />, title: 'Health Profile & Calculations', desc: 'BMI, BMR, TDEE, Odisha cuisine & safety flags' },
                    { to: '/app/settings', icon: <SettingsOutlined color="action" />, title: 'Sessions & Privacy', desc: 'Device revoke, consents & GDPR export' },
                  ].map((action) => (
                    <Box
                      key={action.to}
                      component={RouterLink}
                      to={action.to}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        p: 1.5,
                        borderRadius: 2.5,
                        textDecoration: 'none',
                        color: 'inherit',
                        border: `1px solid ${theme.palette.divider}`,
                        '&:hover': {
                          borderColor: 'primary.main',
                          bgcolor: alpha(theme.palette.primary.main, 0.04),
                        },
                      }}
                    >
                      {action.icon}
                      <Box>
                        <Typography variant="subtitle2">{action.title}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {action.desc}
                        </Typography>
                      </Box>
                    </Box>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {calc && calc.safetyFlags.length > 0 && (
          <Stack spacing={1}>
            {calc.safetyFlags.map((flag) => (
              <Alert
                key={flag.code}
                severity={flag.severity === 'caution' ? 'error' : flag.severity === 'warning' ? 'warning' : 'info'}
              >
                {flag.message}
              </Alert>
            ))}
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
