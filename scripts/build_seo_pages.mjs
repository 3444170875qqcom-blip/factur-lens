import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const TOOLS_DIR = path.join(ROOT, "landing", "tools");
const BASE_URL = "https://3444170875qqcom-blip.github.io/factur-lens";

fs.mkdirSync(TOOLS_DIR, { recursive: true });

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

function buildToolHtml(p) {
  const rulesRows = p.rules
    .map(([code, text]) => `<tr><td><code>${escapeHtml(code)}</code></td><td>${escapeHtml(text)}</td></tr>`)
    .join("\n          ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(p.title)} — FacturLens</title>
  <meta name="description" content="${escapeHtml(p.desc)}" />
  <style>
    :root { --paper:#f7f5f0; --card:#fff; --ink:#12151a; --dim:#4c535f; --line:#d8d3c8; --dark:#111418; --dark2:#181d24; --dline:#2a313c; --accent:#1d4ed8; --gold:#8c5e1a; --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--paper); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; line-height:1.55; }
    .wrap { max-width:980px; margin:0 auto; padding:0 20px; }
    header { border-bottom:1px solid var(--line); background:var(--paper); padding:14px 0; }
    .nav { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; font-size:13.5px; }
    .nav a { color:var(--ink); text-decoration:none; font-weight:600; }
    .kicker { font-family:var(--mono); font-size:11.5px; text-transform:uppercase; color:var(--gold); margin:28px 0 8px; }
    h1 { font-family:Georgia,serif; font-size:clamp(26px,3.6vw,36px); margin:0 0 10px; line-height:1.18; }
    .sub { color:var(--dim); font-size:15.5px; margin:0 0 22px; }
    .wb { background:var(--dark); color:#e6ebf2; border:1px solid #232933; border-radius:4px; padding:18px; margin-bottom:28px; }
    .bar { display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-bottom:12px; }
    button { appearance:none; border:1px solid #354050; background:#1b222c; color:#e2e8f0; font-family:var(--mono); font-size:12px; padding:8px 12px; border-radius:3px; cursor:pointer; }
    button.primary { background:var(--accent); border-color:var(--accent); color:#fff; font-weight:600; }
    textarea { width:100%; min-height:190px; background:#0c0f13; color:#dce4ee; border:1px solid var(--dline); border-radius:3px; padding:10px; font-family:var(--mono); font-size:12px; }
    pre { background:#0c0f13; border:1px solid var(--dline); border-radius:3px; padding:12px; max-height:320px; overflow:auto; font-family:var(--mono); font-size:12px; color:#cbd5e1; white-space:pre-wrap; word-break:break-word; }
    .status { font-family:var(--mono); font-size:12px; color:#6ee7b7; margin:10px 0; }
    .card { background:var(--card); border:1px solid var(--line); border-radius:4px; padding:20px; margin-bottom:24px; }
    table { width:100%; border-collapse:collapse; font-size:13.5px; }
    th, td { text-align:left; padding:8px 10px; border-bottom:1px solid var(--line); }
    th { font-family:var(--mono); font-size:11.5px; text-transform:uppercase; color:var(--dim); }
    footer { border-top:1px solid var(--line); padding:22px 0 34px; font-size:13px; color:var(--dim); display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; }
    footer a { color:var(--accent); text-decoration:none; }
  </style>
</head>
<body>
  <header>
    <div class="wrap nav">
      <a href="../index.html">&larr; FacturLens Full Workbench</a>
      <span>0 Bytes Uploaded · Local EN 16931 Engine</span>
    </div>
  </header>
  <main class="wrap">
    <div class="kicker">${escapeHtml(p.badge)}</div>
    <h1>${escapeHtml(p.title)}</h1>
    <p class="sub">${escapeHtml(p.desc)}</p>

    <section class="wb">
      <div class="bar">
        <button id="runBtn" class="primary" type="button">${escapeHtml(p.cta)}</button>
        <button id="sampleBtn" type="button">Load Built-In Sample</button>
        <input id="fileIn" type="file" accept=".pdf,.xml,.csv,.txt" style="color:#cbd5e1;font-size:12px;" />
        <button id="copyBtn" type="button">Copy Output</button>
      </div>
      <textarea id="inBox" spellcheck="false"></textarea>
      <div id="status" class="status">Ready · 100% local in-browser execution</div>
      <pre id="outBox">Click "${escapeHtml(p.cta)}" or drop a local .pdf / .xml / .csv file above.</pre>
    </section>

    <section class="card">
      <h2 style="font-family:Georgia,serif;margin:0 0 12px;font-size:20px;">Enforced Compliance Checks</h2>
      <table>
        <thead><tr><th>Rule / Standard</th><th>What FacturLens Verifies Locally</th></tr></thead>
        <tbody>
          ${rulesRows}
        </tbody>
      </table>
    </section>

    <footer>
      <div>FacturLens v0.5.0 · Zero-Upload EU E-Invoice Toolkit</div>
      <div>
        <a href="../index.html">Home</a> ·
        <a href="../privacy.html">Privacy</a> ·
        <a href="../terms.html">Terms &amp; 14-Day Refund</a> ·
        <a href="https://github.com/3444170875qqcom-blip/factur-lens" target="_blank" rel="noopener">GitHub</a>
      </div>
    </footer>
  </main>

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
          outBox.textContent = formatValidationMarkdown(res.validation) + "\\n--- Extracted XML ---\\n" + (res.invoice?.rawXml || "");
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

const sitemapUrls = [
  `${BASE_URL}/`,
  `${BASE_URL}/privacy.html`,
  `${BASE_URL}/terms.html`,
  ...PAGES.map((p) => `${BASE_URL}/tools/${p.slug}`)
];

const sitemapXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapUrls.map((u) => `  <url><loc>${u}</loc></url>`),
  "</urlset>",
  ""
].join("\n");

fs.writeFileSync(path.join(ROOT, "landing", "sitemap.xml"), sitemapXml, "utf8");
console.log(`Generated ${PAGES.length} pSEO tool pages + sitemap.xml (${sitemapUrls.length} URLs).`);
