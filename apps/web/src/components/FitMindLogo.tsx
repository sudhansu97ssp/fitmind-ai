import { Box, Typography } from '@mui/material';

export function FitMindLogo({ size = 34, showText = true }: { size?: number; showText?: boolean }) {
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1.25, userSelect: 'none' }}>
      <Box
        sx={{
          width: size,
          height: size,
          borderRadius: `${Math.round(size * 0.28)}px`,
          background: 'linear-gradient(135deg, #059669 0%, #0D9488 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 14px rgba(5,150,105,0.28)',
          flexShrink: 0,
        }}
      >
        <svg
          width={Math.round(size * 0.6)}
          height={Math.round(size * 0.6)}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3 13h4l2.5-6 4 12 2.5-6H21"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Box>
      {showText && (
        <Box sx={{ lineHeight: 1 }}>
          <Typography
            component="span"
            sx={{
              fontFamily: '"Plus Jakarta Sans", sans-serif',
              fontWeight: 800,
              fontSize: size >= 34 ? '1.15rem' : '1rem',
              letterSpacing: '-0.025em',
              color: 'text.primary',
            }}
          >
            FitMind{' '}
            <Box
              component="span"
              sx={{
                background: 'linear-gradient(135deg, #10B981 0%, #14B8A6 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              AI
            </Box>
          </Typography>
        </Box>
      )}
    </Box>
  );
}
