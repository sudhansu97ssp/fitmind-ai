import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  DownloadOutlined,
  SearchOutlined,
  SyncOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { ApiSuccessResponse, TimelineResponseDto } from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

const CATEGORIES = [
  'all',
  'weight',
  'measurement',
  'food',
  'water',
  'diet_plan',
  'ai_insight',
];

export function HealthTimelinePage() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState<'day' | 'week'>('day');
  const [page, setPage] = useState(1);

  const timelineQuery = useQuery({
    queryKey: ['health-timeline', category, search, group, page],
    queryFn: async () => {
      const params = new URLSearchParams({
        category,
        group,
        page: String(page),
        limit: '30',
      });
      if (search.trim()) params.set('q', search.trim());
      return (
        await apiClient.get<ApiSuccessResponse<TimelineResponseDto>>(
          `/api/v1/timeline?${params.toString()}`,
        )
      ).data.data;
    },
  });

  const reconcileMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<ApiSuccessResponse<{ synced: number; pruned: number }>>(
          '/api/v1/timeline/reconcile',
        )
      ).data.data,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['health-timeline'] });
      showToast(`Timeline synced: ${res.synced} events (${res.pruned} pruned)`, 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const handleExport = async () => {
    try {
      const res = await apiClient.get<ApiSuccessResponse<Record<string, unknown>>>(
        '/api/v1/timeline/export',
      );
      const blob = new Blob([JSON.stringify(res.data.data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fitmind-timeline-${dayjs().format('YYYY-MM-DD')}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const data = timelineQuery.data;

  return (
    <Box>
      <PageHeader
        title="Health Timeline"
        subtitle="Unified chronological feed referencing your real weight, measurement, food, hydration, diet plan, and AI insight records."
        badge={
          data ? <Chip size="small" variant="outlined" label={`${data.total} events`} /> : undefined
        }
        action={
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" size="small" startIcon={<DownloadOutlined fontSize="small" />} onClick={handleExport}>
              Export
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={reconcileMutation.isPending ? <CircularProgress size={14} color="inherit" /> : <SyncOutlined fontSize="small" />}
              disabled={reconcileMutation.isPending}
              onClick={() => reconcileMutation.mutate()}
            >
              Sync events
            </Button>
          </Stack>
        }
      />

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
            <TextField
              size="small"
              placeholder="Search events…"
              fullWidth
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchOutlined fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
            <TextField
              select
              size="small"
              label="Group by"
              value={group}
              onChange={(e) => setGroup(e.target.value as 'day' | 'week')}
              sx={{ minWidth: 130 }}
            >
              <MenuItem value="day">Day</MenuItem>
              <MenuItem value="week">Week</MenuItem>
            </TextField>
          </Stack>

          <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 2 }}>
            {CATEGORIES.map((c) => (
              <Chip
                key={c}
                size="small"
                label={c.replace('_', ' ')}
                color={category === c ? 'primary' : 'default'}
                variant={category === c ? 'filled' : 'outlined'}
                onClick={() => {
                  setCategory(c);
                  setPage(1);
                }}
              />
            ))}
          </Stack>
        </CardContent>
      </Card>

      {data?.groups?.length ? (
        <Stack spacing={2.5}>
          {data.groups.map((grp) => (
            <Card key={grp.groupKey}>
              <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                <Typography variant="subtitle2" color="primary.main" fontWeight={700} sx={{ mb: 1.5 }}>
                  {grp.groupKey}
                </Typography>
                <Stack spacing={1.25}>
                  {grp.events.map((evt) => (
                    <Stack
                      key={evt.id}
                      direction={{ xs: 'column', sm: 'row' }}
                      justifyContent="space-between"
                      alignItems={{ xs: 'flex-start', sm: 'center' }}
                      spacing={0.5}
                      sx={{
                        p: 1.5,
                        borderRadius: 2.5,
                        borderLeft: `3px solid ${theme.palette.primary.main}`,
                        bgcolor: alpha(theme.palette.text.primary, 0.03),
                      }}
                    >
                      <Box>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                          <Typography variant="body2" fontWeight={600}>
                            {evt.title}
                          </Typography>
                          <Chip size="small" variant="outlined" label={evt.category.replace('_', ' ')} sx={{ height: 20, fontSize: '0.68rem' }} />
                        </Stack>
                        <Typography variant="caption" color="text.secondary">
                          Source: {evt.sourceCollection}
                        </Typography>
                      </Box>
                      <Typography variant="caption" color="text.secondary" className="tabular-nums">
                        {dayjs(evt.occurredAt).format('MMM D, HH:mm')}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          ))}

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Typography variant="caption" color="text.secondary">
              Page {data.page}
            </Typography>
            <Button disabled={!data.hasNext} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </Stack>
        </Stack>
      ) : (
        <Alert severity="info">
          No timeline events synced yet. Click <strong>Sync events</strong> to idempotently project your weight, food, water, diet, and AI records.
        </Alert>
      )}
    </Box>
  );
}
