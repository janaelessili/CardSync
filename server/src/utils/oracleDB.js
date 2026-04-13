/**
 * Oracle Database Utility — CardSync Engine
 * 
 * Provides secure connection management and query execution
 * for Oracle EBS database access.
 * 
 * This Oracle EBS instance uses Native Network Encryption (NNE),
 * which requires Thick mode (Oracle Instant Client).
 * 
 * SETUP INSTRUCTIONS:
 * 1. Download Oracle Instant Client Basic from:
 *    https://www.oracle.com/database/technologies/instant-client/downloads.html
 * 2. Extract to a folder (e.g., C:\oracle\instantclient_21_x)
 * 3. Set ORACLE_CLIENT_PATH env var, OR add to system PATH
 * 
 * PRODUCTION RULE: Credentials must be injected via environment variables.
 * Never hardcode credentials or store them in the database.
 */

const oracledb = require('oracledb');

// Attempt to initialize Thick mode for NNE-encrypted Oracle connections
let thickModeEnabled = false;
try {
    const clientPath = process.env.ORACLE_CLIENT_PATH;
    if (clientPath) {
        oracledb.initOracleClient({ libDir: clientPath });
    } else {
        oracledb.initOracleClient();  // Use system PATH
    }
    thickModeEnabled = true;
    console.log('[OracleDB] Thick mode enabled (NNE encryption supported)');
} catch (err) {
    console.warn('[OracleDB] Thick mode unavailable:', err.message);
    console.warn('[OracleDB] Using Thin mode — NNE-encrypted Oracle servers will fail.');
    console.warn('[OracleDB] Install Oracle Instant Client and set ORACLE_CLIENT_PATH to enable Thick mode.');
}

/**
 * Get Oracle connection configuration from environment variables
 */
function getConnectionConfig() {
    const user = process.env.ORACLE_USER;
    const password = process.env.ORACLE_PASSWORD;
    const connectString = process.env.ORACLE_CONNECT_STRING;

    if (!user || !password || !connectString) {
        throw new Error(
            'Oracle EBS connection not configured. Set ORACLE_USER, ORACLE_PASSWORD, and ORACLE_CONNECT_STRING environment variables.'
        );
    }

    return { user, password, connectString };
}

/**
 * Execute a read-only SELECT query against Oracle EBS
 * 
 * @param {string} sql - The SQL query to execute
 * @param {Object} bindParams - Named bind parameters (e.g., { employee_id: 123 })
 * @param {Object} options - Additional options (maxRows, etc.)
 * @returns {Promise<Array<Object>>} Array of row objects
 */
async function executeQuery(sql, bindParams = {}, options = {}) {
    let connection;
    try {
        const config = getConnectionConfig();
        connection = await oracledb.getConnection(config);

        // Default to object output format
        const result = await connection.execute(sql, bindParams, {
            outFormat: oracledb.OUT_FORMAT_OBJECT,
            maxRows: options.maxRows || 1000,
            ...options,
        });

        return result.rows || [];
    } catch (error) {
        console.error('[OracleDB] Query error:', error.message);
        throw error;
    } finally {
        if (connection) {
            try {
                await connection.close();
            } catch (err) {
                console.error('[OracleDB] Error closing connection:', err.message);
            }
        }
    }
}

/**
 * Execute a DML statement (INSERT, UPDATE) with commit
 * Used for creating expense reports in OIE interface tables
 * 
 * @param {string} sql - The DML SQL to execute
 * @param {Object} bindParams - Named bind parameters
 * @returns {Promise<Object>} Result with rowsAffected
 */
async function executeDML(sql, bindParams = {}) {
    let connection;
    try {
        const config = getConnectionConfig();
        connection = await oracledb.getConnection(config);

        const result = await connection.execute(sql, bindParams, {
            autoCommit: true,
        });

        return {
            rowsAffected: result.rowsAffected || 0,
            lastRowid: result.lastRowid,
        };
    } catch (error) {
        console.error('[OracleDB] DML error:', error.message);
        throw error;
    } finally {
        if (connection) {
            try {
                await connection.close();
            } catch (err) {
                console.error('[OracleDB] Error closing connection:', err.message);
            }
        }
    }
}

/**
 * Execute a PL/SQL block (for complex operations like OIE insert)
 * 
 * @param {string} plsql - The PL/SQL block to execute
 * @param {Object} bindParams - Named bind parameters
 * @returns {Promise<Object>} Result with output binds if any
 */
async function executePLSQL(plsql, bindParams = {}) {
    let connection;
    try {
        const config = getConnectionConfig();
        connection = await oracledb.getConnection(config);

        const result = await connection.execute(plsql, bindParams, {
            autoCommit: true,
        });

        return {
            rowsAffected: result.rowsAffected || 0,
            outBinds: result.outBinds || {},
        };
    } catch (error) {
        console.error('[OracleDB] PL/SQL error:', error.message);
        throw error;
    } finally {
        if (connection) {
            try {
                await connection.close();
            } catch (err) {
                console.error('[OracleDB] Error closing connection:', err.message);
            }
        }
    }
}

/**
 * Test the Oracle EBS connection
 * 
 * @returns {Promise<Object>} { connected: boolean, serverVersion: string, error?: string }
 */
async function testConnection() {
    let connection;
    try {
        const config = getConnectionConfig();
        connection = await oracledb.getConnection(config);

        // Simple connectivity test
        const result = await connection.execute(
            'SELECT SYSDATE AS current_time FROM DUAL',
            {},
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );

        return {
            connected: true,
            serverVersion: connection.oracleServerVersionString || 'unknown',
            serverTime: result.rows[0]?.CURRENT_TIME,
        };
    } catch (error) {
        return {
            connected: false,
            error: error.message,
        };
    } finally {
        if (connection) {
            try {
                await connection.close();
            } catch (err) {
                // Ignore close errors during test
            }
        }
    }
}

// ============================================================================
// CARDSYNC AGENT-SPECIFIC QUERY FUNCTIONS
// ============================================================================

/**
 * Agent 2: Transaction Matching
 * Search for unassigned credit card transactions matching the receipt
 */
async function matchCreditCardTransaction({ employeeId, cardSuffix, amount, transactionDate, toleranceDays = 3 }) {
    const sql = `
        SELECT trx_id,
               employee_id,
               amount,
               expensed_amount,
               transaction_date,
               card_number,
               merchant_name
        FROM APPS.AP_CREDIT_CARD_TRXNS_ALL
        WHERE employee_id = :employee_id
          AND card_number LIKE '%' || :card_suffix
          AND ROUND(amount, 2) = ROUND(:amount, 2)
          AND transaction_date BETWEEN TO_DATE(:transaction_date, 'YYYY-MM-DD') - :tolerance_days
                                     AND TO_DATE(:transaction_date, 'YYYY-MM-DD') + :tolerance_days
        ORDER BY ABS(transaction_date - TO_DATE(:transaction_date, 'YYYY-MM-DD'))
        FETCH FIRST 10 ROWS ONLY
    `;

    return executeQuery(sql, {
        employee_id: employeeId,
        card_suffix: cardSuffix,
        amount: parseFloat(amount),
        transaction_date: transactionDate,
        tolerance_days: toleranceDays
    });
}

/**
 * Agent 3: Tax Processing — Validate tax rate
 */
async function validateTaxRate({ currencyCode }) {
    const sql = `
        SELECT tax_rate_id,
               tax_rate_code,
               percentage_rate,
               active_flag
        FROM APPS.ZX_RATES_B
        WHERE active_flag = 'Y'
          AND tax_rate_code IS NOT NULL
        FETCH FIRST 50 ROWS ONLY
    `;
    return executeQuery(sql, {});
}

/**
 * Agent 3: Tax Processing — Get tax lines for validation
 */
async function getTaxLines({ trxId }) {
    const sql = `
        SELECT tax_line_id,
               trx_id,
               tax_rate,
               tax_amt,
               taxable_amt,
               tax_rate_code
        FROM APPS.ZX_LINES
        WHERE trx_id = :trx_id
    `;
    return executeQuery(sql, { trx_id: trxId });
}

/**
 * Agent 4: Validation — Currency validation
 */
async function validateCurrency({ currencyCode }) {
    const sql = `
        SELECT currency_code,
               precision,
               name,
               enabled_flag
        FROM APPS.FND_CURRENCIES
        WHERE currency_code = :currency_code
    `;
    return executeQuery(sql, { currency_code: currencyCode });
}

/**
 * Agent 4: Validation — Employee assignment check
 */
async function validateEmployee({ employeeId }) {
    const sql = `
        SELECT person_id,
               employee_number,
               full_name,
               current_employee_flag
        FROM APPS.PER_ALL_PEOPLE_F
        WHERE person_id = :employee_id
          AND SYSDATE BETWEEN effective_start_date AND effective_end_date
          AND current_employee_flag = 'Y'
        FETCH FIRST 1 ROWS ONLY
    `;
    return executeQuery(sql, { employee_id: employeeId });
}

/**
 * Agent 4: Validation — Ledger access check
 */
async function checkLedgerAccess({ userId }) {
    const sql = `
        SELECT ledger_id,
               access_set_id
        FROM APPS.GL_ACCESS_SET_LEDGERS
        WHERE user_id = :user_id
        FETCH FIRST 1 ROWS ONLY
    `;
    return executeQuery(sql, { user_id: userId });
}

/**
 * Agent 6: Auto Creation in EBS
 * Insert expense report into Oracle Internet Expenses interface
 */
async function createExpenseReport({ employeeId, trxId, amount, taxAmount }) {
    const plsql = `
        BEGIN
            INSERT INTO OIE_EXPENSE_REPORT_INTERFACE
                (employee_id,
                 trx_id,
                 amount,
                 tax_amount,
                 creation_date)
            VALUES
                (:employee_id,
                 :trx_id,
                 :amount,
                 :tax_amount,
                 SYSDATE);
            COMMIT;
        END;
    `;

    return executePLSQL(plsql, {
        employee_id: employeeId,
        trx_id: trxId,
        amount: amount,
        tax_amount: taxAmount,
    });
}

/**
 * Fetch Expense Report Header from APPS
 */
async function getExpenseReportHeader(reportHeaderId) {
    // Robustly strip any non-numeric prefix (e.g. "REP-480331" -> 480331)
    const numericId = typeof reportHeaderId === 'string'
        ? reportHeaderId.replace(/\D/g, '')
        : reportHeaderId;

    const sql = `
        SELECT report_header_id,
               employee_id,
               week_end_date,
               default_currency_code,
               description,
               total,
               creation_date
        FROM APPS.AP_EXPENSE_REPORT_HEADERS_ALL
        WHERE report_header_id = :id
    `;
    return executeQuery(sql, { id: numericId });
}

/**
 * Fetch Expense Report Lines from APPS
 */
async function getExpenseReportLines(reportHeaderId) {
    // Robustly strip any non-numeric prefix (e.g. "REP-480331" -> 480331)
    const numericId = typeof reportHeaderId === 'string'
        ? reportHeaderId.replace(/\D/g, '')
        : reportHeaderId;

    const sql = `
        SELECT report_line_id,
               report_header_id,
               item_description,
               set_of_books_id,
               amount,
               currency_code,
               merchant_name,
               line_type_lookup_code,
               start_expense_date,
               creation_date
        FROM APPS.AP_EXPENSE_REPORT_LINES_ALL
        WHERE report_header_id = :id
    `;
    return executeQuery(sql, { id: numericId });
}

module.exports = {
    // Core functions
    executeQuery,
    executeDML,
    executePLSQL,
    testConnection,
    getConnectionConfig,
    thickModeEnabled,

    // Check if Oracle is configured (env vars present)
    isConfigured: () => {
        return !!(process.env.ORACLE_USER && process.env.ORACLE_PASSWORD && process.env.ORACLE_CONNECT_STRING);
    },

    // Agent-specific functions
    matchCreditCardTransaction,
    validateTaxRate,
    getTaxLines,
    validateCurrency,
    validateEmployee,
    checkLedgerAccess,
    createExpenseReport,
    getExpenseReportHeader,
    getExpenseReportLines,
};
