import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  DeleteOutlineOutlined,
  MenuBookOutlined,
  PsychologyOutlined,
  SearchOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  ApiSuccessResponse,
  MemoryCategory,
  MemoryItemDto,
  RagChunkDto,
} from '@fitmind/shared';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

export function AiMemoryCard() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [category, setCategory] = useState<MemoryCategory>('food_preference');
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [ragQuery, setRagQuery] = useState('');
  const [ragResults, setRagResults] = useState<RagChunkDto[] | null>(null);

  const listQuery = useQuery({
    queryKey: ['ai-memory'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<MemoryItemDto[]>>('/api/v1/ai-memory')).data.data,
  });

  const addMut = useMutation({
    mutationFn: async () =>
      apiClient.post('/api/v1/ai-memory', { category, key: key.trim(), value: value.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-memory'] });
      setKey('');
      setValue('');
      showToast('AI preference saved', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/ai-memory/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai-memory'] }),
  });

  const clearAllMut = useMutation({
    mutationFn: async () => apiClient.delete('/api/v1/ai-memory'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-memory'] });
      showToast('All AI memory cleared', 'info');
    },
  });

  const ragMut = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<ApiSuccessResponse<RagChunkDto[]>>('/api/v1/rag/search', {
          query: ragQuery.trim(),
          limit: 5,
        })
      ).data.data,
    onSuccess: (data) => setRagResults(data),
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const items = listQuery.data ?? [];

  return (
    <Card>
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
            <Typography variant="h6">AI Memory &amp; Preferences</Typography>
          </Stack>
          {items.length > 0 && (
            <Button size="small" color="error" onClick={() => clearAllMut.mutate()}>
              Clear all memory
            </Button>
          )}
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Control what preferences AI remembers (food dislikes, cooking habits, budget, schedule). Unverified assumptions are never stored as confirmed health facts.
        </Typography>

        <Grid container spacing={1.5} sx={{ mb: 2 }}>
          <Grid item xs={12} sm={3}>
            <TextField select size="small" label="Category" fullWidth value={category} onChange={(e) => setCategory(e.target.value as MemoryCategory)}>
              <MenuItem value="food_preference">Food Preference</MenuItem>
              <MenuItem value="routine">Routine / Schedule</MenuItem>
              <MenuItem value="approved_preference">General Preference</MenuItem>
              <MenuItem value="historical_summary">Summary Note</MenuItem>
            </TextField>
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField size="small" label="Topic" fullWidth value={key} onChange={(e) => setKey(e.target.value)} placeholder="e.g., Breakfast" />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField size="small" label="Preference" fullWidth value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g., Prefers Odisha chhatua or poha" />
          </Grid>
          <Grid item xs={12} sm={2}>
            <Button
              variant="contained"
              fullWidth
              disabled={key.trim().length < 2 || value.trim().length < 2 || addMut.isPending}
              onClick={() => addMut.mutate()}
              sx={{ height: 40 }}
            >
              Save
            </Button>
          </Grid>
        </Grid>

        {items.length === 0 ? (
          <Alert severity="info" sx={{ mb: 2.5 }}>
            No custom memory items stored yet.
          </Alert>
        ) : (
          <Stack spacing={1} sx={{ mb: 2.5 }}>
            {items.map((m) => (
              <Stack
                key={m.id}
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1}
                sx={{ p: 1.25, borderRadius: 2, bgcolor: 'action.hover' }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="body2" fontWeight={700}>{m.key}</Typography>
                    <Chip size="small" variant="outlined" label={m.category.replace('_', ' ')} sx={{ height: 18, fontSize: '0.62rem' }} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary">{m.value}</Typography>
                </Box>
                <IconButton size="small" color="error" onClick={() => delMut.mutate(m.id)} sx={{ alignSelf: { xs: 'flex-end', sm: 'center' } }}>
                  <DeleteOutlineOutlined fontSize="small" />
                </IconButton>
              </Stack>
            ))}
          </Stack>
        )}

        <Divider sx={{ my: 2 }} />

        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.25 }}>
          <MenuBookOutlined color="secondary" fontSize="small" />
          <Typography variant="subtitle1" fontWeight={700}>Health Knowledge Lookup</Typography>
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: ragResults ? 1.5 : 0 }}>
          <TextField
            size="small"
            fullWidth
            value={ragQuery}
            onChange={(e) => setRagQuery(e.target.value)}
            placeholder="Search guidelines & your docs (e.g., South Asian BMI, HbA1c, plateau, Vitamin D)…"
          />
          <Button
            variant="outlined"
            startIcon={<SearchOutlined fontSize="small" />}
            disabled={ragQuery.trim().length < 2 || ragMut.isPending}
            onClick={() => ragMut.mutate()}
            sx={{ flexShrink: 0, height: 40 }}
          >
            Search
          </Button>
        </Stack>

        {ragResults && (
          <Stack spacing={1}>
            {ragResults.length === 0 ? (
              <Typography variant="caption" color="text.secondary">No matching guideline or document snippets found.</Typography>
            ) : (
              ragResults.map((c) => (
                <Box key={c.id} sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
                  <Stack direction="row" justifyContent="space-between" spacing={1} flexWrap="wrap" useFlexGap>
                    <Typography variant="body2" fontWeight={700}>{c.title}</Typography>
                    <Chip size="small" variant="outlined" label={c.citation} sx={{ height: 18, fontSize: '0.62rem' }} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary">{c.snippet}</Typography>
                </Box>
              ))
            )}
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
