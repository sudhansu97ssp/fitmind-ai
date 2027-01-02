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
  Tab,
  Tabs,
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
import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import type {
  ApiSuccessResponse,
  BudgetLevel,
  CuisinePreference,
  DietDurationDays,
  MealPlanDto,
  PlannedVsActualDto,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

const DURATION_CHOICES: Array<{ value: DietDurationDays; label: string }> = [
  { value: 1, label: '1 Day (Daily)' },
  { value: 7, label: '7 Days (1 Week)' },
  { value: 15, label: '15 Days (2 Weeks)' },
  { value: 30, label: '30 Days (1 Month)' },
  { value: 60, label: '60 Days (2 Months)' },
  { value: 90, label: '90 Days (3 Months)' },
];

export function DietPlannerPage() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const [durationDays, setDurationDays] = useState<DietDurationDays>(7);
  const [cuisine, setCuisine] = useState<CuisinePreference>('odisha');
  const [budgetLevel, setBudgetLevel] = useState<BudgetLevel>('moderate');
  const [highProteinFocus, setHighProteinFocus] = useState(true);
  const [ingredientsText, setIngredientsText] = useState('');
  const [genError, setGenError] = useState<string | null>(null);
  const [selectedWeek, setSelectedWeek] = useState(1);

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
          type: durationDays === 1 ? 'daily' : 'weekly',
          durationDays,
          cuisines: [cuisine],
          budgetLevel,
          highProteinFocus,
          availableIngredients: ingredientsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        })
      ).data.data,
    onSuccess: (plan) => {
      setGenError(null);
      setSelectedWeek(1);
      queryClient.invalidateQueries({ queryKey: ['diet-plans'] });
      queryClient.invalidateQueries({ queryKey: ['diet-compare'] });
      showToast(`${plan.planHorizonLabel} meal plan generated!`, 'success');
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
      showToast('Meal swapped!', 'success');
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

  useEffect(() => {
    setSelectedWeek(1);
  }, [activePlan?.id]);

  const totalWeeks = useMemo(
    () => (activePlan ? Math.max(1, Math.ceil(activePlan.days.length / 7)) : 1),
    [activePlan],
  );

  const visibleDays = useMemo(() => {
    if (!activePlan) return [];
    const startIdx = (selectedWeek - 1) * 7;
    return activePlan.days.slice(startIdx, startIdx + 7);
  }, [activePlan, selectedWeek]);

  return (
    <Box>
      <PageHeader
        title="AI Diet Planner"
        subtitle="Personalized meal plans from 1 day up to 3 months (90 days), grounded in your profile, allergies, cuisine, and daily calorie targets."
        badge={
          <Chip
            size="small"
            color={statusQuery.data?.configured ? 'primary' : 'warning'}
            variant="outlined"
            label={statusQuery.data?.configured ? 'AI Ready' : 'Setup Required'}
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
          AI processing consent is turned off. Enable it in <strong>Settings → AI &amp; Privacy Consents</strong> before generating plans.
        </Alert>
      )}

      {/* Generator Card */}
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2.25, sm: 3 } }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Generate Personalized Plan
          </Typography>
          {genError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {genError}
            </Alert>
          )}
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} sm={6} md={3}>
              <TextField
                select
                label="Plan duration"
                fullWidth
                size="small"
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value) as DietDurationDays)}
              >
                {DURATION_CHOICES.map((opt) => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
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
            <Grid item xs={12} sm={6} md={3}>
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
            <Grid item xs={12} sm={6} md={3}>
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
            <Grid item xs={12} md={9}>
              <TextField
                label="Available ingredients (optional, comma separated)"
                placeholder="e.g. moong dal, paneer, spinach, rice, curd"
                fullWidth
                size="small"
                value={ingredientsText}
                onChange={(e) => setIngredientsText(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} md={3}>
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
                sx={{ height: 40 }}
              >
                {generateMutation.isPending ? 'Generating…' : 'Generate plan'}
              </Button>
            </Grid>
          </Grid>
          {durationDays > 7 && (
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>
              Multi-week plans ({durationDays} days) create a varied 7-day master cycle and rotate it cleanly across weeks so grocery prep stays practical and every meal can still be swapped individually.
            </Typography>
          )}
        </CardContent>
      </Card>

      {/* Planned vs Actual */}
      {activePlan && compareQuery.data && (
        <Card sx={{ mb: 3 }}>
          <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1.5}
            >
              <Box>
                <Typography variant="subtitle2">Planned vs. Actual Today</Typography>
                <Typography variant="body2" color="text.secondary" className="tabular-nums">
                  Calories: <strong>{compareQuery.data.actualCalories}</strong> / {compareQuery.data.plannedCalories} kcal ·
                  Protein: <strong>{compareQuery.data.actualProteinG}g</strong> / {compareQuery.data.plannedProteinG}g
                </Typography>
              </Box>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Chip size="small" color="primary" label={activePlan.planHorizonLabel || `${activePlan.days.length} Days`} />
                <Chip size="small" variant="outlined" label={`${activePlan.dietaryPreference.replace('_', ' ')}`} />
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      )}

      {/* Active Plan */}
      {activePlan ? (
        <Card>
          <CardContent sx={{ p: { xs: 2.25, sm: 3 } }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'flex-start' }}
              spacing={1.5}
              sx={{ mb: 2 }}
            >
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

            {totalWeeks > 1 && (
              <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2.5 }}>
                <Tabs
                  value={selectedWeek}
                  onChange={(_, v) => setSelectedWeek(v as number)}
                  variant="scrollable"
                  scrollButtons="auto"
                >
                  {Array.from({ length: totalWeeks }, (_, idx) => {
                    const wk = idx + 1;
                    const startD = idx * 7 + 1;
                    const endD = Math.min(activePlan.days.length, wk * 7);
                    return <Tab key={wk} value={wk} label={`Week ${wk} (D${startD}–D${endD})`} />;
                  })}
                </Tabs>
              </Box>
            )}

            <Stack spacing={3}>
              {visibleDays.map((day) => (
                <Box key={day.dayNumber}>
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{ mb: 1.5 }}
                  >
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
                          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                            <Box sx={{ minWidth: 0 }}>
                              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 0.5 }}>
                                <Chip size="small" label={meal.mealType} color="primary" />
                                <Chip size="small" variant="outlined" label="Estimated" />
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
            </Stack>

            {activePlan.groceryList.length > 0 && (
              <>
                <Divider sx={{ my: 3 }} />
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                  <ShoppingCartOutlined color="primary" fontSize="small" />
                  <Typography variant="h6">Weekly Grocery List</Typography>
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
      ) : (
        <Alert severity="info">
          No meal plans saved yet. Enable AI consent and choose a duration (1 day up to 3 months) to generate your first personalized meal plan.
        </Alert>
      )}
    </Box>
  );
}
