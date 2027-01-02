import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  LinearProgress,
  Stack,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  BiotechOutlined,
  FactCheckOutlined,
  ScaleOutlined,
} from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import { Link as RouterLink } from 'react-router-dom';
import type { ApiSuccessResponse, HealthScorecardDto, ScorecardStatus } from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient } from '../../lib/api';

const STATUS_META: Record<
  ScorecardStatus,
  { label: string; color: 'success' | 'warning' | 'error' | 'default' }
> = {
  on_track: { label: 'On Track', color: 'success' },
  attention: { label: 'Attention', color: 'warning' },
  needs_review: { label: 'Needs Review', color: 'error' },
  not_measured: { label: 'Not Measured', color: 'default' },
};

const SOURCE_LABEL: Record<string, string> = {
  measured: 'Lab / Device',
  logged: 'Logged',
  calculated: 'Calculated',
  estimated: 'Estimated',
};

export function HealthScorecardPage() {
  const theme = useTheme();
  const query = useQuery({
    queryKey: ['health-scorecard'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<HealthScorecardDto>>('/api/v1/scorecard')).data.data,
  });

  const data = query.data;

  return (
    <Box>
      <PageHeader
        title="Health Scorecard"
        subtitle="Domain-by-domain health status, completeness, freshness, and next actions across your profile, vitals, labs, nutrition, fitness, sleep, and wellness."
        badge={
          data ? (
            <Chip
              size="small"
              color="primary"
              variant="outlined"
              label={`${data.domainsMeasuredCount}/${data.domainsTotalCount} domains measured`}
            />
          ) : undefined
        }
        action={
          <Stack direction="row" spacing={1}>
            <Button
              component={RouterLink}
              to="/app/metrics"
              size="small"
              variant="contained"
              startIcon={<BiotechOutlined fontSize="small" />}
            >
              Add Labs &amp; Vitals
            </Button>
            <Button
              component={RouterLink}
              to="/app/weight"
              size="small"
              variant="outlined"
              startIcon={<ScaleOutlined fontSize="small" />}
            >
              Log Weight
            </Button>
          </Stack>
        }
      />

      {data && (
        <Alert severity="info" icon={<FactCheckOutlined fontSize="small" />} sx={{ mb: 3 }}>
          {data.methodologyNote}
        </Alert>
      )}

      {query.isLoading ? (
        <CircularProgress />
      ) : (
        <Grid container spacing={2.5}>
          {data?.domains.map((dom) => {
            const st = STATUS_META[dom.status] ?? STATUS_META.not_measured;
            return (
              <Grid item xs={12} md={6} key={dom.domain}>
                <Card sx={{ height: '100%' }}>
                  <CardContent sx={{ p: { xs: 2, sm: 2.75 } }}>
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="flex-start"
                      flexWrap="wrap"
                      useFlexGap
                      spacing={1}
                      sx={{ mb: 1.5 }}
                    >
                      <Box>
                        <Typography variant="h6">{dom.title}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          Completeness: {dom.completenessPct}% · Freshness: {dom.freshness}
                        </Typography>
                      </Box>
                      <Chip size="small" color={st.color} label={st.label} />
                    </Stack>

                    <LinearProgress
                      variant="determinate"
                      value={dom.completenessPct}
                      color={dom.completenessPct === 0 ? 'inherit' : 'primary'}
                      sx={{ height: 5, borderRadius: 99, mb: 2 }}
                    />

                    <Stack spacing={1}>
                      {dom.metrics.map((m) => {
                        const ms = STATUS_META[m.status] ?? STATUS_META.not_measured;
                        return (
                          <Stack
                            key={m.label}
                            direction={{ xs: 'column', sm: 'row' }}
                            justifyContent="space-between"
                            alignItems={{ xs: 'flex-start', sm: 'center' }}
                            spacing={0.5}
                            sx={{
                              p: 1.25,
                              borderRadius: 2,
                              bgcolor: alpha(theme.palette.text.primary, 0.025),
                              border: `1px solid ${theme.palette.divider}`,
                            }}
                          >
                            <Box sx={{ minWidth: 0 }}>
                              <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                                <Typography variant="body2" fontWeight={600}>
                                  {m.label}
                                </Typography>
                                <Chip
                                  size="small"
                                  variant="outlined"
                                  label={SOURCE_LABEL[m.source] ?? m.source}
                                  sx={{ height: 18, fontSize: '0.62rem' }}
                                />
                              </Stack>
                              <Typography variant="caption" color="text.secondary" display="block">
                                Ref: {m.targetOrRange}
                                {m.recordedDate ? ` · ${m.recordedDate}` : ''}
                              </Typography>
                            </Box>
                            <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
                              <Typography variant="body2" fontWeight={700} className="tabular-nums">
                                {m.valueDisplay}
                              </Typography>
                              <Chip size="small" color={ms.color} label={ms.label} sx={{ height: 20, fontSize: '0.64rem' }} />
                            </Stack>
                          </Stack>
                        );
                      })}
                    </Stack>

                    {dom.note && (
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>
                        {dom.note}
                      </Typography>
                    )}

                    {dom.nextActions.length > 0 && (
                      <>
                        <Divider sx={{ my: 1.5 }} />
                        <Typography variant="caption" fontWeight={700} color="primary.main" display="block" sx={{ mb: 0.5 }}>
                          Next Steps
                        </Typography>
                        {dom.nextActions.map((a, i) => (
                          <Typography key={i} variant="caption" color="text.secondary" display="block">
                            • {a}
                          </Typography>
                        ))}
                      </>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}
    </Box>
  );
}
