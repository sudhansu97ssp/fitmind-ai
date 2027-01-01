import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import {
  CheckCircleOutlineOutlined,
  DeleteOutlineOutlined,
  PhotoCameraOutlined,
} from '@mui/icons-material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { ApiSuccessResponse, FoodRecognitionJobDto, MealType } from '@fitmind/shared';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

interface EditableDetected {
  name: string;
  servingLabel: string;
  servings: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  confidence: number;
  matchedCatalogName?: string;
}

export function FoodPhotoCard() {
  const theme = useTheme();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const queryClient = useQueryClient();

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [job, setJob] = useState<FoodRecognitionJobDto | null>(null);
  const [items, setItems] = useState<EditableDetected[]>([]);
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [error, setError] = useState<string | null>(null);

  const clearPhoto = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setJob(null);
    setItems([]);
    setError(null);
  };

  const analyzeMutation = useMutation({
    mutationFn: async (selectedFile: File) => {
      const form = new FormData();
      form.append('image', selectedFile);
      return (
        await apiClient.post<ApiSuccessResponse<FoodRecognitionJobDto>>(
          '/api/v1/food-recognition/analyze',
          form,
          { headers: { 'Content-Type': 'multipart/form-data' } },
        )
      ).data.data;
    },
    onSuccess: (res) => {
      setError(null);
      setJob(res);
      setItems(
        res.items.map((i) => ({
          name: i.name,
          servingLabel: i.portionEstimate,
          servings: 1,
          calories: i.estimatedCalories,
          proteinG: i.proteinG,
          carbsG: i.carbsG,
          fatG: i.fatG,
          fiberG: i.fiberG,
          confidence: i.confidence,
          matchedCatalogName: i.matchedCatalogName,
        })),
      );
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!job) throw new Error('No job');
      return apiClient.post(`/api/v1/food-recognition/jobs/${job.id}/confirm`, {
        mealType,
        items: items.map((i) => ({
          name: i.name,
          servings: i.servings,
          servingLabel: i.servingLabel,
          calories: i.calories,
          proteinG: i.proteinG,
          carbsG: i.carbsG,
          fatG: i.fatG,
          fiberG: i.fiberG,
        })),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['food-daily'] });
      showToast('Recognized meal items saved to Food Log!', 'success');
      clearPhoto();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  return (
    <Card sx={{ mb: 3 }}>
      <CardContent sx={{ p: { xs: 2.25, sm: 3 } }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1.5} sx={{ mb: 2 }}>
          <Box>
            <Typography variant="h6">AI Food Photo Recognition</Typography>
            <Typography variant="caption" color="text.secondary">
              Snap or upload an Indian/Odisha meal photo. Image is processed in memory and never retained without storage consent.
            </Typography>
          </Box>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              clearPhoto();
              setFile(f);
              setPreviewUrl(URL.createObjectURL(f));
            }}
          />
          <Stack direction="row" spacing={1}>
            {previewUrl && (
              <Button size="small" color="error" variant="outlined" startIcon={<DeleteOutlineOutlined fontSize="small" />} onClick={clearPhoto}>
                Clear
              </Button>
            )}
            <Button
              size="small"
              variant="outlined"
              startIcon={<PhotoCameraOutlined fontSize="small" />}
              disabled={!user?.consents.aiProcessing}
              onClick={() => inputRef.current?.click()}
            >
              {previewUrl ? 'Replace photo' : 'Take / Upload photo'}
            </Button>
          </Stack>
        </Stack>

        {!user?.consents.aiProcessing && (
          <Alert severity="warning">Enable AI processing consent in Settings to analyze food photos.</Alert>
        )}
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        {previewUrl && !job && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
            <Box
              component="img"
              src={previewUrl}
              alt="Meal preview"
              sx={{
                width: { xs: '100%', sm: 180 },
                height: 140,
                objectFit: 'cover',
                borderRadius: 2.5,
                border: `1px solid ${theme.palette.divider}`,
              }}
            />
            <Stack spacing={1.5}>
              <Typography variant="body2" color="text.secondary">
                Ready to identify dishes and estimate approximate portions via Gemini Vision.
              </Typography>
              <Button
                variant="contained"
                disabled={!file || analyzeMutation.isPending}
                onClick={() => file && analyzeMutation.mutate(file)}
              >
                {analyzeMutation.isPending ? <CircularProgress size={20} color="inherit" /> : 'Analyze meal photo'}
              </Button>
            </Stack>
          </Stack>
        )}

        {job && (
          <Stack spacing={2}>
            <Alert severity="info">
              <strong>{job.dishSummary}</strong> — {job.portionUncertaintyNote}
            </Alert>
            <TextField
              select
              label="Save to meal"
              size="small"
              sx={{ maxWidth: 200 }}
              value={mealType}
              onChange={(e) => setMealType(e.target.value as MealType)}
            >
              <MenuItem value="breakfast">Breakfast</MenuItem>
              <MenuItem value="lunch">Lunch</MenuItem>
              <MenuItem value="dinner">Dinner</MenuItem>
              <MenuItem value="snack">Snack</MenuItem>
            </TextField>

            {items.map((item, idx) => (
              <Box
                key={idx}
                sx={{ p: 2, borderRadius: 2.5, border: `1px solid ${theme.palette.divider}` }}
              >
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 1.5 }}>
                  <Chip size="small" label={`AI Est. · ${Math.round(item.confidence * 100)}% conf.`} color="secondary" variant="outlined" />
                  {item.matchedCatalogName && (
                    <Chip size="small" label={`Catalog match: ${item.matchedCatalogName}`} variant="outlined" />
                  )}
                </Stack>
                <Grid container spacing={1.5}>
                  <Grid item xs={12} sm={4}>
                    <TextField
                      label="Dish"
                      size="small"
                      fullWidth
                      value={item.name}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((p, pi) => (pi === idx ? { ...p, name: e.target.value } : p)),
                        )
                      }
                    />
                  </Grid>
                  <Grid item xs={6} sm={2}>
                    <TextField
                      label="Servings"
                      type="number"
                      size="small"
                      inputProps={{ step: '0.25', min: '0.1' }}
                      fullWidth
                      value={item.servings}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((p, pi) =>
                            pi === idx ? { ...p, servings: Number(e.target.value) || 1 } : p,
                          ),
                        )
                      }
                    />
                  </Grid>
                  <Grid item xs={6} sm={2}>
                    <TextField
                      label="kcal"
                      type="number"
                      size="small"
                      fullWidth
                      value={item.calories}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((p, pi) =>
                            pi === idx ? { ...p, calories: Number(e.target.value) || 0 } : p,
                          ),
                        )
                      }
                    />
                  </Grid>
                  <Grid item xs={4} sm={1.3}>
                    <TextField
                      label="P (g)"
                      type="number"
                      size="small"
                      fullWidth
                      value={item.proteinG}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((p, pi) =>
                            pi === idx ? { ...p, proteinG: Number(e.target.value) || 0 } : p,
                          ),
                        )
                      }
                    />
                  </Grid>
                  <Grid item xs={4} sm={1.3}>
                    <TextField
                      label="C (g)"
                      type="number"
                      size="small"
                      fullWidth
                      value={item.carbsG}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((p, pi) =>
                            pi === idx ? { ...p, carbsG: Number(e.target.value) || 0 } : p,
                          ),
                        )
                      }
                    />
                  </Grid>
                  <Grid item xs={4} sm={1.4}>
                    <TextField
                      label="F (g)"
                      type="number"
                      size="small"
                      fullWidth
                      value={item.fatG}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((p, pi) =>
                            pi === idx ? { ...p, fatG: Number(e.target.value) || 0 } : p,
                          ),
                        )
                      }
                    />
                  </Grid>
                </Grid>
              </Box>
            ))}

            <Button
              variant="contained"
              startIcon={<CheckCircleOutlineOutlined fontSize="small" />}
              disabled={confirmMutation.isPending}
              onClick={() => confirmMutation.mutate()}
              sx={{ alignSelf: { sm: 'flex-start' } }}
            >
              Confirm & Save to Food Log
            </Button>
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
