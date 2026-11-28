import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../../common/enums';
import { User } from '../../entities';

@ApiTags('Audit')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('api/audit')
export class AuditController {
    constructor(private service: AuditService) { }

    @Post('sessions')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    create(@Body() data: { branchId: string; name: string }, @CurrentUser() user: User) {
        return this.service.createSession(data.branchId, data.name, user.id);
    }

    @Get('sessions')
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    findAll(@Query('branchId') branchId?: string) {
        return this.service.findAll(branchId);
    }

    @Get('sessions/active/:branchId')
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    getActive(@Param('branchId') branchId: string) {
        return this.service.getActiveSession(branchId);
    }

    @Get('sessions/:id')
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    findOne(@Param('id') id: string) {
        return this.service.findOne(id);
    }

    @Post('sessions/:id/start')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    start(@Param('id') id: string, @CurrentUser() user: User) {
        return this.service.startSession(id, user.id);
    }

    @Post('sessions/:id/scan')
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    scan(
        @Param('id') id: string,
        @Body() data: { barcode: string; quantity?: number },
        @CurrentUser() user: User,
    ) {
        return this.service.scanBarcode(id, data.barcode, data.quantity || 1, user.id);
    }

    @Patch('sessions/:id/items/:variantId')
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    updateItemCount(
        @Param('id') id: string,
        @Param('variantId') variantId: string,
        @Body() data: { countedQty: number; notes?: string },
        @CurrentUser() user: User,
    ) {
        return this.service.updateItemCount(id, variantId, data.countedQty, data.notes || '', user.id);
    }

    @Post('sessions/:id/submit')
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    submit(@Param('id') id: string, @CurrentUser() user: User) {
        return this.service.submitSession(id, user.id);
    }

    @Post('sessions/:id/approve')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    approve(@Param('id') id: string, @CurrentUser() user: User) {
        return this.service.approveSession(id, user.id);
    }

    @Post('sessions/:id/cancel')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    cancel(@Param('id') id: string, @CurrentUser() user: User) {
        return this.service.cancelSession(id, user.id);
    }

    @Post('sessions/:id/pause')
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    pause(@Param('id') id: string, @CurrentUser() user: User) {
        return this.service.pauseSession(id, user.id);
    }

    @Post('sessions/:id/resume')
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    resume(@Param('id') id: string, @CurrentUser() user: User) {
        return this.service.resumeSession(id, user.id);
    }

    @Post('sessions/:id/zero-uncounted')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    zeroUncounted(@Param('id') id: string, @CurrentUser() user: User) {
        return this.service.zeroUncounted(id, user.id);
    }

    @Post('sessions/:id/match-remaining')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    matchRemaining(@Param('id') id: string, @CurrentUser() user: User) {
        return this.service.matchRemaining(id, user.id);
    }
}
