import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { money } from "./api";
import { ErrorBox, Field, Pagination, useSession } from "./ui";
import { recommendationIntent } from "./recommendation-intent";
import {
  checkRecommendation,
  loadRecommendationCandidates,
  maxCandidates,
  productText,
  refreshRankedOffers,
  selectRecommendationOffers,
} from "./recommendation-candidates";
import "./recommendations.css";

const resultPageSize = 3;
const requestTimeout = 120_000;
const statusMessages = {
  catalog: "Checking the catalog…",
  queued: "Waiting for the current model request to finish…",
  loading: "Loading the on-device model. The first load may take a moment…",
  ranking: "Matching your needs to available products…",
  narrow: `More than ${maxCandidates} products match these filters. Choose a category or lower your budget.`,
  empty:
    "No suitable products available. Try a different description or adjust your filters.",
  invalid: "Describe what you need in at least five characters.",
  quantityConflict: "Enter one exact positive quantity, for example 4 laptops.",
  priceClarify: "Use a price comparison in VND, such as under 30 million VND.",
  priceConflict: "The minimum price exceeds the allowed maximum price.",
  categoryConflict:
    "The requested product category does not match the selected category.",
  clarify:
    "Describe the intended use in positive terms. Use the category and budget filters, and check exact specifications on product pages.",
};

function rank(worker, payload, signal, onStatus) {
  return new Promise((resolve, reject) => {
    function cleanup() {
      worker.removeEventListener("message", message);
      worker.removeEventListener("error", fail);
      worker.removeEventListener("messageerror", fail);
      signal.removeEventListener("abort", abort);
    }
    function fail() {
      cleanup();
      reject(new Error("Recommendation inference failed."));
    }
    function abort() {
      cleanup();
      reject(signal.reason);
    }
    function message({ data }) {
      if (data.requestId !== payload.requestId) return;
      if (data.status === "failed") fail();
      else if (data.status === "done") {
        cleanup();
        resolve(data.ids);
      } else onStatus(data.status);
    }
    if (signal.aborted) return abort();
    worker.addEventListener("message", message);
    worker.addEventListener("error", fail);
    worker.addEventListener("messageerror", fail);
    signal.addEventListener("abort", abort, { once: true });
    try {
      worker.postMessage(payload);
    } catch {
      fail();
    }
  });
}

export function Recommendations({ categories }) {
  const [{ open, closingHeight }, setDisclosure] = useState({
    open: false,
    closingHeight: 0,
  });
  const disclosure = useRef(null);
  const { isPending } = useSession();
  function toggle(event) {
    if (open && disclosure.current.contains(document.activeElement)) {
      event.currentTarget.focus({ preventScroll: true });
    }
    const height = disclosure.current.offsetHeight;
    setDisclosure((previous) => ({
      open: !previous.open,
      closingHeight: previous.open ? height : 0,
    }));
  }
  return (
    <section
      className="recommendation-panel"
      aria-label="AI product recommendations"
    >
      <button
        type="button"
        className="button secondary"
        aria-expanded={open}
        aria-controls="recommendation-form"
        disabled={isPending}
        onClick={toggle}
      >
        <Sparkles size={17} aria-hidden="true" /> AI product recommendations
      </button>
      <div
        id="recommendation-form"
        className="recommendation-disclosure"
        ref={disclosure}
        aria-hidden={!open}
        data-closing={closingHeight > 0 || undefined}
        style={
          closingHeight
            ? { "--recommendation-height": `${closingHeight}px` }
            : undefined
        }
      >
        {open && <RecommendationForm categories={categories} />}
      </div>
    </section>
  );
}

function RecommendationForm({ categories }) {
  const [status, setStatus] = useState("idle");
  const [recommendation, setRecommendation] = useState(null);
  const [resultPage, setResultPage] = useState(1);
  const [replacement, setReplacement] = useState(null);
  const output = useRef(null);
  const pendingHeight = useRef(0);
  const sequence = useRef(0);
  const worker = useRef(null);
  const request = useRef(null);
  const availabilityRequest = useRef(null);
  const openingResult = useRef(false);
  const navigate = useNavigate();
  const results = recommendation?.results ?? [];
  const totalPages = Math.max(1, Math.ceil(results.length / resultPageSize));
  const page = Math.min(resultPage, totalPages);
  const offset = (page - 1) * resultPageSize;
  const busy = ["catalog", "queued", "loading", "ranking"].includes(status);
  const intent = recommendation?.intent;
  const shortfall = intent?.explicitCount && results.length < intent.count;
  const resultMessage = results.length
    ? `${results.length} recommended ${results.length === 1 ? "product" : "products"}${shortfall ? ` (${intent.count} requested)` : ""}`
    : statusMessages.empty +
      (shortfall ? ` (0 of ${intent.count} requested.)` : "");
  const statusMessage =
    status === "done" ? resultMessage : statusMessages[status];
  useLayoutEffect(() => {
    const node = output.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!replacement || motion.matches || typeof node.animate !== "function")
      return;

    const easing =
      getComputedStyle(node).getPropertyValue("--motion-ease").trim() ||
      "ease-out";
    const animations = [];
    const height = node.getBoundingClientRect().height;
    if (Math.abs(height - replacement.height) > 1) {
      animations.push(
        node.animate(
          [
            { height: `${replacement.height}px`, overflow: "clip" },
            { height: `${height}px`, overflow: "clip" },
          ],
          { duration: 280, easing },
        ),
      );
    }
    node
      .querySelectorAll(".recommendation-results > li")
      .forEach((card, index) => {
        animations.push(
          card.animate([{ opacity: 0.76 }, { opacity: 1 }], {
            id: "recommendation-result-entrance",
            duration: 260,
            delay: index * 30,
            easing,
            fill: "backwards",
          }),
        );
      });
    const cancel = () => animations.forEach((animation) => animation.cancel());
    const onMotionChange = () => {
      if (motion.matches) cancel();
    };
    motion.addEventListener("change", onMotionChange);
    return () => {
      motion.removeEventListener("change", onMotionChange);
      cancel();
    };
  }, [replacement]);

  useEffect(
    () => () => {
      request.current?.abort();
      availabilityRequest.current?.controller.abort();
      worker.current?.terminate();
    },
    [],
  );

  function refreshAvailability() {
    if (request.current) return;
    if (availabilityRequest.current) return availabilityRequest.current.promise;
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(5000),
    ]);
    const { intent, relevant } = recommendation;
    async function refresh() {
      if (intent.order) {
        try {
          const candidates = await loadRecommendationCandidates(
            intent,
            signal,
            relevant,
          );
          return selectRecommendationOffers(candidates, intent);
        } catch {
          return results.map(({ product }) => ({ product }));
        }
      }
      const checked = await Promise.all(
        results.map(async ({ product }) => {
          try {
            return await checkRecommendation(product, intent, signal);
          } catch {
            // A transient error leaves a detail link without an availability claim.
            return { product };
          }
        }),
      );
      return checked.filter(Boolean);
    }
    const promise = refresh()
      .then((available) => {
        if (controller.signal.aborted) return;
        setResultPage((current) =>
          Math.min(
            current,
            Math.max(1, Math.ceil(available.length / resultPageSize)),
          ),
        );
        setRecommendation({ ...recommendation, results: available });
        return available;
      })
      .finally(() => {
        if (availabilityRequest.current?.controller === controller)
          availabilityRequest.current = null;
      });
    availabilityRequest.current = { controller, promise };
    return promise;
  }

  useEffect(() => {
    if (busy || !recommendation?.results.length) return;
    function refreshOnReturn() {
      if (document.visibilityState === "visible") void refreshAvailability();
    }
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [busy, recommendation]);

  async function openResult(event, product) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    if (openingResult.current) return;
    openingResult.current = true;
    try {
      const available = await refreshAvailability();
      if (available?.some((result) => result.product.id === product.id))
        navigate(`/products/${product.slug}`);
    } finally {
      openingResult.current = false;
    }
  }

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const query = form.get("need").trim().normalize("NFC");
    const category = form.get("category");
    const budget = form.get("budget");
    const maxPrice = budget === "" ? undefined : Number(budget);
    request.current?.abort();
    request.current = null;
    const requestId = ++sequence.current;
    availabilityRequest.current?.controller.abort();
    availabilityRequest.current = null;

    function complete(nextStatus, nextRecommendation = null) {
      if (sequence.current !== requestId) return;
      setReplacement({ height: output.current.getBoundingClientRect().height });
      setRecommendation(nextRecommendation);
      setResultPage(1);
      setStatus(nextStatus);
    }

    if (query.length < 5) {
      complete("invalid");
      return;
    }
    const intent = recommendationIntent(query, categories, category, maxPrice);
    if (intent.problem) {
      complete(intent.problem);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    // Clearing a previous error must not pull the Catalog up during a retry.
    pendingHeight.current = output.current.getBoundingClientRect().height;
    const { signal } = controller;
    const timeout = setTimeout(
      () =>
        controller.abort(
          new DOMException("Recommendation timed out.", "TimeoutError"),
        ),
      requestTimeout,
    );
    setStatus("catalog");
    let inferenceWorker;
    try {
      const candidates = await loadRecommendationCandidates(intent, signal);
      signal.throwIfAborted();
      if (!candidates) {
        complete("narrow");
        return;
      }
      if (
        !candidates.size &&
        intent.specifications.length &&
        !intent.explicitCount
      ) {
        complete("clarify");
        return;
      }
      let results;
      let relevant;
      if (intent.semanticQuery && candidates.size) {
        worker.current ??= new Worker(
          new URL("./recommendation.worker.js", import.meta.url),
          { type: "module" },
        );
        inferenceWorker = worker.current;
        const ids = await rank(
          inferenceWorker,
          {
            requestId,
            query: intent.semanticQuery,
            candidates: [...candidates.values()].map(({ product }) =>
              productText(product),
            ),
            expandMatches: intent.explicitCount || Boolean(intent.order),
          },
          signal,
          (nextStatus) => {
            if (request.current === controller) setStatus(nextStatus);
          },
        );
        inferenceWorker = null;
        if (intent.order) {
          relevant = new Map(
            ids
              .filter((id) => candidates.has(id))
              .map((id) => [id, candidates.get(id).product]),
          );
          const current = relevant.size
            ? await loadRecommendationCandidates(intent, signal, relevant)
            : relevant;
          results = selectRecommendationOffers(current, intent);
        } else {
          results = await refreshRankedOffers(candidates, ids, intent, signal);
        }
      } else {
        results = selectRecommendationOffers(candidates, intent);
      }
      signal.throwIfAborted();
      complete("done", { intent, relevant, results });
    } catch {
      if (
        request.current === controller &&
        signal.reason?.name !== "AbortError"
      ) {
        if (inferenceWorker) {
          inferenceWorker.terminate();
          worker.current = null;
        }
        complete("failed");
      }
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  }

  return (
    <form className="recommendation-form" onSubmit={submit}>
      <fieldset>
        <Field
          label="What will you use it for?"
          hint="Describe your needs in English or Vietnamese. You can request a count or price order. The first usage-based request loads about 158 MB from this store."
        >
          <textarea
            name="need"
            rows={2}
            required
            minLength={5}
            maxLength={300}
            placeholder="A lightweight laptop for working while I travel"
          />
        </Field>
        <div className="recommendation-filters">
          <Field label="Product category">
            <select name="category">
              <option value="">All categories</option>
              {categories.map(({ id, name, slug }) => (
                <option key={id} value={slug}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Maximum budget (VND)"
            name="budget"
            type="number"
            min="0"
            max={Number.MAX_SAFE_INTEGER}
            step="1"
            placeholder="No limit"
          />
          <button
            className="button"
            type="submit"
            aria-busy={busy}
            data-pending={busy || undefined}
          >
            Get recommendations
          </button>
        </div>
      </fieldset>
      <div role="status" className="recommendation-status">
        {statusMessage && (
          <span data-busy={busy || undefined}>
            {statusMessage}
            {busy && results.length > 0 && " · Previous results"}
          </span>
        )}
      </div>
      <div
        className="recommendation-output"
        ref={output}
        aria-busy={busy}
        inert={busy || undefined}
        style={busy && !results.length ? { minHeight: pendingHeight.current } : undefined}
      >
        {status === "failed" && (
          <ErrorBox
            error={{
              message:
                "Recommendations are temporarily unavailable. Try again or browse the catalog below.",
            }}
          />
        )}
        {results.length > 0 && (
          <>
            <ul
              className="recommendation-results"
              aria-label="Recommended products"
            >
              {results
                .slice(offset, offset + resultPageSize)
                .map(({ product, variant }) => (
                  <li key={product.id}>
                    <Link
                      className="recommendation-result"
                      to={`/products/${product.slug}`}
                      onClick={(event) => openResult(event, product)}
                    >
                      <img
                        src={product.thumbnailUrl}
                        alt={product.imageDetails?.[0]?.alt || product.name}
                        loading="lazy"
                      />
                      <span>
                        <strong>{product.name}</strong>
                        {variant ? (
                          <>
                            <small>
                              {Object.values(variant.attributes).join(" · ")}
                            </small>
                            <span>{money(variant.priceVnd)} · In stock</span>
                          </>
                        ) : (
                          <span>Check availability</span>
                        )}
                      </span>
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
            </ul>
            <Pagination
              label="Recommendation pagination"
              meta={{ page, totalPages, totalItems: results.length }}
              onChange={setResultPage}
            />
          </>
        )}
      </div>
    </form>
  );
}
