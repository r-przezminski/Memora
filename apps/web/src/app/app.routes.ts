import type { Routes } from '@angular/router';
import { APP_MODULES } from './app.modules';
import { routesFromModules } from './core/modules/registry';

export const routes: Routes = routesFromModules(APP_MODULES, () =>
  import('./shell/shell').then((m) => m.Shell),
);
