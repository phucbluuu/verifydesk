# VerifyDesk

VerifyDesk checks invoices and bank statements **in the browser**: it extracts a
document's fields, verifies the figures with fixed rules, and lists anything
that does not add up — missing fields, line items that do not reach the
subtotal, subtotal plus tax not equal to the total, a transaction ID already
seen, statement entries that do not reach the closing balance.

Nothing is uploaded. A document the visitor picks is read on their own machine,
and the built-in samples are synthetic demo data.

Built to the **nsdeploy MVP Profile 0.3** specification (locked 18 November
2026, Cognizant AI Lab): a static site whose assistant is a small network of
agents that call the page's own actions as tools.

## Run it locally

Serve this folder with the skill's local server (it sends the hosting headers
described below):

```sh
node <agentify-website skill>/scripts/serve_site.mjs . --port 8901
```

Then open `http://localhost:8901/`.

To rebuild the published network file after editing `verifydesk.hocon`:

```sh
node <agentify-website skill>/scripts/build_network.mjs verifydesk.hocon --manifest agent-manifest.json
```

## Two modes, stated honestly

1. **Assistant mode (bring your own key).** With an LLM provider key — entered
   in the page's *AI model settings*, stored only in the visitor's browser —
   the assistant answers questions and drives the desk: load a sample, extract
   fields, run the checks, export the CSV. The manifest's default router is
   Otari (`https://api.otari.ai/api/v1`, suggested model
   `deepseek/deepseek-v4-flash`); OpenRouter works as an alternative by changing the
   router in the settings. Messages and the page data the assistant reads go to
   the provider the visitor chose.
2. **No-key demo mode.** Without a key the chat cannot answer, but the desk
   itself is fully usable from the page's own controls, and the checks are the
   same deterministic rules either way: pick a sample, read the extracted
   fields, run the checks, export the CSV. The automated tests run this mode
   end to end with a scripted model — no key, no provider calls.

## The network

Four agents, one page, plain delegation (no AAOSA):

| Agent | Job |
| --- | --- |
| VerifyDesk Intake | Front agent. Owns the conversation and delegates; it has no website tools of its own. |
| VerifyDesk Extractor | Loads a sample or a picked PDF and extracts the fields. |
| VerifyDesk Verifier | Runs the checks and reports every exception. It changes nothing. |
| VerifyDesk Reporter | Summarises results, exports the CSV, and releases reports. |

The runtime offers every agent every website tool, so each agent's scope is
locked by its instructions in `verifydesk.hocon`, which name exactly its own
tools.

**Peer calls are off by design.** There is no `links.json`, the manifest's
`allowed_peers` is empty and `peer_policy.mode` is `closed`: this network talks
to no other site.

## The six actions

| Action | Effect | What it does |
| --- | --- | --- |
| `load_sample_document` | read | Load one built-in synthetic sample onto the desk. |
| `extract_pdf_text` | read | Extract a picked PDF's text layer with pdf.js, in the browser. |
| `get_extracted_fields` | read | Return the loaded document's extracted fields. |
| `verify_document` | read | Run the deterministic checks; changes nothing in the document. |
| `export_csv` | write | Download the fields and check result as a CSV file. |
| `export_report` | irreversible | Mark the current check report released on this page. The runtime asks the visitor to confirm first; nothing is sent anywhere. |

## Limits

- **Text-layer PDFs only.** A scanned page or a photo of a document has no
  text layer and cannot be read; there is no OCR.
- **No upload, no storage.** Documents live in the page until it is refreshed.
- **No sending.** Releasing a report only marks it on the page; sending or
  sharing a report is a future step and is deliberately classified
  irreversible so it can never happen without the visitor's confirmation.
- **Samples are synthetic.** The demo proves the checks, not a real business's
  documents.

## Files

| File | Role |
| --- | --- |
| `index.html` | The page: document desk, fields table, exceptions, exports, assistant section. |
| `styles.css` | Site styles plus the assistant layout. |
| `js/app.js` | The desk: page state and every operation, shared by buttons and actions. |
| `js/document-logic.js` | The deterministic parser and checks (pure functions). |
| `js/sample-documents.js` | The built-in synthetic samples. |
| `site-actions.js` | Registers the six actions with the runtime. |
| `site.js` | Boots the assistant; holds the confirmation dialog's words. |
| `verifydesk.hocon` | The agent network source. `verifydesk.network.json` is built from it. |
| `agent-manifest.json` | Discovery manifest: network, routers, peer policy, actions. |
| `runtime/` | The nsdeploy browser runtime (copied bundle, self-contained). |
| `bridge/` | The action bridge page other agent sites would load (generated by the build). |
| `sample-data/` | The samples as standalone JSON, TXT and PDF files. |
| `tests/` | `node --test` suites using a scripted model; no provider calls. |

## Why the network file has a long URL name

Other agent sites address this network by its published file,
`verifydesk.network.json`, next to `agent-manifest.json`. The manifest is the
discovery entry point; hosts should serve `agent-manifest.json`, the network
JSON and the `.well-known/` files with `Access-Control-Allow-Origin: *` so
other sites can read them, as the local server above does.

## Tests

```sh
node --test "<this folder>/tests/*.test.mjs"
```

(The build must run first, so `verifydesk.network.json` exists.)

## License

Apache-2.0 — see `LICENSE`.
