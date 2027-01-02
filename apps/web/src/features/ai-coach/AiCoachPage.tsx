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
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  AddOutlined,
  DeleteOutlineOutlined,
  SendOutlined,
  ThumbDownOffAltOutlined,
  ThumbUpOffAltOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import type {
  AiConversationDto,
  AiMessageDto,
  AiUsageSummaryDto,
  ApiSuccessResponse,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { MultiAgentPanel } from './MultiAgentPanel';

const STARTER_PROMPTS = [
  'What should I eat today?',
  'How much protein do I need?',
  'Suggest a high-protein dinner',
  'Analyze my progress so far',
];

export function AiCoachPage() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const usageQuery = useQuery({
    queryKey: ['coach-usage'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<AiUsageSummaryDto>>('/api/v1/ai-coach/usage')).data.data,
  });

  const convsQuery = useQuery({
    queryKey: ['coach-conversations'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<AiConversationDto[]>>('/api/v1/ai-coach/conversations')).data.data,
  });

  const selectedId = activeConvId ?? convsQuery.data?.[0]?.id ?? null;

  const messagesQuery = useQuery({
    queryKey: ['coach-messages', selectedId],
    enabled: Boolean(selectedId),
    queryFn: async () =>
      (
        await apiClient.get<
          ApiSuccessResponse<{ conversation: AiConversationDto; messages: AiMessageDto[] }>
        >(`/api/v1/ai-coach/conversations/${selectedId}`)
      ).data.data,
  });

  const createConvMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<ApiSuccessResponse<AiConversationDto>>(
          '/api/v1/ai-coach/conversations',
          { contextType: 'coach' },
        )
      ).data.data,
    onSuccess: (conv) => {
      queryClient.invalidateQueries({ queryKey: ['coach-conversations'] });
      setActiveConvId(conv.id);
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const deleteConvMutation = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/ai-coach/conversations/${id}`),
    onSuccess: () => {
      setActiveConvId(null);
      queryClient.invalidateQueries({ queryKey: ['coach-conversations'] });
      showToast('Conversation deleted', 'info');
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (text: string) => {
      let targetId = selectedId;
      if (!targetId) {
        const created = await apiClient.post<ApiSuccessResponse<AiConversationDto>>(
          '/api/v1/ai-coach/conversations',
          { contextType: 'coach' },
        );
        targetId = created.data.data.id;
        setActiveConvId(targetId);
      }
      return apiClient.post(`/api/v1/ai-coach/conversations/${targetId}/messages`, {
        content: text,
      });
    },
    onSuccess: () => {
      setDraft('');
      queryClient.invalidateQueries({ queryKey: ['coach-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['coach-messages'] });
      queryClient.invalidateQueries({ queryKey: ['coach-usage'] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const feedbackMutation = useMutation({
    mutationFn: async ({ msgId, feedback }: { msgId: string; feedback: 'up' | 'down' }) =>
      apiClient.post(`/api/v1/ai-coach/messages/${msgId}/feedback`, { feedback }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['coach-messages', selectedId] }),
  });

  const usage = usageQuery.data;

  return (
    <Box>
      <PageHeader
        title="AI Health Coach"
        subtitle="Context-aware Gemini assistant grounded in your profile, weight trend, daily calories, and hydration — never diagnoses or prescribes."
        badge={
          usage ? (
            <Chip
              size="small"
              variant="outlined"
              color="secondary"
              label={`Today: ${usage.dailyUsed}/${usage.dailyLimit}`}
            />
          ) : undefined
        }
        action={
          <Button
            variant="contained"
            startIcon={<AddOutlined fontSize="small" />}
            onClick={() => createConvMutation.mutate()}
          >
            New chat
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
          AI processing consent is off. Enable it in Settings to message AI Health Coach.
        </Alert>
      )}

      <Grid container spacing={2.5}>
        {/* Sidebar threads */}
        <Grid item xs={12} md={4} lg={3}>
          <Card sx={{ height: { md: 560 }, display: 'flex', flexDirection: 'column' }}>
            <Box sx={{ p: 2, borderBottom: 1, borderColor: 'divider' }}>
              <Typography variant="subtitle2" fontWeight={700}>
                Conversations
              </Typography>
            </Box>
            <List sx={{ flex: 1, overflowY: 'auto', py: 1 }}>
              {convsQuery.data?.length ? (
                convsQuery.data.map((c) => (
                  <ListItemButton
                    key={c.id}
                    selected={c.id === selectedId}
                    onClick={() => setActiveConvId(c.id)}
                    sx={{ borderRadius: 2, mx: 1, mb: 0.5 }}
                  >
                    <ListItemText
                      primary={c.title}
                      primaryTypographyProps={{ noWrap: true, fontSize: '0.88rem' }}
                    />
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteConvMutation.mutate(c.id);
                      }}
                    >
                      <DeleteOutlineOutlined fontSize="small" />
                    </IconButton>
                  </ListItemButton>
                ))
              ) : (
                <Typography variant="caption" color="text.secondary" sx={{ p: 2, display: 'block' }}>
                  No conversations yet.
                </Typography>
              )}
            </List>
          </Card>
        </Grid>

        {/* Chat pane */}
        <Grid item xs={12} md={8} lg={9}>
          <Card sx={{ height: { md: 560 }, display: 'flex', flexDirection: 'column' }}>
            <Box sx={{ flex: 1, overflowY: 'auto', p: 3 }}>
              {!messagesQuery.data?.messages?.length ? (
                <Stack spacing={2.5} alignItems="center" justifyContent="center" sx={{ height: '100%', py: 4 }}>
                  <Typography variant="h6" textAlign="center">
                    Ask your FitMind AI Coach anything about nutrition, progress, or habits
                  </Typography>
                  <Stack direction="row" flexWrap="wrap" justifyContent="center" gap={1}>
                    {STARTER_PROMPTS.map((prompt) => (
                      <Chip
                        key={prompt}
                        label={prompt}
                        variant="outlined"
                        clickable
                        onClick={() => {
                          if (user?.consents.aiProcessing) sendMutation.mutate(prompt);
                        }}
                      />
                    ))}
                  </Stack>
                </Stack>
              ) : (
                <Stack spacing={2}>
                  {messagesQuery.data.messages.map((m) => (
                    <Box
                      key={m.id}
                      sx={{
                        alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                        maxWidth: '82%',
                      }}
                    >
                      <Box
                        sx={{
                          p: 2,
                          borderRadius: 3,
                          bgcolor:
                            m.role === 'user'
                              ? alpha(theme.palette.primary.main, 0.14)
                              : alpha(theme.palette.text.primary, 0.04),
                          border: `1px solid ${theme.palette.divider}`,
                        }}
                      >
                        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                          {m.content}
                        </Typography>
                        {m.role === 'assistant' && (
                          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1 }}>
                            <Typography variant="caption" color="text.secondary">
                              {m.model ?? 'gemini'} · {m.promptVersion ?? ''}
                            </Typography>
                            <Stack direction="row" spacing={0.5}>
                              <IconButton
                                size="small"
                                color={m.feedback === 'up' ? 'primary' : 'default'}
                                onClick={() => feedbackMutation.mutate({ msgId: m.id, feedback: 'up' })}
                              >
                                <ThumbUpOffAltOutlined fontSize="small" />
                              </IconButton>
                              <IconButton
                                size="small"
                                color={m.feedback === 'down' ? 'error' : 'default'}
                                onClick={() => feedbackMutation.mutate({ msgId: m.id, feedback: 'down' })}
                              >
                                <ThumbDownOffAltOutlined fontSize="small" />
                              </IconButton>
                            </Stack>
                          </Stack>
                        )}
                      </Box>
                      {m.followUps?.length > 0 && (
                        <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 1 }}>
                          {m.followUps.map((f) => (
                            <Chip
                              key={f}
                              size="small"
                              label={f}
                              variant="outlined"
                              onClick={() => sendMutation.mutate(f)}
                            />
                          ))}
                        </Stack>
                      )}
                    </Box>
                  ))}
                  {sendMutation.isPending && (
                    <Stack direction="row" spacing={1} alignItems="center" color="text.secondary">
                      <CircularProgress size={16} />
                      <Typography variant="caption">Thinking with your health context…</Typography>
                    </Stack>
                  )}
                </Stack>
              )}
            </Box>
            <Divider />
            <Box
              component="form"
              onSubmit={(e) => {
                e.preventDefault();
                if (draft.trim()) sendMutation.mutate(draft.trim());
              }}
              sx={{ p: 2, display: 'flex', gap: 1.25 }}
            >
              <TextField
                placeholder="Ask about your calories, protein, Odisha meal ideas, or weight trend…"
                fullWidth
                size="small"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={sendMutation.isPending || !user?.consents.aiProcessing}
              />
              <Button
                type="submit"
                variant="contained"
                endIcon={<SendOutlined fontSize="small" />}
                disabled={!draft.trim() || sendMutation.isPending || !user?.consents.aiProcessing}
              >
                Send
              </Button>
            </Box>
          </Card>
        </Grid>
      </Grid>

      <MultiAgentPanel />
    </Box>
  );
}
