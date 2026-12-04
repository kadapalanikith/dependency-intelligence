import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AuthTokensDto, UserDto } from '@di/shared-types';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
  type LoginInput,
  type RefreshInput,
  type RegisterInput,
} from '@di/validation';
import type { z } from 'zod';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { CurrentUser, Public, ZodBody, ZodPipe, type AppRequest, type AuthedUser } from '../../common/http.js';
import { PRISMA, type Db } from '../../common/infra.module.js';
import { AuthService, toUserDto, type IssuedSession } from './auth.service.js';

export const REFRESH_COOKIE = 'di_rt';
const COOKIE_PATH = '/api/v1/auth';
/** Strict limits on credential endpoints (per client IP). */
const AUTH_LIMIT = { default: { limit: 10, ttl: 60_000 } };
/** Endpoints that send email. */
const EMAIL_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(PRISMA) private readonly prisma: Db,
  ) {}

  private isMobile(req: AppRequest) {
    return req.headers['x-client'] === 'mobile';
  }

  /**
   * Web clients receive the refresh token as an HttpOnly cookie and never see it in JS.
   * Native clients (X-Client: mobile) receive it in the body for secure-store persistence.
   */
  private respond(req: AppRequest, res: Response, s: IssuedSession): AuthTokensDto {
    if (this.isMobile(req)) return { ...s.tokens, refreshToken: s.refreshToken };
    res.cookie(REFRESH_COOKIE, s.refreshToken, {
      httpOnly: true,
      secure: this.env.COOKIE_SECURE ?? this.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: COOKIE_PATH,
      expires: s.refreshExpiresAt,
    });
    return s.tokens;
  }

  private meta(req: AppRequest) {
    return { userAgent: req.headers['user-agent'], ip: req.ip };
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('register')
  @ZodBody(registerSchema)
  async register(@Body(new ZodPipe(registerSchema)) body: RegisterInput, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    return this.respond(req, res, await this.auth.register(body, this.meta(req)));
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('login')
  @HttpCode(200)
  @ZodBody(loginSchema)
  async login(@Body(new ZodPipe(loginSchema)) body: LoginInput, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    return this.respond(req, res, await this.auth.login(body, this.meta(req)));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  @ZodBody(refreshSchema)
  async refresh(@Body(new ZodPipe(refreshSchema)) body: RefreshInput, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    // CSRF defence in depth for cookie-based refresh: require the custom X-Client header,
    // which a cross-site form or simple request cannot set.
    if (!req.headers['x-client']) throw new UnauthorizedException('Missing X-Client header');
    const token = body.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined);
    if (!token) throw new UnauthorizedException('No refresh token');
    try {
      return this.respond(req, res, await this.auth.refresh(token, this.meta(req)));
    } catch (e) {
      res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
      throw e;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Body(new ZodPipe(refreshSchema)) body: RefreshInput, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(body.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined));
    res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
  }

  @Get('me')
  async me(@CurrentUser() user: AuthedUser): Promise<UserDto> {
    const u = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!u) throw new UnauthorizedException();
    return toUserDto(u);
  }

  @Patch('me')
  @ZodBody(updateProfileSchema)
  async updateMe(@CurrentUser() user: AuthedUser, @Body(new ZodPipe(updateProfileSchema)) body: z.infer<typeof updateProfileSchema>) {
    return toUserDto(await this.prisma.user.update({ where: { id: user.id }, data: { name: body.name } }));
  }

  @Throttle(AUTH_LIMIT)
  @Post('change-password')
  @HttpCode(204)
  @ZodBody(changePasswordSchema)
  async changePassword(@CurrentUser() user: AuthedUser, @Body(new ZodPipe(changePasswordSchema)) body: z.infer<typeof changePasswordSchema>) {
    await this.auth.changePassword(user.id, body.currentPassword, body.newPassword);
  }

  /** Always 202, whether or not the account exists. */
  @Public()
  @Throttle(EMAIL_LIMIT)
  @Post('forgot-password')
  @HttpCode(202)
  @ZodBody(forgotPasswordSchema)
  forgotPassword(@Body(new ZodPipe(forgotPasswordSchema)) body: z.infer<typeof forgotPasswordSchema>) {
    this.auth.requestPasswordReset(body.email);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('reset-password')
  @HttpCode(204)
  @ZodBody(resetPasswordSchema)
  async resetPassword(@Body(new ZodPipe(resetPasswordSchema)) body: z.infer<typeof resetPasswordSchema>) {
    await this.auth.resetPassword(body.token, body.password);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('verify-email')
  @HttpCode(204)
  @ZodBody(verifyEmailSchema)
  async verifyEmail(@Body(new ZodPipe(verifyEmailSchema)) body: z.infer<typeof verifyEmailSchema>) {
    await this.auth.verifyEmail(body.token);
  }

  @Throttle(EMAIL_LIMIT)
  @Post('resend-verification')
  @HttpCode(202)
  async resendVerification(@CurrentUser() user: AuthedUser) {
    await this.auth.sendVerification(user.id);
  }
}
