import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../components/Toast';
import { MMCard } from '../sdk';
import { 
    Receipt, Clock, AlertTriangle, CheckCircle, XCircle, 
    RefreshCw, Filter, Search, ChevronRight, X, FileText,
    ExternalLink, Download, History, Workflow, ScanSearch,
    ArrowLeftRight, ShieldCheck, Database, LayoutPanelTop,
    Info
} from 'lucide-react';
import cardsyncService from '../services/cardsyncService';
import './CardSync.css';

const STATUS_BADGE = {
    PENDING: 'cs-badge-pending',
    PROCESSING: 'cs-badge-processing',
    CREATED: 'cs-badge-approved',
    MATCHED: 'cs-badge-matched',
    VALIDATED: 'cs-badge-validated',
    EXCEPTION: 'cs-badge-failed',
    FAILED: 'cs-badge-failed',
};

const MyExpensesPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const [submissions, setSubmissions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    
    // Filters
    const [statusFilter, setStatusFilter] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    
    // Drawer state
    const [selectedExp, setSelectedExp] = useState(null);
    const [drawerOpen, setDrawerOpen] = useState(false);

    const fetchData = async () => {
        setLoading(true);
        try {
            // Use the new unified endpoint for real data
            const data = await cardsyncService.getUnifiedExpenses();
            let backendExpenses = data.expenses || [];
            
            // Map unified data fields to UI fields
            const mapped = backendExpenses.map(s => ({
                id: (s.id && s.id !== 'undefined') ? String(s.id) : `tmp-${Math.random().toString(36).substr(2, 9)}`,
                createdAt: s.createdAt || new Date().toISOString(),
                merchant: s.merchant || 'Unknown',
                transactionDate: s.transactionDate,
                amount: s.amount,
                currency: s.currency || 'USD',
                status: s.status,
                report_header_id: s.report_header_id || s.expenseReportId,
                category: s.category || 'General',
                ocrConfidence: s.ocrConfidence,
                matchStatus: s.matchStatus,
                exceptionType: s.exceptionType,
                submitter: s.submitter?.displayName
            }));

            // Only use the unified backend data (do NOT merge with old localStorage here)
            setSubmissions(mapped);
        } catch (err) {
            console.error('Fetch error:', err);
            const errMsg = err.response?.data?.error || t('common.error');
            setError(errMsg);
            // Fallback to local only on error
            const local = JSON.parse(localStorage.getItem('cardsync_submissions') || '[]');
            if (local.length > 0) setSubmissions(local);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchData(); }, [statusFilter]);

    const handleRowClick = (exp) => {
        setSelectedExp(exp);
        setDrawerOpen(true);
    };

    const formatDate = (d) => {
        if (!d) return '—';
        return new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    };

    const formatAmount = (amount, currency) => {
        if (!amount) return '—';
        return `${currency || 'USD'} ${parseFloat(amount).toFixed(2)}`;
    };

    const filteredSubmissions = submissions.filter(s => {
        const matchesSearch = s.merchant?.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesCategory = categoryFilter ? s.category === categoryFilter : true;
        return matchesSearch && matchesCategory;
    });

    const handleClearAll = async () => {
        if (!window.confirm(t('cardsync.clearAllConfirm', 'Are you sure you want to delete all records? This cannot be undone.'))) {
            return;
        }

        try {
            await cardsyncService.clearAllSubmissions();
            
            // Clear local storage as requested
            localStorage.removeItem('submissions');
            localStorage.removeItem('expense_submissions');
            localStorage.removeItem('cardsync_submissions');
            
            // Clear state and refresh
            setSubmissions([]);
            
            showToast('All records cleared', 'success');
            fetchData(); // Confirm with fresh fetch
        } catch (err) {
            console.error('[ClearAll] UI error:', err);
            const errMsg = err.response?.data?.error || err.message || 'Failed to clear records';
            showToast(errMsg, 'error');
            setError(errMsg);
        }
    };

    return (
        <div className="cs-page">
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <div>
                    <h1>{t('cardsync.myExpenses.title', 'My Expenses')}</h1>
                    <p className="cs-subtitle">{t('cardsync.myExpenses.subtitle', 'Track your expense submissions and their status')}</p>
                </div>
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                    <button className="cs-btn cs-btn-outline cs-btn-danger" onClick={handleClearAll}>
                        <XCircle size={14} /> {t('common.clearAll', 'Clear All Data')}
                    </button>
                    <button className="cs-btn cs-btn-gold" onClick={() => fetchData()}>
                        <RefreshCw size={14} /> {t('common.refresh', 'Refresh')}
                    </button>
                </div>
            </header>

            {/* Filters Bar */}
            <MMCard style={{ marginBottom: '1.5rem', padding: '1rem' }}>
                <div className="cs-filters" style={{ margin: 0 }}>
                    <div className="search-input-wrapper" style={{ flex: 2 }}>
                        <Search className="search-icon-pos" size={16} />
                        <input 
                            type="text" 
                            className="dash-search-input" 
                            placeholder="Search merchant..." 
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                    <select className="cs-filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                        <option value="">All Statuses</option>
                        <option value="PENDING">Pending</option>
                        <option value="PROCESSING">Processing</option>
                        <option value="CREATED">Created (EBS)</option>
                        <option value="EXCEPTION">Exception</option>
                    </select>
                    <select className="cs-filter-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                        <option value="">All Categories</option>
                        <option value="Lodging">Lodging</option>
                        <option value="Meals">Meals</option>
                        <option value="Transport">Transport</option>
                        <option value="Airfare">Airfare</option>
                    </select>
                </div>
            </MMCard>

            {loading && (
                <MMCard>
                    {[1,2,3,4,5].map(i => <div key={i} className="cs-skeleton cs-skeleton-row" style={{ height: 48, marginBottom: 12 }} />)}
                </MMCard>
            )}

            {!loading && filteredSubmissions.length === 0 && (
                <MMCard>
                    <div className="cs-empty">
                        <div className="cs-empty-icon">
                            <Receipt size={28} style={{ color: 'var(--primary)' }} />
                        </div>
                        <div className="cs-empty-title">{t('cardsync.myExpenses.empty', 'No expenses found')}</div>
                        <div className="cs-empty-desc">Try adjusting your filters or submit a new receipt.</div>
                    </div>
                </MMCard>
            )}

            {!loading && filteredSubmissions.length > 0 && (
                <div className="cs-table-wrapper">
                    <table className="cs-table cs-table-hover">
                        <thead>
                            <tr>
                                <th style={{ width: 60 }}></th>
                                <th>{t('cardsync.table.merchant', 'Merchant')}</th>
                                <th>{t('cardsync.table.date', 'Date')}</th>
                                <th>{t('cardsync.table.category', 'Category')}</th>
                                <th>{t('cardsync.table.amount', 'Amount')}</th>
                                <th style={{ textAlign: 'center' }}>{t('cardsync.table.status', 'Status')}</th>
                                <th style={{ textAlign: 'right' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredSubmissions.map((s) => (
                                <tr key={s.id} onClick={() => handleRowClick(s)} style={{ cursor: 'pointer' }}>
                                    <td>
                                        <div className="receipt-thumb">
                                            <FileText size={16} />
                                        </div>
                                    </td>
                                    <td>
                                        <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{s.merchant || '—'}</div>
                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>ID: {String(s.id).substring(0,8)}</div>
                                    </td>
                                    <td>{formatDate(s.createdAt)}</td>
                                    <td>
                                        <span className="cs-tag">{s.category}</span>
                                    </td>
                                    <td style={{ fontWeight: 600 }}>{formatAmount(s.amount, s.currency)}</td>
                                    <td style={{ textAlign: 'center' }}>
                                        <span className={`cs-badge ${STATUS_BADGE[s.status] || 'cs-badge-pending'}`}>
                                            {s.status}
                                        </span>
                                    </td>
                                    <td style={{ textAlign: 'right' }}>
                                        {Number(s.report_header_id) > 0 ? (
                                            <button 
                                                className="ebs-link-btn" 
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    navigate(`/ebs-record/${s.report_header_id}`);
                                                }}
                                            >
                                                <ExternalLink size={14} />
                                                <span>View EBS Record</span>
                                            </button>
                                        ) : (
                                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>No EBS Record</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* DETAIL DRAWER */}
            {drawerOpen && selectedExp && (
                <>
                    <div className="drawer-overlay" onClick={() => setDrawerOpen(false)} />
                    <div className={`detail-drawer ${drawerOpen ? 'open' : ''}`}>
                        <div className="drawer-header">
                            <h2>Expense Details</h2>
                            <button className="close-btn" onClick={() => setDrawerOpen(false)}><X size={20} /></button>
                        </div>
                        
                        <div className="drawer-body">
                            <div className="drawer-hero">
                                <div className={`drawer-status-badge ${STATUS_BADGE[selectedExp.status]}`}>
                                    {selectedExp.status}
                                </div>
                                <div className="drawer-amount">{formatAmount(selectedExp.amount, selectedExp.currency)}</div>
                                <div className="drawer-merchant">{selectedExp.merchant}</div>
                            </div>

                            <MMCard className="drawer-section">
                                <h3>Information</h3>
                                <div className="info-grid">
                                    <div className="info-item">
                                        <label>Date</label>
                                        <div>{formatDate(selectedExp.createdAt)}</div>
                                    </div>
                                    <div className="info-item">
                                        <label>Category</label>
                                        <div>{selectedExp.category}</div>
                                    </div>
                                    <div className="info-item">
                                        <label>Card Suffix</label>
                                        <div>{selectedExp.cardSuffix ? `****${selectedExp.cardSuffix}` : 'N/A'}</div>
                                    </div>
                                    <div className="info-item">
                                        <label>Employee ID</label>
                                        <div>EMP-0822</div>
                                    </div>
                                </div>
                            </MMCard>

                            <MMCard className="drawer-section">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                                    <h3>Pipeline Audit</h3>
                                    <Workflow size={16} className="icon-gold" />
                                </div>
                                <div className="audit-timeline">
                                    <div className="audit-step success">
                                        <ScanSearch size={14} />
                                        <span>OCR Extraction</span>
                                        <CheckCircle size={14} className="icon-success" />
                                    </div>
                                    <div className="audit-step success">
                                        <ArrowLeftRight size={14} />
                                        <span>Transaction Matching</span>
                                        <CheckCircle size={14} className="icon-success" />
                                    </div>
                                    <div className="audit-step success">
                                        <ShieldCheck size={14} />
                                        <span>Policy Validation</span>
                                        <CheckCircle size={14} className="icon-success" />
                                    </div>
                                    <div className={`audit-step ${selectedExp.status === 'CREATED' ? 'success' : 'pending'}`}>
                                        <Database size={14} />
                                        <span>EBS Creation</span>
                                        {selectedExp.status === 'CREATED' ? <CheckCircle size={14} className="icon-success" /> : <Clock size={14} className="icon-pending" />}
                                    </div>
                                </div>
                            </MMCard>

                             <div className="drawer-actions">
                                {Number(selectedExp.report_header_id) > 0 ? (
                                    <button 
                                        className="cs-btn cs-btn-outline" 
                                        onClick={() => navigate(`/ebs-record/${selectedExp.report_header_id}`)}
                                    >
                                        <Database size={14} /> View EBS Record
                                    </button>
                                ) : (
                                    <div className="ebs-missing-alert">
                                        <Info size={14} />
                                        <span>This expense has not been created in Oracle EBS yet</span>
                                    </div>
                                )}
                                <div style={{ display: 'flex', gap: '0.75rem', width: '100%' }}>
                                    <button className="cs-btn cs-btn-outline" style={{ flex: 1 }}>
                                        <Download size={14} /> Receipt
                                    </button>
                                    <button className="cs-btn cs-btn-outline" style={{ flex: 1 }}>
                                        <History size={14} /> Full Log
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default MyExpensesPage;
