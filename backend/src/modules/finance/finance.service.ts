import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Expense, ExpenseCategory } from '../../entities/expense.entity';
import { Sale, SaleItem, Return, Order, OrderItem } from '../../entities';
import { StockLedger } from '../../entities/stock-ledger.entity';
import { Branch } from '../../entities/branch.entity';

@Injectable()
export class FinanceService {
    constructor(
        @InjectRepository(Expense) private expenseRepo: Repository<Expense>,
        @InjectRepository(Sale) private saleRepo: Repository<Sale>,
        @InjectRepository(SaleItem) private saleItemRepo: Repository<SaleItem>,
        @InjectRepository(Return) private returnRepo: Repository<Return>,
        @InjectRepository(Order) private orderRepo: Repository<Order>,
        @InjectRepository(OrderItem) private orderItemRepo: Repository<OrderItem>,
        @InjectRepository(StockLedger) private ledgerRepo: Repository<StockLedger>,
        @InjectRepository(Branch) private branchRepo: Repository<Branch>,
        private dataSource: DataSource,
    ) { }

    // ─── P&L Report ───────────────────────────────────────────
    async getPnL(from: string, to: string, branchId?: string) {
        const toEnd = to + ' 23:59:59';

        // 1. Sales (POS) — COMPLETED + PARTIAL_RETURN, NOT VOIDED
        const salesQb = this.dataSource.createQueryRunner().manager
            .createQueryBuilder()
            .select([
                'SUM(s.total) as gross_sales',
                'SUM(s.discount_amount) as discounts',
                'SUM(s.profit) as gross_profit_field',
                'COUNT(s.id) as sale_count',
            ])
            .from(Sale, 's')
            .where(`s.created_at BETWEEN '${from}' AND '${toEnd}'`)
            .andWhere(`s.status IN ('COMPLETED','PARTIAL_RETURN')`);
        if (branchId) salesQb.andWhere(`s.branch_id = '${branchId}'`);
        const salesRow = await salesQb.getRawOne().catch(() => null);

        // 2. COGS from sale_items (actual cost at time of sale)
        const cogsQb = this.dataSource.createQueryRunner().manager
            .createQueryBuilder()
            .select([
                'SUM(si.unit_cost * (si.quantity - COALESCE(si.qty_returned,0))) as cogs',
            ])
            .from(SaleItem, 'si')
            .innerJoin(Sale, 's', 's.id = si.sale_id')
            .where(`s.created_at BETWEEN '${from}' AND '${toEnd}'`)
            .andWhere(`s.status IN ('COMPLETED','PARTIAL_RETURN')`);
        if (branchId) cogsQb.andWhere(`s.branch_id = '${branchId}'`);
        const cogsRow = await cogsQb.getRawOne().catch(() => null);

        // 3. Refunds from completed returns
        const refundQb = this.dataSource.createQueryRunner().manager
            .createQueryBuilder()
            .select('SUM(r.refund_amount) as refunds')
            .from(Return, 'r')
            .where(`r.created_at BETWEEN '${from}' AND '${toEnd}'`)
            .andWhere(`r.status = 'COMPLETED'`);
        if (branchId) refundQb.andWhere(`r.branch_id = '${branchId}'`);
        const refundRow = await refundQb.getRawOne().catch(() => null);

        // 4. Inventory write-offs
        const lossQb = this.dataSource.createQueryRunner().manager
            .createQueryBuilder()
            .select([
                'SUM(sl.unit_cost * ABS(sl.qty_delta)) as loss_value',
                'SUM(ABS(sl.qty_delta)) as loss_qty',
                'sl.note',
            ])
            .from(StockLedger, 'sl')
            .where(`sl.movement_type = 'WRITE_OFF'`)
            .andWhere(`sl.created_at BETWEEN '${from}' AND '${toEnd}'`)
            .groupBy('sl.note');
        if (branchId) lossQb.andWhere(`sl.branch_id = '${branchId}'`);
        const lossRows: any[] = await lossQb.getRawMany().catch(() => [] as any[]);

        // Total loss value (some entries may have null unit_cost — fallback 0)
        const totalLossValue = lossRows.reduce((s: number, r: any) => s + Number(r.loss_value || 0), 0);
        const totalLossQty = lossRows.reduce((s: number, r: any) => s + Number(r.loss_qty || 0), 0);

        // 5. Expenses
        const expQb = this.expenseRepo
            .createQueryBuilder('e')
            .select(['e.category', 'SUM(e.amount) as total'])
            .where(`e.expense_date BETWEEN '${from.slice(0, 10)}' AND '${to.slice(0, 10)}'`)
            .groupBy('e.category');
        if (branchId) expQb.andWhere(`e.branch_id = '${branchId}'`);
        const expRows: any[] = await expQb.getRawMany().catch(() => [] as any[]);
        const totalExpenses = expRows.reduce((s: number, r: any) => s + Number(r.total || 0), 0);

        // 6. Build P&L
        const grossSales = Number(salesRow?.gross_sales || 0);
        const discounts = Number(salesRow?.discounts || 0);
        const refunds = Number(refundRow?.refunds || 0);
        const cogs = Number(cogsRow?.cogs || 0);
        const netSales = grossSales - refunds;
        const grossProfit = netSales - cogs;
        const netProfit = grossProfit - totalLossValue - totalExpenses;
        const margin = netSales > 0 ? (netProfit / netSales) * 100 : 0;

        return {
            from, to, branchId,
            grossSales,
            discounts,
            refunds,
            netSales,
            cogs,
            grossProfit,
            grossMargin: netSales > 0 ? (grossProfit / netSales) * 100 : 0,
            inventoryLosses: totalLossValue,
            inventoryLossQty: totalLossQty,
            expenses: totalExpenses,
            expensesByCategory: expRows.map((r: any) => ({ category: r.e_category, total: Number(r.total) })),
            netProfit,
            netMargin: margin,
            saleCount: Number(salesRow?.sale_count || 0),
        };
    }

    // ─── Loss Detail ───────────────────────────────────────────
    async getLosses(from: string, to: string, branchId?: string) {
        const toEnd = to + ' 23:59:59';
        const qb = this.ledgerRepo
            .createQueryBuilder('sl')
            .select([
                'sl.id', 'sl.qty_delta', 'sl.unit_cost', 'sl.note', 'sl.created_at',
                'sl.branch_id', 'sl.created_by',
                'pv.sku', 'pv.size', 'pv.color',
                'p.name as product_name',
                'b.name as branch_name',
                'u.name as creator_name',
            ])
            .from(StockLedger, 'sl')
            .leftJoin('product_variants', 'pv', 'pv.id = sl.variant_id')
            .leftJoin('products', 'p', 'p.id = pv.product_id')
            .leftJoin('branches', 'b', 'b.id = sl.branch_id')
            .leftJoin('users', 'u', 'u.id = sl.created_by')
            .where(`sl.movement_type = 'WRITE_OFF'`)
            .andWhere(`sl.created_at BETWEEN '${from}' AND '${toEnd}'`)
            .orderBy('sl.created_at', 'DESC');
        if (branchId) qb.andWhere(`sl.branch_id = '${branchId}'`);
        const rows = await qb.getRawMany().catch(() => []);

        // Group by reason
        const byReason: Record<string, { qty: number; value: number }> = {};
        rows.forEach((r: any) => {
            const note = r.sl_note || 'أخرى';
            const m = note.match(/^\[([^\]]+)\]/);
            const reason = m ? m[1] : note;
            if (!byReason[reason]) byReason[reason] = { qty: 0, value: 0 };
            byReason[reason].qty += Math.abs(Number(r.sl_qty_delta || 0));
            byReason[reason].value += Math.abs(Number(r.sl_qty_delta || 0)) * Number(r.sl_unit_cost || 0);
        });

        return { rows, byReason, total: rows.length };
    }

    // ─── Expenses CRUD ─────────────────────────────────────────
    async listExpenses(from: string, to: string, branchId?: string) {
        const qb = this.expenseRepo.createQueryBuilder('e')
            .leftJoinAndSelect('e.branch', 'b')
            .leftJoinAndSelect('e.creator', 'u')
            .where(`e.expense_date BETWEEN '${from}' AND '${to}'`)
            .orderBy('e.expense_date', 'DESC')
            .addOrderBy('e.created_at', 'DESC');
        if (branchId) qb.andWhere(`e.branch_id = '${branchId}'`);
        return qb.getMany();
    }

    async createExpense(data: Partial<Expense>, userId: string): Promise<Expense> {
        const exp = this.expenseRepo.create({ ...data, createdBy: userId });
        return this.expenseRepo.save(exp);
    }

    async deleteExpense(id: string): Promise<void> {
        await this.expenseRepo.delete(id);
    }
}
