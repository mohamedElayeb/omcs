'use client';
import { useEffect, useState, useMemo } from 'react';
import { useAuthStore } from '../../lib/store';
import { closingsApi, branchesApi } from '../../lib/api';
import { useToast } from '../../components/Toast';
import { useTranslation } from '../../lib/i18n';

export default function ClosingsPage() {
    const { token, user } = useAuthStore();
    const toast = useToast();
    const { t } = useTranslation();
    const [closings, setClosings] = useState<any[]>([]);
    const [branches, setBranches] = useState<any[]>([]);
    const [selectedBranch, setSelectedBranch] = useState('');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!token) return;
        Promise.all([
            closingsApi.getHistory(token),
            branchesApi.findAll(token).catch(() => []),
        ]).then(([history, bList]) => {
            setClosings(history || []);
            setBranches(bList || []);
        }).catch(err => {
            toast.error(err.message || 'Failed to load daily closings');
        }).finally(() => {
            setLoading(false);
        });
    }, [token]);

    const fmt = (n: number) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const filteredClosings = useMemo(() => {
        if (!selectedBranch) return closings;
        return closings.filter(c => c.branchId === selectedBranch);
    }, [closings, selectedBranch]);

    if (loading) return <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>{t('common.loading')}</div>;

    if (user?.role !== 'OWNER' && user?.role !== 'MANAGER') {
        return <div style={{ textAlign: 'center', padding: 60, color: 'var(--red)' }}>{t('common.noPermission')}</div>;
    }

    return (
        <div>
            {/* ─── TOOLBAR ─── */}
            <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('common.filter')}:</span>
                    <select
                        className="form-input"
                        value={selectedBranch}
                        onChange={e => setSelectedBranch(e.target.value)}
                        style={{ padding: '6px 12px', minWidth: 180, fontSize: 13 }}
                    >
                        <option value="">{t('common.allBranches')}</option>
                        {branches.map(b => (
                            <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                    </select>
                </div>
                <div style={{ marginInlineStart: 'auto', color: 'var(--text-muted)', fontSize: 13 }}>
                    {filteredClosings.length} {t('nav.closings')}
                </div>
            </div>

            {/* Closings Table */}
            <div className="card">
                <div className="card-header">
                    <span className="card-title">{t('pageTitles.closings')}</span>
                </div>
                <div className="table-container">
                    <table>
                        <thead>
                            <tr>
                                <th>{t('common.date')}</th>
                                <th>{t('common.name') + ' الفرع'}</th>
                                <th>{t('pos.transactionCount')}</th>
                                <th>{t('pos.netSales')}</th>
                                <th>{t('pos.expectedCash')}</th>
                                <th>{t('pos.declaredCash')}</th>
                                <th>{t('pos.difference')}</th>
                                <th>{t('pos.totalProfit')}</th>
                                <th>{t('common.actions') || 'المسؤول'}</th>
                                <th>{t('common.notes')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredClosings.map(c => {
                                const diff = Number(c.difference) || 0;
                                return (
                                    <tr key={c.id}>
                                        <td style={{ fontWeight: 600 }}>{c.closingDate}</td>
                                        <td>{c.branch?.name || '—'}</td>
                                        <td>{c.transactionCount}</td>
                                        <td>{fmt(c.netSales)} {t('common.lyd')}</td>
                                        <td>{fmt(c.cashExpected)} {t('common.lyd')}</td>
                                        <td style={{ fontWeight: 600 }}>{fmt(c.cashDeclared)} {t('common.lyd')}</td>
                                        <td style={{
                                            fontWeight: 700,
                                            color: diff === 0 ? 'var(--text-primary)' : diff > 0 ? 'var(--green)' : 'var(--red)'
                                        }}>
                                            {diff > 0 ? '+' : ''}{fmt(diff)} {t('common.lyd')}
                                            {diff !== 0 && (
                                                <span style={{ fontSize: 10, marginInlineStart: 4, display: 'block' }}>
                                                    ({diff > 0 ? t('pos.surplus') : t('pos.shortage')})
                                                </span>
                                            )}
                                        </td>
                                        <td style={{ color: 'var(--green)' }}>{fmt(c.totalProfit)} {t('common.lyd')}</td>
                                        <td>
                                            <span style={{ fontSize: 12 }}>{c.closer?.fullName || '—'}</span>
                                        </td>
                                        <td style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={c.notes}>
                                            {c.notes || '—'}
                                        </td>
                                    </tr>
                                );
                            })}
                            {filteredClosings.length === 0 && (
                                <tr>
                                    <td colSpan={10} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>
                                        {t('common.noData')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
