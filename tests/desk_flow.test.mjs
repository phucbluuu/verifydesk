// The no-key demo, end to end, plus the exception flows and the sample data's
// consistency. Run: node --test "<site>/tests/*.test.mjs"
// These tests use the real runtime and the real page code, with a scripted
// model. They do not call an LLM provider, and they need no API key: the
// scripted model stands in for one, and the desk's checks are deterministic.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runAgent } from "../runtime/runner.js";
import { parseDocumentText, verifyParsed } from "../js/document-logic.js";
import { SAMPLE_DOCUMENTS } from "../js/sample-documents.js";
import { SiteHarness } from "./site_harness.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

// All tests in this file share this one page and run in order, as in one browser tab.

/**
 * The demo flow and the checks: a scripted visitor asks the assistant to load
 * the clean sample, check it and export the CSV; then each planted mistake is
 * loaded in turn and the verifier must catch exactly that mistake.
 */
class DeskFlowTest {
  /**
   * The full no-key demo through the agent network: Intake delegates to the
   * Extractor (load + fields), the Verifier (checks) and the Reporter (CSV),
   * and the desk ends with the clean invoice verified and one export recorded.
   */
  static async testScriptedDemoEndToEnd() {
    const loaded = await SiteHarness.load();
    const registry = await SiteHarness.registry();
    const model = new ScriptedModel([
      { tool: "VerifyDesk_Extractor", arguments: { request: "Load the sample document with id invoice-clean and extract its fields." } },
      { tool: "website_load_sample_document", arguments: { sample_id: "invoice-clean" } },
      { tool: "website_get_extracted_fields", arguments: {} },
      { text: "Loaded invoice-clean. Its fields are extracted." },
      { tool: "VerifyDesk_Verifier", arguments: { request: "Verify the loaded document and report every exception." } },
      { tool: "website_verify_document", arguments: {} },
      { text: "The document passed all checks." },
      { tool: "VerifyDesk_Reporter", arguments: { request: "Export the check results as a CSV file." } },
      { tool: "website_export_csv", arguments: {} },
      { text: "Exported the CSV file." },
      { text: "Invoice INV-2026-001 passed every check, and its CSV export is ready." },
    ]);
    const ctx = SiteHarness.context(loaded, registry, model, SiteHarness.approve);
    await runAgent(ctx, ctx.frontMan, "Load the clean sample invoice, check it and export the CSV.", null, []);
    const fieldsResult = model
      .allToolResults()
      .map((result) => (result && result.fields ? result : result?.result))
      .find((result) => result && result.fields);
    assert.ok(fieldsResult, "The demo never produced a fields result.");
    assert.equal(fieldsResult.fields.invoice_no, "INV-2026-001");
    assert.equal(fieldsResult.fields.total, "110.00");
    const state = SiteHarness.state();
    assert.equal(state.document.id, "invoice-clean");
    assert.equal(state.verification.passed, true);
    assert.deepEqual(state.verification.exceptions, []);
    assert.equal(state.exports.length, 1);
    assert.equal(state.exports[0].kind, "csv");
  }

  /**
   * The total-mismatch sample is caught with the expected and actual values.
   */
  static async testTotalMismatchCaught() {
    await SiteHarness.result("load_sample_document", { sample_id: "invoice-total-mismatch" });
    const verification = await SiteHarness.result("verify_document", {});
    assert.equal(verification.passed, false);
    const exception = verification.exceptions.find((item) => item.code === "total_mismatch");
    assert.ok(exception, JSON.stringify(verification.exceptions));
    assert.equal(exception.expected, "55.00");
    assert.equal(exception.actual, "60.00");
  }

  /**
   * The missing-field sample is caught, naming the field.
   */
  static async testMissingFieldCaught() {
    await SiteHarness.result("load_sample_document", { sample_id: "invoice-missing-transaction-id" });
    const verification = await SiteHarness.result("verify_document", {});
    assert.equal(verification.passed, false);
    const exception = verification.exceptions.find((item) => item.code === "missing_field");
    assert.ok(exception, JSON.stringify(verification.exceptions));
    assert.equal(exception.field, "transaction_id");
  }

  /**
   * The duplicate sample passes on its own figures but is caught because the
   * clean invoice — verified earlier in this file — used the same
   * transaction ID.
   */
  static async testDuplicateTransactionCaught() {
    // Setup, as the heading above says: the demo test at the top of this file
    // already verified the clean invoice on this shared desk, so its
    // transaction ID is on the desk's seen list. (Re-verifying the clean
    // invoice here would itself be a second presentation of that ID, and the
    // desk would — correctly — flag it as a duplicate.) Assert the setup
    // outright, so a reordering of this file fails here with a clear message.
    assert.ok(
      SiteHarness.state().seenTransactionIds.includes("TXN-SYN-20261128-001"),
      "Setup missing: the clean invoice was not verified earlier in this file.",
    );
    await SiteHarness.result("load_sample_document", { sample_id: "invoice-duplicate-transaction" });
    const verification = await SiteHarness.result("verify_document", {});
    assert.equal(verification.passed, false);
    const exception = verification.exceptions.find((item) => item.code === "duplicate_transaction_id");
    assert.ok(exception, JSON.stringify(verification.exceptions));
    assert.equal(exception.actual, "TXN-SYN-20261128-001");
  }

  /**
   * The statement sample extracts into the shared field slots and its balance
   * check passes.
   */
  static async testStatementChecks() {
    await SiteHarness.result("load_sample_document", { sample_id: "statement-clean" });
    const fields = await SiteHarness.result("get_extracted_fields", {});
    assert.equal(fields.fields.invoice_no, "STMT-2026-001");
    assert.equal(fields.fields.total, "1150.00");
    assert.equal(fields.fields.tax, null);
    const verification = await SiteHarness.result("verify_document", {});
    assert.equal(verification.passed, true, JSON.stringify(verification.exceptions));
    assert.ok(verification.notes.some((note) => note.includes("do not apply")));
  }

  /**
   * The parser reproduces every sample's expected fields from its text alone,
   * and the clean documents verify with no exceptions. Pure logic, no runtime.
   */
  static async testParserMatchesExpectedFields() {
    for (const sample of SAMPLE_DOCUMENTS) {
      const parsed = parseDocumentText(sample.text);
      assert.deepEqual(parsed.fields, sample.fields, `${sample.id}: parsed fields differ.`);
    }
    const clean = verifyParsed(parseDocumentText(SAMPLE_DOCUMENTS[0].text), []);
    assert.equal(clean.passed, true);
    const duplicate = verifyParsed(parseDocumentText(SAMPLE_DOCUMENTS[0].text), ["TXN-SYN-20261128-001"]);
    assert.equal(duplicate.passed, false);
    assert.equal(duplicate.exceptions[0].code, "duplicate_transaction_id");
  }

  /**
   * The standalone sample-data files cannot drift from the catalog the page
   * loads: JSON fields and text match, the TXT file is the same text, and the
   * PDF is a real PDF file.
   */
  static async testSampleDataFilesConsistent() {
    for (const sample of SAMPLE_DOCUMENTS) {
      const json = JSON.parse(
        await readFile(new URL(`../sample-data/${sample.id}.json`, import.meta.url), "utf8"),
      );
      assert.equal(json.synthetic, true);
      assert.deepEqual(json.fields, sample.fields, `${sample.id}.json fields differ from the catalog.`);
      assert.equal(json.text, sample.text, `${sample.id}.json text differs from the catalog.`);
      const txt = await readFile(new URL(`../sample-data/${sample.id}.txt`, import.meta.url), "utf8");
      assert.equal(txt.trim(), sample.text, `${sample.id}.txt differs from the catalog.`);
      const pdf = await readFile(new URL(`../sample-data/${sample.id}.pdf`, import.meta.url));
      assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-", `${sample.id}.pdf is not a PDF.`);
    }
  }
}

test("scripted no-key demo runs end to end", DeskFlowTest.testScriptedDemoEndToEnd);
test("total mismatch is caught with expected and actual", DeskFlowTest.testTotalMismatchCaught);
test("missing transaction ID is caught", DeskFlowTest.testMissingFieldCaught);
test("duplicate transaction ID is caught across documents", DeskFlowTest.testDuplicateTransactionCaught);
test("statement extracts and its balance check passes", DeskFlowTest.testStatementChecks);
test("parser reproduces every sample's expected fields", DeskFlowTest.testParserMatchesExpectedFields);
test("sample-data files match the catalog", DeskFlowTest.testSampleDataFilesConsistent);
