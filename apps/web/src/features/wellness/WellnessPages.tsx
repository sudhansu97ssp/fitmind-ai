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
  IconButton,
  MenuItem,
  Slider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { AddOutlined, DeleteOutlineOutlined, DownloadOutlined } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  ApiSuccessResponse,
  GroceryItemDto,
  HabitDto,
  HealthDocumentDto,
  JournalEntryDto,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

export function HabitsPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('hydration');

  const query = useQuery({
    queryKey: ['habits'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<HabitDto[]>>('/api/v1/habits')).data.data,
  });

  const add = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/habits', { title, category }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['habits'] }); setTitle(''); showToast('Habit created', 'success'); },
  });

  const toggle = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/v1/habits/${id}/toggle`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['habits'] }),
  });

  const del = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/habits/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['habits'] }),
  });

  return (
    <Box>
      <PageHeader title="Habit Tracker" subtitle="Build daily consistency with automatic streak calculation." />
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} sm={6}><TextField label="New habit" placeholder="e.g. 20 min walk after dinner" size="small" fullWidth value={title} onChange={(e) => setTitle(e.target.value)} /></Grid>
            <Grid item xs={6} sm={3}>
              <TextField select label="Category" size="small" fullWidth value={category} onChange={(e) => setCategory(e.target.value)}>
                {['fitness', 'nutrition', 'hydration', 'sleep', 'mindfulness', 'other'].map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid item xs={6} sm={3}><Button variant="contained" fullWidth startIcon={<AddOutlined />} disabled={!title.trim()} onClick={() => add.mutate()}>Add</Button></Grid>
          </Grid>
        </CardContent>
      </Card>
      <Stack spacing={1.25}>
        {query.data?.map((h) => (
          <Card key={h.id}>
            <CardContent sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Checkbox checked={h.completedToday} onChange={() => toggle.mutate(h.id)} />
                <Box>
                  <Typography variant="subtitle2">{h.title}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Streak: {h.currentStreak}d · Best: {h.longestStreak}d · {h.completedLast7d}/7 this week
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" color="error" onClick={() => del.mutate(h.id)}><DeleteOutlineOutlined fontSize="small" /></IconButton>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}

export function JournalPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const [mood, setMood] = useState(4);
  const [energy, setEnergy] = useState(3);
  const [stress, setStress] = useState(2);
  const [hunger, setHunger] = useState(3);
  const [notes, setNotes] = useState('');

  const query = useQuery({
    queryKey: ['journal'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<JournalEntryDto[]>>('/api/v1/journal')).data.data,
  });

  const add = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/journal', { mood, energy, stress, hunger, notes }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['journal'] }); setNotes(''); showToast('Journal entry saved', 'success'); },
  });

  return (
    <Box>
      <PageHeader title="Health Journal" subtitle="Reflect on mood, energy, stress, hunger, and daily wins." />
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Grid container spacing={2.5}>
            {[
              { label: 'Mood', val: mood, set: setMood },
              { label: 'Energy', val: energy, set: setEnergy },
              { label: 'Stress', val: stress, set: setStress },
              { label: 'Hunger', val: hunger, set: setHunger },
            ].map((s) => (
              <Grid item xs={6} sm={3} key={s.label}>
                <Typography variant="caption" fontWeight={600}>{s.label}: {s.val}/5</Typography>
                <Slider min={1} max={5} step={1} value={s.val} onChange={(_, v) => s.set(v as number)} />
              </Grid>
            ))}
            <Grid item xs={12}>
              <TextField label="Daily reflection" multiline rows={2} fullWidth value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Grid>
            <Grid item xs={12}><Button variant="contained" onClick={() => add.mutate()}>Save entry</Button></Grid>
          </Grid>
        </CardContent>
      </Card>
      <Stack spacing={1.25}>
        {query.data?.map((j) => (
          <Card key={j.id}>
            <CardContent sx={{ p: 2.25 }}>
              <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mb: 0.75 }}>
                <Chip size="small" label={j.dateLocal} />
                <Chip size="small" variant="outlined" label={`Mood ${j.mood}`} />
                <Chip size="small" variant="outlined" label={`Energy ${j.energy}`} />
                <Chip size="small" variant="outlined" label={`Stress ${j.stress}`} />
                <Chip size="small" variant="outlined" label={`Hunger ${j.hunger}`} />
              </Stack>
              <Typography variant="body2" color="text.secondary">{j.notes || '—'}</Typography>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}

export function GroceryPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const [item, setItem] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [category, setCategory] = useState('Produce');

  const query = useQuery({
    queryKey: ['grocery'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<GroceryItemDto[]>>('/api/v1/grocery')).data.data,
  });

  const add = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/grocery', { item, quantity, category }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['grocery'] }); setItem(''); },
  });

  const importPlan = useMutation({
    mutationFn: async () => (await apiClient.post<ApiSuccessResponse<{ imported: number }>>('/api/v1/grocery/import-plan')).data.data,
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['grocery'] }); showToast(`Imported ${r.imported} items from active diet plan`, 'success'); },
  });

  const toggle = useMutation({
    mutationFn: async (id: string) => apiClient.patch(`/api/v1/grocery/${id}/toggle`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['grocery'] }),
  });

  const del = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/grocery/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['grocery'] }),
  });

  return (
    <Box>
      <PageHeader
        title="Grocery Planner"
        subtitle="Manage shopping lists by category and import items directly from your active AI meal plan."
        action={<Button variant="outlined" startIcon={<DownloadOutlined />} onClick={() => importPlan.mutate()}>Import from meal plan</Button>}
      />
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} sm={5}><TextField label="Item" size="small" fullWidth value={item} onChange={(e) => setItem(e.target.value)} /></Grid>
            <Grid item xs={6} sm={2}><TextField label="Qty" size="small" fullWidth value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Grid>
            <Grid item xs={6} sm={3}><TextField label="Category" size="small" fullWidth value={category} onChange={(e) => setCategory(e.target.value)} /></Grid>
            <Grid item xs={12} sm={2}><Button variant="contained" fullWidth disabled={!item.trim()} onClick={() => add.mutate()}>Add</Button></Grid>
          </Grid>
        </CardContent>
      </Card>
      <Stack spacing={1}>
        {query.data?.map((g) => (
          <Card key={g.id}>
            <CardContent sx={{ p: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Checkbox checked={g.checked} onChange={() => toggle.mutate(g.id)} />
                <Typography variant="body2" sx={{ textDecoration: g.checked ? 'line-through' : 'none' }}>
                  <strong>{g.item}</strong> · {g.quantity} <Chip size="small" label={g.category} variant="outlined" sx={{ ml: 0.5 }} />
                </Typography>
              </Stack>
              <IconButton size="small" color="error" onClick={() => del.mutate(g.id)}><DeleteOutlineOutlined fontSize="small" /></IconButton>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}

export function DocumentsPage() {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const [title, setTitle] = useState('');
  const [reportText, setReportText] = useState('');

  const query = useQuery({
    queryKey: ['health-documents'],
    queryFn: async () => (await apiClient.get<ApiSuccessResponse<HealthDocumentDto[]>>('/api/v1/documents')).data.data,
  });

  const analyze = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/documents/analyze-text', { title, reportText, docType: 'lab_report' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['health-documents'] }); setTitle(''); setReportText(''); showToast('Report structured safely', 'success'); },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const del = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/documents/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['health-documents'] }),
  });

  const allowed = Boolean(user?.consents.healthDocs && user?.consents.aiProcessing);

  return (
    <Box>
      <PageHeader title="Health Documents" subtitle="Structured lab marker extraction with out-of-range flags and questions for your doctor — never a medical diagnosis." />
      <Alert severity="info" sx={{ mb: 2.5 }}>
        Binary PDF file uploads require private encrypted object storage (S3/R2) — never stored on Render local disk. Paste extracted report text below when both <strong>Health Documents</strong> and <strong>AI Processing</strong> consents are enabled.
      </Alert>
      {!allowed && <Alert severity="warning" sx={{ mb: 2.5 }}>Enable both Health Documents and AI Processing consents in Settings to analyze reports.</Alert>}
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={2}>
            <TextField label="Report title" placeholder="e.g. Annual Blood Panel" size="small" fullWidth value={title} onChange={(e) => setTitle(e.target.value)} />
            <TextField label="Extracted lab text" multiline rows={4} fullWidth value={reportText} onChange={(e) => setReportText(e.target.value)} />
            <Button variant="contained" disabled={!allowed || !title.trim() || reportText.trim().length < 10 || analyze.isPending} onClick={() => analyze.mutate()} sx={{ alignSelf: 'flex-start' }}>
              {analyze.isPending ? <CircularProgress size={18} color="inherit" /> : 'Extract structured markers'}
            </Button>
          </Stack>
        </CardContent>
      </Card>
      <Stack spacing={2}>
        {query.data?.map((d) => (
          <Card key={d.id}>
            <CardContent sx={{ p: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="h6">{d.title}</Typography>
                <IconButton size="small" color="error" onClick={() => del.mutate(d.id)}><DeleteOutlineOutlined fontSize="small" /></IconButton>
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{d.summary}</Typography>
              <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mb: 1.5 }}>
                {d.results.map((r, i) => (
                  <Chip key={i} size="small" label={`${r.marker}: ${r.value} ${r.unit} (${r.flag})`} color={r.flag === 'high' || r.flag === 'low' ? 'warning' : 'default'} variant="outlined" />
                ))}
              </Stack>
              {d.doctorQuestions.length > 0 && (
                <Typography variant="caption" color="secondary.main" display="block">
                  <strong>Questions for your doctor:</strong> {d.doctorQuestions.join(' · ')}
                </Typography>
              )}
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Box>
  );
}
