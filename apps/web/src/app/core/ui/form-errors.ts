import type { FormGroup } from '@angular/forms';
import type { ApiProblem } from '../api/problem';

// Problemy walidacji z API (issues ze ścieżką "body.<pole>") przypinane do kontrolek formularza.
// Zwraca problemy, których nie dało się przypiąć (do pokazania ogólnie).

export function applyProblemToForm(form: FormGroup, problem: ApiProblem): string[] {
  const unassigned: string[] = [];
  for (const issue of problem.issues) {
    const name = /^body\.([^.]+)/.exec(issue.path)?.[1];
    const control = name ? form.get(name) : null;
    if (control) {
      control.setErrors({ ...(control.errors ?? {}), server: issue.message });
      control.markAsTouched();
    } else {
      unassigned.push(issue.message);
    }
  }
  return unassigned;
}
