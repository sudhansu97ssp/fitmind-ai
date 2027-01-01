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
  DialogTitle,
  Grid,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  AddOutlined,
  DeleteOutlineOutlined,
  FavoriteBorderOutlined,
  FavoriteOutlined,
  SearchOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  ApiSuccessResponse,
  DailyNutritionTotalsDto,
  FoodItemDto,
  FoodRegion,
  HealthCalculationResult,
  MealType,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { FoodPhotoCard } from '../food-recognition/FoodPhotoCard';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

const MEAL_SECTIONS: { key: MealType; label: string }[] = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'dinner', label: 'Dinner' },
  { key: 'snack', label: 'Snacks' },
];

export function FoodTrackerPage() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [query, setQuery] = useState('');
  const [region, setRegion] = useState<'all' | FoodRegion>('all');
  const [selectedFood, setSelectedFood] = useState<FoodItemDto | null>(null);
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [servings, setServings] = useState('1');
  const [customOpen, setCustomOpen] = useState(false);

  const [cName, setCName] = useState('');
  const [cLabel, setCLabel] = useState('1 serving');
  const [cSizeG, setCSizeG] = useState('100');
  const [cCal, setCCal] = useState('200');
  const [cPro, setCPro] = useState('10');
  const [cCarb, setCCarb] = useState('25');
  const [cFat, setCFat] = useState('6');

  const calcQuery = useQuery({
    queryKey: ['health-calculations'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<HealthCalculationResult | null>>('/api/v1/health/calculations')).data.data,
  });

  const dailyQuery = useQuery({
    queryKey: ['food-daily'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<DailyNutritionTotalsDto>>('/api/v1/food/logs')).data.data,
  });

  const searchQuery = useQuery({
    queryKey: ['food-search', query, region],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (region !== 'all') params.set('region', region);
      return (await apiClient.get<ApiSuccessResponse<FoodItemDto[]>>(`/api/v1/food/items/search?${params.toString()}`)).data.data;
    },
  });

  const logMutation = useMutation({
    mutationFn: async (item: FoodItemDto) =>
      apiClient.post('/api/v1/food/logs', {
        foodItemId: item.id,
        name: item.name,
        mealType,
        servings: Math.max(0.1, Number(servings) || 1),
        servingLabel: item.servingLabel,
        calories: item.calories,
        proteinG: item.proteinG,
        carbsG: item.carbsG,
        fatG: item.fatG,
        fiberG: item.fiberG,
        nutritionSource: item.nutritionSource,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['food-daily'] });
      setSelectedFood(null);
      setServings('1');
      showToast('Meal logged & totals updated', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const deleteLogMutation = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/food/logs/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['food-daily'] });
      showToast('Food entry removed', 'info');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const favMutation = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/v1/food/favorites/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['food-search'] }),
  });

  const customMutation = useMutation({
    mutationFn: async () =>
      apiClient.post('/api/v1/food/items/custom', {
        name: cName,
        servingLabel: cLabel,
        servingSizeG: Number(cSizeG),
        calories: Number(cCal),
        proteinG: Number(cPro),
        carbsG: Number(cCarb),
        fatG: Number(cFat),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['food-search'] });
      setCustomOpen(false);
      setCName('');
      showToast('Custom food saved', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const totals = dailyQuery.data?.totals;
  const targetKcal = calcQuery.data?.calories.targetKcal ?? 2000;
  const targetPro = calcQuery.data?.macros.proteinG ?? 100;
  const targetCarb = calcQuery.data?.macros.carbsG ?? 220;
  const targetFat = calcQuery.data?.macros.fatG ?? 65;

  return (
    <Box>
      <PageHeader
        title="Food Tracker"
        subtitle="Log meals from the curated Indian, Odisha, IFCT 2017 & USDA reference catalog or create custom foods."
        action={
          <Button variant="outlined" startIcon={<AddOutlined />} onClick={() => setCustomOpen(true)}>
            Custom food
          </Button>
        }
      />

      {/* AI Food Photo Recognition */}
      <FoodPhotoCard />

      {/* Daily Totals vs Target */}
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: 3 }}>
          <Grid container spacing={2.5}>
            {[
              { label: 'Calories', val: totals?.calories ?? 0, target: targetKcal, unit: 'kcal', color: 'primary' as const },
              { label: 'Protein', val: totals?.proteinG ?? 0, target: targetPro, unit: 'g', color: 'secondary' as const },
              { label: 'Carbs', val: totals?.carbsG ?? 0, target: targetCarb, unit: 'g', color: 'info' as const },
              { label: 'Fats', val: totals?.fatG ?? 0, target: targetFat, unit: 'g', color: 'warning' as const },
            ].map((m) => (
              <Grid item xs={6} md={3} key={m.label}>
                <Typography variant="overline" color="text.secondary" fontWeight={700}>
                  {m.label}
                </Typography>
                <Typography variant="h5" className="tabular-nums">
                  {m.val}
                  <Typography component="span" variant="caption" color="text.secondary">
                    {' '}/ {m.target} {m.unit}
                  </Typography>
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={Math.min(100, Math.round((m.val / Math.max(1, m.target)) * 100))}
                  color={m.color}
                  sx={{ height: 7, borderRadius: 999, mt: 1 }}
                />
              </Grid>
            ))}
          </Grid>
        </CardContent>
      </Card>

      <Grid container spacing={2.5}>
        {/* Left: Search Catalog */}
        <Grid item xs={12} md={6}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Search Food Database
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ mb: 2 }}>
                <TextField
                  placeholder="Search dalma, pakhala, roti, egg…"
                  size="small"
                  fullWidth
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchOutlined fontSize="small" />
                      </InputAdornment>
                    ),
                  }}
                />
                <TextField
                  select
                  size="small"
                  value={region}
                  onChange={(e) => setRegion(e.target.value as 'all' | FoodRegion)}
                  sx={{ minWidth: 130 }}
                >
                  <MenuItem value="all">All regions</MenuItem>
                  <MenuItem value="odisha">Odisha</MenuItem>
                  <MenuItem value="pan_india">Pan-India</MenuItem>
                  <MenuItem value="global">Global</MenuItem>
                </TextField>
              </Stack>

              <Stack spacing={1} sx={{ maxHeight: 440, overflowY: 'auto', pr: 0.5 }}>
                {searchQuery.data?.map((item) => (
                  <Stack
                    key={item.id}
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{
                      p: 1.5,
                      borderRadius: 2.5,
                      border: `1px solid ${theme.palette.divider}`,
                      '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.04) },
                    }}
                  >
                    <Box sx={{ minWidth: 0, pr: 1 }}>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Typography variant="subtitle2" noWrap>
                          {item.name}
                        </Typography>
                        <Chip
                          size="small"
                          label={item.region === 'odisha' ? 'Odisha' : item.nutritionSource}
                          sx={{ height: 18, fontSize: '0.62rem' }}
                        />
                      </Stack>
                      <Typography variant="caption" color="text.secondary" className="tabular-nums">
                        {item.servingLabel} · {item.calories} kcal · P {item.proteinG}g · C {item.carbsG}g · F {item.fatG}g
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={0.25} alignItems="center">
                      <IconButton
                        size="small"
                        onClick={() => favMutation.mutate(item.id)}
                        color={item.isFavorite ? 'error' : 'default'}
                      >
                        {item.isFavorite ? (
                          <FavoriteOutlined fontSize="small" />
                        ) : (
                          <FavoriteBorderOutlined fontSize="small" />
                        )}
                      </IconButton>
                      <Button
                        size="small"
                        variant="contained"
                        onClick={() => {
                          setSelectedFood(item);
                          setServings('1');
                        }}
                      >
                        Log
                      </Button>
                    </Stack>
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Right: Today's Meals */}
        <Grid item xs={12} md={6}>
          <Stack spacing={2}>
            {MEAL_SECTIONS.map((sec) => {
              const items = dailyQuery.data?.logs.filter((l) => l.mealType === sec.key) ?? [];
              const meta = dailyQuery.data?.byMealType[sec.key];
              return (
                <Card key={sec.key}>
                  <CardContent sx={{ p: 2.5 }}>
                    <Stack direction="row" justifyContent="space-between" sx={{ mb: items.length ? 1.25 : 0 }}>
                      <Typography variant="subtitle1" fontWeight={700}>
                        {sec.label}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" className="tabular-nums">
                        {meta?.calories ?? 0} kcal · {meta?.proteinG ?? 0}g P
                      </Typography>
                    </Stack>
                    {items.length ? (
                      <Stack spacing={1}>
                        {items.map((l) => (
                          <Stack
                            key={l.id}
                            direction="row"
                            justifyContent="space-between"
                            alignItems="center"
                            sx={{
                              px: 1.5,
                              py: 0.75,
                              borderRadius: 2,
                              bgcolor: alpha(theme.palette.text.primary, 0.03),
                            }}
                          >
                            <Box>
                              <Typography variant="body2" fontWeight={600}>
                                {l.name}{' '}
                                <Typography component="span" variant="caption" color="text.secondary">
                                  (×{l.servings})
                                </Typography>
                              </Typography>
                              <Typography variant="caption" color="text.secondary" className="tabular-nums">
                                {Math.round(l.calories * l.servings)} kcal · P {(l.proteinG * l.servings).toFixed(1)}g
                              </Typography>
                            </Box>
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => deleteLogMutation.mutate(l.id)}
                            >
                              <DeleteOutlineOutlined fontSize="small" />
                            </IconButton>
                          </Stack>
                        ))}
                      </Stack>
                    ) : (
                      <Typography variant="caption" color="text.secondary">
                        Nothing logged yet.
                      </Typography>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </Stack>
        </Grid>
      </Grid>

      <Alert severity="info" sx={{ mt: 3 }}>
        Food photo recognition (multimodal Gemini) arrives in Milestone 5. System nutrition values are standard reference estimates tagged with their provenance (<code>ifct_2017</code> / <code>usda_fdc</code> / <code>user_custom</code>).
      </Alert>

      {/* Log Selected Food Dialog */}
      <Dialog open={Boolean(selectedFood)} onClose={() => setSelectedFood(null)} fullWidth maxWidth="xs">
        <DialogTitle>Log {selectedFood?.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              select
              label="Meal type"
              fullWidth
              value={mealType}
              onChange={(e) => setMealType(e.target.value as MealType)}
            >
              {MEAL_SECTIONS.map((s) => (
                <MenuItem key={s.key} value={s.key}>
                  {s.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label={`Servings (${selectedFood?.servingLabel})`}
              type="number"
              inputProps={{ step: '0.25', min: '0.1', max: '20' }}
              fullWidth
              value={servings}
              onChange={(e) => setServings(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedFood(null)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!selectedFood || logMutation.isPending}
            onClick={() => selectedFood && logMutation.mutate(selectedFood)}
          >
            Add to log
          </Button>
        </DialogActions>
      </Dialog>

      {/* Custom Food Dialog */}
      <Dialog open={customOpen} onClose={() => setCustomOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Create custom food</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ pt: 1 }}>
            <Grid item xs={12}>
              <TextField label="Food name" fullWidth value={cName} onChange={(e) => setCName(e.target.value)} />
            </Grid>
            <Grid item xs={6}>
              <TextField label="Serving label" fullWidth value={cLabel} onChange={(e) => setCLabel(e.target.value)} />
            </Grid>
            <Grid item xs={6}>
              <TextField label="Serving size (g)" type="number" fullWidth value={cSizeG} onChange={(e) => setCSizeG(e.target.value)} />
            </Grid>
            <Grid item xs={6} sm={3}>
              <TextField label="Calories" type="number" fullWidth value={cCal} onChange={(e) => setCCal(e.target.value)} />
            </Grid>
            <Grid item xs={6} sm={3}>
              <TextField label="Protein (g)" type="number" fullWidth value={cPro} onChange={(e) => setCPro(e.target.value)} />
            </Grid>
            <Grid item xs={6} sm={3}>
              <TextField label="Carbs (g)" type="number" fullWidth value={cCarb} onChange={(e) => setCCarb(e.target.value)} />
            </Grid>
            <Grid item xs={6} sm={3}>
              <TextField label="Fat (g)" type="number" fullWidth value={cFat} onChange={(e) => setCFat(e.target.value)} />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCustomOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={!cName.trim() || customMutation.isPending} onClick={() => customMutation.mutate()}>
            Save food
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
