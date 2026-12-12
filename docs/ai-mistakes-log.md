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

## 4. A model that new accounts can no longer use

- **What the AI wrote:** `gemini-2.5-flash` as the default chat model, with `thinkingConfig: { thinkingBudget: 0 }`.
- **Why it was wrong:** the model was current in the AI's training data, but the API now refuses it for new
  accounts (404 "no longer available to new users"), and Gemini 3 models reject `thinkingBudget: 0` as an
  invalid argument; they take `thinkingLevel` instead.
- **How it was caught:** the first call with a real key. The offline provider had kept every test green.
  The fix was chosen by listing the models the key can use and timing each one, not by trusting the
  error message's suggestion: `gemini-3.5-flash-lite` with `thinkingLevel: 'minimal'`.

## 5. A cut-off answer that would have been saved as complete

- **What the AI wrote:** a streaming parser that returned whatever text had arrived when the stream ended.
- **Why it was wrong:** in the first real run one answer ended mid-sentence: "The room rent limit for the
  Plus plan is". It still had a valid citation, so it was saved with status `ok`, a confident,
  incomplete answer, exactly what the brief says is worse than none.
- **How it was caught:** by reading the real answers line by line. The cause could not be reproduced
  (the same question completed twice afterwards), so the fix does not depend on it: any stream that does
  not end with `finishReason: STOP` is now an error the user can retry, and nothing is saved. A test
  covers it.

## 6. A guessed proxy count that made strangers share a rate limit

- **What the AI wrote:** `TRUST_PROXY_HOPS=2` for Render, assuming a request passes Render's load balancer
  and the Next.js proxy.
- **Why it was wrong:** Cloudflare sits in front of Render as well. With two hops the rate limiter used a
  Cloudflare address as the visitor's, so unrelated visitors could share one login limit.
- **How it was caught:** on the live site, the limiter's key changed between identical requests and never
  matched the caller's IP. A temporary endpoint showed the real `X-Forwarded-For` chain, and the value
  became 3. Afterwards the key was stable, and a forged header did not change it.

## 7. Sample files that could not show the feature they were made for

- **What the AI wrote:** two versions of the sample handbook named `...-v1.pdf` and `...-v2.pdf`, and demo steps
  saying the app would ask whether the second was a new version.
- **Why it was wrong:** the app matches versions by file name, so it saw two unrelated documents and never
  asked. The tests passed because they renamed the files while uploading them.
- **How it was caught:** by comparing the demo steps with the upload code before recording the demo. The
  samples now share one name in separate folders.
