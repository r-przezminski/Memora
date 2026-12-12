import { FormControl, FormGroup } from '@angular/forms';
import { ApiProblem } from '../api/problem';
import { applyProblemToForm } from './form-errors';

describe('applyProblemToForm', () => {
  it('attaches body.<field> issues to controls and returns the rest', () => {
    const form = new FormGroup({ email: new FormControl(''), password: new FormControl('') });
    const problem = new ApiProblem(422, 'INVALID_INPUT', 'Invalid', null, [
      { path: 'body.email', message: 'already used' },
      { path: 'body.other', message: 'unknown field' },
      { path: 'query.cursor', message: 'bad cursor' },
    ]);
    expect(applyProblemToForm(form, problem)).toEqual(['unknown field', 'bad cursor']);
    expect(form.controls.email.getError('server')).toBe('already used');
    expect(form.controls.email.touched).toBe(true);
    expect(form.controls.password.errors).toBeNull();
  });
});
