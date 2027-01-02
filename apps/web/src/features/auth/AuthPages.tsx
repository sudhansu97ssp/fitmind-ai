import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  CircularProgress,
  Divider,
  FormControlLabel,
  FormHelperText,
  IconButton,
  InputAdornment,
  Link,
  Stack,
  TextField,
  type TextFieldProps,
  Typography,
  useTheme,
} from '@mui/material';
import {
  DarkModeOutlined,
  LightModeOutlined,
  SecurityOutlined,
  VisibilityOffOutlined,
  VisibilityOutlined,
} from '@mui/icons-material';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  type ApiSuccessResponse,
  type AuthUserDto,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from '@fitmind/shared';
import { FitMindLogo } from '../../components/FitMindLogo';
import { API_BASE_URL, apiClient, getApiErrorMessage } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

function PasswordField(props: Omit<TextFieldProps, 'type'>) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      InputProps={{
        ...props.InputProps,
        endAdornment: (
          <InputAdornment position="end">
            <IconButton
              aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => setVisible((v) => !v)}
              onMouseDown={(e) => e.preventDefault()}
              edge="end"
              size="small"
            >
              {visible ? (
                <VisibilityOffOutlined fontSize="small" />
              ) : (
                <VisibilityOutlined fontSize="small" />
              )}
            </IconButton>
          </InputAdornment>
        ),
      }}
    />
  );
}

function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  const themeMode = useUiStore((s) => s.themeMode);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        backgroundImage:
          themeMode === 'dark'
            ? 'radial-gradient(ellipse at top, rgba(16,185,129,0.12), transparent 55%)'
            : 'radial-gradient(ellipse at top, rgba(16,185,129,0.09), transparent 55%)',
      }}
    >
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        sx={{ px: { xs: 2.5, sm: 4 }, py: 2.5 }}
      >
        <Box component={RouterLink} to="/" sx={{ textDecoration: 'none' }}>
          <FitMindLogo size={32} />
        </Box>
        <IconButton onClick={toggleTheme} aria-label="Toggle color theme">
          {themeMode === 'dark' ? (
            <LightModeOutlined fontSize="small" />
          ) : (
            <DarkModeOutlined fontSize="small" />
          )}
        </IconButton>
      </Stack>

      <Box
        sx={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          px: 2,
          pb: 6,
        }}
      >
        <Card sx={{ width: '100%', maxWidth: 440 }}>
          <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
            <Typography variant="h4" sx={{ mb: 0.75 }}>
              {title}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              {subtitle}
            </Typography>
            {children}
            <Stack
              direction="row"
              spacing={0.75}
              alignItems="center"
              justifyContent="center"
              sx={{ mt: 3, pt: 2, borderTop: `1px solid ${theme.palette.divider}` }}
            >
              <SecurityOutlined sx={{ fontSize: 15, color: 'primary.main' }} />
              <Typography variant="caption" color="text.secondary">
                Secured with rotating HttpOnly sessions & per-user isolation
              </Typography>
            </Stack>
          </CardContent>
        </Card>
      </Box>
    </Box>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const showToast = useUiStore((s) => s.showToast);
  const [error, setError] = useState<string | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState<boolean>(false);

  useEffect(() => {
    apiClient
      .get<ApiSuccessResponse<{ google: { configured: boolean } }>>('/api/v1/auth/providers')
      .then((res) => setGoogleConfigured(res.data.data.google.configured))
      .catch(() => setGoogleConfigured(false));
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    setError(null);
    try {
      const res = await apiClient.post<
        ApiSuccessResponse<{ accessToken: string; user: AuthUserDto }>
      >('/api/v1/auth/login', values);
      setSession(res.data.data.accessToken, res.data.data.user);
      showToast(`Welcome back, ${res.data.data.user.name}`, 'success');
      navigate(res.data.data.user.onboardingCompleted ? '/app' : '/onboarding');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to sign in'));
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to access your personal FitMind AI workspace."
    >
      <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Email address"
            type="email"
            autoComplete="email"
            fullWidth
            error={Boolean(errors.email)}
            helperText={errors.email?.message}
            {...register('email')}
          />
          <PasswordField
            label="Password"
            autoComplete="current-password"
            fullWidth
            error={Boolean(errors.password)}
            helperText={errors.password?.message}
            {...register('password')}
          />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Link component={RouterLink} to="/forgot-password" variant="body2" underline="hover">
              Forgot password?
            </Link>
          </Box>
          <Button
            type="submit"
            variant="contained"
            size="large"
            fullWidth
            disabled={isSubmitting}
          >
            {isSubmitting ? <CircularProgress size={22} color="inherit" /> : 'Sign in'}
          </Button>
          {googleConfigured && (
            <>
              <Divider>
                <Typography variant="caption" color="text.secondary">
                  or
                </Typography>
              </Divider>
              <Button
                variant="outlined"
                fullWidth
                component="a"
                href={`${API_BASE_URL}/api/v1/auth/google`}
              >
                Continue with Google
              </Button>
            </>
          )}
          <Typography variant="body2" textAlign="center" color="text.secondary" sx={{ pt: 1 }}>
            New to FitMind AI?{' '}
            <Link component={RouterLink} to="/register" fontWeight={600} underline="hover">
              Create account
            </Link>
          </Typography>
        </Stack>
      </Box>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const showToast = useUiStore((s) => s.showToast);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '', acceptTerms: false as unknown as true },
  });

  const onSubmit = async (values: RegisterInput) => {
    setError(null);
    try {
      const res = await apiClient.post<
        ApiSuccessResponse<{ accessToken: string; user: AuthUserDto }>
      >('/api/v1/auth/register', values);
      setSession(res.data.data.accessToken, res.data.data.user);
      showToast('Account created! Let’s personalize your profile.', 'success');
      navigate('/onboarding');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to create account'));
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start building sustainable, data-backed health habits."
    >
      <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Full name"
            autoComplete="name"
            fullWidth
            error={Boolean(errors.name)}
            helperText={errors.name?.message}
            {...register('name')}
          />
          <TextField
            label="Email address"
            type="email"
            autoComplete="email"
            fullWidth
            error={Boolean(errors.email)}
            helperText={errors.email?.message}
            {...register('email')}
          />
          <PasswordField
            label="Password"
            autoComplete="new-password"
            fullWidth
            error={Boolean(errors.password)}
            helperText={
              errors.password?.message ?? 'Min 8 chars with uppercase, lowercase & number'
            }
            {...register('password')}
          />
          <Box>
            <Controller
              name="acceptTerms"
              control={control}
              render={({ field }) => (
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={Boolean(field.value)}
                      onChange={(e) => field.onChange(e.target.checked)}
                      color="primary"
                    />
                  }
                  label={
                    <Typography variant="caption" color="text.secondary">
                      I understand FitMind AI provides wellness guidance only and is not a medical
                      diagnosis or treatment tool.
                    </Typography>
                  }
                />
              )}
            />
            {errors.acceptTerms && (
              <FormHelperText error>{errors.acceptTerms.message}</FormHelperText>
            )}
          </Box>
          <Button
            type="submit"
            variant="contained"
            size="large"
            fullWidth
            disabled={isSubmitting}
          >
            {isSubmitting ? <CircularProgress size={22} color="inherit" /> : 'Create account'}
          </Button>
          <Typography variant="body2" textAlign="center" color="text.secondary" sx={{ pt: 1 }}>
            Already have an account?{' '}
            <Link component={RouterLink} to="/login" fontWeight={600} underline="hover">
              Sign in
            </Link>
          </Typography>
        </Stack>
      </Box>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async (values: ForgotPasswordInput) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiClient.post<ApiSuccessResponse<{ message: string }>>(
        '/api/v1/auth/forgot-password',
        values,
      );
      setMessage(res.data.data.message);
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle="Enter your email and we will prepare a single-use reset link."
    >
      <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          {message && <Alert severity="info">{message}</Alert>}
          <TextField
            label="Email address"
            type="email"
            fullWidth
            error={Boolean(errors.email)}
            helperText={errors.email?.message}
            {...register('email')}
          />
          <Button type="submit" variant="contained" size="large" disabled={isSubmitting}>
            {isSubmitting ? <CircularProgress size={22} color="inherit" /> : 'Send reset link'}
          </Button>
          <Link component={RouterLink} to="/login" textAlign="center" variant="body2">
            Back to sign in
          </Link>
        </Stack>
      </Box>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token, newPassword: '' },
  });

  const onSubmit = async (values: ResetPasswordInput) => {
    setError(null);
    try {
      await apiClient.post('/api/v1/auth/reset-password', values);
      setDone(true);
      setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  return (
    <AuthLayout
      title="Choose new password"
      subtitle="Resetting your password signs out all active sessions."
    >
      <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          {!token && <Alert severity="warning">Reset token is missing from the link.</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          {done && <Alert severity="success">Password updated! Redirecting to sign in…</Alert>}
          <PasswordField
            label="New password"
            autoComplete="new-password"
            fullWidth
            error={Boolean(errors.newPassword)}
            helperText={errors.newPassword?.message}
            {...register('newPassword')}
          />
          <Button type="submit" variant="contained" size="large" disabled={isSubmitting || !token}>
            {isSubmitting ? <CircularProgress size={22} color="inherit" /> : 'Update password'}
          </Button>
        </Stack>
      </Box>
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    token ? 'loading' : 'error',
  );
  const [msg, setMsg] = useState<string>(
    token ? 'Verifying your email address…' : 'Missing verification token.',
  );

  useEffect(() => {
    if (!token) return;
    apiClient
      .post('/api/v1/auth/verify-email', { token })
      .then(() => {
        setStatus('success');
        setMsg('Your email has been verified successfully.');
      })
      .catch((err) => {
        setStatus('error');
        setMsg(getApiErrorMessage(err, 'Verification link is invalid or expired.'));
      });
  }, [token]);

  return (
    <AuthLayout title="Email verification" subtitle="Confirming your FitMind AI account.">
      <Stack spacing={2.5} alignItems="center">
        {status === 'loading' && <CircularProgress />}
        {status === 'success' && <Alert severity="success" sx={{ width: '100%' }}>{msg}</Alert>}
        {status === 'error' && <Alert severity="error" sx={{ width: '100%' }}>{msg}</Alert>}
        <Button component={RouterLink} to="/app" variant="contained" fullWidth>
          Go to workspace
        </Button>
      </Stack>
    </AuthLayout>
  );
}
