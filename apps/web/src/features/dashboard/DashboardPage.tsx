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
  FavoriteBorderOutlined,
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
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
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

interface WeeklyAnalytics {
  daily: Array<{
    dateLocal: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    waterMl: number;
    steps: number;
    sleepMin: number;
    weightKg: number | null;
  }>;
}

const METHOD_LABEL: Record<string, string> = {
  user_reported: 'Logged',
  us_navy_tape: 'Tape Est.',
  deurenberg_bmi: 'BMI Est.',
};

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
    queryKey: ['food-logs'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<DailyNutritionTotalsDto>>('/api/v1/food/logs')).data
        .data,
  });

  const waterQuery = useQuery({
    queryKey: ['water-logs'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<WaterSummaryDto>>('/api/v1/water/logs')).data.data,
  });

  const weeklyQuery = useQuery({
    queryKey: ['analytics-weekly-dashboard'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<WeeklyAnalytics>>('/api/v1/analytics/weekly')).data
        .data,
  });

  const profile = profileQuery.data;
  const calc = calcQuery.data;
  const weight = weightQuery.data;
  const comp = calc?.bodyComposition;

  const actualTotals = foodQuery.data?.totals;
  const actualMacroKcal = Math.max(
    1,
    (actualTotals?.proteinG ?? 0) * 4 +
      (actualTotals?.carbsG ?? 0) * 4 +
      (actualTotals?.fatG ?? 0) * 9,
  );
  const macroComparisonData = calc
    ? [
        {
          macro: 'Protein',
          targetPct: calc.macros.proteinPct,
          actualPct: actualTotals?.calories ? Math.round(((actualTotals.proteinG * 4) / actualMacroKcal) * 100) : 0,
        },
        {
          macro: 'Carbs',
          targetPct: calc.macros.carbsPct,
          actualPct: actualTotals?.calories ? Math.round(((actualTotals.carbsG * 4) / actualMacroKcal) * 100) : 0,
        },
        {
          macro: 'Fats',
          targetPct: calc.macros.fatPct,
          actualPct: actualTotals?.calories ? Math.round(((actualTotals.fatG * 9) / actualMacroKcal) * 100) : 0,
        },
      ]
    : [];

  const bodyPieData = comp
    ? [
        { name: 'Fat Mass (est.)', value: comp.fatMassKg, color: '#F59E0B' },
        {
          name: 'Skeletal Muscle (est.)',
          value: comp.estimatedSkeletalMuscleKg,
          color: theme.palette.primary.main,
        },
        {
          name: 'Other Lean Tissue',
          value: Math.max(0.5, Number((comp.leanBodyMassKg - comp.estimatedSkeletalMuscleKg - comp.estimatedBoneMassKg).toFixed(1))),
          color: theme.palette.secondary.main,
        },
        { name: 'Bone Mass Ref. (est.)', value: comp.estimatedBoneMassKg, color: '#64748B' },
      ]
    : [];

  const handleResendVerification = async () => {
    try {
      const res = await apiClient.post<ApiSuccessResponse<{ emailSent: boolean }>>(
        '/api/v1/auth/resend-verification',
      );
      showToast(
        res.data.data.emailSent
          ? 'Verification email sent!'
          : 'Email delivery is not configured on this server yet.',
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
        subtitle="Your personal health overview, live comparisons, and estimated body composition based on your latest logged data."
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

      <Stack spacing={3}>
        {!user?.emailVerified && (
          <Alert
            severity="info"
            action={
              <Button color="inherit" size="small" onClick={handleResendVerification}>
                Resend link
              </Button>
            }
          >
            Your email is unverified. Live email delivery is not enabled on this server yet.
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
            Complete onboarding to unlock BMI, BMR, TDEE, body composition estimates, and comparison charts.
          </Alert>
        )}

        {/* Primary KPI Row */}
        <Grid container spacing={2.5}>
          <Grid item xs={12} sm={6} lg={3}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 2.75 } }}>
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
                  <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>—</Typography>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} sm={6} lg={3}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 2.75 } }}>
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
                      <Typography component="span" variant="body2" color="text.secondary"> kcal</Typography>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      TDEE {calc.tdee.valueKcal} · BMR {calc.bmr.valueKcal}
                    </Typography>
                  </>
                ) : (
                  <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>—</Typography>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} sm={6} lg={3}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 2.75 } }}>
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
                      <Typography component="span" variant="body2" color="text.secondary"> g</Typography>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      C {calc.macros.carbsPct}% · F {calc.macros.fatPct}% · Fibre {calc.macros.fiberG}g
                    </Typography>
                  </>
                ) : (
                  <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>—</Typography>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} sm={6} lg={3}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 2.75 } }}>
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
                      <Typography component="span" variant="body2" color="text.secondary"> kg</Typography>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Target {weight.targetWeightKg ?? '—'} kg
                      {weight.goalCompletionPct != null ? ` · ${weight.goalCompletionPct}% done` : ''}
                    </Typography>
                  </>
                ) : (
                  <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>—</Typography>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Body Composition & Metabolic Estimate Panel */}
        {comp && (
          <Card>
            <CardContent sx={{ p: { xs: 2.25, sm: 3 } }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1}
                sx={{ mb: 2 }}
              >
                <Stack direction="row" spacing={1} alignItems="center">
                  <FavoriteBorderOutlined color="primary" fontSize="small" />
                  <Typography variant="h6">Body Composition &amp; Metabolic Estimates</Typography>
                </Stack>
                <Chip
                  size="small"
                  variant="outlined"
                  color="primary"
                  label={`${METHOD_LABEL[comp.bodyFatMethod] ?? 'Formula Est.'} · Based on ${calc.inputs.weightKg} kg`}
                />
              </Stack>

              <Grid container spacing={2}>
                {[
                  {
                    label: 'Body Fat %',
                    val: `${comp.bodyFatPct}%`,
                    hint: `${comp.fatMassKg} kg fat mass`,
                  },
                  {
                    label: 'Lean Body Mass',
                    val: `${comp.leanBodyMassKg} kg`,
                    hint: 'Fat-free mass est.',
                  },
                  {
                    label: 'Skeletal Muscle',
                    val: `${comp.estimatedSkeletalMuscleKg} kg`,
                    hint: comp.muscleToFatRatio != null ? `Muscle : Fat ${comp.muscleToFatRatio}:1` : 'Estimate',
                  },
                  {
                    label: 'Bone Mass Ref.',
                    val: `${comp.estimatedBoneMassKg} kg`,
                    hint: 'Broad frame ref. (not density)',
                  },
                  {
                    label: 'Metabolic Age',
                    val: `${comp.estimatedMetabolicAgeYears} yrs`,
                    hint: `Chronological: ${calc.inputs.ageYears} yrs`,
                  },
                  {
                    label: 'Macro Split Target',
                    val: `${calc.macros.proteinPct}/${calc.macros.carbsPct}/${calc.macros.fatPct}%`,
                    hint: 'Protein / Carbs / Fat',
                  },
                ].map((m) => (
                  <Grid item xs={6} sm={4} md={2} key={m.label}>
                    <Box
                      sx={{
                        p: 1.75,
                        borderRadius: 2.5,
                        height: '100%',
                        bgcolor: alpha(theme.palette.primary.main, 0.04),
                        border: `1px solid ${theme.palette.divider}`,
                      }}
                    >
                      <Typography variant="caption" color="text.secondary" fontWeight={700} display="block" sx={{ fontSize: '0.67rem', textTransform: 'uppercase' }}>
                        {m.label}
                      </Typography>
                      <Typography variant="h6" className="tabular-nums" sx={{ mt: 0.35 }}>
                        {m.val}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                        {m.hint}
                      </Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.75 }}>
                {comp.uncertaintyNote} {comp.disclaimer}
              </Typography>
            </CardContent>
          </Card>
        )}

        {/* Today Progress Strip */}
        <Grid container spacing={2.5}>
          <Grid item xs={12} md={4}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 2.5 } }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    Today&apos;s Calories
                  </Typography>
                  <Button component={RouterLink} to="/app/food" size="small">Log</Button>
                </Stack>
                <Typography variant="h5" className="tabular-nums">
                  {foodQuery.data?.totals.calories ?? 0}{' '}
                  <Typography component="span" variant="caption" color="text.secondary">
                    / {calc?.calories.targetKcal ?? 2000} kcal
                  </Typography>
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={Math.min(100, Math.round(((foodQuery.data?.totals.calories ?? 0) / Math.max(1, calc?.calories.targetKcal ?? 2000)) * 100))}
                  sx={{ height: 7, borderRadius: 999, mt: 1.25 }}
                />
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={4}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 2.5 } }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    Today&apos;s Protein
                  </Typography>
                  <Button component={RouterLink} to="/app/diet" size="small">Plan</Button>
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
                  value={Math.min(100, Math.round(((foodQuery.data?.totals.proteinG ?? 0) / Math.max(1, calc?.macros.proteinG ?? 100)) * 100))}
                  sx={{ height: 7, borderRadius: 999, mt: 1.25 }}
                />
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={4}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 2.5 } }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>
                    Today&apos;s Water
                  </Typography>
                  <Button component={RouterLink} to="/app/water" size="small">Add</Button>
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

        {/* Analytics Comparison Charts Row 1 */}
        <Grid container spacing={2.5}>
          <Grid item xs={12} lg={7}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 3 } }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Box>
                    <Typography variant="h6">Weight vs. Target Trend</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {weight?.plateau.message}
                    </Typography>
                  </Box>
                  <Button component={RouterLink} to="/app/weight" size="small">Open tracker</Button>
                </Stack>
                {weight?.trend?.length ? (
                  <Box sx={{ width: '100%', height: 260 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={weight.trend.slice(-30)}>
                        <defs>
                          <linearGradient id="fmGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={theme.palette.primary.main} stopOpacity={0.28} />
                            <stop offset="95%" stopColor={theme.palette.primary.main} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
                        <XAxis dataKey="dateLocal" stroke={theme.palette.text.secondary} fontSize={11} />
                        <YAxis domain={['auto', 'auto']} stroke={theme.palette.text.secondary} fontSize={11} unit=" kg" />
                        <RechartsTooltip
                          contentStyle={{
                            backgroundColor: theme.palette.background.paper,
                            borderColor: theme.palette.divider,
                            borderRadius: 10,
                          }}
                        />
                        <Legend />
                        <Area type="monotone" dataKey="movingAvg7d" name="7d avg (kg)" stroke={theme.palette.primary.main} strokeWidth={2.5} fill="url(#fmGrad)" />
                        <Line type="monotone" dataKey="weightKg" name="Logged (kg)" stroke={theme.palette.secondary.main} dot={{ r: 3 }} strokeWidth={1.5} />
                        {weight.targetWeightKg != null && (
                          <ReferenceLine y={weight.targetWeightKg} stroke="#F59E0B" strokeDasharray="5 4" label={{ value: `Goal ${weight.targetWeightKg} kg`, fill: '#F59E0B', fontSize: 11 }} />
                        )}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </Box>
                ) : (
                  <Alert severity="info">
                    No weight logs yet. Log your first entry in <strong>Weight Tracker</strong> to visualize your trend vs. goal.
                  </Alert>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} lg={5}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 3 } }}>
                <Typography variant="h6" sx={{ mb: 0.5 }}>Estimated Body Composition</Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.5 }}>
                  Formula estimate breakdown in kg (not a DEXA scan)
                </Typography>
                {bodyPieData.length > 0 ? (
                  <Box sx={{ width: '100%', height: 245 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={bodyPieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={86}
                          paddingAngle={3}
                        >
                          {bodyPieData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip formatter={(v) => `${v} kg`} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </Box>
                ) : (
                  <Alert severity="info">Complete your profile to see your estimated composition breakdown.</Alert>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Analytics Comparison Charts Row 2 */}
        <Grid container spacing={2.5}>
          <Grid item xs={12} lg={7}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 3 } }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Box>
                    <Typography variant="h6">7-Day Calories: Logged vs. Target</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Daily intake compared against your safe target line
                    </Typography>
                  </Box>
                  <Button component={RouterLink} to="/app/reports" size="small">Reports</Button>
                </Stack>
                <Box sx={{ width: '100%', height: 250 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weeklyQuery.data?.daily ?? []}>
                      <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
                      <XAxis dataKey="dateLocal" stroke={theme.palette.text.secondary} fontSize={11} />
                      <YAxis stroke={theme.palette.text.secondary} fontSize={11} />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: theme.palette.background.paper,
                          borderColor: theme.palette.divider,
                          borderRadius: 10,
                        }}
                      />
                      <Bar dataKey="calories" name="Logged kcal" fill={theme.palette.primary.main} radius={[6, 6, 0, 0]} />
                      {calc?.calories.targetKcal && (
                        <ReferenceLine y={calc.calories.targetKcal} stroke={theme.palette.secondary.main} strokeDasharray="4 4" label={{ value: `Target ${calc.calories.targetKcal}`, fill: theme.palette.secondary.main, fontSize: 11 }} />
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} lg={5}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2.25, sm: 3 } }}>
                <Typography variant="h6" sx={{ mb: 0.5 }}>Macro %: Target vs. Today</Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.5 }}>
                  Compare planned vs. logged Protein %, Carbs %, and Fat %
                </Typography>
                {macroComparisonData.length > 0 ? (
                  <Box sx={{ width: '100%', height: 245 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={macroComparisonData}>
                        <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
                        <XAxis dataKey="macro" stroke={theme.palette.text.secondary} fontSize={11} />
                        <YAxis stroke={theme.palette.text.secondary} fontSize={11} unit="%" />
                        <RechartsTooltip
                          contentStyle={{
                            backgroundColor: theme.palette.background.paper,
                            borderColor: theme.palette.divider,
                            borderRadius: 10,
                          }}
                        />
                        <Legend />
                        <Bar dataKey="targetPct" name="Target %" fill={theme.palette.secondary.main} radius={[5, 5, 0, 0]} />
                        <Bar dataKey="actualPct" name="Logged %" fill={theme.palette.primary.main} radius={[5, 5, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </Box>
                ) : (
                  <Alert severity="info">Complete onboarding to compare your macro split.</Alert>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Quick Actions */}
        <Grid container spacing={2}>
          {[
            { to: '/app/weight', icon: <ScaleOutlined color="primary" />, title: 'Weight & Body Tracker', desc: 'Daily logs, tape measurements & plateau check' },
            { to: '/app/daily-plan', icon: <PersonOutlineOutlined color="secondary" />, title: 'AI Daily Health Plan', desc: 'Orchestrated daily action plan & safety checks' },
            { to: '/app/coach', icon: <SettingsOutlined color="action" />, title: 'AI Health Coach', desc: 'Context-aware health chat with history' },
          ].map((action) => (
            <Grid item xs={12} md={4} key={action.to}>
              <Box
                component={RouterLink}
                to={action.to}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  p: 2,
                  borderRadius: 3,
                  height: '100%',
                  textDecoration: 'none',
                  color: 'inherit',
                  bgcolor: 'background.paper',
                  border: `1px solid ${theme.palette.divider}`,
                  transition: 'all 160ms ease',
                  '&:hover': {
                    borderColor: 'primary.main',
                    bgcolor: alpha(theme.palette.primary.main, 0.04),
                  },
                }}
              >
                {action.icon}
                <Box>
                  <Typography variant="subtitle2" fontWeight={700}>{action.title}</Typography>
                  <Typography variant="caption" color="text.secondary">{action.desc}</Typography>
                </Box>
              </Box>
            </Grid>
          ))}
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
