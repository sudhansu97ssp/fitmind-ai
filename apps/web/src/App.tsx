import { CssBaseline, ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { FITMIND_NAV_ITEMS, type ApiSuccessResponse, type AuthUserDto } from '@fitmind/shared';
import axios from 'axios';
import { buildFitMindTheme } from './theme/theme';
import { API_BASE_URL } from './lib/api';
import { useAuthStore } from './stores/auth.store';
import { useUiStore } from './stores/ui.store';
import { AppShell } from './layouts/AppShell';
import { RedirectIfAuthenticated, RequireAdmin, RequireAuth } from './app/RouteGuards';
import { LandingPage } from './features/landing/LandingPage';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './features/auth/AuthPages';
import { OnboardingPage } from './features/onboarding/OnboardingPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { HealthProfilePage } from './features/health-profile/HealthProfilePage';
import { SettingsPage } from './features/settings/SettingsPage';
import { WeightTrackerPage } from './features/weight/WeightTrackerPage';
import { FoodTrackerPage } from './features/food-tracker/FoodTrackerPage';
import { WaterTrackerPage } from './features/water/WaterTrackerPage';
import { DietPlannerPage } from './features/diet-planner/DietPlannerPage';
import { AiCoachPage } from './features/ai-coach/AiCoachPage';
import { DailyPlanPage } from './features/daily-plan/DailyPlanPage';
import { HealthTimelinePage } from './features/timeline/HealthTimelinePage';
import { NotificationsPage } from './features/notifications/NotificationsPage';
import { ActivityPage, SleepPage, WorkoutsPage } from './features/wellness/MovementPages';
import { DocumentsPage, GroceryPage, HabitsPage, JournalPage } from './features/wellness/WellnessPages';
import { ReportsPage } from './features/reports/ReportsPage';
import { DigitalTwinPage, HealthInsightsPage, SimulatorPage } from './features/intelligence/Release1Pages';
import { PantryPage, RecoveryPage, RestaurantPage } from './features/extensions/Release2Pages';
import { CalendarPage, ChallengesPage, WorkoutFormPage } from './features/extensions/Release3Pages';
import { HealthMetricsPage } from './features/metrics/HealthMetricsPage';
import { HealthScorecardPage } from './features/scorecard/HealthScorecardPage';
import { CommandCentrePage } from './features/ai-core/CommandCentrePage';
import { ModuleRoadmapPage } from './features/roadmap/ModuleRoadmapPage';
import { AdminPage } from './features/admin/AdminPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function SessionBootstrap() {
  const setSession = useAuthStore((s) => s.setSession);
  const clearSession = useAuthStore((s) => s.clearSession);

  useEffect(() => {
    let active = true;
    axios
      .post<ApiSuccessResponse<{ accessToken: string; user: AuthUserDto }>>(
        `${API_BASE_URL}/api/v1/auth/refresh`,
        {},
        { withCredentials: true },
      )
      .then((res) => {
        if (active) setSession(res.data.data.accessToken, res.data.data.user);
      })
      .catch(() => {
        if (active) clearSession();
      });
    return () => {
      active = false;
    };
  }, [setSession, clearSession]);

  return null;
}

export function App() {
  const themeMode = useUiStore((s) => s.themeMode);
  const theme = useMemo(() => buildFitMindTheme(themeMode), [themeMode]);

  const plannedItems = FITMIND_NAV_ITEMS.filter((i) => !i.implemented);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <QueryClientProvider client={queryClient}>
        <SessionBootstrap />
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route
              path="/login"
              element={
                <RedirectIfAuthenticated>
                  <LoginPage />
                </RedirectIfAuthenticated>
              }
            />
            <Route
              path="/register"
              element={
                <RedirectIfAuthenticated>
                  <RegisterPage />
                </RedirectIfAuthenticated>
              }
            />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />

            <Route
              path="/onboarding"
              element={
                <RequireAuth>
                  <OnboardingPage />
                </RequireAuth>
              }
            />

            <Route
              path="/app"
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="profile" element={<HealthProfilePage />} />
              <Route path="weight" element={<WeightTrackerPage />} />
              <Route path="diet" element={<DietPlannerPage />} />
              <Route path="food" element={<FoodTrackerPage />} />
              <Route path="water" element={<WaterTrackerPage />} />
              <Route path="coach" element={<AiCoachPage />} />
              <Route path="daily-plan" element={<DailyPlanPage />} />
              <Route path="timeline" element={<HealthTimelinePage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="activity" element={<ActivityPage />} />
              <Route path="workouts" element={<WorkoutsPage />} />
              <Route path="sleep" element={<SleepPage />} />
              <Route path="habits" element={<HabitsPage />} />
              <Route path="journal" element={<JournalPage />} />
              <Route path="grocery" element={<GroceryPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="digital-twin" element={<DigitalTwinPage />} />
              <Route path="simulator" element={<SimulatorPage />} />
              <Route path="insights" element={<HealthInsightsPage />} />
              <Route path="pantry" element={<PantryPage />} />
              <Route path="restaurant" element={<RestaurantPage />} />
              <Route path="recovery" element={<RecoveryPage />} />
              <Route path="calendar" element={<CalendarPage />} />
              <Route path="challenges" element={<ChallengesPage />} />
              <Route path="workout-form" element={<WorkoutFormPage />} />
              <Route path="metrics" element={<HealthMetricsPage />} />
              <Route path="scorecard" element={<HealthScorecardPage />} />
              <Route path="command-centre" element={<CommandCentrePage />} />
              <Route path="settings" element={<SettingsPage />} />
              {plannedItems.map((item) => (
                <Route
                  key={item.key}
                  path={item.path.replace(/^\/app\//, '')}
                  element={<ModuleRoadmapPage item={item} />}
                />
              ))}
            </Route>

            <Route
              path="/admin"
              element={
                <RequireAdmin>
                  <AppShell />
                </RequireAdmin>
              }
            >
              <Route index element={<AdminPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
