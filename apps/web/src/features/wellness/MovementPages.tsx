import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import { AddOutlined, DeleteOutlineOutlined } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { ActivityLogDto, ApiSuccessResponse, SleepLogDto, WorkoutDto } from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

export function ActivityPage() {
  const theme = useTheme();
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const [steps, setSteps] = useState('6000');
  const [distanceKm, setDistanceKm] = useState('4.2');
  const [activeMinutes, setActiveMinutes] = useState('40');

  const query = useQuery({
    queryKey: ['activity-logs'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<ActivityLogDto[]>>('/api/v1/activity/logs')).data.data,
  });

  const add = useMutation({
    mutationFn: async () =>
      apiClient.post('/api/v1/activity/logs', {
        steps: Number(steps),
        distanceKm: Number(distanceKm),
        activeMinutes: Number(activeMinutes),
        caloriesBurnedEst: Math.round(Number(steps) * 0.04),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['activity-logs'] });
      showToast('Activity logged', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const del = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/activity/logs/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activity-logs'] }),
  });

  return (
    <Box>
      <PageHeader title="Activity Tracker" subtitle="Log daily steps, distance, active minutes, and estimated calories burned." />
      <Alert severity="info" sx={{ mb: 2.5 }}>
        Android Health Connect is an on-device SDK and cannot be read directly by a web browser. Manual tracking works independently; duplicate external record IDs are blocked automatically.
      </Alert>
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={6} sm={3}><TextField label="Steps" type="number" size="small" fullWidth value={steps} onChange={(e) => setSteps(e.target.value)} /></Grid>
            <Grid item xs={6} sm={3}><TextField label="Distance (km)" type="number" size="small" fullWidth value={distanceKm} onChange={(e) => setDistanceKm(e.target.value)} /></Grid>
            <Grid item xs={6} sm={3}><TextField label="Active min" type="number" size="small" fullWidth value={activeMinutes} onChange={(e) => setActiveMinutes(e.target.value)} /></Grid>
            <Grid item xs={6} sm={3}><Button variant="contained" fullWidth startIcon={<AddOutlined />} onClick={() => add.mutate()}>Log</Button></Grid>
          </Grid>
        </CardContent>
      </Card>
      <Stack spacing={1.25}>
        {query.data?.map((a) => (
          <Card key={a.id}>
            <CardContent sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderLeft: `3px solid ${theme.palette.primary.main}` }}>
              <Box>
                <Typography variant="subtitle2" className="tabular-nums">{a.steps.toLocaleString()} steps · {a.distanceKm} km · {a.activeMinutes} min</Typography>
                <Typography variant="caption" color="text.secondary">{a.dateLocal} · ~{a.caloriesBurnedEst} kcal est.</Typography>
              </Box>
              <IconButton size="small" color="error" onClick={() => del.mutate(a.id)}><DeleteOutlineOutlined fontSize="small" /></IconButton>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}

export function WorkoutsPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('strength');
  const [durationMin, setDurationMin] = useState('45');

  const query = useQuery({
    queryKey: ['workouts'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<WorkoutDto[]>>('/api/v1/workouts')).data.data,
  });

  const add = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/workouts', { title, category, durationMin: Number(durationMin), status: 'completed' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workouts'] });
      setTitle('');
      showToast('Workout saved', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const del = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/workouts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workouts'] }),
  });

  return (
    <Box>
      <PageHeader title="Workout Planner" subtitle="Schedule and log strength, cardio, gym, yoga, or walking sessions." />
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} sm={4}><TextField label="Workout title" placeholder="Upper Body / Evening Walk" size="small" fullWidth value={title} onChange={(e) => setTitle(e.target.value)} /></Grid>
            <Grid item xs={6} sm={3}>
              <TextField select label="Category" size="small" fullWidth value={category} onChange={(e) => setCategory(e.target.value)}>
                {['gym', 'strength', 'cardio', 'yoga', 'walk', 'sport'].map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid item xs={6} sm={2}><TextField label="Minutes" type="number" size="small" fullWidth value={durationMin} onChange={(e) => setDurationMin(e.target.value)} /></Grid>
            <Grid item xs={12} sm={3}><Button variant="contained" fullWidth disabled={!title.trim()} onClick={() => add.mutate()}>Log workout</Button></Grid>
          </Grid>
        </CardContent>
      </Card>
      <Stack spacing={1.25}>
        {query.data?.map((w) => (
          <Card key={w.id}>
            <CardContent sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="subtitle2">{w.title}</Typography>
                  <Chip size="small" label={w.category} variant="outlined" />
                  <Chip size="small" label={w.status} color="primary" />
                </Stack>
                <Typography variant="caption" color="text.secondary">{w.dateLocal} · {w.durationMin} min</Typography>
              </Box>
              <IconButton size="small" color="error" onClick={() => del.mutate(w.id)}><DeleteOutlineOutlined fontSize="small" /></IconButton>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}

export function SleepPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const [sleepStart, setSleepStart] = useState(dayjs().subtract(8, 'hour').format('YYYY-MM-DDTHH:mm'));
  const [wakeTime, setWakeTime] = useState(dayjs().format('YYYY-MM-DDTHH:mm'));
  const [quality, setQuality] = useState('4');

  const query = useQuery({
    queryKey: ['sleep-logs'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<SleepLogDto[]>>('/api/v1/sleep/logs')).data.data,
  });

  const add = useMutation({
    mutationFn: async () =>
      apiClient.post('/api/v1/sleep/logs', {
        sleepStart: new Date(sleepStart).toISOString(),
        wakeTime: new Date(wakeTime).toISOString(),
        qualityScore: Number(quality),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sleep-logs'] });
      showToast('Sleep logged', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const del = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/sleep/logs/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sleep-logs'] }),
  });

  return (
    <Box>
      <PageHeader title="Sleep Tracker" subtitle="Track sleep start, wake time, duration, and quality for recovery consistency." />
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} sm={4}><TextField label="Bedtime" type="datetime-local" InputLabelProps={{ shrink: true }} size="small" fullWidth value={sleepStart} onChange={(e) => setSleepStart(e.target.value)} /></Grid>
            <Grid item xs={12} sm={4}><TextField label="Wake time" type="datetime-local" InputLabelProps={{ shrink: true }} size="small" fullWidth value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} /></Grid>
            <Grid item xs={6} sm={2}>
              <TextField select label="Quality" size="small" fullWidth value={quality} onChange={(e) => setQuality(e.target.value)}>
                {[1, 2, 3, 4, 5].map((q) => <MenuItem key={q} value={String(q)}>{q} / 5</MenuItem>)}
              </TextField>
            </Grid>
            <Grid item xs={6} sm={2}><Button variant="contained" fullWidth onClick={() => add.mutate()}>Save</Button></Grid>
          </Grid>
        </CardContent>
      </Card>
      <Stack spacing={1.25}>
        {query.data?.map((s) => (
          <Card key={s.id}>
            <CardContent sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box>
                <Typography variant="subtitle2" className="tabular-nums">{(s.durationMin / 60).toFixed(1)} hrs · Quality {s.qualityScore}/5</Typography>
                <Typography variant="caption" color="text.secondary">{dayjs(s.sleepStart).format('MMM D HH:mm')} → {dayjs(s.wakeTime).format('MMM D HH:mm')}</Typography>
              </Box>
              <IconButton size="small" color="error" onClick={() => del.mutate(s.id)}><DeleteOutlineOutlined fontSize="small" /></IconButton>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}
