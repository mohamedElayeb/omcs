import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from '../../entities';

@Injectable()
export class UsersService {
    constructor(@InjectRepository(User) private repo: Repository<User>) { }

    findAll() {
        return this.repo.find({
            relations: ['branch'],
            select: ['id', 'email', 'username', 'fullName', 'role', 'branchId', 'isActive', 'createdAt', 'permissions', 'overridePin'],
            order: { createdAt: 'DESC' },
        });
    }

    async findOne(id: string) {
        const user = await this.repo.findOne({ where: { id }, relations: ['branch'] });
        if (!user) throw new NotFoundException('User not found');
        return user;
    }

    private normalizeUsername(u?: string | null): string | null {
        const v = (u || '').trim().toLowerCase();
        return v ? v : null;
    }

    private async assertUsernameFree(username: string | null, excludeId?: string) {
        if (!username) return;
        const taken = await this.repo.findOne({ where: { username } });
        if (taken && taken.id !== excludeId) throw new ConflictException('Username already taken');
    }

    async create(data: { email: string; username?: string; password: string; fullName: string; role: string; branchId?: string; overridePin?: string }) {
        const exists = await this.repo.findOne({ where: { email: data.email } });
        if (exists) throw new ConflictException('Email already registered');
        const username = this.normalizeUsername(data.username);
        await this.assertUsernameFree(username);
        const hash = await bcrypt.hash(data.password, 10);
        const user = this.repo.create({
            email: data.email, username, passwordHash: hash,
            fullName: data.fullName, role: data.role as any,
            branchId: data.branchId,
            overridePin: data.overridePin || undefined,
        });
        const saved = await this.repo.save(user);
        return this.findOne(saved.id);
    }

    async update(id: string, data: Partial<User> & { password?: string }) {
        await this.findOne(id);
        if ('username' in data) {
            data.username = this.normalizeUsername(data.username);
            await this.assertUsernameFree(data.username, id);
        }
        if (data.password) {
            (data as any).passwordHash = await bcrypt.hash(data.password, 10);
            delete data.password;
        }
        await this.repo.update(id, data);
        return this.findOne(id);
    }

    async deactivate(id: string) {
        await this.repo.update(id, { isActive: false });
        return { message: 'User deactivated' };
    }
}
