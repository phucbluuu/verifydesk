// VerifyDesk's page: the document desk a visitor uses directly, and the operations
// the assistant's website actions call. Both drive the same methods, so a check run
// by a button and a check run by the assistant always agree.
//
// Everything happens in this page. Documents are never uploaded or stored: a PDF
// the visitor picks is read here, in the browser, and only its text layer is used.
import { SAMPLE_DOCUMENTS, findSample } from "./sample-documents.js";
import { FIELD_NAMES, buildCsv, parseDocumentText, verifyParsed } from "./document-logic.js";

// pdf.js, loaded only when the visitor actually picks a PDF file. Pinned so the
// page's behaviour does not change under it. The G1 proof (pdf-proof/) extracted
// the sample invoice with this same library's legacy build.
const PDFJS_MODULE_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
const PDFJS_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

/**
 * The running desk: the loaded document, its last check, its exports, and a
 * version counter that goes up on every change, so a release can name the exact
 * state it releases.
 */
export class DeskPage {
  constructor() {
    this.current = null;
    this.verification = null;
    this.exports = [];
    this.releasedReports = [];
    this.seenTransactionIds = [];
    this.version = 0;
    this.selectedFile = null;
    this.wired = false;
  }

  /**
   * Read the desk's state as plain JSON, for the assistant and the tests.
   * Reading changes nothing.
   *
   * :return: A copy of the state.
   */
  state() {
    return JSON.parse(
      JSON.stringify({
        document: this.current
          ? {
              id: this.current.id,
              kind: this.current.kind,
              title: this.current.title,
              fileName: this.current.fileName,
            }
          : null,
        verification: this.verification,
        exports: this.exports,
        releasedReports: this.releasedReports,
        seenTransactionIds: this.seenTransactionIds,
        version: this.version,
      }),
    );
  }

  /**
   * Load one of the built-in sample documents onto the desk.
   *
   * :param sampleId: The sample's id.
   * :return: A receipt, or a refusal naming the sample_id field.
   */
  loadSample(sampleId) {
    const sample = findSample(sampleId);
    if (!sample) {
      return {
        ok: false,
        reason: `There is no sample document with the id "${sampleId}". The samples are: ${SAMPLE_DOCUMENTS.map((item) => item.id).join(", ")}.`,
        field: "sample_id",
      };
    }
    this.current = {
      id: sample.id,
      kind: sample.kind,
      title: sample.title,
      fileName: `${sample.id}.pdf`,
      text: sample.text,
    };
    this.verification = null;
    this.version += 1;
    this.render();
    return {
      ok: true,
      document: { id: sample.id, kind: sample.kind, title: sample.title },
      note: "Synthetic demo data. Nothing was uploaded; the document lives in this page only.",
      version: this.version,
    };
  }

  /**
   * Put the text extracted from a visitor-picked PDF onto the desk.
   *
   * :param fileName: The file's name.
   * :param text: The text layer read from the file.
   * :return: A receipt describing the loaded document.
   */
  setPdfText(fileName, text) {
    const parsed = parseDocumentText(text);
    this.current = {
      id: "uploaded-pdf",
      kind: parsed.kind,
      title: fileName,
      fileName,
      text: String(text ?? ""),
    };
    this.verification = null;
    this.version += 1;
    this.render();
    return {
      ok: true,
      document: { id: "uploaded-pdf", kind: parsed.kind, title: fileName },
      characters: String(text ?? "").length,
      version: this.version,
    };
  }

  /**
   * Read the file the visitor picked with the page's PDF picker and extract its
   * text layer with pdf.js, here in the browser. The file itself never leaves
   * the visitor's machine.
   *
   * :return: A receipt, or a refusal when no file is picked.
   */
  async extractSelectedPdf() {
    const file = this.selectedFile;
    if (!file) {
      return {
        ok: false,
        reason: "No PDF file is selected on the page yet. Ask the visitor to pick a file with the PDF picker first.",
        field: "pdf_file",
      };
    }
    const pdfjs = await import(PDFJS_MODULE_URL);
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
    let text = "";
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      for (const item of content.items) {
        text += item.str + (item.hasEOL ? "\n" : " ");
      }
    }
    const receipt = this.setPdfText(file.name, text.trim());
    return { ...receipt, pages: pdf.numPages };
  }

  /**
   * Extract the loaded document's fields from its text.
   *
   * :return: A receipt with the fields, or a refusal when nothing is loaded.
   */
  extractedFieldsReceipt() {
    if (!this.current) {
      return {
        ok: false,
        reason: "No document is loaded yet. Load a sample document or pick a PDF file first.",
        field: "document",
      };
    }
    const parsed = parseDocumentText(this.current.text);
    return {
      ok: true,
      document: { id: this.current.id, kind: parsed.kind, title: this.current.title },
      fields: parsed.fields,
      version: this.version,
    };
  }

  /**
   * Run the checks on the loaded document and keep the result on the desk.
   * The document itself is never changed.
   *
   * :return: A receipt with the result, or a refusal when nothing is loaded.
   */
  verify() {
    if (!this.current) {
      return {
        ok: false,
        reason: "No document is loaded yet. Load a sample document or pick a PDF file first.",
        field: "document",
      };
    }
    const parsed = parseDocumentText(this.current.text);
    const result = verifyParsed(parsed, this.seenTransactionIds);
    this.verification = {
      documentId: this.current.id,
      passed: result.passed,
      exceptions: result.exceptions,
      notes: result.notes,
    };
    if (parsed.fields.transaction_id && !this.seenTransactionIds.includes(parsed.fields.transaction_id)) {
      this.seenTransactionIds.push(parsed.fields.transaction_id);
    }
    this.version += 1;
    this.render();
    return { ok: true, ...JSON.parse(JSON.stringify(this.verification)), version: this.version };
  }

  /**
   * Export the loaded document's fields and check result as a CSV file. In a
   * browser this downloads the file; the export is recorded on the desk either
   * way.
   *
   * :return: A receipt with the CSV text, or a refusal when there is no check
   *   result for the loaded document yet.
   */
  exportCsv() {
    if (!this.current || !this.verification || this.verification.documentId !== this.current.id) {
      return {
        ok: false,
        reason: "There is no check result for the loaded document yet. Run the checks first.",
        field: "document",
      };
    }
    const parsed = parseDocumentText(this.current.text);
    const csv = buildCsv(
      { id: this.current.id, kind: this.current.kind, title: this.current.title },
      parsed.fields,
      this.verification,
    );
    const record = {
      id: `CSV-${String(this.exports.length + 1).padStart(4, "0")}`,
      kind: "csv",
      documentId: this.current.id,
      fileName: `${this.current.id}-check.csv`,
    };
    this.exports.push(record);
    this.version += 1;
    this.download(record.fileName, csv);
    this.render();
    return { ok: true, ...record, csv, version: this.version };
  }

  /**
   * Check whether a report release may proceed, without changing anything.
   * site.js shows this check's facts in its confirmation dialog.
   *
   * :param args: The call arguments, with expectedVersion.
   * :return: {ok: true, details} or a refusal {ok: false, reason, field}.
   */
  checkExportReport(args) {
    if (!this.current || !this.verification || this.verification.documentId !== this.current.id) {
      return {
        ok: false,
        reason: "There is no check result for the loaded document yet. Run the checks first.",
        field: "document",
      };
    }
    const expected = Number(args?.expectedVersion);
    if (!Number.isInteger(expected) || expected !== this.version) {
      return {
        ok: false,
        reason: `That release names version ${args?.expectedVersion}, but the desk has moved on and is at version ${this.version}. Read the current fields and check result, then ask again with the current version.`,
        field: "expectedVersion",
      };
    }
    const parsed = parseDocumentText(this.current.text);
    return {
      ok: true,
      details: {
        Document: this.current.title,
        "Document number": parsed.fields.invoice_no ?? "not found",
        "Checks passed": this.verification.passed ? "yes" : "no",
        "Exceptions found": String(this.verification.exceptions.length),
        "Desk version": String(this.version),
      },
    };
  }

  /**
   * Release the current check report: record it as released on this page. It
   * cannot be withdrawn here. Nothing is sent anywhere; sending is a later step
   * this demo does not do.
   *
   * :param args: The call arguments, with expectedVersion.
   * :return: A receipt, or the refusal from checkExportReport.
   */
  exportReport(args) {
    const check = this.checkExportReport(args);
    if (!check.ok) {
      return check;
    }
    const record = {
      id: `VDR-${String(this.releasedReports.length + 1).padStart(4, "0")}`,
      documentId: this.current.id,
      exceptions: this.verification.exceptions.length,
      version: this.version,
    };
    this.releasedReports.push(record);
    this.version += 1;
    this.render();
    return {
      ok: true,
      reportId: record.id,
      documentId: record.documentId,
      note: "The report is marked released on this page. Nothing was sent anywhere.",
      version: this.version,
    };
  }

  /**
   * Offer a text file as a download, in a browser. Outside a browser this does
   * nothing; the export record and the receipt still carry the content.
   *
   * :param fileName: The download's name.
   * :param text: The file's content.
   */
  download(fileName, text) {
    try {
      if (typeof Blob === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) {
        return;
      }
      const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      // A failed download never fails the export itself.
    }
  }

  /**
   * Find one element by id, or null outside a page.
   *
   * :param id: The element id.
   * :return: The element, or null.
   */
  el(id) {
    if (typeof document === "undefined") {
      return null;
    }
    return document.getElementById(id);
  }

  /**
   * Attach the page's own controls. Called once by site.js in a browser.
   */
  wire() {
    if (this.wired || typeof document === "undefined") {
      return;
    }
    this.wired = true;
    const list = this.el("sample-list");
    if (list) {
      for (const sample of SAMPLE_DOCUMENTS) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = sample.title;
        button.addEventListener("click", () => this.loadSample(sample.id));
        item.append(button);
        list.append(item);
      }
    }
    const picker = this.el("pdf-file");
    if (picker) {
      picker.addEventListener("change", () => {
        this.selectedFile = picker.files && picker.files.length ? picker.files[0] : null;
        const status = this.el("pdf-status");
        if (status) {
          status.textContent = this.selectedFile
            ? `Selected: ${this.selectedFile.name}. Nothing has been uploaded; the file is read in this browser.`
            : "";
        }
      });
    }
    const extractButton = this.el("pdf-extract-button");
    if (extractButton) {
      extractButton.addEventListener("click", async () => {
        const receipt = await this.extractSelectedPdf();
        const status = this.el("pdf-status");
        if (status) {
          status.textContent = receipt.ok
            ? `Extracted ${receipt.characters} characters from ${receipt.pages} page(s).`
            : receipt.reason;
        }
      });
    }
    const verifyButton = this.el("verify-button");
    if (verifyButton) {
      verifyButton.addEventListener("click", () => this.verify());
    }
    const csvButton = this.el("export-csv-button");
    if (csvButton) {
      csvButton.addEventListener("click", () => this.exportCsv());
    }
    const reportButton = this.el("export-report-button");
    if (reportButton) {
      reportButton.addEventListener("click", () => this.exportReport({ expectedVersion: this.version }));
    }
    this.render();
  }

  /**
   * Redraw the desk panels from the current state.
   */
  render() {
    if (typeof document === "undefined") {
      return;
    }
    const docStatus = this.el("doc-status");
    if (docStatus) {
      docStatus.textContent = this.current
        ? `${this.current.title} (${this.current.kind}). Synthetic demo data stays in this page only.`
        : "No document loaded yet. Pick a sample above, or choose a PDF file.";
    }
    const docText = this.el("doc-text");
    if (docText) {
      docText.textContent = this.current ? this.current.text : "";
    }
    const fieldsBody = this.el("fields-body");
    if (fieldsBody) {
      fieldsBody.replaceChildren();
      const parsed = this.current ? parseDocumentText(this.current.text) : null;
      for (const name of FIELD_NAMES) {
        const row = document.createElement("tr");
        const label = document.createElement("td");
        label.textContent = name;
        const value = document.createElement("td");
        value.textContent = parsed ? (parsed.fields[name] ?? "not found") : "";
        row.append(label, value);
        fieldsBody.append(row);
      }
    }
    const summary = this.el("check-summary");
    if (summary) {
      summary.textContent = !this.verification
        ? "Not checked yet."
        : this.verification.passed
          ? "Passed every check."
          : `${this.verification.exceptions.length} exception(s) found.`;
    }
    const exceptionsList = this.el("exceptions-list");
    if (exceptionsList) {
      exceptionsList.replaceChildren();
      if (this.verification) {
        for (const exception of this.verification.exceptions) {
          const item = document.createElement("li");
          item.textContent =
            `${exception.code}: ${exception.message}` +
            (exception.expected !== null && exception.expected !== undefined
              ? ` Expected: ${exception.expected}. Found: ${exception.actual ?? "nothing"}.`
              : "");
          exceptionsList.append(item);
        }
        for (const note of this.verification.notes) {
          const item = document.createElement("li");
          item.textContent = note;
          exceptionsList.append(item);
        }
      }
    }
    const exportsList = this.el("exports-list");
    if (exportsList) {
      exportsList.replaceChildren();
      for (const record of this.exports) {
        const item = document.createElement("li");
        item.textContent = `${record.id}: ${record.fileName} (document ${record.documentId})`;
        exportsList.append(item);
      }
      for (const record of this.releasedReports) {
        const item = document.createElement("li");
        item.textContent = `${record.id}: report for document ${record.documentId} marked released (${record.exceptions} exception(s), desk version ${record.version}). Nothing was sent.`;
        exportsList.append(item);
      }
    }
  }
}

/** The page's single running desk, shared by the controls and the actions. */
export class App {
  static page = new DeskPage();
}
