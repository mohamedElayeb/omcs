import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DailyClosing, Sale, Return } from '../../entities';
import { ClosingsController } from './closings.controller';
import { ClosingsService } from './closings.service';

@Module({
  imports: [TypeOrmModule.forFeature([DailyClosing, Sale, Return])],
  controllers: [ClosingsController],
  providers: [ClosingsService],
  exports: [ClosingsService],
})
export class ClosingsModule {}
