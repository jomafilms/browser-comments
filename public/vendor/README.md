# Vendored third-party scripts

## html2canvas-pro.min.js
- Version: 2.6.4 (pinned — must match `H2C_CDN_URL` + `H2C_CDN_SRI` in `widget-src/capture.js`)
- Source: npm `html2canvas-pro@2.6.4` → `dist/html2canvas-pro.min.js` (MIT)
- SHA-256: `496eb74a3fc6f60349e733cc66ad369c4817e1a4d6fa65778f82bdfa10393cc1`
- Why vendored: the widget loads it from same origin instead of jsdelivr —
  removes a third-party supply-chain dependency and an ad-blocker failure mode.
  The CDN URL stays in widget.js only as a fallback for older self-hosted
  instances that updated widget.js without adding this directory.

To update: bump the version in both places, re-download from the npm tarball
(`registry.npmjs.org`), and record the new SHA-256 here.

Why 2.x: 1.6.4 (and everything ≤2.3.x) mis-draws `box-shadow` when the page
is scrolled — the shadowed box fills with the shadow colour, so white cards
come out gray in any screenshot taken below the top. Fixed from 2.4.4.
