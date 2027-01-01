import {
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import { ConstructionOutlined, ArrowBackOutlined } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import type { AppNavItem } from '@fitmind/shared';
import { PageHeader } from '../../components/PageHeader';

export function ModuleRoadmapPage({ item }: { item: AppNavItem }) {
  const theme = useTheme();
  return (
    <>
      <PageHeader
        title={item.label}
        subtitle={item.description}
        badge={
          <Chip
            size="small"
            color="secondary"
            variant="outlined"
            label={`Scheduled · ${item.milestone}`}
          />
        }
      />
      <Card>
        <CardContent sx={{ p: { xs: 3, sm: 5 }, textAlign: 'center' }}>
          <Stack spacing={2} alignItems="center" sx={{ maxWidth: 520, mx: 'auto' }}>
            <Stack
              alignItems="center"
              justifyContent="center"
              sx={{
                width: 56,
                height: 56,
                borderRadius: 3,
                bgcolor: alpha(theme.palette.secondary.main, 0.12),
                color: 'secondary.main',
              }}
            >
              <ConstructionOutlined />
            </Stack>
            <Typography variant="h6">Not implemented yet ({item.milestone})</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
              FitMind AI strictly avoids fake UI or mock metrics. This module will be unlocked only
              once its Mongoose schema, NestJS API endpoints, authorization checks, frontend views,
              and automated tests are complete.
            </Typography>
            <Button
              component={RouterLink}
              to="/app"
              variant="outlined"
              startIcon={<ArrowBackOutlined fontSize="small" />}
            >
              Back to dashboard
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </>
  );
}
