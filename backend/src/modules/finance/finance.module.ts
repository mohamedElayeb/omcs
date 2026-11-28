import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Expense } from '../../entities/expense.entity';
import { Sale, SaleItem, Return, Order, OrderItem, StockLedger, Branch } from '../../entities';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';

@Module({
    imports: [TypeOrmModule.forFeature([Expense, Sale, SaleItem, Return, Order, OrderItem, StockLedger, Branch])],
    controllers: [FinanceController],
    providers: [FinanceService],
    exports: [FinanceService],
})
export class FinanceModule { }
