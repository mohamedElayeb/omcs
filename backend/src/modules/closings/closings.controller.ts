import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ClosingsService } from './closings.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../../common/enums';
import { User } from '../../entities';

@ApiTags('Daily Closings')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('api/daily-closings')
export class ClosingsController {
    constructor(private service: ClosingsService) { }

    @Get('current')
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    getCurrentSessionStatus(@Query('branchId') branchId: string, @Query('date') date: string) {
        return this.service.getCurrentSessionStatus(branchId, date);
    }

    @Post()
    @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.CASHIER)
    create(@Body() data: any, @CurrentUser() user: User) {
        return this.service.createClosing(data, user);
    }

    @Get()
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    getHistory(@Query('branchId') branchId?: string) {
        return this.service.getHistory(branchId);
    }
}
