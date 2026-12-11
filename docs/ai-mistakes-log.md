# Where the AI was wrong (running log)

Kept while building, so the README can point to real examples rather than reconstructed ones.

## 1. Outdated PGlite pgvector import

- **What the AI wrote:** `import { vector } from '@electric-sql/pglite/vector'` and `new PGlite(dataDir, { extensions: { vector } })`.
- **Why it was wrong:** that import path is from older PGlite releases. In PGlite 0.6 pgvector ships as a separate package, `@electric-sql/pglite-pgvector`, and the options-object constructor is the documented form.
- **How it was caught:** the first smoke test failed with `ERR_PACKAGE_PATH_NOT_EXPORTED`, then with `extension "vector" is not available`. Reading the installed package's `exports` map and README showed the new package and constructor.
- **Lesson:** check the installed version's `package.json` exports instead of trusting the model's memory of an API.

## 2. pdf.js API from an older major version

- **What the AI wrote:** `await pdf.destroy()` on the loaded document, and a `getDocument({ isEvalSupported: false })` option.
- **Why it was wrong:** in pdfjs-dist 6 cleanup is done on the loading task (`task.destroy()`), and `isEvalSupported` is no longer an option.
- **How it was caught:** the first run on the sample PDF crashed with `pdf.destroy is not a function`; `tsc --noEmit` then flagged the unknown option.
- **Lesson:** same as above. Run the code on a real file before building on it, and keep the type checker strict.

## 3. Demo-mode answers that looked right but were not

- **What the AI wrote:** an offline "extractive" answerer that scored sentences by how many question words they contained.
- **Why it was wrong:** asked "How much is the annual premium for the Basic plan?", it answered with the table's *header row* (which contains "annual premium") instead of the Basic row. It also cut "Rs. 50,000" in half at "Rs." and preferred a short sentence that repeated "cover" twice over the maternity sentence.
- **How it was caught:** by asking the sample handbook real questions and reading the answers, not just checking that tests passed (they did).
- **Fix:** table rows are turned into "Column: value" sentences, abbreviations do not end sentences, and scoring counts distinct matching terms.
