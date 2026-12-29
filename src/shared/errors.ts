/** Error yang punya makna HTTP. Dipetakan sekali di route onError, bukan ditebak per route. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Data yang dirujuk tidak ada. */
export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, 404);
  }
}

/** Aksi bertabrakan dengan state sekarang: salah status, stok kurang, gate belum dibuka. */
export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409);
  }
}

/** Aktor tidak berhak atas aksi atau data itu. */
export class ForbiddenError extends AppError {
  constructor(message: string) {
    super(message, 403);
  }
}

/** Input masuk akal sebagai tipe tapi melanggar aturan domain. */
export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400);
  }
}
