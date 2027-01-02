import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  LinearProgress,
  Skeleton,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  AddOutlined,
  DeleteOutlineOutlined,
  EditOutlined,
  PhotoCameraOutlined,
  StraightenOutlined,
  TrendingDownOutlined,
  TrendingFlatOutlined,
} from '@mui/icons-material';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  createBodyMeasurementSchema,
  createWeightLogSchema,
  type ApiSuccessResponse,
  type BodyMeasurementDto,
  type CreateBodyMeasurementInput,
  type CreateWeightLogInput,
  type WeightLogDto,
  type WeightSummaryDto,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

export function WeightTrackerPage() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [tab, setTab] = useState(0);
  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<WeightLogDto | null>(null);
  const [measDialogOpen, setMeasDialogOpen] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['weight-summary'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<WeightSummaryDto>>('/api/v1/weight/summary')).data
        .data,
  });

  const logsQuery = useQuery({
    queryKey: ['weight-logs'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<WeightLogDto[]>>('/api/v1/weight/logs')).data.data,
  });

  const measQuery = useQuery({
    queryKey: ['body-measurements'],
    queryFn: async () =>
      (
        await apiClient.get<ApiSuccessResponse<BodyMeasurementDto[]>>(
          '/api/v1/weight/measurements',
        )
      ).data.data,
  });

  const weightForm = useForm<CreateWeightLogInput>({
    resolver: zodResolver(createWeightLogSchema),
    defaultValues: { weightKg: 70, note: '', source: 'manual' },
  });

  const measForm = useForm<CreateBodyMeasurementInput>({
    resolver: zodResolver(createBodyMeasurementSchema),
    defaultValues: { note: '', source: 'manual' },
  });

  const invalidateWeight = () => {
    queryClient.invalidateQueries({ queryKey: ['weight-summary'] });
    queryClient.invalidateQueries({ queryKey: ['weight-logs'] });
    queryClient.invalidateQueries({ queryKey: ['health-profile'] });
    queryClient.invalidateQueries({ queryKey: ['health-calculations'] });
  };

  const saveWeightMutation = useMutation({
    mutationFn: async (values: CreateWeightLogInput) => {
      if (editingLog) {
        return apiClient.patch(`/api/v1/weight/logs/${editingLog.id}`, {
          weightKg: values.weightKg,
          note: values.note,
        });
      }
      return apiClient.post('/api/v1/weight/logs', values);
    },
    onSuccess: () => {
      invalidateWeight();
      setLogDialogOpen(false);
      setEditingLog(null);
      showToast(editingLog ? 'Weight entry updated' : 'Weight logged', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const deleteWeightMutation = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/weight/logs/${id}`),
    onSuccess: () => {
      invalidateWeight();
      showToast('Weight entry deleted', 'info');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const saveMeasMutation = useMutation({
    mutationFn: async (values: CreateBodyMeasurementInput) =>
      apiClient.post('/api/v1/weight/measurements', values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['body-measurements'] });
      setMeasDialogOpen(false);
      measForm.reset({ note: '', source: 'manual' });
      showToast('Body measurements saved', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const deleteMeasMutation = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/weight/measurements/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['body-measurements'] });
      showToast('Measurement deleted', 'info');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const openNewWeight = () => {
    setEditingLog(null);
    weightForm.reset({
      weightKg: summaryQuery.data?.currentWeightKg ?? 70,
      note: '',
      source: 'manual',
    });
    setLogDialogOpen(true);
  };

  const openEditWeight = (log: WeightLogDto) => {
    setEditingLog(log);
    weightForm.reset({ weightKg: log.weightKg, note: log.note, source: log.source });
    setLogDialogOpen(true);
  };

  const summary = summaryQuery.data;

  const plateauChipColor =
    summary?.plateau.status === 'on_track'
      ? 'primary'
      : summary?.plateau.status === 'plateau_possible'
        ? 'warning'
        : summary?.plateau.status === 'moving_away'
          ? 'error'
          : 'default';

  return (
    <Box>
      <PageHeader
        title="Weight & Body Tracker"
        subtitle="Trend-based tracking powered by 7-day rolling averages, plateau analysis, conservative projections, and body measurement history."
        badge={
          summary ? (
            <Chip
              size="small"
              color={plateauChipColor}
              variant="outlined"
              icon={
                summary.plateau.status === 'on_track' ? (
                  <TrendingDownOutlined fontSize="small" />
                ) : (
                  <TrendingFlatOutlined fontSize="small" />
                )
              }
              label={summary.plateau.status.replace('_', ' ')}
            />
          ) : undefined
        }
        action={
          <Stack direction="row" spacing={1.25}>
            <Button
              variant="outlined"
              startIcon={<StraightenOutlined fontSize="small" />}
              onClick={() => setMeasDialogOpen(true)}
            >
              Log measurements
            </Button>
            <Button
              variant="contained"
              startIcon={<AddOutlined fontSize="small" />}
              onClick={openNewWeight}
            >
              Log weight
            </Button>
          </Stack>
        }
      />

      {/* Top KPI Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {[
          {
            label: 'Starting',
            value: summary?.startingWeightKg != null ? `${summary.startingWeightKg} kg` : '—',
          },
          {
            label: 'Current',
            value: summary?.currentWeightKg != null ? `${summary.currentWeightKg} kg` : '—',
          },
          {
            label: 'Target',
            value: summary?.targetWeightKg != null ? `${summary.targetWeightKg} kg` : '—',
          },
          {
            label: 'Total Change',
            value:
              summary?.totalChangeKg != null
                ? `${summary.totalChangeKg > 0 ? '+' : ''}${summary.totalChangeKg} kg`
                : '—',
          },
        ].map((stat) => (
          <Grid item xs={6} md={3} key={stat.label}>
            <Card>
              <CardContent sx={{ p: 2.5 }}>
                <Typography variant="overline" color="text.secondary" fontWeight={700}>
                  {stat.label}
                </Typography>
                {summaryQuery.isLoading ? (
                  <Skeleton height={38} width="60%" />
                ) : (
                  <Typography variant="h5" className="tabular-nums" sx={{ mt: 0.5 }}>
                    {stat.value}
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Goal Progress Bar */}
      {summary?.goalCompletionPct !== null && summary?.goalCompletionPct !== undefined && (
        <Card sx={{ mb: 3 }}>
          <CardContent sx={{ p: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
              <Typography variant="subtitle2">Goal completion</Typography>
              <Typography variant="subtitle2" color="primary.main" className="tabular-nums">
                {summary.goalCompletionPct}%
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={summary.goalCompletionPct}
              sx={{ height: 10, borderRadius: 999 }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
              {summary.plateau.message}
            </Typography>
          </CardContent>
        </Card>
      )}

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab label="Trends & History" />
        <Tab label="Averages & Scenarios" />
        <Tab label="Body Measurements" />
        <Tab label="Progress Photos" />
      </Tabs>

      {/* Tab 0: Chart & Logs */}
      {tab === 0 && (
        <Stack spacing={3}>
          <Card>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ mb: 0.5 }}>
                Weight Trend vs. 7-Day Rolling Average
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
                Daily fluctuations are normal — track the teal rolling line for true progress.
              </Typography>
              {summary?.trend?.length ? (
                <Box sx={{ width: '100%', height: 320 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={summary.trend} margin={{ top: 8, right: 20, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
                      <XAxis dataKey="dateLocal" stroke={theme.palette.text.secondary} fontSize={12} />
                      <YAxis
                        domain={['auto', 'auto']}
                        stroke={theme.palette.text.secondary}
                        fontSize={12}
                        unit=" kg"
                      />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: theme.palette.background.paper,
                          borderColor: theme.palette.divider,
                          borderRadius: 10,
                        }}
                      />
                      <Legend />
                      {summary.targetWeightKg && (
                        <ReferenceLine
                          y={summary.targetWeightKg}
                          stroke={theme.palette.warning.main}
                          strokeDasharray="6 4"
                          label={{ value: 'Target', position: 'right', fill: theme.palette.warning.main }}
                        />
                      )}
                      <Line
                        type="monotone"
                        dataKey="weightKg"
                        name="Daily weight"
                        stroke={alpha(theme.palette.primary.main, 0.55)}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="movingAvg7d"
                        name="7-day average"
                        stroke={theme.palette.secondary.main}
                        strokeWidth={3}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </Box>
              ) : (
                <Alert severity="info">
                  No weight entries logged yet. Click <strong>Log weight</strong> to start tracking your real trend.
                </Alert>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Weight History
              </Typography>
              {logsQuery.data?.length ? (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Date</TableCell>
                        <TableCell align="right">Weight (kg)</TableCell>
                        <TableCell align="right">BMI</TableCell>
                        <TableCell>Note</TableCell>
                        <TableCell align="right">Actions</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {logsQuery.data.map((log) => (
                        <TableRow key={log.id} hover>
                          <TableCell className="tabular-nums">{log.dateLocal}</TableCell>
                          <TableCell align="right" className="tabular-nums" sx={{ fontWeight: 600 }}>
                            {log.weightKg}
                          </TableCell>
                          <TableCell align="right" className="tabular-nums">
                            {log.bmiAtEntry ?? '—'}
                          </TableCell>
                          <TableCell>{log.note || '—'}</TableCell>
                          <TableCell align="right">
                            <IconButton
                              size="small"
                              aria-label="Edit weight log"
                              onClick={() => openEditWeight(log)}
                            >
                              <EditOutlined fontSize="small" />
                            </IconButton>
                            <IconButton
                              size="small"
                              color="error"
                              aria-label="Delete weight log"
                              onClick={() => deleteWeightMutation.mutate(log.id)}
                            >
                              <DeleteOutlineOutlined fontSize="small" />
                            </IconButton>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  No historical entries yet.
                </Typography>
              )}
            </CardContent>
          </Card>
        </Stack>
      )}

      {/* Tab 1: Weekly/Monthly Averages & Scenarios */}
      {tab === 1 && (
        <Stack spacing={3}>
          <Grid container spacing={2.5}>
            <Grid item xs={12} md={6}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 3 }}>
                  <Typography variant="h6" sx={{ mb: 2 }}>
                    Weekly Averages
                  </Typography>
                  {summary?.weeklyAverages?.length ? (
                    <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Week</TableCell>
                          <TableCell align="right">Avg (kg)</TableCell>
                          <TableCell align="right">Range</TableCell>
                          <TableCell align="right">Logs</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {summary.weeklyAverages.map((w) => (
                          <TableRow key={w.period}>
                            <TableCell>{w.period}</TableCell>
                            <TableCell align="right" className="tabular-nums" sx={{ fontWeight: 600 }}>
                              {w.avgWeightKg}
                            </TableCell>
                            <TableCell align="right" className="tabular-nums">
                              {w.minWeightKg}–{w.maxWeightKg}
                            </TableCell>
                            <TableCell align="right">{w.entriesCount}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    </TableContainer>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      Log entries to see weekly rollups.
                    </Typography>
                  )}
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12} md={6}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 3 }}>
                  <Typography variant="h6" sx={{ mb: 2 }}>
                    Monthly Averages
                  </Typography>
                  {summary?.monthlyAverages?.length ? (
                    <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Month</TableCell>
                          <TableCell align="right">Avg (kg)</TableCell>
                          <TableCell align="right">Range</TableCell>
                          <TableCell align="right">Logs</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {summary.monthlyAverages.map((m) => (
                          <TableRow key={m.period}>
                            <TableCell>{m.period}</TableCell>
                            <TableCell align="right" className="tabular-nums" sx={{ fontWeight: 600 }}>
                              {m.avgWeightKg}
                            </TableCell>
                            <TableCell align="right" className="tabular-nums">
                              {m.minWeightKg}–{m.maxWeightKg}
                            </TableCell>
                            <TableCell align="right">{m.entriesCount}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    </TableContainer>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      Log entries to see monthly rollups.
                    </Typography>
                  )}
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          <Card>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ mb: 0.5 }}>
                Conservative Progress Scenarios
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {summary?.disclaimer}
              </Typography>
              {summary?.scenarios?.length ? (
                <Grid container spacing={2}>
                  {summary.scenarios.map((s) => (
                    <Grid item xs={12} md={4} key={s.label}>
                      <Box
                        sx={{
                          p: 2.5,
                          borderRadius: 3,
                          border: `1px solid ${theme.palette.divider}`,
                          height: '100%',
                        }}
                      >
                        <Typography variant="subtitle1" fontWeight={700}>
                          {s.label}
                        </Typography>
                        <Typography variant="h5" color="primary.main" className="tabular-nums" sx={{ my: 0.5 }}>
                          {s.weeklyChangeKg} kg / wk
                        </Typography>
                        <Typography variant="body2" className="tabular-nums">
                          ~{s.estimatedWeeks} weeks ({dayjs(s.estimatedDateIso).format('MMM YYYY')})
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                          {s.rangeNote}
                        </Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              ) : (
                <Alert severity="info">
                  Log weight and set a target weight in your Health Profile to generate conservative scenarios.
                </Alert>
              )}
            </CardContent>
          </Card>
        </Stack>
      )}

      {/* Tab 2: Body Measurements */}
      {tab === 2 && (
        <Card>
          <CardContent sx={{ p: 3 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <Typography variant="h6">Body Measurement History</Typography>
              <Button size="small" variant="outlined" onClick={() => setMeasDialogOpen(true)}>
                Add entry
              </Button>
            </Stack>
            {measQuery.data?.length ? (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Date</TableCell>
                      <TableCell align="right">Waist</TableCell>
                      <TableCell align="right">Chest</TableCell>
                      <TableCell align="right">Hip</TableCell>
                      <TableCell align="right">Arm</TableCell>
                      <TableCell align="right">Body Fat %</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {measQuery.data.map((m) => (
                      <TableRow key={m.id} hover>
                        <TableCell className="tabular-nums">{m.dateLocal}</TableCell>
                        <TableCell align="right" className="tabular-nums">{m.waistCm ?? '—'}</TableCell>
                        <TableCell align="right" className="tabular-nums">{m.chestCm ?? '—'}</TableCell>
                        <TableCell align="right" className="tabular-nums">{m.hipCm ?? '—'}</TableCell>
                        <TableCell align="right" className="tabular-nums">{m.armCm ?? '—'}</TableCell>
                        <TableCell align="right" className="tabular-nums">{m.bodyFatPct ?? '—'}</TableCell>
                        <TableCell align="right">
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => deleteMeasMutation.mutate(m.id)}
                          >
                            <DeleteOutlineOutlined fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <Typography variant="body2" color="text.secondary">
                No body measurements recorded yet.
              </Typography>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 3: Progress Photos (honest storage check) */}
      {tab === 3 && (
        <Card>
          <CardContent sx={{ p: 4, textAlign: 'center' }}>
            <Stack spacing={1.5} alignItems="center" sx={{ maxWidth: 480, mx: 'auto' }}>
              <PhotoCameraOutlined color="secondary" sx={{ fontSize: 40 }} />
              <Typography variant="h6">Private Progress Photos</Typography>
              <Typography variant="body2" color="text.secondary">
                Progress photo uploads require private encrypted storage to be enabled, along with your photo storage consent in Settings. Uploads are paused until that&apos;s ready.
              </Typography>
              <Chip label="Coming Soon" color="warning" variant="outlined" />
            </Stack>
          </CardContent>
        </Card>
      )}

      {/* Weight Dialog */}
      <Dialog open={logDialogOpen} onClose={() => setLogDialogOpen(false)} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={weightForm.handleSubmit((v) => saveWeightMutation.mutate(v))}>
          <DialogTitle>{editingLog ? 'Edit weight entry' : 'Log daily weight'}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField
                label="Weight (kg)"
                type="number"
                inputProps={{ step: '0.1', min: 25, max: 350 }}
                fullWidth
                autoFocus
                error={Boolean(weightForm.formState.errors.weightKg)}
                helperText={weightForm.formState.errors.weightKg?.message}
                {...weightForm.register('weightKg', { valueAsNumber: true })}
              />
              <TextField
                label="Note (optional)"
                placeholder="Morning fasted, post-workout…"
                fullWidth
                {...weightForm.register('note')}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setLogDialogOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saveWeightMutation.isPending}>
              {saveWeightMutation.isPending ? <CircularProgress size={20} color="inherit" /> : 'Save'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Body Measurement Dialog */}
      <Dialog open={measDialogOpen} onClose={() => setMeasDialogOpen(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={measForm.handleSubmit((v) => saveMeasMutation.mutate(v))}>
          <DialogTitle>Log body measurements (cm / %)</DialogTitle>
          <DialogContent>
            <Grid container spacing={2} sx={{ pt: 1 }}>
              {([
                ['waistCm', 'Waist (cm)'],
                ['chestCm', 'Chest (cm)'],
                ['hipCm', 'Hip (cm)'],
                ['armCm', 'Arm (cm)'],
                ['thighCm', 'Thigh (cm)'],
                ['neckCm', 'Neck (cm)'],
                ['bodyFatPct', 'Body fat (%)'],
              ] as const).map(([name, label]) => (
                <Grid item xs={6} key={name}>
                  <TextField
                    label={label}
                    type="number"
                    inputProps={{ step: '0.1' }}
                    fullWidth
                    {...measForm.register(name, {
                      setValueAs: (val) => (val === '' || val === null ? undefined : Number(val)),
                    })}
                  />
                </Grid>
              ))}
              <Grid item xs={12}>
                <TextField label="Note (optional)" fullWidth {...measForm.register('note')} />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setMeasDialogOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saveMeasMutation.isPending}>
              {saveMeasMutation.isPending ? <CircularProgress size={20} color="inherit" /> : 'Save'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
