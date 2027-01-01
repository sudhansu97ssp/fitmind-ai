import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Grid,
  Stack,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  AutoAwesomeOutlined,
  RefreshOutlined,
  ThumbDownOffAltOutlined,
  ThumbUpOffAltOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link as RouterLink } from 'react-router-dom';
import type { ApiSuccessResponse, DailyRecommendationDto } from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

export function DailyPlanPage() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const planQuery = useQuery({
    queryKey: ['orchestrator-daily'],
    queryFn: async () =>
      (
        await apiClient.get<ApiSuccessResponse<DailyRecommendationDto | null>>(
          '/api/v1/orchestrator/daily',
        )
      ).data.data,
  });

  const refreshMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<ApiSuccessResponse<DailyRecommendationDto>>(
          '/api/v1/orchestrator/daily/refresh',
        )
      ).data.data,
    onSuccess: (data) => {
      queryClient.setQueryData(['orchestrator-daily'], data);
      showToast(
        data.fromCache
          ? 'Returned cached plan (no data changed today).'
          : 'Fresh Daily Health Plan generated!',
        'success',
      );
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const toggleMutation = useMutation({
    mutationFn: async ({
      recId,
      itemId,
      completed,
    }: {
      recId: string;
      itemId: string;
      completed: boolean;
    }) =>
      (
        await apiClient.patch<ApiSuccessResponse<DailyRecommendationDto>>(
          `/api/v1/orchestrator/recommendations/${recId}/items/${itemId}`,
          { completed },
        )
      ).data.data,
    onSuccess: (data) => queryClient.setQueryData(['orchestrator-daily'], data),
  });

  const feedbackMutation = useMutation({
    mutationFn: async ({ recId, feedback }: { recId: string; feedback: 'up' | 'down' }) =>
      (
        await apiClient.post<ApiSuccessResponse<DailyRecommendationDto>>(
          `/api/v1/orchestrator/recommendations/${recId}/feedback`,
          { feedback },
        )
      ).data.data,
    onSuccess: (data) => queryClient.setQueryData(['orchestrator-daily'], data),
  });

  const plan = planQuery.data;

  return (
    <Box>
      <PageHeader
        title="AI Daily Plan"
        subtitle="Central DailyHealthOrchestrator synthesizing your profile, weight trend, nutrition totals, hydration, and safety rules. Cached automatically — never regenerates on page load."
        badge={
          plan ? (
            <Chip
              size="small"
              variant="outlined"
              color="primary"
              label={plan.fromCache ? `Cached · ${plan.modelVersion}` : `Fresh · ${plan.modelVersion}`}
            />
          ) : undefined
        }
        action={
          <Button
            variant="contained"
            startIcon={
              refreshMutation.isPending ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <RefreshOutlined fontSize="small" />
              )
            }
            disabled={refreshMutation.isPending || !user?.consents.aiProcessing}
            onClick={() => refreshMutation.mutate()}
          >
            {plan ? 'Refresh plan' : 'Generate today’s plan'}
          </Button>
        }
      />

      {!user?.consents.aiProcessing && (
        <Alert
          severity="warning"
          sx={{ mb: 2.5 }}
          action={
            <Button component={RouterLink} to="/app/settings" color="inherit" size="small">
              Enable
            </Button>
          }
        >
          Enable AI processing consent in Settings to run the Daily Health Orchestrator.
        </Alert>
      )}

      {!plan ? (
        <Card>
          <CardContent sx={{ p: 5, textAlign: 'center' }}>
            <Stack spacing={2} alignItems="center" sx={{ maxWidth: 480, mx: 'auto' }}>
              <AutoAwesomeOutlined color="primary" sx={{ fontSize: 42 }} />
              <Typography variant="h6">No daily plan generated yet for today</Typography>
              <Typography variant="body2" color="text.secondary">
                Click <strong>Generate today&apos;s plan</strong> to build a personalized action list
                grounded in your real database records.
              </Typography>
            </Stack>
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={2.5}>
          {plan.safetyWarnings.length > 0 && (
            <Alert severity="warning">
              {plan.safetyWarnings.join(' · ')}
            </Alert>
          )}

          <Card>
            <CardContent sx={{ p: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 1.5 }}>
                <Box>
                  <Typography variant="h6">Today&apos;s Summary</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.65 }}>
                    {plan.summary}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={0.5}>
                  <Button
                    size="small"
                    variant={plan.feedback === 'up' ? 'contained' : 'outlined'}
                    startIcon={<ThumbUpOffAltOutlined fontSize="small" />}
                    onClick={() => feedbackMutation.mutate({ recId: plan.id, feedback: 'up' })}
                  >
                    Helpful
                  </Button>
                  <Button
                    size="small"
                    color="error"
                    variant={plan.feedback === 'down' ? 'contained' : 'outlined'}
                    startIcon={<ThumbDownOffAltOutlined fontSize="small" />}
                    onClick={() => feedbackMutation.mutate({ recId: plan.id, feedback: 'down' })}
                  >
                    Off
                  </Button>
                </Stack>
              </Stack>

              <Alert severity="info" sx={{ mt: 2 }}>
                <strong>Hydration:</strong> {plan.hydrationObservation}
              </Alert>
            </CardContent>
          </Card>

          <Card>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Action Checklist
              </Typography>
              <Stack spacing={1.25}>
                {plan.items.map((item) => (
                  <Stack
                    key={item.id}
                    direction="row"
                    spacing={1.5}
                    alignItems="flex-start"
                    sx={{
                      p: 1.5,
                      borderRadius: 2.5,
                      border: `1px solid ${theme.palette.divider}`,
                      bgcolor: item.completed ? alpha(theme.palette.primary.main, 0.06) : 'transparent',
                    }}
                  >
                    <Checkbox
                      checked={item.completed}
                      onChange={(e) =>
                        toggleMutation.mutate({
                          recId: plan.id,
                          itemId: item.id,
                          completed: e.target.checked,
                        })
                      }
                    />
                    <Box sx={{ flex: 1 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography
                          variant="subtitle2"
                          sx={{ textDecoration: item.completed ? 'line-through' : 'none' }}
                        >
                          {item.title}
                        </Typography>
                        <Chip size="small" label={item.category} variant="outlined" />
                        <Chip
                          size="small"
                          label={item.priority}
                          color={item.priority === 'high' ? 'primary' : 'default'}
                        />
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                        {item.action}
                      </Typography>
                    </Box>
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>

          <Grid container spacing={2.5}>
            {[
              { title: 'Meal Suggestions', list: plan.mealRecommendations },
              { title: 'Recovery & Habits', list: [...plan.recoverySuggestions, ...plan.habitImprovements] },
              { title: 'Suggested Reminders', list: plan.reminderSuggestions },
              { title: 'Detected Data Gaps', list: plan.dataGaps },
            ].map((block) => (
              <Grid item xs={12} md={6} key={block.title}>
                <Card sx={{ height: '100%' }}>
                  <CardContent sx={{ p: 2.5 }}>
                    <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
                      {block.title}
                    </Typography>
                    {block.list.length ? (
                      <Stack spacing={0.75}>
                        {block.list.map((entry, idx) => (
                          <Typography key={idx} variant="body2" color="text.secondary">
                            • {entry}
                          </Typography>
                        ))}
                      </Stack>
                    ) : (
                      <Typography variant="caption" color="text.secondary">
                        None noted.
                      </Typography>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Stack>
      )}
    </Box>
  );
}
