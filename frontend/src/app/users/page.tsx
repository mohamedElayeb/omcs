'use client';
import { useEffect, useState } from 'react';
import { useAuthStore } from '../../lib/store';
import { usersApi, branchesApi } from '../../lib/api';
import { useToast } from '../../components/Toast';

const ROLES = [
    { value: 'OWNER', label: 'مالك', color: '#ef4444' },
    { value: 'MANAGER', label: 'مدير', color: '#f59e0b' },
    { value: 'CASHIER', label: 'كاشير', color: '#22c55e' },
    { value: 'VIEWER', label: 'مشاهد', color: '#6b7280' },
];

const ALL_PERMISSIONS = [
    { key: 'dashboard', label: 'لوحة التحكم', icon: '📊' },
    { key: 'pos', label: 'نقطة البيع', icon: '🛒' },
    { key: 'products', label: 'المنتجات', icon: '📦' },
    { key: 'inventory', label: 'المخزون', icon: '🏪' },
    { key: 'transfers', label: 'التحويلات', icon: '🔄' },
    { key: 'sales', label: 'المبيعات', icon: '🧾' },
    { key: 'returns', label: 'ترجيع', icon: '↩️' },
    { key: 'orders', label: 'الطلبات', icon: '🌐' },
    { key: 'prices', label: 'الأسعار', icon: '💲' },
    { key: 'exchange_rate', label: 'سعر الصرف', icon: '💱' },
    { key: 'barcodes', label: 'الباركود', icon: '🏷️' },
    { key: 'activity_log', label: 'سجل النشاطات', icon: '📋' },
    { key: 'users', label: 'المستخدمين', icon: '👥' },
];

export default function UsersPage() {
    const { token, user: currentUser } = useAuthStore();
    const toast = useToast();
    const [users, setUsers] = useState<any[]>([]);
    const [branches, setBranches] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [editingUser, setEditingUser] = useState<any>(null);
    const [form, setForm] = useState({
        email: '', username: '', password: '', fullName: '', role: 'CASHIER', branchId: '',
        useCustomPerms: false, permissions: [] as string[], overridePin: '',
    });
    const [saving, setSaving] = useState(false);

    const canManage = ['OWNER', 'MANAGER'].includes(currentUser?.role || '');

    const loadData = async () => {
        if (!token) return;
        setLoading(true);
        try {
            const [u, b] = await Promise.all([
                usersApi.findAll(token),
                branchesApi.findAll(token),
            ]);
            setUsers(u);
            setBranches(b);
        } catch (e: any) {
            toast.error(e.message || 'خطأ في تحميل البيانات');
        }
        setLoading(false);
    };

    useEffect(() => { loadData(); }, [token]);

    const openCreate = () => {
        setEditingUser(null);
        setForm({
            email: '', username: '', password: '', fullName: '', role: 'CASHIER', branchId: '',
            useCustomPerms: false, permissions: [], overridePin: '',
        });
        setShowModal(true);
    };

    const openEdit = (u: any) => {
        setEditingUser(u);
        const hasPerms = u.permissions && u.permissions.length > 0;
        setForm({
            email: u.email || '',
            username: u.username || '',
            password: '',
            fullName: u.fullName || '',
            role: u.role || 'CASHIER',
            branchId: u.branchId || '',
            useCustomPerms: hasPerms,
            permissions: u.permissions || [],
            overridePin: u.overridePin || '',
        });
        setShowModal(true);
    };

    const togglePerm = (key: string) => {
        setForm(prev => ({
            ...prev,
            permissions: prev.permissions.includes(key)
                ? prev.permissions.filter(p => p !== key)
                : [...prev.permissions, key],
        }));
    };

    const selectAllPerms = () => {
        setForm(prev => ({ ...prev, permissions: ALL_PERMISSIONS.map(p => p.key) }));
    };

    const clearAllPerms = () => {
        setForm(prev => ({ ...prev, permissions: [] }));
    };

    const handleSave = async () => {
        if (!form.email || !form.fullName || !form.role) {
            toast.error('يرجى ملء جميع الحقول المطلوبة');
            return;
        }
        if (!editingUser && !form.password) {
            toast.error('كلمة المرور مطلوبة للمستخدم الجديد');
            return;
        }
        if (currentUser?.role === 'MANAGER' && form.role === 'OWNER') {
            toast.error('المدير لا يمكنه إنشاء حساب مالك');
            return;
        }
        setSaving(true);
        try {
            const data: any = {
                email: form.email,
                username: form.username.trim() || null,
                fullName: form.fullName,
                role: form.role,
                branchId: form.branchId || undefined,
                permissions: form.useCustomPerms ? form.permissions : null,
                overridePin: form.overridePin.trim() || undefined,
            };
            if (form.password) data.password = form.password;

            if (editingUser) {
                await usersApi.update(token!, editingUser.id, data);
                toast.success('تم تحديث المستخدم');
            } else {
                await usersApi.create(token!, data);
                toast.success('تم إنشاء المستخدم');
            }
            setShowModal(false);
            loadData();
        } catch (e: any) {
            toast.error(e.message || 'خطأ');
        }
        setSaving(false);
    };

    const handleDeactivate = async (userId: string) => {
        if (!confirm('هل أنت متأكد من إلغاء تفعيل هذا المستخدم؟')) return;
        try {
            await usersApi.deactivate(token!, userId);
            toast.success('تم إلغاء التفعيل');
            loadData();
        } catch (e: any) {
            toast.error(e.message || 'خطأ');
        }
    };

    if (!canManage) {
        return <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>⛔ غير مسموح</div>;
    }

    const getRoleInfo = (role: string) => ROLES.find(r => r.value === role) || ROLES[3];

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <div>
                    <h2 style={{ margin: 0, fontSize: 20 }}>👥 إدارة المستخدمين</h2>
                    <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
                        إضافة وتعديل صلاحيات المستخدمين — {users.length} مستخدم
                    </p>
                </div>
                <button className="btn btn-primary" onClick={openCreate}>+ إضافة مستخدم</button>
            </div>

            {loading ? (
                <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>جاري التحميل...</div>
            ) : (
                <div className="card">
                    <div className="table-container">
                        <table>
                            <thead>
                                <tr>
                                    <th>الاسم</th>
                                    <th>البريد</th>
                                    <th>الصلاحية</th>
                                    <th>الفرع</th>
                                    <th>الأذونات</th>
                                    <th>الحالة</th>
                                    <th style={{ width: 120 }}>الإجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {users.map(u => {
                                    const roleInfo = getRoleInfo(u.role);
                                    const hasCustomPerms = u.permissions && u.permissions.length > 0;
                                    return (
                                        <tr key={u.id}>
                                            <td style={{ fontWeight: 600 }}>{u.fullName}</td>
                                            <td style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                                                {u.email}
                                                {u.username && <div style={{ color: 'var(--gold)' }}>@{u.username}</div>}
                                            </td>
                                            <td>
                                                <span style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: 4,
                                                    padding: '2px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                                                    background: `${roleInfo.color}20`, color: roleInfo.color,
                                                    border: `1px solid ${roleInfo.color}40`,
                                                }}>
                                                    {roleInfo.label}
                                                </span>
                                            </td>
                                            <td style={{ fontSize: 12 }}>{u.branch?.name || '—'}</td>
                                            <td style={{ fontSize: 11 }}>
                                                {u.role === 'OWNER' ? (
                                                    <span style={{ color: '#22c55e', fontWeight: 600 }}>كل الصلاحيات</span>
                                                ) : hasCustomPerms ? (
                                                    <span style={{ color: '#f59e0b' }}>
                                                        {u.permissions.length} / {ALL_PERMISSIONS.length} صلاحية
                                                    </span>
                                                ) : (
                                                    <span style={{ color: 'var(--text-muted)' }}>افتراضي</span>
                                                )}
                                            </td>
                                            <td>
                                                <span style={{
                                                    padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600,
                                                    background: u.isActive ? '#22c55e20' : '#ef444420',
                                                    color: u.isActive ? '#22c55e' : '#ef4444',
                                                }}>
                                                    {u.isActive ? 'مفعّل' : 'معطّل'}
                                                </span>
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 4 }}>
                                                    <button className="btn btn-secondary btn-sm"
                                                        onClick={() => openEdit(u)}
                                                        style={{ fontSize: 11, padding: '3px 8px' }}>✏️ تعديل</button>
                                                    {u.id !== currentUser?.id && u.isActive && (
                                                        <button className="btn btn-secondary btn-sm"
                                                            onClick={() => handleDeactivate(u.id)}
                                                            style={{ fontSize: 11, padding: '3px 8px', color: '#ef4444' }}>🚫</button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                                {users.length === 0 && (
                                    <tr><td colSpan={7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>لا يوجد مستخدمين</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Modal */}
            {showModal && (
                <div className="modal-overlay" onClick={() => setShowModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560, maxHeight: '90vh', overflow: 'auto' }}>
                        <h3 style={{ marginBottom: 16 }}>{editingUser ? '✏️ تعديل مستخدم' : '➕ إضافة مستخدم'}</h3>

                        <div style={{ display: 'grid', gap: 12 }}>
                            <div>
                                <label className="form-label">الاسم الكامل *</label>
                                <input className="form-input" value={form.fullName}
                                    onChange={e => setForm({ ...form, fullName: e.target.value })}
                                    placeholder="الاسم الكامل" />
                            </div>
                            <div>
                                <label className="form-label">البريد الإلكتروني *</label>
                                <input className="form-input" value={form.email}
                                    onChange={e => setForm({ ...form, email: e.target.value })}
                                    placeholder="email@example.com" type="email" />
                            </div>
                            <div>
                                <label className="form-label">اسم المستخدم (اختياري — للدخول بدل البريد)</label>
                                <input className="form-input" value={form.username} dir="ltr"
                                    onChange={e => setForm({ ...form, username: e.target.value.replace(/\s/g, '') })}
                                    placeholder="username" autoCapitalize="none" spellCheck={false} />
                            </div>
                            <div>
                                <label className="form-label">{editingUser ? 'كلمة مرور جديدة (اتركها فارغة للإبقاء)' : 'كلمة المرور *'}</label>
                                <input className="form-input" value={form.password}
                                    onChange={e => setForm({ ...form, password: e.target.value })}
                                    placeholder="••••••••" type="password" />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div>
                                    <label className="form-label">الصلاحية *</label>
                                    <select className="form-input" value={form.role}
                                        onChange={e => setForm({ ...form, role: e.target.value })}>
                                        {ROLES.filter(r => {
                                            if (currentUser?.role === 'MANAGER' && r.value === 'OWNER') return false;
                                            return true;
                                        }).map(r => (
                                            <option key={r.value} value={r.value}>{r.label} — {r.value}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="form-label">الفرع</label>
                                    <select className="form-input" value={form.branchId}
                                        onChange={e => setForm({ ...form, branchId: e.target.value })}>
                                        <option value="">— كل الفروع —</option>
                                        {branches.map((b: any) => (
                                            <option key={b.id} value={b.id}>{b.name}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            {/* Manager Override PIN */}
                            {(form.role === 'MANAGER' || form.role === 'OWNER') && (
                                <div style={{
                                    padding: '12px 16px',
                                    background: 'rgba(245,158,11,0.08)',
                                    border: '1px solid rgba(245,158,11,0.3)',
                                    borderRadius: 10,
                                }}>
                                    <label className="form-label" style={{ color: '#f59e0b', marginBottom: 6 }}>
                                        🔑 رمز تصريح الخصم (PIN)
                                    </label>
                                    <input className="form-input" value={form.overridePin} dir="ltr"
                                        onChange={e => setForm({ ...form, overridePin: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                                        placeholder="مثال: 1234" maxLength={10} />
                                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                                        يستخدمه المدير لتصريح الخصومات الزائدة عن حد الكاشير — اتركه فارغاً للإبقاء على الرمز الحالي
                                    </div>
                                </div>
                            )}

                            {/* Permissions Section */}
                            {form.role !== 'OWNER' && (
                                <div style={{
                                    border: '1px solid var(--border)', borderRadius: 10,
                                    padding: 16, background: 'var(--bg-secondary, rgba(255,255,255,0.03))',
                                }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                                        <label style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                                            <input type="checkbox" checked={form.useCustomPerms}
                                                onChange={e => setForm({ ...form, useCustomPerms: e.target.checked, permissions: e.target.checked ? ALL_PERMISSIONS.map(p => p.key) : [] })}
                                                style={{ width: 16, height: 16, accentColor: '#f59e0b' }} />
                                            🔐 صلاحيات مخصصة
                                        </label>
                                        {form.useCustomPerms && (
                                            <div style={{ display: 'flex', gap: 6 }}>
                                                <button type="button" className="btn btn-secondary btn-sm" onClick={selectAllPerms}
                                                    style={{ fontSize: 10, padding: '2px 8px' }}>تحديد الكل</button>
                                                <button type="button" className="btn btn-secondary btn-sm" onClick={clearAllPerms}
                                                    style={{ fontSize: 10, padding: '2px 8px' }}>إلغاء الكل</button>
                                            </div>
                                        )}
                                    </div>

                                    {!form.useCustomPerms && (
                                        <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 0' }}>
                                            الصلاحيات الافتراضية حسب الدور — فعّل "صلاحيات مخصصة" لتخصيص الوصول لكل صفحة
                                        </div>
                                    )}

                                    {form.useCustomPerms && (
                                        <div style={{
                                            display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                                            gap: 6, marginTop: 4,
                                        }}>
                                            {ALL_PERMISSIONS.map(p => {
                                                const checked = form.permissions.includes(p.key);
                                                return (
                                                    <label key={p.key} style={{
                                                        display: 'flex', alignItems: 'center', gap: 6,
                                                        padding: '6px 10px', borderRadius: 8, cursor: 'pointer',
                                                        fontSize: 12, fontWeight: checked ? 600 : 400,
                                                        background: checked ? 'rgba(245,158,11,0.1)' : 'transparent',
                                                        border: `1px solid ${checked ? 'rgba(245,158,11,0.3)' : 'var(--border)'}`,
                                                        transition: 'all 0.15s ease',
                                                    }}>
                                                        <input type="checkbox" checked={checked}
                                                            onChange={() => togglePerm(p.key)}
                                                            style={{ width: 14, height: 14, accentColor: '#f59e0b' }} />
                                                        <span>{p.icon}</span>
                                                        <span>{p.label}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <div style={{ display: 'flex', gap: 8, marginTop: 20, justifyContent: 'flex-end' }}>
                            <button className="btn btn-secondary" onClick={() => setShowModal(false)}>إلغاء</button>
                            <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                                {saving ? '⏳...' : editingUser ? 'حفظ التغييرات' : 'إنشاء المستخدم'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
