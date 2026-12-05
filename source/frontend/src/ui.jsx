import React, { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, Navigate, Outlet } from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  TriangleAlert,
  ShoppingBag,
  Package,
  Star,
  X,
} from "lucide-react";
import { useSession, money, date, productDetailPath, productDetailQuery } from "./api";
import { ProductQuickView } from "./product-quick-view";
export { useSession };
const loadingMessage = "Loading your next setup…";
export function Breadcrumbs({ items }) {
  return (
    <nav className="breadcrumb" aria-label="Breadcrumb">
      <ol>
        {items.map(({ label, to, onClick }, index) => (
          <li key={index}>
            {index > 0 && <ChevronRight size={13} aria-hidden="true" />}
            {to ? (
              <Link to={to} onClick={onClick}>{label}</Link>
            ) : (
              <span aria-current="page">{label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" />
      <span>{loadingMessage}</span>
    </div>
  );
}
export function ErrorBox({ error }) {
  if (!error) return null;
  return (
    <div className="error-box" role="alert">
      <TriangleAlert size={18} />
      <div>
        {error.message}
        {error.details?.map((d, i) => (
          <small key={i}>
            {d.field}: {d.reason}
          </small>
        ))}
      </div>
    </div>
  );
}
export function Notice({ children }) {
  return (
    <div className="notice" role="status">
      <Check size={17} aria-hidden="true" />
      {children}
    </div>
  );
}
export function Empty({
  title = "Nothing here yet",
  children,
  link = "/products",
  label = "Explore products",
}) {
  return (
    <div className="empty">
      <Package size={36} />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      <Link className="button" to={link}>
        {label}
        <ArrowRight size={16} />
      </Link>
    </div>
  );
}
export function PageTitle({ eyebrow, title, children, action }) {
  return (
    <div className="page-title">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  );
}
export function Pagination({ meta, onChange, label = "Pagination", disabled = false }) {
  if (!meta) return null;
  const pages = [
    ...new Set([
      1,
      ...Array.from({ length: 5 }, (_, i) => meta.page - 2 + i).filter(
        (n) => n >= 1 && n <= meta.totalPages,
      ),
      meta.totalPages,
    ]),
  ].sort((a, b) => a - b);
  return (
    <nav className="pagination" aria-label={label}>
      <button
        type="button"
        aria-label="Previous page"
        disabled={disabled || meta.page <= 1}
        onClick={(event) => onChange?.(meta.page - 1, event.detail === 0)}
      >
        <ChevronLeft size={16} />
      </button>
      {pages.map((n, i) => (
        <React.Fragment key={n}>
          {i > 0 && n - pages[i - 1] > 1 && <span>…</span>}
          <button
            type="button"
            aria-label={`Page ${n}`}
            aria-current={meta.page === n ? "page" : undefined}
            disabled={disabled}
            className={meta.page === n ? "selected" : ""}
            onClick={(event) => {
              if (meta.page !== n) onChange?.(n, event.detail === 0);
            }}
          >
            {n}
          </button>
        </React.Fragment>
      ))}
      <button
        type="button"
        aria-label="Next page"
        disabled={disabled || meta.page >= meta.totalPages}
        onClick={(event) => onChange?.(meta.page + 1, event.detail === 0)}
      >
        <ChevronRight size={16} />
      </button>
      <span className="page-count">{meta.totalItems} results</span>
    </nav>
  );
}
const maxProductPrefetches = 2;
let activeProductPrefetches = 0;

function useProductLinkPrefetch(slug) {
  const client = useQueryClient();
  const timer = useRef(null);
  function cancel() {
    clearTimeout(timer.current);
    timer.current = null;
  }
  useEffect(() => cancel, [slug]);

  function schedule() {
    if (timer.current !== null) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      const connection = navigator.connection;
      if (!navigator.onLine || connection?.saveData ||
          ["slow-2g", "2g"].includes(connection?.effectiveType) ||
          activeProductPrefetches >= maxProductPrefetches) return;
      const options = productDetailQuery(slug);
      const fetchStatus = client.getQueryState(options.queryKey)?.fetchStatus;
      if (fetchStatus && fetchStatus !== "idle") return;
      activeProductPrefetches += 1;
      void client.prefetchQuery(options).finally(() => {
        activeProductPrefetches -= 1;
      });
    }, 220);
  }

  return {
    onPointerEnter: (event) => {
      if (event.pointerType === "mouse") schedule();
    },
    onPointerLeave: (event) => {
      if (!event.currentTarget.matches(":focus-visible")) cancel();
    },
    onFocus: (event) => {
      if (event.currentTarget.matches(":focus-visible")) schedule();
    },
    onBlur: (event) => {
      if (!event.currentTarget.matches(":hover")) cancel();
    },
  };
}
export function ProductCard({ product: p, linkState, onOpen }) {
  const prefetch = useProductLinkPrefetch(p.slug);
  const [viewOpen, setViewOpen] = useState(false);
  const trigger = useRef(null);
  const nameId = React.useId();
  return (
    <div className="product-card-frame">
      <Link
        className="product-card"
        to={productDetailPath(p.slug)}
        state={linkState}
        onClick={onOpen}
        {...prefetch}
      >
        <div className="product-image">
          <img
            src={p.thumbnailUrl}
            alt={p.imageDetails?.[0]?.alt || p.name}
            loading="lazy"
          />
          <span className="product-arrow">
            <ArrowUpRight size={19} />
          </span>
          {!p.variants.some((v) => v.isAvailable) && (
            <span className="stock-label">Sold out</span>
          )}
        </div>
        <div className="product-info">
          <div className="product-meta">
            <span>{p.category.name}</span>
            <span className="rating">
              <Star size={12} />
              {p.reviewSummary.averageRating.toFixed(1)}
            </span>
          </div>
          <h3 id={nameId}>{p.name}</h3>
          <p>{p.shortDescription}</p>
          <div className="product-price">
            <span>
              <small>From </small>
              {money(p.minPriceVnd)}
            </span>
            <span className="variant-count">{p.variants.length} options</span>
          </div>
        </div>
      </Link>
      <button
        ref={trigger}
        className="quick-view-trigger"
        type="button"
        aria-describedby={nameId}
        aria-haspopup="dialog"
        onClick={() => setViewOpen(true)}
      >
        <span>Quick view</span>
      </button>
      {viewOpen && (
        <ProductQuickView
          slug={p.slug}
          linkState={linkState}
          onOpen={onOpen}
          openerRef={trigger}
          onDismiss={() => setViewOpen(false)}
        />
      )}
    </div>
  );
}
export function ProductGrid({ products, linkState, onProductOpen }) {
  return (
    <div className="product-grid">
      {products.map((p) => (
        <ProductCard
          key={p.id}
          product={p}
          linkState={linkState}
          onOpen={onProductOpen}
        />
      ))}
    </div>
  );
}
export function ProductGridSkeleton({ count }) {
  return (
    <>
      <p className="sr-only" role="status">
        {loadingMessage}
      </p>
      <div className="product-grid store-skeleton" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <div key={index}>
            <div className="product-image skeleton-block" />
            <div className="product-info">
              <div className="skeleton-line" />
              <div className="skeleton-line" />
              <div className="skeleton-line" />
              <div className="skeleton-line" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
export function ProductDetailSkeleton({ breadcrumbs }) {
  return (
    <main className="container page">
      <p className="sr-only" role="status">
        {loadingMessage}
      </p>
      <Breadcrumbs items={breadcrumbs} />
      <div className="product-detail store-skeleton" aria-hidden="true">
        <div className="gallery">
          <div className="main-product-image skeleton-block" />
          <div className="thumbnails">
            <div className="skeleton-block" />
            <div className="skeleton-block" />
            <div className="skeleton-block" />
          </div>
        </div>
        <div className="skeleton-detail-info">
          <div className="skeleton-line" />
          <div className="skeleton-line" />
          <div className="skeleton-line" />
          <div className="skeleton-line" />
        </div>
      </div>
    </main>
  );
}
export function Status({ value }) {
  return (
    <span className={`status status-${value}`}>
      {value?.replaceAll("_", " ")}
    </span>
  );
}
export function Field({ label, children, hint, ...props }) {
  const fieldId = React.useId(),
    labelId = `${fieldId}-label`,
    hintId = `${fieldId}-hint`;
  const attrs = {
    id: fieldId,
    "aria-labelledby": labelId,
    "aria-describedby": hint ? hintId : undefined,
  };
  return (
    <label className="field" htmlFor={fieldId}>
      <span id={labelId}>{label}</span>
      {children ? (
        React.cloneElement(children, attrs)
      ) : (
        <input {...attrs} {...props} />
      )}
      {hint && <small id={hintId}>{hint}</small>}
    </label>
  );
}
export function AddressFields({
  value,
  onChange,
  registration = false,
  phoneOptional = false,
}) {
  const fields = registration
    ? [
        ["line1", "Street address"],
        ["ward", "Ward"],
        ["district", "District"],
        ["city", "City"],
      ]
    : [
        ["recipientName", "Recipient name"],
        ["phone", "Phone number"],
        ["line1", "Street address"],
        ["ward", "Ward"],
        ["district", "District"],
        ["city", "City"],
      ];
  return (
    <div className="form-grid">
      {fields.map(([key, label]) => (
        <Field
          key={key}
          label={label}
          value={value[key] || ""}
          required={key !== "phone" || !phoneOptional}
          hint={key === "phone" && phoneOptional ? "Optional" : undefined}
          onChange={(e) =>
            onChange({ ...value, [key]: e.target.value, country: "VN" })
          }
          autoComplete={
            key === "phone"
              ? "tel"
              : key === "line1"
                ? "address-line1"
                : undefined
          }
        />
      ))}
    </div>
  );
}
export function Totals({ quote: q }) {
  if (!q) return null;
  return (
    <dl className="totals">
      <div>
        <dt>Subtotal</dt>
        <dd>{money(q.subtotalVnd)}</dd>
      </div>
      <div>
        <dt>Shipping</dt>
        <dd>{money(q.shippingFeeVnd ?? 30000)}</dd>
      </div>
      <div>
        <dt>Tax</dt>
        <dd>{money(q.taxVnd)}</dd>
      </div>
      {!!q.couponDiscountVnd && (
        <div className="saving">
          <dt>Discount code</dt>
          <dd>−{money(q.couponDiscountVnd)}</dd>
        </div>
      )}
      {!!q.pointsDiscountVnd && (
        <div className="saving">
          <dt>Points redeemed</dt>
          <dd>−{money(q.pointsDiscountVnd)}</dd>
        </div>
      )}
      <div className="total">
        <dt>Total</dt>
        <dd>
          {money(q.totalPayableVnd ?? q.totalPaidVnd ?? q.subtotalVnd + 30000)}
        </dd>
      </div>
    </dl>
  );
}
export function OrderContent({ order: o }) {
  const timeline = o.statusHistory.toSorted(
    (a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt),
  );
  return (
    <div className="order-layout">
      <div>
        <div className="panel">
          <div className="section-heading">
            <h2>Order items</h2>
            <Status value={o.status} />
          </div>
          {o.items.map((i) => (
            <div className="order-item" key={i.id || i.sku}>
              <img src={i.imageUrl || i.thumbnailUrl} alt={i.name} />
              <div>
                <strong>{i.name}</strong>
                <small>
                  {i.sku} · Quantity {i.quantity}
                </small>
                <small>{money(i.unitPriceVnd)} each</small>
              </div>
              <strong>{money(i.lineTotalVnd)}</strong>
            </div>
          ))}
        </div>
        <div className="panel">
          <h2>Order timeline</h2>
          <ol className="timeline">
            {timeline.map((s) => (
              <li key={s.id || s.status}>
                <span className="timeline-dot" />
                <strong>{s.status}</strong>
                <time>{date(s.changedAt)}</time>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <aside>
        <div className="panel">
          <h2>Payment summary</h2>
          <Totals quote={o} />
          <p className="fine-print">Sandbox payment · No real charge</p>
          <span className="points-note">
            +{o.pointsEarned} points earned for your next order
          </span>
        </div>
        <div className="panel">
          <h2>Delivery details</h2>
          <strong>{o.shippingAddress.recipientName}</strong>
          <p>
            {o.shippingAddress.line1}
            <br />
            {o.shippingAddress.ward}, {o.shippingAddress.district}
            <br />
            {o.shippingAddress.city}, Vietnam
          </p>
          <p>
            {o.shippingAddress.phone}
            <br />
            {o.buyerEmail}
          </p>
        </div>
      </aside>
    </div>
  );
}
export function Guard({ admin = false }) {
  const s = useSession(),
    loc = useLocation();
  if (s.isPending) return <Loading />;
  if (!s.user)
    return (
      <Navigate
        to={`/login?returnTo=${encodeURIComponent(loc.pathname)}`}
        replace
      />
    );
  if (s.user.role !== (admin ? "ADMIN" : "CUSTOMER"))
    return (
      <Empty
        title="This page is for a different account"
        link={s.user.role === "ADMIN" ? "/admin" : "/account"}
        label="Go to your account"
      />
    );
  return <Outlet />;
}
export class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <main className="container">
        <Empty
          title="Something interrupted this page"
          link="/"
          label="Back to home"
        >
          Please refresh the page to try again.
        </Empty>
      </main>
    ) : (
      this.props.children
    );
  }
}
