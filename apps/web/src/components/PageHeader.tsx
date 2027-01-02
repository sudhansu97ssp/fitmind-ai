import { Box, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  badge?: ReactNode;
}

export function PageHeader({ title, subtitle, action, badge }: PageHeaderProps) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      justifyContent="space-between"
      alignItems={{ xs: 'flex-start', sm: 'center' }}
      spacing={{ xs: 1.5, sm: 2 }}
      sx={{ mb: { xs: 2.25, sm: 3 } }}
    >
      <Box sx={{ minWidth: 0, width: { xs: '100%', sm: 'auto' } }}>
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          flexWrap="wrap"
          useFlexGap
          sx={{ mb: 0.5 }}
        >
          <Typography
            variant="h4"
            component="h1"
            sx={{ fontSize: { xs: '1.5rem', sm: '1.85rem', md: '2.05rem' }, lineHeight: 1.2 }}
          >
            {title}
          </Typography>
          {badge}
        </Stack>
        {subtitle && (
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 680, lineHeight: 1.55 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {action && (
        <Box
          sx={{
            flexShrink: 0,
            width: { xs: '100%', sm: 'auto' },
            '& > .MuiStack-root': { flexWrap: 'wrap', gap: 1 },
          }}
        >
          {action}
        </Box>
      )}
    </Stack>
  );
}
