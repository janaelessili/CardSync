import api from './api';

/**
 * CardSync Engine Service
 * 
 * All API methods for the expense processing pipeline.
 * Uses the shared api.js Axios instance (JWT auto-attached).
 */

// ============================================================================
// EXPENSE SUBMISSIONS
// ============================================================================

const submitExpense = async (data) => {
    const response = await api.post('/v1/cardsync/submit', data);
    return response.data;
};

const submitBulkExpenses = async (submissions) => {
    const response = await api.post('/v1/cardsync/submit-bulk', { submissions });
    return response.data;
};

const getSubmissions = async (params = {}) => {
    const response = await api.get('/v1/cardsync/submissions', { params });
    return response.data;
};

const getSubmission = async (id) => {
    const response = await api.get(`/v1/cardsync/submissions/${id}`);
    return response.data;
};

const reviewSubmission = async (id, decision, notes) => {
    const response = await api.put(`/v1/cardsync/submissions/${id}/review`, { decision, notes });
    return response.data;
};

const deleteSubmission = async (id) => {
    const response = await api.delete(`/v1/cardsync/submissions/${id}`);
    return response.data;
};

const clearAllSubmissions = async () => {
    const response = await api.delete('/expenses/all');
    return response.data;
};

const saveExpenseToBackend = async (data) => {
    const response = await api.post('/expenses', data);
    return response.data;
};

const getUnifiedExpenses = async () => {
    const response = await api.get('/expenses');
    return response.data;
};

// ============================================================================
// PIPELINE & PROCESSING
// ============================================================================

const runPipeline = async (submissionId) => {
    const response = await api.post(`/v1/cardsync/pipeline/run/${submissionId}`);
    return response.data;
};

const getPipelineLog = async (submissionId) => {
    const response = await api.get(`/v1/cardsync/pipeline/log/${submissionId}`);
    return response.data;
};

const getPipelineStatus = async (submissionId) => {
    const response = await api.get(`/v1/cardsync/pipeline/status/${submissionId}`);
    return response.data;
};

// ============================================================================
// EXCEPTION QUEUE
// ============================================================================

const getExceptions = async (params = {}) => {
    const response = await api.get('/v1/cardsync/exceptions', { params });
    return response.data;
};

const getExceptionStats = async () => {
    const response = await api.get('/v1/cardsync/exceptions/stats');
    return response.data;
};

const resolveException = async (id, resolution, notes, selectedTrxId) => {
    const response = await api.put(`/v1/cardsync/exceptions/${id}/resolve`, {
        resolution,
        notes,
        selectedTrxId,
    });
    return response.data;
};

// ============================================================================
// DASHBOARD & ANALYTICS
// ============================================================================

const getDashboardStats = async () => {
    const response = await api.get('/v1/cardsync/dashboard/stats');
    return response.data;
};

const getDashboardTrends = async (days = 7) => {
    const response = await api.get('/v1/cardsync/dashboard/trends', { params: { days } });
    return response.data;
};

const getAgentPerformance = async () => {
    const response = await api.get('/v1/cardsync/dashboard/agent-performance');
    return response.data;
};

// ============================================================================
// SPENDING POLICIES
// ============================================================================

const getPolicies = async () => {
    const response = await api.get('/v1/cardsync/policies');
    return response.data;
};

const createPolicy = async (data) => {
    const response = await api.post('/v1/cardsync/policies', data);
    return response.data;
};

const updatePolicy = async (id, data) => {
    const response = await api.put(`/v1/cardsync/policies/${id}`, data);
    return response.data;
};

const deletePolicy = async (id) => {
    const response = await api.delete(`/v1/cardsync/policies/${id}`);
    return response.data;
};

// ============================================================================
// ORACLE CONNECTION
// ============================================================================

const getOracleStatus = async () => {
    const response = await api.get('/v1/cardsync/oracle/status');
    return response.data;
};

const testOracleConnection = async () => {
    const response = await api.post('/v1/cardsync/oracle/test');
    return response.data;
};

const updateOracleConfig = async (data) => {
    const response = await api.put('/v1/cardsync/oracle/config', data);
    return response.data;
};

const getExpenseReport = async (reportHeaderId) => {
    // Calling the direct requested root-level API endpoint
    const response = await api.get(`/ebs-record/${reportHeaderId}`);
    return response.data;
};

// ============================================================================
// EXPORT
// ============================================================================

export default {
    // Submissions
    submitExpense,
    submitBulkExpenses,
    getSubmissions,
    getSubmission,
    reviewSubmission,
    deleteSubmission,
    clearAllSubmissions,
    saveExpenseToBackend,
    getUnifiedExpenses,

    // Pipeline
    runPipeline,
    getPipelineLog,
    getPipelineStatus,

    // Exceptions
    getExceptions,
    getExceptionStats,
    resolveException,

    // Dashboard
    getDashboardStats,
    getDashboardTrends,
    getAgentPerformance,

    // Policies
    getPolicies,
    createPolicy,
    updatePolicy,
    deletePolicy,

    // Oracle
    getOracleStatus,
    testOracleConnection,
    updateOracleConfig,
    getExpenseReport,
};
