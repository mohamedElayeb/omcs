import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DailyClosing, Sale, Return } from '../../entities';
import { User } from '../../entities';

@Injectable()
export class ClosingsService {
    constructor(
        @InjectRepository(DailyClosing) private closingRepo: Repository<DailyClosing>,
        @InjectRepository(Sale) private saleRepo: Repository<Sale>,
        @InjectRepository(Return) private returnRepo: Repository<Return>,
    ) { }

    async getCurrentSessionStatus(branchId: string, dateStr: string) {
        // Query completed sales on dateStr for branchId
        const sales = await this.saleRepo.createQueryBuilder('s')
            .where('s.branchId = :branchId', { branchId })
            .andWhere("s.status IN ('COMPLETED', 'PARTIAL_RETURN', 'REFUNDED')")
            .andWhere("DATE(s.created_at) = :date", { date: dateStr })
            .getMany();

        // Query completed returns on dateStr for branchId
        const returns = await this.returnRepo.createQueryBuilder('r')
            .where('r.branchId = :branchId', { branchId })
            .andWhere("r.status = 'COMPLETED'")
            .andWhere("DATE(r.created_at) = :date", { date: dateStr })
            .getMany();

        let totalSales = 0;
        let totalReturns = 0;
        let cashSales = 0;
        let cardSales = 0;
        let bankSales = 0;
        let deliverySales = 0;
        let totalProfit = 0;

        for (const s of sales) {
            const saleTotal = Number(s.total) || 0;
            totalSales += saleTotal;
            totalProfit += Number(s.profit) || 0;

            const splitAmt = Number(s.splitPaymentAmount) || 0;
            const mainAmt = saleTotal - splitAmt;

            // Process main payment method
            if (s.paymentMethod === 'CASH') {
                cashSales += mainAmt;
            } else if (s.paymentMethod === 'CARD') {
                cardSales += mainAmt;
            } else if (s.paymentMethod === 'BANK_TRANSFER') {
                bankSales += mainAmt;
            } else if (s.paymentMethod === 'DELIVERY') {
                deliverySales += mainAmt;
            }

            // Process split payment method
            if (splitAmt > 0 && s.splitPaymentMethod) {
                if (s.splitPaymentMethod === 'CASH') {
                    cashSales += splitAmt;
                } else if (s.splitPaymentMethod === 'CARD') {
                    cardSales += splitAmt;
                } else if (s.splitPaymentMethod === 'BANK_TRANSFER') {
                    bankSales += splitAmt;
                } else if (s.splitPaymentMethod === 'DELIVERY') {
                    deliverySales += splitAmt;
                }
            }
        }

        let cashReturns = 0;
        let cardReturns = 0;
        let bankReturns = 0;

        for (const r of returns) {
            const refundAmt = Number(r.refundAmount) || 0;
            totalReturns += refundAmt;

            if (r.refundMethod === 'CASH') {
                cashReturns += refundAmt;
            } else if (r.refundMethod === 'CARD') {
                cardReturns += refundAmt;
            } else if (r.refundMethod === 'TRANSFER') {
                bankReturns += refundAmt;
            }
        }

        const netSales = totalSales - totalReturns;
        const cashExpected = cashSales - cashReturns;

        return {
            date: dateStr,
            totalSales,
            totalReturns,
            netSales,
            cashSales,
            cardSales,
            bankSales,
            deliverySales,
            cashReturns,
            cardReturns,
            bankReturns,
            cashExpected,
            totalProfit,
            transactionCount: sales.length,
        };
    }

    async createClosing(dto: { branchId: string; date: string; cashDeclared: number; notes?: string }, user: User) {
        const dateStr = dto.date;
        
        // Check if already closed for this date & branch
        const existing = await this.closingRepo.findOne({
            where: { branchId: dto.branchId, closingDate: dateStr }
        });
        if (existing) {
            throw new BadRequestException(`Today's session (${dateStr}) has already been closed for this branch.`);
        }

        const status = await this.getCurrentSessionStatus(dto.branchId, dateStr);

        const cashDeclared = Number(dto.cashDeclared) || 0;
        const cashExpected = status.cashExpected;
        const difference = cashDeclared - cashExpected;

        const closing = this.closingRepo.create({
            branchId: dto.branchId,
            closedBy: user.id,
            closingDate: dateStr,
            totalSales: status.totalSales,
            totalReturns: status.totalReturns,
            netSales: status.netSales,
            totalProfit: status.totalProfit,
            transactionCount: status.transactionCount,
            cashDeclared,
            cashExpected,
            difference,
            notes: dto.notes || '',
        });

        return this.closingRepo.save(closing);
    }

    async getHistory(branchId?: string) {
        const qb = this.closingRepo.createQueryBuilder('c')
            .leftJoinAndSelect('c.closer', 'u')
            .leftJoinAndSelect('c.branch', 'b')
            .orderBy('c.closingDate', 'DESC');

        if (branchId) {
            qb.where('c.branchId = :branchId', { branchId });
        }

        return qb.getMany();
    }
}
