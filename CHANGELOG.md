# Changelog

## 2026-12-09

### Terms section 1 rewritten to match the Pro offer
- States that the software is MIT-licensed, free for commercial use, and that no feature is restricted to Pro.
- Pro defined as a perpetual paid commercial license (up to 3 workstations or deployments) with a VAT invoice via Dodo Payments and 12 months of maintainer email support (aims to reply within 2 business days). The license key unlocks nothing; optional seat registration sends only the key to Dodo Payments.
- Removed the claim that Pro grants rights to batch CSV templates, repair workflows and Worker deployment.
- Effective date updated to December 9, 2026.
- Pricing card, comparison table and `CONTRACT.md` aligned to "12 months" and "aims to reply".

### Pro offer rewritten to match what ships
- Pro no longer lists features that are free in the MIT core or not implemented. Removed: "unlimited batch CSV exports", "1-click auto-repair with audit trail", "commercial Worker REST API license" and "custom PDF branding templates" (no branding feature exists).
- Pro is now positioned as procurement assurance: paid commercial license for up to 3 workstations or deployments (as in the Terms), VAT invoice via Dodo Payments, direct maintainer email support, funding of rule updates, 14-day refund.
- The Community card and the plan comparison table now state that the whole engine is free under MIT.
- Tool-page Pro strip updated in `scripts/build_seo_pages.mjs`; all 12 tool pages regenerated.
- `CONTRACT.md` pricing line updated; it now notes that Pro gates no engine features.

### One shared stylesheet
- New `landing/assets/facturlens.css`, used by `index.html`, `tools/*.html`, `privacy.html` and `terms.html`. The homepage's inline `<style>` moved into it with every rule unchanged.

### Tool, privacy and terms pages redesigned
- Tool pages (template in `scripts/build_seo_pages.mjs`): shared header, breadcrumbs, dark workbench with a mode label, drag & drop onto the drop zone, status colour by result, rules ledger, links to the other 11 tools, Pro strip.
- Privacy and Terms: new layout; legal text unchanged.
- Unchanged: the 7 tool-page element ids, each page's engine script, `sitemap.xml`.

### Landing page redesigned
- Editorial fintech theme, two-column hero with a compliance ledger (0 bytes uploaded, EN 16931, Factur-X PDF/A-3b, XRechnung 3.0, UBL 2.1, ISO 13616), numbered 3-step workbench, pricing with a per-invoice cost slider and a line-by-line comparison. Zero external requests.
- Fixed CSS that did not match `workbench.js`: drop-zone highlight (`.dragover`), finding badge colours (`.badge.error` / `.badge.warning`, `.finding.pass`), and status banner colour by `data-status`.
- Unchanged: every existing DOM id, `workbench.js`, `landing/engine/`.
