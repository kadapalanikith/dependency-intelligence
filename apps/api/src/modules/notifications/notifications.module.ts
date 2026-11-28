import { Body, Controller, Get, HttpCode, Inject, Injectable, Module, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { NOTIFICATION_EVENTS, type NotificationDto, type NotificationPreferenceDto, type Paginated } from '@di/shared-types';
import { listQuerySchema, registerPushTokenSchema, updateNotificationPreferencesSchema, z } from '@di/validation';
import { CurrentUser, Org, RequireRole, ZodBody, ZodPipe, ZodQuery, type AuthedUser, type OrgContext } from '../../common/http.js';
import { PRISMA, type Db } from '../../common/infra.module.js';

const notifQuery = listQuerySchema.extend({ unread: z.enum(['true', 'false']).optional() });

@Injectable()
export class NotificationsService {
  constructor(@Inject(PRISMA) private readonly prisma: Db) {}

  async list(ctx: OrgContext, q: z.infer<typeof notifQuery>): Promise<Paginated<NotificationDto> & { unread: number }> {
    const where = { organizationId: ctx.orgId, userId: ctx.userId, ...(q.unread === 'true' ? { readAt: null } : {}) };
    const [rows, total, unread] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { organizationId: ctx.orgId, userId: ctx.userId, readAt: null } }),
    ]);
    return {
      items: rows.map((n) => ({ id: n.id, event: n.event, title: n.title, body: n.body, link: n.link, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() })),
      total,
      unread,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async markRead(ctx: OrgContext, id: string) {
    const r = await this.prisma.notification.updateMany({ where: { id, organizationId: ctx.orgId, userId: ctx.userId, readAt: null }, data: { readAt: new Date() } });
    if (!r.count && !(await this.prisma.notification.findFirst({ where: { id, organizationId: ctx.orgId, userId: ctx.userId } }))) {
      throw new NotFoundException('Notification not found');
    }
  }

  async markAllRead(ctx: OrgContext) {
    await this.prisma.notification.updateMany({ where: { organizationId: ctx.orgId, userId: ctx.userId, readAt: null }, data: { readAt: new Date() } });
  }

  /** Missing rows mean the default: every channel enabled. */
  async preferences(userId: string): Promise<NotificationPreferenceDto[]> {
    const rows = await this.prisma.notificationPreference.findMany({ where: { userId } });
    const map = new Map(rows.map((r) => [r.event, r]));
    return NOTIFICATION_EVENTS.map((event) => {
      const r = map.get(event);
      return { event, email: r?.email ?? true, push: r?.push ?? true, inApp: r?.inApp ?? true };
    });
  }

  async updatePreferences(userId: string, prefs: NotificationPreferenceDto[]) {
    await this.prisma.$transaction(
      prefs.map((p) =>
        this.prisma.notificationPreference.upsert({
          where: { userId_event: { userId, event: p.event } },
          create: { userId, ...p },
          update: { email: p.email, push: p.push, inApp: p.inApp },
        }),
      ),
    );
    return this.preferences(userId);
  }

  async registerPushToken(userId: string, token: string, platform: string) {
    // A device token belongs to whoever signed in on that device most recently.
    await this.prisma.pushToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, platform, disabledAt: null, lastUsedAt: new Date() },
    });
  }
}

@ApiTags('notifications')
@Controller()
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}

  @Get('orgs/:orgId/notifications')
  @ZodQuery(notifQuery)
  list(@Org() ctx: OrgContext, @Query(new ZodPipe(notifQuery)) q: z.infer<typeof notifQuery>) {
    return this.svc.list(ctx, q);
  }

  /** Reading your own notifications is allowed for every role. */
  @Post('orgs/:orgId/notifications/:id/read')
  @RequireRole('VIEWER')
  @HttpCode(204)
  read(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.svc.markRead(ctx, id);
  }

  @Post('orgs/:orgId/notifications/read-all')
  @RequireRole('VIEWER')
  @HttpCode(204)
  readAll(@Org() ctx: OrgContext) {
    return this.svc.markAllRead(ctx);
  }

  @Get('me/notification-preferences')
  prefs(@CurrentUser() u: AuthedUser) {
    return this.svc.preferences(u.id);
  }

  @Put('me/notification-preferences')
  @ZodBody(updateNotificationPreferencesSchema)
  updatePrefs(@CurrentUser() u: AuthedUser, @Body(new ZodPipe(updateNotificationPreferencesSchema)) body: z.infer<typeof updateNotificationPreferencesSchema>) {
    return this.svc.updatePreferences(u.id, body.preferences);
  }

  @Post('me/push-tokens')
  @HttpCode(204)
  @ZodBody(registerPushTokenSchema)
  pushToken(@CurrentUser() u: AuthedUser, @Body(new ZodPipe(registerPushTokenSchema)) body: z.infer<typeof registerPushTokenSchema>) {
    return this.svc.registerPushToken(u.id, body.token, body.platform);
  }
}

@Module({ controllers: [NotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
