import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  AddOutlined,
  AutoAwesomeOutlined,
  DeleteOutlineOutlined,
  FastfoodOutlined,
  RemoveOutlined,
  ShoppingCartOutlined,
  SpaOutlined,
} from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  ApiSuccessResponse,
  MealType,
  PantryItemDto,
  RecoveryAssessmentDto,
  RestaurantMealDto,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useUiStore } from '../../stores/ui.store';

// ---------------------------------------------------------------------------
// FEATURE 05 — Smart Pantry
// ---------------------------------------------------------------------------

export function PantryPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('500');
  const [unit, setUnit] = useState('g');
  const [category, setCategory] = useState('Staples');
  const [lowStockThreshold, setLowStockThreshold] = useState('200');
  const [expiryDate, setExpiryDate] = useState('');

  const listQuery = useQuery({
    queryKey: ['pantry'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<PantryItemDto[]>>('/api/v1/pantry')).data.data,
  });

  const addMut = useMutation({
    mutationFn: async () =>
      apiClient.post('/api/v1/pantry', {
        name: name.trim(),
        quantity: Number(quantity),
        unit,
        category,
        lowStockThreshold: Number(lowStockThreshold),
        ...(expiryDate ? { expiryDate } : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pantry'] });
      setName('');
      setExpiryDate('');
      showToast('Added to Smart Pantry', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const adjustMut = useMutation({
    mutationFn: async ({ id, delta, reason }: { id: string; delta: number; reason: 'purchase' | 'consumed' }) =>
      apiClient.patch(`/api/v1/pantry/${id}/adjust`, { delta, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pantry'] }),
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/pantry/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pantry'] });
      showToast('Removed pantry item', 'info');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const syncGroceryMut = useMutation({
    mutationFn: async () =>
      (await apiClient.post<ApiSuccessResponse<{ added: number }>>('/api/v1/pantry/sync-grocery')).data.data,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['grocery'] });
      showToast(
        res.added > 0 ? `Added ${res.added} low-stock item(s) to Grocery Planner` : 'No low-stock items to sync',
        res.added > 0 ? 'success' : 'info',
      );
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const suggestMut = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<
          ApiSuccessResponse<{
            suggestions: { title: string; usesIngredients: string[]; prepNote: string; substitutions: string[] }[];
          }>
        >('/api/v1/pantry/suggest-meals')
      ).data.data,
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const items = listQuery.data ?? [];
  const lowCount = items.filter((i) => i.isLowStock).length;
  const expCount = items.filter((i) => i.isExpiringSoon || i.isExpired).length;

  return (
    <Box>
      <PageHeader
        title="Smart Pantry"
        subtitle="Track household ingredients, low-stock thresholds, and expiry dates. Sync restocks directly to your Grocery Planner."
        badge={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {lowCount > 0 && <Chip size="small" color="warning" label={`${lowCount} low stock`} />}
            {expCount > 0 && <Chip size="small" color="error" variant="outlined" label={`${expCount} expiring/expired`} />}
          </Stack>
        }
        action={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button
              size="small"
              variant="outlined"
              startIcon={<ShoppingCartOutlined fontSize="small" />}
              disabled={syncGroceryMut.isPending}
              onClick={() => syncGroceryMut.mutate()}
            >
              Sync low stock
            </Button>
            <Button
              size="small"
              variant="contained"
              startIcon={<AutoAwesomeOutlined fontSize="small" />}
              disabled={suggestMut.isPending}
              onClick={() => suggestMut.mutate()}
            >
              {suggestMut.isPending ? <CircularProgress size={16} color="inherit" /> : 'Suggest meals'}
            </Button>
          </Stack>
        }
      />

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
            Add Ingredient
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4}>
              <TextField label="Ingredient" size="small" fullWidth value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Toor Dal" />
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField label="Qty" size="small" type="number" fullWidth value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField label="Unit" size="small" select fullWidth value={unit} onChange={(e) => setUnit(e.target.value)}>
                {['g', 'kg', 'ml', 'L', 'pcs', 'pack'].map((u) => (
                  <MenuItem key={u} value={u}>{u}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField label="Category" size="small" select fullWidth value={category} onChange={(e) => setCategory(e.target.value)}>
                {['Staples', 'Produce', 'Protein', 'Dairy', 'Spices', 'Other'].map((c) => (
                  <MenuItem key={c} value={c}>{c}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={6} sm={2}>
              <TextField label="Low stock at" size="small" type="number" fullWidth value={lowStockThreshold} onChange={(e) => setLowStockThreshold(e.target.value)} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                label="Expiry date (optional)"
                size="small"
                type="date"
                fullWidth
                InputLabelProps={{ shrink: true }}
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <Button
                variant="contained"
                fullWidth
                disabled={!name.trim() || addMut.isPending}
                onClick={() => addMut.mutate()}
                sx={{ height: 40 }}
              >
                Add item
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {suggestMut.data?.suggestions?.length ? (
        <Card sx={{ mb: 3, borderColor: 'primary.main', borderWidth: 1, borderStyle: 'solid' }}>
          <CardContent sx={{ p: 2.5 }}>
            <Typography variant="h6" sx={{ mb: 1.5 }}>AI Meal Ideas From Your Pantry</Typography>
            <Grid container spacing={2}>
              {suggestMut.data.suggestions.map((s, idx) => (
                <Grid item xs={12} md={6} key={idx}>
                  <Box sx={{ p: 1.75, borderRadius: 2, bgcolor: 'action.hover' }}>
                    <Typography variant="subtitle2" fontWeight={700}>{s.title}</Typography>
                    <Typography variant="caption" color="primary.main" display="block" sx={{ mb: 0.5 }}>
                      Uses: {s.usesIngredients.join(', ')}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">{s.prepNote}</Typography>
                    {s.substitutions?.length > 0 && (
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                        Swaps: {s.substitutions.join(' · ')}
                      </Typography>
                    )}
                  </Box>
                </Grid>
              ))}
            </Grid>
          </CardContent>
        </Card>
      ) : null}

      {listQuery.isLoading ? (
        <CircularProgress />
      ) : items.length === 0 ? (
        <Alert severity="info">Your Smart Pantry is empty. Add staples or produce above to track stock and get expiry-aware meal ideas.</Alert>
      ) : (
        <Grid container spacing={2}>
          {items.map((item) => {
            const step = item.unit === 'g' || item.unit === 'ml' ? 100 : 1;
            return (
              <Grid item xs={12} sm={6} md={4} key={item.id}>
                <Card sx={{ height: '100%' }}>
                  <CardContent sx={{ p: 2.25 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 1 }}>
                      <Box>
                        <Typography variant="subtitle1" fontWeight={700}>{item.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{item.category}</Typography>
                      </Box>
                      <IconButton size="small" color="error" aria-label={`Delete ${item.name}`} onClick={() => delMut.mutate(item.id)}>
                        <DeleteOutlineOutlined fontSize="small" />
                      </IconButton>
                    </Stack>

                    <Typography variant="h5" className="tabular-nums" sx={{ mb: 1 }}>
                      {item.quantity} {item.unit}
                    </Typography>

                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
                      {item.isExpired && <Chip size="small" color="error" label="Expired" />}
                      {!item.isExpired && item.isExpiringSoon && <Chip size="small" color="warning" label="Expiring soon" />}
                      {item.isLowStock && <Chip size="small" color="warning" variant="outlined" label="Low stock" />}
                      {item.expiryDate && <Chip size="small" variant="outlined" label={`Exp: ${item.expiryDate}`} />}
                    </Stack>

                    <Stack direction="row" spacing={1}>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<RemoveOutlined fontSize="small" />}
                        onClick={() => adjustMut.mutate({ id: item.id, delta: -step, reason: 'consumed' })}
                      >
                        -{step}
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<AddOutlined fontSize="small" />}
                        onClick={() => adjustMut.mutate({ id: item.id, delta: step, reason: 'purchase' })}
                      >
                        +{step}
                      </Button>
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}
    </Box>
  );
}

// ---------------------------------------------------------------------------
// FEATURE 06 — Restaurant Meal Assistant
// ---------------------------------------------------------------------------

export function RestaurantPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [restaurantName, setRestaurantName] = useState('');
  const [dishName, setDishName] = useState('');
  const [notes, setNotes] = useState('');
  const [mealType, setMealType] = useState<MealType>('lunch');

  const listQuery = useQuery({
    queryKey: ['restaurant-meals'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<RestaurantMealDto[]>>('/api/v1/restaurant-meals')).data.data,
  });

  const analyzeMut = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<ApiSuccessResponse<RestaurantMealDto>>('/api/v1/restaurant-meals/analyze', {
          ...(restaurantName.trim() ? { restaurantName: restaurantName.trim() } : {}),
          dishName: dishName.trim(),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        })
      ).data.data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurant-meals'] });
      setDishName('');
      setNotes('');
      showToast('Restaurant dish estimated (AI approximation)', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const logMut = useMutation({
    mutationFn: async (id: string) =>
      apiClient.post(`/api/v1/restaurant-meals/${id}/log`, { mealType }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurant-meals'] });
      qc.invalidateQueries({ queryKey: ['food-logs'] });
      showToast('Logged confirmed meal to Food Tracker', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/restaurant-meals/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['restaurant-meals'] }),
  });

  const meals = listQuery.data ?? [];

  return (
    <Box>
      <PageHeader
        title="Restaurant Meal Assistant"
        subtitle="Estimate macros for Indian restaurant dishes, discover healthier swaps, and log confirmed meals directly to Food Tracker."
      />

      <Alert severity="info" sx={{ mb: 2.5 }}>
        Restaurant recipes vary significantly in oil, ghee, cream, and serving size. All values are AI-estimated approximations — never exact calories.
      </Alert>

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4}>
              <TextField label="Restaurant (optional)" size="small" fullWidth value={restaurantName} onChange={(e) => setRestaurantName(e.target.value)} placeholder="e.g., Dalma Kitchen" />
            </Grid>
            <Grid item xs={12} sm={5}>
              <TextField label="Dish name" size="small" fullWidth value={dishName} onChange={(e) => setDishName(e.target.value)} placeholder="e.g., Paneer Butter Masala + 2 Butter Naan" />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField label="Log as" size="small" select fullWidth value={mealType} onChange={(e) => setMealType(e.target.value as MealType)}>
                <MenuItem value="breakfast">Breakfast</MenuItem>
                <MenuItem value="lunch">Lunch</MenuItem>
                <MenuItem value="dinner">Dinner</MenuItem>
                <MenuItem value="snack">Snack</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} sm={9}>
              <TextField label="Portion / preparation notes (optional)" size="small" fullWidth value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g., shared half plate, less oil requested" />
            </Grid>
            <Grid item xs={12} sm={3}>
              <Button
                variant="contained"
                fullWidth
                startIcon={analyzeMut.isPending ? <CircularProgress size={16} color="inherit" /> : <FastfoodOutlined fontSize="small" />}
                disabled={dishName.trim().length < 2 || analyzeMut.isPending}
                onClick={() => analyzeMut.mutate()}
                sx={{ height: 40 }}
              >
                Estimate dish
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {listQuery.isLoading ? (
        <CircularProgress />
      ) : meals.length === 0 ? (
        <Alert severity="info">No restaurant dishes analyzed yet. Enter a biryani, dosa, thali, or curry above.</Alert>
      ) : (
        <Grid container spacing={2}>
          {meals.map((m) => (
            <Grid item xs={12} md={6} key={m.id}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 1 }}>
                    <Box>
                      <Typography variant="subtitle1" fontWeight={700}>{m.dishName}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {m.restaurantName || 'Restaurant meal'} · {m.portionEstimate}
                      </Typography>
                    </Box>
                    <IconButton size="small" color="error" onClick={() => delMut.mutate(m.id)}>
                      <DeleteOutlineOutlined fontSize="small" />
                    </IconButton>
                  </Stack>

                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
                    <Chip size="small" color="primary" label={`~${m.estimatedCalories} kcal`} />
                    <Chip size="small" variant="outlined" label={`P: ${m.proteinG}g`} />
                    <Chip size="small" variant="outlined" label={`C: ${m.carbsG}g`} />
                    <Chip size="small" variant="outlined" label={`F: ${m.fatG}g`} />
                  </Stack>

                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                    <strong>Likely ingredients:</strong> {m.likelyIngredients.join(', ')}
                  </Typography>

                  {m.healthierAlternatives.length > 0 && (
                    <Typography variant="caption" color="primary.main" display="block" sx={{ mb: 1.5 }}>
                      <strong>Healthier swaps:</strong> {m.healthierAlternatives.join(' · ')}
                    </Typography>
                  )}

                  {m.loggedFoodId ? (
                    <Chip size="small" color="success" label="Logged to Food Tracker" />
                  ) : (
                    <Button size="small" variant="contained" disabled={logMut.isPending} onClick={() => logMut.mutate(m.id)}>
                      Log to Food Tracker ({mealType})
                    </Button>
                  )}
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
    </Box>
  );
}

// ---------------------------------------------------------------------------
// FEATURE 07 — Recovery Intelligence
// ---------------------------------------------------------------------------

export function RecoveryPage() {
  const qc = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const query = useQuery({
    queryKey: ['recovery'],
    queryFn: async () =>
      (await apiClient.get<ApiSuccessResponse<RecoveryAssessmentDto[]>>('/api/v1/recovery')).data.data,
  });

  const assessMut = useMutation({
    mutationFn: async () => apiClient.post('/api/v1/recovery/assess'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recovery'] });
      showToast('Recovery assessment generated', 'success');
    },
    onError: (err) => showToast(getApiErrorMessage(err), 'error'),
  });

  const latest = query.data?.[0];

  return (
    <Box>
      <PageHeader
        title="Recovery Intelligence"
        subtitle="Combine sleep consistency, training load vs rest days, and self-reported journal fatigue — without unsupported wearable claims."
        action={
          <Button
            variant="contained"
            size="small"
            startIcon={assessMut.isPending ? <CircularProgress size={16} color="inherit" /> : <SpaOutlined fontSize="small" />}
            disabled={assessMut.isPending}
            onClick={() => assessMut.mutate()}
          >
            Run assessment
          </Button>
        }
      />

      {latest ? (
        <Stack spacing={2.5}>
          <Alert severity={latest.trainingBalanceLabel === 'high_load' ? 'warning' : 'success'}>
            <strong>Training Balance ({latest.trainingBalanceLabel.replace('_', ' ')}):</strong> {latest.recommendation}
          </Alert>

          <Grid container spacing={2}>
            <Grid item xs={6} md={3}>
              <Card>
                <CardContent sx={{ p: 2.25 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>7d Sleep Avg</Typography>
                  <Typography variant="h5" className="tabular-nums">
                    {latest.sleepAvgHours7d != null ? `${latest.sleepAvgHours7d} hrs` : '—'}
                  </Typography>
                  <Chip size="small" variant="outlined" label={latest.sleepConsistencyStatus.replace('_', ' ')} sx={{ mt: 0.75 }} />
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={6} md={3}>
              <Card>
                <CardContent sx={{ p: 2.25 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>Workouts (7d)</Typography>
                  <Typography variant="h5" className="tabular-nums">{latest.workoutsLast7d}</Typography>
                  <Typography variant="caption" color="text.secondary">{latest.restDaysLast7d} rest day(s)</Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={6} md={3}>
              <Card>
                <CardContent sx={{ p: 2.25 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>Energy (Journal)</Typography>
                  <Typography variant="h5" className="tabular-nums">
                    {latest.reportedEnergyAvg != null ? `${latest.reportedEnergyAvg}/5` : '—'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">Self-reported</Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={6} md={3}>
              <Card>
                <CardContent sx={{ p: 2.25 }}>
                  <Typography variant="overline" color="text.secondary" fontWeight={700}>Stress / Mood</Typography>
                  <Typography variant="h5" className="tabular-nums">
                    {latest.reportedStressAvg != null ? latest.reportedStressAvg : '—'} / {latest.reportedMoodAvg != null ? latest.reportedMoodAvg : '—'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">Self-reported (1–5)</Typography>
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          <Alert severity="info">{latest.dataDistinctionNote}</Alert>

          <Card>
            <CardContent sx={{ p: 2.5 }}>
              <Typography variant="h6" sx={{ mb: 1.5 }}>Assessment History</Typography>
              <Stack spacing={1}>
                {(query.data ?? []).map((a) => (
                  <Stack
                    key={a.id}
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    sx={{ p: 1.25, borderRadius: 2, bgcolor: 'action.hover' }}
                  >
                    <Typography variant="body2" fontWeight={600}>
                      {a.dateLocal} · {a.trainingBalanceLabel.replace('_', ' ')}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Sleep: {a.sleepAvgHours7d ?? '—'}h · Workouts: {a.workoutsLast7d} · Rest: {a.restDaysLast7d}d
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Stack>
      ) : (
        <Alert severity="info">
          No recovery assessments yet. Click <strong>Run assessment</strong> to analyze your past 7 days of sleep, workouts, and journal check-ins.
        </Alert>
      )}
    </Box>
  );
}
