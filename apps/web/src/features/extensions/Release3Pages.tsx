import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  CalendarMonthOutlined,
  DeleteOutlineOutlined,
  FitnessCenterOutlined,
  GroupAddOutlined,
  GroupsOutlined,
  VideoCameraFrontOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  SUPPORTED_FORM_EXERCISES,
  type ApiSuccessResponse,
  type CalendarEventDto,
  type CreateCalendarEventInput,
  type WorkoutFormAnalysisDto,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

// ---------------------------------------------------------------------------
// FEATURE 08 — Smart Calendar Integration
// ---------------------------------------------------------------------------

interface CalendarConnectionDto {
  provider: 'google_calendar';
  connected: boolean;
  oauthConfigured: boolean;
  status: string;
  externalCalendarEmail: string | null;
  lastSyncedAt: string | null;
  note: string;
}

function defaultDateTimeLocal(): string {
  const d = new Date(Date.now() + 3600000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CalendarPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<CreateCalendarEventInput['eventType']>('workout');
  const [startsAtLocal, setStartsAtLocal] = useState(defaultDateTimeLocal);
  const [durationMin, setDurationMin] = useState('45');
  const [recurrence, setRecurrence] = useState<CreateCalendarEventInput['recurrence']>('none');
  const [oauthMsg, setOauthMsg] = useState<string | null>(null);

  const eventsQuery = useQuery({
    queryKey: ['calendar-events'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<CalendarEventDto[]>>('/api/v1/calendar')).data.data,
  });

  const connQuery = useQuery({
    queryKey: ['calendar-connection'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<CalendarConnectionDto>>('/api/v1/calendar/connection')).data.data,
  });

  const createMut = useMutation({
    mutationFn: async () => {
      const iso = new Date(startsAtLocal).toISOString();
      return (
        await apiClient.post<ApiSuccessResponse<CalendarEventDto & { conflictWarning: string | null }>>(
          '/api/v1/calendar/events',
          {
            title: title.trim(),
            eventType,
            startsAt: iso,
            durationMin: Number(durationMin),
            recurrence,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
          },
        )
      ).data.data;
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['calendar-events'] });
      setTitle('');
      if (res.conflictWarning) {
        showToast(`Event saved with overlap warning: ${res.conflictWarning}`, 'warning');
      } else {
        showToast('Scheduled in Smart Calendar', 'success');
      }
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const completeMut = useMutation({
    mutationFn: async ({ id, completed }: { id: string; completed: boolean }) =>
      apiClient.patch(`/api/v1/calendar/events/${id}/complete`, { completed }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['calendar-events'] }),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/calendar/events/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['calendar-events'] }),
  });

  const connectGoogleMut = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/calendar/connect/google'),
    onSuccess: () => {
      setOauthMsg('Google Calendar connected.');
      qc.invalidateQueries({ queryKey: ['calendar-connection'] });
    },
    onError: (err) => setOauthMsg(getApiErrorMessage(err)),
  });

  const events = eventsQuery.data ?? [];

  return (
    <Box>
      <PageHeader
        title="Smart Calendar"
        subtitle="Schedule workouts, meal prep, hydration checks, and rest days with timezone-aware conflict detection."
        badge={
          <Chip
            size="small"
            variant="outlined"
            color={connQuery.data?.connected ? 'success' : 'default'}
            label={connQuery.data?.connected ? 'Google Synced' : 'Local FitMind Schedule'}
          />
        }
        action={
          <Button
            size="small"
            variant="outlined"
            startIcon={<CalendarMonthOutlined fontSize="small" />}
            disabled={connectGoogleMut.isPending}
            onClick={() => connectGoogleMut.mutate()}
          >
            Connect Google Calendar
          </Button>
        }
      />

      {oauthMsg && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setOauthMsg(null)}>
          {oauthMsg}
        </Alert>
      )}
      {connQuery.data && !connQuery.data.oauthConfigured && (
        <Alert severity="info" sx={{ mb: 2.5 }}>
          {connQuery.data.note}
        </Alert>
      )}

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
            Schedule Health Activity
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4}>
              <TextField label="Title" size="small" fullWidth value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Morning walk" />
            </Grid>
            <Grid item xs={6} sm={3}>
              <TextField label="Type" size="small" select fullWidth value={eventType} onChange={(e) => setEventType(e.target.value as CreateCalendarEventInput['eventType'])}>
                <MenuItem value="workout">Workout</MenuItem>
                <MenuItem value="meal_prep">Meal Prep</MenuItem>
                <MenuItem value="hydration">Hydration</MenuItem>
                <MenuItem value="check_in">Health Check-in</MenuItem>
                <MenuItem value="rest_day">Rest Day</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField label="Minutes" size="small" type="number" fullWidth value={durationMin} onChange={(e) => setDurationMin(e.target.value)} />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField label="Repeat" size="small" select fullWidth value={recurrence} onChange={(e) => setRecurrence(e.target.value as CreateCalendarEventInput['recurrence'])}>
                <MenuItem value="none">Does not repeat</MenuItem>
                <MenuItem value="daily">Daily</MenuItem>
                <MenuItem value="weekly">Weekly</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} sm={5}>
              <TextField
                label="Starts at"
                size="small"
                type="datetime-local"
                fullWidth
                InputLabelProps={{ shrink: true }}
                value={startsAtLocal}
                onChange={(e) => setStartsAtLocal(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <Button variant="contained" fullWidth disabled={title.trim().length < 2 || createMut.isPending} onClick={() => createMut.mutate()} sx={{ height: 40 }}>
                Add to calendar
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {eventsQuery.isLoading ? (
        <CircularProgress />
      ) : events.length === 0 ? (
        <Alert severity="info">No health events scheduled yet. Plan your workouts, meal prep, or rest days above.</Alert>
      ) : (
        <Stack spacing={1.5}>
          {events.map((ev) => (
            <Card key={ev.id} sx={{ opacity: ev.completed ? 0.72 : 1 }}>
              <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 1.5 }} alignItems={{ xs: 'flex-start', sm: 'center' }} justifyContent="space-between">
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0, width: { xs: '100%', sm: 'auto' } }}>
                    <Checkbox
                      checked={ev.completed}
                      onChange={(e) => completeMut.mutate({ id: ev.id, completed: e.target.checked })}
                      size="small"
                    />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={700}
                        sx={{ textDecoration: ev.completed ? 'line-through' : 'none', wordBreak: 'break-word' }}
                      >
                        {ev.title}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {new Date(ev.startsAt).toLocaleString()} · {ev.durationMin} min · {ev.recurrence}
                      </Typography>
                    </Box>
                  </Stack>
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ alignSelf: { xs: 'flex-end', sm: 'center' } }}>
                    <Chip size="small" label={ev.eventType.replace('_', ' ')} variant="outlined" />
                    <IconButton size="small" color="error" onClick={() => delMut.mutate(ev.id)}>
                      <DeleteOutlineOutlined fontSize="small" />
                    </IconButton>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}
    </Box>
  );
}

// ---------------------------------------------------------------------------
// FEATURE 09 — Friends & Couple Challenges
// ---------------------------------------------------------------------------

interface SocialGroupDto {
  id: string;
  name: string;
  type: string;
  inviteCode: string;
  role: string;
  memberCount: number;
  privacyNote: string;
}

interface ChallengeDto {
  id: string;
  groupId: string | null;
  title: string;
  metricType: 'steps' | 'water_ml' | 'workouts' | 'habits';
  targetValue: number;
  durationDays: number;
  isCreator: boolean;
  joined: boolean;
  myProgress: number;
  leaderboard: { displayName: string; totalValue: number; progressPct: number; isMe: boolean; badge: string | null }[];
}

export function ChallengesPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [groupName, setGroupName] = useState('');
  const [groupType, setGroupType] = useState<'couple' | 'friends' | 'family'>('friends');
  const [inviteCode, setInviteCode] = useState('');

  const [challengeTitle, setChallengeTitle] = useState('');
  const [metricType, setMetricType] = useState<ChallengeDto['metricType']>('steps');
  const [targetValue, setTargetValue] = useState('50000');
  const [durationDays, setDurationDays] = useState('7');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [progressDeltas, setProgressDeltas] = useState<Record<string, string>>({});

  const groupsQuery = useQuery({
    queryKey: ['social-groups'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<SocialGroupDto[]>>('/api/v1/social-groups')).data.data,
  });

  const challengesQuery = useQuery({
    queryKey: ['challenges'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<ChallengeDto[]>>('/api/v1/challenges')).data.data,
  });

  const createGroupMut = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/social-groups', { name: groupName.trim(), type: groupType }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['social-groups'] });
      setGroupName('');
      showToast('Private group created', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const joinGroupMut = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/social-groups/join', { inviteCode: inviteCode.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['social-groups'] });
      qc.invalidateQueries({ queryKey: ['challenges'] });
      setInviteCode('');
      showToast('Joined private group', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const leaveGroupMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/social-groups/${id}/leave`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['social-groups'] });
      qc.invalidateQueries({ queryKey: ['challenges'] });
      showToast('Left group', 'info');
    },
  });

  const createChallengeMut = useMutation({
    mutationFn: async () =>
      apiClient.post('/api/v1/challenges', {
        title: challengeTitle.trim(),
        metricType,
        targetValue: Number(targetValue),
        durationDays: Number(durationDays),
        ...(selectedGroupId ? { groupId: selectedGroupId } : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['challenges'] });
      setChallengeTitle('');
      showToast('Challenge created', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const joinChallengeMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/v1/challenges/${id}/join`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['challenges'] });
      showToast('Opted in to challenge', 'success');
    },
  });

  const logProgressMut = useMutation({
    mutationFn: async ({ id, delta }: { id: string; delta: number }) =>
      apiClient.post(`/api/v1/challenges/${id}/progress`, { valueDelta: delta }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['challenges'] });
      setProgressDeltas((prev) => ({ ...prev, [vars.id]: '' }));
      showToast('Progress updated', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const delChallengeMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/challenges/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['challenges'] }),
  });

  const groups = groupsQuery.data ?? [];
  const challenges = challengesQuery.data ?? [];

  return (
    <Box>
      <PageHeader
        title="Friends & Couple Challenges"
        subtitle="Opt-in motivation groups with safe daily limits. Only challenge progress totals are shared — never weight, food, sleep, or medical records."
      />

      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 2.5 }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                <GroupsOutlined color="primary" fontSize="small" />
                <Typography variant="subtitle1" fontWeight={700}>Private Groups</Typography>
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 2 }}>
                <TextField label="Group name" size="small" fullWidth value={groupName} onChange={(e) => setGroupName(e.target.value)} />
                <TextField label="Type" size="small" select value={groupType} onChange={(e) => setGroupType(e.target.value as 'couple' | 'friends' | 'family')} sx={{ minWidth: 110 }}>
                  <MenuItem value="friends">Friends</MenuItem>
                  <MenuItem value="couple">Couple</MenuItem>
                  <MenuItem value="family">Family</MenuItem>
                </TextField>
                <Button variant="contained" disabled={groupName.trim().length < 2} onClick={() => createGroupMut.mutate()}>
                  Create
                </Button>
              </Stack>
              <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
                <TextField label="Invite code" size="small" fullWidth value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} placeholder="e.g., A1B2C3D4" />
                <Button variant="outlined" startIcon={<GroupAddOutlined fontSize="small" />} disabled={inviteCode.trim().length < 4} onClick={() => joinGroupMut.mutate()}>
                  Join
                </Button>
              </Stack>
              <Divider sx={{ my: 1.5 }} />
              {groups.length === 0 ? (
                <Typography variant="caption" color="text.secondary">No private groups yet.</Typography>
              ) : (
                <Stack spacing={1}>
                  {groups.map((g) => (
                    <Stack key={g.id} direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1, borderRadius: 1.5, bgcolor: 'action.hover' }}>
                      <Box>
                        <Typography variant="body2" fontWeight={700}>{g.name} ({g.type})</Typography>
                        <Typography variant="caption" color="text.secondary">
                          Code: <strong>{g.inviteCode}</strong> · {g.memberCount} member(s)
                        </Typography>
                      </Box>
                      <Button size="small" color="error" onClick={() => leaveGroupMut.mutate(g.id)}>Leave</Button>
                    </Stack>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 2.5 }}>
              <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>Create Opt-in Challenge</Typography>
              <Grid container spacing={1.5}>
                <Grid item xs={12}>
                  <TextField label="Challenge title" size="small" fullWidth value={challengeTitle} onChange={(e) => setChallengeTitle(e.target.value)} placeholder="e.g., 7-Day Evening Walk" />
                </Grid>
                <Grid item xs={6}>
                  <TextField label="Metric" size="small" select fullWidth value={metricType} onChange={(e) => setMetricType(e.target.value as ChallengeDto['metricType'])}>
                    <MenuItem value="steps">Steps</MenuItem>
                    <MenuItem value="water_ml">Hydration (ml)</MenuItem>
                    <MenuItem value="workouts">Workouts</MenuItem>
                    <MenuItem value="habits">Habits</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={6}>
                  <TextField label="Target total" size="small" type="number" fullWidth value={targetValue} onChange={(e) => setTargetValue(e.target.value)} />
                </Grid>
                <Grid item xs={6}>
                  <TextField label="Duration (days)" size="small" type="number" fullWidth value={durationDays} onChange={(e) => setDurationDays(e.target.value)} />
                </Grid>
                <Grid item xs={6}>
                  <TextField label="Group (optional)" size="small" select fullWidth value={selectedGroupId} onChange={(e) => setSelectedGroupId(e.target.value)}>
                    <MenuItem value="">Personal only</MenuItem>
                    {groups.map((g) => (
                      <MenuItem key={g.id} value={g.id}>{g.name}</MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid item xs={12}>
                  <Button variant="contained" fullWidth disabled={challengeTitle.trim().length < 3 || createChallengeMut.isPending} onClick={() => createChallengeMut.mutate()}>
                    Start challenge
                  </Button>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        {challenges.map((c) => (
          <Grid item xs={12} md={6} key={c.id}>
            <Card>
              <CardContent sx={{ p: 2.5 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 1 }}>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={700}>{c.title}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Goal: {c.targetValue.toLocaleString()} {c.metricType.replace('_', ' ')} over {c.durationDays} days
                    </Typography>
                  </Box>
                  {c.isCreator && (
                    <IconButton size="small" color="error" onClick={() => delChallengeMut.mutate(c.id)}>
                      <DeleteOutlineOutlined fontSize="small" />
                    </IconButton>
                  )}
                </Stack>

                <Stack spacing={1} sx={{ my: 1.5 }}>
                  {c.leaderboard.map((row, idx) => (
                    <Box key={idx}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="body2" fontWeight={row.isMe ? 700 : 500}>
                          #{idx + 1} {row.displayName}{row.isMe ? ' (You)' : ''}
                          {row.badge && <Chip size="small" color="primary" label={row.badge} sx={{ ml: 1, height: 18, fontSize: '0.65rem' }} />}
                        </Typography>
                        <Typography variant="caption" className="tabular-nums">
                          {row.totalValue.toLocaleString()} ({row.progressPct}%)
                        </Typography>
                      </Stack>
                      <LinearProgress variant="determinate" value={row.progressPct} sx={{ mt: 0.5, height: 5, borderRadius: 99 }} />
                    </Box>
                  ))}
                </Stack>

                {!c.joined ? (
                  <Button size="small" variant="contained" onClick={() => joinChallengeMut.mutate(c.id)}>
                    Opt in to challenge
                  </Button>
                ) : (
                  <Stack direction="row" spacing={1}>
                    <TextField
                      size="small"
                      type="number"
                      label={`Add ${c.metricType.replace('_', ' ')}`}
                      value={progressDeltas[c.id] ?? ''}
                      onChange={(e) => setProgressDeltas((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      sx={{ maxWidth: 180 }}
                    />
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={!Number(progressDeltas[c.id]) || logProgressMut.isPending}
                      onClick={() => logProgressMut.mutate({ id: c.id, delta: Number(progressDeltas[c.id]) })}
                    >
                      Log progress
                    </Button>
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}

// ---------------------------------------------------------------------------
// FEATURE 10 — AI Workout Form Assistant
// ---------------------------------------------------------------------------

export function WorkoutFormPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [exercise, setExercise] = useState<(typeof SUPPORTED_FORM_EXERCISES)[number]>('squat');
  const [notes, setNotes] = useState('');
  const [videoNotice, setVideoNotice] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['workout-form'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<WorkoutFormAnalysisDto[]>>('/api/v1/workout-form')).data.data,
  });

  const analyzeMut = useMutation({
    mutationFn: async () =>
      apiClient.post('/api/v1/workout-form/analyze', { exercise, notes: notes.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-form'] });
      setNotes('');
      showToast('Form coaching cues generated', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const videoMut = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/workout-form/upload-video'),
    onError: (err) => setVideoNotice(getApiErrorMessage(err)),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/workout-form/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workout-form'] }),
  });

  const analyses = listQuery.data ?? [];

  return (
    <Box>
      <PageHeader
        title="Workout Form Assistant"
        subtitle="Get structured technique cues from what you feel or notice. Automated video analysis isn't enabled yet."
        action={
          <Button
            size="small"
            variant="outlined"
            startIcon={<VideoCameraFrontOutlined fontSize="small" />}
            disabled={videoMut.isPending}
            onClick={() => videoMut.mutate()}
          >
            Upload exercise video
          </Button>
        }
      />

      {videoNotice && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setVideoNotice(null)}>
          {videoNotice}
        </Alert>
      )}

      <Alert severity="info" sx={{ mb: 2.5 }}>
        This assistant provides general technique cues only — it never diagnoses injuries or guarantees injury prevention. Consult a physiotherapist for pain.
      </Alert>

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4}>
              <TextField
                label="Exercise"
                size="small"
                select
                fullWidth
                value={exercise}
                onChange={(e) => setExercise(e.target.value as (typeof SUPPORTED_FORM_EXERCISES)[number])}
              >
                {SUPPORTED_FORM_EXERCISES.map((ex) => (
                  <MenuItem key={ex} value={ex}>
                    {ex.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={8}>
              <TextField
                label="Describe what you feel or notice"
                size="small"
                fullWidth
                multiline
                minRows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Heels lift slightly at the bottom of squats and knees cave inward on heavy reps."
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <Button
                variant="contained"
                fullWidth
                startIcon={analyzeMut.isPending ? <CircularProgress size={16} color="inherit" /> : <FitnessCenterOutlined fontSize="small" />}
                disabled={notes.trim().length < 5 || analyzeMut.isPending}
                onClick={() => analyzeMut.mutate()}
              >
                Analyze form notes
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Stack spacing={2}>
        {analyses.map((a) => (
          <Card key={a.id}>
            <CardContent sx={{ p: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="subtitle1" fontWeight={700} sx={{ textTransform: 'capitalize' }}>
                    {a.exercise.replace('_', ' ')}
                  </Typography>
                  <Chip size="small" variant="outlined" label={a.confidenceLabel} />
                </Stack>
                <IconButton size="small" color="error" onClick={() => delMut.mutate(a.id)}>
                  <DeleteOutlineOutlined fontSize="small" />
                </IconButton>
              </Stack>

              <Typography variant="caption" fontWeight={700} color="primary.main">Key Cues</Typography>
              {a.cues.map((c, i) => <Typography key={i} variant="body2">• {c}</Typography>)}

              {a.potentialIssues.length > 0 && (
                <Box sx={{ mt: 1 }}>
                  <Typography variant="caption" fontWeight={700} color="warning.main">Potential Issues</Typography>
                  {a.potentialIssues.map((c, i) => <Typography key={i} variant="body2" color="text.secondary">• {c}</Typography>)}
                </Box>
              )}

              <Box sx={{ mt: 1 }}>
                <Typography variant="caption" fontWeight={700}>Corrective Suggestions</Typography>
                {a.correctiveSuggestions.map((c, i) => <Typography key={i} variant="body2" color="text.secondary">• {c}</Typography>)}
              </Box>

              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>
                {a.limitations}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}
