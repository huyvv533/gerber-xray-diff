# Security Policy

## Reporting a Vulnerability

If you discover a parser denial-of-service vector (e.g., catastrophic regex backtracking on malformed Gerber inputs) or SVG injection issue in `gerber-xray-diff`, please report it privately via GitHub Security Advisories on `https://github.com/huyvv533/gerber-xray-diff/security/advisories/new`.

`gerber-xray-diff` has **zero runtime dependencies** and performs all parsing and rendering locally in memory without network calls.
