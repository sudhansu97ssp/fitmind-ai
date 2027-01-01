import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Container,
  FormControlLabel,
  Grid,
  MenuItem,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import {
  onboardingSchema,
  type ApiSuccessResponse,
  type CuisinePreference,
  type HealthGoal,
  type HealthProfileDto,
  type OnboardingInput,
} from '@fitmind/shared';
import { FitMindLogo } from '../../components/FitMindLogo';
import { apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

const STEPS = ['Basics', 'Body & Goals', 'Diet & Cuisine', 'Routine & Sleep', 'Consents'];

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

export function OnboardingPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const showToast = useUiStore((s) => s.showToast);

  const [activeStep, setActiveStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [allergiesText, setAllergiesText] = useState('');
  const [considerationsText, setConsiderationsText] = useState('');

  const {
    control,
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingInput>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      profile: {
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
        preferredCuisines: ['odisha', 'north_indian'],
        dailyRoutine: '',
        sleepSchedule: { bedtimeLocal: '23:00', wakeTimeLocal: '07:00', targetHours: 7.5 },
        healthConsiderations: [],
        goals: ['weight_loss'],
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        units: 'metric',
      },
      consents: {
        aiProcessing: false,
        healthDocs: false,
        photoStorage: false,
        sensitiveHealthFields: false,
        marketing: false,
      },
    },
  });

  const goals = watch('profile.goals');
  const cuisines = watch('profile.preferredCuisines');
  const sensitiveConsent = watch('consents.sensitiveHealthFields');

  const toggleGoal = (goal: HealthGoal) => {
    const exists = goals.includes(goal);
    const next = exists ? goals.filter((g) => g !== goal) : [...goals, goal].slice(0, 5);
    if (next.length > 0) setValue('profile.goals', next);
  };

  const toggleCuisine = (cuisine: CuisinePreference) => {
    const exists = cuisines.includes(cuisine);
    const next = exists ? cuisines.filter((c) => c !== cuisine) : [...cuisines, cuisine];
    setValue('profile.preferredCuisines', next);
  };

  const onSubmit = async (values: OnboardingInput) => {
    setError(null);
    const payload: OnboardingInput = {
      ...values,
      profile: {
        ...values.profile,
        foodAllergies: allergiesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        healthConsiderations: considerationsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
    };
    try {
      await apiClient.post<ApiSuccessResponse<HealthProfileDto>>(
        '/api/v1/health/onboarding',
        payload,
      );
      if (user) {
        setUser({
          ...user,
          name: payload.profile.name,
          onboardingCompleted: true,
          consents: {
            aiProcessing: Boolean(payload.consents?.aiProcessing),
            healthDocs: Boolean(payload.consents?.healthDocs),
            photoStorage: Boolean(payload.consents?.photoStorage),
            sensitiveHealthFields: Boolean(payload.consents?.sensitiveHealthFields),
            marketing: Boolean(payload.consents?.marketing),
          },
        });
      }
      showToast('Profile saved! Welcome to FitMind AI.', 'success');
      navigate('/app');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not complete onboarding'));
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: 5 }}>
      <Container maxWidth="md">
        <Stack spacing={3}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <FitMindLogo size={32} />
            <Button variant="text" onClick={() => navigate('/app')}>
              Skip for now
            </Button>
          </Stack>

          <Box>
            <Typography variant="h4" sx={{ mb: 0.5 }}>
              Personalize your health profile
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Your profile powers deterministic health calculations, tailored diet plans, and safe AI coaching.
            </Typography>
          </Box>

          <Stepper activeStep={activeStep} alternativeLabel>
            {STEPS.map((label) => (
              <Step key={label}>
                <StepLabel>{label}</StepLabel>
              </Step>
            ))}
          </Stepper>

          <Card>
            <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
              <Box component="form" onSubmit={handleSubmit(onSubmit)}>
                {error && (
                  <Alert severity="error" sx={{ mb: 2.5 }}>
                    {error}
                  </Alert>
                )}

                {activeStep === 0 && (
                  <Grid container spacing={2.5}>
                    <Grid item xs={12}>
                      <TextField
                        label="Full name"
                        fullWidth
                        error={Boolean(errors.profile?.name)}
                        helperText={errors.profile?.name?.message}
                        {...register('profile.name')}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Date of birth"
                        type="date"
                        InputLabelProps={{ shrink: true }}
                        fullWidth
                        error={Boolean(errors.profile?.dateOfBirth)}
                        helperText={errors.profile?.dateOfBirth?.message}
                        {...register('profile.dateOfBirth')}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Controller
                        name="profile.biologicalSex"
                        control={control}
                        render={({ field }) => (
                          <TextField select label="Biological sex (for BMR)" fullWidth {...field}>
                            <MenuItem value="male">Male</MenuItem>
                            <MenuItem value="female">Female</MenuItem>
                            <MenuItem value="prefer_not_to_say">Prefer not to say</MenuItem>
                          </TextField>
                        )}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Controller
                        name="profile.units"
                        control={control}
                        render={({ field }) => (
                          <TextField select label="Preferred units" fullWidth {...field}>
                            <MenuItem value="metric">Metric (kg, cm, ml)</MenuItem>
                            <MenuItem value="imperial">Imperial (lb, ft/in, oz)</MenuItem>
                          </TextField>
                        )}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Timezone"
                        fullWidth
                        {...register('profile.timezone')}
                      />
                    </Grid>
                  </Grid>
                )}

                {activeStep === 1 && (
                  <Grid container spacing={2.5}>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Height (cm)"
                        type="number"
                        fullWidth
                        error={Boolean(errors.profile?.heightCm)}
                        helperText={errors.profile?.heightCm?.message}
                        {...register('profile.heightCm', { valueAsNumber: true })}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Current weight (kg)"
                        type="number"
                        inputProps={{ step: '0.1' }}
                        fullWidth
                        error={Boolean(errors.profile?.currentWeightKg)}
                        helperText={errors.profile?.currentWeightKg?.message}
                        {...register('profile.currentWeightKg', { valueAsNumber: true })}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Target weight (kg)"
                        type="number"
                        inputProps={{ step: '0.1' }}
                        fullWidth
                        error={Boolean(errors.profile?.targetWeightKg)}
                        helperText={errors.profile?.targetWeightKg?.message}
                        {...register('profile.targetWeightKg', { valueAsNumber: true })}
                      />
                    </Grid>
                    <Grid item xs={12}>
                      <Controller
                        name="profile.activityLevel"
                        control={control}
                        render={({ field }) => (
                          <TextField select label="Activity level" fullWidth {...field}>
                            <MenuItem value="sedentary">Sedentary (desk job, little exercise)</MenuItem>
                            <MenuItem value="lightly_active">Lightly active (1–3 days/week)</MenuItem>
                            <MenuItem value="moderately_active">Moderately active (3–5 days/week)</MenuItem>
                            <MenuItem value="very_active">Very active (6–7 days/week)</MenuItem>
                            <MenuItem value="extremely_active">Extremely active (physical job/athlete)</MenuItem>
                          </TextField>
                        )}
                      />
                    </Grid>
                    <Grid item xs={12}>
                      <Typography variant="subtitle2" sx={{ mb: 1 }}>
                        Health goals (select 1–5)
                      </Typography>
                      <Stack direction="row" flexWrap="wrap" gap={1}>
                        {GOAL_OPTIONS.map((opt) => {
                          const selected = goals.includes(opt.value);
                          return (
                            <Chip
                              key={opt.value}
                              label={opt.label}
                              color={selected ? 'primary' : 'default'}
                              variant={selected ? 'filled' : 'outlined'}
                              onClick={() => toggleGoal(opt.value)}
                            />
                          );
                        })}
                      </Stack>
                    </Grid>
                  </Grid>
                )}

                {activeStep === 2 && (
                  <Grid container spacing={2.5}>
                    <Grid item xs={12}>
                      <Controller
                        name="profile.dietaryPreference"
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
                    <Grid item xs={12}>
                      <Typography variant="subtitle2" sx={{ mb: 1 }}>
                        Preferred cuisines
                      </Typography>
                      <Stack direction="row" flexWrap="wrap" gap={1}>
                        {CUISINE_OPTIONS.map((opt) => {
                          const selected = cuisines.includes(opt.value);
                          return (
                            <Chip
                              key={opt.value}
                              label={opt.label}
                              color={selected ? 'secondary' : 'default'}
                              variant={selected ? 'filled' : 'outlined'}
                              onClick={() => toggleCuisine(opt.value)}
                            />
                          );
                        })}
                      </Stack>
                    </Grid>
                    <Grid item xs={12}>
                      <TextField
                        label="Food allergies (comma separated)"
                        placeholder="e.g. peanuts, shellfish, lactose"
                        fullWidth
                        value={allergiesText}
                        onChange={(e) => setAllergiesText(e.target.value)}
                      />
                    </Grid>
                    <Grid item xs={12}>
                      <TextField
                        label="Health considerations (optional, comma separated)"
                        placeholder="e.g. thyroid, PCOS, knee pain"
                        fullWidth
                        value={considerationsText}
                        onChange={(e) => setConsiderationsText(e.target.value)}
                      />
                    </Grid>
                  </Grid>
                )}

                {activeStep === 3 && (
                  <Grid container spacing={2.5}>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Workout days / week"
                        type="number"
                        inputProps={{ min: 0, max: 7 }}
                        fullWidth
                        {...register('profile.workoutSchedule.daysPerWeek', { valueAsNumber: true })}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <Controller
                        name="profile.workoutSchedule.preferredTime"
                        control={control}
                        render={({ field }) => (
                          <TextField select label="Preferred workout time" fullWidth {...field}>
                            <MenuItem value="morning">Morning</MenuItem>
                            <MenuItem value="afternoon">Afternoon</MenuItem>
                            <MenuItem value="evening">Evening</MenuItem>
                            <MenuItem value="flexible">Flexible</MenuItem>
                          </TextField>
                        )}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Session minutes"
                        type="number"
                        fullWidth
                        {...register('profile.workoutSchedule.sessionMinutes', { valueAsNumber: true })}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Bedtime"
                        type="time"
                        InputLabelProps={{ shrink: true }}
                        fullWidth
                        {...register('profile.sleepSchedule.bedtimeLocal')}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Wake time"
                        type="time"
                        InputLabelProps={{ shrink: true }}
                        fullWidth
                        {...register('profile.sleepSchedule.wakeTimeLocal')}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Sleep target (hrs)"
                        type="number"
                        inputProps={{ step: '0.5', min: 4, max: 12 }}
                        fullWidth
                        {...register('profile.sleepSchedule.targetHours', { valueAsNumber: true })}
                      />
                    </Grid>
                    <Grid item xs={12}>
                      <TextField
                        label="Daily routine notes (optional)"
                        multiline
                        rows={3}
                        placeholder="Work hours, commute, meal windows…"
                        fullWidth
                        {...register('profile.dailyRoutine')}
                      />
                    </Grid>
                  </Grid>
                )}

                {activeStep === 4 && (
                  <Stack spacing={2}>
                    <Typography variant="body2" color="text.secondary">
                      Control optional features separately. You can change or revoke any consent anytime in Settings.
                    </Typography>
                    <Controller
                      name="consents.aiProcessing"
                      control={control}
                      render={({ field }) => (
                        <FormControlLabel
                          control={<Switch checked={Boolean(field.value)} onChange={field.onChange} />}
                          label="Allow AI processing (Google Gemini) for personalized diet plans & coaching"
                        />
                      )}
                    />
                    <Controller
                      name="consents.photoStorage"
                      control={control}
                      render={({ field }) => (
                        <FormControlLabel
                          control={<Switch checked={Boolean(field.value)} onChange={field.onChange} />}
                          label="Allow private storage for food & progress photos"
                        />
                      )}
                    />
                    <Controller
                      name="consents.healthDocs"
                      control={control}
                      render={({ field }) => (
                        <FormControlLabel
                          control={<Switch checked={Boolean(field.value)} onChange={field.onChange} />}
                          label="Allow private health document uploads & structured lab extraction"
                        />
                      )}
                    />
                    <Controller
                      name="consents.sensitiveHealthFields"
                      control={control}
                      render={({ field }) => (
                        <FormControlLabel
                          control={<Switch checked={Boolean(field.value)} onChange={field.onChange} />}
                          label="Consent to store optional sensitive fields (e.g. pregnancy/nursing safety flag)"
                        />
                      )}
                    />
                    {sensitiveConsent && (
                      <Controller
                        name="profile.pregnancyOrNursing"
                        control={control}
                        render={({ field }) => (
                          <FormControlLabel
                            sx={{ pl: 3 }}
                            control={
                              <Checkbox
                                checked={Boolean(field.value)}
                                onChange={(e) => field.onChange(e.target.checked)}
                              />
                            }
                            label="Currently pregnant or nursing (enables stricter nutrition safety rules)"
                          />
                        )}
                      />
                    )}
                  </Stack>
                )}

                <Stack
                  direction="row"
                  justifyContent="space-between"
                  sx={{ mt: 4, pt: 2.5, borderTop: 1, borderColor: 'divider' }}
                >
                  <Button
                    variant="outlined"
                    disabled={activeStep === 0}
                    onClick={() => setActiveStep((s) => s - 1)}
                  >
                    Back
                  </Button>
                  {activeStep < STEPS.length - 1 ? (
                    <Button variant="contained" onClick={() => setActiveStep((s) => s + 1)}>
                      Continue
                    </Button>
                  ) : (
                    <Button type="submit" variant="contained" disabled={isSubmitting}>
                      {isSubmitting ? <CircularProgress size={22} color="inherit" /> : 'Finish setup'}
                    </Button>
                  )}
                </Stack>
              </Box>
            </CardContent>
          </Card>
        </Stack>
      </Container>
    </Box>
  );
}
