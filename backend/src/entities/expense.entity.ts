import {
    Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
    ManyToOne, JoinColumn,
} from 'typeorm';
import { Branch } from './branch.entity';
import { User } from './user.entity';

export enum ExpenseCategory {
    RENT = 'RENT',
    SALARY = 'SALARY',
    UTILITIES = 'UTILITIES',
    TELECOM = 'TELECOM',
    SHIPPING_CUSTOMS = 'SHIPPING_CUSTOMS',
    MARKETING = 'MARKETING',
    MAINTENANCE = 'MAINTENANCE',
    OTHER = 'OTHER',
}

@Entity('expenses')
export class Expense {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'branch_id', nullable: true })
    branchId: string;

    @ManyToOne(() => Branch, { nullable: true })
    @JoinColumn({ name: 'branch_id' })
    branch: Branch;

    @Column({ type: 'enum', enum: ExpenseCategory, default: ExpenseCategory.OTHER })
    category: ExpenseCategory;

    @Column({ type: 'decimal', precision: 14, scale: 3 })
    amount: number;

    @Column({ name: 'expense_date', type: 'date' })
    expenseDate: string;

    @Column({ nullable: true })
    note: string;

    @Column({ name: 'created_by', nullable: true })
    createdBy: string;

    @ManyToOne(() => User, { nullable: true })
    @JoinColumn({ name: 'created_by' })
    creator: User;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;
}
