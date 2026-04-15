/**
 * Application-level HTTP error.
 *
 * Fastify's default error handler inspects the `statusCode` property
 * and sends the matching HTTP response automatically.
 */
export class HttpError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
  }
}
