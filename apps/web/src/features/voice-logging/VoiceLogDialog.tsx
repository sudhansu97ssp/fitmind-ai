import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  CheckCircleOutlineOutlined,
  MicNoneOutlined,
  StopOutlined,
} from '@mui/icons-material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type {
  ApiSuccessResponse,
  MealType,
  VoiceIntent,
  VoiceLogDto,
} from '@fitmind/shared';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

interface SpeechRecInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechConstructor(): (new () => SpeechRecInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecInstance;
    webkitSpeechRecognition?: new () => SpeechRecInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function VoiceLogDialog() {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const open = useUiStore((s) => s.voiceDialogOpen);
  const setOpen = useUiStore((s) => s.setVoiceDialogOpen);
  const showToast = useUiStore((s) => s.showToast);
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const [language, setLanguage] = useState('en-IN');
  const [transcript, setTranscript] = useState('');
  const [recording, setRecording] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [draft, setDraft] = useState<VoiceLogDto | null>(null);

  // Editable confirmation fields
  const [editWaterMl, setEditWaterMl] = useState('500');
  const [editWeightKg, setEditWeightKg] = useState('70');
  const [editFoodName, setEditFoodName] = useState('');
  const [editFoodMeal, setEditFoodMeal] = useState<MealType>('lunch');
  const [editFoodCal, setEditFoodCal] = useState('250');
  const [editFoodPro, setEditFoodPro] = useState('10');

  const recRef = useRef<SpeechRecInstance | null>(null);
  const speechSupported = Boolean(getSpeechConstructor());

  const resetAll = () => {
    recRef.current?.stop();
    setRecording(false);
    setSpeechError(null);
    setTranscript('');
    setDraft(null);
  };

  const handleClose = () => {
    resetAll();
    setOpen(false);
  };

  const startRecording = () => {
    const Ctor = getSpeechConstructor();
    if (!Ctor) {
      setSpeechError('Voice capture is not supported in this browser — type your log below instead.');
      return;
    }
    setSpeechError(null);
    const rec = new Ctor();
    rec.lang = language;
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (e) => {
      const parts: string[] = [];
      for (let i = 0; i < e.results.length; i += 1) {
        parts.push(e.results[i][0].transcript);
      }
      setTranscript(parts.join(' '));
    };
    rec.onerror = (e) => {
      setSpeechError(`Microphone issue: ${e.error}. You can edit or type manually below.`);
      setRecording(false);
    };
    rec.onend = () => setRecording(false);
    recRef.current = rec;
    rec.start();
    setRecording(true);
  };

  const stopRecording = () => {
    recRef.current?.stop();
    setRecording(false);
  };

  const parseMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<ApiSuccessResponse<VoiceLogDto>>('/api/v1/voice/parse', {
          transcript: transcript.trim(),
          language,
          provider: speechSupported ? 'browser_web_speech' : 'manual_text',
        })
      ).data.data,
    onSuccess: (res) => {
      setDraft(res);
      const p = res.extractedPayload as {
        waterMl?: number;
        weightKg?: number;
        food?: { name: string; mealType: MealType; calories: number; proteinG: number };
      };
      if (p.waterMl) setEditWaterMl(String(p.waterMl));
      if (p.weightKg) setEditWeightKg(String(p.weightKg));
      if (p.food) {
        setEditFoodName(p.food.name);
        setEditFoodMeal(p.food.mealType ?? 'lunch');
        setEditFoodCal(String(p.food.calories));
        setEditFoodPro(String(p.food.proteinG));
      }
    },
    onError: (err) => setSpeechError(getApiErrorMessage(err)),
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!draft) throw new Error('No draft');
      const intent: VoiceIntent = draft.intent;
      const body: Record<string, unknown> = {
        transcriptEdited: transcript.trim(),
        intent,
      };
      if (intent === 'water') body.waterMl = Number(editWaterMl);
      if (intent === 'weight') body.weightKg = Number(editWeightKg);
      if (intent === 'food') {
        const orig = (draft.extractedPayload as { food?: Record<string, number | string> }).food ?? {};
        body.food = {
          name: editFoodName,
          mealType: editFoodMeal,
          servings: 1,
          servingLabel: String(orig.servingLabel ?? '1 serving'),
          calories: Number(editFoodCal),
          proteinG: Number(editFoodPro),
          carbsG: Number(orig.carbsG ?? 25),
          fatG: Number(orig.fatG ?? 8),
          fiberG: Number(orig.fiberG ?? 3),
        };
      }
      return (
        await apiClient.post<ApiSuccessResponse<VoiceLogDto>>(
          `/api/v1/voice/${draft.id}/confirm`,
          body,
        )
      ).data.data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['water-summary'] });
      queryClient.invalidateQueries({ queryKey: ['food-daily'] });
      queryClient.invalidateQueries({ queryKey: ['weight-summary'] });
      queryClient.invalidateQueries({ queryKey: ['weight-logs'] });
      showToast(res.committedMessage ?? 'Voice log saved!', 'success');
      handleClose();
    },
    onError: (err) => setSpeechError(getApiErrorMessage(err)),
  });

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" fullScreen={fullScreen}>
      <DialogTitle>Voice Health Logging</DialogTitle>
      <DialogContent>
        <Stack spacing={2.25} sx={{ pt: 1 }}>
          {!user?.consents.aiProcessing && (
            <Alert severity="warning">
              Enable AI processing consent in Settings to parse voice entries.
            </Alert>
          )}
          {speechError && <Alert severity="error">{speechError}</Alert>}

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
            <TextField
              select
              label="Language"
              size="small"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              sx={{ minWidth: 160 }}
            >
              <MenuItem value="en-IN">English (India)</MenuItem>
              <MenuItem value="en-US">English (US)</MenuItem>
              <MenuItem value="hi-IN">Hindi (experimental)</MenuItem>
              <MenuItem value="or-IN">Odia (future-ready)</MenuItem>
            </TextField>
            <Button
              variant={recording ? 'contained' : 'outlined'}
              color={recording ? 'error' : 'primary'}
              startIcon={recording ? <StopOutlined /> : <MicNoneOutlined />}
              onClick={recording ? stopRecording : startRecording}
              fullWidth
            >
              {recording ? 'Stop recording…' : 'Start speaking'}
            </Button>
          </Stack>

          <TextField
            label="Transcript (editable before parsing)"
            placeholder='Try: "I ate two rotis and dal", "I drank 500 ml water", "My weight is 74.2 kg"'
            multiline
            rows={2}
            fullWidth
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
          />

          {!draft && (
            <Button
              variant="contained"
              disabled={transcript.trim().length < 2 || parseMutation.isPending || !user?.consents.aiProcessing}
              onClick={() => parseMutation.mutate()}
            >
              {parseMutation.isPending ? <CircularProgress size={20} color="inherit" /> : 'Parse voice log'}
            </Button>
          )}

          {draft && (
            <Box
              sx={{
                p: 2,
                borderRadius: 3,
                border: `1px solid ${theme.palette.divider}`,
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 1.5 }}>
                <Chip size="small" color="primary" label={`Intent: ${draft.intent}`} />
                <Chip size="small" variant="outlined" label={`Confidence ${Math.round(draft.confidence * 100)}%`} />
                {draft.isAmbiguous && <Chip size="small" color="warning" label="Needs review" />}
              </Stack>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                {draft.summaryLabel}
              </Typography>
              {draft.ambiguityNote && (
                <Alert severity="warning" sx={{ mb: 1.5 }}>
                  {draft.ambiguityNote}
                </Alert>
              )}

              {draft.intent === 'water' && (
                <TextField
                  label="Water (ml)"
                  type="number"
                  size="small"
                  fullWidth
                  value={editWaterMl}
                  onChange={(e) => setEditWaterMl(e.target.value)}
                />
              )}
              {draft.intent === 'weight' && (
                <TextField
                  label="Weight (kg)"
                  type="number"
                  inputProps={{ step: '0.1' }}
                  size="small"
                  fullWidth
                  value={editWeightKg}
                  onChange={(e) => setEditWeightKg(e.target.value)}
                />
              )}
              {draft.intent === 'food' && (
                <Grid container spacing={1.5}>
                  <Grid item xs={12}>
                    <TextField
                      label="Food item"
                      size="small"
                      fullWidth
                      value={editFoodName}
                      onChange={(e) => setEditFoodName(e.target.value)}
                    />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <TextField
                      select
                      label="Meal"
                      size="small"
                      fullWidth
                      value={editFoodMeal}
                      onChange={(e) => setEditFoodMeal(e.target.value as MealType)}
                    >
                      <MenuItem value="breakfast">Breakfast</MenuItem>
                      <MenuItem value="lunch">Lunch</MenuItem>
                      <MenuItem value="dinner">Dinner</MenuItem>
                      <MenuItem value="snack">Snack</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid item xs={6} sm={4}>
                    <TextField
                      label="Est. kcal"
                      type="number"
                      size="small"
                      fullWidth
                      value={editFoodCal}
                      onChange={(e) => setEditFoodCal(e.target.value)}
                    />
                  </Grid>
                  <Grid item xs={6} sm={4}>
                    <TextField
                      label="Protein (g)"
                      type="number"
                      size="small"
                      fullWidth
                      value={editFoodPro}
                      onChange={(e) => setEditFoodPro(e.target.value)}
                    />
                  </Grid>
                </Grid>
              )}
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={handleClose}>Cancel</Button>
        {draft && (
          <Button
            variant="contained"
            startIcon={<CheckCircleOutlineOutlined fontSize="small" />}
            disabled={confirmMutation.isPending}
            onClick={() => confirmMutation.mutate()}
          >
            Confirm & Save
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
