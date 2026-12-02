# Sample data — all synthetic

Every document in this folder is **synthetic demo data**, written for the
VerifyDesk demo. None of it is a real customer's document, and VerifyDesk never
needs a real one: the desk works on whatever document is loaded, and these
samples exist so the checks can be tried end to end.

Each sample ships in three forms with identical content:

1. `.json` — the document in machine-readable form: its text layer plus the
   field values a correct extraction must produce.
2. `.txt` — the document's text layer, exactly what the extractor reads.
3. `.pdf` — the same text as a simple one-page PDF with a real text layer,
   for trying the page's PDF picker.

## The samples

| File | What it shows |
| --- | --- |
| `invoice-clean` | Invoice INV-2026-001 (2026-11-28): items 60.00 + 40.00, subtotal 100.00, VAT 10.00, total **110.00 USD**, transaction TXN-SYN-20261128-001. Passes every check. |
| `invoice-total-mismatch` | Invoice INV-2026-002: subtotal 50.00 plus tax 5.00, but the printed total says 60.00. The verifier flags `total_mismatch` (expected 55.00). |
| `invoice-duplicate-transaction` | Invoice INV-2026-003: figures add up, but it reuses transaction TXN-SYN-20261128-001 from INV-2026-001. Once the clean invoice has been verified on the desk, the verifier flags `duplicate_transaction_id`. |
| `invoice-missing-transaction-id` | Invoice INV-2026-004: no transaction ID printed. The verifier flags `missing_field` for `transaction_id`. |
| `statement-clean` | Statement STMT-2026-001: opening 1000.00, credits/debits +250.00 / −60.00 / −40.00, closing **1150.00 USD**. Passes every check. |
