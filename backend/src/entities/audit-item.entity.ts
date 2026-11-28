import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
} from 'typeorm';
import { AuditSession } from './audit-session.entity';
import { ProductVariant } from './product-variant.entity';

@Entity('audit_items')
export class AuditItem {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'session_id' })
    sessionId: string;

    @ManyToOne(() => AuditSession, (session) => session.items, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'session_id' })
    session: AuditSession;

    @Column({ name: 'variant_id' })
    variantId: string;

    @ManyToOne(() => ProductVariant)
    @JoinColumn({ name: 'variant_id' })
    variant: ProductVariant;

    @Column({ name: 'expected_qty', type: 'int', default: 0 })
    expectedQty: number;

    @Column({ name: 'counted_qty', type: 'int', default: 0 })
    countedQty: number;

    @Column({ type: 'int', default: 0 })
    discrepancy: number;

    @Column({ name: 'cost_price', type: 'decimal', precision: 12, scale: 3, nullable: true })
    costPrice: number;

    @Column({ name: 'sale_price', type: 'decimal', precision: 12, scale: 3, nullable: true })
    salePrice: number;

    @Column({ type: 'text', nullable: true })
    notes: string;

    @Column({ name: 'is_counted', type: 'boolean', default: false })
    isCounted: boolean;
}
