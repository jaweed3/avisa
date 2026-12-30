export interface FieldError {
  field: string;
  message: string;
}

export function ok<T>(message: string, data: T) {
  return { success: true as const, message, data };
}

export function fail(message: string, code: string, errors?: FieldError[]) {
  return {
    success: false as const,
    message,
    code,
    ...(errors && errors.length > 0 ? { errors } : {}),
  };
}
