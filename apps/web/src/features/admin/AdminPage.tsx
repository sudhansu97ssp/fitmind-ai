import { Card, CardContent, Chip, Skeleton, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '../../components/PageHeader';
import { apiClient } from '../../lib/api';

export function AdminPage() {
  const ready = useQuery({
    queryKey: ['admin-health'],
    queryFn: async () => (await apiClient.get<{ status: string; database: string }>('/api/ready')).data,
  });

  return (
    <>
      <PageHeader
        title="Admin Console"
        subtitle="Authorized administrator workspace. Full admin management (users, AI tokens/cost, notification stats, food catalog, feature flags) ships in Milestone 8."
        badge={<Chip size="small" color="secondary" label="Admin Only" />}
      />
      <Card>
        <CardContent sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>
            Live System Health
          </Typography>
          {ready.isLoading ? (
            <Skeleton height={36} width={220} />
          ) : ready.isError ? (
            <Typography color="error.main">API readiness check failed.</Typography>
          ) : (
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Chip color="primary" label={`API: ${ready.data?.status}`} />
              <Chip variant="outlined" label={`MongoDB: ${ready.data?.database}`} />
            </Stack>
          )}
        </CardContent>
      </Card>
    </>
  );
}
