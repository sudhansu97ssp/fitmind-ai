import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  FormControlLabel,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import {
  DeleteForeverOutlined,
  DevicesOutlined,
  DownloadOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type {
  ApiSuccessResponse,
  AuthSessionDto,
  Consents,
  UpdateConsentsInput,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { AiMemoryCard } from './AiMemoryCard';

export function SettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const clearSession = useAuthStore((s) => s.clearSession);
  const themeMode = useUiStore((s) => s.themeMode);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const showToast = useUiStore((s) => s.showToast);

  const [deleteOpen, setDeleteOpen] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ['auth-sessions'],
    queryFn: async () => {
      const res = await apiClient.get<ApiSuccessResponse<AuthSessionDto[]>>(
        '/api/v1/auth/sessions',
      );
      return res.data.data;
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      await apiClient.delete(`/api/v1/auth/sessions/${sessionId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['auth-sessions'] });
      showToast('Session revoked', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const consentMutation = useMutation({
    mutationFn: async (patch: UpdateConsentsInput) => {
      const res = await apiClient.patch<ApiSuccessResponse<Consents>>(
        '/api/v1/users/me/consents',
        patch,
      );
      return res.data.data;
    },
    onSuccess: (next) => {
      if (user) setUser({ ...user, consents: next });
      showToast('Privacy consent updated', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const handleExport = async () => {
    try {
      const res = await apiClient.get<ApiSuccessResponse<Record<string, unknown>>>(
        '/api/v1/users/me/export',
      );
      const blob = new Blob([JSON.stringify(res.data.data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fitmind-export-${dayjs().format('YYYY-MM-DD')}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Data export downloaded', 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await apiClient.delete('/api/v1/users/me');
      clearSession();
      showToast('Account permanently deleted', 'info');
      navigate('/');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setDeleteOpen(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Settings & Privacy"
        subtitle="Control appearance, active device sessions, AI & sensitive data consents, export, and account deletion."
      />

      <Stack spacing={3}>
        {/* Theme */}
        <Card>
          <CardContent sx={{ p: 3 }}>
            <Typography variant="h6" sx={{ mb: 1.5 }}>
              Appearance
            </Typography>
            <FormControlLabel
              control={<Switch checked={themeMode === 'dark'} onChange={toggleTheme} />}
              label={`Dark theme (${themeMode === 'dark' ? 'enabled' : 'disabled'})`}
            />
          </CardContent>
        </Card>

        {/* Consents */}
        <Card>
          <CardContent sx={{ p: 3 }}>
            <Typography variant="h6" sx={{ mb: 0.5 }}>
              AI & Privacy Consents
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Changes take effect immediately and are recorded in the audit log.
            </Typography>
            <Stack spacing={1}>
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(user?.consents.aiProcessing)}
                    onChange={(e) => consentMutation.mutate({ aiProcessing: e.target.checked })}
                  />
                }
                label="Google Gemini AI processing (coaching, diet plans, daily orchestrator)"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(user?.consents.photoStorage)}
                    onChange={(e) => consentMutation.mutate({ photoStorage: e.target.checked })}
                  />
                }
                label="Private photo storage (food photos & progress photos)"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(user?.consents.healthDocs)}
                    onChange={(e) => consentMutation.mutate({ healthDocs: e.target.checked })}
                  />
                }
                label="Private health document uploads & structured lab extraction"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(user?.consents.sensitiveHealthFields)}
                    onChange={(e) =>
                      consentMutation.mutate({ sensitiveHealthFields: e.target.checked })
                    }
                  />
                }
                label="Optional sensitive health fields (revoking removes stored pregnancy/nursing flag)"
              />
            </Stack>
          </CardContent>
        </Card>

        {/* Sessions */}
        <Card>
          <CardContent sx={{ p: 3 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
              <DevicesOutlined color="primary" fontSize="small" />
              <Typography variant="h6">Active Sessions</Typography>
            </Stack>
            {sessionsQuery.data?.length ? (
              <Stack divider={<Divider />} spacing={1.5}>
                {sessionsQuery.data.map((s) => (
                  <Stack
                    key={s.id}
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    spacing={1}
                    sx={{ pt: 1 }}
                  >
                    <Box>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="subtitle2">{s.deviceLabel}</Typography>
                        {s.isCurrent && (
                          <Chip size="small" color="primary" label="This device" />
                        )}
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        IP {s.ipPrefix} · Started {dayjs(s.createdAt).format('MMM D, YYYY HH:mm')}
                      </Typography>
                    </Box>
                    {!s.isCurrent && (
                      <Button
                        size="small"
                        color="error"
                        variant="outlined"
                        disabled={revokeMutation.isPending}
                        onClick={() => revokeMutation.mutate(s.id)}
                      >
                        Revoke
                      </Button>
                    )}
                  </Stack>
                ))}
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">
                No active sessions returned.
              </Typography>
            )}
          </CardContent>
        </Card>

        {/* Export & Delete */}
        <Card>
          <CardContent sx={{ p: 3 }}>
            <Typography variant="h6" sx={{ mb: 1.5 }}>
              Data Portability & Account Deletion
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <Button
                variant="outlined"
                startIcon={<DownloadOutlined />}
                onClick={handleExport}
              >
                Export my data (JSON)
              </Button>
              <Button
                variant="outlined"
                color="error"
                startIcon={<DeleteForeverOutlined />}
                onClick={() => setDeleteOpen(true)}
              >
                Delete account permanently
              </Button>
            </Stack>
          </CardContent>
        </Card>

        <AiMemoryCard />
      </Stack>

      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)}>
        <DialogTitle>Delete your FitMind AI account?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This permanently deletes your account, active sessions, and all stored health data. This action cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteOpen(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={handleDeleteAccount}>
            Yes, delete my account
          </Button>
        </DialogActions>
      </Dialog>

      <Alert severity="info" sx={{ mt: 3 }}>
        Your privacy actions — exports, session revocations, consent updates, and account deletion — take effect immediately.
      </Alert>
    </Box>
  );
}
