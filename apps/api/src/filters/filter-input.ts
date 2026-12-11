import { parseFilter, type FilterIR, type Target } from '@memora/filters';
import { z } from 'zod';
import { invalidReference } from '../common/api.js';
import { ApiError } from '../http/problem.js';
import type { OrganizationService } from '../organization/organization.service.js';

// Filtr w żądaniu: wprost (AST, walidowany przez parseFilter) albo przez id zapisanego filtra.
// Brak obu = wszystkie rekordy użytkownika.

export const filterSource = {
  filter: z
    .record(z.string(), z.unknown())
    .optional()
    .meta({ description: 'Filter AST {v, target, where?, sort?}; see packages/filters' }),
  savedFilterId: z
    .uuid()
    .optional()
    .meta({ description: 'Use a saved filter instead of an inline one' }),
};

export async function resolveFilter(
  org: OrganizationService,
  userId: string,
  input: { filter?: Record<string, unknown> | undefined; savedFilterId?: string | undefined },
  target: Target,
): Promise<FilterIR> {
  if (input.filter !== undefined && input.savedFilterId !== undefined) {
    throw new ApiError(400, 'INVALID_INPUT', 'Use either filter or savedFilterId, not both', [
      { path: 'body.savedFilterId', message: 'cannot be combined with filter' },
    ]);
  }
  let ir: FilterIR;
  if (input.savedFilterId !== undefined) {
    try {
      ir = await org.savedFilterIR(userId, input.savedFilterId);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        throw invalidReference([
          { path: 'body.savedFilterId', message: 'saved filter does not exist' },
        ]);
      }
      throw err;
    }
  } else {
    ir = parseFilter(input.filter ?? { v: 1, target }); // FilterValidationError → 400 INVALID_FILTER
  }
  if (ir.target !== target) {
    throw new ApiError(422, 'TARGET_MISMATCH', `This endpoint needs a ${target} filter`, [
      {
        path: input.savedFilterId !== undefined ? 'body.savedFilterId' : 'body.filter.target',
        message: `must be "${target}"`,
      },
    ]);
  }
  return ir;
}
