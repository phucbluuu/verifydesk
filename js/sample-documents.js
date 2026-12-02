// VerifyDesk sample documents. Every document here is synthetic demo data, written for
// this demo. No real customer document is included or needed.
//
// The same documents are published as standalone files under sample-data/ (JSON, TXT
// and PDF). The TXT file is the document's text layer: exactly the text the extractor
// reads. The tests compare the standalone JSON files against this catalog, so the two
// cannot drift apart quietly.

/**
 * One sample document.
 *
 * text is the document's text layer. fields holds the values a correct extraction
 * must produce; the desk's parser derives them from text, and the tests compare.
 * Money values in fields are plain strings with two decimals, as printed.
 */
export const SAMPLE_DOCUMENTS = [
  {
    id: "invoice-clean",
    kind: "invoice",
    title: "Invoice INV-2026-001 — clean, passes every check",
    text: [
      "Synthetic demo data",
      "Invoice INV-2026-001",
      "Date: 2026-11-28",
      "Seller: Example Supplies Co (synthetic)",
      "Buyer: Example SMB Ltd (synthetic)",
      "Item: Bank statement conversion service - Qty 1 - 60.00 USD",
      "Item: Reconciliation check - Qty 1 - 40.00 USD",
      "Subtotal: 100.00 USD",
      "Tax (VAT 10%): 10.00 USD",
      "Total: 110.00 USD",
      "Currency: USD",
      "Transaction ID: TXN-SYN-20261128-001",
    ].join("\n"),
    fields: {
      date: "2026-11-28",
      seller: "Example Supplies Co (synthetic)",
      buyer: "Example SMB Ltd (synthetic)",
      invoice_no: "INV-2026-001",
      total: "110.00",
      tax: "10.00",
      currency: "USD",
      transaction_id: "TXN-SYN-20261128-001",
    },
  },
  {
    id: "invoice-total-mismatch",
    kind: "invoice",
    title: "Invoice INV-2026-002 — the printed total does not add up",
    text: [
      "Synthetic demo data",
      "Invoice INV-2026-002",
      "Date: 2026-11-29",
      "Seller: Example Supplies Co (synthetic)",
      "Buyer: Example SMB Ltd (synthetic)",
      "Item: Bank statement conversion service - Qty 1 - 25.00 USD",
      "Item: Reconciliation check - Qty 1 - 25.00 USD",
      "Subtotal: 50.00 USD",
      "Tax (VAT 10%): 5.00 USD",
      "Total: 60.00 USD",
      "Currency: USD",
      "Transaction ID: TXN-SYN-20261129-002",
    ].join("\n"),
    fields: {
      date: "2026-11-29",
      seller: "Example Supplies Co (synthetic)",
      buyer: "Example SMB Ltd (synthetic)",
      invoice_no: "INV-2026-002",
      total: "60.00",
      tax: "5.00",
      currency: "USD",
      transaction_id: "TXN-SYN-20261129-002",
    },
  },
  {
    id: "invoice-duplicate-transaction",
    kind: "invoice",
    title: "Invoice INV-2026-003 — reuses the transaction ID of invoice INV-2026-001",
    text: [
      "Synthetic demo data",
      "Invoice INV-2026-003",
      "Date: 2026-11-30",
      "Seller: Example Supplies Co (synthetic)",
      "Buyer: Example SMB Ltd (synthetic)",
      "Item: Bank statement conversion service - Qty 1 - 60.00 USD",
      "Subtotal: 60.00 USD",
      "Tax (VAT 10%): 6.00 USD",
      "Total: 66.00 USD",
      "Currency: USD",
      "Transaction ID: TXN-SYN-20261128-001",
    ].join("\n"),
    fields: {
      date: "2026-11-30",
      seller: "Example Supplies Co (synthetic)",
      buyer: "Example SMB Ltd (synthetic)",
      invoice_no: "INV-2026-003",
      total: "66.00",
      tax: "6.00",
      currency: "USD",
      transaction_id: "TXN-SYN-20261128-001",
    },
  },
  {
    id: "invoice-missing-transaction-id",
    kind: "invoice",
    title: "Invoice INV-2026-004 — no transaction ID printed",
    text: [
      "Synthetic demo data",
      "Invoice INV-2026-004",
      "Date: 2026-11-30",
      "Seller: Example Supplies Co (synthetic)",
      "Buyer: Example SMB Ltd (synthetic)",
      "Item: Reconciliation check - Qty 2 - 20.00 USD",
      "Subtotal: 20.00 USD",
      "Tax (VAT 10%): 2.00 USD",
      "Total: 22.00 USD",
      "Currency: USD",
    ].join("\n"),
    fields: {
      date: "2026-11-30",
      seller: "Example Supplies Co (synthetic)",
      buyer: "Example SMB Ltd (synthetic)",
      invoice_no: "INV-2026-004",
      total: "22.00",
      tax: "2.00",
      currency: "USD",
      transaction_id: null,
    },
  },
  {
    id: "statement-clean",
    kind: "statement",
    title: "Statement STMT-2026-001 — clean, the balance adds up",
    text: [
      "Synthetic demo data",
      "Statement STMT-2026-001",
      "Period: 2026-11-01 to 2026-11-30",
      "Bank: Example Bank (synthetic)",
      "Account holder: Example SMB Ltd (synthetic)",
      "Opening balance: 1000.00 USD",
      "2026-11-05 Credit 250.00 USD TXN-SYN-20261105-101 Client payment received",
      "2026-11-12 Debit 60.00 USD TXN-SYN-20261112-102 Bank statement conversion service",
      "2026-11-20 Debit 40.00 USD TXN-SYN-20261120-103 Reconciliation check",
      "Closing balance: 1150.00 USD",
      "Currency: USD",
    ].join("\n"),
    fields: {
      date: "2026-11-30",
      seller: "Example Bank (synthetic)",
      buyer: "Example SMB Ltd (synthetic)",
      invoice_no: "STMT-2026-001",
      total: "1150.00",
      tax: null,
      currency: "USD",
      transaction_id: null,
    },
  },
];

/**
 * Find one sample document by id.
 *
 * :param id: The sample id, such as "invoice-clean".
 * :return: The sample document, or undefined.
 */
export function findSample(id) {
  return SAMPLE_DOCUMENTS.find((sample) => sample.id === id);
}
