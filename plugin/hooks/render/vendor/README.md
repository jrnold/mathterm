# fflate, bundled

The files here are fflate 0.8.3 (https://github.com/101arrowz/fflate), Copyright Arjun Barrett,
licensed under the MIT License (LICENSE here).

They are generated, not edited: `npm run build:vendor` bundles the part of it
mathterm uses (scripts/fflate-entry.ts: zlib compression for PNGs, and its reverse) with esbuild into ES modules, laid out as code and not minified.
mathterm's own code in scripts/fflate-entry.ts is MIT like the rest of mathterm.
