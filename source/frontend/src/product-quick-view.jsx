import React from "react";
import { ArrowUpRight, X } from "lucide-react";
import { Link } from "react-router-dom";
import { money, productDetailPath, useProductDetail } from "./api";
import { ProductGallery } from "./product-gallery";
import { StoreDialog } from "./store-dialog";
import "./product-quick-view.css";

function QuickViewProduct({ product }) {
  const available = product.variants.some((variant) => variant.isAvailable);

  return (
    <div className="quick-view-layout">
      <ProductGallery
        key={JSON.stringify(product.images)}
        product={product}
        allowLightbox={false}
      />
      <section className="quick-view-description">
        <span className="eyebrow">{product.brand}</span>
        <h2>{product.name}</h2>
        <p>{product.shortDescription}</p>
        {typeof product.minPriceVnd === "number" && (
          <p className="quick-view-price">From {money(product.minPriceVnd)}</p>
        )}
        <span className={`availability${available ? "" : " unavailable"}`}>
          <span />
          {available ? "In stock" : "Out of stock"}
        </span>
        {product.variants.length > 0 && (
          <>
            <h3>Configurations</h3>
            <ul className="quick-view-variants">
              {product.variants.map((variant) => (
                <li key={variant.id}>
                  <span>
                    {Object.values(variant.attributes ?? {})
                      .filter(Boolean)
                      .join(" / ") || variant.sku}
                  </span>
                  <small>
                    {money(variant.priceVnd)} ·{" "}
                    {variant.isAvailable ? "In stock" : "Sold out"}
                  </small>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

export function ProductQuickView({
  slug,
  linkState,
  onOpen,
  openerRef,
  onDismiss,
}) {
  const query = useProductDetail(slug);
  const product = query.data?.data;
  const unavailable = product === null;

  return (
    <StoreDialog
      label="Product quick view"
      className="quick-view"
      openerRef={openerRef}
      onDismiss={onDismiss}
    >
      <header className="quick-view-header">
        <strong>Product quick view</strong>
        <button
          className="icon-button"
          type="button"
          aria-label="Close quick view"
          onClick={onDismiss}
        >
          <X size={22} aria-hidden="true" />
        </button>
      </header>
      <div className="quick-view-body">
        {query.isPending && (
          <>
            <div
              className="quick-view-layout store-skeleton"
              aria-hidden="true"
            >
              <div className="main-product-image skeleton-block" />
              <div className="skeleton-detail-info">
                <div className="skeleton-line" />
                <div className="skeleton-line" />
                <div className="skeleton-line" />
                <div className="skeleton-line" />
              </div>
            </div>
            <p className="sr-only" role="status">
              Loading product details…
            </p>
          </>
        )}
        {query.isError ? (
          <p className="quick-view-status" role="alert">
            Product details could not be loaded.
          </p>
        ) : unavailable ? (
          <p className="quick-view-status" role="status">
            This product is no longer available.
          </p>
        ) : (
          product && <QuickViewProduct product={product} />
        )}
      </div>
      {!unavailable && (
        <footer className="quick-view-footer">
          <Link
            className="button"
            to={productDetailPath(slug)}
            state={linkState}
            onClick={onOpen}
          >
            View full details <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </footer>
      )}
    </StoreDialog>
  );
}
