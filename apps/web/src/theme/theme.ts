import { createTheme, responsiveFontSizes, alpha, type Theme } from '@mui/material/styles';

export type ThemeMode = 'light' | 'dark';

export function buildFitMindTheme(mode: ThemeMode): Theme {
  const isDark = mode === 'dark';

  // WCAG AA tuned Emerald primary + Teal secondary palette
  const primaryMain = isDark ? '#10B981' : '#059669';
  const primaryContrast = isDark ? '#042F2E' : '#FFFFFF';
  const secondaryMain = isDark ? '#2DD4BF' : '#0D9488';
  const secondaryContrast = isDark ? '#042F2E' : '#FFFFFF';

  const bgDefault = isDark ? '#0B1117' : '#F6F8F9';
  const bgPaper = isDark ? '#121A23' : '#FFFFFF';
  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#E2E8E7';
  const textPrimary = isDark ? '#F1F5F9' : '#0F172A';
  const textSecondary = isDark ? '#94A3B8' : '#475569';

  const baseTheme = createTheme({
    palette: {
      mode,
      primary: {
        main: primaryMain,
        light: isDark ? '#34D399' : '#10B981',
        dark: isDark ? '#059669' : '#047857',
        contrastText: primaryContrast,
      },
      secondary: {
        main: secondaryMain,
        light: isDark ? '#5EEAD4' : '#14B8A6',
        dark: isDark ? '#0D9488' : '#0F766E',
        contrastText: secondaryContrast,
      },
      background: {
        default: bgDefault,
        paper: bgPaper,
      },
      text: {
        primary: textPrimary,
        secondary: textSecondary,
      },
      divider: borderColor,
      success: { main: isDark ? '#22C55E' : '#16A34A' },
      warning: { main: isDark ? '#F59E0B' : '#D97706' },
      error: { main: isDark ? '#EF4444' : '#DC2626' },
      info: { main: isDark ? '#38BDF8' : '#0284C7' },
    },
    shape: {
      borderRadius: 12,
    },
    typography: {
      fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      h1: {
        fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
        fontWeight: 800,
        letterSpacing: '-0.03em',
        lineHeight: 1.12,
      },
      h2: {
        fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
        fontWeight: 700,
        letterSpacing: '-0.025em',
        lineHeight: 1.18,
      },
      h3: {
        fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
        fontWeight: 700,
        letterSpacing: '-0.02em',
      },
      h4: {
        fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
        fontWeight: 700,
        letterSpacing: '-0.015em',
      },
      h5: {
        fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
        fontWeight: 700,
        letterSpacing: '-0.01em',
      },
      h6: {
        fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
        fontWeight: 600,
      },
      button: {
        textTransform: 'none',
        fontWeight: 600,
        letterSpacing: '-0.005em',
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          'html, body, #root': {
            overflowX: 'hidden',
            maxWidth: '100%',
          },
          body: {
            backgroundColor: bgDefault,
            color: textPrimary,
            WebkitFontSmoothing: 'antialiased',
          },
          '.tabular-nums': {
            fontVariantNumeric: 'tabular-nums',
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 10,
            padding: '9px 18px',
            transition: 'all 160ms ease',
          },
          containedPrimary: {
            background: isDark
              ? 'linear-gradient(135deg, #10B981 0%, #2DD4BF 100%)'
              : 'linear-gradient(135deg, #059669 0%, #0D9488 100%)',
            '&:hover': {
              filter: 'brightness(1.06)',
              boxShadow: `0 6px 20px ${alpha(primaryMain, 0.28)}`,
            },
          },
          outlined: {
            borderColor,
            '&:hover': {
              borderColor: alpha(primaryMain, 0.55),
              backgroundColor: alpha(primaryMain, 0.06),
            },
          },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            borderRadius: 16,
            border: `1px solid ${borderColor}`,
            backgroundImage: 'none',
            boxShadow: isDark
              ? '0 1px 2px rgba(0,0,0,0.35)'
              : '0 1px 3px rgba(15,23,42,0.04)',
          },
        },
      },
      MuiCardContent: {
        styleOverrides: {
          root: {
            padding: 16,
            '&:last-child': { paddingBottom: 16 },
            '@media (min-width:600px)': {
              padding: 24,
              '&:last-child': { paddingBottom: 24 },
            },
          },
        },
      },
      MuiTableContainer: {
        styleOverrides: {
          root: {
            overflowX: 'auto',
            WebkitOverflowScrolling: 'touch',
          },
        },
      },
      MuiTabs: {
        defaultProps: {
          variant: 'scrollable',
          scrollButtons: 'auto',
          allowScrollButtonsMobile: true,
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            '@media (max-width:599.95px)': {
              flexWrap: 'wrap',
              '& .MuiAlert-action': {
                width: '100%',
                justifyContent: 'flex-end',
                marginLeft: 0,
                paddingLeft: 0,
                paddingTop: 4,
              },
            },
          },
          message: {
            wordBreak: 'break-word',
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor,
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: alpha(primaryMain, 0.5),
            },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            fontWeight: 600,
            borderRadius: 999,
          },
        },
      },
      MuiAppBar: {
        styleOverrides: {
          root: {
            backgroundColor: alpha(bgPaper, 0.85),
            backdropFilter: 'blur(14px)',
            borderBottom: `1px solid ${borderColor}`,
            boxShadow: 'none',
            color: textPrimary,
          },
        },
      },
    },
  });

  return responsiveFontSizes(baseTheme);
}
