import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  Grid,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  AutoAwesomeOutlined,
  DeleteOutlineOutlined,
  RefreshOutlined,
  ShoppingCartOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import type {
  ApiSuccessResponse,
  BudgetLevel,
  CuisinePreference,
  MealPlanDto,
  PlannedVsActualDto,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

export function DietPlannerPage() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const [type, setType] = useState<'daily' | 'weekly'>('daily');
  const [cuisine, setCuisine] = useState<CuisinePreference>('odisha');
  const [budgetLevel, setBudgetLevel] = useState<BudgetLevel>('moderate');
  const [highProteinFocus, setHighProteinFocus] = useState(true);
  const [ingredientsText, setIngredientsText] = useState('');
  const [genError, setGenError] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ['diet-ai-status'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<{ configured: boolean }>>('/api/v1/diet/ai-status')).data.data,
  });

  const plansQuery = useQuery({
    queryKey: ['diet-plans'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<MealPlanDto[]>>('/api/v1/diet/plans')).data.data,
  });

  const compareQuery = useQuery({
    queryKey: ['diet-compare'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<PlannedVsActualDto>>('/api/v1/diet/compare')).data.data,
  });

  const generateMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<ApiSuccessResponse<MealPlanDto>>('/api/v1/diet/plans/generate', {
          type,
          cuisines: [cuisine],
          budgetLevel,
          highProteinFocus,
          availableIngredients: ingredientsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        })
      ).data.data,
    onSuccess: () => {
      setGenError(null);
      queryClient.invalidateQueries({ queryKey: ['diet-plans'] });
      queryClient.invalidateQueries({ queryKey: ['diet-compare'] });
      showToast('AI meal plan generated & validated!', 'success');
    },
    onError: (err) => setGenError(getApiErrorMessage(err, 'Unable to generate meal plan')),
  });

  const regenMutation = useMutation({
    mutationFn: async ({ planId, dayNumber, mealIndex }: { planId: string; dayNumber: number; mealIndex: number }) =>
      apiClient.post(`/api/v1/diet/plans/${planId}/regenerate-meal`, {
        dayNumber,
        mealIndex,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['diet-plans'] });
      queryClient.invalidateQueries({ queryKey: ['diet-compare'] });
      showToast('Meal regenerated!', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (planId: string) => apiClient.delete(`/api/v1/diet/plans/${planId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['diet-plans'] });
      queryClient.invalidateQueries({ queryKey: ['diet-compare'] });
      showToast('Plan deleted', 'info');
    },
  });

  const activePlan = plansQuery.data?.[0];

  return (
    <Box>
      <PageHeader
        title="AI Diet Planner"
        subtitle="Personalized daily and weekly Indian/Odisha meal plans powered by Google Gemini, grounded in your real profile and calorie targets."
        badge={
          <Chip
            size="small"
            color={statusQuery.data?.configured ? 'primary' : 'warning'}
            variant="outlined"
            label={statusQuery.data?.configured ? 'Gemini Ready' : 'AI Key Missing'}
          />
        }
      />

      {!user?.consents.aiProcessing && (
        <Alert
          severity="warning"
          sx={{ mb: 2.5 }}
          action={
            <Button component={RouterLink} to="/app/settings" color="inherit" size="small">
              Enable in Settings
            </Button>
          }
        >
          AI processing consent is turned off. Enable it in <strong>Settings → AI & Privacy Consents</strong> before generating plans.
        </Alert>
      )}

      {/* Generator Card */}
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Generate Personalized Plan
          </Typography>
          {genError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {genError}
            </Alert>
          )}
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} sm={3}>
              <TextField
                select
                label="Duration"
                fullWidth
                size="small"
                value={type}
                onChange={(e) => setType(e.target.value as 'daily' | 'weekly')}
              >
                <MenuItem value="daily">Daily (1 day)</MenuItem>
                <MenuItem value="weekly">Weekly (7 days)</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField
                select
                label="Primary cuisine"
                fullWidth
                size="small"
                value={cuisine}
                onChange={(e) => setCuisine(e.target.value as CuisinePreference)}
              >
                <MenuItem value="odisha">Odisha</MenuItem>
                <MenuItem value="north_indian">North Indian</MenuItem>
                <MenuItem value="south_indian">South Indian</MenuItem>
                <MenuItem value="east_indian">East Indian</MenuItem>
                <MenuItem value="mediterranean">Mediterranean</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField
                select
                label="Budget"
                fullWidth
                size="small"
                value={budgetLevel}
                onChange={(e) => setBudgetLevel(e.target.value as BudgetLevel)}
              >
                <MenuItem value="low">Budget-friendly</MenuItem>
                <MenuItem value="moderate">Moderate</MenuItem>
                <MenuItem value="flexible">Flexible</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} sm={3}>
              <FormControlLabel
                control={
                  <Switch
                    checked={highProteinFocus}
                    onChange={(e) => setHighProteinFocus(e.target.checked)}
                  />
                }
                label="High protein"
              />
            </Grid>
            <Grid item xs={12} sm={9}>
              <TextField
                label="Available ingredients (optional, comma separated)"
                placeholder="e.g. moong dal, paneer, spinach, rice, curd"
                fullWidth
                size="small"
                value={ingredientsText}
                onChange={(e) => setIngredientsText(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <Button
                variant="contained"
                fullWidth
                startIcon={
                  generateMutation.isPending ? (
                    <CircularProgress size={16} color="inherit" />
                  ) : (
                    <AutoAwesomeOutlined fontSize="small" />
                  )
                }
                disabled={generateMutation.isPending || !user?.consents.aiProcessing}
                onClick={() => generateMutation.mutate()}
              >
                {generateMutation.isPending ? 'Generating…' : 'Generate plan'}
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Planned vs Actual */}
      {activePlan && compareQuery.data && (
        <Card sx={{ mb: 3 }}>
          <CardContent sx={{ p: 2.5 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={2}>
              <Box>
                <Typography variant="subtitle2">Planned vs. Actual Today</Typography>
                <Typography variant="body2" color="text.secondary" className="tabular-nums">
                  Calories: <strong>{compareQuery.data.actualCalories}</strong> / {compareQuery.data.plannedCalories} kcal ·
                  Protein: <strong>{compareQuery.data.actualProteinG}g</strong> / {compareQuery.data.plannedProteinG}g
                </Typography>
              </Box>
              <Chip
                size="small"
                variant="outlined"
                color="secondary"
                label={`Model: ${activePlan.modelVersion} · ${activePlan.promptVersion}`}
              />
            </Stack>
          </CardContent>
        </Card>
      )}

      {/* Active Plan */}
      {activePlan ? (
        <Stack spacing={3}>
          <Card>
            <CardContent sx={{ p: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 2 }}>
                <Box>
                  <Typography variant="h5">{activePlan.title}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    {activePlan.summary}
                  </Typography>
                </Box>
                <Button
                  color="error"
                  size="small"
                  startIcon={<DeleteOutlineOutlined fontSize="small" />}
                  onClick={() => deleteMutation.mutate(activePlan.id)}
                >
                  Delete
                </Button>
              </Stack>

              <Alert severity="info" sx={{ mb: 2.5 }}>
                {activePlan.nutritionDisclaimer}
              </Alert>

              {activePlan.days.map((day) => (
                <Box key={day.dayNumber} sx={{ mb: 3 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                    <Typography variant="h6">{day.dayLabel}</Typography>
                    <Typography variant="caption" color="text.secondary" className="tabular-nums">
                      ~{day.totalCalories} kcal · ~{day.totalProteinG}g protein
                    </Typography>
                  </Stack>
                  <Grid container spacing={2}>
                    {day.meals.map((meal, idx) => (
                      <Grid item xs={12} md={6} key={meal.id}>
                        <Box
                          sx={{
                            p: 2.25,
                            borderRadius: 3,
                            border: `1px solid ${theme.palette.divider}`,
                            height: '100%',
                          }}
                        >
                          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                            <Box>
                              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 0.5 }}>
                                <Chip size="small" label={meal.mealType} color="primary" />
                                <Chip size="small" variant="outlined" label="AI Estimated" />
                              </Stack>
                              <Typography variant="subtitle1" fontWeight={700}>
                                {meal.name}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                {meal.servingSize}
                              </Typography>
                            </Box>
                            <Button
                              size="small"
                              startIcon={<RefreshOutlined fontSize="small" />}
                              disabled={regenMutation.isPending}
                              onClick={() =>
                                regenMutation.mutate({
                                  planId: activePlan.id,
                                  dayNumber: day.dayNumber,
                                  mealIndex: idx,
                                })
                              }
                            >
                              Swap
                            </Button>
                          </Stack>
                          <Typography variant="body2" className="tabular-nums" sx={{ my: 1, fontWeight: 600 }}>
                            ~{meal.estimatedCalories} kcal · P {meal.proteinG}g · C {meal.carbsG}g · F {meal.fatG}g · Fibre {meal.fiberG}g
                          </Typography>
                          <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.75 }}>
                            <strong>Ingredients:</strong> {meal.ingredients.join(', ')}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" display="block">
                            <strong>Prep:</strong> {meal.preparationInstructions}
                          </Typography>
                          {meal.alternatives.length > 0 && (
                            <Typography variant="caption" color="secondary.main" display="block" sx={{ mt: 0.75 }}>
                              <strong>Alternatives:</strong> {meal.alternatives.join(' · ')}
                            </Typography>
                          )}
                        </Box>
                      </Grid>
                    ))}
                  </Grid>
                </Box>
              ))}

              {activePlan.groceryList.length > 0 && (
                <>
                  <Divider sx={{ my: 2.5 }} />
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                    <ShoppingCartOutlined color="primary" fontSize="small" />
                    <Typography variant="h6">Generated Grocery List</Typography>
                  </Stack>
                  <Stack direction="row" flexWrap="wrap" gap={1}>
                    {activePlan.groceryList.map((g, i) => (
                      <Chip
                        key={`${g.item}-${i}`}
                        label={`${g.item} — ${g.quantity} (${g.category})`}
                        variant="outlined"
                        sx={{ bgcolor: alpha(theme.palette.primary.main, 0.04) }}
                      />
                    ))}
                  </Stack>
                </>
              )}
            </CardContent>
          </Card>
        </Stack>
      ) : (
        <Alert severity="info">
          No meal plans saved yet. Enable AI consent and click <strong>Generate plan</strong> to create your first real Gemini-powered meal plan.
        </Alert>
      )}
    </Box>
  );
}
