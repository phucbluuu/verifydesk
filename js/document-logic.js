// VerifyDesk's deterministic document logic: parse a document's text layer into
// fields, check the figures, and build the CSV export. Pure functions with no DOM
// and no network, so the page, the website actions and the tests all share them.
//
// This is also the no-key demo mode's engine: with no LLM key, the desk still loads
// a sample, extracts its fields with these rules and checks it, end to end.
//
// Money is handled in integer cents throughout, so sums never drift on rounding.

/** The extracted field names, in the order the page shows them. */
export const FIELD_NAMES = [
  "date",
  "seller",
  "buyer",
  "invoice_no",
  "total",
  "tax",
  "currency",
  "transaction_id",
];

/** Fields an invoice must carry. A missing one is an exception. */
const INVOICE_REQUIRED = FIELD_NAMES;

/** Fields a statement must carry. Tax and a single transaction ID do not apply. */
const STATEMENT_REQUIRED = ["date", "seller", "buyer", "invoice_no", "total", "currency"];

/**
 * Convert a printed money string such as "1,150.00" to integer cents.
 *
 * :param text: The printed amount, or null.
 * :return: Integer cents, or null when there is no amount.
 */
export function parseMoneyToCents(text) {
  if (text === null || text === undefined) {
    return null;
  }
  const cleaned = String(text).replace(/,/g, "").trim();
  const match = /^(-?)(\d+)\.(\d{2})$/.exec(cleaned);
  if (!match) {
    return null;
  }
  const cents = Number(match[2]) * 100 + Number(match[3]);
  return match[1] === "-" ? -cents : cents;
}

/**
 * Format integer cents as a plain money string with two decimals, such as "1150.00".
 *
 * :param cents: Integer cents, or null.
 * :return: The formatted string, or null.
 */
export function formatCents(cents) {
  if (cents === null || cents === undefined) {
    return null;
  }
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const whole = Math.floor(absolute / 100);
  const part = String(absolute % 100).padStart(2, "0");
  return `${sign}${whole}.${part}`;
}

/**
 * Return the first capture of a pattern in the text, trimmed, or null.
 *
 * :param text: The document text.
 * :param pattern: A regular expression with one capture group.
 * :return: The captured text, or null.
 */
function capture(text, pattern) {
  const match = pattern.exec(text);
  return match ? match[1].trim() : null;
}

/**
 * Parse an invoice's text layer.
 *
 * :param text: The document text.
 * :return: The parsed invoice.
 */
function parseInvoice(text) {
  const fields = {
    date: capture(text, /^Date:\s*(\d{4}-\d{2}-\d{2})\s*$/m),
    seller: capture(text, /^Seller:\s*(.+)$/m),
    buyer: capture(text, /^Buyer:\s*(.+)$/m),
    invoice_no: capture(text, /^Invoice\s+(\S+)\s*$/m),
    total: capture(text, /^Total:\s*(-?[\d,]+\.\d{2})\s*USD\s*$/m),
    tax: capture(text, /^Tax[^:\n]*:\s*(-?[\d,]+\.\d{2})\s*USD\s*$/m),
    currency: capture(text, /^Currency:\s*(\S+)\s*$/m),
    transaction_id: capture(text, /^Transaction ID:\s*(\S+)\s*$/m),
  };
  const items = [];
  const itemPattern = /^Item:\s*(.+?)\s+-\s+Qty\s+(\d+)\s+-\s+(-?[\d,]+\.\d{2})\s*USD\s*$/gm;
  for (const match of text.matchAll(itemPattern)) {
    items.push({
      label: match[1].trim(),
      quantity: Number(match[2]),
      amount: match[3].replace(/,/g, ""),
    });
  }
  return {
    kind: "invoice",
    fields,
    items,
    subtotal: capture(text, /^Subtotal:\s*(-?[\d,]+\.\d{2})\s*USD\s*$/m),
    entries: [],
    opening: null,
  };
}

/**
 * Parse a bank statement's text layer. The shared field slots map as follows:
 * invoice_no holds the statement number, date the period's last day, seller the
 * bank, buyer the account holder and total the closing balance. Tax and a single
 * transaction ID do not apply to a statement and come back null.
 *
 * :param text: The document text.
 * :return: The parsed statement.
 */
function parseStatement(text) {
  const period = /^Period:\s*(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})\s*$/m.exec(text);
  const fields = {
    date: period ? period[2] : null,
    seller: capture(text, /^Bank:\s*(.+)$/m),
    buyer: capture(text, /^Account holder:\s*(.+)$/m),
    invoice_no: capture(text, /^Statement\s+(\S+)\s*$/m),
    total: capture(text, /^Closing balance:\s*(-?[\d,]+\.\d{2})\s*USD\s*$/m),
    tax: null,
    currency: capture(text, /^Currency:\s*(\S+)\s*$/m),
    transaction_id: null,
  };
  const entries = [];
  const entryPattern = /^(\d{4}-\d{2}-\d{2})\s+(Credit|Debit)\s+(-?[\d,]+\.\d{2})\s*USD\s+(\S+)\s*(.*)$/gm;
  for (const match of text.matchAll(entryPattern)) {
    entries.push({
      date: match[1],
      direction: match[2],
      amount: match[3].replace(/,/g, ""),
      reference: match[4],
      description: match[5].trim(),
    });
  }
  return {
    kind: "statement",
    fields,
    items: [],
    subtotal: null,
    entries,
    opening: capture(text, /^Opening balance:\s*(-?[\d,]+\.\d{2})\s*USD\s*$/m),
  };
}

/**
 * Parse a document's text layer into fields and figures.
 *
 * :param text: The document text.
 * :return: An object with kind ("invoice", "statement" or "unknown"), fields,
 *   items (invoice lines), entries (statement lines), subtotal and opening.
 */
export function parseDocumentText(text) {
  const source = String(text ?? "");
  if (/^Statement\s+\S+/m.test(source)) {
    return parseStatement(source);
  }
  if (/^Invoice\s+\S+/m.test(source)) {
    return parseInvoice(source);
  }
  return {
    kind: "unknown",
    fields: {
      date: null,
      seller: null,
      buyer: null,
      invoice_no: null,
      total: null,
      tax: null,
      currency: null,
      transaction_id: null,
    },
    items: [],
    subtotal: null,
    entries: [],
    opening: null,
  };
}

/**
 * Check a parsed document. Nothing is changed: the same input always gives the
 * same exceptions.
 *
 * :param parsed: The result of parseDocumentText.
 * :param seenTransactionIds: Transaction IDs of documents already verified on
 *   this desk, used for the duplicate check.
 * :return: An object with passed (true when there are no exceptions), the
 *   exception list and notes (facts worth reporting that are not exceptions).
 */
export function verifyParsed(parsed, seenTransactionIds = []) {
  const exceptions = [];
  const notes = [];
  const fields = parsed.fields;
  if (parsed.kind === "unknown") {
    exceptions.push({
      code: "unsupported_document",
      field: null,
      message: "The text does not look like an invoice or a statement this desk can read. Only PDFs with a text layer are supported.",
      expected: null,
      actual: null,
    });
    return { passed: false, exceptions, notes };
  }
  const required = parsed.kind === "invoice" ? INVOICE_REQUIRED : STATEMENT_REQUIRED;
  for (const name of required) {
    if (fields[name] === null || fields[name] === "") {
      exceptions.push({
        code: "missing_field",
        field: name,
        message: `The ${name} field was not found in the document.`,
        expected: "a value",
        actual: null,
      });
    }
  }
  if (parsed.kind === "statement") {
    notes.push("Tax and a single transaction ID do not apply to a statement, so they are not checked.");
  }
  if (parsed.kind === "invoice") {
    const subtotalCents = parseMoneyToCents(parsed.subtotal);
    const taxCents = parseMoneyToCents(fields.tax);
    const totalCents = parseMoneyToCents(fields.total);
    if (parsed.items.length > 0 && subtotalCents !== null) {
      const itemsCents = parsed.items.reduce((sum, item) => sum + parseMoneyToCents(item.amount), 0);
      if (itemsCents !== subtotalCents) {
        exceptions.push({
          code: "subtotal_mismatch",
          field: "subtotal",
          message: "The line items do not add up to the printed subtotal.",
          expected: formatCents(itemsCents),
          actual: formatCents(subtotalCents),
        });
      }
    }
    if (subtotalCents !== null && taxCents !== null && totalCents !== null) {
      const expectedTotal = subtotalCents + taxCents;
      if (expectedTotal !== totalCents) {
        exceptions.push({
          code: "total_mismatch",
          field: "total",
          message: "Subtotal plus tax does not equal the printed total.",
          expected: formatCents(expectedTotal),
          actual: formatCents(totalCents),
        });
      }
    }
    if (fields.transaction_id && seenTransactionIds.includes(fields.transaction_id)) {
      exceptions.push({
        code: "duplicate_transaction_id",
        field: "transaction_id",
        message: "This transaction ID already appears on another document verified on this desk.",
        expected: "a transaction ID not seen before",
        actual: fields.transaction_id,
      });
    }
  }
  if (parsed.kind === "statement") {
    const openingCents = parseMoneyToCents(parsed.opening);
    const closingCents = parseMoneyToCents(fields.total);
    if (openingCents !== null && closingCents !== null) {
      let expectedClosing = openingCents;
      for (const entry of parsed.entries) {
        const amount = parseMoneyToCents(entry.amount);
        expectedClosing += entry.direction === "Credit" ? amount : -amount;
      }
      if (expectedClosing !== closingCents) {
        exceptions.push({
          code: "balance_mismatch",
          field: "total",
          message: "Opening balance plus the entries does not equal the printed closing balance.",
          expected: formatCents(expectedClosing),
          actual: formatCents(closingCents),
        });
      }
    }
    const references = new Set();
    for (const entry of parsed.entries) {
      if (references.has(entry.reference)) {
        exceptions.push({
          code: "duplicate_transaction_id",
          field: "transaction_id",
          message: "This transaction reference appears twice inside the statement.",
          expected: "each transaction reference used once",
          actual: entry.reference,
        });
      }
      references.add(entry.reference);
    }
  }
  return { passed: exceptions.length === 0, exceptions, notes };
}

/**
 * Quote one CSV cell.
 *
 * :param value: The cell value.
 * :return: The quoted cell.
 */
function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * Build the CSV export for one checked document: the extracted fields, then one
 * row per exception (or a single "none" row when the document passed).
 *
 * :param documentInfo: An object with id, kind and title.
 * :param fields: The extracted fields.
 * :param verification: The result of verifyParsed.
 * :return: The CSV text.
 */
export function buildCsv(documentInfo, fields, verification) {
  const lines = [];
  lines.push(["section", "name", "value", "expected", "actual"].map(csvCell).join(","));
  lines.push(["document", "id", documentInfo.id, "", ""].map(csvCell).join(","));
  lines.push(["document", "kind", documentInfo.kind, "", ""].map(csvCell).join(","));
  lines.push(["document", "title", documentInfo.title, "", ""].map(csvCell).join(","));
  for (const name of FIELD_NAMES) {
    lines.push(["field", name, fields[name], "", ""].map(csvCell).join(","));
  }
  lines.push(["result", "passed", verification.passed ? "yes" : "no", "", ""].map(csvCell).join(","));
  if (verification.exceptions.length === 0) {
    lines.push(["exception", "none", "", "", ""].map(csvCell).join(","));
  }
  for (const exception of verification.exceptions) {
    lines.push(
      ["exception", exception.code, exception.message, exception.expected, exception.actual]
        .map(csvCell)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
