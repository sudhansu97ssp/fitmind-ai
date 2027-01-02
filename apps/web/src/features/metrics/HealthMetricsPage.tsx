import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import {
  BiotechOutlined,
  DeleteOutlineOutlined,
  LockOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import type {
  ApiSuccessResponse,
  HealthMetricDefinitionDto,
  HealthObservationDto,
  MetricDomain,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

const DOMAIN_TABS: Array<{ key: MetricDomain; label: string }> = [
  { key: 'cardiovascular', label: 'Heart & Vitals' },
  { key: 'metabolic', label: 'Metabolic' },
  { key: 'lipid_profile', label: 'Lipids' },
  { key: 'kidney', label: 'Kidney' },
  { key: 'liver', label: 'Liver' },
  { key: 'nutrition_micronutrient', label: 'Micronutrients' },
  { key: 'body_composition', label: 'Body Comp' },
  { key: 'reproductive_health', label: 'Reproductive' },
  { key: 'health_records', label: 'Records' },
];

const FLAG_COLOR: Record<string, 'success' | 'warning' | 'error' | 'default'> = {
  normal: 'success',
  borderline: 'warning',
  high: 'error',
  low: 'warning',
  not_applicable: 'default',
};

export function HealthMetricsPage() {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const [domain, setDomain] = useState<MetricDomain>('cardiovascular');
  const [selectedMetricKey, setSelectedMetricKey] = useState('');
  const [valueInput, setValueInput] = useState('');
  const [labLow, setLabLow] = useState('');
  const [labHigh, setLabHigh] = useState('');
  const [note, setNote] = useState('');

  const defsQuery = useQuery({
    queryKey: ['metric-definitions'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<HealthMetricDefinitionDto[]>>('/api/v1/metrics/definitions')).data.data,
  });

  const obsQuery = useQuery({
    queryKey: ['metric-observations', domain],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<HealthObservationDto[]>>(`/api/v1/metrics/observations?domain=${domain}`)).data.data,
  });

  const latestQuery = useQuery({
    queryKey: ['metric-latest'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<HealthObservationDto[]>>('/api/v1/metrics/latest')).data.data,
  });

  const domainDefs = useMemo(
    () => (defsQuery.data ?? []).filter((d) => d.domain === domain),
    [defsQuery.data, domain],
  );

  const activeDef = domainDefs.find((d) => d.key === selectedMetricKey) ?? domainDefs[0];
  const needsSensitiveConsent = Boolean(activeDef?.sensitiveConsentRequired && !user?.consents.sensitiveHealthFields);

  const addMut = useMutation({
    mutationFn: async () => {
      if (!activeDef) throw new Error('Select a metric');
      return apiClient.post('/api/v1/metrics/observations', {
        metricKey: activeDef.key,
        unit: activeDef.unit,
        ...(activeDef.valueType === 'number'
          ? { valueNumeric: Number(valueInput) }
          : { valueText: valueInput.trim() }),
        ...(labLow !== '' ? { labRefLow: Number(labLow) } : {}),
        ...(labHigh !== '' ? { labRefHigh: Number(labHigh) } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['metric-observations'] });
      qc.invalidateQueries({ queryKey: ['metric-latest'] });
      setValueInput('');
      setLabLow('');
      setLabHigh('');
      setNote('');
      showToast('Measurement saved with reference range snapshot', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/metrics/observations/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['metric-observations'] });
      qc.invalidateQueries({ queryKey: ['metric-latest'] });
    },
  });

  const domainLatest = (latestQuery.data ?? []).filter((o) => o.domain === domain);

  return (
    <Box>
      <PageHeader
        title="Health Metrics & Labs"
        subtitle="Track vitals, metabolic markers, lipid panel, kidney/liver labs, micronutrients, and optional private records against versioned reference ranges (including South Asian BMI cutoffs)."
      />

      <Tabs
        value={domain}
        onChange={(_, v) => {
          setDomain(v as MetricDomain);
          setSelectedMetricKey('');
          setValueInput('');
        }}
        sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }}
      >
        {DOMAIN_TABS.map((t) => (
          <Tab key={t.key} value={t.key} label={t.label} />
        ))}
      </Tabs>

      {needsSensitiveConsent && (
        <Alert
          severity="warning"
          icon={<LockOutlined fontSize="small" />}
          sx={{ mb: 2.5 }}
          action={
            <Button component={RouterLink} to="/app/settings" color="inherit" size="small">
              Settings
            </Button>
          }
        >
          This section holds sensitive private health information. Enable <strong>Sensitive Health Fields</strong> consent in Settings before logging entries here.
        </Alert>
      )}

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
            <BiotechOutlined color="primary" fontSize="small" />
            <Typography variant="h6">Record Measurement</Typography>
          </Stack>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4}>
              <TextField
                select
                label="Metric"
                size="small"
                fullWidth
                value={activeDef?.key ?? ''}
                onChange={(e) => setSelectedMetricKey(e.target.value)}
              >
                {domainDefs.map((d) => (
                  <MenuItem key={d.key} value={d.key}>
                    {d.label} ({d.unit})
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={activeDef?.valueType === 'number' ? 3 : 5}>
              <TextField
                label={activeDef?.valueType === 'number' ? `Value (${activeDef.unit})` : 'Entry details'}
                size="small"
                fullWidth
                type={activeDef?.valueType === 'number' ? 'number' : 'text'}
                value={valueInput}
                onChange={(e) => setValueInput(e.target.value)}
              />
            </Grid>
            {activeDef?.valueType === 'number' && (
              <>
                <Grid item xs={6} sm={2}>
                  <TextField
                    label="Lab Low (opt.)"
                    size="small"
                    type="number"
                    fullWidth
                    value={labLow}
                    onChange={(e) => setLabLow(e.target.value)}
                  />
                </Grid>
                <Grid item xs={6} sm={2}>
                  <TextField
                    label="Lab High (opt.)"
                    size="small"
                    type="number"
                    fullWidth
                    value={labHigh}
                    onChange={(e) => setLabHigh(e.target.value)}
                  />
                </Grid>
              </>
            )}
            <Grid item xs={12} sm={9}>
              <TextField
                label="Note (optional — e.g., fasting 10h, lab name)"
                size="small"
                fullWidth
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <Button
                variant="contained"
                fullWidth
                disabled={needsSensitiveConsent || !valueInput.trim() || addMut.isPending}
                onClick={() => addMut.mutate()}
                sx={{ height: 40 }}
              >
                {addMut.isPending ? <CircularProgress size={16} color="inherit" /> : 'Save entry'}
              </Button>
            </Grid>
          </Grid>
          {activeDef && (
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>
              {activeDef.description}{' '}
              {activeDef.isLabMeasured
                ? 'Lab-measured marker — distinct from estimated dietary intake.'
                : ''}
            </Typography>
          )}
        </CardContent>
      </Card>

      {domainLatest.length > 0 && (
        <Box sx={{ mb: 3 }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
            Latest Snapshot
          </Typography>
          <Grid container spacing={2}>
            {domainLatest.map((obs) => (
              <Grid item xs={12} sm={6} md={4} key={obs.id}>
                <Card sx={{ height: '100%' }}>
                  <CardContent sx={{ p: 2.25 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>
                        {obs.label}
                      </Typography>
                      <Chip
                        size="small"
                        color={FLAG_COLOR[obs.interpretation] ?? 'default'}
                        label={obs.interpretation.replace('_', ' ')}
                        sx={{ textTransform: 'capitalize' }}
                      />
                    </Stack>
                    <Typography variant="h5" className="tabular-nums" sx={{ my: 0.75 }}>
                      {obs.valueNumeric != null ? `${obs.valueNumeric} ${obs.unit}` : obs.valueText}
                    </Typography>
                    {obs.referenceSnapshot && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        Ref: {obs.referenceSnapshot.lowNormal ?? '—'}–{obs.referenceSnapshot.highNormal ?? '—'} {obs.unit} · {obs.referenceSnapshot.guidelineSource}
                      </Typography>
                    )}
                    <Typography variant="caption" color="text.secondary" display="block">
                      Recorded {obs.dateLocal}
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Box>
      )}

      <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
        History
      </Typography>
      {obsQuery.isLoading ? (
        <CircularProgress />
      ) : !obsQuery.data?.length ? (
        <Alert severity="info">
          No entries logged in this category yet. Values are never assumed normal when unmeasured.
        </Alert>
      ) : (
        <Stack spacing={1.25}>
          {obsQuery.data.map((obs) => (
            <Card key={obs.id}>
              <CardContent sx={{ p: 2 }}>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  spacing={1}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                      <Typography variant="subtitle2" fontWeight={700}>
                        {obs.label}
                      </Typography>
                      <Chip
                        size="small"
                        color={FLAG_COLOR[obs.interpretation] ?? 'default'}
                        label={obs.interpretation.replace('_', ' ')}
                        sx={{ textTransform: 'capitalize' }}
                      />
                    </Stack>
                    <Typography variant="body2" className="tabular-nums" sx={{ mt: 0.25 }}>
                      {obs.valueNumeric != null ? `${obs.valueNumeric} ${obs.unit}` : obs.valueText}
                      {obs.note ? ` · ${obs.note}` : ''}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {obs.dateLocal}
                      {obs.referenceSnapshot
                        ? ` · ${obs.referenceSnapshot.guidelineSource} (${obs.referenceSnapshot.guidelineVersion})`
                        : ''}
                    </Typography>
                  </Box>
                  <IconButton size="small" color="error" onClick={() => delMut.mutate(obs.id)} sx={{ alignSelf: { xs: 'flex-end', sm: 'center' } }}>
                    <DeleteOutlineOutlined fontSize="small" />
                  </IconButton>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}

      <Alert severity="info" sx={{ mt: 3 }}>
        Reference ranges are general screening guidelines — always review abnormal values and lab reports with a qualified physician.
      </Alert>
    </Box>
  );
}
