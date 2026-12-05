# Bonus 04 · AI Product Recommendation for Obsidian Compute

## Objective

Page 6 of `NodeJS Final Project.pdf` lists product suggestions relevant to the system as an example of an AI-related feature. Batch 08 introduced a single-turn recommendation assistant for guests and Customers in the Catalog. Users describe their intended use in English or Vietnamese and may select a category and maximum budget. The storefront interface remains in English.

## Architecture and data sources

1. The intent parser reads English and Vietnamese prompts of 5–300 characters. Ask for a single positive whole-number quantity with digits or common number words from one to ninety-nine. The default is three, with three cards per page. The parser recognizes category, cheapest/most-expensive ordering, inclusive and exclusive VND price bounds (combine two bounds for a range) and exact GB/TB constraints for supported RAM, storage/SSD and VRAM fields. It combines the prompt with the form category and maximum budget.
2. The storefront queries the public Catalog API. It selects the lowest-priced in-stock variant that satisfies all constraints for each product. Filter-only requests skip inference. A semantic request without explicit price ordering prompts for narrower filters when more than 64 eligible products remain.
3. A browser Web Worker uses Transformers.js and single-threaded ONNX Runtime Web CPU WASM. It scores the remaining catalog text for semantic requests with eligible candidates. The first such request fetches the pinned MiniLM assets from the storefront. The open panel can reuse the model and embeddings. When a semantic request also specifies price order, the app selects semantically relevant offers and then sorts them by price.
4. The app checks current product data before rendering semantic recommendations. Explicit counts show any shortfall. Ambiguous or unsupported conditions can prompt clarification, and requests with no eligible or relevant products return an empty result. A new prompt replaces the previous result and returns to page 1. Changing the results page leaves ranking and Catalog pagination alone. Returning to the tab or opening a recommendation can recheck the offer without reranking.

The model is `Xenova/paraphrase-multilingual-MiniLM-L12-v2`, q8, revision `2c4055b12046f11709e9df2c122e59ffbdc2f900`. Xenova converted the Sentence Transformers model to ONNX. The original model is licensed Apache-2.0. The build downloads and verifies SHA-256 checksums for five artifacts. The ONNX file matches `66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc`. The Frontend image includes the model card, Apache-2.0 and MIT licenses and ONNX Runtime third-party notices. The two ONNX Runtime notice files were compared against Git blobs at the exact development revision during Batch 08. [Pinned model](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/tree/2c4055b12046f11709e9df2c122e59ffbdc2f900) · [Original model](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2).

## Running the released version

Start from [source/README.txt](../source/README.txt) or use the optional [GHCR startup](01_CI_CD.md#running-the-released-version) for checkpoint `1554d6f`.

Open `http://localhost:8080/products`. A clean source build requires access to npm and Hugging Face, as well as the base image registries. The released Frontend image packages the Worker, model and WASM for same-origin browser loading. No inference API key, GPU or manual model installation is required for the demonstration. Allow time for the first browser download (approximately 158 MB at the historical measurement).

## Demonstration sequence

1. Open Catalog and the browser Network panel before the first AI request. Open **AI product recommendations** and submit `A portable notebook for reading documents while I travel`. Show the recommendation cards, defaulting to up to three results, and numbered Page 1. Show the Worker/model/WASM loading from the storefront origin when inference is requested. Open one recommendation and inspect the real product details.
2. Submit `Tôi cần một chiếc laptop nhỏ nhẹ để làm việc khi đi xa` and `Một màn hình lớn để đặt nhiều cửa sổ làm việc cạnh nhau` to demonstrate English/Vietnamese support and changing product needs. Also try `Tôi muốn chơi trò chơi và dựng cảnh ba chiều` for graphics cards and `Tôi cần thêm dung lượng để lưu nhiều tệp dự án lớn` for storage. Compare the latter sentence with ordinary keyword search in the Catalog. Show the actual response rather than assuming the historical ranking or result count.
3. Submit the notebook request with **Laptops** and a **15,000,000 VND** maximum budget (adjust to the actual current catalog if necessary). Open a result to verify the eligible variant's current price and stock. A zero budget on the historical seed produced no result. Then request `Find four notebooks costing less than 30000000 VND`. If four qualify, show the second page and confirm that pagination does not run inference again. Compare the eligible prices and stock.
4. With a recommendation displayed, change its availability from a separate Admin session on an isolated demo stack, then return to the storefront tab. Show the refreshed eligibility without a new ranking request. Restore the original demo stock/status after this check, or use a disposable demo product. The normal recording can use the final tests as evidence if this additional scenario is not reproduced live.
5. Submit `Tôi muốn đặt bánh sinh nhật vị sô cô la` to demonstrate no suitable product. Submit `Show a 144 Hz monitor` to demonstrate clarification for an unsupported specification. Submit `Tôi cần laptop nhẹ không chỉ để làm việc mà còn để mang đi du lịch` to demonstrate the supported affirmative phrase. Show actual responses; stock and ranking can change with the catalog.
6. Use the Network panel to show local ONNX/WASM loading from the website and the absence of requests sending the user's description to an external inference service during the observed run. Keep the query text synthetic. Stop the demo stack while retaining volumes.

## Verification evidence and limitations

### Historical Batch 08 evidence and measurements

- Local verifier and [Actions run 45864609725](https://github.com/PeterPhan2005/Obsidian-compute/actions/runs/45864609725) at [commit `3c76f02`](https://github.com/PeterPhan2005/Obsidian-compute/commit/3c76f02021a4c123a456adc2ba53c0f41987dc39) passed **92/92** (58 Backend/OAuth and 34 Playwright), including five AI cases. Actions checked the exact SHA and model checksums on a clean runner, verified six image IDs and published from artifact `15139697801`. The historical delivered Backend digest was `sha256:4e3e8e92bc80bf4f9e7a3d28c26aac9ec2afc99c1e0a543decee9b09e5b316df`; the Frontend digest was `sha256:032c911cf8fc943948383b557433c0a342ff5c28f376593b1221cfeeac39346d`. The stack passed 2/2 Chromium smoke checks, retained mapping `8080:80`, had 60 seed products and returned 18 Elasticsearch results for `Northstar`.
- Historical observed notebook recommendations were Northstar Work Pro 16, Obsidian Nomad Pro 16 and Obsidian Studio 16. The monitor request returned Forma Canvas 27, Forma Studio 27 and Obsidian Flow 27; the graphics-card request ranked Forma Prism P1 first. The storage request returned Forma Archive S2, Forma Swift 1000 and Forma Velocity V1. The same storage sentence produced 0 results in a separate keyword-search probe with `X-Search-Backend: elasticsearch`. These observations describe the historical seed and are not guaranteed results for future requests. The isolated verifier also confirmed that archived products and products without an in-stock variant within the selected budget were excluded.
- Local Batch 08 measurements recorded ONNX **118.3 MB**, WASM **21.6 MB** and total first-use downloads of approximately **157.9 MB**. The Frontend image size reported by `docker image inspect` increased from **29.1 to 107.7 MB**. In headless Chromium, model initialization took **2.69 s**, first inference including catalog embeddings took **2.82 s**, total first use took **5.80 s** and inference with cached embeddings took **13–29 ms**. The working set of the entire Chromium process group increased from **0.53 to 1.28 GB** after first use. These are historical measurements, not final-checkpoint performance results. Physical mobile performance remains unmeasured.
- The historical `npm audit` reported two High findings in the Transformers.js `3.8.1` to Sharp `0.34.5` dependency chain, including a direct finding and a propagated finding from three advisories. The browser entry point excludes native Sharp. Build/development still installs this dependency, so invoking the Node entry point to decode images carries separate risk. Backend image processing used Sharp `0.35.5`; the separate Backend audit reported zero findings at that checkpoint. [libvips](https://github.com/advisories/GHSA-f88m-g3jw-g9cj) · [libheif](https://github.com/advisories/GHSA-rgj7-g3m4-5g8c) · [librsvg](https://github.com/advisories/GHSA-wq5f-xc86-pv6w). These documented build/development advisories remain an open limitation; no new dependency audit is claimed here.

### Historical technical acceptance at `068bb1e`

The historical `068bb1e` run passed **112/112** (66 Backend/OAuth and 46 Playwright). The original run, artifact, image references and delivered verification are recorded in [Bonus 01](01_CI_CD.md#historical-technical-acceptance-at-068bb1e).

The Playwright suite at that checkpoint `source/tests/e2e/recommendations.spec.js` verifies real English/Vietnamese recommendations, category/budget and same-variant eligibility, candidate limits and failure recovery, Page 1 behavior, a cold Vite optimizer request using local WASM, and refresh of archived products/current offers without reranking. The delivered-image verification for `068bb1e` reported real English and Vietnamese inference. This documentation update does not remeasure latency, memory use or physical mobile performance.

### Current release evidence

The final checkpoint includes parser corrections for recognized price phrases. The separately executed intent suite passed 8/8. The release also recorded published-image smoke for semantic and filter-only requests. See [implementation status](../docs/IMPLEMENTATION_STATUS.md#checkpoint-ứng-dụng-cuối) and [current CI evidence](01_CI_CD.md#current-release-evidence).

### Known limitations

The model ranks public Catalog text for one request at a time. It is not a general-purpose instruction-following LLM. Similar seed descriptions can weaken within-category ranking. Some negations, unsupported specifications and complex configuration requests require clarification. The initial download and browser memory use may be substantial on slower devices. The technical advisor accepted the tested implementation scope; the instructor determines Bonus credit.

### Screenshots to capture during the narrated demo

The following filenames are coordinated with the Vietnamese recording script. Save actual captures under `Bonus/evidence/`. The files listed here are capture targets, not a claim that the screenshots already exist. Retain the relevant commit, test result, service state, or visible application output; omit credentials, tokens and private information.

| Filename | Evidence to show |
|---|---|
| `ai-01-english.png` | English request, actual recommendations and numbered Page 1. |
| `ai-02-vietnamese.png` | Vietnamese request and matching product recommendations. |
| `ai-03-budget.png` | Selected category and maximum budget with eligible recommendation price and stock. |
| `ai-04-local-model.png` | Network panel showing ONNX and WASM requests from the website origin. |
| `ai-05-boundaries.png` | No-match request and clarification for an unsupported specification (separate captures if needed). |
| `ai-06-availability.png` | If the additional refresh scenario is recorded: before and after eligibility change without reranking. |
