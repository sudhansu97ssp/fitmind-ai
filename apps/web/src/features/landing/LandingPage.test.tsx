import { render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { MemoryRouter } from 'react-router-dom';
import { buildFitMindTheme } from '../../theme/theme';
import { LandingPage } from './LandingPage';

describe('LandingPage', () => {
  it('renders FitMind AI hero, pillars, and auth CTAs', () => {
    render(
      <ThemeProvider theme={buildFitMindTheme('dark')}>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByText(/health companion/i)).toBeInTheDocument();
    expect(screen.getByText(/Deterministic Health Engine/i)).toBeInTheDocument();
    expect(screen.getByText(/Indian & Odisha Diet Planning/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /create your account/i })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.getByRole('link', { name: /sign in to workspace/i })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
