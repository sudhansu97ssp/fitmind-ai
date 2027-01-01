import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  AddOutlined,
  CheckOutlined,
  CloseOutlined,
  NotificationsActiveOutlined,
  SnoozeOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import type {
  ApiSuccessResponse,
  NotificationCategory,
  NotificationDto,
  NotificationPreferencesDto,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

export function NotificationsPage() {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<NotificationCategory>('water');
  const [when, setWhen] = useState(dayjs().add(1, 'hour').format('YYYY-MM-DDTHH:mm'));

  const statusQuery = useQuery({
    queryKey: ['push-status'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<{ configured: boolean }>>('/api/v1/notifications/push-status')).data.data,
  });

  const listQuery = useQuery({
    queryKey: ['notifications-list'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<NotificationDto[]>>('/api/v1/notifications')).data.data,
  });

  const prefsQuery = useQuery({
    queryKey: ['notification-prefs'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<NotificationPreferencesDto>>('/api/v1/notifications/preferences')).data.data,
  });

  const createMutation = useMutation({
    mutationFn: async () =>
      apiClient.post('/api/v1/notifications/reminders', {
        title,
        body,
        category,
        scheduledFor: new Date(when).toISOString(),
        channel: 'in_app',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications-list'] });
      setOpen(false);
      setTitle('');
      setBody('');
      showToast('Persistent reminder scheduled', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const actionMutation = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'read' | 'snooze' | 'dismiss' }) => {
      if (action === 'read') return apiClient.patch(`/api/v1/notifications/${id}/read`);
      if (action === 'snooze') return apiClient.post(`/api/v1/notifications/${id}/snooze`, { minutes: 30 });
      return apiClient.post(`/api/v1/notifications/${id}/dismiss`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications-list'] }),
  });

  const prefsMutation = useMutation({
    mutationFn: async (next: Partial<NotificationPreferencesDto>) =>
      apiClient.put('/api/v1/notifications/preferences', next),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-prefs'] });
      showToast('Preferences saved', 'success');
    },
  });

  const prefs = prefsQuery.data;

  return (
    <Box>
      <PageHeader
        title="Notifications"
        subtitle="Persistently scheduled reminders dispatched via MongoDB & Render Cron Jobs (zero in-memory timers)."
        badge={
          <Chip
            size="small"
            variant="outlined"
            color={statusQuery.data?.configured ? 'primary' : 'warning'}
            label={statusQuery.data?.configured ? 'FCM Ready' : 'FCM Pending Creds'}
          />
        }
        action={
          <Button variant="contained" startIcon={<AddOutlined fontSize="small" />} onClick={() => setOpen(true)}>
            New reminder
          </Button>
        }
      />

      {!statusQuery.data?.configured && (
        <Alert severity="info" sx={{ mb: 2.5 }}>
          Firebase Cloud Messaging (FCM) Web Push credentials are not yet configured. In-app reminders persist and schedule cleanly in MongoDB; push delivery is never simulated.
        </Alert>
      )}

      <Grid container spacing={2.5}>
        <Grid item xs={12} md={7}>
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                <NotificationsActiveOutlined color="primary" fontSize="small" />
                <Typography variant="h6">History & Scheduled Reminders</Typography>
              </Stack>
              {listQuery.data?.length ? (
                <Stack spacing={1.5}>
                  {listQuery.data.map((n) => (
                    <Box
                      key={n.id}
                      sx={{ p: 2, borderRadius: 2.5, border: `1px solid ${theme.palette.divider}` }}
                    >
                      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                            <Typography variant="subtitle2">{n.title}</Typography>
                            <Chip size="small" label={n.status} color={n.status === 'sent' ? 'primary' : 'default'} />
                            <Chip size="small" variant="outlined" label={n.category} />
                          </Stack>
                          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                            {n.body}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Scheduled: {dayjs(n.scheduledFor).format('MMM D, YYYY HH:mm')}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={0.5} alignItems="flex-start">
                          <Button size="small" startIcon={<CheckOutlined fontSize="small" />} onClick={() => actionMutation.mutate({ id: n.id, action: 'read' })}>
                            Read
                          </Button>
                          <Button size="small" startIcon={<SnoozeOutlined fontSize="small" />} onClick={() => actionMutation.mutate({ id: n.id, action: 'snooze' })}>
                            30m
                          </Button>
                          <Button size="small" color="error" onClick={() => actionMutation.mutate({ id: n.id, action: 'dismiss' })}>
                            <CloseOutlined fontSize="small" />
                          </Button>
                        </Stack>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  No reminders scheduled yet.
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={5}>
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
              <Typography variant="h6" sx={{ mb: 1.5 }}>
                Quiet Hours & Categories
              </Typography>
              {prefs && (
                <Stack spacing={1.5}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={prefs.quietHours.enabled}
                        onChange={(e) =>
                          prefsMutation.mutate({
                            quietHours: { ...prefs.quietHours, enabled: e.target.checked },
                          })
                        }
                      />
                    }
                    label={`Quiet hours (${prefs.quietHours.startLocal}–${prefs.quietHours.endLocal} ${prefs.timezone})`}
                  />
                  {Object.entries(prefs.categories).map(([key, enabled]) => (
                    <FormControlLabel
                      key={key}
                      control={
                        <Switch
                          checked={enabled}
                          onChange={(e) =>
                            prefsMutation.mutate({
                              categories: { ...prefs.categories, [key]: e.target.checked },
                            })
                          }
                        />
                      }
                      label={`${key.replace('_', ' ')} reminders`}
                    />
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs" fullScreen={fullScreen}>
        <DialogTitle>Schedule Reminder</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField select label="Category" size="small" fullWidth value={category} onChange={(e) => setCategory(e.target.value as NotificationCategory)}>
              {['meal', 'water', 'workout', 'sleep', 'weight', 'custom'].map((c) => (
                <MenuItem key={c} value={c}>{c}</MenuItem>
              ))}
            </TextField>
            <TextField label="Title" size="small" fullWidth value={title} onChange={(e) => setTitle(e.target.value)} />
            <TextField label="Message" size="small" fullWidth value={body} onChange={(e) => setBody(e.target.value)} />
            <TextField label="Scheduled time" type="datetime-local" InputLabelProps={{ shrink: true }} size="small" fullWidth value={when} onChange={(e) => setWhen(e.target.value)} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={!title.trim() || !body.trim() || createMutation.isPending} onClick={() => createMutation.mutate()}>
            Schedule
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
