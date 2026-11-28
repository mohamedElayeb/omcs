'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '../lib/store';
import { useTranslation } from '../lib/i18n';

const allNavItems = [
    { href: '/dashboard', labelKey: 'nav.dashboard', icon: '📊', roles: ['OWNER', 'MANAGER', 'VIEWER'], perm: 'dashboard' },
    { href: '/pos', labelKey: 'nav.pos', icon: '🛒', roles: ['OWNER', 'MANAGER', 'CASHIER'], perm: 'pos' },
    { href: '/products', labelKey: 'nav.products', icon: '📦', roles: ['OWNER', 'MANAGER'], perm: 'products' },
    { href: '/inventory', labelKey: 'nav.inventory', icon: '🏪', roles: ['OWNER', 'MANAGER', 'CASHIER'], perm: 'inventory' },
    { href: '/audits', labelKey: 'nav.audits', icon: '📋', roles: ['OWNER', 'MANAGER', 'CASHIER'], perm: 'audits' },
    { href: '/transfers', labelKey: 'nav.transfers', icon: '🔄', roles: ['OWNER', 'MANAGER', 'CASHIER'], perm: 'transfers' },
    { href: '/sales', labelKey: 'nav.sales', icon: '🧾', roles: ['OWNER', 'MANAGER', 'CASHIER', 'VIEWER'], perm: 'sales' },
    { href: '/returns', labelKey: 'nav.returns', icon: '↩️', roles: ['OWNER', 'MANAGER', 'CASHIER'], perm: 'returns' },
    { href: '/orders', labelKey: 'nav.orders', icon: '🌐', roles: ['OWNER', 'MANAGER'], perm: 'orders' },
    { href: '/prices', labelKey: 'nav.prices', icon: '💲', roles: ['OWNER', 'MANAGER'], perm: 'prices' },
    { href: '/exchange-rate', labelKey: 'nav.exchangeRate', icon: '💱', roles: ['OWNER', 'MANAGER'], perm: 'exchange_rate' },
    { href: '/barcodes', labelKey: 'nav.barcodes', icon: '🏷️', roles: ['OWNER', 'MANAGER', 'CASHIER'], perm: 'barcodes' },
    { href: '/activity-log', labelKey: 'nav.activityLog', icon: '📋', roles: ['OWNER', 'MANAGER'], perm: 'activity_log' },
    { href: '/closings', labelKey: 'nav.closings', icon: '🔒', roles: ['OWNER', 'MANAGER'], perm: 'closings' },
    { href: '/finance', labelKey: 'nav.finance', icon: '📈', roles: ['OWNER', 'MANAGER'], perm: 'finance' },
    { href: '/users', labelKey: 'nav.users', icon: '👥', roles: ['OWNER', 'MANAGER'], perm: 'users' },
];

export default function Sidebar() {
    const pathname = usePathname();
    const router = useRouter();
    const { user, logout } = useAuthStore();
    const { t } = useTranslation();
    const role = user?.role || '';
    const userPerms: string[] | null = (user as any)?.permissions || null;

    const navItems = allNavItems.filter(item => {
        // Role check first
        if (!item.roles.includes(role)) return false;
        // OWNER always sees everything
        if (role === 'OWNER') return true;
        // If user has custom permissions, check them
        if (userPerms && userPerms.length > 0) {
            return userPerms.includes(item.perm);
        }
        // No custom permissions → show all role-allowed items
        return true;
    });

    const handleLogout = () => {
        logout();
        router.push('/login');
    };

    return (
        <aside className="sidebar">
            <div className="logo">
                <div>
                    <h1>{t('common.appName')}</h1>
                    <span>{t('common.appFullName')}</span>
                </div>
            </div>

            <nav>
                {navItems.map(item => (
                    <Link
                        key={item.href}
                        href={item.href}
                        className={`nav-link ${pathname === item.href ? 'active' : ''}`}
                    >
                        <span className="icon">{item.icon}</span>
                        {t(item.labelKey)}
                    </Link>
                ))}
            </nav>

            <div className="user-info">
                <div className="name">{user?.fullName || 'User'}</div>
                <div className="role">{role}</div>
                {user?.branch && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        📍 {user.branch.name}
                    </div>
                )}
                <button
                    onClick={handleLogout}
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 12, width: '100%', justifyContent: 'center' }}
                >
                    {t('common.logout')}
                </button>
            </div>
        </aside>
    );
}
