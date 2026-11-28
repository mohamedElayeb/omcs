#!/usr/bin/env python3
"""Rewrite finance page with clean UTF-8 encoding."""
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

content = '''\
'use client';
import { useEffect, useState, useCallback } from 'react';
import { useAuthStore } from '../../lib/store';
import { financeApi, branchesApi } from '../../lib/api';
import { useToast } from '../../components/Toast';

// ─── Helpers ───────────────────────────────────────────────────
const fmt = (n: number, dec = 2) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const pct = (n: number) => `${Number(n || 0).toFixed(1)}%`;

const PERIODS = [
    { label: 'اليوم', value: 'day' },
    { label: 'هذا الأسبوع', value: 'week' },
    { label: 'هذا الشهر', value: 'month' },
    { label: 'مخصص', value: 'custom' },
] as const;

const EXP_CATEGORIES: Record<string, string> = {
    RENT: 'إيجار', SALARY: 'رواتب', ELECTRICITY: 'كهرباء',
    WATER: 'ماء', TRANSPORT: 'نقل', MAINTENANCE: 'صيانة',
    MARKETING: 'تسويق', OTHER: 'أخرى',
};

function getRange(period: string): { from: string; to: string } {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (period === 'day') return { from: fmt(now), to: fmt(now) };
    if (period === 'week') {
        const mon = new Date(now); mon.setDate(now.getDate() - now.getDay() + 1);
        return { from: fmt(mon), to: fmt(now) };
    }
    if (period === 'month') {
        const first = new Date(now.getFullYear(), now.getMonth(), 1);
        return { from: fmt(first), to: fmt(now) };
    }
    return { from: fmt(now), to: fmt(now) };
}

// ─── KPI card ──────────────────────────────────────────────────
function KpiCard({ label, value, sub, color, big }: { label: string; value: string; sub?: string; color?: string; big?: boolean }) {
    return (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}>{label}</span>
            <div style={{ fontSize: big ? 22 : 18, fontWeight: 800, color: color || 'var(--text-primary)', letterSpacing: -0.5 }}>{value}</div>
            {sub && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{sub}</span>}
        </div>
    );
}

// ─── Waterfall row ─────────────────────────────────────────────
function PnlRow({ label, value, indent, color, bold, border, big }: { label: string; value: number; indent?: boolean; color?: string; bold?: boolean; border?: boolean; big?: boolean }) {
    const c = color || (value < 0 ? '#ef4444' : 'var(--text-primary)');
    return (
        <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '10px 16px', marginInlineStart: indent ? 20 : 0,
            borderTop: border ? '1px solid var(--border)' : undefined,
            fontWeight: bold ? 700 : 400, fontSize: big ? 17 : bold ? 15 : 13,
        }}>
            <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
            <span style={{ color: c, fontFamily: 'monospace' }}>{value < 0 ? '−' : ''}{fmt(Math.abs(value))} د.ل</span>
        </div>
    );
}

// ─── Main Page ─────────────────────────────────────────────────
export default function FinancePage() {
    const { token } = useAuthStore();
    const toast = useToast();

    const [tab, setTab] = useState<'pnl' | 'losses' | 'expenses'>('pnl');
    const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'custom'>('month');
    const [customFrom, setCustomFrom] = useState('');
    const [customTo, setCustomTo] = useState('');
    const [branchId, setBranchId] = useState('');
    const [branches, setBranches] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);

    const [pnl, setPnl] = useState<any>(null);
    const [losses, setLosses] = useState<any>(null);
    const [expenses, setExpenses] = useState<any[]>([]);

    const [expForm, setExpForm] = useState({ category: 'OTHER', amount: '', note: '', branchId: '', expense_date: new Date().toISOString().slice(0, 10) });
    const [addingExp, setAddingExp] = useState(false);

    useEffect(() => {
        if (token) branchesApi.findAll(token).then(setBranches).catch(() => { });
    }, [token]);

    const load = useCallback(async () => {
        if (!token) return;
        setLoading(true);
        try {
            const { from, to } = period === 'custom'
                ? { from: customFrom, to: customTo }
                : getRange(period);
            if (!from || !to) return;
            const bid = branchId || undefined;
            if (tab === 'pnl') setPnl(await financeApi.pnl(token, from, to, bid));
            else if (tab === 'losses') setLosses(await financeApi.losses(token, from, to, bid));
            else setExpenses(await financeApi.expenses(token, from, to, bid));
        } catch (e: any) {
            toast.error(e.message || 'خطأ في تحميل البيانات');
        } finally {
            setLoading(false);
        }
    }, [token, tab, period, customFrom, customTo, branchId]);

    useEffect(() => { load(); }, [load]);

    const addExpense = async () => {
        if (!token || !expForm.amount) return;
        setAddingExp(true);
        try {
            await financeApi.createExpense(token, { ...expForm, amount: Number(expForm.amount), branchId: expForm.branchId || null });
            toast.success('تم إضافة المصروف');
            setExpForm(f => ({ ...f, amount: '', note: '' }));
            load();
        } catch (e: any) { toast.error(e.message); }
        finally { setAddingExp(false); }
    };

    const delExpense = async (id: string) => {
        if (!token) return;
        try { await financeApi.deleteExpense(token, id); load(); }
        catch (e: any) { toast.error(e.message); }
    };

    const netProfitColor = pnl ? (pnl.netProfit >= 0 ? '#22c55e' : '#ef4444') : 'var(--text-primary)';

    return (
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 1100, margin: '0 auto' }}>
            {/* ── Header ── */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>📊 المالية</h1>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <select className="form-input" style={{ width: 160 }} value={branchId} onChange={e => setBranchId(e.target.value)}>
                        <option value="">كل الفروع</option>
                        {branches.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                </div>
            </div>

            {/* ── Period tabs ── */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {PERIODS.map(p => (
                    <button key={p.value} className={`btn btn-sm ${period === p.value ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setPeriod(p.value as any)}>{p.label}</button>
                ))}
                {period === 'custom' && (
                    <>
                        <input type="date" className="form-input" style={{ width: 140 }} value={customFrom} onChange={e => setCustomFrom(e.target.value)} />
                        <input type="date" className="form-input" style={{ width: 140 }} value={customTo} onChange={e => setCustomTo(e.target.value)} />
                    </>
                )}
                <button className="btn btn-sm btn-secondary" onClick={load}>🔄 تحديث</button>
            </div>

            {/* ── Section tabs ── */}
            <div style={{ display: 'flex', gap: 0, borderBottom: '2px solid var(--border)' }}>
                {([['pnl', '📈 الأرباح والخسائر'], ['losses', '📦 خسائر المخزون'], ['expenses', '💸 المصروفات']] as const).map(([t, label]) => (
                    <button key={t} onClick={() => setTab(t)}
                        style={{
                            padding: '8px 18px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: tab === t ? 700 : 400,
                            borderBottom: tab === t ? '2px solid var(--gold)' : '2px solid transparent',
                            marginBottom: -2, color: tab === t ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: 14,
                        }}>{label}</button>
                ))}
            </div>

            {loading && <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>⏳ جاري التحميل...</div>}

            {/* ══════════════ P&L TAB ══════════════ */}
            {!loading && tab === 'pnl' && pnl && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {/* KPI Row */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 12 }}>
                        <KpiCard label="صافي المبيعات" value={`${fmt(pnl.netSales)} د.ل`} sub={`${pnl.salesCount} عملية بيع`} color="var(--gold)" />
                        <KpiCard label="إجمالي الربح" value={`${fmt(pnl.grossProfit)} د.ل`} sub={`هامش ${pct(pnl.grossMargin)}`} color="#3b82f6" />
                        <KpiCard big label="صافي الربح" value={`${fmt(pnl.netProfit)} د.ل`} sub={`الهامش ${pct(pnl.netMargin)}`} color={netProfitColor} />
                        <KpiCard label="خسائر المخزون" value={`${fmt(pnl.inventoryLosses)} د.ل`} sub={`${pnl.inventoryLossQty} قطعة`} color="#f59e0b" />
                        <KpiCard label="إجمالي المصروفات" value={`${fmt(pnl.expenses)} د.ل`} color="#8b5cf6" />
                    </div>
                    {/* Waterfall */}
                    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
                        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', fontWeight: 700, fontSize: 14 }}>📋 بيان الأرباح والخسائر التنازلي</div>
                        <PnlRow label="إجمالي المبيعات الخام" value={pnl.grossSales} />
                        <PnlRow label="− الخصومات" value={-pnl.discounts} indent color="#6b7280" />
                        <PnlRow label="− المرتجعات" value={-pnl.refunds} indent color="#6b7280" />
                        <PnlRow label="= صافي المبيعات الصافي" value={pnl.netSales} bold border color="var(--gold)" />
                        <PnlRow label="− تكلفة البضاعة المباعة (COGS)" value={-pnl.cogs} color="#6b7280" />
                        <PnlRow label="= إجمالي الربح" value={pnl.grossProfit} bold border color="#3b82f6" />
                        <PnlRow label={`− خسائر المخزون (${pnl.inventoryLossQty} قطعة)`} value={-pnl.inventoryLosses} color="#f59e0b" />
                        <PnlRow label="− المصروفات" value={-pnl.expenses} color="#8b5cf6" />
                        {pnl.expenseBreakdown?.map((r: any) => (
                            <PnlRow key={r.category} label={`  ${EXP_CATEGORIES[r.category] || r.category}`} value={-r.total} indent color="#8b5cf6" />
                        ))}
                        <PnlRow label="= صافي الربح" value={pnl.netProfit} bold border big color={netProfitColor} />
                    </div>
                </div>
            )}

            {/* ══════════════ LOSSES TAB ══════════════ */}
            {!loading && tab === 'losses' && losses && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))', gap: 12 }}>
                        <KpiCard label="إجمالي الخسارة" value={`${fmt(losses.totalValue)} د.ل`} color="#ef4444" />
                        <KpiCard label="عدد القطع" value={String(losses.totalQty)} color="#f59e0b" />
                        <KpiCard label="عدد الحوادث" value={String(losses.rows?.length || 0)} />
                    </div>
                    <div className="table-container">
                        <table>
                            <thead>
                                <tr>
                                    <th>السبب</th>
                                    <th>الكمية</th>
                                    <th>الخسارة (د.ل)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(losses.rows || []).map((r: any, i: number) => (
                                    <tr key={i}>
                                        <td>{r.note || '—'}</td>
                                        <td>{r.qty}</td>
                                        <td style={{ color: '#ef4444', fontFamily: 'monospace' }}>{fmt(r.value)}</td>
                                    </tr>
                                ))}
                                {(!losses.rows || losses.rows.length === 0) && (
                                    <tr><td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>لا توجد خسائر في هذه الفترة ✅</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* ══════════════ EXPENSES TAB ══════════════ */}
            {!loading && tab === 'expenses' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {/* Add expense form */}
                    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, padding: 16 }}>
                        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>➕ إضافة مصروف</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))', gap: 10 }}>
                            <div>
                                <label className="form-label">التصنيف</label>
                                <select className="form-input" value={expForm.category} onChange={e => setExpForm(f => ({ ...f, category: e.target.value }))}>
                                    {Object.entries(EXP_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="form-label">المبلغ (د.ل)</label>
                                <input className="form-input" type="number" value={expForm.amount} onChange={e => setExpForm(f => ({ ...f, amount: e.target.value }))} placeholder="0.000" />
                            </div>
                            <div>
                                <label className="form-label">التاريخ</label>
                                <input type="date" className="form-input" value={expForm.expense_date} onChange={e => setExpForm(f => ({ ...f, expense_date: e.target.value }))} />
                            </div>
                            <div>
                                <label className="form-label">الفرع</label>
                                <select className="form-input" value={expForm.branchId} onChange={e => setExpForm(f => ({ ...f, branchId: e.target.value }))}>
                                    <option value="">— كل الفروع —</option>
                                    {branches.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
                                </select>
                            </div>
                            <div style={{ gridColumn: 'span 2' }}>
                                <label className="form-label">ملاحظة</label>
                                <input className="form-input" value={expForm.note} onChange={e => setExpForm(f => ({ ...f, note: e.target.value }))} placeholder="وصف اختياري" />
                            </div>
                        </div>
                        <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={addExpense} disabled={addingExp || !expForm.amount}>
                            {addingExp ? '⏳...' : '✅ حفظ المصروف'}
                        </button>
                    </div>

                    {/* Totals */}
                    {expenses.length > 0 && (
                        <div style={{ display: 'flex', gap: 12 }}>
                            <KpiCard label="إجمالي المصروفات" value={`${fmt(expenses.reduce((s: number, e: any) => s + Number(e.amount), 0))} د.ل`} color="#8b5cf6" />
                            <KpiCard label="عدد القيود" value={String(expenses.length)} />
                        </div>
                    )}

                    {/* Expenses table */}
                    <div className="table-container">
                        <table>
                            <thead>
                                <tr><th>التاريخ</th><th>التصنيف</th><th>الفرع</th><th>الملاحظة</th><th>المبلغ</th><th></th></tr>
                            </thead>
                            <tbody>
                                {expenses.map((e: any) => (
                                    <tr key={e.id}>
                                        <td style={{ fontSize: 12 }}>{e.expense_date?.slice(0, 10)}</td>
                                        <td><span className="badge">{EXP_CATEGORIES[e.category] || e.category}</span></td>
                                        <td style={{ fontSize: 12 }}>{e.branch?.name || '—'}</td>
                                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.note || '—'}</td>
                                        <td style={{ fontFamily: 'monospace', color: '#8b5cf6' }}>{fmt(e.amount)} د.ل</td>
                                        <td>
                                            <button onClick={() => delExpense(e.id)}
                                                style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 15 }}>🗑</button>
                                        </td>
                                    </tr>
                                ))}
                                {expenses.length === 0 && (
                                    <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>لا توجد مصروفات في هذه الفترة</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
'''

out_path = r'frontend\src\app\finance\page.tsx'
with open(out_path, 'w', encoding='utf-8', newline='\n') as f:
    f.write(content)

# verify
with open(out_path, 'rb') as f:
    head = f.read(10)
print('First bytes:', head[:3].hex(), '(no BOM expected: 277573 means quote-u-s)')
with open(out_path, encoding='utf-8') as f:
    text = f.read()
import re
ar = re.findall(r'[\u0600-\u06ff]{3,}', text)
print(f'Arabic strings found: {len(ar)}, sample: {ar[:3]}')
print(f'File size: {len(text)} chars OK')
