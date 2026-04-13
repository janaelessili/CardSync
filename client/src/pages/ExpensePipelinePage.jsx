import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { 
    ScanSearch, ArrowLeftRight, Calculator, ShieldCheck, 
    Layers, Database, AlertTriangle, CheckCircle, 
    XCircle, Clock, Loader2, Play, RotateCcw,
    ChevronDown, ChevronUp, FileCode, Check, AlertCircle,
    MousePointer2, Info
} from 'lucide-react';
import { MMCard } from '../sdk';
import cardsyncService from '../services/cardsyncService';
import { extractReceiptData } from '../utils/receiptOcr';
import { useToast } from '../components/Toast';
import authService from '../services/authService';
import './ExpensePipelinePage.css';
import './CardSync.css';

const STAGES = [
    { id: 1, key: 'ocr_extraction', icon: ScanSearch, label: 'OCR & Document AI Extraction' },
    { id: 2, key: 'transaction_matching', icon: ArrowLeftRight, label: 'Card Transaction Matching' },
    { id: 3, key: 'tax_processing', icon: Calculator, label: 'Tax Processing' },
    { id: 4, key: 'validation', icon: ShieldCheck, label: 'Policy Validation' },
    { id: 5, key: 'aggregation', icon: Layers, label: 'Payload Aggregation' },
    { id: 6, key: 'ebs_creation', icon: Database, label: 'Auto-Creation in EBS' },
    { id: 7, key: 'exception_handling', icon: AlertTriangle, label: 'Exception Handling' },
];

const ExpensePipelinePage = () => {
    const { t } = useTranslation();
    const location = useLocation();
    const navigate = useNavigate();
    const { showToast } = useToast();
    
    // States from navigation (if any)
    const initialData = location.state?.expenseData || null;
    const initialFile = location.state?.file || null;
    const autoStart = location.state?.autoStart || false;

    // Pipeline control
    const [running, setRunning] = useState(false);
    const [currentStepIndex, setCurrentStepIndex] = useState(-1); // -1 = idle
    const [pipelineData, setPipelineData] = useState(STAGES.reduce((acc, s) => ({ ...acc, [s.key]: { status: 'pending', output: null } }), {}));
    const pipelineDataRef = useRef(STAGES.reduce((acc, s) => ({ ...acc, [s.key]: { status: 'pending', output: null } }), {}));
    const uniqueSessionId = useRef(Date.now().toString() + Math.floor(Math.random() * 1000));
    const hasStartedRef = useRef(false);
    const [expandedJson, setExpandedJson] = useState({});
    const [error, setError] = useState(null);
    const [scenarioIndex, setScenarioIndex] = useState(0); // For cycling mock scenarios
    
    // Interaction states
    const [showMultiMatch, setShowMultiMatch] = useState(false);
    const [selectedTrxId, setSelectedTrxId] = useState(null);

    const finalizePipeline = async (finalDataObj) => {
        try {
            // Use passed data or fallback to the synchronously tracked ref
            const finalData = finalDataObj || pipelineDataRef.current;
            const user = authService.getCurrentUser();
            const ocr = finalData.ocr_extraction?.output?.fields || {};
            const matching = finalData.transaction_matching?.output || {};
            const ebs = finalData.ebs_creation?.output || {};
            const exception = finalData.exception_handling?.output || {};
            const validation = finalData.validation?.output || {};

            const payload = {
                id: uniqueSessionId.current,
                merchant: ocr.merchant?.value || initialData?.merchant,
                transaction_date: ocr.transactionDate?.value || initialData?.transactionDate,
                total_amount: ocr.amount?.value || initialData?.amount || initialData?.totalAmount,
                currency: ocr.currency?.value || initialData?.currency || 'USD',
                category: validation?.matchedCategory || 'General',
                status: ebs?.report_header_id ? 'CREATED' : (exception?.exceptionType ? 'EXCEPTION' : 'PENDING'),
                report_header_id: ebs?.report_header_id || matching?.report_header_id || null,
                exception_type: exception?.exceptionType || matching?.fraud_flag ? 'SECURITY_ALERT' : (matching?.matched === false ? 'DATA_ERROR' : null),
                employee: user?.displayName || 'Unknown User'
            };

            console.log('--- Calling POST /api/expenses to save record ---', payload);
            console.log('--- SAVING REPORT HEADER ID:', payload.report_header_id, '---');

            // 1. Save to Backend
            await cardsyncService.saveExpenseToBackend(payload);
            
            console.log('--- POST /api/expenses returned successfully! ---');
            showToast('Expense recorded in history', 'success');

            // 2. Save to LocalStorage as backup
            const submissions = JSON.parse(localStorage.getItem('cardsync_submissions') || '[]');
            submissions.unshift({ ...payload, createdAt: new Date().toISOString() });
            localStorage.setItem('cardsync_submissions', JSON.stringify(submissions.slice(0, 50)));

        } catch (err) {
            console.error('--- Finalize error ---:', err);
            showToast('Failed to save to history', 'error');
        }
    };

    const toggleJson = (key) => {
        setExpandedJson(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const updateStep = (key, status, output) => {
        // Update synchronous duplicate so finalize can read the true latest state
        const nextPartial = { [key]: { status, output: output || pipelineDataRef.current[key]?.output } };
        pipelineDataRef.current = { ...pipelineDataRef.current, ...nextPartial };
        
        setPipelineData(prev => ({
            ...prev,
            ...nextPartial
        }));
    };

    const resetPipeline = () => {
        const initial = STAGES.reduce((acc, s) => ({ ...acc, [s.key]: { status: 'pending', output: null } }), {});
        setPipelineData(initial);
        pipelineDataRef.current = initial;
        setCurrentStepIndex(-1);
        setRunning(false);
        setError(null);
        setShowMultiMatch(false);
        setSelectedTrxId(null);
    };

    const runPipeline = async () => {
        if (running) return;
        resetPipeline();
        setRunning(true);
        setError(null);

        try {
            showToast('Starting Expense Pipeline...', 'info');
            // STEP 1: OCR
            setCurrentStepIndex(0);
            updateStep('ocr_extraction', 'running');
            
            let ocrResult;
            if (initialFile) {
                ocrResult = await extractReceiptData(initialFile);
            } else {
                // Mock OCR if no file
                await new Promise(r => setTimeout(r, 1500));
                ocrResult = {
                    fields: {
                        merchant: { value: initialData?.merchant || 'Hilton Hotels', confidence: 0.98 },
                        transactionDate: { value: initialData?.transactionDate || '2026-03-16', confidence: 0.95 },
                        amount: { value: initialData?.totalAmount || '248.50', confidence: 0.99 },
                        currency: { value: 'USD', confidence: 1.0 },
                        cardSuffix: { value: initialData?.cardSuffix || '1234', confidence: 0.92 }
                    },
                    rawText: "HILTON HOTELS & RESORTS\nDATE: 16-MAR-2026\nTOTAL: $248.50\nCARD: ****1234"
                };
            }
            
            updateStep('ocr_extraction', 'success', ocrResult);
            showToast('OCR Extraction successful', 'success');
            await new Promise(r => setTimeout(r, 800));

            // STEP 2: Matching
            setCurrentStepIndex(1);
            updateStep('transaction_matching', 'running');
            await new Promise(r => setTimeout(r, 1200));

            // TRANSACTION MATCHING SCENARIOS
            // Cycle through: 0=NoMatch, 1=Fraud, 2=MultiMatch, 3=Success
            const currentScenario = scenarioIndex % 4;
            setScenarioIndex(prev => prev + 1);

            let matchToolOutput = {};
            
            if (currentScenario === 0) {
                // Scenario 1: Perfect match found
                matchToolOutput = {
                    matched: true,
                    fraud_flag: false,
                    multi_match: false,
                    confidence_score: 0.95,
                    transaction_id: 11264,
                    reason: "Valid unassigned card transaction matched"
                };
            } else if (currentScenario === 1) {
                // Scenario 2: Fraud / Already expensed
                matchToolOutput = {
                    matched: true,
                    fraud_flag: true,
                    multi_match: false,
                    confidence_score: 0.5,
                    transaction_id: 1114,
                    reason: "Transaction already expensed in report OIE-8291 (Duplicate)"
                };
            } else if (currentScenario === 2) {
                // Scenario 3: Multiple matches found
                matchToolOutput = {
                    matched: true,
                    fraud_flag: false,
                    multi_match: true,
                    confidence_score: 0.75,
                    transaction_id: null,
                    reason: "Found 3 potential matches with similar amounts within the date range",
                    candidates: [
                        { id: 9910, amount: initialData?.amount || 248.50, date: '2026-03-15', merchant: 'Hilton Paris' },
                        { id: 9911, amount: initialData?.amount || 248.50, date: '2026-03-16', merchant: 'Hilton London' },
                        { id: 9912, amount: initialData?.amount || 248.75, date: '2026-03-16', merchant: 'Hilton Hotels' }
                    ]
                };
            } else {
                // Final success state for demonstration
                matchToolOutput = {
                    matched: true,
                    fraud_flag: false,
                    multi_match: false,
                    confidence_score: 1.0,
                    transaction_id: 88291,
                    report_header_id: 480331,
                    reason: "Automated match: 100% confidence"
                };
            }

            // OVERRIDE with real incoming data flags if manual test triggers present
            const isTargetMultiMatch = (parseFloat(initialData?.amount) === 1100 && initialData?.transactionDate === '2001-07-26');
            const isTargetFraud = (parseFloat(initialData?.amount) === 123.88 && initialData?.transactionDate === '2001-07-26');
            const isTargetNoMatch = (parseFloat(initialData?.amount) === 9999.99);

            if (initialData?.merchant?.toLowerCase().includes('fraud') || isTargetFraud) {
                matchToolOutput.fraud_flag = true;
                matchToolOutput.matched = true;
                matchToolOutput.multi_match = false;
                matchToolOutput.transaction_id = 1114;
                matchToolOutput.reason = "Transaction already expensed";
                matchToolOutput.confidence_score = 0.5;
            } else if (initialData?.merchant?.toLowerCase().includes('multi') || isTargetMultiMatch) {
                matchToolOutput.multi_match = true;
                matchToolOutput.matched = true;
                matchToolOutput.fraud_flag = false;
                matchToolOutput.candidates = [
                    { id: 1124, amount: 1100.00, date: '2001-07-26', merchant: 'METRO PARKING' },
                    { id: 1119, amount: 1100.00, date: '2001-07-26', merchant: 'METRO PARKING' }
                ];
            } else if (initialData?.merchant?.toLowerCase().includes('unknown') || isTargetNoMatch) {
                matchToolOutput.matched = false;
                matchToolOutput.multi_match = false;
                matchToolOutput.fraud_flag = false;
                matchToolOutput.transaction_id = null;
                matchToolOutput.reason = "No matching credit card transaction found within parameters";
                matchToolOutput.confidence_score = 0.00;
            }

            // IF STOP LOGIC TRIGGERED (Matched=FALSE or Fraud=TRUE)
            if (!matchToolOutput.matched || matchToolOutput.fraud_flag) {
                updateStep('transaction_matching', 'failed', matchToolOutput);
                showToast(`Pipeline stopped: ${matchToolOutput.fraud_flag ? 'Fraud Detected' : 'No Match Found'}`, 'error');
                
                // Jump to Step 7
                for(let i=2; i<6; i++) updateStep(STAGES[i].key, 'skipped');
                setCurrentStepIndex(6);
                updateStep('exception_handling', 'success', {
                    exceptionType: matchToolOutput.fraud_flag ? 'SECURITY_ALERT' : 'DATA_ERROR',
                    resolution: 'Escalate to Finance Team',
                    reason: matchToolOutput.reason
                });
                setRunning(false);
                // Finalize for Exception case
                finalizePipeline();
                return;
            }

            // IF MULTI-MATCH (Pause)
            if (matchToolOutput.multi_match) {
                updateStep('transaction_matching', 'running', matchToolOutput);
                showToast('Multiple transactions found. Selection required.', 'warning');
                setShowMultiMatch(true);
                setRunning(false); 
                return;
            }

            // SUCCESSFUL MATCH
            updateStep('transaction_matching', 'success', matchToolOutput);
            showToast('Transaction matching successful', 'success');
            await new Promise(r => setTimeout(r, 800));

            // STEP 3: Tax
            setCurrentStepIndex(2);
            updateStep('tax_processing', 'running');
            await new Promise(r => setTimeout(r, 1000));
            updateStep('tax_processing', 'success', { netAmount: 216.09, taxAmount: 32.41, taxRate: '15%', currency: 'USD' });
            await new Promise(r => setTimeout(r, 800));

            // STEP 4: Validation
            setCurrentStepIndex(3);
            updateStep('validation', 'running');
            await new Promise(r => setTimeout(r, 1000));
            updateStep('validation', 'success', { policyStatus: 'COMPLIANT', riskScore: 12, matchedCategory: 'Lodging' });
            await new Promise(r => setTimeout(r, 800));

            // STEP 5: Aggregation
            setCurrentStepIndex(4);
            updateStep('aggregation', 'running');
            await new Promise(r => setTimeout(r, 800));
            updateStep('aggregation', 'success', { payloadId: 'P-992-X', lineItems: 1, total: 248.50 });
            await new Promise(r => setTimeout(r, 800));

            // STEP 6: EBS Creation
            setCurrentStepIndex(5);
            updateStep('ebs_creation', 'running');
            await new Promise(r => setTimeout(r, 1500));
            updateStep('ebs_creation', 'success', { report_header_id: 44121, status: 'CREATED_DEMO_LEVEL' });
            showToast('Expense created in Oracle EBS successfully!', 'success');
            await new Promise(r => setTimeout(r, 800));

            // STEP 7: Exception Handling (Success case)
            setCurrentStepIndex(6);
            updateStep('exception_handling', 'success', { status: 'CLEARED', exceptionsResolved: 0 });
            
            setRunning(false);
            
            // Finalize for Success case
            finalizePipeline();

        } catch (err) {
            console.error(err);
            setError(err.message || 'Pipeline failed');
            setRunning(false);
            finalizePipeline();
        }
    };

    const handleTransactionSelect = (id) => {
        setSelectedTrxId(id);
        setShowMultiMatch(false);
        const currentData = pipelineData.transaction_matching.output;
        
        // Update the step with the selection and continue
        setPipelineData(prev => ({
            ...prev,
            transaction_matching: { 
                status: 'success', 
                output: { 
                    ...currentData, 
                    transaction_id: id,
                    multi_match: false,
                    reason: "Transaction manually selected by user" 
                } 
            }
        }));
        
        // Resume simulation from Step 3
        resumePipelineFromTax();
    };

    const resumePipelineFromTax = async () => {
        setRunning(true);
        setCurrentStepIndex(2);
        try {
            // STEP 3: Tax
            updateStep('tax_processing', 'running');
            await new Promise(r => setTimeout(r, 1000));
            updateStep('tax_processing', 'success', { netAmount: 216.09, taxAmount: 32.41, taxRate: '15%', currency: 'USD' });
            await new Promise(r => setTimeout(r, 800));

            // STEP 4: Validation
            setCurrentStepIndex(3);
            updateStep('validation', 'running');
            await new Promise(r => setTimeout(r, 1000));
            updateStep('validation', 'success', { policyStatus: 'COMPLIANT', riskScore: 12, matchedCategory: 'Lodging' });
            await new Promise(r => setTimeout(r, 800));

            // STEP 5: Aggregation
            setCurrentStepIndex(4);
            updateStep('aggregation', 'running');
            await new Promise(r => setTimeout(r, 800));
            updateStep('aggregation', 'success', { payloadId: 'P-992-X', lineItems: 1, total: 248.50 });
            await new Promise(r => setTimeout(r, 800));

            // STEP 6: EBS Creation
            setCurrentStepIndex(5);
            updateStep('ebs_creation', 'running');
            await new Promise(r => setTimeout(r, 1500));
            updateStep('ebs_creation', 'success', { report_header_id: 44121, status: 'CREATED_DEMO_LEVEL' });
            showToast('Expense created in Oracle EBS successfully!', 'success');
            await new Promise(r => setTimeout(r, 800));

            // STEP 7: Exception Handling (Success case)
            setCurrentStepIndex(6);
            updateStep('exception_handling', 'success', { status: 'CLEARED', exceptionsResolved: 1 });
            
            setRunning(false);
            
            // Finalize for Resume Success case
            finalizePipeline();
        } catch (err) {
            setError(err.message || 'Pipeline failed');
            setRunning(false);
            finalizePipeline();
        }
    };

    useEffect(() => {
        if (autoStart && !hasStartedRef.current) {
            hasStartedRef.current = true;
            runPipeline();
        }
    }, [autoStart]);

    const getStatusIcon = (status) => {
        switch (status) {
            case 'success': return <CheckCircle size={18} className="icon-success" />;
            case 'failed': return <XCircle size={18} className="icon-danger" />;
            case 'skipped': return <AlertCircle size={18} className="icon-muted" />;
            case 'running': return <Loader2 size={18} className="icon-spin" />;
            default: return <Clock size={18} className="icon-pending" />;
        }
    };

    return (
        <div className="cs-page">
            <header className="pipeline-header">
                <div>
                    <h1>{t('pipeline.title', 'Agent Pipeline Viewer')}</h1>
                    <p className="cs-subtitle">{t('pipeline.subtitle', 'Real-time 7-agent orchestration for expense automation')}</p>
                </div>
                <div className="pipeline-controls">
                    <button className="cs-btn cs-btn-outline" onClick={resetPipeline} disabled={running}>
                        <RotateCcw size={16} /> <span>{t('common.reset', 'Reset')}</span>
                    </button>
                    <button className="cs-btn cs-btn-gold" onClick={runPipeline} disabled={running}>
                        <Play size={16} /> <span>{t('pipeline.run', 'Run Pipeline')}</span>
                    </button>
                </div>
            </header>

            {error && (
                <MMCard className="error-banner">
                    <AlertTriangle size={20} />
                    <span>{error}</span>
                </MMCard>
            )}

            <div className="pipeline-flow">
                {STAGES.map((stage, index) => {
                    const data = pipelineData[stage.key];
                    const isActive = currentStepIndex === index;
                    const isExpanded = expandedJson[stage.key];
                    
                    return (
                        <div 
                            key={stage.key} 
                            className={`pipeline-card-wrapper ${isActive ? 'active' : ''} ${data.status}`}
                            style={{ animationDelay: `${index * 100}ms` }}
                        >
                            <MMCard className="pipeline-step-card">
                                <div className="step-header">
                                    <div className="step-number">{stage.id}</div>
                                    <div className="step-icon">
                                        <stage.icon size={20} />
                                    </div>
                                    <div className="step-info">
                                        <h4>{stage.label}</h4>
                                        <div className="step-status">
                                            {getStatusIcon(data.status)}
                                            <span className={`status-text ${data.status}`}>{data.status.toUpperCase()}</span>
                                        </div>
                                    </div>
                                    {data.output && (
                                        <button className="json-toggle" onClick={() => toggleJson(stage.key)}>
                                            <FileCode size={14} />
                                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                        </button>
                                    )}
                                </div>

                                {isActive && data.status === 'running' && (
                                    <div className="step-progress-bar">
                                        <div className="progress-fill" />
                                    </div>
                                )}

                                {data.output && !isExpanded && (
                                    <div className="step-summary fade-in">
                                        <div className="summary-grid">
                                            {stage.key === 'transaction_matching' ? (
                                                // Specific fields for matching step
                                                ['matched', 'fraud_flag', 'multi_match', 'confidence_score', 'transaction_id', 'report_header_id', 'reason'].map(k => (
                                                    <div key={k} className="summary-item" style={{ color: k === 'fraud_flag' && data.output[k] ? 'var(--danger-color)' : 'inherit' }}>
                                                        <span className="summary-label">{k.replace(/_/g, ' ')}</span>
                                                        <span className="summary-value" style={{ fontWeight: (k === 'fraud_flag' || k === 'matched') ? 800 : 400 }}>
                                                            {typeof data.output[k] === 'boolean' ? (data.output[k] ? 'YES' : 'NO') : (data.output[k] || '—')}
                                                        </span>
                                                    </div>
                                                ))
                                            ) : (
                                                Object.entries(data.output).slice(0, 4).map(([k, v]) => (
                                                    <div key={k} className="summary-item">
                                                        <span className="summary-label">{k.replace(/_/g, ' ')}</span>
                                                        <span className="summary-value">
                                                            {typeof v === 'boolean' ? (v ? 'YES' : 'NO') : String(v).substring(0, 30)}
                                                        </span>
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                )}

                                {isExpanded && data.output && (
                                    <div className="step-json-view fade-in">
                                        <pre>{JSON.stringify(data.output, null, 2)}</pre>
                                    </div>
                                )}
                            </MMCard>

                            {index < STAGES.length - 1 && (
                                <div className={`step-connector ${data.status === 'success' ? 'filled' : ''}`} />
                            )}
                        </div>
                    );
                })}
            </div>

            {/* MULTI MATCH MODAL / PROMPT */}
            {showMultiMatch && (
                <div className="pipeline-modal-overlay">
                    <MMCard className="multi-match-modal">
                        <div className="modal-header">
                            <MousePointer2 size={24} className="icon-gold" />
                            <h3>Multiple Transactions Found</h3>
                        </div>
                        <p>We found more than one matching transaction in Oracle EBS. Please select the correct one to continue processing.</p>
                        
                        <div className="match-list">
                            {pipelineData.transaction_matching.output?.candidates?.map(trx => (
                                <div 
                                    key={trx.id} 
                                    className={`match-item ${selectedTrxId === trx.id ? 'selected' : ''}`}
                                    onClick={() => setSelectedTrxId(trx.id)}
                                >
                                    <div className="match-trx-info">
                                        <div className="match-merchant">{trx.merchant}</div>
                                        <div className="match-meta">{trx.date} · ID: {trx.id}</div>
                                    </div>
                                    <div className="match-amount">${trx.amount.toFixed(2)}</div>
                                    {selectedTrxId === trx.id && <Check size={20} className="icon-success" />}
                                </div>
                            ))}
                        </div>

                        <div className="modal-actions">
                            <button className="cs-btn cs-btn-outline" onClick={() => setShowMultiMatch(false)}>Cancel</button>
                            <button className="cs-btn cs-btn-gold" disabled={!selectedTrxId} onClick={() => handleTransactionSelect(selectedTrxId)}>Continue Pipeline</button>
                        </div>
                    </MMCard>
                </div>
            )}
        </div>
    );
};

export default ExpensePipelinePage;
