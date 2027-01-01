import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import type { ApiSuccessResponse } from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

interface AdminOverview {
  database: string;
  users: { total: number; active: number; suspended: number };
  foodCatalogCount: number;
  ai: { totalCalls: number; totalTokens: number; estimatedCostUsd: number };
  notifications: Record<string, number>;
  uptimeSec: number;
}

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'active' | 'suspended';
  planTier: string;
  createdAt: string | null;
}

interface AuditRow {
  id: string;
  action: string;
  resourceType: string;
  ipPrefix: string;
  createdAt: string;
}

export function AdminPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const overview = useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<AdminOverview>>('/api/v1/admin/overview')).data.data,
  });

  const users = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<AdminUserRow[]>>('/api/v1/admin/users')).data.data,
  });

  const audits = useQuery({
    queryKey: ['admin-audits'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<AuditRow[]>>('/api/v1/admin/audit-logs')).data.data,
  });

  const statusMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'active' | 'suspended' }) =>
      apiClient.patch(`/api/v1/admin/users/${id}/status`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      qc.invalidateQueries({ queryKey: ['admin-audits'] });
      showToast('User status updated', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const o = overview.data;

  return (
    <Box>
      <PageHeader
        title="Admin Console"
        subtitle="Authorized administrator dashboard — user management, AI token/cost visibility, notification stats, and security audit logs."
        badge={<Chip size="small" color="secondary" label="Admin Only" />}
      />

      <Grid container spacing={2} sx={{ mb: 3 }}>
        {overview.isLoading ? (
          <Grid item xs={12}><Skeleton height={90} /></Grid>
        ) : o ? (
          [
            { label: 'Total Users', val: `${o.users.total} (${o.users.suspended} suspended)` },
            { label: 'Database', val: o.database },
            { label: 'AI Requests', val: `${o.ai.totalCalls} (${o.ai.totalTokens} tok)` },
            { label: 'Est. AI Spend', val: `$${o.ai.estimatedCostUsd}` },
          ].map((k) => (
            <Grid item xs={6} md={3} key={k.label}>
              <Card>
                <CardContent sx={{ p: 2.25 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>{k.label}</Typography>
                  <Typography variant="h6" className="tabular-nums">{k.val}</Typography>
                </CardContent>
              </Card>
            </Grid>
          ))
        ) : null}
      </Grid>

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>Users</Typography>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Email</TableCell>
                  <TableCell>Role</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {users.data?.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>{u.name}</TableCell>
                    <TableCell>{u.email}</TableCell>
                    <TableCell><Chip size="small" label={u.role} /></TableCell>
                    <TableCell>
                      <Chip size="small" label={u.status} color={u.status === 'active' ? 'primary' : 'error'} />
                    </TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant="outlined"
                        color={u.status === 'active' ? 'error' : 'primary'}
                        onClick={() =>
                          statusMut.mutate({
                            id: u.id,
                            status: u.status === 'active' ? 'suspended' : 'active',
                          })
                        }
                      >
                        {u.status === 'active' ? 'Suspend' : 'Activate'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <Card>
        <CardContent sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>Recent Security & Audit Events</Typography>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Action</TableCell>
                  <TableCell>Resource</TableCell>
                  <TableCell>IP Prefix</TableCell>
                  <TableCell>Timestamp</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {audits.data?.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{a.action}</TableCell>
                    <TableCell>{a.resourceType}</TableCell>
                    <TableCell>{a.ipPrefix}</TableCell>
                    <TableCell className="tabular-nums">{dayjs(a.createdAt).format('MMM D, HH:mm')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}
