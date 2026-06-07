import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../../common/enums';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(UserRole.OWNER, UserRole.MANAGER)
@Controller('api/users')
export class UsersController {
    constructor(private service: UsersService) { }

    @Get()
    findAll() { return this.service.findAll(); }

    @Get(':id')
    findOne(@Param('id') id: string) { return this.service.findOne(id); }

    @Post()
    create(@Body() data: any) { return this.service.create(data); }

    @Patch(':id')
    update(@Param('id') id: string, @Body() data: any) { return this.service.update(id, data); }

    @Delete(':id')
    deactivate(@Param('id') id: string) { return this.service.deactivate(id); }
}
