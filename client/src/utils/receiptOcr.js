/**
 * receiptOcr.js — Real OCR extraction from receipt images using Tesseract.js
 * 
 * Workflow:
 * 1. Feed the uploaded image/PDF to Tesseract.js for text recognition
 * 2. Parse the raw OCR text using regex and keyword detection
 * 3. Return structured receipt fields with confidence scores
 */
import Tesseract from 'tesseract.js';

/**
 * Extract text from an image file using Tesseract.js
 * @param {File} file - The uploaded receipt image file
 * @param {Function} onProgress - Optional progress callback (0..1)
 * @returns {Promise<{ text: string, confidence: number }>}
 */
export async function extractTextFromImage(file, onProgress) {
    const result = await Tesseract.recognize(file, 'eng', {
        logger: (m) => {
            if (m.status === 'recognizing text' && onProgress) {
                onProgress(m.progress);
            }
        },
    });

    return {
        text: result.data.text,
        confidence: result.data.confidence / 100, // Tesseract returns 0-100, normalize to 0-1
        words: result.data.words || [],
    };
}

/**
 * Parse raw OCR text into structured receipt fields
 * @param {string} rawText - The raw OCR text from Tesseract
 * @param {number} ocrConfidence - Overall OCR confidence (0-1)
 * @returns {{ fields: Record<string, { value: string, confidence: number }> }}
 */
export function parseReceiptText(rawText, ocrConfidence = 0.85) {
    const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
    const fullText = rawText.toUpperCase();

    const fields = {};

    // ─── MERCHANT ───
    fields.merchant = extractMerchant(lines, ocrConfidence);

    // ─── DATE ───
    fields.transactionDate = extractDate(rawText, ocrConfidence);

    // ─── TOTAL AMOUNT ───
    fields.amount = extractAmount(lines, fullText, ocrConfidence);

    // ─── TAX ───
    fields.taxAmount = extractTax(lines, fullText, ocrConfidence);

    // ─── CURRENCY ───
    fields.currency = extractCurrency(fullText, ocrConfidence);

    // ─── CARD LAST 4 ───
    fields.cardSuffix = extractCardSuffix(rawText, ocrConfidence);

    // ─── CATEGORY ───
    fields.category = detectCategory(fullText, ocrConfidence);

    return { fields, rawText };
}

/* ═══════════════════════════════════════════════════════════════
 *  Individual field extractors
 * ═══════════════════════════════════════════════════════════════ */

function extractMerchant(lines, baseConf) {
    // Strategy: The merchant name is usually the first 1-3 meaningful lines 
    // (not a date, not a number, not a common receipt keyword)
    const skipPatterns = /^(receipt|invoice|tax|date|time|total|subtotal|change|cash|card|visa|master|amex|approved|declined|transaction|terminal|ref|auth|tel|phone|fax|www\.|http|email|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|[\d\.\,]+$)/i;
    
    let merchant = '';
    let merchantLines = [];

    for (const line of lines.slice(0, 8)) { // Check first 8 lines
        if (line.length < 2) continue;
        if (skipPatterns.test(line)) continue;
        if (/^\d+[\.\,]\d{2}$/.test(line)) continue; // Pure amounts
        if (/^\d{1,2}:\d{2}/.test(line)) continue; // Time patterns
        if (/^[#\*\-=]+$/.test(line)) continue; // Separator lines

        merchantLines.push(line);
        if (merchantLines.length >= 2) break;
    }

    merchant = merchantLines.join(' ').trim();

    // Clean up common OCR artifacts
    merchant = merchant.replace(/[|]/g, '').replace(/\s{2,}/g, ' ').trim();

    return {
        value: merchant || 'Unknown Merchant',
        confidence: merchant ? Math.min(baseConf * 0.95, 0.95) : 0.3,
    };
}

function extractDate(rawText, baseConf) {
    // Try multiple date formats
    const datePatterns = [
        // DD-MMM-YYYY (e.g., 08-DEC-2006)
        { regex: /(\d{1,2})[\/\-]([A-Z]{3})[\/\-](\d{4})/i, format: 'dmy_named' },
        // MM/DD/YYYY or DD/MM/YYYY
        { regex: /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/, format: 'numeric' },
        // YYYY-MM-DD
        { regex: /(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/, format: 'ymd' },
        // Month DD, YYYY
        { regex: /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+(\d{1,2}),?\s+(\d{4})/i, format: 'mdy_named' },
        // DD Month YYYY
        { regex: /(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+(\d{4})/i, format: 'dmy_named2' },
        // MM/DD/YY or DD/MM/YY
        { regex: /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2})(?!\d)/, format: 'short_numeric' },
    ];

    const months = {
        JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
        JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
    };

    for (const { regex, format } of datePatterns) {
        const match = rawText.match(regex);
        if (match) {
            let dateStr = '';
            try {
                if (format === 'dmy_named') {
                    const day = match[1].padStart(2, '0');
                    const month = months[match[2].toUpperCase()] || '01';
                    dateStr = `${match[3]}-${month}-${day}`;
                } else if (format === 'numeric') {
                    const a = parseInt(match[1]);
                    const b = parseInt(match[2]);
                    // Heuristic: if first number > 12, it's DD/MM
                    if (a > 12) {
                        dateStr = `${match[3]}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
                    } else {
                        dateStr = `${match[3]}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
                    }
                } else if (format === 'ymd') {
                    dateStr = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
                } else if (format === 'mdy_named') {
                    const month = months[match[1].substring(0, 3).toUpperCase()] || '01';
                    dateStr = `${match[3]}-${month}-${match[2].padStart(2, '0')}`;
                } else if (format === 'dmy_named2') {
                    const month = months[match[2].substring(0, 3).toUpperCase()] || '01';
                    dateStr = `${match[3]}-${month}-${match[1].padStart(2, '0')}`;
                } else if (format === 'short_numeric') {
                    const year = parseInt(match[3]) < 50 ? `20${match[3]}` : `19${match[3]}`;
                    dateStr = `${year}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
                }

                // Validate it's a real date
                if (dateStr && !isNaN(Date.parse(dateStr))) {
                    return { value: dateStr, confidence: Math.min(baseConf * 0.98, 0.95) };
                }
            } catch (e) {
                continue;
            }
        }
    }

    return { value: '', confidence: 0.2 };
}

function extractAmount(lines, fullText, baseConf) {
    // Look for TOTAL, TOTAL CHARGED, AMOUNT PAID, etc.
    const totalPatterns = [
        /(?:TOTAL\s*CHARGED|TOTAL\s*AMOUNT|TOTAL|GRAND\s*TOTAL|AMOUNT\s*PAID|BALANCE\s*DUE)\s*[:=]?\s*\$?\s*([\d,]+\.?\d*)/i,
        /AMOUNT\s*(?:DUE)?\s*[:=]?\s*\$?\s*([\d,]+\.?\d*)/i,
        /(?:SALE|PURCHASE)\s*[:=]?\s*\$?\s*([\d,]+\.?\d*)/i,
    ];

    // Strategy 1: Search line by line from BOTTOM UP (totals are usually at the end)
    for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].toUpperCase();
        for (const pattern of totalPatterns) {
            const match = line.match(pattern);
            if (match) {
                const value = match[1].replace(/,/g, '');
                if (parseFloat(value) > 0) {
                    return { value: parseFloat(value).toFixed(2), confidence: Math.min(baseConf * 0.98, 0.99) };
                }
            }
        }
    }

    // Strategy 2: Check full text for labeled amounts
    for (const pattern of totalPatterns) {
        const match = fullText.match(pattern);
        if (match) {
            const value = match[1].replace(/,/g, '');
            if (parseFloat(value) > 0) {
                return { value: parseFloat(value).toFixed(2), confidence: Math.min(baseConf * 0.96, 0.97) };
            }
        }
    }

    // Fallback: find the largest dollar amount on the receipt
    const amounts = [];
    for (const line of lines) {
        const amountMatches = line.match(/\$?\s*(\d{1,6}[,.]?\d{0,3}\.?\d{2})/g);
        if (amountMatches) {
            for (const m of amountMatches) {
                const num = parseFloat(m.replace(/[$,\s]/g, ''));
                if (num > 0 && num < 1000000) {
                    amounts.push(num);
                }
            }
        }
    }

    if (amounts.length > 0) {
        const maxAmount = Math.max(...amounts);
        return { value: maxAmount.toFixed(2), confidence: Math.min(baseConf * 0.7, 0.75) };
    }

    return { value: '0.00', confidence: 0.2 };
}

function extractTax(lines, fullText, baseConf) {
    const taxPatterns = [
        /TAX\s*[:=]?\s*\$?\s*([\d,]+\.?\d*)/i,
        /VAT\s*[:=]?\s*\$?\s*([\d,]+\.?\d*)/i,
        /GST\s*[:=]?\s*\$?\s*([\d,]+\.?\d*)/i,
        /HST\s*[:=]?\s*\$?\s*([\d,]+\.?\d*)/i,
        /SALES\s*TAX\s*[:=]?\s*\$?\s*([\d,]+\.?\d*)/i,
    ];

    for (const pattern of taxPatterns) {
        const match = fullText.match(pattern);
        if (match) {
            const value = match[1].replace(/,/g, '');
            return { value, confidence: Math.min(baseConf * 0.92, 0.93) };
        }
    }

    // Check if "0.00" or "0" appears after TAX keyword on any line
    for (const line of lines) {
        if (/tax/i.test(line)) {
            const numMatch = line.match(/([\d,]+\.?\d*)\s*$/);
            if (numMatch) {
                return { value: numMatch[1].replace(/,/g, ''), confidence: Math.min(baseConf * 0.85, 0.88) };
            }
        }
    }

    return { value: '0.00', confidence: 0.4 };
}

function extractCurrency(fullText, baseConf) {
    const currencyPatterns = [
        { pattern: /\bUSD\b/i, currency: 'USD' },
        { pattern: /\bEUR\b/i, currency: 'EUR' },
        { pattern: /\bGBP\b/i, currency: 'GBP' },
        { pattern: /\bEGP\b/i, currency: 'EGP' },
        { pattern: /\bSAR\b/i, currency: 'SAR' },
        { pattern: /\bAED\b/i, currency: 'AED' },
        { pattern: /\bCAD\b/i, currency: 'CAD' },
        { pattern: /\bAUD\b/i, currency: 'AUD' },
        { pattern: /\bJPY\b/i, currency: 'JPY' },
        { pattern: /\bCHF\b/i, currency: 'CHF' },
        { pattern: /US\s*DOLLAR/i, currency: 'USD' },
        { pattern: /\$/,          currency: 'USD' }, // $ sign defaults to USD
    ];

    for (const { pattern, currency } of currencyPatterns) {
        if (pattern.test(fullText)) {
            return { value: currency, confidence: Math.min(baseConf * 0.90, 0.91) };
        }
    }

    return { value: 'USD', confidence: 0.5 }; // Default
}

function extractCardSuffix(rawText, baseConf) {
    const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
    
    // Keywords that indicate a payment card line
    const cardKeywords = /\b(CARD|CORP CARD|CREDIT CARD|VISA|MASTERCARD|AMEX|PAYMENT|DISCOVER|MC|ACCT|ACCOUNT)\b/i;
    
    // Pattern to capture the last 4 digits, especially if they follow masking chars
    // e.g., **** 1264, XXXX1264, or just 1264 at the end of a card line
    const suffixPattern = /(?:\*{2,}|X{2,}|#|\.|\s)(\d{4})(?!\d)/;
    const simpleSuffixPattern = /\b\d{4}\b/;

    // Strategy 1: Find lines with card keywords and extract suffix
    for (const line of lines) {
        if (cardKeywords.test(line)) {
            // First try suffix with masking
            const maskedMatch = line.match(suffixPattern);
            if (maskedMatch) {
                return { value: maskedMatch[1], confidence: Math.min(baseConf * 0.97, 0.99) };
            }
            
            // Fallback: look for any 4 digits on this specific keyword line
            // but ignore amounts like 6.00 by checking for boundaries
            const anyFourMatch = line.match(simpleSuffixPattern);
            if (anyFourMatch) {
                // Heuristic: card suffix usually isn't the first number if it's an amount
                // but if it's on a "CORP CARD" line, it's very likely the suffix
                return { value: anyFourMatch[0], confidence: Math.min(baseConf * 0.92, 0.95) };
            }
        }
    }

    // Strategy 2: Fallback to global masked patterns if no keyword line was fruitful
    const globalMaskedMatch = rawText.match(/(\*{2,}|X{2,})(\d{4})/i);
    if (globalMaskedMatch) {
        return { value: globalMaskedMatch[2], confidence: Math.min(baseConf * 0.85, 0.88) };
    }

    return { value: '', confidence: 0.2 };
}

function detectCategory(fullText, baseConf) {
    const categories = [
        { keywords: ['HOTEL', 'RESORT', 'LODGE', 'INN', 'MOTEL', 'SUITE', 'ACCOMMODATION', 'HILTON', 'MARRIOTT', 'HYATT'], category: 'Lodging' },
        { keywords: ['RESTAURANT', 'CAFE', 'COFFEE', 'DINER', 'PIZZA', 'BURGER', 'STARBUCKS', 'MCDONALD', 'FOOD', 'MEAL', 'DINING', 'BISTRO'], category: 'Meals' },
        { keywords: ['PARKING', 'GARAGE', 'PARK', 'VALET', 'LOT', 'METER'], category: 'Parking' },
        { keywords: ['TAXI', 'UBER', 'LYFT', 'CAB', 'RIDE', 'TRANSPORT'], category: 'Transport' },
        { keywords: ['GAS', 'FUEL', 'PETROL', 'SHELL', 'CHEVRON', 'EXXON', 'BP', 'MOBIL'], category: 'Fuel' },
        { keywords: ['AIRLINE', 'FLIGHT', 'AIRWAYS', 'AIRPORT', 'BOARDING'], category: 'Airfare' },
        { keywords: ['OFFICE', 'SUPPLIES', 'STAPLES', 'DEPOT'], category: 'Office Supplies' },
        { keywords: ['PHARMACY', 'DRUG', 'MEDICAL', 'HEALTH', 'CLINIC', 'DOCTOR'], category: 'Medical' },
    ];

    for (const { keywords, category } of categories) {
        for (const keyword of keywords) {
            if (fullText.includes(keyword)) {
                return { value: category, confidence: Math.min(baseConf * 0.85, 0.88) };
            }
        }
    }

    return { value: 'General', confidence: 0.4 };
}

/**
 * Main extraction function — combines OCR + parsing
 * @param {File} file - The uploaded receipt image file
 * @param {Function} onProgress - Optional progress callback
 * @returns {Promise<{ fields: Record<string, { value: string, confidence: number }>, rawText: string }>}
 */
export async function extractReceiptData(file, onProgress) {
    // Step 1: Run OCR
    const { text, confidence: ocrConfidence } = await extractTextFromImage(file, onProgress);

    if (!text || text.trim().length < 5) {
        throw new Error('OCR could not extract readable text from this receipt. Try a clearer image.');
    }

    // Step 2: Parse the extracted text
    const result = parseReceiptText(text, ocrConfidence);

    return result;
}
