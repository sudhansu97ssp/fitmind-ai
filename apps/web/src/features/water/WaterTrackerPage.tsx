import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  IconButton,
  LinearProgress,
  Skeleton,
  Stack,
  TextField,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  DeleteOutlineOutlined,
  LocalDrinkOutlined,
  WaterDropOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ApiSuccessResponse, WaterSummaryDto } from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

export function WaterTrackerPage() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [customMl, setCustomMl] = useState('350');
  const [goalInput, setGoalInput] = useState('');

  const summaryQuery = useQuery({
    queryKey: ['water-summary'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<WaterSummaryDto>>('/api/v1/water/summary')).data.data,
  });

  const addMutation = useMutation({
    mutationFn: async (amountMl: number) =>
      apiClient.post('/api/v1/water/logs', { amountMl }),
    onSuccess: (_res, amountMl) => {
      queryClient.invalidateQueries({ queryKey: ['water-summary'] });
      showToast(`Added +${amountMl} ml`, 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/water/logs/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['water-summary'] });
      showToast('Water entry removed', 'info');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const goalMutation = useMutation({
    mutationFn: async (dailyTargetMl: number) =>
      apiClient.patch('/api/v1/water/goal', { dailyTargetMl }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['water-summary'] });
      setGoalInput('');
      showToast('Daily water goal updated', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const data = summaryQuery.data;

  return (
    <Box>
      <PageHeader
        title="Water Tracker"
        subtitle="Stay hydrated with quick-add logging, configurable daily targets, and rolling hydration history."
        badge={
          data ? (
            <Chip
              color={data.progressPct >= 100 ? 'primary' : 'secondary'}
              variant="outlined"
              label={`${data.progressPct}% today`}
            />
          ) : undefined
        }
      />

      <Grid container spacing={2.5}>
        <Grid item xs={12} md={5}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3.5 }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                <WaterDropOutlined color="secondary" />
                <Typography variant="h6">Today&apos;s Hydration</Typography>
              </Stack>

              {summaryQuery.isLoading ? (
                <Skeleton height={110} />
              ) : data ? (
                <>
                  <Typography variant="h2" className="tabular-nums" color="secondary.main">
                    {(data.consumedMl / 1000).toFixed(2)}
                    <Typography component="span" variant="h6" color="text.secondary">
                      {' '}/ {(data.dailyTargetMl / 1000).toFixed(2)} L
                    </Typography>
                  </Typography>
                  <LinearProgress
                    variant="determinate"
                    value={data.progressPct}
                    color={data.progressPct >= 100 ? 'primary' : 'secondary'}
                    sx={{ height: 12, borderRadius: 999, my: 2 }}
                  />
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2.5 }}>
                    {data.consumedMl >= data.dailyTargetMl
                      ? 'Goal reached for today!'
                      : `${data.dailyTargetMl - data.consumedMl} ml remaining`}
                  </Typography>
                </>
              ) : null}

              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Quick add
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mb: 2.5 }}>
                {[150, 250, 500, 750, 1000].map((ml) => (
                  <Button
                    key={ml}
                    variant="outlined"
                    size="small"
                    startIcon={<LocalDrinkOutlined fontSize="small" />}
                    disabled={addMutation.isPending}
                    onClick={() => addMutation.mutate(ml)}
                  >
                    +{ml} ml
                  </Button>
                ))}
              </Stack>

              <Stack direction="row" spacing={1} sx={{ mb: 2.5 }}>
                <TextField
                  label="Custom (ml)"
                  type="number"
                  size="small"
                  fullWidth
                  value={customMl}
                  onChange={(e) => setCustomMl(e.target.value)}
                />
                <Button
                  variant="contained"
                  disabled={addMutation.isPending}
                  onClick={() => {
                    const n = Number(customMl);
                    if (n >= 10 && n <= 5000) addMutation.mutate(n);
                  }}
                >
                  {addMutation.isPending ? <CircularProgress size={18} color="inherit" /> : 'Add'}
                </Button>
              </Stack>

              <Stack direction="row" spacing={1}>
                <TextField
                  label="Update goal (ml)"
                  placeholder={data ? String(data.dailyTargetMl) : '2500'}
                  type="number"
                  size="small"
                  fullWidth
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                />
                <Button
                  variant="outlined"
                  onClick={() => {
                    const n = Number(goalInput);
                    if (n >= 500 && n <= 8000) goalMutation.mutate(n);
                  }}
                >
                  Save
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={7}>
          <Stack spacing={2.5}>
            <Card>
              <CardContent sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  Recent Daily Hydration
                </Typography>
                {data?.history?.length ? (
                  <Box sx={{ width: '100%', height: 240 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.history}>
                        <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
                        <XAxis dataKey="dateLocal" stroke={theme.palette.text.secondary} fontSize={11} />
                        <YAxis stroke={theme.palette.text.secondary} fontSize={11} unit=" ml" />
                        <RechartsTooltip
                          contentStyle={{
                            backgroundColor: theme.palette.background.paper,
                            borderColor: theme.palette.divider,
                            borderRadius: 10,
                          }}
                        />
                        <ReferenceLine
                          y={data.dailyTargetMl}
                          stroke={theme.palette.primary.main}
                          strokeDasharray="6 4"
                        />
                        <Bar
                          dataKey="totalMl"
                          name="Consumed (ml)"
                          fill={theme.palette.secondary.main}
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </Box>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    Add your first glass of water to start tracking history.
                  </Typography>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 1.5 }}>
                  Today&apos;s Log ({data?.logs.length ?? 0})
                </Typography>
                {data?.logs?.length ? (
                  <Stack spacing={1}>
                    {data.logs.map((l) => (
                      <Stack
                        key={l.id}
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                        sx={{
                          px: 2,
                          py: 1,
                          borderRadius: 2,
                          bgcolor: alpha(theme.palette.secondary.main, 0.06),
                        }}
                      >
                        <Typography variant="body2" fontWeight={600} className="tabular-nums">
                          {l.amountMl} ml
                        </Typography>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="caption" color="text.secondary">
                            {dayjs(l.loggedAt).format('HH:mm')}
                          </Typography>
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => deleteMutation.mutate(l.id)}
                          >
                            <DeleteOutlineOutlined fontSize="small" />
                          </IconButton>
                        </Stack>
                      </Stack>
                    ))}
                  </Stack>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    No entries logged yet today.
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Stack>
        </Grid>
      </Grid>
    </Box>
  );
}
