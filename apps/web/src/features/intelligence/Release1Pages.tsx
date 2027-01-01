import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  LinearProgress,
  MenuItem,
  Slider,
  Stack,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import {
  AutoAwesomeOutlined,
  DeleteOutlineOutlined,
  RefreshOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ApiSuccessResponse,
  DigitalTwinSnapshotDto,
  HealthPatternInsightDto,
  HealthScenarioDto,
  ProactiveAlertDto,
  TwinPeriod,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

export function DigitalTwinPage() {
  const showToast = useUiStore((s) => s.showToast);
  const [period, setPeriod] = useState<TwinPeriod>('30d');

  const query = useQuery({
    queryKey: ['digital-twin', period],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<DigitalTwinSnapshotDto>>(`/api/v1/digital-twin?period=${period}`)).data.data,
  });

  const snapMut = useMutation({
    mutationFn: async () =>
      (await apiClient.post<ApiSuccessResponse<DigitalTwinSnapshotDto>>(`/api/v1/digital-twin/snapshot?period=${period}&ai=true`)).data.data,
    onSuccess: () => {
      query.refetch();
      showToast('Digital Twin snapshot saved', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const d = query.data;

  return (
    <Box>
      <PageHeader
        title="Personal Health Digital Twin"
        subtitle="Longitudinal representation built from your existing health records. Missing days are never treated as zero."
        badge={d ? <Chip size="small" color="primary" variant="outlined" label={`Quality: ${d.dataQuality} (${d.overallCoveragePct}% coverage)`} /> : undefined}
        action={
          <Stack direction="row" spacing={1}>
            <TextField select size="small" value={period} onChange={(e) => setPeriod(e.target.value as TwinPeriod)} sx={{ minWidth: 100 }}>
              <MenuItem value="7d">7 days</MenuItem>
              <MenuItem value="30d">30 days</MenuItem>
              <MenuItem value="90d">90 days</MenuItem>
              <MenuItem value="365d">1 year</MenuItem>
            </TextField>
            <Button variant="contained" size="small" startIcon={<AutoAwesomeOutlined fontSize="small" />} disabled={snapMut.isPending} onClick={() => snapMut.mutate()}>
              {snapMut.isPending ? <CircularProgress size={16} color="inherit" /> : 'AI Summary'}
            </Button>
          </Stack>
        }
      />

      {d && (
        <Stack spacing={2.5}>
          {d.aiSummary && <Alert severity="info">{d.aiSummary}</Alert>}

          <Grid container spacing={2}>
            {[
              { label: 'Weight Avg', val: d.metrics.weightKg.average != null ? `${d.metrics.weightKg.average} kg` : '—', meta: d.metrics.weightKg },
              { label: 'Calories Avg', val: d.metrics.caloriesKcal.average != null ? `${d.metrics.caloriesKcal.average} kcal` : '—', meta: d.metrics.caloriesKcal },
              { label: 'Protein Avg', val: d.metrics.proteinG.average != null ? `${d.metrics.proteinG.average} g` : '—', meta: d.metrics.proteinG },
              { label: 'Water Avg', val: d.metrics.waterMl.average != null ? `${d.metrics.waterMl.average} ml` : '—', meta: d.metrics.waterMl },
              { label: 'Steps Avg', val: d.metrics.steps.average != null ? `${d.metrics.steps.average}` : '—', meta: d.metrics.steps },
              { label: 'Sleep Avg', val: d.metrics.sleepHours.average != null ? `${d.metrics.sleepHours.average} hrs` : '—', meta: d.metrics.sleepHours },
            ].map((m) => (
              <Grid item xs={6} md={4} key={m.label}>
                <Card>
                  <CardContent sx={{ p: 2.25 }}>
                    <Typography variant="overline" color="text.secondary" fontWeight={700}>{m.label}</Typography>
                    <Typography variant="h5" className="tabular-nums">{m.val}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {m.meta.daysLogged} logged day(s) ({m.meta.coveragePct}% coverage)
                      {m.meta.deltaFromPrevious != null ? ` · Δ ${m.meta.deltaFromPrevious > 0 ? '+' : ''}${m.meta.deltaFromPrevious}` : ''}
                    </Typography>
                    <LinearProgress variant="determinate" value={m.meta.coveragePct} sx={{ mt: 1, height: 5, borderRadius: 99 }} />
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>

          <Grid container spacing={2.5}>
            <Grid item xs={12} md={6}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Typography variant="h6" sx={{ mb: 1 }}>Highlights</Typography>
                  {d.highlights.length ? d.highlights.map((h, i) => <Typography key={i} variant="body2" color="text.secondary">• {h}</Typography>) : <Typography variant="body2" color="text.secondary">Log more days to generate meaningful highlights.</Typography>}
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Typography variant="h6" sx={{ mb: 1 }}>Data Gaps</Typography>
                  {d.dataGaps.length ? d.dataGaps.map((g, i) => <Typography key={i} variant="body2" color="warning.main">• {g}</Typography>) : <Typography variant="body2" color="primary.main">All core domains logged in this window.</Typography>}
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        </Stack>
      )}
    </Box>
  );
}

export function SimulatorPage() {
  const theme = useTheme();
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [title, setTitle] = useState('Add 3,000 steps + moderate deficit');
  const [steps, setSteps] = useState(3000);
  const [calDelta, setCalDelta] = useState(-150);
  const [proteinDelta, setProteinDelta] = useState(20);
  const [workouts, setWorkouts] = useState(4);
  const [horizon, setHorizon] = useState(12);

  const listQuery = useQuery({
    queryKey: ['simulations'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<HealthScenarioDto[]>>('/api/v1/simulations')).data.data,
  });

  const simMut = useMutation({
    mutationFn: async () =>
      (await apiClient.post<ApiSuccessResponse<HealthScenarioDto>>('/api/v1/simulations', {
        title,
        additionalStepsPerDay: steps,
        calorieAdjustmentKcal: calDelta,
        additionalProteinG: proteinDelta,
        workoutsPerWeek: workouts,
        horizonWeeks: horizon,
      })).data.data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['simulations'] });
      showToast('Scenario simulated & saved', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/simulations/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['simulations'] }),
  });

  const active = listQuery.data?.[0];

  return (
    <Box>
      <PageHeader title="What-if Health Simulator" subtitle="Deterministic projections built on your Mifflin-St Jeor baseline with explicit uncertainty bands — never guaranteed outcomes." />

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Grid container spacing={2.5}>
            <Grid item xs={12}><TextField label="Scenario name" size="small" fullWidth value={title} onChange={(e) => setTitle(e.target.value)} /></Grid>
            <Grid item xs={12} sm={6} md={4}>
              <Typography variant="caption" fontWeight={600}>Additional steps/day: {steps > 0 ? `+${steps}` : steps}</Typography>
              <Slider min={-3000} max={10000} step={500} value={steps} onChange={(_, v) => setSteps(v as number)} />
            </Grid>
            <Grid item xs={12} sm={6} md={4}>
              <Typography variant="caption" fontWeight={600}>Calorie adjustment: {calDelta > 0 ? `+${calDelta}` : calDelta} kcal</Typography>
              <Slider min={-500} max={500} step={50} value={calDelta} onChange={(_, v) => setCalDelta(v as number)} />
            </Grid>
            <Grid item xs={12} sm={6} md={4}>
              <Typography variant="caption" fontWeight={600}>Extra protein: {proteinDelta > 0 ? `+${proteinDelta}` : proteinDelta} g/day</Typography>
              <Slider min={-20} max={80} step={5} value={proteinDelta} onChange={(_, v) => setProteinDelta(v as number)} />
            </Grid>
            <Grid item xs={6} sm={4}>
              <Typography variant="caption" fontWeight={600}>Workouts/week: {workouts}</Typography>
              <Slider min={0} max={7} step={1} value={workouts} onChange={(_, v) => setWorkouts(v as number)} />
            </Grid>
            <Grid item xs={6} sm={4}>
              <Typography variant="caption" fontWeight={600}>Horizon: {horizon} weeks</Typography>
              <Slider min={4} max={52} step={4} value={horizon} onChange={(_, v) => setHorizon(v as number)} />
            </Grid>
            <Grid item xs={12} sm={4} sx={{ display: 'flex', alignItems: 'center' }}>
              <Button variant="contained" fullWidth disabled={simMut.isPending} onClick={() => simMut.mutate()}>
                {simMut.isPending ? <CircularProgress size={18} color="inherit" /> : 'Run simulation'}
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {active && (
        <Card>
          <CardContent sx={{ p: 3 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="h6">{active.title}</Typography>
              <Button size="small" color="error" startIcon={<DeleteOutlineOutlined fontSize="small" />} onClick={() => delMut.mutate(active.id)}>
                Delete
              </Button>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Projected: <strong>{active.baseline.weightKg} kg → {active.simulated.projectedEndWeightKg} kg</strong> ({active.simulated.estimatedWeeklyChangeKg} kg/week)
              {active.simulated.estimatedWeeksToGoal != null ? ` · Est. goal timeline: ~${active.simulated.estimatedWeeksToGoal} wks` : ''}
            </Typography>
            {active.aiExplanation && <Alert severity="info" sx={{ mb: 2 }}>{active.aiExplanation}</Alert>}
            {active.simulated.warnings.length > 0 && <Alert severity="warning" sx={{ mb: 2 }}>{active.simulated.warnings.join(' · ')}</Alert>}
            <Box sx={{ width: '100%', height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={active.projection}>
                  <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
                  <XAxis dataKey="dateLocal" stroke={theme.palette.text.secondary} fontSize={11} />
                  <YAxis domain={['auto', 'auto']} stroke={theme.palette.text.secondary} fontSize={11} unit=" kg" />
                  <RechartsTooltip />
                  <Area type="monotone" dataKey="rangeHighKg" name="Upper range" stroke={theme.palette.divider} fill={theme.palette.primary.main} fillOpacity={0.12} />
                  <Area type="monotone" dataKey="projectedWeightKg" name="Projected" stroke={theme.palette.primary.main} strokeWidth={2.5} fillOpacity={0} />
                  <Area type="monotone" dataKey="rangeLowKg" name="Lower range" stroke={theme.palette.divider} fillOpacity={0} />
                </AreaChart>
              </ResponsiveContainer>
            </Box>
          </CardContent>
        </Card>
      )}
    </Box>
  );
}

export function HealthInsightsPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const patternsQuery = useQuery({
    queryKey: ['patterns'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<HealthPatternInsightDto[]>>('/api/v1/patterns')).data.data,
  });

  const alertsQuery = useQuery({
    queryKey: ['proactive-alerts'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<ProactiveAlertDto[]>>('/api/v1/proactive-assistant')).data.data,
  });

  const detectMut = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/patterns/detect'),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['patterns'] }); showToast('Pattern analysis updated', 'success'); },
  });

  const evalMut = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/proactive-assistant/evaluate'),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['proactive-alerts'] }); showToast('Proactive assistant checked', 'success'); },
  });

  const dismissAlert = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/v1/proactive-assistant/${id}/dismiss`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['proactive-alerts'] }),
  });

  return (
    <Box>
      <PageHeader
        title="Health Insights & Patterns"
        subtitle="Discover trends across your logged health data (correlations don't imply causation) and personalized daily suggestions."
        action={
          <Stack direction="row" spacing={1}>
            <Button size="small" variant="outlined" startIcon={<RefreshOutlined fontSize="small" />} onClick={() => evalMut.mutate()}>
              Check alerts
            </Button>
            <Button size="small" variant="contained" startIcon={<AutoAwesomeOutlined fontSize="small" />} onClick={() => detectMut.mutate()}>
              Detect patterns
            </Button>
          </Stack>
        }
      />

      <Typography variant="h6" sx={{ mb: 1.5 }}>Proactive Recommendations</Typography>
      <Stack spacing={1.5} sx={{ mb: 3 }}>
        {alertsQuery.data?.length ? alertsQuery.data.map((a) => (
          <Alert
            key={a.id}
            severity={a.severity === 'warning' ? 'warning' : a.severity === 'positive' ? 'success' : 'info'}
            action={<Button color="inherit" size="small" onClick={() => dismissAlert.mutate(a.id)}>Dismiss</Button>}
          >
            <strong>{a.title}:</strong> {a.reason} — <em>{a.suggestedAction}</em>
          </Alert>
        )) : (
          <Alert severity="info">No active proactive alerts. Click <strong>Check alerts</strong> to evaluate your latest 7-day data.</Alert>
        )}
      </Stack>

      <Typography variant="h6" sx={{ mb: 1.5 }}>Detected Health Patterns</Typography>
      <Grid container spacing={2}>
        {patternsQuery.data?.map((p) => (
          <Grid item xs={12} md={6} key={p.id}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 2.5 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                  <Typography variant="subtitle1" fontWeight={700}>{p.title}</Typography>
                  <Chip size="small" label={p.correlationR != null ? `r = ${p.correlationR}` : 'Insufficient data'} color={p.strength === 'strong' ? 'primary' : 'default'} variant="outlined" />
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{p.deterministicFinding}</Typography>
                {p.aiExplanation && <Typography variant="body2" sx={{ mb: 1 }}>{p.aiExplanation}</Typography>}
                <Typography variant="caption" color="text.secondary" display="block">{p.limitations}</Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}
