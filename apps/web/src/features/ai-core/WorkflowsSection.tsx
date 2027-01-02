import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import { AutoAwesomeOutlined, PlayArrowOutlined } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiSuccessResponse } from '@fitmind/shared';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

interface WorkflowRunDto {
  id: string;
  dateLocal: string;
  workflowKey: string;
  title: string;
  reason: string;
  actionType: string;
  status: 'pending_approval' | 'executed' | 'dismissed' | 'failed';
  resultSummary: string | null;
  executedAt: string | null;
}

const WF_COLOR: Record<string, 'warning' | 'success' | 'default' | 'error'> = {
  pending_approval: 'warning',
  executed: 'success',
  dismissed: 'default',
  failed: 'error',
};

export function WorkflowsSection() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const listQuery = useQuery({
    queryKey: ['ai-workflows'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<WorkflowRunDto[]>>('/api/v1/workflows')).data.data,
  });

  const detectMut = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/workflows/detect'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-workflows'] });
      showToast('Checked for proactive workflow suggestions', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const approveMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/v1/workflows/${id}/approve`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-workflows'] });
      qc.invalidateQueries({ queryKey: ['ai-core-executions'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['grocery'] });
      showToast('Approved workflow executed', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const dismissMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/v1/workflows/${id}/dismiss`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai-workflows'] }),
  });

  const rows = listQuery.data ?? [];

  return (
    <Card sx={{ mb: 3 }}>
      <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1}
          sx={{ mb: 1.5 }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <AutoAwesomeOutlined color="primary" fontSize="small" />
            <Typography variant="h6">Proactive Workflows (Approval-Gated)</Typography>
          </Stack>
          <Button
            size="small"
            variant="outlined"
            disabled={detectMut.isPending}
            onClick={() => detectMut.mutate()}
          >
            {detectMut.isPending ? <CircularProgress size={16} /> : 'Scan for actions'}
          </Button>
        </Stack>

        {rows.length === 0 ? (
          <Alert severity="info">
            No workflow proposals yet. Click <strong>Scan for actions</strong> to detect low-stock pantry syncs, hydration reminders, or rest-day check-ins.
          </Alert>
        ) : (
          <Stack spacing={1.25}>
            {rows.map((w) => (
              <Stack
                key={w.id}
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1.25}
                sx={{ p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="subtitle2" fontWeight={700}>{w.title}</Typography>
                    <Chip size="small" color={WF_COLOR[w.status] ?? 'default'} label={w.status.replace('_', ' ')} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" display="block">
                    {w.reason}
                  </Typography>
                  {w.resultSummary && (
                    <Typography variant="caption" color="primary.main" display="block">
                      Result: {w.resultSummary}
                    </Typography>
                  )}
                </Box>
                {w.status === 'pending_approval' && (
                  <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<PlayArrowOutlined fontSize="small" />}
                      disabled={approveMut.isPending}
                      onClick={() => approveMut.mutate(w.id)}
                    >
                      Approve
                    </Button>
                    <Button size="small" color="inherit" onClick={() => dismissMut.mutate(w.id)}>
                      Dismiss
                    </Button>
                  </Stack>
                )}
              </Stack>
            ))}
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
