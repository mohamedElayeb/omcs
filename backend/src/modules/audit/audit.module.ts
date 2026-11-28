import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditSession, AuditItem, Inventory, ProductVariant, SystemSetting, StockMovement, StockLedger } from '../../entities';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { EventsModule } from '../events/events.module';
import { ActivityLogModule } from '../activity-log/activity-log.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            AuditSession, AuditItem, Inventory, ProductVariant, SystemSetting, StockMovement, StockLedger,
        ]),
        EventsModule,
        ActivityLogModule,
    ],
    controllers: [AuditController],
    providers: [AuditService],
    exports: [AuditService],
})
export class AuditModule { }
