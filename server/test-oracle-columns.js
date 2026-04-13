require('dotenv').config();
const { executeQuery } = require('./src/utils/oracleDB');

async function run() {
    try {
        console.log("--- AP_EXPENSE_REPORT_HEADERS_ALL Columns ---");
        const headers = await executeQuery(`
            SELECT column_name 
            FROM all_tab_columns 
            WHERE table_name = 'AP_EXPENSE_REPORT_HEADERS_ALL'
            AND column_name IN ('REPORT_HEADER_ID','EMPLOYEE_ID','WEEK_END_DATE','DEFAULT_CURRENCY_CODE','DESCRIPTION','TOTAL','CREATION_DATE')
            ORDER BY column_name
        `);
        console.log(headers);

        console.log("\n--- AP_EXPENSE_REPORT_LINES_ALL Columns ---");
        const lines = await executeQuery(`
            SELECT column_name 
            FROM all_tab_columns 
            WHERE table_name = 'AP_EXPENSE_REPORT_LINES_ALL'
            AND column_name IN ('REPORT_LINE_ID','ITEM_DESCRIPTION','AMOUNT','CURRENCY_CODE','MERCHANT_NAME','LINE_TYPE_LOOKUP_CODE','START_EXPENSE_DATE','SET_OF_BOOKS_ID')
            ORDER BY column_name
        `);
        console.log(lines);

        process.exit(0);
    } catch (err) {
        console.error("Error:", err);
        process.exit(1);
    }
}
run();
