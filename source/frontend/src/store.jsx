import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import {
  ArrowRight,
  ArrowUpRight,
  SlidersHorizontal,
  Star,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  ShieldCheck,
  Truck,
  RefreshCw,
  Check,
  Lock,
  Monitor,
  Layers,
  MoveUpRight,
  X,
} from "lucide-react";
import {
  api,
  cartItemStockNotice,
  useData,
  useAction,
  useScopedQuery,
  productDetailPath,
  useProductDetail,
  isAuthorizationError,
  money,
  queryString,
} from "./api";
import { readReceiptToken, receiptHref } from "./receipt-location";
import {
  Loading,
  ErrorBox,
  Empty,
  PageTitle,
  Breadcrumbs,
  ProductGrid,
  ProductGridSkeleton,
  ProductDetailSkeleton,
  Field,
  AddressFields,
  Totals,
  OrderContent,
  Notice,
  useSession,
} from "./ui";
import {
  hasCatalogPosition,
  isSameTabClick,
  PagedResults,
  rememberCatalogPosition,
  useCatalogReturn,
} from "./navigation";
import "./catalog-tags.css";
import { ProductGallery } from "./product-gallery";
import { SearchAutocomplete } from "./search-autocomplete";
import { MobilePurchaseBar, useMobilePurchaseBar } from "./product-purchase";
import { Recommendations } from "./recommendations";

export const CartAddFeedbackContext = React.createContext(null);
const maxCartItemQuantity = 999;

function useStoreMetadata(title, description) {
  useEffect(() => {
    const meta = document.querySelector('meta[name="description"]');
    const previousTitle = document.title;
    const previousDescription = meta?.content;
    document.title = `${title} | Obsidian Compute`;
    if (meta) meta.content = description;
    return () => {
      document.title = previousTitle;
      if (meta) meta.content = previousDescription;
    };
  }, [title, description]);
}

const homeQuery = {
  queryKey: ["/home"],
  queryFn: ({ signal }) => api("/home", { signal }),
};

function HomeSection({ section }) {
  const [page, setPage] = useState(1);
  const client = useQueryClient();
  const laterPage = useData(
    `/home/sections/${encodeURIComponent(section.key)}/products?page=${page}&pageSize=8`,
    { enabled: page > 1 },
  );
  // The Home response already contains a consistent snapshot of every first page.
  const q = page === 1
    ? { data: { data: section.products, meta: section.meta } }
    : laterPage;
  return (
    <section className="collection-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">
            {section.key === "new"
              ? "01 / JUST LANDED"
              : section.key === "best_sellers"
                ? "02 / TRIED. TESTED. LOVED."
                : "THE COLLECTION"}
          </span>
          <h2>{section.title}</h2>
        </div>
        <Link
          className="text-link"
          to={`/products?${section.key.startsWith("category:") ? "category=" + section.key.split(":")[1] : "collection=" + section.key}`}
        >
          View collection <ArrowUpRight size={17} />
        </Link>
      </div>
      <ErrorBox error={q.error} />
      <PagedResults
        query={q}
        page={page}
        filterKey={section.key}
        onChange={(next) => {
          setPage(next);
          if (next === 1) void client.prefetchQuery(homeQuery);
        }}
        placeholder={<ProductGridSkeleton count={8} />}
      >
        {q.data && <ProductGrid products={q.data.data} />}
      </PagedResults>
    </section>
  );
}
export function Home() {
  const q = useScopedQuery(homeQuery, false);
  return (
    <main>
      <div className="container">
        <section className="hero">
          <div className="hero-copy">
            <div className="hero-tag">
              <span /> THE NEXT CHAPTER OF YOUR SETUP
            </div>
            <h1>
              Power,
              <br />
              <span>without</span>
              <br />
              the noise.
            </h1>
            <p>
              Extraordinary computers. Essential components.
              <br />
              Everything you need. Nothing you don't.
            </p>
            <Link className="button hero-button" to="/products">
              Explore the collection <ArrowUpRight size={19} />
            </Link>
            <div className="hero-footnote">
              <span>BUILT FOR WHAT'S NEXT</span>
              <span>
                2026 COLLECTION <ArrowRight size={14} />
              </span>
            </div>
          </div>
          <div className="hero-visual">
            <span className="hero-vertical">ENGINEERED FOR POSSIBILITY</span>
            <div className="hero-orbit" />
            <img
              src="/media/catalog/gpu-1.webp"
              alt="Graphics card illustrating the Obsidian component collection"
              fetchPriority="high"
            />
            <div className="hero-caption">
              <div>
                <span className="eyebrow">THE PERFORMANCE COLLECTION</span>
                <strong>Every frame. Every detail.</strong>
              </div>
              <Link
                to="/products?category=gpu"
                aria-label="Explore graphics cards"
              >
                <ArrowUpRight />
              </Link>
            </div>
            <span className="hero-number">01 — 06</span>
          </div>
        </section>
        <div className="benefits">
          <span>
            <Truck />
            Flat-rate delivery <small>Across Vietnam</small>
          </span>
          <span>
            <ShieldCheck />
            Considered configurations{" "}
            <small>Details that make the difference</small>
          </span>
          <span>
            <Layers />
            More from every order <small>Earn 10% back in points</small>
          </span>
        </div>
        <section className="category-strip">
          <div>
            <span className="eyebrow">FIND YOUR FOCUS</span>
            <h2>A place for every possibility.</h2>
          </div>
          <div className="category-links">
            {[
              ["laptop", "Computers"],
              ["monitor", "Displays"],
              ["gpu", "Graphics"],
              ["ram", "Memory"],
              ["ssd", "Storage"],
            ].map(([slug, label]) => (
              <Link key={slug} to={`/products?category=${slug}`}>
                {label}
                <ArrowUpRight size={16} />
              </Link>
            ))}
          </div>
        </section>
        <ErrorBox error={q.error} />
        {q.isPending ? (
          <section className="collection-section">
            <ProductGridSkeleton count={8} />
          </section>
        ) : (
          q.data?.data.sections.map((s) => (
            <HomeSection key={s.key} section={s} />
          ))
        )}
        <section className="closing-banner">
          <span className="eyebrow">LESS DISTRACTION. MORE POSSIBILITY.</span>
          <h2>
            Your next great idea
            <br />
            deserves a better setup.
          </h2>
          <Link className="button" to="/products">
            Make it yours <ArrowUpRight size={18} />
          </Link>
        </section>
      </div>
    </main>
  );
}
function catalogSearchScope(params) {
  const filters = new URLSearchParams(params);
  filters.delete("q");
  filters.delete("page");
  filters.sort();
  return filters.toString();
}

export function Catalog() {
  const [params, setParams] = useSearchParams(),
    [filtersOpen, setFiltersOpen] = useState(false),
    [searchReset, setSearchReset] = useState(0),
    [searchPreview, setSearchPreview] = useState(null);
  const { key: locationKey } = useLocation();
  const navigate = useNavigate();
  const savedScroll = useCatalogReturn();
  const keyword = params.get("q") || "";
  const resultParams = new URLSearchParams(params);
  if (searchPreview?.locationKey === locationKey && searchPreview.term !== keyword) {
    resultParams.set("q", searchPreview.term);
    resultParams.delete("page");
  }
  const resultTerm = resultParams.get("q") || "";
  const searchScope = catalogSearchScope(resultParams);
  const q = useData(`/products?${resultParams}`, {
    placeholderData: (previous, previousQuery) => {
      if (!previousQuery) return;
      const previousParams = new URLSearchParams(previousQuery.queryKey[0].split("?")[1]);
      if (previousParams.get("q") !== resultParams.get("q") &&
          catalogSearchScope(previousParams) === searchScope) {
        return previous;
      }
    },
  }),
    cats = useData("/categories"),
    brands = useData("/brands"),
    tags = useData("/tags");
  const filtersButton = useRef(null);
  const filtersPanel = useRef(null);
  const searchInput = useRef(null);
  const catalogLayout = useRef(null);
  const restoredLocation = useRef(null);
  useLayoutEffect(() => {
    if (savedScroll === null || q.isPending || q.isFetching || q.isPlaceholderData || restoredLocation.current === locationKey)
      return;
    restoredLocation.current = locationKey;
    const meta = q.data?.meta;
    if (meta && meta.page > meta.totalPages) {
      const validParams = new URLSearchParams(params);
      if (meta.totalPages === 1) validParams.delete("page");
      else validParams.set("page", String(meta.totalPages));
      window.scrollTo({ top: 0, behavior: "instant" });
      setParams(validParams, { replace: true });
      return;
    }
    if (q.data?.data.length) {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo({ top: Math.min(savedScroll, Math.max(0, maxScroll)), behavior: "instant" });
    }
  }, [savedScroll, locationKey, params, q.data, q.isPending, q.isFetching, q.isPlaceholderData, setParams]);

  const closeFilters = useCallback(() => {
    if (filtersPanel.current?.contains(document.activeElement))
      filtersButton.current?.focus();
    setFiltersOpen(false);
  }, []);
  const resultFilters = new URLSearchParams(resultParams);
  resultFilters.delete("page");
  resultFilters.sort();
  const tag = params.get("tag") || "";
  const sort =
    params.get("sort") ||
    (params.get("collection") === "best_sellers"
      ? "best_selling"
      : resultTerm
        ? "relevance"
        : "newest");
  const categorySlug = params.get("category") || "";
  const category = cats.data?.data.find((item) => item.slug === categorySlug)?.name;
  const brand = params.get("brand") || "";
  const minPrice = params.get("minPrice") || "";
  const maxPrice = params.get("maxPrice") || "";
  const rating = params.get("ratingMin") || "";
  const collection = category || "Computers & Components";
  const price = (value) => Number.isFinite(Number(value)) ? money(value) : value;
  const priceRange = minPrice && maxPrice
    ? `${price(minPrice)} – ${price(maxPrice)}`
    : minPrice ? `From ${price(minPrice)}` : maxPrice ? `Up to ${price(maxPrice)}` : "";
  const appliedFilters = [
    { keys: ["category"], label: "Category", value: category || categorySlug },
    { keys: ["tag"], label: "Tag", value: tag },
    { keys: ["brand"], label: "Brand", value: brand },
    { keys: ["minPrice", "maxPrice"], label: "Price range", value: priceRange },
    { keys: ["ratingMin"], label: "Customer rating", value: rating && `${rating} stars & above` },
  ].filter(({ value }) => value);
  useStoreMetadata(
    tag ? `${collection} tagged “${tag}”` : collection,
    tag
      ? `Browse ${collection} tagged “${tag}” at Obsidian Compute. Compare prices and customer ratings.`
      : `Browse ${collection} at Obsidian Compute. Filter by category, tag, brand, price and customer rating.`,
  );
  useEffect(() => {
    const onEscape = (e) => {
      if (e.key === "Escape" && filtersOpen) closeFilters();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [closeFilters, filtersOpen]);
  const change = (k, v) => {
    const p = new URLSearchParams(resultParams);
    if (v) p.set(k, v);
    else p.delete(k);
    if (k !== "page") p.delete("page");
    setParams(p);
  };
  const resetFilters = () => {
    setSearchReset((reset) => reset + 1);
    setSearchPreview(null);
    setParams({});
  };
  function removeFilter(keys, event) {
    const chip = event.currentTarget.parentElement;
    const sibling = chip.nextElementSibling || chip.previousElementSibling;
    (sibling?.querySelector("button") || searchInput.current)?.focus({ preventScroll: true });
    const next = new URLSearchParams(resultParams);
    keys.forEach((key) => next.delete(key));
    next.delete("page");
    setParams(next);
  }
  return (
    <main className="container page catalog-page">
      <Breadcrumbs items={[
        { label: "Home", to: "/" },
        { label: "Collection", to: category ? "/products" : undefined },
        ...(category ? [{ label: category }] : []),
      ]} />
      <PageTitle
        eyebrow="THOUGHTFULLY SELECTED"
        title="Find your next upgrade."
      >
        Computers and components. Nothing ordinary.
      </PageTitle>
      <Recommendations categories={cats.data?.data ?? []} />
      <div className="catalog-toolbar">
        <SearchAutocomplete
          className="catalog-search"
          label="Search collection"
          placeholder="Search the collection…"
          inputRef={searchInput}
          value={keyword}
          resultTerm={resultTerm}
          results={q}
          resetKey={searchReset}
          navigationKey={locationKey}
          onSearch={(term, preview) => {
            if (preview) {
              setSearchPreview({ locationKey, term });
            } else {
              setSearchPreview(null);
              if (term !== keyword) change("q", term);
            }
          }}
          onSuggestion={(product) => {
            rememberCatalogPosition(locationKey);
            navigate(productDetailPath(product.slug), { state: { catalogOrigin: locationKey } });
          }}
        />
        <span className="result-count">
          {q.data?.meta.totalItems ?? "…"} products
        </span>
        <button
          className="button secondary filter-toggle"
          ref={filtersButton}
          aria-expanded={filtersOpen}
          aria-controls="catalog-filters"
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <SlidersHorizontal size={16} />
          Filters
        </button>
        <select
          aria-label="Sort products"
          value={sort === "relevance" && !resultTerm ? "newest" : sort}
          onChange={(e) => change("sort", e.target.value)}
        >
          <option value="newest">Newest arrivals</option>
          {resultTerm && <option value="relevance">Relevance</option>}
          <option value="best_selling">Best selling</option>
          <option value="name_asc">Name: A–Z</option>
          <option value="name_desc">Name: Z–A</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
      </div>
      <div className="catalog-layout" ref={catalogLayout}>
        <aside
          id="catalog-filters"
          ref={filtersPanel}
          className={`filters ${filtersOpen ? "filters-open" : ""}`}
        >
          <div className="section-heading">
            <h3>Refine your selection</h3>
            <button
              className="icon-button mobile-menu"
              aria-label="Close filters"
              onClick={closeFilters}
            >
              <X size={18} />
            </button>
          </div>
          <Field label="Category" hint={cats.isPending ? "Loading categories…" : undefined}>
            <select
              value={categorySlug}
              onChange={(e) => change("category", e.target.value)}
            >
              <option value="">All categories</option>
              {categorySlug && !category && <option value={categorySlug}>{categorySlug}</option>}
              {cats.data?.data.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <ErrorBox error={cats.error} />
          <Field label="Tag" hint={tags.isPending ? "Loading tags…" : undefined}>
            <select value={tag} onChange={(e) => change("tag", e.target.value)}>
              <option value="">All tags</option>
              {tag && !tags.data?.data.includes(tag) && (
                <option value={tag}>{tag}</option>
              )}
              {tags.data?.data.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </Field>
          <ErrorBox error={tags.error} />
          <Field label="Brand" hint={brands.isPending ? "Loading brands…" : undefined}>
            <select
              value={brand}
              onChange={(e) => change("brand", e.target.value)}
            >
              <option value="">All brands</option>
              {brand && !brands.data?.data.some((item) => item.name === brand) && (
                <option value={brand}>{brand}</option>
              )}
              {brands.data?.data.map((b) => (
                <option key={b.name}>{b.name}</option>
              ))}
            </select>
          </Field>
          <ErrorBox error={brands.error} />
          <div className="filter-group">
            <span>Price range (VND)</span>
            <Field
              label="Minimum"
              type="number"
              min="0"
              value={minPrice}
              placeholder="0"
              onChange={(e) => change("minPrice", e.target.value)}
            />
            <Field
              label="Maximum"
              type="number"
              min="0"
              value={maxPrice}
              placeholder="No limit"
              onChange={(e) => change("maxPrice", e.target.value)}
            />
          </div>
          <Field label="Customer rating">
            <select
              value={rating}
              onChange={(e) => change("ratingMin", e.target.value)}
            >
              <option value="">All ratings</option>
              {[4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} stars & above
                </option>
              ))}
            </select>
          </Field>
          <button className="text-link" onClick={resetFilters}>
            Reset filters <RefreshCw size={13} />
          </button>
          <div className="filter-note">
            <Layers size={24} />
            <p>
              Build something
              <br />
              extraordinary.
            </p>
            <small>Find the right pieces for your next chapter.</small>
          </div>
        </aside>
        <section className="catalog-results">
          {appliedFilters.length > 0 && (
            <section className="applied-filters" aria-label="Applied filters">
              <ul>
                {appliedFilters.map(({ keys, label, value }) => (
                  <li key={keys[0]}>
                    <button
                      type="button"
                      className="filter-chip"
                      aria-label={`Clear ${label.toLowerCase()}: ${value}`}
                      onClick={(event) => removeFilter(keys, event)}
                    >
                      <span>{label}: {value}</span>
                      <X size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <button className="text-link clear-filters" type="button" onClick={() => {
                searchInput.current?.focus({ preventScroll: true });
                resetFilters();
              }}>
                Clear all
              </button>
            </section>
          )}
          <ErrorBox error={q.error} />
          <PagedResults
            query={q}
            page={Number(resultParams.get("page")) || 1}
            filterKey={resultFilters.toString()}
            onChange={(p) => change("page", String(p))}
            pageScrollTarget={catalogLayout}
            placeholder={<ProductGridSkeleton count={12} />}
          >
            {q.data?.data.length ? (
              <ProductGrid
                products={q.data.data}
                linkState={{ catalogOrigin: locationKey }}
                onProductOpen={(event) => {
                  if (isSameTabClick(event)) rememberCatalogPosition(locationKey);
                }}
              />
            ) : q.data ? (
              <Empty title="No products found">
                Try another search or clear a filter.
              </Empty>
            ) : null}
          </PagedResults>
        </section>
      </div>
    </main>
  );
}
function ProductSpecifications({ product, variant }) {
  const attributes = Object.entries(variant.attributes ?? {}).filter(
    ([, value]) => typeof value === "string" && value.trim(),
  );
  return (
    <section className="specification" aria-label="Product specifications">
      <h2>Selected configuration</h2>
      {attributes.length > 0 && (
        <dl className="variant-specifications">
          {attributes.map(([label, value]) => (
            <div key={label}>
              <dt>{label.trim() || "Configuration detail"}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <small>SKU: {variant.sku}</small>
      {product.descriptionLines.length > 0 && (
        <>
          <h3>The details</h3>
          <ul>
            {product.descriptionLines.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ProductRating({ slug, canRate }) {
  const [stars, setStars] = useState(0);
  const action = useAction();
  return (
    <div className="rate-product">
      <h3>Rate this product</h3>
      {canRate ? (
        <>
          <div className="star-picker">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                aria-label={`Rate ${n} stars`}
                aria-pressed={n === stars}
                className={n <= stars ? "chosen" : ""}
                disabled={action.pending}
                onClick={async () => {
                  const saved = await action.run(() =>
                    api(`/products/${slug}/rating`, {
                      method: "PUT",
                      body: { stars: n },
                    }),
                  );
                  if (saved) setStars(n);
                }}
              >
                <Star size={25} />
              </button>
            ))}
          </div>
          <ErrorBox error={action.error} />
          {stars > 0 && <small role="status">Your {stars}-star rating is saved.</small>}
        </>
      ) : (
        <Link className="text-link" to="/login">
          Sign in to rate <ArrowRight size={14} />
        </Link>
      )}
    </div>
  );
}

export function ProductDetail() {
  const navigate = useNavigate();
  const catalogOrigin = useLocation().state?.catalogOrigin;
  const collectionCrumb = {
    label: "Collection",
    to: "/products",
    onClick: (event) => {
      if (isSameTabClick(event) && hasCatalogPosition(catalogOrigin)) {
        event.preventDefault();
        navigate(-1);
      }
    },
  };
  const { slug } = useParams(),
    path = productDetailPath(slug),
    q = useProductDetail(slug),
    [selected, setSelected] = useState(null),
    [quantity, setQuantity] = useState(1),
    [commentPage, setCommentPage] = useState(1),
    [confirmation, setConfirmation] = useState(null);
  const p = q.data?.data;
  const unavailable = p === null;
  const { sticky, slotRef, actionRef } = useMobilePurchaseBar(p?.id);
  const addInFlight = useRef(false);
  const submittedAttempt = useRef(null);
  const quantityErrorId = React.useId();
  const comments = useData(`/products/${slug}/comments?page=${commentPage}`, {
      enabled: !!p?.id,
    }),
    action = useAction(),
    commentAction = useAction(),
    client = useQueryClient(),
    { user, cacheScope } = useSession();
  const reportCartAddition = useContext(CartAddFeedbackContext);
  const addFeedbackTimer = useRef(null);
  const feedbackAnimationAttempt = useRef(null);
  const addAttempt = useRef(0);
  useStoreMetadata(
    p?.name || (unavailable ? "Product unavailable" : "Product details"),
    p?.shortDescription || "Explore products from Obsidian Compute.",
  );
  useEffect(() => {
    setSelected(null);
    setQuantity(1);
    setConfirmation(null);
    setCommentPage(1);
  }, [slug]);
  useLayoutEffect(
    () => () => {
      ++addAttempt.current;
      clearTimeout(addFeedbackTimer.current);
    },
    [slug],
  );
  useEffect(() => {
    if (!p?.id) return;
    const socket = io({ transports: ["websocket"] });
    const refresh = () => {
      client.invalidateQueries({ queryKey: [path] });
      client.invalidateQueries({
        predicate: (q) =>
          q.queryKey[0]?.startsWith(`/products/${slug}/comments`),
      });
    };
    let joinRetry;
    const joinProductRoom = () => {
      const connectionId = socket.id;
      socket.timeout(2500).emit("product.join", { productId: p.id }, (error) => {
        if (!socket.connected || socket.id !== connectionId) return;
        if (error) joinRetry = setTimeout(joinProductRoom, 1000);
        else refresh();
      });
    };
    socket.on("connect", joinProductRoom);
    socket.on("disconnect", () => clearTimeout(joinRetry));
    socket.on("comment.created", refresh);
    socket.on("rating.updated", refresh);
    socket.on("product.resync", refresh);
    return () => {
      clearTimeout(joinRetry);
      socket.emit("product.leave", { productId: p.id });
      socket.disconnect();
    };
  }, [p?.id, path, slug, client]);
  if (q.isPending)
    return (
      <ProductDetailSkeleton
        breadcrumbs={[
          { label: "Home", to: "/" }, collectionCrumb, { label: "Product details" },
        ]}
      />
    );
  if (unavailable)
    return (
      <main className="container page">
        <Breadcrumbs items={[
          { label: "Home", to: "/" }, collectionCrumb, { label: "Product unavailable" },
        ]} />
        <Empty title="Product unavailable">
          This product is no longer available.
        </Empty>
      </main>
    );
  if (!p)
    return (
      <main className="container page">
        <Breadcrumbs items={[
          { label: "Home", to: "/" }, collectionCrumb, { label: "Product details" },
        ]} />
        <ErrorBox error={q.error} />
      </main>
    );
  const v =
    p.variants.find((v) => v.id === selected) ||
    p.variants.find((v) => v.isAvailable) ||
    p.variants[0];
  const showConfirmation =
    confirmation?.visible && !action.pending && v.isAvailable;
  const addLabel = action.pending
    ? "Adding…"
    : showConfirmation
      ? "Added to your bag"
      : "Add to bag";
  const maxAddQuantity = Math.min(v.stock, maxCartItemQuantity);
  const quantityError = v.isAvailable && (
    !Number.isSafeInteger(quantity) || quantity < 1 || quantity > maxAddQuantity
  ) ? `Choose a whole quantity from 1 to ${maxAddQuantity}.` : null;
  const addDisabled = !cacheScope || !v.isAvailable || action.pending ||
    user?.role === "ADMIN" || Boolean(quantityError);
  function resetAddFeedback() {
    ++addAttempt.current;
    clearTimeout(addFeedbackTimer.current);
    setConfirmation(null);
  }
  function updateQuantity(value) {
    setQuantity(value);
    resetAddFeedback();
  }
  function hideConfirmationAfter(attempt, duration) {
    clearTimeout(addFeedbackTimer.current);
    addFeedbackTimer.current = setTimeout(() => {
      if (attempt === addAttempt.current)
        setConfirmation({ attempt, visible: false });
    }, duration);
  }
  async function addToCart() {
    if (addInFlight.current || addDisabled) return;
    addInFlight.current = true;
    resetAddFeedback();
    const attempt = addAttempt.current;
    submittedAttempt.current = attempt;
    let result;
    try {
      result = await action.run(() =>
        api("/cart/items", {
          method: "POST",
          body: { variantId: v.id, quantity },
        }),
      );
    } finally {
      addInFlight.current = false;
    }
    const itemCount = result?.data?.itemCount;
    if (!Number.isSafeInteger(itemCount) || itemCount <= 0) return;

    reportCartAddition?.({
      scope: cacheScope,
      itemCount,
      time: performance.now(),
    });
    if (attempt !== addAttempt.current) return;
    setConfirmation({ attempt, visible: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    hideConfirmationAfter(attempt, reduced || document.hidden ? 1350 : 3500);
  }

  const purchaseButton = (
    <button
      ref={actionRef}
      className={`button add-to-bag${showConfirmation ? " add-confirmed" : ""}`}
      aria-label={addLabel}
      aria-describedby={quantityError ? quantityErrorId : undefined}
      disabled={addDisabled}
      onClick={addToCart}
    >
      <span className="add-to-bag-default" aria-hidden="true">
        {action.pending ? "Adding…" : "Add to bag"} <ShoppingBag size={18} />
      </span>
      <span
        className="add-to-bag-success"
        aria-hidden="true"
        onAnimationStart={(event) => {
          const attempt = confirmation?.attempt;
          if (event.animationName !== "add-check-enter" || !confirmation?.visible ||
              feedbackAnimationAttempt.current === attempt) return;
          feedbackAnimationAttempt.current = attempt;
          hideConfirmationAfter(attempt, 1350);
        }}
      >
        Added to your bag <Check key={confirmation?.attempt} size={18} />
      </span>
    </button>
  );
  const purchaseFeedback = (
    <>
      {quantityError && <p className="purchase-quantity-error" id={quantityErrorId}>{quantityError}</p>}
      <ErrorBox error={submittedAttempt.current === addAttempt.current ? action.error : null} />
    </>
  );
  return (
    <main className="container page product-page">
      <Breadcrumbs items={[
        { label: "Home", to: "/" },
        collectionCrumb,
        { label: p.category.name, to: `/products?${queryString({ category: p.category.slug })}` },
        { label: p.name },
      ]} />
      {q.isError && (
        <ErrorBox
          error={{
            message:
              "Product details could not be refreshed. Showing the last loaded information.",
          }}
        />
      )}
      <div className="product-detail">
        <ProductGallery
          key={`${p.id}:${JSON.stringify(p.images)}`}
          product={p}
        />
        <div className="product-description">
          <span className="eyebrow">
            {p.brand} / {p.category.name}
          </span>
          <h1>{p.name}</h1>
          <a href="#reviews" className="detail-rating">
            <span className="stars">★★★★★</span> {p.reviewSummary.averageRating}{" "}
            <span>({p.reviewSummary.ratingCount} ratings)</span>
          </a>
          <div className="detail-price">{money(v.priceVnd)}</div>
          <p className="product-intro">{p.shortDescription}</p>
          {p.tags.length > 0 && (
            <nav className="product-tags" aria-label="Product tags">
              {[...new Set(p.tags)].map((tag) => (
                <Link key={tag} to={`/products?${queryString({ tag })}`}>
                  {tag}
                </Link>
              ))}
            </nav>
          )}
          <div className="variant-picker">
            <span className="field-label">Choose your configuration</span>
            {p.variants.map((item) => (
              <button
                key={item.id}
                className={v.id === item.id ? "active" : ""}
                onClick={() => {
                  setSelected(item.id);
                  setQuantity(1);
                  resetAddFeedback();
                }}
              >
                <span>
                  {Object.entries(item.attributes)
                    .map(([k, val]) => `${val}`)
                    .join(" / ")}
                </span>
                <small>
                  {money(item.priceVnd)}
                  {!item.isAvailable ? " · Sold out" : ""}
                </small>
                {v.id === item.id && <Check size={16} />}
              </button>
            ))}
          </div>
          <span
            className={`availability ${v.isAvailable ? "" : "unavailable"}`}
          >
            <span />
            {v.isAvailable
              ? `${v.stock} in stock · Ready for your next project`
              : "Currently out of stock"}
          </span>
          <div className="buy-row">
            <div className="quantity">
              <button
                aria-label="Decrease quantity"
                disabled={quantity <= 1}
                onClick={() => updateQuantity(quantity - 1)}
              >
                <Minus size={15} />
              </button>
              <input
                aria-label="Quantity"
                aria-invalid={Boolean(quantityError)}
                aria-describedby={quantityError ? quantityErrorId : undefined}
                type="number"
                min="1"
                max={maxAddQuantity}
                value={quantity}
                onChange={(e) =>
                  updateQuantity(Math.max(1, Number(e.target.value)))
                }
              />
              <button
                aria-label="Increase quantity"
                disabled={quantity >= maxAddQuantity}
                onClick={() => updateQuantity(quantity + 1)}
              >
                <Plus size={15} />
              </button>
            </div>
            <div className="buy-action-slot" ref={slotRef}>
              {!sticky && purchaseButton}
            </div>
          </div>
          <span className="sr-only" role="status">
            {showConfirmation && (
              <span key={confirmation.attempt}>Added to your bag</span>
            )}
          </span>
          {sticky ? (
            <MobilePurchaseBar
              variant={v}
              quantity={quantity}
              action={purchaseButton}
              feedback={purchaseFeedback}
            />
          ) : purchaseFeedback}
          {confirmation && (
            <Link className="text-link" to="/cart">
              View your bag <ArrowRight size={15} />
            </Link>
          )}
          <div className="product-assurances">
            <span>
              <Truck size={17} />
              30,000₫ delivery across Vietnam
            </span>
            <span>
              <Layers size={17} />
              Earn points with every order
            </span>
          </div>
          <ProductSpecifications product={p} variant={v} />
        </div>
      </div>
      <section id="reviews" className="reviews">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FROM THE COMMUNITY</span>
            <h2>Thoughts, shared.</h2>
          </div>
          <span>{p.reviewSummary.commentCount} comments · Live updates</span>
        </div>
        <div className="review-layout">
          <div>
            <ErrorBox error={comments.error} />
            <PagedResults
              query={comments}
              page={commentPage}
              filterKey={slug}
              onChange={setCommentPage}
            >
              {comments.data?.data.map((c) => (
                <article className="comment" key={c.id}>
                  <div className="avatar">{c.authorName[0]?.toUpperCase()}</div>
                  <div>
                    <strong>{c.authorName}</strong>
                    <time>
                      {new Date(c.createdAt).toLocaleDateString("en-GB")}
                    </time>
                    <p>{c.body}</p>
                  </div>
                </article>
              ))}
              {comments.data?.data.length === 0 && (
                <p className="muted">Be the first to share your thoughts.</p>
              )}
            </PagedResults>
          </div>
          <div className="panel">
            <h3>Join the conversation</h3>
            <p className="muted">
              Questions, first impressions, or your experience.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  fd = new FormData(form);
                const r = await commentAction.run(() =>
                  api(`/products/${slug}/comments`, {
                    method: "POST",
                    body: {
                      body: fd.get("body"),
                      ...(!user ? { guestName: fd.get("guestName") } : {}),
                    },
                  }),
                );
                if (r) form.reset();
              }}
            >
              {!user && (
                <Field
                  label="Your name"
                  name="guestName"
                  required
                  maxLength="100"
                />
              )}
              <Field label="Your comment">
                <textarea
                  name="body"
                  required
                  minLength="2"
                  maxLength="3000"
                  rows="4"
                />
              </Field>
              <ErrorBox error={commentAction.error} />
              <button
                className="button secondary"
                disabled={commentAction.pending}
              >
                Post comment <ArrowUpRight size={15} />
              </button>
            </form>
            <ProductRating key={p.id + ":" + (user?.id ?? "guest")} slug={slug} canRate={user?.role === "CUSTOMER"} />
          </div>
        </div>
      </section>
    </main>
  );
}
export function Cart() {
  const q = useData("/cart"),
    action = useAction();
  const cart = q.data?.data;
  const setQuantity = (item, quantity) =>
    action.run(async () => {
      try {
        return await api(`/cart/items/${item.id}`, {
          method: "PATCH",
          body: { quantity },
        });
      } catch (error) {
        if (error.code === "INSUFFICIENT_STOCK") await q.refetch();
        throw error;
      }
    });
  if (q.isPending) return <Loading />;
  return (
    <main className="container page">
      <PageTitle
        eyebrow="GOOD CHOICES START HERE"
        title="Your bag."
        action={
          <Link className="text-link" to="/products">
            Keep exploring <ArrowUpRight size={16} />
          </Link>
        }
      />
      <ErrorBox error={q.error || action.error} />
      {cart?.items.length ? (
        <div className="cart-layout">
          <div>
            {cart.items.map((i) => (
              <div className="cart-item" key={i.id}>
                <Link to={`/products/${i.slug}`}>
                  <img src={i.imageUrl} alt={i.name} />
                </Link>
                <div className="cart-item-info">
                  <Link to={`/products/${i.slug}`}>
                    <h3>{i.name}</h3>
                  </Link>
                  <small>{Object.values(i.attributes).join(" / ")}</small>
                  <span>{money(i.unitPriceVnd)}</span>
                  {cartItemStockNotice(i) && <small className="danger">{cartItemStockNotice(i)}</small>}
                  <div className="quantity">
                    <button
                      aria-label={`Decrease ${i.name}`}
                      disabled={
                        action.pending || i.quantity <= 1 || i.availableStock === 0
                      }
                      onClick={() =>
                        setQuantity(i, Math.min(i.quantity - 1, i.availableStock))
                      }
                    >
                      <Minus size={14} />
                    </button>
                    <span>{i.quantity}</span>
                    <button
                      aria-label={`Increase ${i.name}`}
                      disabled={
                        action.pending || i.quantity >= Math.min(i.availableStock, maxCartItemQuantity)
                      }
                      onClick={() => setQuantity(i, i.quantity + 1)}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
                <div className="cart-item-total">
                  <strong>{money(i.lineTotalVnd)}</strong>
                  <button
                    className="icon-button"
                    aria-label={`Remove ${i.name}`}
                    disabled={action.pending}
                    onClick={() =>
                      action.run(() =>
                        api(`/cart/items/${i.id}`, { method: "DELETE" }),
                      )
                    }
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <aside className="panel cart-summary">
            <h2>A great start.</h2>
            <Totals quote={cart} />
            <p className="fine-print">
              Apply discount codes and points at checkout.
            </p>
            {!cart.items.some(cartItemStockNotice) && (
              <Link className="button full" to="/checkout">
                Continue to checkout <ArrowRight size={17} />
              </Link>
            )}
            <div className="secure-note">
              <Lock size={14} />
              Guest checkout is always welcome.
            </div>
          </aside>
        </div>
      ) : (
        <Empty title="A little room for possibility.">
          Your bag is empty. Find something worth building around.
        </Empty>
      )}
    </main>
  );
}
function CheckoutItems({ items }) {
  return items.map((i) => (
    <div className="checkout-item" key={i.id}>
      <img src={i.imageUrl} alt={i.name} />
      <div>
        <strong>{i.name}</strong>
        <small>
          {i.sku} · Qty {i.quantity}
        </small>
        <small>{Object.values(i.attributes).join(" / ")}</small>
      </div>
      <span>{money(i.lineTotalVnd)}</span>
    </div>
  ));
}
const emptyCheckoutAddress = {
  recipientName: "",
  phone: "",
  line1: "",
  ward: "",
  district: "",
  city: "",
  country: "VN",
};
function checkoutIdempotencyKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function pendingCheckoutKey(cartId) {
  if (!cartId) return null;
  try {
    const key = sessionStorage.getItem(`obsidian-checkout:${cartId}`);
    return /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(key)
      ? key
      : null;
  } catch {
    return null;
  }
}

function savePendingCheckout(cartId, key) {
  try {
    sessionStorage.setItem(`obsidian-checkout:${cartId}`, key);
  } catch {
    // The in-page retry remains available when browser storage is blocked.
  }
}

function clearPendingCheckout(cartId, key) {
  try {
    if (pendingCheckoutKey(cartId) === key)
      sessionStorage.removeItem(`obsidian-checkout:${cartId}`);
  } catch {
    // Browser storage can become unavailable during checkout.
  }
}

export function Checkout() {
  const cartQ = useData("/cart");
  const currentCartId = cartQ.data?.data.id;
  const [lastCartId, setLastCartId] = useState(null);
  if (currentCartId && currentCartId !== lastCartId) setLastCartId(currentCartId);
  // The layout remounts Checkout on session changes. Keep the same form on
  // transient cart failures within that session so an in-page retry can finish.
  const cartId = currentCartId ?? lastCartId;
  return <CheckoutForm key={cartId ?? "cart-loading"} cartId={cartId} cartQ={cartQ} />;
}

function CheckoutForm({ cartId, cartQ }) {
  const cart = cartQ.data?.data;
  const mounted = useRef(false);
  const addressSet = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const { user } = useSession(),
    addresses = useData("/me/addresses", {
      enabled: user?.role === "CUSTOMER",
    }),
    [step, setStep] = useState(0),
    [buyer, setBuyer] = useState({ fullName: "", email: "" }),
    [address, setAddress] = useState(emptyCheckoutAddress),
    [coupon, setCoupon] = useState(""),
    [appliedCoupon, setAppliedCoupon] = useState(""),
    [points, setPoints] = useState(0),
    [paymentToken, setPaymentToken] = useState(""),
    [review, setReview] = useState(null),
    [recoveryKey, setRecoveryKey] = useState(() => pendingCheckoutKey(cartId)),
    [checkPrevious, setCheckPrevious] = useState(() => Boolean(recoveryKey)),
    [recoveryNotice, setRecoveryNotice] = useState(null);
  const validPaymentToken =
    paymentToken === "DEMO-APPROVE" || paymentToken === "DEMO-DECLINE";
  const action = useAction(),
    navigate = useNavigate();
  useEffect(() => {
    if (user) setBuyer({ fullName: user.fullName, email: user.email });
  }, [user?.id]);
  const quote = useScopedQuery({
    queryKey: [
      "checkout-quote",
      cart?.id,
      cart?.items.map((item) => [
        item.variantId,
        item.name,
        item.sku,
        item.attributes,
        item.quantity,
        item.unitPriceVnd,
      ]),
      user?.id,
      appliedCoupon,
      points,
    ],
    queryFn: ({ signal }) =>
      api("/checkout/quote", {
        method: "POST",
        signal,
        body: {
          couponCode: appliedCoupon || undefined,
          pointsToRedeem: points,
        },
      }),
    enabled: !!cart?.items.length,
    retry: false,
    staleTime: 0,
  });
  const denied = [
    cartQ.error,
    addresses.error,
    quote.error,
    action.error,
  ].find(isAuthorizationError);
  useEffect(() => {
    if (denied) {
      setAddress(emptyCheckoutAddress);
      addressSet.current = false;
      setReview(null);
      setStep(0);
    }
  }, [denied]);
  useEffect(() => {
    const a = addresses.data?.data.find((a) => a.isDefault);
    if (!denied && a && !addressSet.current) {
      addressSet.current = true;
      setAddress({
        recipientName: a.recipientName,
        phone: a.phone || "",
        line1: a.line1,
        ward: a.ward,
        district: a.district,
        city: a.city,
        country: a.country,
      });
    }
  }, [addresses.data, denied]);
  const chooseAddress = (value) => {
    addressSet.current = true;
    setAddress(value);
  };
  const startReview = () => {
    const snapshot = quote.data.data;
    action.clearError();
    setReview({
      quote: snapshot,
      key: recoveryKey ?? checkoutIdempotencyKey(),
      body: {
        ...(!user ? { buyer } : {}),
        shippingAddress: address,
        couponCode: appliedCoupon || undefined,
        pointsToRedeem: points,
        paymentMethod: "DEMO",
        demoPaymentToken: paymentToken,
        reviewedQuote: snapshot.quoteFingerprint,
      },
      buyerEmail: user?.email ?? buyer.email,
      uncertain: false,
    });
    setStep(3);
  };
  const finishCheckout = (key, receiptToken) => {
    clearPendingCheckout(cartId, key);
    navigate(receiptHref(receiptToken), { replace: true });
  };
  const recover = async () => {
    const result = await action.run(() =>
      api("/checkout/recovery", {
        method: "POST",
        headers: { "Idempotency-Key": recoveryKey },
      }),
    );
    if (!mounted.current || !result) return;
    if (result.data.state === "complete") {
      finishCheckout(recoveryKey, result.data.receiptToken);
      return;
    }
    if (result.data.state === "expired") {
      clearPendingCheckout(cartId, recoveryKey);
      setRecoveryKey(null);
      setRecoveryNotice("Your order was placed. This receipt has expired. Sign in to view your order history.");
    } else {
      // A delayed original submission may still arrive. Keep the same key.
      setRecoveryNotice("No completed order was found. Review your bag before submitting again.");
    }
    setStep(0);
    setCheckPrevious(false);
  };
  const submit = async () => {
    savePendingCheckout(cartId, review.key);
    setRecoveryKey(review.key);
    const result = await action.run(async () => {
      try {
        return await api("/checkout/orders", {
          method: "POST",
          headers: { "Idempotency-Key": review.key },
          body: review.body,
        });
      } catch (error) {
        if ([
          "QUOTE_CHANGED",
          "INVALID_COUPON",
          "INVALID_POINTS",
          "EMPTY_CART",
          "INSUFFICIENT_STOCK",
        ].includes(error.code)) {
          await Promise.all([cartQ.refetch(), quote.refetch()]);
          setReview(null);
          setStep(2);
        } else if (error.code === "IDEMPOTENCY_CONFLICT") {
          setReview(null);
          setCheckPrevious(true);
        } else if (error.code === "PAYMENT_FAILED") {
          setReview({ ...review, uncertain: false });
        } else if (!error.status || error.status >= 500 || review.uncertain) {
          setReview({ ...review, uncertain: true });
        }
        throw error;
      }
    });
    if (mounted.current && result)
      finishCheckout(review.key, result.data.receiptToken);
  };
  if (denied)
    return (
      <main className="container page">
        <ErrorBox error={denied} />
      </main>
    );
  if (cartQ.isPending && !review) return <Loading />;
  if (checkPrevious)
    return (
      <main className="container page">
        <PageTitle title="Check your previous checkout" />
        <ErrorBox error={action.error} />
        <p>Check whether your order was placed before continuing.</p>
        <button className="button" onClick={recover} disabled={action.pending}>
          {action.pending ? "Checking…" : "Check order status"}
        </button>
      </main>
    );
  if (!cart?.items.length && !review)
    return (
      <main className="container page">
        <ErrorBox error={action.error || cartQ.error} />
        {recoveryNotice && (
          <p className="status-message" role="status">{recoveryNotice}</p>
        )}
        <Empty title="Your bag is empty" />
      </main>
    );
  const displayedQuote = review?.quote || quote.data?.data;
  const reviewedAddress = review?.body.shippingAddress;
  const stockChanged = quote.data?.data.cart.items.some(
    (item) => item.availableStock < item.quantity,
  );
  return (
    <main className="container page checkout-page">
      <PageTitle eyebrow="ONE STEP CLOSER" title="Make it yours." />
      <ol className="checkout-steps">
        {["Your bag", "Delivery", "Payment", "Review"].map((s, n) => (
          <li
            className={step === n ? "active" : step > n ? "done" : ""}
            key={s}
          >
            <span>{step > n ? <Check size={15} /> : n + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <div className="checkout-layout">
        <section className="panel checkout-form">
          <ErrorBox error={action.error} />
          {recoveryNotice && (
            <p className="status-message" role="status">{recoveryNotice}</p>
          )}
          {step === 0 && (
            <>
              <h2>A final look at your bag</h2>
              <CheckoutItems items={cart.items} />
              <Link className="text-link" to="/cart">
                Edit bag
              </Link>
              <button className="button full" onClick={() => setStep(1)}>
                Continue to delivery <ArrowRight size={16} />
              </button>
            </>
          )}
          {step === 1 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setStep(2);
              }}
            >
              <h2>Where should it go?</h2>
              {!user && (
                <>
                  <p className="muted">
                    No account needed. Your order will be saved to your email.
                  </p>
                  <div className="form-grid">
                    <Field
                      label="Full name"
                      required
                      value={buyer.fullName}
                      onChange={(e) =>
                        setBuyer({ ...buyer, fullName: e.target.value })
                      }
                    />
                    <Field
                      label="Email address"
                      type="email"
                      required
                      value={buyer.email}
                      onChange={(e) =>
                        setBuyer({ ...buyer, email: e.target.value })
                      }
                    />
                  </div>
                </>
              )}
              {!!addresses.data?.data.length && (
                <Field label="Saved delivery address">
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const a = addresses.data.data.find(
                        (a) => a.id === e.target.value,
                      );
                      if (a)
                        chooseAddress({
                          recipientName: a.recipientName,
                          phone: a.phone || "",
                          line1: a.line1,
                          ward: a.ward,
                          district: a.district,
                          city: a.city,
                          country: "VN",
                        });
                    }}
                  >
                    <option value="">
                      Choose an address or enter one below
                    </option>
                    {addresses.data.data.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.line1}, {a.city}
                        {a.isDefault ? " (default)" : ""}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <AddressFields value={address} onChange={chooseAddress} />
              <p className="fine-print">
                Delivery within Vietnam · Flat rate 30,000₫
              </p>
              <div className="form-actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setStep(0)}
                >
                  Back
                </button>
                <button className="button">
                  Continue to payment <ArrowRight size={16} />
                </button>
              </div>
            </form>
          )}
          {step === 2 && (
            <>
              <h2>A few finishing touches.</h2>
              <div className="sandbox-banner">
                <ShieldCheck />
                <div>
                  <strong>Sandbox payment</strong>
                  <p>Use only the test codes below. Do not enter card details.</p>
                </div>
              </div>
              <Field
                label="Test payment code"
                hint="Enter DEMO-APPROVE to simulate approval or DEMO-DECLINE to simulate a decline."
                value={paymentToken}
                maxLength={12}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) =>
                  setPaymentToken(e.target.value.trim().toUpperCase())
                }
              />
              <form
                className="coupon-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  setAppliedCoupon(coupon.toUpperCase());
                }}
              >
                <Field
                  label="Discount code"
                  value={coupon}
                  maxLength="5"
                  placeholder="e.g. HELLO"
                  onChange={(e) => setCoupon(e.target.value.toUpperCase())}
                />
                <button className="button secondary">Apply</button>
              </form>
              {quote.data?.data.coupon && (
                <p
                  className={quote.data.data.coupon.valid ? "saving" : "danger"}
                >
                  {quote.data.data.coupon.message}
                  {quote.data.data.coupon.valid &&
                    ` You save ${money(quote.data.data.coupon.discountVnd)}.`}
                </p>
              )}
              {appliedCoupon && (
                <button
                  className="text-link"
                  onClick={() => {
                    setCoupon("");
                    setAppliedCoupon("");
                  }}
                >
                  Remove code
                </button>
              )}
              {user ? (
                <Field
                  label={`Use your points · ${user.pointsBalance} available`}
                  hint="1 point = 1,000₫. Points earned today are ready for your next order."
                  type="number"
                  min="0"
                  max={user.pointsBalance}
                  value={points}
                  onChange={(e) => setPoints(Number(e.target.value))}
                />
              ) : (
                <p className="fine-print">
                  <Link to="/login?returnTo=/checkout">Sign in</Link> to use
                  points from previous orders.
                </p>
              )}
              <ErrorBox error={quote.error} />
              {stockChanged && (
                <p className="danger">
                  Some items are no longer available at the selected quantities.{" "}
                  <Link to="/cart">Edit bag</Link>.
                </p>
              )}
              <div className="form-actions">
                <button className="button secondary" onClick={() => setStep(1)}>
                  Back
                </button>
                <button
                  className="button"
                  disabled={
                    !validPaymentToken ||
                    !quote.data ||
                    quote.isFetching ||
                    !!quote.error ||
                    stockChanged ||
                    quote.data?.data.coupon?.valid === false
                  }
                  onClick={startReview}
                >
                  Review order <ArrowRight size={16} />
                </button>
              </div>
            </>
          )}
          {review && (
            <>
              <h2>Everything in its place.</h2>
              <CheckoutItems items={review.quote.cart.items} />
              <div className="review-delivery">
                <h3>Deliver to</h3>
                <strong>{reviewedAddress.recipientName}</strong>
                <p>
                  {reviewedAddress.line1}, {reviewedAddress.ward}, {reviewedAddress.district}
                  <br />
                  {reviewedAddress.city}, Vietnam
                  <br />
                  {reviewedAddress.phone}
                </p>
                <p>{review.buyerEmail}</p>
              </div>
              <p className="muted">
                Payment: Sandbox · {review.body.demoPaymentToken}
              </p>
              <p className="fine-print">
                {review.uncertain
                  ? "We could not confirm the result. Retry to check this same order."
                  : "If your bag or totals change, you will need to review the order again."}
              </p>
              <div className="form-actions">
                <button
                  className="button secondary"
                  disabled={action.pending || review.uncertain}
                  onClick={() => {
                    action.clearError();
                    setReview(null);
                    setStep(2);
                    void quote.refetch();
                  }}
                >
                  Back
                </button>
                <button
                  className="button"
                  disabled={action.pending}
                  onClick={submit}
                >
                  {action.pending
                    ? "Placing your order…"
                    : review.uncertain
                      ? "Retry this order"
                      : "Place order & pay"}
                  <ArrowUpRight size={17} />
                </button>
              </div>
            </>
          )}
        </section>
        <aside className="panel cart-summary">
          <span className="eyebrow">YOUR NEXT SETUP</span>
          <h2>Order summary</h2>
          <span className="muted">
            {(displayedQuote?.cart || cart).itemCount} items
          </span>
          <Totals quote={displayedQuote || cart} />
          {displayedQuote && (
            <p className="points-note">
              Earn {displayedQuote.estimatedEarnedPoints} points with this
              order.
            </p>
          )}
          <div className="secure-note">
            <Lock size={14} />
            Calculated securely on our server.
          </div>
        </aside>
      </div>
    </main>
  );
}
export function Success() {
  const receipt = readReceiptToken(useLocation());
  const path = "/checkout/receipts";
  const q = useData(path, {
    enabled: !!receipt,
    queryKey: [path, receipt],
    queryFn: ({ signal }) => api(path, { signal, headers: { "X-Receipt-Token": receipt } }),
  });
  const order = q.data?.data;
  if (receipt && q.isPending) return <Loading />;
  if (!receipt || q.isError || !order?.orderNumber) {
    return (
      <main className="container page">
        <PageTitle title="Order receipt unavailable">
          {!receipt && "Open the receipt link for your order or check your order history."}
        </PageTitle>
        {receipt && (
          <ErrorBox error={q.error ?? { message: "Unable to load this receipt." }} />
        )}
        <Link className="button secondary" to="/account/orders">
          View order history
        </Link>
      </main>
    );
  }
  return (
    <main className="container page">
      <div className="success-heading">
        <div className="success-icon">
          <Check size={32} />
        </div>
        <span className="eyebrow">A GREAT CHOICE.</span>
        <h1>Order placed</h1>
        <p>We've queued an email with your order details.</p>
        <strong>{order.orderNumber}</strong>
      </div>
      <OrderContent order={order} />
      <div className="center-actions">
        <Link className="button" to="/products">
          Keep exploring <ArrowUpRight size={16} />
        </Link>
        <Link className="button secondary" to="/account/orders">
          View order history
        </Link>
      </div>
    </main>
  );
}
