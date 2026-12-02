// Registers VerifyDesk's actions.
//
// Loaded by the nsdeploy runtime from the same origin as this site, and by the
// action bridge for partner sites. Every action delegates to DeskPage in
// js/app.js, so the assistant and the page's own buttons always agree.
//
// Definitions follow the shipped runtime's register() shape — name, description,
// effect, inputSchema, execute — the same shape the official
// harbor_tours_agentified example uses. (The skill's site-actions template shows
// an older {parameters, handler} shape; the runtime copied into this bundle does
// not accept it, so this file follows the runtime.)
//
// The six actions, with the manifest's agentTools list:
//   load_sample_document  read          load one built-in synthetic sample
//   extract_pdf_text      read          read the picked PDF's text layer (pdf.js, in-browser)
//   get_extracted_fields  read          the loaded document's extracted fields
//   verify_document       read          run the deterministic checks, change nothing in the document
//   export_csv            write         download the fields + check result as CSV
//   export_report         irreversible  mark the current check report released on this page
import { App } from "./js/app.js";

function page() {
  return App.page;
}

export async function registerActions({ register }) {
  register({
    name: "load_sample_document",
    description:
      "Load one of VerifyDesk's built-in sample documents onto the desk so it can be extracted and checked. The samples are synthetic demo data: invoice-clean (passes every check), invoice-total-mismatch (the printed total does not add up), invoice-duplicate-transaction (reuses the transaction ID of invoice-clean), invoice-missing-transaction-id (no transaction ID printed) and statement-clean (a bank statement whose balance adds up). Loading replaces the document on the desk and clears its check result.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {
        sample_id: {
          type: "string",
          description:
            "The sample's id: invoice-clean, invoice-total-mismatch, invoice-duplicate-transaction, invoice-missing-transaction-id or statement-clean.",
        },
      },
      required: ["sample_id"],
      additionalProperties: false,
    },
    execute: async (args) => page().loadSample(args.sample_id),
  });

  register({
    name: "extract_pdf_text",
    description:
      "Extract the text layer of the PDF file the visitor picked with the page's PDF picker, using pdf.js in this browser, and put the document on the desk. The file is never uploaded. Only PDFs that have a text layer can be read; a scanned page or photo has none. When no file is picked yet, this refuses and says so.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => page().extractSelectedPdf(),
  });

  register({
    name: "get_extracted_fields",
    description:
      "Return the fields extracted from the document on the desk: date, seller, buyer, invoice_no, total, tax, currency and transaction_id. A field that is not in the document comes back null. Reading changes nothing on the desk.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => page().extractedFieldsReceipt(),
  });

  register({
    name: "verify_document",
    description:
      "Run VerifyDesk's checks on the document on the desk and return the result: missing fields, line items that do not add up to the subtotal, subtotal plus tax not equal to the total, a transaction ID already seen on another verified document, and (for statements) entries that do not add up to the closing balance. The checks change nothing in the document.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => page().verify(),
  });

  register({
    name: "export_csv",
    description:
      "Export the loaded document's extracted fields and check result as a CSV file, downloaded in the visitor's browser. Call this only when the visitor asks for the CSV file. A document must be loaded and checked first.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => page().exportCsv(),
  });

  register({
    name: "export_report",
    description:
      "Mark the current check report as released on this page. It cannot be withdrawn here. Nothing is sent anywhere: sending or sharing a report is not part of this demo. Pass expectedVersion as the desk version from the latest get_extracted_fields or verify_document result; a release naming any other version is refused.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      properties: {
        expectedVersion: {
          type: "integer",
          description: "The desk version the visitor saw and agreed to release.",
        },
      },
      required: ["expectedVersion"],
      additionalProperties: false,
    },
    execute: async (args) => page().exportReport(args),
  });
}
