// PDF Parser Utility - Add this to your project
// Install: npm install pdfjs-dist

import * as pdfjsLib from 'pdfjs-dist';

// Set up the worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

/**
 * Extract text from PDF file
 * @param {File} file - PDF file from input
 * @returns {Promise<string>} - Extracted text content
 */
export async function extractTextFromPDF(file) {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    
    let fullText = '';
    
    // Extract text from each page
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      
      const pageText = textContent.items
        .map(item => item.str)
        .join(' ');
      
      fullText += pageText + '\n\n';
    }
    
    return fullText;
  } catch (error) {
    console.error('Error extracting PDF text:', error);
    throw new Error('Failed to extract text from PDF');
  }
}

/**
 * Parse quotation data from extracted text
 * @param {string} text - Raw text from PDF
 * @returns {Array} - Array of parsed quotation objects
 */
export function parseQuotationsFromText(text) {
  const quotes = [];
  
  // Pattern 1: Extract quotation blocks with headers
  const quotePattern = /={20,}\s*(QUOTATION|TENDER)\s*#([A-Z0-9-]+)\s*={20,}\s*([\s\S]*?)(?=\n={20,}|$)/gi;
  let match;
  
  let id = 0;
  while ((match = quotePattern.exec(text)) !== null) {
    const quoteBlock = match[3];
    const quoteNumber = match[2];
    const quoteType = match[1];
    
    quotes.push(extractQuoteDetails(id++, quoteNumber, quoteType, quoteBlock));
  }
  
  // Pattern 2: If no structured format, try to find individual quotes
  if (quotes.length === 0) {
    quotes.push(...extractUnstructuredQuotes(text));
  }
  
  return quotes;
}

/**
 * Extract details from a quotation block
 */
function extractQuoteDetails(id, quoteNumber, quoteType, quoteBlock) {
  // Extract various fields
  const clientMatch = quoteBlock.match(/(?:Client|Customer|Company):\s*(.+?)(?:\n|$)/i);
  const projectMatch = quoteBlock.match(/(?:Project|Description|Subject):\s*(.+?)(?:\n|$)/i);
  const validityMatch = quoteBlock.match(/(?:Validity|Valid|Expiry):\s*(.+?)(?:\n|$)/i);
  const statusMatch = quoteBlock.match(/(?:Status|State):\s*(.+?)(?:\n|$)/i);
  const dateMatch = quoteBlock.match(/(?:Date|Issued):\s*(.+?)(?:\n|$)/i);
  
  // Extract amounts - try multiple patterns
  const totalPatterns = [
    /(?:Total|Grand Total|Amount Due):\s*\$?\s*([\d,]+(?:\.\d{2})?)/i,
    /\$\s*([\d,]+(?:\.\d{2})?)\s*(?:total|grand total)/i,
    /(?:Amount|Value):\s*\$?\s*([\d,]+(?:\.\d{2})?)/i
  ];
  
  let totalMatch = null;
  for (const pattern of totalPatterns) {
    totalMatch = quoteBlock.match(pattern);
    if (totalMatch) break;
  }
  
  const paymentMatch = quoteBlock.match(/(?:Payment Terms|Payment|Terms):\s*(.+?)(?:\n|$)/i);
  const timelineMatch = quoteBlock.match(/(?:Delivery|Timeline|Duration):\s*(.+?)(?:\n|$)/i);
  
  // Extract line items
  const lineItems = extractLineItems(quoteBlock);
  
  return {
    id,
    quoteNumber: quoteNumber || `QUOTE-${id + 1}`,
    type: quoteType || 'QUOTATION',
    client: clientMatch ? clientMatch[1].trim() : 'Unknown Client',
    project: projectMatch ? projectMatch[1].trim() : 'N/A',
    date: dateMatch ? dateMatch[1].trim() : new Date().toLocaleDateString(),
    validity: validityMatch ? validityMatch[1].trim() : 'N/A',
    status: statusMatch ? statusMatch[1].trim().toUpperCase() : 'PENDING',
    totalAmount: totalMatch ? totalMatch[1].replace(/,/g, '') : '0',
    paymentTerms: paymentMatch ? paymentMatch[1].trim() : 'N/A',
    timeline: timelineMatch ? timelineMatch[1].trim() : 'N/A',
    lineItems,
    selected: false
  };
}

/**
 * Extract line items from quote text
 */
function extractLineItems(text) {
  const lineItems = [];
  
  // Pattern 1: Numbered list with amounts
  const pattern1 = /(\d+)\.\s*(.+?)\s*[-–—]\s*\$?\s*([\d,]+(?:\.\d{2})?(?:\/\w+)?)/g;
  let match;
  
  while ((match = pattern1.exec(text)) !== null) {
    lineItems.push({
      description: match[2].trim(),
      amount: match[3]
    });
  }
  
  // Pattern 2: Bullet points or simple items
  if (lineItems.length === 0) {
    const pattern2 = /[•\-*]\s*(.+?)\s*\$\s*([\d,]+(?:\.\d{2})?)/g;
    while ((match = pattern2.exec(text)) !== null) {
      lineItems.push({
        description: match[1].trim(),
        amount: match[2]
      });
    }
  }
  
  return lineItems;
}

/**
 * Extract quotes from unstructured text
 */
function extractUnstructuredQuotes(text) {
  const quotes = [];
  
  // Try to find quote numbers
  const quoteNumbers = text.match(/(?:Quote|Quotation|Tender|Proposal)\s*#?\s*([A-Z0-9-]+)/gi);
  
  if (quoteNumbers) {
    quoteNumbers.forEach((num, index) => {
      // Create a basic quote structure
      quotes.push({
        id: index,
        quoteNumber: num,
        type: num.toLowerCase().includes('tender') ? 'TENDER' : 'QUOTATION',
        client: 'Unknown Client',
        project: 'Extracted from PDF',
        date: new Date().toLocaleDateString(),
        validity: 'N/A',
        status: 'PENDING',
        totalAmount: '0',
        paymentTerms: 'N/A',
        timeline: 'N/A',
        lineItems: extractLineItems(text),
        selected: false
      });
    });
  }
  
  return quotes;
}

/**
 * Validate PDF file
 */
export function validatePDFFile(file) {
  if (!file) {
    return { valid: false, error: 'No file selected' };
  }
  
  if (file.type !== 'application/pdf') {
    return { valid: false, error: 'File must be a PDF' };
  }
  
  // Check file size (max 10MB)
  if (file.size > 10 * 1024 * 1024) {
    return { valid: false, error: 'File size must be less than 10MB' };
  }
  
  return { valid: true };
}

/**
 * Format currency
 */
export function formatCurrency(amount) {
  const num = typeof amount === 'string' ? parseFloat(amount.replace(/,/g, '')) : amount;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD'
  }).format(num);
}

/**
 * Generate export data
 */
export function generateExportData(quotes, format = 'text') {
  if (format === 'csv') {
    return generateCSV(quotes);
  } else if (format === 'json') {
    return JSON.stringify(quotes, null, 2);
  } else {
    return generateTextExport(quotes);
  }
}

function generateCSV(quotes) {
  let csv = 'Quote Number,Type,Client,Project,Date,Status,Total Amount,Payment Terms,Timeline,Validity\n';
  
  quotes.forEach(quote => {
    csv += `"${quote.quoteNumber}","${quote.type}","${quote.client}","${quote.project}","${quote.date}","${quote.status}","${formatCurrency(quote.totalAmount)}","${quote.paymentTerms}","${quote.timeline}","${quote.validity}"\n`;
  });
  
  return csv;
}

function generateTextExport(quotes) {
  let text = 'QUOTATION EXPORT\n';
  text += '='.repeat(80) + '\n\n';
  
  quotes.forEach((quote, index) => {
    text += `${index + 1}. ${quote.type} ${quote.quoteNumber}\n`;
    text += '-'.repeat(80) + '\n';
    text += `Client: ${quote.client}\n`;
    text += `Project: ${quote.project}\n`;
    text += `Date: ${quote.date}\n`;
    text += `Status: ${quote.status}\n`;
    text += `Total Amount: ${formatCurrency(quote.totalAmount)}\n`;
    text += `Payment Terms: ${quote.paymentTerms}\n`;
    text += `Timeline: ${quote.timeline}\n`;
    text += `Validity: ${quote.validity}\n`;
    
    if (quote.lineItems.length > 0) {
      text += '\nLine Items:\n';
      quote.lineItems.forEach((item, i) => {
        text += `  ${i + 1}. ${item.description} - $${item.amount}\n`;
      });
    }
    
    text += '\n' + '='.repeat(80) + '\n\n';
  });
  
  return text;
}