# Where the AI was wrong (running log)

Kept while building, so the README can point to real examples rather than reconstructed ones.

## 1. Outdated PGlite pgvector import

- **What the AI wrote:** `import { vector } from '@electric-sql/pglite/vector'` and `new PGlite(dataDir, { extensions: { vector } })`.
- **Why it was wrong:** that import path is from older PGlite releases. In PGlite 0.6 pgvector ships as a separate package, `@electric-sql/pglite-pgvector`, and the options-object constructor is the documented form.
- **How it was caught:** the first smoke test failed with `ERR_PACKAGE_PATH_NOT_EXPORTED`, then with `extension "vector" is not available`. Reading the installed package's `exports` map and README showed the new package and constructor.
- **Lesson:** check the installed version's `package.json` exports instead of trusting the model's memory of an API.
