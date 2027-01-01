import {
  Box,
  Button,
  Card,
  CardContent,
  Grid,
  Stack,
  Tab,
  Tabs,
  Typography,
  useTheme,
} from '@mui/material';
import { DownloadOutlined, PictureAsPdfOutlined } from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ApiSuccessResponse } from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

interface RangeAnalytics {
  rangeDays: number;
  startDate: string;
  summary: {
    avgCalories: number;
    avgProteinG: number;
    avgWaterMl: number;
    avgWeightKg: number | null;
    totalSteps: number;
    avgSleepHours: number;
    workoutsCount: number;
    daysWithFoodLogged: number;
  };
  daily: Array<{
    dateLocal: string;
    calories: number;
    proteinG: number;
    waterMl: number;
    steps: number;
    sleepMin: number;
    weightKg: number | null;
  }>;
}

export function ReportsPage() {
  const theme = useTheme();
  const showToast = useUiStore((s) => s.showToast);
  const [tab, setTab] = useState(0); // 0 = weekly, 1 = monthly

  const endpoint = tab === 0 ? '/api/v1/analytics/weekly' : '/api/v1/analytics/monthly';
  const days = tab === 0 ? 7 : 30;

  const query = useQuery({
    queryKey: ['analytics', endpoint],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<RangeAnalytics>>(endpoint)).data.data,
  });

  const downloadFile = async (format: 'csv' | 'pdf') => {
    try {
      const res = await apiClient.get(`/api/v1/reports/export/${format}?days=${days}`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fitmind-report-${days}d.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`${format.toUpperCase()} report downloaded`, 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const s = query.data?.summary;

  return (
    <Box>
      <PageHeader
        title="Reports & Analytics"
        subtitle="Real MongoDB rollups across nutrition, hydration, weight, sleep, steps, and workouts with CSV & PDF export."
        action={
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" size="small" startIcon={<DownloadOutlined fontSize="small" />} onClick={() => downloadFile('csv')}>
              CSV
            </Button>
            <Button variant="contained" size="small" startIcon={<PictureAsPdfOutlined fontSize="small" />} onClick={() => downloadFile('pdf')}>
              PDF
            </Button>
          </Stack>
        }
      />

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }}>
        <Tab label="Weekly (7 days)" />
        <Tab label="Monthly (30 days)" />
      </Tabs>

      <Grid container spacing={2} sx={{ mb: 3 }}>
        {[
          { label: 'Avg Calories', val: s ? `${s.avgCalories} kcal` : '—' },
          { label: 'Avg Protein', val: s ? `${s.avgProteinG} g` : '—' },
          { label: 'Avg Water', val: s ? `${s.avgWaterMl} ml` : '—' },
          { label: 'Avg Weight', val: s?.avgWeightKg != null ? `${s.avgWeightKg} kg` : '—' },
          { label: 'Total Steps', val: s ? s.totalSteps.toLocaleString() : '—' },
          { label: 'Avg Sleep', val: s ? `${s.avgSleepHours} hrs` : '—' },
          { label: 'Workouts', val: s ? String(s.workoutsCount) : '—' },
          { label: 'Logged Food Days', val: s ? `${s.daysWithFoodLogged}/${days}` : '—' },
        ].map((k) => (
          <Grid item xs={6} sm={3} key={k.label}>
            <Card>
              <CardContent sx={{ p: 2 }}>
                <Typography variant="overline" color="text.secondary" fontWeight={700}>
                  {k.label}
                </Typography>
                <Typography variant="h6" className="tabular-nums">
                  {k.val}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Card>
        <CardContent sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Calories Logged by Day
          </Typography>
          <Box sx={{ width: '100%', height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={query.data?.daily ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
                <XAxis dataKey="dateLocal" stroke={theme.palette.text.secondary} fontSize={11} />
                <YAxis stroke={theme.palette.text.secondary} fontSize={11} />
                <RechartsTooltip
                  contentStyle={{
                    backgroundColor: theme.palette.background.paper,
                    borderColor: theme.palette.divider,
                    borderRadius: 10,
                  }}
                />
                <Bar dataKey="calories" name="Calories (kcal)" fill={theme.palette.primary.main} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
