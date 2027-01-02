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
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  BoltOutlined,
  CheckCircleOutlineOutlined,
  LockOutlined,
  NotificationsActiveOutlined,
  PictureAsPdfOutlined,
  ShoppingCartOutlined,
  SpaOutlined,
  BiotechOutlined,
  CalculateOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  AiExecutionRecordDto,
  AiToolDefinitionDto,
  ApiSuccessResponse,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';
import { WorkflowsSection } from './WorkflowsSection';

function defaultReminderTime(): string {
  const d = new Date(Date.now() + 2 * 3600000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CommandCentrePage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [lastOutput, setLastOutput] = useState<{ title: string; json: string } | null>(null);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [remTitle, setRemTitle] = useState('Hydration check');
  const [remBody, setRemBody] = useState('Drink 300 ml of water to stay on track.');
  const [remCategory, setRemCategory] = useState<'water' | 'meal' | 'workout' | 'sleep' | 'weight' | 'custom'>('water');
  const [remWhen, setRemWhen] = useState(defaultReminderTime);

  const [syncConfirmOpen, setSyncConfirmOpen] = useState(false);

  const toolsQuery = useQuery({
    queryKey: ['ai-core-tools'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<AiToolDefinitionDto[]>>('/api/v1/ai-core/tools')).data.data,
  });

  const execQuery = useQuery({
    queryKey: ['ai-core-executions'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<AiExecutionRecordDto[]>>('/api/v1/ai-core/executions')).data.data,
  });

  const invokeToolMut = useMutation({
    mutationFn: async ({
      toolName,
      input,
      confirmed,
    }: {
      toolName: string;
      input?: Record<string, unknown>;
      confirmed?: boolean;
    }) =>
      (
        await apiClient.post<ApiSuccessResponse<{ tool: string; result: unknown; executionId: string }>>(
          `/api/v1/ai-core/tools/${toolName}/invoke`,
          { input: input ?? {}, confirmed: Boolean(confirmed) },
        )
      ).data.data,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['ai-core-executions'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      setReminderOpen(false);
      setLastOutput({
        title: `Tool executed: ${res.tool}`,
        json: JSON.stringify(res.result, null, 2).slice(0, 2000),
      });
      showToast(`${res.tool} completed`, 'success');
    },
    onError: (err) => {
      qc.invalidateQueries({ queryKey: ['ai-core-executions'] });
      showToast(getApiErrorMessage(err), 'error');
    },
  });

  const syncGroceryMut = useMutation({
    mutationFn: async () =>
      (await apiClient.post<ApiSuccessResponse<{ added: number }>>('/api/v1/pantry/sync-grocery')).data.data,
    onSuccess: (res) => {
      setSyncConfirmOpen(false);
      qc.invalidateQueries({ queryKey: ['grocery'] });
      showToast(
        res.added > 0 ? `Synced ${res.added} low-stock item(s) to Grocery Planner` : 'No low-stock pantry items to sync',
        res.added > 0 ? 'success' : 'info',
      );
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const recoveryMut = useMutation({
    mutationFn: async () =>
      (await apiClient.post<ApiSuccessResponse<unknown>>('/api/v1/recovery/assess')).data.data,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['recovery'] });
      setLastOutput({ title: 'Recovery assessment generated', json: JSON.stringify(data, null, 2).slice(0, 2000) });
      showToast('Recovery assessment complete', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const downloadPdf = async () => {
    try {
      const res = await apiClient.get('/api/v1/reports/export/pdf?days=7', { responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'fitmind-report-7d.pdf';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Executive PDF downloaded', 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const quickActions = [
    {
      title: 'Schedule Reminder',
      desc: 'Create a persistent in-app reminder via audited AI tool.',
      icon: <NotificationsActiveOutlined color="primary" />,
      mutation: true,
      onClick: () => setReminderOpen(true),
    },
    {
      title: 'Run Health Calculation',
      desc: 'Execute deterministic BMI, Asian BMI, BMR, TDEE & composition check.',
      icon: <CalculateOutlined color="primary" />,
      mutation: false,
      onClick: () => invokeToolMut.mutate({ toolName: 'calculateHealthMetrics' }),
    },
    {
      title: 'Fetch Latest Labs & Vitals',
      desc: 'Inspect your latest recorded biomarkers and reference ranges.',
      icon: <BiotechOutlined color="secondary" />,
      mutation: false,
      onClick: () => invokeToolMut.mutate({ toolName: 'getLatestMetrics' }),
    },
    {
      title: 'Sync Low-Stock Pantry',
      desc: 'Add low-stock pantry ingredients to your Grocery Planner.',
      icon: <ShoppingCartOutlined color="secondary" />,
      mutation: true,
      onClick: () => setSyncConfirmOpen(true),
    },
    {
      title: 'Assess Recovery Balance',
      desc: 'Analyze past 7 days of sleep, workouts, and journal fatigue.',
      icon: <SpaOutlined color="primary" />,
      mutation: false,
      onClick: () => recoveryMut.mutate(),
    },
    {
      title: 'Download PDF Report',
      desc: 'Generate your multi-page executive 7-day wellness report.',
      icon: <PictureAsPdfOutlined color="secondary" />,
      mutation: false,
      onClick: downloadPdf,
    },
  ];

  return (
    <Box>
      <PageHeader
        title="AI Command Centre"
        subtitle="Preview, confirm, and execute approved FitMind AI workflows and backend tools with full audit logging."
        badge={
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            icon={<BoltOutlined fontSize="small" />}
            label={`${toolsQuery.data?.length ?? 0} approved tools`}
          />
        }
      />

      <Alert severity="info" sx={{ mb: 3 }}>
        Actions that modify your records always display a preview and require explicit confirmation before executing. Every tool run is recorded below.
      </Alert>

      <WorkflowsSection />

      {/* Quick Workflows */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {quickActions.map((a) => (
          <Grid item xs={12} sm={6} md={4} key={a.title}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: { xs: 2, sm: 2.5 }, display: 'flex', flexDirection: 'column', height: '100%' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.25 }}>
                  {a.icon}
                  <Chip
                    size="small"
                    variant="outlined"
                    color={a.mutation ? 'warning' : 'success'}
                    icon={a.mutation ? <LockOutlined sx={{ fontSize: 13 }} /> : <CheckCircleOutlineOutlined sx={{ fontSize: 13 }} />}
                    label={a.mutation ? 'Confirm required' : 'Read-only'}
                  />
                </Stack>
                <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 0.5 }}>
                  {a.title}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2, flex: 1 }}>
                  {a.desc}
                </Typography>
                <Button
                  size="small"
                  variant={a.mutation ? 'contained' : 'outlined'}
                  onClick={a.onClick}
                  disabled={invokeToolMut.isPending || recoveryMut.isPending || syncGroceryMut.isPending}
                >
                  {a.mutation ? 'Preview & run' : 'Run now'}
                </Button>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {lastOutput && (
        <Card sx={{ mb: 3, borderColor: 'primary.main' }}>
          <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="subtitle1" fontWeight={700}>{lastOutput.title}</Typography>
              <Button size="small" onClick={() => setLastOutput(null)}>Dismiss</Button>
            </Stack>
            <Box
              component="pre"
              sx={{
                m: 0,
                p: 1.5,
                borderRadius: 2,
                bgcolor: 'action.hover',
                fontSize: '0.74rem',
                overflowX: 'auto',
                maxHeight: 260,
              }}
            >
              {lastOutput.json}
            </Box>
          </CardContent>
        </Card>
      )}

      {/* Approved Tool Catalog & Audit Trail */}
      <Grid container spacing={2.5}>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Typography variant="h6" sx={{ mb: 1.5 }}>Approved Tool Registry</Typography>
              {toolsQuery.isLoading ? (
                <CircularProgress size={20} />
              ) : (
                <Stack spacing={1}>
                  {(toolsQuery.data ?? []).map((t) => (
                    <Stack
                      key={t.name}
                      direction={{ xs: 'column', sm: 'row' }}
                      justifyContent="space-between"
                      alignItems={{ xs: 'flex-start', sm: 'center' }}
                      spacing={1}
                      sx={{ p: 1.25, borderRadius: 2, bgcolor: 'action.hover' }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={700}>{t.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{t.description}</Typography>
                      </Box>
                      {!t.mutation ? (
                        <Button size="small" variant="text" onClick={() => invokeToolMut.mutate({ toolName: t.name })}>
                          Run
                        </Button>
                      ) : (
                        <Chip size="small" color="warning" variant="outlined" label="Confirm" />
                      )}
                    </Stack>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Typography variant="h6" sx={{ mb: 1.5 }}>Recent Execution Audit</Typography>
              {execQuery.isLoading ? (
                <CircularProgress size={20} />
              ) : !execQuery.data?.length ? (
                <Alert severity="info">No tool executions logged yet. Run any action above to inspect the audit trail.</Alert>
              ) : (
                <Stack spacing={1}>
                  {execQuery.data.slice(0, 12).map((e) => (
                    <Stack
                      key={e.id}
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      spacing={1}
                      sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={700}>{e.toolName}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {new Date(e.createdAt).toLocaleString()} · {e.latencyMs} ms
                        </Typography>
                      </Box>
                      <Chip
                        size="small"
                        color={e.status === 'ok' ? 'success' : e.status === 'blocked_confirmation' ? 'warning' : 'error'}
                        label={e.status.replace('_', ' ')}
                      />
                    </Stack>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Confirmation Dialog: Create Reminder */}
      <Dialog open={reminderOpen} onClose={() => setReminderOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Confirm New Reminder</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Title" size="small" fullWidth value={remTitle} onChange={(e) => setRemTitle(e.target.value)} />
            <TextField label="Message" size="small" fullWidth value={remBody} onChange={(e) => setRemBody(e.target.value)} />
            <TextField select label="Category" size="small" fullWidth value={remCategory} onChange={(e) => setRemCategory(e.target.value as typeof remCategory)}>
              <MenuItem value="water">Water</MenuItem>
              <MenuItem value="meal">Meal</MenuItem>
              <MenuItem value="workout">Workout</MenuItem>
              <MenuItem value="sleep">Sleep</MenuItem>
              <MenuItem value="weight">Weight</MenuItem>
              <MenuItem value="custom">Custom</MenuItem>
            </TextField>
            <TextField
              label="Schedule for"
              size="small"
              type="datetime-local"
              fullWidth
              InputLabelProps={{ shrink: true }}
              value={remWhen}
              onChange={(e) => setRemWhen(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReminderOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={invokeToolMut.isPending || remTitle.trim().length < 2}
            onClick={() =>
              invokeToolMut.mutate({
                toolName: 'createReminder',
                confirmed: true,
                input: {
                  title: remTitle.trim(),
                  body: remBody.trim(),
                  category: remCategory,
                  scheduledFor: new Date(remWhen).toISOString(),
                  channel: 'in_app',
                },
              })
            }
          >
            Confirm &amp; Schedule
          </Button>
        </DialogActions>
      </Dialog>

      {/* Confirmation Dialog: Sync Low-Stock Pantry */}
      <Dialog open={syncConfirmOpen} onClose={() => setSyncConfirmOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Confirm Grocery Sync</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Add all currently low-stock items from your Smart Pantry directly into your Grocery Planner list?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSyncConfirmOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={syncGroceryMut.isPending} onClick={() => syncGroceryMut.mutate()}>
            Confirm Sync
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
