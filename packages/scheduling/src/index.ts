// Publiczne API paczki @memora/scheduling (typy, applyAnswer, kolejka, adapter FSRS).
// Właściwa implementacja powstaje w etapie 0c; na razie tylko znacznik do testu importów.
import { FILTER_AST_VERSION } from '@memora/filters';

export const SCHEDULING_PACKAGE = { filterAstVersion: FILTER_AST_VERSION } as const;
