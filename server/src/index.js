process.on('uncaughtException', (err) => {
  console.error('CRASH PREVENTED:', err.message, err.stack);
});
process.on('unhandledRejection', (reason) => {
  console.error('REJECTION PREVENTED:', reason);
});

const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

// Oracle thick mode is initialized by ./utils/oracleDB.js when first required

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging middleware
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
});

// Health check endpoint
app.get('/api/health', (req, res) => {
    try {
        res.json({
            status: 'ok',
            timestamp: new Date().toISOString(),
            service: 'YourApp by MicroMind API',
            version: '1.0.0'
        });
    } catch (error) {
        console.error('[Health] Error:', error);
        res.status(500).json({ error: error.message });
    }
});

// API Routes
const authRoutes = require('./routes/auth');
const managerRoutes = require('./routes/manager');
const organizationRoutes = require('./routes/organization');
app.use('/api/auth', authRoutes);
app.use('/api/manager', managerRoutes);
app.use('/api/organization', organizationRoutes);
const dashboardRoutes = require('./routes/dashboards');
app.use('/api/dashboards', dashboardRoutes);
const aiRoutes = require('./routes/ai');
app.use('/api/v1/ai', aiRoutes);
const cardsyncRoutes = require('./routes/cardsync');
app.use('/api/v1/cardsync', cardsyncRoutes);

const fs = require('fs');
const path = require('path');
const DATA_FILE = path.join(__dirname, '..', 'expenses.json');

function loadExpenses() {
    if (fs.existsSync(DATA_FILE)) {
        try {
            return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        } catch (e) {
            console.error('[loadExpenses] Error parsing json:', e);
            return [];
        }
    }
    return [];
}

function saveExpenses(expenses) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(expenses, null, 2));
}

// GET all expenses for an organization
// This is exactly as requested: GET /api/expenses
app.get('/api/expenses', (req, res) => {
    try {
        const expenses = loadExpenses();
        console.log(`[GET-Expenses] Hit endpoint. Returning ${expenses.length} records.`);
        res.json({ success: true, count: expenses.length, expenses: expenses });
    } catch (error) {
        console.error('[GET-Expenses] Error:', error);
        res.status(500).json({ error: error.message || 'Failed to fetch expenses' });
    }
});

// POST a new expense record after pipeline completion
// This is exactly as requested: POST /api/expenses
app.post('/api/expenses', (req, res) => {
    try {
        console.log(`[POST-Expense] Hit endpoint with body:`, req.body);
        const { 
            merchant, transaction_date, total_amount, currency, 
            category, status, report_header_id, exception_type, employee
        } = req.body;

        const incomingId = req.body.id || Date.now().toString();
        const newExpense = {
            id: incomingId,
            merchant,
            transactionDate: transaction_date || new Date().toISOString(),
            amount: total_amount,
            currency: currency || 'USD',
            category: category || 'General',
            status: status || 'PENDING',
            expenseReportId: report_header_id || null,
            report_header_id: report_header_id ? Number(report_header_id) : null,
            exceptionType: exception_type || null,
            ocrConfidence: 0.95,
            submitter: { displayName: employee || 'Unknown User' },
            createdAt: new Date().toISOString()
        };

        const expenses = loadExpenses();
        const existingIdx = expenses.findIndex(e => e.id === incomingId);
        
        if (existingIdx !== -1) {
            // Update existing entry
            expenses[existingIdx] = { ...expenses[existingIdx], ...newExpense };
            console.log(`[POST-Expense] Updated existing expense: ${incomingId}. Total array size: ${expenses.length}`);
        } else {
            // Insert new entry
            expenses.push(newExpense);
            console.log(`[POST-Expense] Successfully saved expense to history: ${incomingId}. Total array size now: ${expenses.length}`);
        }
        
        saveExpenses(expenses);
        
        res.json({ success: true, message: 'Expense record saved', id: incomingId, expense: expenses[existingIdx !== -1 ? existingIdx : expenses.length - 1] });
    } catch (error) {
        console.error('[POST-Expense] Exact Error:', error);
        res.status(500).json({ error: error.message || 'Failed to save expense' });
    }
});

// Endpoint to clear all expenses for an organization
// This is exactly as requested: DELETE /api/expenses/all
app.delete('/api/expenses/all', (req, res) => {
    try {
        saveExpenses([]);
        console.log(`[Clear-All] Cleared all expenses from JSON file`);
        res.json({ 
            success: true,
            message: 'All records cleared successfully', 
            count: 0 
        });
    } catch (error) {
        console.error('[Clear-All] Exact Error:', error);
        res.status(500).json({ error: error.message || 'Failed to clear records' });
    }
});

// GET /api/ebs-record/:reportHeaderId - route to view EBS records
// Uses the same oracleDB utility (thick mode) as match_card_transaction and other agent tools
const { getExpenseReportHeader, getExpenseReportLines } = require('./utils/oracleDB');
app.get('/api/ebs-record/:reportHeaderId', async (req, res) => {
  const reportHeaderId = req.params.reportHeaderId;
  try {
    const headerRows = await getExpenseReportHeader(reportHeaderId);
    const lineRows = await getExpenseReportLines(reportHeaderId);

    if (!headerRows || headerRows.length === 0) {
      return res.json({ header: null, lines: [] });
    }

    const h = headerRows[0];
    res.json({
      header: {
        REPORT_HEADER_ID: h.REPORT_HEADER_ID,
        EMPLOYEE_ID: h.EMPLOYEE_ID,
        WEEK_END_DATE: h.WEEK_END_DATE,
        DEFAULT_CURRENCY_CODE: h.DEFAULT_CURRENCY_CODE,
        DESCRIPTION: h.DESCRIPTION,
        TOTAL: h.TOTAL,
        CREATION_DATE: h.CREATION_DATE
      },
      lines: (lineRows || []).map(l => ({
        REPORT_LINE_ID: l.REPORT_LINE_ID,
        REPORT_HEADER_ID: l.REPORT_HEADER_ID,
        ITEM_DESCRIPTION: l.ITEM_DESCRIPTION,
        AMOUNT: l.AMOUNT,
        CURRENCY_CODE: l.CURRENCY_CODE,
        MERCHANT_NAME: l.MERCHANT_NAME,
        LINE_TYPE_LOOKUP_CODE: l.LINE_TYPE_LOOKUP_CODE,
        START_EXPENSE_DATE: l.START_EXPENSE_DATE,
        SET_OF_BOOKS_ID: l.SET_OF_BOOKS_ID,
        CREATION_DATE: l.CREATION_DATE
      }))
    });
  } catch(err) {
    console.error('EBS Record Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});


// Placeholder routes
app.get('/api', (req, res) => {
    try {
        res.json({
            message: 'YourApp by MicroMind API',
            version: '1.0.0',
            endpoints: {
                health: '/api/health',
                auth: '/api/auth/*',
                dashboards: '/api/dashboards/*',
                reports: '/api/reports/*',
                documents: '/api/documents/*'
            }
        });
    } catch (error) {
        console.error('[API Base] Error:', error);
        res.status(500).json({ error: error.message });
    }
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        error: 'Not Found',
        message: `Route ${req.method} ${req.path} not found`
    });
});

// Error handler
app.use((err, req, res, next) => {
    console.error('Error:', err);
    res.status(err.status || 500).json({
        error: err.message || 'Internal Server Error',
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
});

// Top-level crash hooks moved to the top of the file as requested

// Start server
app.listen(PORT, () => {
    console.log('');
    console.log('🚀 YourApp by MicroMind Server');
    console.log(`📡 Server running on port ${PORT}`);
    console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`✅ Health check: http://localhost:${PORT}/api/health`);
    console.log('');
});

module.exports = app;
