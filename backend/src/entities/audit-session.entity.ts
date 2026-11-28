import {
    Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
    UpdateDateColumn, ManyToOne, JoinColumn, OneToMany,
} from 'typeorm';
import { AuditStatus } from '../common/enums';
import { Branch } from './branch.entity';
import { User } from './user.entity';
import { AuditItem } from './audit-item.entity';

@Entity('audit_sessions')
export class AuditSession {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'branch_id' })
    branchId: string;

    @ManyToOne(() => Branch)
    @JoinColumn({ name: 'branch_id' })
    branch: Branch;

    @Column({ length: 150 })
    name: string;

    @Column({ type: 'enum', enum: AuditStatus, default: AuditStatus.DRAFT })
    status: AuditStatus;

    @Column({ name: 'started_at', type: 'timestamp', nullable: true })
    startedAt: Date;

    @Column({ name: 'completed_at', type: 'timestamp', nullable: true })
    completedAt: Date;

    @Column({ name: 'created_by', nullable: true })
    createdBy: string;

    @ManyToOne(() => User, { nullable: true })
    @JoinColumn({ name: 'created_by' })
    creator: User;

    @Column({ name: 'approved_by', nullable: true })
    approvedBy: string;

    @ManyToOne(() => User, { nullable: true })
    @JoinColumn({ name: 'approved_by' })
    approver: User;

    @OneToMany(() => AuditItem, (item) => item.session)
    items: AuditItem[];

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;
}
