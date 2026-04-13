import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { 
    Database, ArrowLeft, Copy, Check, Hash, Calendar, 
    User, DollarSign, FileText, Info, Loader2, Link
} from 'lucide-react';
import { MMCard } from '../sdk';
import cardsyncService from '../services/cardsyncService';
import { useToast } from '../components/Toast';
import './EbsRecordPage.css';

const EbsRecordPage = () => {
    const { reportHeaderId: rawId } = useParams();
    const reportHeaderId = rawId ? rawId.replace(/\D/g, '') : '';
    const navigate = useNavigate();
    const { t } = useTranslation();
    const { showToast } = useToast();

    const [loading, setLoading] = useState(true);
    const [data, setData] = useState({ header: null, lines: [] });
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        const fetchData = async () => {
            if (!reportHeaderId) {
                setLoading(false);
                return;
            }
            try {
                const result = await cardsyncService.getExpenseReport(reportHeaderId);
                setData(result);
            } catch (err) {
                console.error('EBS report error:', err);
                // We don't show toast here as the UI will handle it by showing !data.header state
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [reportHeaderId]);

    const handleCopy = () => {
        navigator.clipboard.writeText(reportHeaderId);
        setCopied(true);
        showToast('Report Header ID copied to clipboard', 'success');
        setTimeout(() => setCopied(false), 2000);
    };

    if (loading) {
        return (
            <div className="ebs-record-loading">
                <Loader2 className="spinner" />
                <p>Querying Oracle EBS Database...</p>
            </div>
        );
    }

    if (!data.header) {
        return (
            <div className="cs-page">
                <button className="back-btn" onClick={() => navigate(-1)}>
                    <ArrowLeft size={16} /> <span>Back to Expenses</span>
                </button>
                <div className="cs-empty" style={{ marginTop: '4rem' }}>
                    <div className="cs-empty-icon">
                        <Database size={32} />
                    </div>
                    <div className="cs-empty-title">EBS Record Not Found</div>
                    <div className="cs-empty-desc">
                        This expense has not been created in Oracle EBS yet or the record ID is invalid.
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="cs-page ebs-record-page">
            <header className="ebs-header">
                <div className="ebs-header-left">
                    <button className="back-icon-btn" onClick={() => navigate(-1)}>
                        <ArrowLeft size={20} />
                    </button>
                    <div>
                        <div className="ebs-badge">LIVE ORACLE DATA</div>
                        <h1>Expense Report: {reportHeaderId}</h1>
                    </div>
                </div>
                <button className="cs-btn cs-btn-gold" onClick={handleCopy}>
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    <span>Copy Header ID</span>
                </button>
            </header>

            <div className="ebs-grid">
                {/* SECTION 1: HEADER */}
                <MMCard className="ebs-section-card">
                    <div className="section-title">
                        <Database size={18} className="icon-amber" />
                        <h3>Section 1 — Expense Report Header</h3>
                    </div>
                    <div className="record-grid">
                        <RecordItem label="Report Header ID" value={data.header.REPORT_HEADER_ID} icon={Hash} />
                        <RecordItem label="Employee ID" value={data.header.EMPLOYEE_ID} icon={User} />
                        <RecordItem label="Week End Date" value={data.header.WEEK_END_DATE} icon={Calendar} isDate />
                        <RecordItem label="Default Currency Code" value={data.header.DEFAULT_CURRENCY_CODE} icon={DollarSign} />
                        <RecordItem label="Description" value={data.header.DESCRIPTION} icon={FileText} fullWidth />
                        <RecordItem label="Total Amount" value={data.header.TOTAL} icon={DollarSign} isAmount />
                        <RecordItem label="Creation Date" value={data.header.CREATION_DATE} icon={Calendar} isDate />
                    </div>
                </MMCard>

                {/* SECTION 2: LINES */}
                <MMCard className="ebs-section-card">
                    <div className="section-title">
                        <Link size={18} className="icon-amber" />
                        <h3>Section 2 — Expense Report Lines</h3>
                    </div>
                    {data.lines.length === 0 ? (
                        <p className="no-lines">No lines found for this report.</p>
                    ) : (
                        <div className="ebs-lines-list">
                            {data.lines.map((line, idx) => (
                                <div key={line.REPORT_LINE_ID} className="ebs-line-item">
                                    <div className="line-item-header">
                                        <span className="line-num">Line #{idx + 1}</span>
                                        <span className="line-id">ID: {line.REPORT_LINE_ID}</span>
                                    </div>
                                    <div className="record-grid">
                                        <RecordItem label="Report Line ID" value={line.REPORT_LINE_ID} />
                                        <RecordItem label="Report Header ID" value={line.REPORT_HEADER_ID} />
                                        <RecordItem label="Item Description" value={line.ITEM_DESCRIPTION} />
                                        <RecordItem label="Amount" value={line.AMOUNT} isAmount />
                                        <RecordItem label="Currency Code" value={line.CURRENCY_CODE} />
                                        <RecordItem label="Merchant Name" value={line.MERCHANT_NAME} />
                                        <RecordItem label="Line Type" value={line.LINE_TYPE_LOOKUP_CODE} />
                                        <RecordItem label="Start Expense Date" value={line.START_EXPENSE_DATE} isDate />
                                        <RecordItem label="Set of Books ID" value={line.SET_OF_BOOKS_ID} />
                                        <RecordItem label="Creation Date" value={line.CREATION_DATE} isDate />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </MMCard>
            </div>
            
            <div className="ebs-footer-note">
                <Info size={14} />
                <span>This data is fetched directly from Oracle EBS APPS tables for real-time audit transparency.</span>
            </div>
        </div>
    );
};

const RecordItem = ({ label, value, icon: Icon, isDate, isAmount, fullWidth }) => (
    <div className={`record-item ${fullWidth ? 'full-width' : ''}`}>
        <div className="record-label">
            {Icon && <Icon size={12} />}
            <span>{label}</span>
        </div>
        <div className="record-value">
            {isDate ? new Date(value).toLocaleDateString() : 
             isAmount ? Number(value).toLocaleString(undefined, { minimumFractionDigits: 2 }) : 
             value || '—'}
        </div>
    </div>
);

export default EbsRecordPage;
