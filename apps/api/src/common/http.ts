import {
  applyDecorators,
  BadRequestException,
  Catch,
  createParamDecorator,
  HttpException,
  HttpStatus,
  Logger,
  SetMetadata,
  type ArgumentsHost,
  type ExceptionFilter,
  type ExecutionContext,
  type PipeTransform,
} from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { ProblemDetails, Role } from '@di/shared-types';
import { formatZodIssues } from '@di/validation';

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}
  transform(value: unknown): z.infer<S> {
    const r = this.schema.safeParse(value ?? {});
    if (!r.success) throw new ValidationProblem(formatZodIssues(r.error));
    return r.data;
  }
}

export class ValidationProblem extends BadRequestException {
  constructor(public readonly errors: { path: string; message: string }[]) {
    super('Request validation failed');
  }
}

const jsonSchema = (s: z.ZodType) => z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;

/** Documents a Zod request body in OpenAPI. Use with `@Body(new ZodPipe(schema))`. */
export const ZodBody = (schema: z.ZodType) => ApiBody({ schema: jsonSchema(schema) as never });

/** Documents query parameters from a Zod object schema. */
export const ZodQuery = (schema: z.ZodObject) =>
  applyDecorators(
    ...Object.keys(schema.shape).map((name) => ApiQuery({ name, required: false, schema: jsonSchema(schema.shape[name] as z.ZodType) as never })),
  );

// ---------------------------------------------------------------------------
// Auth metadata & request context
// ---------------------------------------------------------------------------

export const IS_PUBLIC = 'di:public';
export const REQUIRED_ROLE = 'di:role';

/** Route needs no access token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * Minimum organization role. Defaults when absent: VIEWER for GET/HEAD, MEMBER for any
 * mutating method — so forgetting the decorator can never let a viewer write.
 */
export const RequireRole = (role: Role) => SetMetadata(REQUIRED_ROLE, role);

export interface AuthedUser {
  id: string;
}
export interface OrgContext {
  orgId: string;
  role: Role;
  userId: string;
}

export interface AppRequest extends Request {
  user?: AuthedUser;
  org?: OrgContext;
  rawBody?: Buffer;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthedUser => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  if (!req.user) throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
  return req.user;
});

export const Org = createParamDecorator((_: unknown, ctx: ExecutionContext): OrgContext => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  if (!req.org) throw new Error('OrgGuard did not run for this route (missing :orgId param?)');
  return req.org;
});

// ---------------------------------------------------------------------------
// Errors → RFC 9457 problem+json
// ---------------------------------------------------------------------------

const TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  413: 'Payload Too Large',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<Request>();
    let status = 500;
    let detail: string | undefined;
    let errors: ProblemDetails['errors'];

    const prismaCode = (exception as { code?: string })?.code;
    if (exception instanceof ValidationProblem) {
      status = 400;
      detail = 'Request validation failed';
      errors = exception.errors;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      detail = typeof body === 'string' ? body : ((body as { message?: string | string[] }).message?.toString() ?? exception.message);
    } else if (prismaCode === 'P2002') {
      status = 409;
      detail = 'A resource with these unique fields already exists';
    } else if (prismaCode === 'P2025') {
      status = 404;
      detail = 'Resource not found';
    } else if ((exception as { type?: string })?.type === 'entity.too.large') {
      status = 413;
    } else if ((exception as { type?: string })?.type === 'entity.parse.failed') {
      status = 400;
      detail = 'Malformed JSON body';
    }

    if (status === 429) detail = 'Too many requests. Please wait a moment and try again.';
    if (status >= 500) {
      this.logger.error({ err: exception, path: req.url }, 'Unhandled error');
      detail = 'An unexpected error occurred';
    }
    const problem: ProblemDetails = {
      type: 'about:blank',
      title: TITLES[status] ?? 'Error',
      status,
      ...(detail ? { detail } : {}),
      ...(errors ? { errors } : {}),
    };
    res.status(status).type('application/problem+json').json(problem);
  }
}
