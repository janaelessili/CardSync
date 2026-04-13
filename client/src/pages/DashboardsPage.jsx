import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { 
    TrendingUp, Receipt, CheckCircle, AlertCircle, 
    ArrowUpRight, ArrowDownRight, MoreHorizontal,
    Filter, Calendar, Download, PieChart,
    ChevronRight, ScanSearch, ArrowLeftRight, ShieldCheck, Database
} from 'lucide-react';
import { 
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
    PieChart as RePieChart, Pie, Cell, Legend
} from 'recharts';
import { MMCard } from '../sdk';
import './DashboardsPage.css';
import './CardSync.css';

const DashboardsPage = () => {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(true);
    const [managerName, setManagerName] = useState('Manager');

    useEffect(() => {
        // Load manager name from local storage
        const userStr = localStorage.getItem('user');
        if (userStr) {
            try {
                const user = JSON.parse(userStr);
                setManagerName(user.displayName || user.name || 'Manager');
            } catch (e) {
                console.error('Failed to parse user data');
            }
        }
        
        const timer = setTimeout(() => setLoading(false), 800);
        return () => clearTimeout(timer);
    }, []);

    // Mock Data
    const kpis = [
        { label: 'Total Expenses', value: '1,284', trend: '+12.5%', isUp: true, icon: Receipt, color: '#E0AA3E' },
        { label: 'Matched Rate', value: '94.2%', trend: '+2.1%', isUp: true, icon: CheckCircle, color: '#10B981' },
        { label: 'Pending Review', value: '42', trend: '-5.4%', isUp: false, icon: AlertCircle, color: '#F59E0B' },
        { label: 'EBS Success', value: '98.8%', trend: '+0.4%', isUp: true, icon: TrendingUp, color: '#3B82F6' },
    ];

    const categoryData = [
        { name: 'Lodging', value: 4500, color: '#E0AA3E' },
        { name: 'Meals', value: 2100, color: '#F59E0B' },
        { name: 'Transport', value: 1800, color: '#3B82F6' },
        { name: 'Airfare', value: 3200, color: '#8B5CF6' },
        { name: 'Other', value: 900, color: '#6B7280' },
    ];

    const funnelData = [
        { name: 'Extracted', value: 1284, fill: '#E0AA3E' },
        { name: 'Matched', value: 1142, fill: '#F59E0B' },
        { name: 'Validated', value: 1084, fill: '#10B981' },
        { name: 'Created', value: 1022, fill: '#3B82F6' },
    ];

    const recentSubmissions = [
        { id: 1, merchant: 'Hilton Hotels', date: '2026-03-16', amount: 248.50, status: 'CREATED', currency: 'USD' },
        { id: 2, merchant: 'Uber Trip', date: '2026-03-16', amount: 12.40, status: 'MATCHED', currency: 'USD' },
        { id: 3, merchant: 'Starbucks', date: '2026-03-15', amount: 8.75, status: 'VALIDATED', currency: 'USD' },
        { id: 4, merchant: 'Office Depot', date: '2026-03-15', amount: 54.20, status: 'PENDING', currency: 'USD' },
        { id: 5, merchant: 'Shell Gas', date: '2026-03-14', amount: 45.00, status: 'EXCEPTION', currency: 'USD' },
    ];

    if (loading) {
        return (
            <div className="cs-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
                <div className="mm-loader" />
            </div>
        );
    }

    return (
        <div className="cs-page">
            <header className="dash-header">
                <div>
                    <h1>{t('dash.title', 'Expense Dashboard')}</h1>
                    <p className="cs-subtitle">{t('dash.welcome', 'Welcome back, {{name}}. Here is your fleet summary.', { name: managerName })}</p>
                </div>
                <div className="dash-actions">
                    <button className="cs-btn cs-btn-outline"><Calendar size={16} /> <span>Last 30 Days</span></button>
                    <button className="cs-btn cs-btn-outline"><Download size={16} /> <span>Export</span></button>
                    <button className="cs-btn cs-btn-gold"><Filter size={16} /> <span>Filter</span></button>
                </div>
            </header>

            {/* KPI Section */}
            <div className="cs-kpi-grid">
                {kpis.map((kpi, i) => (
                    <MMCard key={i} className="kpi-card">
                        <div className="kpi-header">
                            <div className="kpi-icon-box" style={{ backgroundColor: `${kpi.color}15`, color: kpi.color }}>
                                <kpi.icon size={20} />
                            </div>
                            <div className={`kpi-trend ${kpi.isUp ? 'trend-up' : 'trend-down'}`}>
                                {kpi.isUp ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                                <span>{kpi.trend}</span>
                            </div>
                        </div>
                        <div className="kpi-body">
                            <div className="kpi-value">{kpi.value}</div>
                            <div className="kpi-label">{kpi.label}</div>
                        </div>
                    </MMCard>
                ))}
            </div>

            <div className="dash-main-grid">
                {/* Visual Analytics */}
                <div className="dash-visuals">
                    <MMCard className="chart-card">
                        <h3>{t('dash.expenseByCategory', 'Expenses by Category')}</h3>
                        <div className="chart-container">
                            <ResponsiveContainer width="100%" height={260}>
                                <RePieChart>
                                    <Pie
                                        data={categoryData}
                                        innerRadius={60}
                                        outerRadius={80}
                                        paddingAngle={5}
                                        dataKey="value"
                                    >
                                        {categoryData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.color} />
                                        ))}
                                    </Pie>
                                    <Tooltip />
                                    <Legend verticalAlign="bottom" height={36}/>
                                </RePieChart>
                            </ResponsiveContainer>
                        </div>
                    </MMCard>

                    <MMCard className="chart-card">
                        <h3>{t('dash.pipelineFunnel', 'Pipeline Funnel')}</h3>
                        <div className="chart-container">
                            <ResponsiveContainer width="100%" height={260}>
                                <BarChart data={funnelData} layout="vertical">
                                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(255,255,255,0.05)" />
                                    <XAxis type="number" hide />
                                    <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} width={80} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                                    <Tooltip cursor={{ fill: 'rgba(255,255,255,0.02)' }} />
                                    <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={24}>
                                        {funnelData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.fill} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </MMCard>
                </div>

                {/* Submissions Table */}
                <MMCard className="table-card">
                    <div className="card-header-row">
                        <h3>{t('dash.recentSubmissions', 'Recent Submissions')}</h3>
                        <button className="view-all-link">View All <ChevronRight size={14} /></button>
                    </div>
                    <div className="cs-table-container">
                        <table className="cs-table">
                            <thead>
                                <tr>
                                    <th>{t('dash.col.merchant', 'Merchant')}</th>
                                    <th>{t('dash.col.date', 'Date')}</th>
                                    <th>{t('dash.col.amount', 'Amount')}</th>
                                    <th style={{ textAlign: 'right' }}>{t('dash.col.status', 'Status')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {recentSubmissions.map(sub => (
                                    <tr key={sub.id}>
                                        <td>
                                            <div style={{ fontWeight: 600 }}>{sub.merchant}</div>
                                        </td>
                                        <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{sub.date}</td>
                                        <td>
                                            <div style={{ fontWeight: 500 }}>{sub.currency} {sub.amount.toFixed(2)}</div>
                                        </td>
                                        <td style={{ textAlign: 'right' }}>
                                            <span className={`cs-badge cs-badge-${sub.status.toLowerCase()}`}>
                                                {sub.status}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </MMCard>
            </div>
        </div>
    );
};

export default DashboardsPage;
