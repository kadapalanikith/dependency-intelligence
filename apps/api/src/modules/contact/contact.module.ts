import { Body, Controller, HttpCode, Inject, Module, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { emailSchema, z } from '@di/validation';
import { Public, ZodBody, ZodPipe, type AppRequest } from '../../common/http.js';
import { PRISMA, type Db } from '../../common/infra.module.js';

const contactSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email: emailSchema,
  topic: z.enum(['SALES', 'SUPPORT', 'SECURITY', 'OTHER']),
  message: z.string().trim().min(10).max(5000),
  /** Honeypot field: humans never fill it. */
  company: z.string().max(200).optional(),
});

@ApiTags('contact')
@Controller('contact')
export class ContactController {
  constructor(@Inject(PRISMA) private readonly prisma: Db) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 3600_000 } })
  @Post()
  @HttpCode(202)
  @ZodBody(contactSchema)
  async submit(@Body(new ZodPipe(contactSchema)) body: z.infer<typeof contactSchema>, @Req() req: AppRequest) {
    if (!body.company) {
      await this.prisma.contactMessage.create({ data: { name: body.name, email: body.email, topic: body.topic, message: body.message, ip: req.ip ?? null } });
    }
    return { received: true };
  }
}

@Module({ controllers: [ContactController] })
export class ContactModule {}
