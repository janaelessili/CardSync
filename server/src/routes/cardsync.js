/**
 * CardSync Engine Routes
 * 
 * 20 API endpoints for the expense processing pipeline.
 * All routes are scoped by organizationId from JWT token.
 */

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const oracleDB = require('../utils/oracleDB');

const prisma = new PrismaClient();

// Auth middleware — reuses same pattern as manager.js
const authCheck = (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'No token provided' });
        }
        const token = authHeader.substring(7);
        req.user = jwt.verify(token, process.env.JWT_SECRET);
        next();
    } catch (error) {
        return res.status(401).json({ error: 'Invalid token' });
    }
};

router.use(authCheck);

// ============================================================================
// EXPENSE SUBMISSIONS (6 endpoints)
// ============================================================================

/**
 * POST /cardsync/submit
 * Upload a receipt and create a new expense submission
 */
router.post('/submit', async (req, res) => {
    try {
        const { organizationId, id: userId } = req.user;
        const {
            merchant,
            transactionDate,
            amount,
            taxAmount,
            currency,
            cardSuffix,
            oracleEmployeeId,
            receiptUrl,
            ocrConfidence,
        } = req.body;

        const submission = await prisma.expenseSubmission.create({
            data: {
                organizationId,
                employeeId: userId,
                merchant,
                transactionDate: transactionDate ? new Date(transactionDate) : null,
                amount: amount ? parseFloat(amount) : null,
                taxAmount: taxAmount ? parseFloat(taxAmount) : null,
                currency,
                cardSuffix,
                oracleEmployeeId: oracleEmployeeId ? parseInt(oracleEmployeeId) : null,
                receiptUrl,
                ocrConfidence: ocrConfidence ? parseFloat(ocrConfidence) : null,
                status: 'PENDING',
            },
            include: {
                submitter: {
                    select: { id: true, displayName: true, email: true }
                }
            }
        });

        res.status(201).json(submission);
    } catch (error) {
        console.error('[CardSync] Submit error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * POST /cardsync/submit-bulk
 * Upload multiple receipts for batch processing
 */
router.post('/submit-bulk', async (req, res) => {
    try {
        const { organizationId, id: userId } = req.user;
        const { submissions } = req.body;

        if (!Array.isArray(submissions) || submissions.length === 0) {
            return res.status(400).json({ error: 'submissions array is required' });
        }

        const created = await prisma.$transaction(
            submissions.map(s => prisma.expenseSubmission.create({
                data: {
                    organizationId,
                    employeeId: userId,
                    merchant: s.merchant,
                    transactionDate: s.transactionDate ? new Date(s.transactionDate) : null,
                    amount: s.amount ? parseFloat(s.amount) : null,
                    taxAmount: s.taxAmount ? parseFloat(s.taxAmount) : null,
                    currency: s.currency,
                    cardSuffix: s.cardSuffix,
                    oracleEmployeeId: s.oracleEmployeeId ? parseInt(s.oracleEmployeeId) : null,
                    receiptUrl: s.receiptUrl,
                    ocrConfidence: s.ocrConfidence ? parseFloat(s.ocrConfidence) : null,
                    status: 'PENDING',
                }
            }))
        );

        res.status(201).json({ count: created.length, submissions: created });
    } catch (error) {
        console.error('[CardSync] Bulk submit error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * GET /cardsync/submissions
 * List all submissions for the organization with filters
 */
router.get('/submissions', async (req, res) => {
    try {
        const { organizationId } = req.user;
        const { status, matchStatus, employeeId, from, to, page = 1, limit = 20 } = req.query;

        const where = { organizationId };
        if (status) where.status = status;
        if (matchStatus) where.matchStatus = matchStatus;
        if (employeeId) where.employeeId = employeeId;
        if (from || to) {
            where.createdAt = {};
            if (from) where.createdAt.gte = new Date(from);
            if (to) where.createdAt.lte = new Date(to);
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [submissions, total] = await Promise.all([
            prisma.expenseSubmission.findMany({
                where,
                include: {
                    submitter: {
                        select: { id: true, displayName: true, email: true }
                    }
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: parseInt(limit),
            }),
            prisma.expenseSubmission.count({ where }),
        ]);

        res.json({ submissions, total, page: parseInt(page), limit: parseInt(limit) });
    } catch (error) {
        console.error('[CardSync] List submissions error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * GET /cardsync/submissions/:id
 * Get a single submission with full audit trail
 */
router.get('/submissions/:id', async (req, res) => {
    try {
        const { organizationId } = req.user;

        const submission = await prisma.expenseSubmission.findFirst({
            where: { id: req.params.id, organizationId },
            include: {
                submitter: {
                    select: { id: true, displayName: true, email: true }
                },
                reviewer: {
                    select: { id: true, displayName: true, email: true }
                },
                pipelineExecutions: {
                    orderBy: { agentOrder: 'asc' }
                }
            }
        });

        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        res.json(submission);
    } catch (error) {
        console.error('[CardSync] Get submission error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * PUT /cardsync/submissions/:id/review
 * Submit a manual review decision (approve/reject/reprocess)
 */
router.put('/submissions/:id/review', async (req, res) => {
    try {
        const { organizationId, id: userId } = req.user;
        const { decision, notes } = req.body; // decision: 'approve' | 'reject' | 'reprocess'

        const submission = await prisma.expenseSubmission.findFirst({
            where: { id: req.params.id, organizationId },
        });

        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        let newStatus;
        switch (decision) {
            case 'approve':
                newStatus = 'APPROVED';
                break;
            case 'reject':
                newStatus = 'REJECTED';
                break;
            case 'reprocess':
                newStatus = 'PENDING';
                break;
            default:
                return res.status(400).json({ error: 'Invalid decision. Use: approve, reject, or reprocess' });
        }

        const updated = await prisma.expenseSubmission.update({
            where: { id: req.params.id },
            data: {
                status: newStatus,
                reviewedBy: userId,
                reviewedAt: new Date(),
                reviewNotes: notes,
                ...(decision === 'reprocess' && { retryCount: { increment: 1 } }),
            },
            include: {
                submitter: {
                    select: { id: true, displayName: true, email: true }
                }
            }
        });

        res.json(updated);
    } catch (error) {
        console.error('[CardSync] Review error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * DELETE /cardsync/submissions/clear-all
 * Wipe all organizational submissions (DANGER: cannot be undone)
 */
router.delete('/submissions/clear-all', async (req, res) => {
    try {
        const { organizationId } = req.user;

        // Deleting all submissions for this org
        // Cascade onDelete in prisma schema will handle PipelineExecutions automatically
        const result = await prisma.expenseSubmission.deleteMany({
            where: { organizationId }
        });

        res.json({ 
            message: 'All expense records cleared successfully', 
            count: result.count 
        });
    } catch (error) {
        console.error('[CardSync] Clear all error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * DELETE /cardsync/submissions/:id
 * Cancel/delete a pending submission
 */
router.delete('/submissions/:id', async (req, res) => {
    try {
        const { organizationId, id: userId } = req.user;

        const submission = await prisma.expenseSubmission.findFirst({
            where: { id: req.params.id, organizationId, employeeId: userId },
        });

        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        if (!['PENDING', 'FAILED', 'OCR_REVIEW'].includes(submission.status)) {
            return res.status(400).json({ error: 'Can only delete pending or failed submissions' });
        }

        await prisma.expenseSubmission.delete({ where: { id: req.params.id } });
        res.json({ message: 'Submission deleted' });
    } catch (error) {
        console.error('[CardSync] Delete error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ============================================================================
// PIPELINE & PROCESSING (3 endpoints)
// ============================================================================

/**
 * POST /cardsync/pipeline/run/:submissionId
 * Trigger/re-run the pipeline for a submission
 */
router.post('/pipeline/run/:submissionId', async (req, res) => {
    try {
        const { organizationId } = req.user;

        const submission = await prisma.expenseSubmission.findFirst({
            where: { id: req.params.submissionId, organizationId },
        });

        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        // Update status to PROCESSING
        await prisma.expenseSubmission.update({
            where: { id: req.params.submissionId },
            data: { status: 'PROCESSING' },
        });

        // Pipeline execution will be handled by the orchestrator agent
        // For now, return acknowledgment
        res.json({
            message: 'Pipeline triggered',
            submissionId: req.params.submissionId,
            status: 'PROCESSING',
        });
    } catch (error) {
        console.error('[CardSync] Pipeline run error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * GET /cardsync/pipeline/log/:submissionId
 * Get full pipeline execution log for a submission
 */
router.get('/pipeline/log/:submissionId', async (req, res) => {
    try {
        const { organizationId } = req.user;

        const logs = await prisma.pipelineExecution.findMany({
            where: {
                submissionId: req.params.submissionId,
                organizationId,
            },
            orderBy: { agentOrder: 'asc' },
        });

        res.json(logs);
    } catch (error) {
        console.error('[CardSync] Pipeline log error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * GET /cardsync/pipeline/status/:submissionId
 * Get current pipeline status for a submission
 */
router.get('/pipeline/status/:submissionId', async (req, res) => {
    try {
        const { organizationId } = req.user;

        const submission = await prisma.expenseSubmission.findFirst({
            where: { id: req.params.submissionId, organizationId },
            select: {
                id: true,
                status: true,
                matchStatus: true,
                policyStatus: true,
                workflowStatus: true,
                exceptionType: true,
                exceptionReason: true,
            }
        });

        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        const latestAgent = await prisma.pipelineExecution.findFirst({
            where: { submissionId: req.params.submissionId, organizationId },
            orderBy: { agentOrder: 'desc' },
        });

        res.json({
            ...submission,
            currentAgent: latestAgent?.agentName || null,
            currentAgentOrder: latestAgent?.agentOrder || 0,
            agentStatus: latestAgent?.status || null,
        });
    } catch (error) {
        console.error('[CardSync] Pipeline status error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ============================================================================
// EXCEPTION QUEUE (3 endpoints)
// ============================================================================

/**
 * GET /cardsync/exceptions
 * List all submissions needing manual review
 */
router.get('/exceptions', async (req, res) => {
    try {
        const { organizationId } = req.user;
        const { exceptionType, page = 1, limit = 20 } = req.query;

        const where = {
            organizationId,
            status: { in: ['MANUAL_REVIEW', 'FAILED', 'OCR_REVIEW', 'MULTI_MATCH'] },
        };
        if (exceptionType) where.exceptionType = exceptionType;

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [exceptions, total] = await Promise.all([
            prisma.expenseSubmission.findMany({
                where,
                include: {
                    submitter: {
                        select: { id: true, displayName: true, email: true }
                    }
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: parseInt(limit),
            }),
            prisma.expenseSubmission.count({ where }),
        ]);

        res.json({ exceptions, total, page: parseInt(page), limit: parseInt(limit) });
    } catch (error) {
        console.error('[CardSync] List exceptions error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * GET /cardsync/exceptions/stats
 * Get exception counts grouped by type
 */
router.get('/exceptions/stats', async (req, res) => {
    try {
        const { organizationId } = req.user;

        const stats = await prisma.expenseSubmission.groupBy({
            by: ['exceptionType'],
            where: {
                organizationId,
                status: { in: ['MANUAL_REVIEW', 'FAILED', 'OCR_REVIEW', 'MULTI_MATCH'] },
                exceptionType: { not: null },
            },
            _count: { id: true },
        });

        const total = stats.reduce((sum, s) => sum + s._count.id, 0);
        const byType = {};
        stats.forEach(s => {
            byType[s.exceptionType] = s._count.id;
        });

        res.json({ total, byType });
    } catch (error) {
        console.error('[CardSync] Exception stats error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * PUT /cardsync/exceptions/:id/resolve
 * Resolve an exception with notes
 */
router.put('/exceptions/:id/resolve', async (req, res) => {
    try {
        const { organizationId, id: userId } = req.user;
        const { resolution, notes, selectedTrxId } = req.body;

        const submission = await prisma.expenseSubmission.findFirst({
            where: { id: req.params.id, organizationId },
        });

        if (!submission) {
            return res.status(404).json({ error: 'Exception not found' });
        }

        let updateData = {
            reviewedBy: userId,
            reviewedAt: new Date(),
            reviewNotes: notes,
        };

        switch (resolution) {
            case 'approve':
                updateData.status = 'VALIDATED';
                updateData.exceptionType = null;
                break;
            case 'reject':
                updateData.status = 'REJECTED';
                break;
            case 'select_match':
                // For multi-match: user selected a specific transaction
                updateData.status = 'MATCHED';
                updateData.oracleTrxId = selectedTrxId ? parseInt(selectedTrxId) : null;
                updateData.matchStatus = 'MATCHED';
                updateData.exceptionType = null;
                break;
            case 'reprocess':
                updateData.status = 'PENDING';
                updateData.retryCount = { increment: 1 };
                break;
            default:
                return res.status(400).json({ error: 'Invalid resolution' });
        }

        const updated = await prisma.expenseSubmission.update({
            where: { id: req.params.id },
            data: updateData,
        });

        res.json(updated);
    } catch (error) {
        console.error('[CardSync] Resolve exception error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ============================================================================
// DASHBOARD & ANALYTICS (3 endpoints)
// ============================================================================

/**
 * GET /cardsync/dashboard/stats
 * Pipeline KPIs for the dashboard
 */
router.get('/dashboard/stats', async (req, res) => {
    try {
        const { organizationId } = req.user;

        const [total, pending, processing, matched, validated, submitted, approved, rejected, manualReview, failed] = await Promise.all([
            prisma.expenseSubmission.count({ where: { organizationId } }),
            prisma.expenseSubmission.count({ where: { organizationId, status: 'PENDING' } }),
            prisma.expenseSubmission.count({ where: { organizationId, status: 'PROCESSING' } }),
            prisma.expenseSubmission.count({ where: { organizationId, status: 'MATCHED' } }),
            prisma.expenseSubmission.count({ where: { organizationId, status: 'VALIDATED' } }),
            prisma.expenseSubmission.count({ where: { organizationId, status: 'SUBMITTED' } }),
            prisma.expenseSubmission.count({ where: { organizationId, status: 'APPROVED' } }),
            prisma.expenseSubmission.count({ where: { organizationId, status: 'REJECTED' } }),
            prisma.expenseSubmission.count({ where: { organizationId, status: 'MANUAL_REVIEW' } }),
            prisma.expenseSubmission.count({ where: { organizationId, status: 'FAILED' } }),
        ]);

        // Sum of approved amounts
        const totalApproved = await prisma.expenseSubmission.aggregate({
            where: { organizationId, status: 'APPROVED' },
            _sum: { amount: true },
        });

        res.json({
            total,
            pending,
            processing,
            matched,
            validated,
            submitted,
            approved,
            rejected,
            manualReview,
            failed,
            totalApprovedAmount: totalApproved._sum.amount || 0,
            successRate: total > 0 ? Math.round((approved / total) * 100) : 0,
        });
    } catch (error) {
        console.error('[CardSync] Dashboard stats error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * GET /cardsync/dashboard/trends
 * Processing trends over time
 */
router.get('/dashboard/trends', async (req, res) => {
    try {
        const { organizationId } = req.user;
        const { days = 7 } = req.query;

        const startDate = new Date();
        startDate.setDate(startDate.getDate() - parseInt(days));

        const submissions = await prisma.expenseSubmission.findMany({
            where: {
                organizationId,
                createdAt: { gte: startDate },
            },
            select: {
                createdAt: true,
                status: true,
            },
            orderBy: { createdAt: 'asc' },
        });

        // Group by date
        const trends = {};
        submissions.forEach(s => {
            const date = s.createdAt.toISOString().split('T')[0];
            if (!trends[date]) {
                trends[date] = { date, total: 0, approved: 0, failed: 0, manualReview: 0 };
            }
            trends[date].total++;
            if (s.status === 'APPROVED') trends[date].approved++;
            if (s.status === 'FAILED') trends[date].failed++;
            if (s.status === 'MANUAL_REVIEW') trends[date].manualReview++;
        });

        res.json(Object.values(trends));
    } catch (error) {
        console.error('[CardSync] Trends error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * GET /cardsync/dashboard/agent-performance
 * Per-agent success rates and average durations
 */
router.get('/dashboard/agent-performance', async (req, res) => {
    try {
        const { organizationId } = req.user;

        const agentStats = await prisma.pipelineExecution.groupBy({
            by: ['agentName', 'status'],
            where: { organizationId },
            _count: { id: true },
            _avg: { durationMs: true },
        });

        // Restructure into per-agent summaries
        const byAgent = {};
        agentStats.forEach(s => {
            if (!byAgent[s.agentName]) {
                byAgent[s.agentName] = { agentName: s.agentName, total: 0, completed: 0, failed: 0, avgDurationMs: 0 };
            }
            byAgent[s.agentName].total += s._count.id;
            if (s.status === 'COMPLETED') {
                byAgent[s.agentName].completed += s._count.id;
                byAgent[s.agentName].avgDurationMs = Math.round(s._avg.durationMs || 0);
            }
            if (s.status === 'FAILED') {
                byAgent[s.agentName].failed += s._count.id;
            }
        });

        // Calculate success rates
        Object.values(byAgent).forEach(a => {
            a.successRate = a.total > 0 ? Math.round((a.completed / a.total) * 100) : 0;
        });

        res.json(Object.values(byAgent));
    } catch (error) {
        console.error('[CardSync] Agent performance error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ============================================================================
// SPENDING POLICIES (4 endpoints)
// ============================================================================

/**
 * GET /cardsync/policies
 */
router.get('/policies', async (req, res) => {
    try {
        const { organizationId } = req.user;
        const policies = await prisma.spendingPolicy.findMany({
            where: { organizationId },
            orderBy: { createdAt: 'desc' },
        });
        res.json(policies);
    } catch (error) {
        console.error('[CardSync] List policies error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * POST /cardsync/policies
 */
router.post('/policies', async (req, res) => {
    try {
        const { organizationId } = req.user;
        const { name, merchantCategory, maxAmount, currency, requiresApproval } = req.body;

        if (!name) {
            return res.status(400).json({ error: 'Policy name is required' });
        }

        const policy = await prisma.spendingPolicy.create({
            data: {
                organizationId,
                name,
                merchantCategory,
                maxAmount: maxAmount ? parseFloat(maxAmount) : null,
                currency,
                requiresApproval: requiresApproval || false,
            },
        });

        res.status(201).json(policy);
    } catch (error) {
        console.error('[CardSync] Create policy error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * PUT /cardsync/policies/:id
 */
router.put('/policies/:id', async (req, res) => {
    try {
        const { organizationId } = req.user;
        const { name, merchantCategory, maxAmount, currency, requiresApproval, isActive } = req.body;

        const existing = await prisma.spendingPolicy.findFirst({
            where: { id: req.params.id, organizationId },
        });

        if (!existing) {
            return res.status(404).json({ error: 'Policy not found' });
        }

        const policy = await prisma.spendingPolicy.update({
            where: { id: req.params.id },
            data: {
                ...(name !== undefined && { name }),
                ...(merchantCategory !== undefined && { merchantCategory }),
                ...(maxAmount !== undefined && { maxAmount: maxAmount ? parseFloat(maxAmount) : null }),
                ...(currency !== undefined && { currency }),
                ...(requiresApproval !== undefined && { requiresApproval }),
                ...(isActive !== undefined && { isActive }),
            },
        });

        res.json(policy);
    } catch (error) {
        console.error('[CardSync] Update policy error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * DELETE /cardsync/policies/:id
 */
router.delete('/policies/:id', async (req, res) => {
    try {
        const { organizationId } = req.user;

        const existing = await prisma.spendingPolicy.findFirst({
            where: { id: req.params.id, organizationId },
        });

        if (!existing) {
            return res.status(404).json({ error: 'Policy not found' });
        }

        await prisma.spendingPolicy.delete({ where: { id: req.params.id } });
        res.json({ message: 'Policy deleted' });
    } catch (error) {
        console.error('[CardSync] Delete policy error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ============================================================================
// ORACLE CONNECTION (3 endpoints)
// ============================================================================

/**
 * GET /cardsync/oracle/status
 */
router.get('/oracle/status', async (req, res) => {
    try {
        const { organizationId } = req.user;

        const config = await prisma.oracleConnection.findUnique({
            where: { organizationId },
        });

        res.json({
            configured: oracleDB.isConfigured(),
            thickModeEnabled: oracleDB.thickModeEnabled,
            savedConfig: config || null,
        });
    } catch (error) {
        console.error('[CardSync] Oracle status error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * POST /cardsync/oracle/test
 */
router.post('/oracle/test', async (req, res) => {
    try {
        const { organizationId } = req.user;
        const result = await oracleDB.testConnection();
        res.json(result);
    } catch (error) {
        console.error('[CardSync] Oracle test error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * GET /cardsync/ebs-record/:reportHeaderId
 * Fetches the actual report record from Oracle EBS
 */
router.get('/ebs-record/:reportHeaderId', async (req, res) => {
    try {
        const { reportHeaderId } = req.params;
        const [headerResult, linesResult] = await Promise.all([
            oracleDB.getExpenseReportHeader(reportHeaderId),
            oracleDB.getExpenseReportLines(reportHeaderId),
        ]);

        const header = headerResult[0];

        const mappedHeader = header ? {
            report_header_id: header.REPORT_HEADER_ID,
            employee_id: header.EMPLOYEE_ID,
            week_end_date: header.WEEK_END_DATE,
            currency_code: header.DEFAULT_CURRENCY_CODE,
            description: header.DESCRIPTION,
            total_amount: header.TOTAL,
            creation_date: header.CREATION_DATE
        } : null;

        const mappedLines = (linesResult || []).map(line => ({
            report_line_id: line.REPORT_LINE_ID,
            item_description: line.ITEM_DESCRIPTION,
            amount: line.AMOUNT,
            currency_code: line.CURRENCY_CODE,
            merchant_name: line.MERCHANT_NAME,
            line_type: line.LINE_TYPE_LOOKUP_CODE,
            start_expense_date: line.START_EXPENSE_DATE,
            set_of_books_id: line.SET_OF_BOOKS_ID
        }));

        res.json({
            header: mappedHeader,
            lines: mappedLines,
        });
    } catch (error) {
        console.error('[CardSync] Oracle fetch report error:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * PUT /cardsync/oracle/config
 */
router.put('/oracle/config', async (req, res) => {
    try {
        const { organizationId } = req.user;
        const { host, port, serviceName, username } = req.body;

        const config = await prisma.oracleConnection.upsert({
            where: { organizationId },
            update: {
                ...(host && { host }),
                ...(port && { port: parseInt(port) }),
                ...(serviceName && { serviceName }),
                ...(username && { username }),
                status: 'UNTESTED',
            },
            create: {
                organizationId,
                host: host || '',
                port: port ? parseInt(port) : 1521,
                serviceName: serviceName || '',
                username: username || '',
            },
        });

        res.json(config);
    } catch (error) {
        console.error('[CardSync] Oracle config error:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
