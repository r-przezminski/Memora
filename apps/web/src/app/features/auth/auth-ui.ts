import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ProgressLine } from '../../core/ui/progress-line';

/** Wspólne importy ekranów konta (Spartan, D-83). */
export const AUTH_UI = [
  ReactiveFormsModule,
  RouterLink,
  TranslocoPipe,
  HlmCardImports,
  HlmFieldImports,
  HlmInputImports,
  HlmButtonImports,
  ProgressLine,
] as const;

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
