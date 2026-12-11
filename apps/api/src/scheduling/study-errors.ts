// Błędy modułu nauki i ich mapowanie na HTTP (globalny filtr wyjątków w fazie 1 użyje tej mapy).

export const STUDY_ERROR_STATUS = {
  USER_NOT_FOUND: 404,
  CARD_NOT_FOUND: 404,
  LOG_NOT_FOUND: 404,
  ALREADY_UNDONE: 409,
  UNDO_NOT_LATEST: 409,
  INVALID_INPUT: 400,
} as const;

export type StudyErrorCode = keyof typeof STUDY_ERROR_STATUS;

export class StudyError extends Error {
  readonly code: StudyErrorCode;

  constructor(code: StudyErrorCode, message: string = code) {
    super(message);
    this.name = 'StudyError';
    this.code = code;
  }

  get httpStatus(): number {
    return STUDY_ERROR_STATUS[this.code];
  }
}
