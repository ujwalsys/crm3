// server.js
// Backend API for PDF Parsing using Node.js + Express

const express = require('express');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

/**
 * Root route (required for Render / health visibility)
 */
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'OK',
    service: 'PDF Quote Extractor API',
    health: '/api/health'
  });
});

/**
 * Health check
 */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    service: 'PDF Quote Extractor API'
  });
});

/**
 * Multer storage config
 */
const uploadDir = path.join(__dirname, 'uploads');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true);
    else cb(new Error('Only PDF files are allowed'));
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

/**
 * Parse quotations from extracted PDF text
 */
function parseQuotations(text) {
  const quotes = [];
  const headerPattern = /(QUOTATION|TENDER)\s*#([A-Z0-9-]+)/gi;
  const matches = [];
  let match;

  while ((match = headerPattern.exec(text)) !== null) {
    matches.push({
      type: match[1],
      number: match[2],
      startIndex: match.index
    });
  }

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const next = matches[i + 1];
    const quoteBlock = next
      ? text.substring(current.startIndex, next.startIndex)
      : text.substring(current.startIndex);

    const clientMatch = quoteBlock.match(/Client:\s*(.+?)(?:\n|Contact)/i);
    const projectMatch = quoteBlock.match(/Project:\s*(.+?)(?:\n)/i);
    const validityMatch = quoteBlock.match(/Validity:\s*(.+?)(?:\n)/i);
    const statusMatch = quoteBlock.match(/Status:\s*(.+?)(?:\n)/i);
    const dateMatch = quoteBlock.match(/Date:\s*(.+?)(?:\n)/i);

    let totalMatch =
      quoteBlock.match(/Total Amount:\s*\$?\s*([\d,]+(?:\.\d{2})?)/i) ||
      quoteBlock.match(/Total:\s*\$?\s*([\d,]+(?:\.\d{2})?)/i);

    const paymentMatch = quoteBlock.match(/Payment Terms:\s*(.+?)(?:\n)/i);
    const timelineMatch = quoteBlock.match(/(?:Delivery Timeline|Timeline):\s*(.+?)(?:\n)/i);

    const lineItems = [];
    const itemPattern = /(\d+)\.\s+(.+?)\s+-\s+\$\s*([\d,]+(?:\.\d{2})?)/g;
    let itemMatch;

    while ((itemMatch = itemPattern.exec(quoteBlock)) !== null) {
      lineItems.push({
        description: itemMatch[2].trim(),
        amount: itemMatch[3]
      });
    }

    quotes.push({
      id: i,
      quoteNumber: current.number,
      type: current.type.toUpperCase(),
      client: clientMatch ? clientMatch[1].trim() : 'Unknown Client',
      project: projectMatch ? projectMatch[1].trim() : 'N/A',
      date: dateMatch ? dateMatch[1].trim() : new Date().toLocaleDateString(),
      validity: validityMatch ? validityMatch[1].trim() : 'N/A',
      status: statusMatch ? statusMatch[1].trim().toUpperCase() : 'PENDING',
      totalAmount: totalMatch ? totalMatch[1].replace(/,/g, '') : '0',
      paymentTerms: paymentMatch ? paymentMatch[1].trim() : 'N/A',
      timeline: timelineMatch ? timelineMatch[1].trim() : 'N/A',
      lineItems
    });
  }

  return quotes;
}

/**
 * Upload & extract quotes
 */
app.post('/api/extract-quotes', upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const dataBuffer = fs.readFileSync(req.file.path);
    const pdfData = await pdfParse(dataBuffer);
    const extractedText = pdfData.text;
    const quotations = parseQuotations(extractedText);

    fs.unlinkSync(req.file.path);

    res.json({
      success: true,
      quotations,
      metadata: {
        pages: pdfData.numpages,
        info: pdfData.info,
        fileSize: req.file.size
      }
    });
  } catch (error) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({
      success: false,
      error: 'Failed to process PDF',
      message: error.message
    });
  }
});

/**
 * Global error handler
 */
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      error: 'File too large',
      message: 'PDF file must be less than 10MB'
    });
  }

  res.status(500).json({
    error: 'Internal server error',
    message: err.message
  });
});

/**
 * Start server
 */
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
