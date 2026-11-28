import { Expo, type ExpoPushMessage } from 'expo-server-sdk';
import nodemailer, { type Transporter } from 'nodemailer';
import type { NotificationJob, TransactionalEmailJob } from '@di/shared-types';
import type { WorkerContext } from '../context.js';

export interface Channels {
  sendEmail(to: string, subject: string, text: string): Promise<void>;
  sendPush(messages: ExpoPushMessage[]): Promise<{ token: string; ok: boolean; error?: string; unregistered?: boolean }[]>;
  emailConfigured: boolean;
}

export function createChannels(ctx: WorkerContext): Channels {
  let transport: Transporter | null = null;
  if (ctx.env.SMTP_URL) transport = nodemailer.createTransport(ctx.env.SMTP_URL);
  const expo = new Expo(ctx.env.EXPO_ACCESS_TOKEN ? { accessToken: ctx.env.EXPO_ACCESS_TOKEN } : {});
  return {
    emailConfigured: !!transport,
    async sendEmail(to, subject, text) {
      if (!transport) throw new Error('SMTP is not configured');
      await transport.sendMail({ from: ctx.env.EMAIL_FROM, to, subject, text });
    },
    async sendPush(messages) {
      const results: { token: string; ok: boolean; error?: string; unregistered?: boolean }[] = [];
      for (const chunk of expo.chunkPushNotifications(messages)) {
        const tickets = await expo.sendPushNotificationsAsync(chunk);
        tickets.forEach((t, i) => {
          const token = String(chunk[i]!.to);
          if (t.status === 'ok') results.push({ token, ok: true });
          else results.push({ token, ok: false, error: t.message, unregistered: t.details?.error === 'DeviceNotRegistered' });
        });
      }
      return results;
    },
  };
}

export async function runTransactionalEmail(ctx: WorkerContext, job: TransactionalEmailJob, channels: Channels) {
  if (!channels.emailConfigured) {
    ctx.log.warn({ to: job.to.replace(/(.).+@/, '$1***@') }, 'SMTP not configured; transactional email not sent');
    return { skipped: 'smtp not configured' };
  }
  await channels.sendEmail(job.to, job.subject, job.text);
  return { sent: true };
}

/**
 * Fan out an event to organization members according to their preferences.
 * Deduplication: (userId, dedupKey) is unique, so a repeated event creates nothing new.
 */
export async function runNotification(ctx: WorkerContext, job: NotificationJob, channels: Channels) {
  const members = await ctx.prisma.membership.findMany({
    where: { organizationId: job.organizationId, ...(job.userIds ? { userId: { in: job.userIds } } : {}) },
    include: { user: { include: { preferences: { where: { event: job.event } }, pushTokens: { where: { disabledAt: null } } } } },
  });
  let created = 0;
  for (const m of members) {
    const pref = m.user.preferences[0] ?? { email: true, push: true, inApp: true };
    if (!pref.email && !pref.push && !pref.inApp) continue;
    const existing = await ctx.prisma.notification.findUnique({ where: { userId_dedupKey: { userId: m.userId, dedupKey: job.dedupKey } } });
    if (existing) continue;
    const n = await ctx.prisma.notification.create({
      data: { organizationId: job.organizationId, userId: m.userId, event: job.event, title: job.title, body: job.body, link: job.link ?? null, dedupKey: job.dedupKey },
    });
    created++;

    if (pref.email) {
      const d = await ctx.prisma.notificationDelivery.create({ data: { notificationId: n.id, channel: 'EMAIL' } });
      try {
        if (!channels.emailConfigured) {
          await ctx.prisma.notificationDelivery.update({ where: { id: d.id }, data: { status: 'SKIPPED', error: 'SMTP not configured' } });
        } else {
          const url = job.link ? `${ctx.env.APP_URL}${job.link}` : ctx.env.APP_URL;
          await channels.sendEmail(m.user.email, job.title, `${job.body}\n\nView: ${url}\n\nManage notification preferences: ${ctx.env.APP_URL}/dashboard/settings`);
          await ctx.prisma.notificationDelivery.update({ where: { id: d.id }, data: { status: 'SENT', sentAt: new Date(), attempts: 1 } });
        }
      } catch (e) {
        await ctx.prisma.notificationDelivery.update({ where: { id: d.id }, data: { status: 'FAILED', attempts: 1, error: (e as Error).message.slice(0, 300) } });
      }
    }

    if (pref.push) {
      const tokens = m.user.pushTokens.filter((t) => Expo.isExpoPushToken(t.token));
      const d = await ctx.prisma.notificationDelivery.create({ data: { notificationId: n.id, channel: 'PUSH' } });
      if (!tokens.length) {
        await ctx.prisma.notificationDelivery.update({ where: { id: d.id }, data: { status: 'SKIPPED', error: 'No registered devices' } });
      } else {
        try {
          const results = await channels.sendPush(
            tokens.map((t) => ({ to: t.token, title: job.title, body: job.body.slice(0, 180), data: { link: job.link ?? null, notificationId: n.id }, sound: 'default', priority: 'high' })),
          );
          for (const r of results.filter((x) => x.unregistered)) await ctx.prisma.pushToken.updateMany({ where: { token: r.token }, data: { disabledAt: new Date() } });
          const ok = results.some((r) => r.ok);
          await ctx.prisma.notificationDelivery.update({
            where: { id: d.id },
            data: { status: ok ? 'SENT' : 'FAILED', attempts: 1, sentAt: ok ? new Date() : null, error: ok ? null : (results[0]?.error ?? 'push failed').slice(0, 300) },
          });
        } catch (e) {
          await ctx.prisma.notificationDelivery.update({ where: { id: d.id }, data: { status: 'FAILED', attempts: 1, error: (e as Error).message.slice(0, 300) } });
        }
      }
    }
  }
  return { recipients: members.length, created };
}
