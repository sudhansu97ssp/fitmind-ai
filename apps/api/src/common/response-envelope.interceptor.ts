import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import type { ApiSuccessResponse } from '@fitmind/shared';
import type { RequestWithContext } from './correlation-id.middleware';

export interface PaginatedPayload<T> {
  __paginated: true;
  items: T;
  pagination: {
    page: number;
    limit: number;
    total: number;
    hasNext: boolean;
  };
}

export function paginated<T>(
  items: T,
  page: number,
  limit: number,
  total: number,
): PaginatedPayload<T> {
  return {
    __paginated: true,
    items,
    pagination: {
      page,
      limit,
      total,
      hasNext: page * limit < total,
    },
  };
}

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestWithContext>();
    const path = req.originalUrl || req.url || '';

    // Leave health probes clean for Render readiness checks
    if (path.startsWith('/api/health') || path.startsWith('/api/ready')) {
      return next.handle();
    }

    return next.handle().pipe(
      map((data: unknown) => {
        if (
          data &&
          typeof data === 'object' &&
          '__paginated' in (data as Record<string, unknown>)
        ) {
          const paged = data as PaginatedPayload<unknown>;
          const response: ApiSuccessResponse<unknown> = {
            success: true,
            data: paged.items,
            meta: {
              correlationId: req.correlationId ?? 'unknown',
              timestamp: new Date().toISOString(),
              pagination: paged.pagination,
            },
          };
          return response;
        }

        const response: ApiSuccessResponse<unknown> = {
          success: true,
          data,
          meta: {
            correlationId: req.correlationId ?? 'unknown',
            timestamp: new Date().toISOString(),
          },
        };
        return response;
      }),
    );
  }
}
