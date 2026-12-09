import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const TOOLS_DIR = path.join(ROOT, "landing", "tools");
const GUIDES_DIR = path.join(ROOT, "landing", "guides");
const BASE_URL = "https://3444170875qqcom-blip.github.io/factur-lens";

fs.mkdirSync(TOOLS_DIR, { recursive: true });
fs.mkdirSync(GUIDES_DIR, { recursive: true });

const PAGES = [
  {
    slug: "xrechnung-validator.html",
    badge: "Germany · XRechnung 3.0 · EN 16931",
    title: "Free Offline German XRechnung 3.0 Validator",
    desc: "Validate German XRechnung 3.0 CII and UBL XML invoices locally in your browser — checks BR-DE-15 Leitweg-ID, BR-CO-15 tax math, SEPA IBAN Mod-97, and seller contact with zero upload.",
    mode: "validate-de",
    sampleKey: "brokenXrechnungXml",
    cta: "Validate XRechnung Offline",
    rules: [
      ["BR-DE-15", "BuyerReference (BT-10) / Leitweg-ID is mandatory for German XRechnung"],
      ["BR-DE-01 / 02", "Seller contact email/phone and SEPA payment means (IBAN) required"],
      ["BR-CO-15", "GrandTotalAmount (BT-112) must equal TaxBasisTotal (BT-109) + TaxTotal (BT-110)"],
      ["IBAN-MOD97", "ISO 13616 Mod-97 check digits must be mathematically valid"]
    ]
  },
  {
    slug: "factur-x-validator.html",
    badge: "France · Factur-X 1.0 · PDF/A-3",
    title: "Offline Factur-X PDF/A-3 & CII XML Validator",
    desc: "Drop any French Factur-X hybrid PDF/A-3 or UN/CEFACT CII XML file to extract embedded factur-x.xml locally and validate EN 16931 rules with 0 bytes uploaded.",
    mode: "validate",
    sampleKey: "validFacturXCiiXml",
    cta: "Validate Factur-X Locally",
    rules: [
      ["PDF/A-3 /AF", "Hybrid PDF must embed factur-x.xml under /EmbeddedFiles & /AF"],
      ["BT-24", "Guideline ID must declare a valid EN 16931 / Factur-X URN"],
      ["VAT-FORMAT", "French VAT (FR + 2 chars + 9 digits) and 14-digit SIRET Luhn check"],
      ["BR-CO-10/15", "Exact cent-precision line sum and VAT grand total verification"]
    ]
  },
  {
    slug: "zugferd-generator.html",
    badge: "Germany · ZUGFeRD 2.3 · Hybrid PDF/A-3b",
    title: "Zero-Upload ZUGFeRD 2.3 Hybrid PDF/A-3 Generator",
    desc: "Generate a real, viewable ZUGFeRD 2.3 / Factur-X PDF/A-3b invoice with embedded EN 16931 XML and XMP metadata directly in your browser without uploading client data.",
    mode: "generate-pdf",
    sampleKey: "validFacturXCiiXml",
    cta: "Generate & Download ZUGFeRD PDF/A-3",
    rules: [
      ["ISO 19005-3", "Emits real PDF/A-3b container with pdfaid:part=3 XMP packet"],
      ["Embedded XML", "Attaches EN 16931 compliant factur-x.xml as /Subtype /text#2Fxml"],
      ["Round-Trip", "Generated PDF re-extracts and passes 100% EN 16931 validation"],
      ["Zero Upload", "Binary PDF bytes are synthesized entirely in browser RAM"]
    ]
  },
  {
    slug: "peppol-ubl-validator.html",
    badge: "EU · PEPPOL BIS Billing 3.0 · UBL 2.1",
    title: "Offline PEPPOL BIS Billing 3.0 UBL 2.1 Validator",
    desc: "Validate OASIS UBL 2.1 XML invoices against EN 16931 business rules, tax breakdown math, and IBAN/VAT checks 100% client-side.",
    mode: "validate",
    sampleKey: "validPeppolUblXml",
    cta: "Validate PEPPOL UBL 2.1",
    rules: [
      ["UBL 2.1", "Supports cbc:/cac: Invoice & CreditNote namespaces cleanly"],
      ["BR-04 / BT-3", "Validates UNTDID 1001 document type code (380, 381, 384, 389)"],
      ["BR-S-08", "Verifies VAT category tax equals round2(TaxableAmount * Rate / 100)"],
      ["BR-16", "Requires at least one valid invoice line with unit price and quantity"]
    ]
  },
  {
    slug: "en16931-br-co-15-checker.html",
    badge: "EN 16931 · Math & Rounding Diagnostics",
    title: "EN 16931 BR-CO-15 & BR-CO-10 Tax Math Checker",
    desc: "Debug KoSIT and PEPPOL BR-CO-15 rounding errors between BT-109, BT-110, and BT-112 and auto-repair totals with cent-exact integer arithmetic.",
    mode: "repair",
    sampleKey: "brokenXrechnungXml",
    cta: "Check & Auto-Repair BR-CO-15",
    rules: [
      ["BR-CO-10", "Sum of invoice line net amounts must equal LineTotalAmount (BT-106)"],
      ["BR-CO-13", "TaxBasisTotal (BT-109) = LineTotal - Allowances + Charges"],
      ["BR-CO-15", "GrandTotal (BT-112) = TaxBasisTotal (BT-109) + TaxTotal (BT-110)"],
      ["BR-CO-16", "DuePayable (BT-115) = GrandTotal (BT-112) - PrepaidAmount (BT-113)"]
    ]
  },
  {
    slug: "leitweg-id-validator.html",
    badge: "Germany · B2G Public Sector Routing",
    title: "German Leitweg-ID & BT-10 / BT-133 Offline Checker",
    desc: "Validate German public administration Leitweg-ID format and check proper XML placement in XRechnung CII and UBL invoices locally.",
    mode: "validate-de",
    sampleKey: "brokenXrechnungXml",
    cta: "Check Leitweg-ID Compliance",
    rules: [
      ["BR-DE-15", "BuyerReference (BT-10) is mandatory on all German XRechnung submissions"],
      ["Format", "Coarse routing (2–12 digits) - fine routing (0–30 alnum) - 2 check digits"],
      ["CII Node", "Maps to ram:BuyerReference (BT-10) and/or SpecifiedTradeAccountingAccount"],
      ["UBL Node", "Maps cleanly to cbc:BuyerReference in OASIS UBL 2.1"]
    ]
  },
  {
    slug: "iban-vat-invoice-checker.html",
    badge: "ISO 13616 · EU VAT & SIRET",
    title: "Offline Invoice IBAN Mod-97 & EU VAT ID Checker",
    desc: "Run instant ISO 13616 Mod-97 IBAN checksums, EU member-state VAT format checks (DE/FR/NL/BE/IT/ES/AT/PL), and French SIRET Luhn validation on invoices offline.",
    mode: "validate",
    sampleKey: "brokenXrechnungXml",
    cta: "Check IBAN & VAT Checksums",
    rules: [
      ["IBAN-MOD97", "Rearranges country + check digits and validates mod 97 === 1"],
      ["DE / FR VAT", "DE + 9 digits; FR + 2 alnum + 9 digits; full EU-27 regex checks"],
      ["SIRET Luhn", "14-digit French establishment ID validated via Luhn algorithm"],
      ["Zero Leakage", "Never transmits client IBANs or tax IDs to external APIs"]
    ]
  },
  {
    slug: "pdfa3-xml-extractor.html",
    badge: "PDF/A-3 · Binary Forensics",
    title: "Extract Embedded factur-x.xml from PDF/A-3 Offline",
    desc: "Drop any Factur-X or ZUGFeRD hybrid PDF file to inspect its PDF/A-3 XMP metadata and extract the raw embedded XML stream directly in your browser.",
    mode: "extract-pdf",
    sampleKey: "validFacturXCiiXml",
    cta: "Build Demo PDF/A-3 & Extract XML",
    rules: [
      ["/EmbeddedFile", "Scans PDF objects for factur-x.xml / zugferd-invoice.xml streams"],
      ["/FlateDecode", "Decompresses compressed XML streams cleanly without server upload"],
      ["XMP Check", "Verifies PDF/A-3 conformance metadata (pdfaid:part=3)"],
      ["Instant Audit", "Immediately runs full EN 16931 validation on extracted XML"]
    ]
  },
  {
    slug: "stripe-to-facturx.html",
    badge: "SaaS Billing · Stripe EU Compliance",
    title: "Convert Stripe EU Invoice CSV to Factur-X / UBL Offline",
    desc: "Turn Stripe CSV invoice exports into EN 16931 compliant Factur-X CII, German XRechnung, or PEPPOL UBL 2.1 e-invoices locally with dry-run math verification.",
    mode: "batch-csv",
    sampleKey: "stripeOrdersCsv",
    cta: "Run Stripe CSV Dry-Run",
    rules: [
      ["Auto-Detect", "Recognizes Stripe invoice export columns and groups multi-line orders"],
      ["Dry-Run", "Audits every generated invoice against EN 16931 before export"],
      ["Zero Cloud", "Customer billing CSV never leaves your workstation"],
      ["Multi-Syntax", "Export CII XML, UBL 2.1 XML, or hybrid Factur-X PDF/A-3"]
    ]
  },
  {
    slug: "shopify-to-zugferd.html",
    badge: "E-Commerce · Shopify EU B2B",
    title: "Convert Shopify EU Orders CSV to ZUGFeRD / XRechnung",
    desc: "Transform Shopify B2B order exports into German ZUGFeRD 2.3 and XRechnung 3.0 compliant e-invoices with automated VAT math reconciliation — 100% locally.",
    mode: "batch-csv",
    sampleKey: "stripeOrdersCsv",
    cta: "Preview Shopify CSV Batch",
    rules: [
      ["Multi-Line", "Merges duplicate order rows into a single multi-line EN 16931 invoice"],
      ["VAT Exact", "Computes exact document-level tax breakdown avoiding BR-CO-15 errors"],
      ["Local Only", "No OAuth lock-in or per-order SaaS fees"],
      ["Ready XML", "Exports KoSIT-friendly CII and PEPPOL UBL 2.1"]
    ]
  },
  {
    slug: "cii-to-ubl-converter.html",
    badge: "EN 16931 · Syntax Bridge",
    title: "Offline UN/CEFACT CII to PEPPOL UBL 2.1 Converter",
    desc: "Convert Factur-X / ZUGFeRD CII XML into OASIS PEPPOL UBL 2.1 XML (or convert UBL back to CII) 100% locally while verifying full EN 16931 math parity.",
    mode: "convert",
    sampleKey: "validFacturXCiiXml",
    cta: "Convert CII <-> UBL Locally",
    rules: [
      ["Bidirectional", "Auto-detects CII -> emits UBL 2.1; detects UBL -> emits CII"],
      ["Lossless BT", "Preserves BT-1..BT-152, Seller/Buyer VAT, IBAN, and tax breakdown"],
      ["Validated", "Re-validates the converted XML automatically before download"],
      ["Zero Deps", "Pure ES Modules, works even offline via file:// or GitHub Pages"]
    ]
  },
  {
    slug: "csv-to-einvoice-batch.html",
    badge: "Bulk Operations · Dry-Run Preview",
    title: "Bulk CSV to Compliant EU E-Invoices Batch Previewer",
    desc: "Import multi-order CSV files, preview exact EN 16931 totals and rule diagnostics per invoice, and export validated XML/PDF outputs locally.",
    mode: "batch-csv",
    sampleKey: "stripeOrdersCsv",
    cta: "Run Batch CSV Compliance Dry-Run",
    rules: [
      ["Grouping", "Groups line items by invoice/order ID automatically"],
      ["Validation", "Runs full EN 16931 + IBAN + VAT audit on every generated invoice"],
      ["Preview First", "Inspect every total and warning before generating final artifacts"],
      ["CLI + Worker", "Same batch engine powers facturlens CLI and Cloudflare Worker API"]
    ]
  }
];

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const MODE_LABEL = {
  "validate": "Validate · EN 16931",
  "validate-de": "Validate · strict German rules",
  "repair": "Check & auto-repair",
  "generate-pdf": "Generate PDF/A-3b",
  "extract-pdf": "Extract embedded XML",
  "convert": "Convert CII ↔ UBL",
  "batch-csv": "Batch CSV dry-run"
};

// Shared visual theme lives in landing/assets/facturlens.css (one stylesheet for every page).
// Element ids (runBtn, sampleBtn, fileIn, copyBtn, inBox, status, outBox) are part of the
// engine contract below — do not rename them.
function buildToolHtml(p) {
  const rulesRows = p.rules
    .map(([code, text]) => `<tr><th scope="row"><code>${escapeHtml(code)}</code></th><td>${escapeHtml(text)}</td></tr>`)
    .join("\n          ");
  const related = PAGES.filter((o) => o.slug !== p.slug)
    .map((o) => `<a class="tool-card" href="./${o.slug}"><div class="tool-tag">${escapeHtml(o.badge)}</div><div class="tool-title">${escapeHtml(o.title)}</div></a>`)
    .join("\n          ");
  const modeLabel = MODE_LABEL[p.mode] || p.mode;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(p.title)} — FacturLens</title>
  <meta name="description" content="${escapeHtml(p.desc)}" />
  <meta name="theme-color" content="#f5f3ee" />
  <link rel="stylesheet" href="../assets/facturlens.css" />
</head>
<body>
  <header>
    <div class="wrap nav">
      <a class="brand" href="../index.html"><span class="brand-mark" aria-hidden="true"></span>FacturLens <span class="brand-ver">v0.5</span></a>
      <nav class="nav-links" aria-label="Primary">
        <a class="keep" href="../index.html#workbench">Full workbench</a>
        <a href="../index.html#tools">All 12 tools</a>
        <a href="../index.html#api">Worker API &amp; MCP</a>
        <a class="nav-cta" href="../index.html#pricing">Pro · $29 lifetime</a>
      </nav>
    </div>
  </header>

  <main>
    <section class="page-hero">
      <div class="wrap">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="../index.html">FacturLens</a><span aria-hidden="true">/</span><a href="../index.html#tools">Tools</a><span aria-hidden="true">/</span><span aria-current="page">${escapeHtml(p.title)}</span></nav>
        <div class="kicker" data-enter style="--d:0"><span class="live-dot" aria-hidden="true"></span>${escapeHtml(p.badge)}</div>
        <h1 data-enter style="--d:1">${escapeHtml(p.title)}</h1>
        <p class="sub" data-enter style="--d:2">${escapeHtml(p.desc)}</p>
        <ul class="trust" data-enter style="--d:3"><li><b>0 B</b> uploaded</li><li>Runs entirely in this browser tab</li><li>No login · MIT open source</li></ul>

        <section class="wb" aria-label="Offline workbench" data-enter style="--d:4">
          <div class="wb-top">
            <div class="wb-id">
              <div class="wb-title">Offline EN 16931 Engine</div>
              <span class="chip ok"><span class="live-dot" aria-hidden="true"></span>Local · 0 B uploaded</span>
            </div>
            <span class="wb-mode">Mode · ${escapeHtml(modeLabel)}</span>
          </div>
          <div class="wb-body">
            <div class="drop-bar" data-drop>
              <div class="drop-ico" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 17v-6"/><path d="M9.5 13.5 12 11l2.5 2.5"/></svg>
              </div>
              <div class="drop-copy">
                <strong>Drop a .pdf, .xml or .csv invoice file</strong>
                <span class="muted">Parsed locally in memory — or</span>
                <label class="file-pick">choose a file<input id="fileIn" type="file" accept=".pdf,.xml,.csv,.txt" /></label>
              </div>
              <div class="bar">
                <button id="sampleBtn" class="btn-sm" type="button">Load Built-In Sample</button>
              </div>
            </div>

            <div class="panel-lbl"><span>Input XML / CSV</span><span class="ok-note">100% client-side · deterministic</span></div>
            <textarea id="inBox" spellcheck="false" aria-label="Invoice input"></textarea>

            <div class="action-bar compact">
              <button id="runBtn" class="btn-sm gold lg" type="button">${escapeHtml(p.cta)}</button>
              <span class="spacer" aria-hidden="true"></span>
              <button id="copyBtn" class="btn-sm" type="button">Copy Output</button>
            </div>

            <div id="status" class="status-line" role="status" aria-live="polite">Ready · 100% local in-browser execution</div>
            <div class="panel-lbl"><span>Output</span></div>
            <pre id="outBox" class="code-out">Click "${escapeHtml(p.cta)}" or drop a local .pdf / .xml / .csv file above.</pre>
          </div>
          <div class="wb-foot">
            <span>Engine <b>EN 16931 · XRechnung 3.0 · PEPPOL UBL 2.1 · PDF/A-3b</b></span>
            <span>Network calls during processing <b>0</b></span>
          </div>
        </section>
      </div>
    </section>

    <section class="band" aria-labelledby="rulesHeading">
      <div class="wrap">
        <div class="sec-head">
          <div class="sec-no">§ 01</div>
          <div>
            <h2 id="rulesHeading">Enforced Compliance Checks</h2>
            <p class="sec-sub">Deterministic rules this tool verifies locally, before anything is exported.</p>
          </div>
        </div>
        <div class="rules">
          <table>
            <thead><tr><th scope="col">Rule / Standard</th><th scope="col">What FacturLens Verifies Locally</th></tr></thead>
            <tbody>
          ${rulesRows}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="band" aria-labelledby="moreTools">
      <div class="wrap">
        <div class="sec-head">
          <div class="sec-no">§ 02</div>
          <div>
            <h2 id="moreTools">More zero-upload EU e-invoice tools</h2>
            <p class="sec-sub">Every tool runs the same zero-dependency EN 16931 engine in your browser tab.</p>
          </div>
        </div>
        <div class="tools-grid related">
          ${related}
        </div>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <div class="pro-strip">
          <div>
            <div class="k">FacturLens Pro · Lifetime License</div>
            <h2>Need a paid license for procurement?</h2>
            <p>Pro gives your finance team a paid commercial license, a VAT invoice and direct maintainer support. Same open-source engine, $29 once, 14-day refund.</p>
          </div>
          <a class="btn btn-gold" href="../index.html#pricing">See Pro · $29 lifetime <span class="arr" aria-hidden="true">→</span></a>
        </div>
      </div>
    </section>
  </main>

  <footer>
    <div class="wrap foot-row">
      <div>FacturLens v0.5.0 · Zero-Upload EU E-Invoice Toolkit</div>
      <div>
        <a href="../index.html">Home</a> ·
        <a href="../privacy.html">Privacy</a> ·
        <a href="../terms.html">Terms &amp; 14-Day Refund</a> ·
        <a href="https://github.com/3444170875qqcom-blip/factur-lens" target="_blank" rel="noopener">GitHub</a>
      </div>
    </div>
  </footer>

  <!-- Presentation-only enhancements: header shadow, drag & drop, status colour. Never changes engine logic. -->
  <script>
  (function () {
    var d = document;
    var header = d.querySelector('header');
    function onScroll() { if (header) header.classList.toggle('scrolled', window.scrollY > 8); }
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

    var status = d.getElementById('status');
    var out = d.getElementById('outBox');
    var picker = d.getElementById('fileIn');
    var zone = d.querySelector('[data-drop]');

    function grade() {
      var s = status.textContent || '';
      var o = (out && out.textContent) || '';
      var st = '';
      if (s.indexOf('Error') === 0) st = 'FAIL';
      else if (s.indexOf('Completed') === 0 || s.indexOf('Processed') === 0) {
        if (o.indexOf('## Errors') > -1 || o.indexOf('FAIL') > -1) st = 'FAIL';
        else if (o.indexOf('## Warnings') > -1 || o.indexOf('WARN') > -1) st = 'WARN';
        else st = 'PASS';
      }
      status.setAttribute('data-status', st);
    }
    if (status && 'MutationObserver' in window) {
      new MutationObserver(grade).observe(status, { childList: true, characterData: true, subtree: true });
    }

    if (zone && picker) {
      zone.addEventListener('dragover', function (e) { e.preventDefault(); zone.classList.add('dragover'); });
      zone.addEventListener('dragleave', function (e) { if (!zone.contains(e.relatedTarget)) zone.classList.remove('dragover'); });
      zone.addEventListener('drop', function (e) {
        e.preventDefault();
        zone.classList.remove('dragover');
        var files = e.dataTransfer && e.dataTransfer.files;
        if (!files || !files.length) return;
        try {
          picker.files = files;
          picker.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (err) {
          if (status) status.textContent = 'Error: this browser blocked the drop. Use "choose a file" instead.';
        }
      });
      zone.addEventListener('click', function (e) {
        if (e.target.closest('button, label, input, a')) return;
        picker.click();
      });
    }
  })();
  </script>

  <script type="module">
    import {
      inspectInput, parseInvoiceXml, validateEn16931, autoRepairInvoice,
      generateCiiXml, generateUblXml, generateFacturXPdfA3, extractXmlFromPdfA3,
      parseOrdersCsv, formatValidationMarkdown, SAMPLES
    } from "../engine/facturlens.js";

    const MODE = ${JSON.stringify(p.mode)};
    const SAMPLE_KEY = ${JSON.stringify(p.sampleKey)};
    const inBox = document.getElementById("inBox");
    const outBox = document.getElementById("outBox");
    const status = document.getElementById("status");
    const fileIn = document.getElementById("fileIn");

    function loadSample() {
      inBox.value = SAMPLES[SAMPLE_KEY] || SAMPLES.brokenXrechnungXml;
    }

    function runAction(binaryBytes = null, fileName = "") {
      const t0 = performance.now();
      try {
        if (binaryBytes) {
          const res = inspectInput(binaryBytes, fileName);
          const rep = MODE === "validate-de"
            ? validateEn16931(res.invoice, { strictGerman: true })
            : res.validation;
          outBox.textContent = formatValidationMarkdown(rep) + "\\n--- Extracted XML ---\\n" + (res.invoice?.rawXml || "");
          status.textContent = \`Processed \${fileName} locally in \${(performance.now() - t0).toFixed(1)} ms · 0 bytes uploaded\`;
          return;
        }
        const raw = inBox.value.trim();
        if (!raw) return;

        if (MODE === "validate" || MODE === "validate-de") {
          const inv = parseInvoiceXml(raw);
          const rep = validateEn16931(inv, { strictGerman: MODE === "validate-de" });
          outBox.textContent = formatValidationMarkdown(rep);
        } else if (MODE === "repair") {
          const inv = parseInvoiceXml(raw);
          const { repaired, fixes } = autoRepairInvoice(inv);
          const rep = validateEn16931(repaired, { strictGerman: true });
          outBox.textContent = "Applied Fixes:\\n- " + (fixes.length ? fixes.join("\\n- ") : "None needed") + "\\n\\n" + formatValidationMarkdown(rep) + "\\n" + generateCiiXml(repaired, { profile: "XRECHNUNG" });
        } else if (MODE === "generate-pdf") {
          const inv = parseInvoiceXml(raw);
          const { repaired } = autoRepairInvoice(inv);
          const { pdfBytes, xml, fileName: outName } = generateFacturXPdfA3(repaired);
          const blob = new Blob([pdfBytes], { type: "application/pdf" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url; a.download = outName || "facturx-invoice.pdf"; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          outBox.textContent = \`Generated \${outName} (\${pdfBytes.length} bytes, PDF/A-3b with embedded factur-x.xml).\\n\\n\${xml}\`;
        } else if (MODE === "extract-pdf") {
          const inv = parseInvoiceXml(raw);
          const { pdfBytes } = generateFacturXPdfA3(inv);
          const ext = extractXmlFromPdfA3(pdfBytes);
          const rep = validateEn16931(parseInvoiceXml(ext.xml));
          outBox.textContent = \`Extracted \${ext.filename} (PDF/A-3 detected: \${ext.pdfA3Detected})\\n\\n\` + formatValidationMarkdown(rep) + "\\n" + ext.xml;
        } else if (MODE === "convert") {
          const inv = parseInvoiceXml(raw);
          const outXml = inv.syntax === "CII" ? generateUblXml(inv) : generateCiiXml(inv, { profile: "EN16931" });
          const rep = validateEn16931(parseInvoiceXml(outXml));
          outBox.textContent = \`Converted \${inv.syntax} -> \${inv.syntax === "CII" ? "UBL 2.1" : "CII"} (Status: \${rep.status})\\n\\n\` + outXml;
        } else if (MODE === "batch-csv") {
          const batch = parseOrdersCsv(raw);
          const lines = [\`Detected CSV preset: \${batch.preset} · Invoices: \${batch.invoices.length}\`, ""];
          for (const inv of batch.invoices) {
            const rep = validateEn16931(inv);
            lines.push(\`- \${inv.id} | \${inv.buyer.name} | \${inv.totals.grandTotal.toFixed(2)} \${inv.currency} | \${rep.status} (\${rep.errors.length} errors, \${rep.warnings.length} warnings)\`);
          }
          if (batch.invoices[0]) {
            lines.push("", "--- Preview First Generated Factur-X CII XML ---", generateCiiXml(batch.invoices[0], { profile: "EN16931" }));
          }
          outBox.textContent = lines.join("\\n");
        }
        status.textContent = \`Completed locally in \${(performance.now() - t0).toFixed(1)} ms · 0 bytes uploaded\`;
      } catch (err) {
        status.textContent = "Error: " + err.message;
        outBox.textContent = String(err.stack || err.message);
      }
    }

    document.getElementById("sampleBtn").addEventListener("click", () => { loadSample(); runAction(); });
    document.getElementById("runBtn").addEventListener("click", () => runAction());
    document.getElementById("copyBtn").addEventListener("click", async () => {
      await navigator.clipboard.writeText(outBox.textContent).catch(() => {});
      status.textContent = "Copied output to clipboard.";
    });
    fileIn.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      if (f.name.toLowerCase().endsWith(".pdf")) {
        runAction(new Uint8Array(await f.arrayBuffer()), f.name);
      } else {
        inBox.value = await f.text();
        runAction();
      }
    });

    loadSample();
    runAction();
  </script>
</body>
</html>
`;
}

for (const page of PAGES) {
  fs.writeFileSync(path.join(TOOLS_DIR, page.slug), buildToolHtml(page), "utf8");
}

function parseFrontmatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) return { meta: {}, body: md };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^"(.*)"$/, "$1");
    meta[key] = val;
  }
  return { meta, body: m[2].trim() };
}

function renderInlineMarkdown(text) {
  const placeholders = [];
  let s = text.replace(/`([^`]+)`/g, (_, code) => {
    const token = `\x00CODE${placeholders.length}\x00`;
    placeholders.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });
  s = escapeHtml(s);
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, href) => {
    const ext = href.startsWith(BASE_URL) ? "" : ' target="_blank" rel="noopener"';
    return `<a href="${href}"${ext}>${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  return s.replace(/\x00CODE(\d+)\x00/g, (_, i) => placeholders[Number(i)]);
}

function markdownToHtml(md) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : "";
      out.push(`<pre><code${cls}>${escapeHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }

    const h3 = line.match(/^###\s+(.+)$/);
    if (h3) { out.push(`<h3>${renderInlineMarkdown(h3[1])}</h3>`); i++; continue; }
    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) { out.push(`<h2>${renderInlineMarkdown(h2[1])}</h2>`); i++; continue; }

    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const splitRow = r => r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
      const headers = splitRow(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        bodyRows.push(splitRow(lines[i]));
        i++;
      }
      out.push(
        `<table><thead><tr>${headers.map(h => `<th>${renderInlineMarkdown(h)}</th>`).join("")}</tr></thead><tbody>` +
        bodyRows.map(r => `<tr>${r.map(c => `<td>${renderInlineMarkdown(c)}</td>`).join("")}</tr>`).join("") +
        `</tbody></table>`
      );
      continue;
    }

    if (line.startsWith("> ")) {
      const q = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        q.push(lines[i].slice(2));
        i++;
      }
      out.push(`<blockquote><p>${renderInlineMarkdown(q.join(" "))}</p></blockquote>`);
      continue;
    }

    if (/^-\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^-\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^-\s+/, ""));
        i++;
      }
      out.push(`<ul>${items.map(it => `<li>${renderInlineMarkdown(it)}</li>`).join("")}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ""));
        i++;
      }
      out.push(`<ol>${items.map(it => `<li>${renderInlineMarkdown(it)}</li>`).join("")}</ol>`);
      continue;
    }

    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith("```") &&
      !lines[i].startsWith("## ") &&
      !lines[i].startsWith("### ") &&
      !lines[i].startsWith("> ") &&
      !/^-\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i].trim());
      i++;
    }
    out.push(`<p>${renderInlineMarkdown(para.join(" "))}</p>`);
  }

  return out.join("\n");
}

const GUIDES = [
  {
    src: path.join(ROOT, "launch", "posts", "01-xrechnung-br-co-15-br-de-15-debugging.md"),
    slug: "xrechnung-br-co-15-br-de-15-debugging.html",
    kicker: "Germany · XRechnung 3.0 · KoSIT Schematron",
    datePublished: "2026-12-08",
    relatedTools: ["xrechnung-validator.html", "en16931-br-co-15-checker.html", "leitweg-id-validator.html", "iban-vat-invoice-checker.html"],
  },
  {
    src: path.join(ROOT, "launch", "posts", "02-factur-x-pdfa3-parser-pitfalls.md"),
    slug: "factur-x-pdfa3-parser-pitfalls.html",
    kicker: "France · Factur-X · PDF/A-3b Forensics",
    datePublished: "2026-12-08",
    relatedTools: ["factur-x-validator.html", "pdfa3-xml-extractor.html", "zugferd-generator.html", "stripe-to-facturx.html"],
  },
];

function buildGuideHtml(guide) {
  const rawMd = fs.readFileSync(guide.src, "utf8");
  const { meta, body } = parseFrontmatter(rawMd);
  const title = meta.title || guide.slug;
  const desc = meta.description || "";
  const canonical = `${BASE_URL}/guides/${guide.slug}`;
  const articleHtml = markdownToHtml(body);
  const wordCount = body.split(/\s+/).filter(Boolean).length;
  const readMins = Math.max(3, Math.round(wordCount / 220));
  const relatedCards = guide.relatedTools
    .map(slug => PAGES.find(p => p.slug === slug))
    .filter(Boolean)
    .map(p => `
          <a class="tool-card" href="../tools/${p.slug}">
            <div class="tool-tag">${escapeHtml(p.badge)}</div>
            <div class="tool-title">${escapeHtml(p.title)}</div>
          </a>`).join("");
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: title,
    description: desc,
    datePublished: guide.datePublished,
    dateModified: "2026-12-09",
    author: { "@type": "Person", name: "Zhiqiang Li" },
    publisher: { "@type": "Organization", name: "FacturLens", url: `${BASE_URL}/` },
    mainEntityOfPage: canonical,
    keywords: meta.tags || "EN 16931, e-invoice",
  }).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — FacturLens Guide</title>
  <meta name="description" content="${escapeHtml(desc)}" />
  <link rel="canonical" href="${canonical}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(desc)}" />
  <meta property="og:url" content="${canonical}" />
  <meta name="theme-color" content="#f5f3ee" />
  <meta name="color-scheme" content="light" />
  <link rel="stylesheet" href="../assets/facturlens.css" />
  <script type="application/ld+json">${jsonLd}</script>
</head>
<body>
  <header>
    <div class="wrap nav">
      <a class="brand" href="../index.html"><span class="brand-mark" aria-hidden="true"></span>FacturLens <span class="brand-ver">v0.5</span></a>
      <nav class="nav-links" aria-label="Primary">
        <a class="keep" href="../index.html#workbench">Live Validator</a>
        <a href="../index.html#tools">12 EU Tools</a>
        <a href="../index.html#guides">Guides</a>
        <a class="nav-cta" href="../index.html#pricing">Pro · $29 lifetime</a>
      </nav>
    </div>
  </header>

  <main>
    <section class="page-hero">
      <div class="wrap">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="../index.html">FacturLens</a><span aria-hidden="true">/</span><a href="../index.html#guides">Guides</a><span aria-hidden="true">/</span><span aria-current="page">${escapeHtml(guide.slug.replace(/\.html$/, ""))}</span></nav>
        <div class="kicker"><span class="live-dot" aria-hidden="true"></span>${escapeHtml(guide.kicker)}</div>
        <h1>${escapeHtml(title)}</h1>
        <p class="meta"><span><strong>Published:</strong> ${guide.datePublished}</span><span><strong>Reading time:</strong> ~${readMins} min</span><span><strong>Verification:</strong> Tested against FacturLens CLI &amp; EN 16931 fixtures</span></p>
        <article class="legal guide-article">
${articleHtml}
        </article>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <div class="sec-head">
          <div class="sec-no">Tools</div>
          <div>
            <h2>Test These Rules Locally in Your Browser</h2>
            <p class="sec-sub">Zero bytes uploaded. Drop an XML, hybrid PDF/A-3, or CSV fixture directly into the matching tool.</p>
          </div>
        </div>
        <div class="tools-grid related">
${relatedCards}
        </div>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <div class="pro-strip">
          <div>
            <div class="k">FacturLens Pro · Commercial License &amp; Support</div>
            <h2>Deploying FacturLens across your finance or ERP team?</h2>
            <p>The entire engine is free under MIT. FacturLens Pro ($29 once) adds a paid commercial license for up to 3 workstations or deployments, a VAT invoice via Dodo Payments, and direct maintainer email support within 2 business days.</p>
          </div>
          <a class="btn btn-gold" href="https://checkout.dodopayments.com/buy/pdt_0Ntdf9NnhmBPGdAphvBwT?quantity=1" target="_blank" rel="noopener">Buy Pro · $29 lifetime <span class="arr" aria-hidden="true">→</span></a>
        </div>
      </div>
    </section>
  </main>

  <footer>
    <div class="wrap foot-row">
      <div>FacturLens v0.5.0 · Zero-Upload EU E-Invoice Toolkit</div>
      <div>
        <a href="../index.html">Home</a> ·
        <a href="../privacy.html">Privacy</a> ·
        <a href="../terms.html">Terms &amp; 14-Day Refund</a> ·
        <a href="https://github.com/3444170875qqcom-blip/factur-lens" target="_blank" rel="noopener">GitHub</a>
      </div>
    </div>
  </footer>
  <script>
  (function () {
    var h = document.querySelector('header');
    function s() { if (h) h.classList.toggle('scrolled', window.scrollY > 8); }
    window.addEventListener('scroll', s, { passive: true }); s();
  })();
  </script>
</body>
</html>
`;
}

for (const guide of GUIDES) {
  fs.writeFileSync(path.join(GUIDES_DIR, guide.slug), buildGuideHtml(guide), "utf8");
}

const sitemapUrls = [
  `${BASE_URL}/`,
  `${BASE_URL}/privacy.html`,
  `${BASE_URL}/terms.html`,
  ...PAGES.map((p) => `${BASE_URL}/tools/${p.slug}`),
  ...GUIDES.map((g) => `${BASE_URL}/guides/${g.slug}`),
];

const sitemapXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapUrls.map((u) => `  <url><loc>${u}</loc></url>`),
  "</urlset>",
  ""
].join("\n");

fs.writeFileSync(path.join(ROOT, "landing", "sitemap.xml"), sitemapXml, "utf8");
console.log(`Generated ${PAGES.length} pSEO tool pages + ${GUIDES.length} guides + sitemap.xml (${sitemapUrls.length} URLs).`);
