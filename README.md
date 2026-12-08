# FacturLens v0.5.0

FacturLens inspects, repairs, and generates EU B2B e-invoices with zero runtime npm dependencies. The browser workbench, CLI, and stdio MCP server process invoice data locally. The optional Cloudflare Worker processes explicitly submitted request bodies on the Worker and makes zero outbound requests.

- Read CII invoices from Factur-X, ZUGFeRD, and XRechnung, and read UBL 2.1 invoices and credit notes.
- Extract invoice XML from hybrid PDFs with uncompressed or FlateDecode attachments.
- Check supported EN 16931 rules, XRechnung requirements, Peppol identifiers, and IBAN, VAT ID, and SIRET formats.
- Generate CII, XRechnung, Peppol UBL 2.1, and hybrid Factur-X PDF/A-3b.
- Group Stripe, Shopify, and generic order exports and preview validation before generation.

## Run locally

Use Node.js 20 or newer. `npm test` runs the suite and generates [the sample Factur-X PDF](samples/sample_facturx_pdfa3.pdf). Serve `landing/` with a local static HTTP server or publish it as a static site. The workbench uses browser ES modules.

```sh
npm test
node bin/facturlens.mjs validate samples/valid_facturx_cii.xml --format json
node bin/facturlens.mjs validate samples/broken_xrechnung.xml --strict-de
node bin/facturlens.mjs repair samples/broken_xrechnung.xml --out repaired.xml
node bin/facturlens.mjs generate samples/stripe_eu_orders.csv --format facturx --out invoice.pdf
node bin/facturlens.mjs extract-pdf invoice.pdf --out factur-x.xml
node bin/facturlens.mjs convert samples/valid_facturx_cii.xml --to ubl --out converted.xml
```

`validate` exits 0 for PASS or WARN and 1 for FAIL or an unreadable input. `--strict-de` requires a valid Leitweg-ID as the buyer reference. Without that switch XRechnung accepts a buyer's ordinary B2B reference and checks any Leitweg-ID supplied as such. `extract-pdf` writes XML to stdout when `--out` is omitted. JSON generation inputs can be a normalized invoice, `{"invoice": {...}}`, or `{"xml": "..."}`. A multi-order CSV writes the first order to `--out` and additional orders to numbered sibling files such as `invoice-002-in_202601002.pdf`.

## CSV imports

The parser detects comma, semicolon, and tab delimiters and supports quoted fields, embedded newlines, and Shopify continuation rows. For generic imports use columns such as `order_id`, `issue_date`, `due_date`, `currency`, `seller_name`, `seller_country`, `seller_vat_id`, `buyer_name`, `buyer_country`, `item_name`, `quantity`, `unit_price`, and `vat_rate`. Prices represent net unit prices. Provide actual parties, tax rates, dates, and payment data in the CSV or through mapping options.

`parseOrdersCsv(text, options)` accepts `preset`, `delimiter`, `columns`, `seller`, `payment`, `currency`, `vatRate`, `vatCategory`, `issueDate`, and `dueDate`. The `columns` object maps normalized keys such as `id`, `item`, `price`, and `vat` to exact source header names. When only a gross total is available, include the tax amount to recover a net value. Use `amountIncludesTax: false` to explicitly treat the total as net. Missing commercial data remains visible as validation findings.

## Cloudflare Worker

An optional public free-tier demo deployment is available at `https://facturlens-api.facturlens.workers.dev` (stateless in-memory processing, `Cache-Control: no-store`, zero outbound requests). Note that calling the public demo endpoint sends the request body to Cloudflare Workers; use sample fixtures when testing the public demo, or deploy to your own Cloudflare account for confidential production invoices. The entry point is [worker/index.js](worker/index.js). Run Wrangler with [worker/wrangler.toml](worker/wrangler.toml) to start a local Worker or self-host. Requests have an 8 MiB body limit. The API supports CORS and sends `Cache-Control: no-store`.

```sh
# Run from the repository root (or replace @samples/... with your own file path)
curl https://facturlens-api.facturlens.workers.dev/health
curl -X POST https://facturlens-api.facturlens.workers.dev/v1/validate \
  -H "Content-Type: application/xml" --data-binary @samples/broken_xrechnung.xml
curl -X POST https://facturlens-api.facturlens.workers.dev/v1/generate/facturx \
  -H "Content-Type: application/xml" --data-binary @samples/valid_facturx_cii.xml --output invoice.pdf
```

| Method and path | Input → output |
| --- | --- |
| `GET /health` | Service version and supported standards |
| `POST /v1/validate` | Raw XML, `{"xml":"..."}`, or `application/pdf` → JSON findings |
| `POST /v1/repair` | XML, PDF, or invoice JSON → repaired model, XML, fixes, and findings |
| `POST /v1/generate/facturx` | XML, PDF, or invoice JSON → PDF attachment |
| `POST /v1/generate/xrechnung` | XML, PDF, or invoice JSON → XRechnung CII XML. Set `options.syntax` to `UBL` for UBL |
| `POST /v1/generate/ubl` | XML, PDF, or invoice JSON → Peppol UBL XML |
| `POST /v1/batch/csv` | Raw CSV or `{"csv":"...","options":{...}}` → per-invoice findings and XML for passing invoices |

Generation returns HTTP 422 with findings when output fails validation. Batch keeps failed rows in the report with `xml: null`. The validation endpoint returns HTTP 200 for a completed check, with its outcome in `status`. XML and PDF input errors return HTTP 400.

## Stdio MCP

Configure an MCP client to run `node` with the absolute path to [bin/facturlens-mcp.mjs](bin/facturlens-mcp.mjs). The server accepts newline-delimited JSON-RPC and `Content-Length` framing and responds using the request's framing.

| Tool | Arguments |
| --- | --- |
| `validate_einvoice` | One of `xml`, `pdfBase64`, or `invoice`. Optional `strictGerman` |
| `extract_facturx_pdf` | `pdfBase64` |
| `repair_einvoice` | One of `xml`, `pdfBase64`, or `invoice` |
| `generate_einvoice` | One of `xml`, `pdfBase64`, or `invoice`, plus `format` and optional `options` |
| `batch_csv_to_einvoice` | `csv` and optional `options` |

PDF generation returns `pdfBase64` in the tool's JSON text payload. Other results carry XML or a structured validation report in the same payload.

## Validation coverage

`PASS` means the locally implemented rules passed on the normalized invoice model. Schema validation and the complete published CEN, KoSIT, and Peppol Schematron bundles are independent checks. Findings include the stable workbench `code` and the standards identifier in `rule` when they differ. For example, standard-rated VAT basis reconciliation is BR-S-08, and the corresponding VAT amount calculation is BR-S-09. Exact cent checks can flag differences within the tolerances of some official Schematron assertions. [Peppol EN 16931 rule catalogue](https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-tc434/) · [KoSIT XRechnung releases](https://xeinkauf.de/xrechnung/versionen-und-bundles/)

Repair recomputes totals and preserves the original model. It can restore a missing buyer reference from a valid recorded Leitweg-ID or update a corrupt IBAN using a valid recorded account identifier. When a source identifier is unavailable, repair keeps the finding open. Currency and VAT codes are syntactic checks and do not consult live registries.

The PDF generator embeds a TrueType font, an sRGB output intent, Factur-X XMP, and the XML file with the PDF/A associated-file relationship. Extraction supports direct and compressed PDF objects and raw or FlateDecode attachment streams. For independently verifying archival conformance, use veraPDF with the PDF/A-3b profile. [Factur-X specification and profile information](https://fnfe-mpe.org/factur-x/factur-x_en/) · [veraPDF](https://verapdf.org/)

The browser entry and its local modules in `landing/engine/` mirror the corresponding files in `src/lib/`. Node-only command and Worker adapters use the shared engine directly. The embedded DejaVu Sans font is redistributed under its [license](src/lib/LICENSE-DEJAVU.txt).

