export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Kayıt') => new AppError(404, 'NOT_FOUND', `${what} bulunamadı`);
export const forbidden = (msg = 'Bu işlem için yetkiniz yok') => new AppError(403, 'FORBIDDEN', msg);
export const unauthorized = () => new AppError(401, 'UNAUTHENTICATED', 'Oturum açmanız gerekiyor');
export const badRequest = (msg: string, details?: unknown) => new AppError(400, 'BAD_REQUEST', msg, details);
export const conflict = (msg: string) => new AppError(409, 'CONFLICT', msg);
