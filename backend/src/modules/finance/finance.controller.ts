import { Controller, Get, Post, Delete, Query, Body, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { FinanceService } from './finance.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../../common/enums';
import { User } from '../../entities';

@ApiTags('Finance')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('api/finance')
export class FinanceController {
    constructor(private service: FinanceService) { }

    @Get('pnl')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    getPnL(
        @Query('from') from: string,
        @Query('to') to: string,
        @Query('branchId') branchId: string,
    ) {
        const today = new Date().toISOString().slice(0, 10);
        return this.service.getPnL(from || today, to || today, branchId || undefined);
    }

    @Get('losses')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    getLosses(
        @Query('from') from: string,
        @Query('to') to: string,
        @Query('branchId') branchId: string,
    ) {
        const today = new Date().toISOString().slice(0, 10);
        return this.service.getLosses(from || today, to || today, branchId || undefined);
    }

    @Get('expenses')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    listExpenses(
        @Query('from') from: string,
        @Query('to') to: string,
        @Query('branchId') branchId: string,
    ) {
        const today = new Date().toISOString().slice(0, 10);
        return this.service.listExpenses(from || today, to || today, branchId || undefined);
    }

    @Post('expenses')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    createExpense(@Body() data: any, @CurrentUser() user: User) {
        return this.service.createExpense(data, user.id);
    }

    @Delete('expenses/:id')
    @Roles(UserRole.OWNER, UserRole.MANAGER)
    deleteExpense(@Param('id') id: string) {
        return this.service.deleteExpense(id);
    }
}
