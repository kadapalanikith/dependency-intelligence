import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  createOrganizationSchema,
  listQuerySchema,
  updateMemberSchema,
  updateOrganizationSchema,
  type CreateInvitationInput,
  type CreateOrganizationInput,
} from '@di/validation';
import type { z } from 'zod';
import { CurrentUser, Org, RequireRole, ZodBody, ZodPipe, ZodQuery, type AuthedUser, type OrgContext } from '../../common/http.js';
import { OrganizationsService } from './organizations.service.js';

@ApiTags('organizations')
@Controller()
export class OrganizationsController {
  constructor(private readonly orgs: OrganizationsService) {}

  @Get('orgs')
  list(@CurrentUser() user: AuthedUser) {
    return this.orgs.listForUser(user.id);
  }

  @Post('orgs')
  @ZodBody(createOrganizationSchema)
  create(@CurrentUser() user: AuthedUser, @Body(new ZodPipe(createOrganizationSchema)) body: CreateOrganizationInput) {
    return this.orgs.create(user.id, body);
  }

  @Get('orgs/:orgId')
  get(@Org() ctx: OrgContext) {
    return this.orgs.get(ctx);
  }

  @Patch('orgs/:orgId')
  @RequireRole('ADMIN')
  @ZodBody(updateOrganizationSchema)
  rename(@Org() ctx: OrgContext, @Body(new ZodPipe(updateOrganizationSchema)) body: z.infer<typeof updateOrganizationSchema>) {
    return this.orgs.rename(ctx, body.name);
  }

  @Delete('orgs/:orgId')
  @RequireRole('OWNER')
  @HttpCode(204)
  remove(@Org() ctx: OrgContext) {
    return this.orgs.remove(ctx);
  }

  @Get('orgs/:orgId/members')
  members(@Org() ctx: OrgContext) {
    return this.orgs.members(ctx);
  }

  @Patch('orgs/:orgId/members/:userId')
  @RequireRole('ADMIN')
  @ZodBody(updateMemberSchema)
  updateMember(@Org() ctx: OrgContext, @Param('userId') userId: string, @Body(new ZodPipe(updateMemberSchema)) body: z.infer<typeof updateMemberSchema>) {
    return this.orgs.updateMemberRole(ctx, userId, body.role);
  }

  /** VIEWER may call this to leave; removing others is checked in the service (ADMIN+). */
  @Delete('orgs/:orgId/members/:userId')
  @RequireRole('VIEWER')
  @HttpCode(204)
  removeMember(@Org() ctx: OrgContext, @Param('userId') userId: string) {
    return this.orgs.removeMember(ctx, userId);
  }

  @Get('orgs/:orgId/invitations')
  @RequireRole('ADMIN')
  invitations(@Org() ctx: OrgContext) {
    return this.orgs.invitations(ctx);
  }

  @Post('orgs/:orgId/invitations')
  @RequireRole('ADMIN')
  @ZodBody(createInvitationSchema)
  invite(@Org() ctx: OrgContext, @Body(new ZodPipe(createInvitationSchema)) body: CreateInvitationInput) {
    return this.orgs.invite(ctx, body);
  }

  @Delete('orgs/:orgId/invitations/:id')
  @RequireRole('ADMIN')
  @HttpCode(204)
  revoke(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.orgs.revokeInvitation(ctx, id);
  }

  @Post('invitations/accept')
  @HttpCode(200)
  @ZodBody(acceptInvitationSchema)
  accept(@CurrentUser() user: AuthedUser, @Body(new ZodPipe(acceptInvitationSchema)) body: z.infer<typeof acceptInvitationSchema>) {
    return this.orgs.accept(user.id, body.token);
  }

  @Get('orgs/:orgId/audit-logs')
  @RequireRole('ADMIN')
  @ZodQuery(listQuerySchema)
  audit(@Org() ctx: OrgContext, @Query(new ZodPipe(listQuerySchema)) q: z.infer<typeof listQuerySchema>) {
    return this.orgs.auditLog(ctx, q.page, q.pageSize);
  }
}
