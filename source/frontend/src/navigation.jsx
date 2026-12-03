import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Outlet, useLocation, useNavigationType } from "react-router-dom";
import { useSession } from "./api";
import { Pagination } from "./ui";
import "./navigation.css";

const entranceEasing = "cubic-bezier(0.22, 1, 0.36, 1)";
const pageDuration = 800;
const catalogPositions = new Map();
const CatalogReturnContext = createContext(null);

export function isSameTabClick(event) {
  return (
    !event.defaultPrevented && event.button === 0 &&
    !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
  );
}

export function rememberCatalogPosition(key) {
  catalogPositions.delete(key);
  catalogPositions.set(key, window.scrollY);
  if (catalogPositions.size > 20)
    catalogPositions.delete(catalogPositions.keys().next().value);
  // The returning Catalog waits for matching results before it positions itself.
  if ("scrollRestoration" in window.history)
    window.history.scrollRestoration = "manual";
}

export function hasCatalogPosition(key) {
  return catalogPositions.has(key);
}

export function useCatalogReturn() {
  return useContext(CatalogReturnContext);
}

function enter(node, id, duration, distance, opacity, elapsed = 0) {
  if (typeof node.animate !== "function") return;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches) return;

  const animation = node.animate(
    [
      { opacity, translate: `0 ${distance}px` },
      { opacity: 1, translate: "0 0" },
    ],
    { id, duration, easing: entranceEasing },
  );
  if (elapsed > 0) animation.currentTime = elapsed;
  const cancel = () => animation.cancel();
  const onMotionChange = () => {
    if (motion.matches) cancel();
  };
  const removeListener = () =>
    motion.removeEventListener("change", onMotionChange);
  motion.addEventListener("change", onMotionChange);
  animation.finished.then(removeListener, removeListener);
  return cancel;
}

function entranceTargets(container) {
  const main = container.querySelector(":scope > main");
  if (!main || main.querySelector(":scope > .store-skeleton")) return [];

  const hero = main.querySelector(".hero");
  if (hero) return [hero];

  const workspace = main.querySelector(".workspace-content");
  if (workspace) {
    const heading = workspace.querySelector(":scope > h2, :scope > .section-heading");
    const first = workspace.firstElementChild;
    return heading ? [heading] : first && !first.matches(".loading") ? [first] : [];
  }

  // Keep the Catalog's fixed mobile drawer and the sticky cart summary outside
  // translated ancestors. Their section headings and primary content are enough.
  const sections = Array.from(
    main.querySelectorAll(
      ":scope > .page-title, :scope > .product-detail, :scope > .catalog-toolbar, :scope > .success-heading, :scope > .checkout-steps",
    ),
  );
  return sections.length ? sections : [main];
}

export function RouteContent({ outletKey }) {
  const { pathname, key, state } = useLocation();
  const navigationType = useNavigationType();
  const session = useSession();
  const container = useRef(null);
  const catalog = /^\/products\/?$/.test(pathname);
  const catalogOrigin = /^\/products\/[^/]+\/?$/.test(pathname)
    ? state?.catalogOrigin
    : null;
  const [visit, setVisit] = useState({ key, catalogOrigin, scrollY: null });
  if (visit.key !== key) {
    const returning = catalog && navigationType === "POP" && visit.catalogOrigin === key;
    setVisit({
      key,
      catalogOrigin,
      scrollY: returning ? catalogPositions.get(key) ?? null : null,
    });
  }
  const restoring = visit.scrollY !== null;

  useLayoutEffect(() => {
    if ((catalog || catalogOrigin) && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = catalog && hasCatalogPosition(key) ? "manual" : "auto";
    }
  }, [catalog, catalogOrigin, key]);

  useLayoutEffect(() => {
    if (restoring) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    const node = container.current;
    let startedAt;
    let activeTargets = [];
    let cancellations = [];
    const observer = new MutationObserver(start);
    function start() {
      const targets = entranceTargets(node);
      if (!targets.length) return;
      const now = performance.now();
      startedAt ??= now;
      const elapsed = now - startedAt;
      const replaced = targets.some((target) => !activeTargets.includes(target));
      if (replaced && elapsed < pageDuration) {
        // Keep the initial entrance timeline if session resolution remounts the
        // existing Outlet. Already visible content never starts over.
        cancellations.forEach((cancel) => cancel?.());
        activeTargets = targets;
        cancellations = targets.map((target) =>
          enter(target, "page-entrance", pageDuration, 14, 0.66, elapsed),
        );
      }
      if (node.dataset.sessionPending !== "true" || elapsed >= pageDuration)
        observer.disconnect();
    }
    observer.observe(node, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-session-pending"],
    });
    start();
    return () => {
      observer.disconnect();
      cancellations.forEach((cancel) => cancel?.());
    };
    // Search-param changes on the same page use their own result transitions.
  }, [pathname]);

  return (
    <div
      className="route-content"
      data-route-content=""
      data-session-pending={Boolean(session.isPending)}
      ref={container}
    >
      <CatalogReturnContext.Provider value={visit.scrollY}>
        <Outlet key={outletKey} />
      </CatalogReturnContext.Provider>
    </div>
  );
}

function ListSkeleton({ previousPage }) {
  const count = previousPage
    ? Math.max(
        1,
        Math.min(
          20,
          previousPage.pageSize,
          previousPage.totalItems - (previousPage.page - 1) * previousPage.pageSize,
        ),
      )
    : 5;
  return (
    <>
      <p className="sr-only" role="status">
        Loading your next setup…
      </p>
      <div className="store-skeleton list-skeleton" aria-hidden="true">
        {Array.from({ length: count }, (_, row) => (
          <div className="skeleton-block" key={row} />
        ))}
      </div>
    </>
  );
}

export function PagedResults({
  query,
  page,
  filterKey,
  onChange,
  pageScrollTarget,
  placeholder,
  children,
}) {
  const frame = useRef(null);
  const lastPage = useRef(null);
  const lastLayout = useRef(null);
  const pageScroll = useRef(null);
  const { key: locationKey } = useLocation();
  const navigationType = useNavigationType();
  const meta = query.data?.meta;
  const refreshing = query.isPlaceholderData;
  const confirmedPage = !refreshing && meta && meta.page <= meta.totalPages ? meta.page : undefined;
  const loading = query.isPending && query.isFetching;
  const previous = lastLayout.current;
  const sameFilter = previous && previous.filterKey === filterKey;
  // Preserve only the pagination metadata while the requested page loads.
  // Old rows never render under the new page or under a different filter.
  const waitingMeta =
    loading && sameFilter ? { ...previous.meta, page } : undefined;
  const reserve =
    loading && previous?.width === window.innerWidth
      ? previous.height
      : undefined;
  const loadingState = previous ? (sameFilter ? "page" : "filter") : "initial";

  function changePage(nextPage, byKeyboard) {
    const results = frame.current;
    if (pageScrollTarget) {
      if (nextPage === page) return;
      const height = results.offsetHeight;
      pageScroll.current?.release();
      // Keep the scroll range when a shorter page replaces the current grid.
      results.style.minBlockSize = `${height}px`;
      const request = { locationKey, filterKey, page: nextPage, byKeyboard, release, holdUntilScrollEnds };
      let fallback;
      function release() {
        document.removeEventListener("scrollend", release);
        clearTimeout(fallback);
        results.style.removeProperty("min-block-size");
        if (pageScroll.current === request) pageScroll.current = null;
      }
      function holdUntilScrollEnds() {
        document.addEventListener("scrollend", release, { once: true });
        fallback = setTimeout(release, 1200);
      }
      pageScroll.current = request;
      onChange(nextPage);
      return;
    }
    // Measure the section rather than the results, which may still be animating.
    const top = window.scrollY + results.parentElement.getBoundingClientRect().top;
    onChange(nextPage);
    if (byKeyboard) results.focus({ preventScroll: true });
    window.scrollTo({ top, behavior: "instant" });
  }

  useLayoutEffect(() => {
    const request = pageScroll.current;
    if (!request || request.locationKey === locationKey) return;
    if (
      navigationType !== "PUSH" ||
      request.page !== page ||
      request.filterKey !== filterKey ||
      query.isError ||
      (meta && !refreshing && !query.isFetching && confirmedPage !== page) ||
      (request.committedKey && request.committedKey !== locationKey)
    ) {
      request.release();
      return;
    }
    if (request.committedKey || confirmedPage !== page || query.isFetching) return;
    request.committedKey = locationKey;
    const target = pageScrollTarget.current;
    if (request.byKeyboard) frame.current.focus({ preventScroll: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || Math.abs(target.getBoundingClientRect().top) <= 1) request.release();
    else request.holdUntilScrollEnds();
    target.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
  }, [
    locationKey, navigationType, page, filterKey, query.isError,
    query.isFetching, confirmedPage, meta, refreshing, pageScrollTarget,
  ]);

  useLayoutEffect(() => () => pageScroll.current?.release(), []);

  useLayoutEffect(() => {
    if (confirmedPage == null) return;
    const previous = lastPage.current;
    lastPage.current = { page: confirmedPage, filterKey };
    if (previous && previous.filterKey === filterKey && previous.page !== confirmedPage) {
      return pageScrollTarget
        ? enter(frame.current, "results-entrance", 240, 0, 0.86)
        : enter(frame.current, "results-entrance", 420, 8, 0.76);
    }
  }, [confirmedPage, filterKey, pageScrollTarget]);

  useLayoutEffect(() => {
    if (!meta || refreshing) return;
    const node = frame.current;
    const measure = () => {
      lastLayout.current = {
        filterKey,
        meta,
        width: window.innerWidth,
        height: node.offsetHeight,
      };
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [meta, filterKey, refreshing]);

  return (
    <>
      {refreshing && <p className="sr-only" role="status">Updating search results…</p>}
      <div
        className="paged-results"
        data-page-loading={loading ? loadingState : undefined}
        data-search-refreshing={refreshing || undefined}
        aria-busy={loading || refreshing}
        inert={refreshing || undefined}
        ref={frame}
        tabIndex={-1}
        style={
          reserve === undefined
            ? undefined
            : { blockSize: reserve, overflow: "clip" }
        }
      >
        {loading
          ? (placeholder ?? <ListSkeleton previousPage={previous?.meta} />)
          : children}
      </div>
      <Pagination meta={meta ?? waitingMeta} onChange={changePage} disabled={refreshing} />
    </>
  );
}
