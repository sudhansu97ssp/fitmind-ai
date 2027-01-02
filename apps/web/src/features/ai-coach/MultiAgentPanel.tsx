import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { AutoAwesomeOutlined, PsychologyOutlined } from '@mui/icons-material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { AgentAnalyzeResultDto, ApiSuccessResponse } from '@fitmind/shared';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

export function MultiAgentPanel() {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const [question, setQuestion] = useState(
    'Why has my weight not reduced despite working out regularly?',
  );
  const [result, setResult] = useState<AgentAnalyzeResultDto | null>(null);

  const analyzeMut = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<ApiSuccessResponse<AgentAnalyzeResultDto>>(
          '/api/v1/ai-core/agents/analyze',
          { question: question.trim() },
        )
      ).data.data,
    onSuccess: (data) => {
      setResult(data);
      qc.invalidateQueries({ queryKey: ['coach-usage'] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  return (
    <Card sx={{ mt: 3 }}>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1}
          sx={{ mb: 1.5 }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <PsychologyOutlined color="primary" fontSize="small" />
            <Typography variant="h6">Cross-Domain Deep Analysis</Typography>
          </Stack>
          <Chip
            size="small"
            variant="outlined"
            color="primary"
            label="Facts vs. Hypotheses vs. Data Gaps"
          />
        </Stack>

        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Ask a complex question spanning nutrition, workouts, sleep, labs, or trends. FitMind AI automatically selects the right specialist lenses and separates confirmed numbers from possible explanations.
        </Typography>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: result ? 2.5 : 0 }}>
          <TextField
            size="small"
            fullWidth
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a cross-domain health question…"
          />
          <Button
            variant="contained"
            startIcon={
              analyzeMut.isPending ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <AutoAwesomeOutlined fontSize="small" />
              )
            }
            disabled={!user?.consents.aiProcessing || question.trim().length < 4 || analyzeMut.isPending}
            onClick={() => analyzeMut.mutate()}
            sx={{ flexShrink: 0, height: 40 }}
          >
            Analyze
          </Button>
        </Stack>

        {result && (
          <Stack spacing={2}>
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center">
              <Chip
                size="small"
                color="primary"
                label={result.mode === 'multi_agent' ? 'Multi-Agent' : 'Single-Agent'}
              />
              {result.selectedAgents.map((a) => (
                <Chip key={a} size="small" variant="outlined" label={a.replace('_', ' ')} sx={{ textTransform: 'capitalize' }} />
              ))}
            </Stack>

            <Alert severity="info">{result.answer}</Alert>

            <Grid container spacing={2}>
              <Grid item xs={12} md={4}>
                <Box sx={{ p: 1.75, borderRadius: 2, border: '1px solid', borderColor: 'success.main', height: '100%' }}>
                  <Typography variant="caption" fontWeight={700} color="success.main" display="block" sx={{ mb: 0.75 }}>
                    CONFIRMED FACTS
                  </Typography>
                  {result.confirmedFacts.map((f, i) => (
                    <Typography key={i} variant="body2" sx={{ mb: 0.5 }}>• {f}</Typography>
                  ))}
                </Box>
              </Grid>
              <Grid item xs={12} md={4}>
                <Box sx={{ p: 1.75, borderRadius: 2, border: '1px solid', borderColor: 'warning.main', height: '100%' }}>
                  <Typography variant="caption" fontWeight={700} color="warning.main" display="block" sx={{ mb: 0.75 }}>
                    POSSIBLE EXPLANATIONS
                  </Typography>
                  {result.possibleExplanations.length ? (
                    result.possibleExplanations.map((f, i) => (
                      <Typography key={i} variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>• {f}</Typography>
                    ))
                  ) : (
                    <Typography variant="caption" color="text.secondary">None surfaced.</Typography>
                  )}
                </Box>
              </Grid>
              <Grid item xs={12} md={4}>
                <Box sx={{ p: 1.75, borderRadius: 2, border: '1px solid', borderColor: 'divider', height: '100%' }}>
                  <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 0.75 }}>
                    MISSING INFORMATION
                  </Typography>
                  {result.missingInformation.length ? (
                    result.missingInformation.map((f, i) => (
                      <Typography key={i} variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>• {f}</Typography>
                    ))
                  ) : (
                    <Typography variant="caption" color="text.secondary">No major gaps detected.</Typography>
                  )}
                </Box>
              </Grid>
            </Grid>

            <Box>
              <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
                Recommended Action Plan
              </Typography>
              <Stack spacing={1}>
                {result.actionPlan.map((step, i) => (
                  <Box key={i} sx={{ p: 1.25, borderRadius: 2, bgcolor: 'action.hover' }}>
                    <Typography variant="body2" fontWeight={700}>
                      {step.title}{' '}
                      <Typography component="span" variant="caption" color="primary.main" sx={{ textTransform: 'capitalize' }}>
                        ({step.agent.replace('_', ' ')})
                      </Typography>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">{step.step}</Typography>
                  </Box>
                ))}
              </Stack>
            </Box>

            <Typography variant="caption" color="text.secondary">
              {result.safetyDisclaimer}
            </Typography>
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
