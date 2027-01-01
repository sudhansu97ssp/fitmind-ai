import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider } from '@mui/material';
import { MemoryRouter } from 'react-router-dom';
import { buildFitMindTheme } from '../../theme/theme';

jest.mock('../../lib/api', () => ({
  API_BASE_URL: 'http://localhost:4000',
  apiClient: {
    get: jest.fn().mockResolvedValue({ data: { data: { google: { configured: false } } } }),
    post: jest.fn(),
  },
  getApiErrorMessage: jest.fn((err: unknown) =>
    err instanceof Error ? err.message : 'Unable to sign in',
  ),
}));

import { LoginPage } from './AuthPages';

describe('LoginPage', () => {
  it('validates email and password inline before submitting', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider theme={buildFitMindTheme('light')}>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
      expect(screen.getByText(/password is required/i)).toBeInTheDocument();
    });
  });

  it('hides Google button honestly when OAuth is not configured', async () => {
    render(
      <ThemeProvider theme={buildFitMindTheme('light')}>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /continue with google/i })).not.toBeInTheDocument();
    });
  });
});
