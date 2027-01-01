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
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  healthProfileSchema,
  type ApiSuccessResponse,
  type CuisinePreference,
  type HealthCalculationResult,
  type HealthGoal,
  type HealthProfileDto,
  type HealthProfileInput,
} from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

const GOAL_OPTIONS: { value: HealthGoal; label: string }[] = [
  { value: 'weight_loss', label: 'Weight loss' },
  { value: 'muscle_gain', label: 'Muscle gain' },
  { value: 'maintain_weight', label: 'Maintain weight' },
  { value: 'balanced_nutrition', label: 'Balanced nutrition' },
  { value: 'improve_fitness', label: 'Improve fitness' },
  { value: 'better_sleep', label: 'Better sleep' },
  { value: 'weight_gain', label: 'Healthy weight gain' },
];

const CUISINE_OPTIONS: { value: CuisinePreference; label: string }[] = [
  { value: 'odisha', label: 'Odisha' },
  { value: 'north_indian', label: 'North Indian' },
  { value: 'south_indian', label: 'South Indian' },
  { value: 'east_indian', label: 'East Indian' },
  { value: 'west_indian', label: 'West Indian' },
  { value: 'continental', label: 'Continental' },
  { value: 'mediterranean', label: 'Mediterranean' },
  { value: 'asian', label: 'Asian' },
];

export function HealthProfilePage() {
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const queryClient = useQueryClient();
  const [allergiesText, setAllergiesText] = useState('');
  const [considerationsText, setConsiderationsText] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ['health-profile'],
    queryFn: async () => {
      const res = await apiClient.get<ApiSuccessResponse<HealthProfileDto | null>>(
        '/api/v1/health/profile',
      );
      return res.data.data;
    },
  });

  const calcQuery = useQuery({
    queryKey: ['health-calculations'],
    queryFn: async () =>
      (
        await apiClient.get<ApiSuccessResponse<HealthCalculationResult | null>>(
          '/api/v1/health/calculations',
        )
      ).data.data,
  });

  const {
    control,
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<HealthProfileInput>({
    resolver: zodResolver(healthProfileSchema),
    defaultValues: {
      name: user?.name ?? '',
      dateOfBirth: '1995-01-01',
      biologicalSex: 'male',
      heightCm: 170,
      currentWeightKg: 75,
      targetWeightKg: 68,
      dietaryPreference: 'vegetarian',
      foodAllergies: [],
      activityLevel: 'lightly_active',
      workoutSchedule: { daysPerWeek: 4, preferredTime: 'morning', sessionMinutes: 45 },
      preferredCuisines: ['odisha'],
      dailyRoutine: '',
      sleepSchedule: { bedtimeLocal: '23:00', wakeTimeLocal: '07:00', targetHours: 7.5 },
      healthConsiderations: [],
      goals: ['weight_loss'],
      timezone: 'Asia/Kolkata',
      units: 'metric',
    },
  });

  useEffect(() => {
    const p = profileQuery.data;
    if (p) {
      reset({
        name: p.name,
        dateOfBirth: p.dateOfBirth,
        biologicalSex: p.biologicalSex,
        heightCm: p.heightCm,
        currentWeightKg: p.currentWeightKg,
        targetWeightKg: p.targetWeightKg,
        dietaryPreference: p.dietaryPreference,
        foodAllergies: p.foodAllergies,
        activityLevel: p.activityLevel,
        workoutSchedule: p.workoutSchedule,
        preferredCuisines: p.preferredCuisines,
        dailyRoutine: p.dailyRoutine ?? '',
        sleepSchedule: p.sleepSchedule,
        healthConsiderations: p.healthConsiderations,
        goals: p.goals,
        pregnancyOrNursing: p.pregnancyOrNursing,
        timezone: p.timezone,
        units: p.units,
      });
      setAllergiesText(p.foodAllergies.join(', '));
      setConsiderationsText(p.healthConsiderations.join(', '));
    }
  }, [profileQuery.data, reset]);

  const mutation = useMutation({
    mutationFn: async (values: HealthProfileInput) => {
      const res = await apiClient.put<ApiSuccessResponse<HealthProfileDto>>(
        '/api/v1/health/profile',
        values,
      );
      return res.data.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['health-profile'], data);
      queryClient.invalidateQueries({ queryKey: ['health-calculations'] });
      queryClient.invalidateQueries({ queryKey: ['weight-summary'] });
      setSaveError(null);
      showToast('Health profile saved & metrics recalculated', 'success');
    },
    onError: (err) => {
      setSaveError(getApiErrorMessage(err, 'Could not save profile'));
    },
  });

  const goals = watch('goals');
  const cuisines = watch('preferredCuisines');

  const onSubmit = (values: HealthProfileInput) => {
    mutation.mutate({
      ...values,
      foodAllergies: allergiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      healthConsiderations: considerationsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
  };

  if (profileQuery.isLoading) {
    return (
      <Box>
        <PageHeader title="Health Profile" />
        <Skeleton variant="rounded" height={420} />
      </Box>
    );
  }

  return (
    <Box>
      <PageHeader
        title="Health Profile"
        subtitle="Manage your body metrics, goals, dietary preferences, Odisha/Indian cuisine tastes, allergies, and daily schedule."
      />

      {calcQuery.data && (
        <Card sx={{ mb: 3 }}>
          <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1}
              sx={{ mb: 2 }}
            >
              <Typography variant="h6">Deterministic Health Calculations</Typography>
              <Chip
                size="small"
                variant="outlined"
                color="primary"
                label={`Engine ${calcQuery.data.version}`}
              />
            </Stack>
            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid item xs={6} sm={3}>
                <Typography variant="caption" color="text.secondary">
                  BMI ({calcQuery.data.bmi.label})
                </Typography>
                <Typography variant="h5" className="tabular-nums">
                  {calcQuery.data.bmi.value}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Ref: {calcQuery.data.bmi.healthyRangeMinKg}–{calcQuery.data.bmi.healthyRangeMaxKg} kg
                </Typography>
              </Grid>
              <Grid item xs={6} sm={3}>
                <Typography variant="caption" color="text.secondary">
                  BMR (Mifflin-St Jeor)
                </Typography>
                <Typography variant="h5" className="tabular-nums">
                  {calcQuery.data.bmr.valueKcal} kcal
                </Typography>
              </Grid>
              <Grid item xs={6} sm={3}>
                <Typography variant="caption" color="text.secondary">
                  TDEE (×{calcQuery.data.tdee.activityMultiplier})
                </Typography>
                <Typography variant="h5" className="tabular-nums">
                  {calcQuery.data.tdee.valueKcal} kcal
                </Typography>
              </Grid>
              <Grid item xs={6} sm={3}>
                <Typography variant="caption" color="text.secondary">
                  Target Calories
                </Typography>
                <Typography variant="h5" color="primary.main" className="tabular-nums">
                  {calcQuery.data.calories.targetKcal} kcal
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  P {calcQuery.data.macros.proteinG}g · C {calcQuery.data.macros.carbsG}g · F {calcQuery.data.macros.fatG}g
                </Typography>
              </Grid>
            </Grid>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.5 }}>
              <strong>BMI Limitation:</strong> {calcQuery.data.bmi.limitations}
            </Typography>
            <Stack spacing={1}>
              {calcQuery.data.safetyFlags.map((flag) => (
                <Alert
                  key={flag.code}
                  severity={
                    flag.severity === 'caution'
                      ? 'error'
                      : flag.severity === 'warning'
                        ? 'warning'
                        : 'info'
                  }
                >
                  {flag.message}
                </Alert>
              ))}
            </Stack>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
          <Box component="form" onSubmit={handleSubmit(onSubmit)}>
            <Stack spacing={3}>
              {saveError && <Alert severity="error">{saveError}</Alert>}
              <Grid container spacing={2.5}>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Full name"
                    fullWidth
                    error={Boolean(errors.name)}
                    helperText={errors.name?.message}
                    {...register('name')}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Date of birth"
                    type="date"
                    InputLabelProps={{ shrink: true }}
                    fullWidth
                    error={Boolean(errors.dateOfBirth)}
                    helperText={errors.dateOfBirth?.message}
                    {...register('dateOfBirth')}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <TextField
                    label="Height (cm)"
                    type="number"
                    fullWidth
                    {...register('heightCm', { valueAsNumber: true })}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <TextField
                    label="Current weight (kg)"
                    type="number"
                    inputProps={{ step: '0.1' }}
                    fullWidth
                    {...register('currentWeightKg', { valueAsNumber: true })}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <TextField
                    label="Target weight (kg)"
                    type="number"
                    inputProps={{ step: '0.1' }}
                    fullWidth
                    {...register('targetWeightKg', { valueAsNumber: true })}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <Controller
                    name="biologicalSex"
                    control={control}
                    render={({ field }) => (
                      <TextField select label="Biological sex" fullWidth {...field}>
                        <MenuItem value="male">Male</MenuItem>
                        <MenuItem value="female">Female</MenuItem>
                        <MenuItem value="prefer_not_to_say">Prefer not to say</MenuItem>
                      </TextField>
                    )}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <Controller
                    name="dietaryPreference"
                    control={control}
                    render={({ field }) => (
                      <TextField select label="Dietary preference" fullWidth {...field}>
                        <MenuItem value="vegetarian">Vegetarian</MenuItem>
                        <MenuItem value="vegan">Vegan</MenuItem>
                        <MenuItem value="eggetarian">Eggetarian</MenuItem>
                        <MenuItem value="non_vegetarian">Non-vegetarian</MenuItem>
                      </TextField>
                    )}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <Controller
                    name="activityLevel"
                    control={control}
                    render={({ field }) => (
                      <TextField select label="Activity level" fullWidth {...field}>
                        <MenuItem value="sedentary">Sedentary</MenuItem>
                        <MenuItem value="lightly_active">Lightly active</MenuItem>
                        <MenuItem value="moderately_active">Moderately active</MenuItem>
                        <MenuItem value="very_active">Very active</MenuItem>
                        <MenuItem value="extremely_active">Extremely active</MenuItem>
                      </TextField>
                    )}
                  />
                </Grid>
                <Grid item xs={12}>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Goals
                  </Typography>
                  <Stack direction="row" flexWrap="wrap" gap={1}>
                    {GOAL_OPTIONS.map((opt) => {
                      const active = goals.includes(opt.value);
                      return (
                        <Chip
                          key={opt.value}
                          label={opt.label}
                          color={active ? 'primary' : 'default'}
                          variant={active ? 'filled' : 'outlined'}
                          onClick={() => {
                            const next = active
                              ? goals.filter((g) => g !== opt.value)
                              : [...goals, opt.value].slice(0, 5);
                            if (next.length > 0) setValue('goals', next);
                          }}
                        />
                      );
                    })}
                  </Stack>
                </Grid>
                <Grid item xs={12}>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Preferred cuisines
                  </Typography>
                  <Stack direction="row" flexWrap="wrap" gap={1}>
                    {CUISINE_OPTIONS.map((opt) => {
                      const active = cuisines.includes(opt.value);
                      return (
                        <Chip
                          key={opt.value}
                          label={opt.label}
                          color={active ? 'secondary' : 'default'}
                          variant={active ? 'filled' : 'outlined'}
                          onClick={() => {
                            const next = active
                              ? cuisines.filter((c) => c !== opt.value)
                              : [...cuisines, opt.value];
                            setValue('preferredCuisines', next);
                          }}
                        />
                      );
                    })}
                  </Stack>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Food allergies (comma separated)"
                    fullWidth
                    value={allergiesText}
                    onChange={(e) => setAllergiesText(e.target.value)}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Health considerations (comma separated)"
                    fullWidth
                    value={considerationsText}
                    onChange={(e) => setConsiderationsText(e.target.value)}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    label="Daily routine"
                    multiline
                    rows={2}
                    fullWidth
                    {...register('dailyRoutine')}
                  />
                </Grid>
              </Grid>

              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button type="submit" variant="contained" size="large" disabled={mutation.isPending}>
                  {mutation.isPending ? <CircularProgress size={22} color="inherit" /> : 'Save profile'}
                </Button>
              </Box>
            </Stack>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
