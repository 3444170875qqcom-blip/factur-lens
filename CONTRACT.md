# FacturLens v0.5.0 — Shared Multi-Agent Contract (Single Source of Truth)

## Product Positioning
- **Name**: FacturLens (`EN 16931` · Factur-X / ZUGFeRD 2.3 PDF/A-3 · German XRechnung 3.0 · PEPPOL UBL 2.1)
- **Value Prop**: Zero-upload, 100% local European B2B e-invoice validator, auto-repair engine, hybrid PDF/A-3 generator, Stripe/Shopify CSV batch converter, Cloudflare Worker REST API, CLI & stdio MCP server.
- **Pricing**: Free forever under MIT — the full engine (all 12 browser tools, validation, auto-repair, PDF/A-3 extraction & generation, CSV batch dry-run, CLI, Cloudflare Worker template & stdio MCP) · Pro Lifetime ($29 one-time: paid commercial license for up to 3 workstations or deployments, VAT invoice via Dodo Payments, 12 months of direct maintainer email support (aims to reply within 2 business days), 14-day refund policy). Pro gates no engine features; the optional seat registration in the workbench (Dodo Payments license activation) does not unlock anything. Do not advertise features that are not implemented (e.g. custom PDF branding).

## Exact Browser Engine Exports (`landing/engine/facturlens.js`, byte-identical to `src/lib/facturlens.js`)
```js
// 1. Parse & Validate XML (CII / Factur-X / ZUGFeRD / XRechnung / UBL 2.1) OR binary Factur-X PDF/A-3 (Uint8Array / ArrayBuffer)
export function extractXmlFromPdfA3(bytes) // -> { xml: string|null, filename: string|null, pdfA3Detected: boolean, error?: string }
export function parseInvoiceXml(xmlText)   // -> normalized InvoiceModel { syntax: 'CII'|'UBL', profile, id, typeCode, issueDate, dueDate, currency, buyerReference, leitwegId, seller, buyer, payment, lines[], totals, rawXml }
export function validateEn16931(invoice, options = {}) // -> { valid: boolean, status: 'PASS'|'WARN'|'FAIL', profile, syntax, errors: Finding[], warnings: Finding[], checkedRules: number, summary }
export function inspectInput(input, fileName = '') // accepts string XML or Uint8Array/ArrayBuffer PDF -> { sourceType, extractedFileName, invoice, validation }

// 2. Auto-Repair & Generate Compliant Outputs
export function autoRepairInvoice(invoice) // -> { repaired: InvoiceModel, fixes: string[] }
export function generateCiiXml(invoice, options = {}) // options.profile: 'EN16931' | 'XRECHNUNG' | 'BASIC' -> XML string
export function generateUblXml(invoice, options = {}) // PEPPOL BIS Billing 3.0 UBL 2.1 XML string
export function generateFacturXPdfA3(invoice, options = {}) // -> { pdfBytes: Uint8Array, xml: string, fileName: string } (real visual PDF + embedded factur-x.xml /AF /EmbeddedFile + XMP PDF/A-3 metadata!)

// 3. Batch CSV / Stripe / Shopify Converter & Dry-Run Preview
export function parseOrdersCsv(csvText, options = {}) // -> { invoices: InvoiceModel[], warnings: string[], preset: 'generic'|'stripe'|'shopify' }
export function formatValidationMarkdown(report) // -> string

// 4. Built-in Sample Fixtures for 5-Second Browser Aha Moment
export const SAMPLES // { brokenXrechnungXml, validFacturXCiiXml, validPeppolUblXml, stripeOrdersCsv }
```

## Exact DOM Contract for `landing/index.html` (owned by `aws-quick` UI + wired by `landing/workbench.js`)
The landing page (`landing/index.html`) loads `<script type="module" src="./workbench.js"></script>` and provides these exact element IDs:
- **Drop/Upload & Sample Bar**:
  - `#flDropZone` (drag & drop container for `.pdf`, `.xml`, `.csv`)
  - `#flFileInput` (`<input type="file" accept=".pdf,.xml,.csv,.txt">`)
  - `#flSampleBroken` (button: Load Broken XRechnung — triggers `BR-CO-15` math error + missing `Leitweg-ID` + bad IBAN)
  - `#flSampleFacturX` (button: Load Valid Factur-X / ZUGFeRD CII)
  - `#flSampleUbl` (button: Load Valid PEPPOL UBL 2.1)
  - `#flSampleCsv` (button: Load Stripe/Shopify CSV Batch)
- **3-Step Mode Tabs**:
  - `.fl-tab[data-mode="validate"]` (Step 1: Validate & Inspect — 5-sec free hook)
  - `.fl-tab[data-mode="generate"]` (Step 2: Generate & Auto-Fix — CII / XRechnung / UBL / Real PDF/A-3)
  - `.fl-tab[data-mode="batch"]` (Step 3: Batch CSV -> E-Invoices Dry-Run Preview)
- **Workspace Controls & Output Containers**:
  - `#flInputText` (`<textarea>` for raw XML / CSV input)
  - `#flStatusBanner` (live status text: e.g. `Validated locally in 4 ms · 0 bytes uploaded`)
  - `#flKpiStatus`, `#flKpiErrors`, `#flKpiWarnings`, `#flKpiTotal` (KPI readout spans)
  - `#flFindingsList` (container for color-coded EN 16931 rule findings with `BR-CO-15` / `BR-DE-15` badges)
  - `#flSummaryView` (container for parsed Seller/Buyer/Lines/Totals preview table)
  - `#flOutputCode` (`<pre><code>` for generated XML / Dry-Run report / Markdown)
  - `#flBtnAutoFix` (button: 1-Click Auto-Fix EN 16931 Errors)
  - `#flBtnGenFacturX` (button: Download Hybrid Factur-X PDF/A-3)
  - `#flBtnGenXRechnung` (button: Download German XRechnung 3.0 XML)
  - `#flBtnGenUbl` (button: Download PEPPOL UBL 2.1 XML)
  - `#flBtnCopyReport` (button: Copy Validation Report / Output)
- **Required Legal & Navigation Links**:
  - `./privacy.html`, `./terms.html`, `./sitemap.xml`, `./tools/*.html` (12 compliance tool pages)
  - GitHub repo: `https://github.com/3444170875qqcom-blip/factur-lens`
  - Pro Buy CTA anchor `#proBuyBtn` (placeholder `mailto:3444170875@qq.com?subject=FacturLens%20Pro%20Lifetime%20(%2429)` until wired to Dodo Live Product)
