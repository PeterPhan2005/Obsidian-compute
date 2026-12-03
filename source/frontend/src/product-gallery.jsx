import React, { useLayoutEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { StoreDialog } from "./store-dialog";
import "./product-gallery.css";

function GalleryImages({
  product,
  current,
  incoming,
  fading,
  visible,
  incomingLayer,
  onImageError,
}) {
  return (incoming === null ? [current] : [current, incoming]).map((index) => (
    <div
      key={index}
      ref={index === incoming ? incomingLayer : undefined}
      className="gallery-image-layer"
      data-loading={index === incoming && index !== fading ? "" : undefined}
      aria-hidden={index !== visible || undefined}
    >
      <img
        src={product.images[index]}
        alt={product.imageDetails[index]?.alt || product.name}
        onError={() => onImageError?.(index)}
        draggable={false}
      />
    </div>
  ));
}

function GalleryLightbox({
  openerRef,
  onDismiss,
  images,
  index,
  count,
  failed,
  onStep,
}) {
  const [zoomed, setZoomed] = useState(false);
  const viewportRef = useRef(null);
  const gesture = useRef(null);
  const canNavigate = count > 1;

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
    viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
  }, [zoomed]);

  function step(direction) {
    if (!canNavigate) return;
    setZoomed(false);
    onStep(direction);
  }

  function keyDown(event) {
    const viewport = viewportRef.current;
    if (zoomed && event.target === viewport) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    step(event.key === "ArrowRight" ? 1 : -1);
  }

  function pointerDown(event) {
    if (
      event.button !== 0 ||
      gesture.current ||
      (zoomed ? event.pointerType === "touch" : event.pointerType !== "touch")
    )
      return;
    const viewport = event.currentTarget;
    gesture.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
    };
    if (zoomed) viewport.setPointerCapture(event.pointerId);
  }

  function pointerMove(event) {
    const start = gesture.current;
    if (!zoomed || start?.id !== event.pointerId) return;
    event.currentTarget.scrollLeft = start.left + start.x - event.clientX;
    event.currentTarget.scrollTop = start.top + start.y - event.clientY;
  }

  function pointerUp(event) {
    const start = gesture.current;
    if (start?.id !== event.pointerId) return;
    gesture.current = null;
    if (zoomed) return;
    const distance = event.clientX - start.x;
    if (
      Math.abs(distance) >= 48 &&
      Math.abs(distance) > Math.abs(event.clientY - start.y) * 1.2
    )
      step(distance < 0 ? 1 : -1);
  }

  return (
    <StoreDialog
      label="Product image viewer"
      className="gallery-lightbox"
      openerRef={openerRef}
      onDismiss={onDismiss}
      onKeyDown={keyDown}
    >
      <header className="lightbox-toolbar">
        <span role="status">
          Image {index + 1} of {count}
        </span>
        <button
          className="icon-button"
          type="button"
          aria-label="Close image viewer"
          onClick={onDismiss}
        >
          <X size={22} aria-hidden="true" />
        </button>
      </header>
      <div
        className="lightbox-viewport"
        data-zoomed={zoomed || undefined}
        ref={viewportRef}
        tabIndex={zoomed ? 0 : undefined}
        role={zoomed ? "region" : undefined}
        aria-label={zoomed ? "Zoomed image, use arrow keys to pan" : undefined}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onLostPointerCapture={(event) => {
          if (gesture.current?.id === event.pointerId) gesture.current = null;
        }}
      >
        <div
          className="lightbox-stage"
          data-image-error={failed === index || undefined}
        >
          {images}
        </div>
      </div>
      <footer className="lightbox-footer">
        {failed !== null && (
          <p className="lightbox-error" role="status">
            Image {failed + 1} could not be loaded.
          </p>
        )}
        <div className="lightbox-controls">
          <button
            className="icon-button"
            type="button"
            aria-label="Previous image"
            disabled={!canNavigate}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={24} aria-hidden="true" />
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label={zoomed ? "Zoom out" : "Zoom in"}
            onClick={() => setZoomed((value) => !value)}
            disabled={failed === index}
          >
            {zoomed ? (
              <ZoomOut size={21} aria-hidden="true" />
            ) : (
              <ZoomIn size={21} aria-hidden="true" />
            )}
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label="Next image"
            disabled={!canNavigate}
            onClick={() => step(1)}
          >
            <ChevronRight size={24} aria-hidden="true" />
          </button>
        </div>
      </footer>
    </StoreDialog>
  );
}

export function ProductGallery({ product, allowLightbox = true }) {
  const [current, setCurrent] = useState(0);
  const [requested, setRequested] = useState(0);
  const [fading, setFading] = useState(null);
  const [failed, setFailed] = useState(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const latestRequest = useRef(0);
  const incomingLayer = useRef(null);
  const opener = useRef(null);
  const incoming = fading ?? (requested === current ? null : requested);
  const visible = fading ?? current;
  const count = product.images.length;

  useLayoutEffect(() => {
    if (incoming === null) return;
    const layer = incomingLayer.current;
    let cancelled = false;

    if (fading === null) {
      layer.firstElementChild.decode().then(
        () => {
          if (cancelled || latestRequest.current !== incoming) return;
          // Establish opacity 0 before promoting even a cached image.
          void getComputedStyle(layer).opacity;
          setFailed(null);
          setFading(incoming);
        },
        () => {
          if (cancelled || latestRequest.current !== incoming) return;
          latestRequest.current = current;
          setRequested(current);
          setFailed(incoming);
        },
      );
    } else {
      // A new selection can replace a loading image or wait behind an active fade.
      // Keeping the fade uninterrupted preserves the current blend on screen.
      const finish = () => {
        if (cancelled) return;
        setCurrent(fading);
        setFading(null);
      };
      const [transition] = layer.getAnimations();
      if (transition) transition.finished.then(finish, finish);
      else finish();
    }

    return () => {
      cancelled = true;
    };
  }, [current, incoming, fading]);

  function select(index) {
    latestRequest.current = index;
    setRequested(index);
  }

  const layerProps = { product, current, incoming, fading, visible };
  return (
    <div className="gallery">
      <div className="main-product-image">
        {count > 0 && (
          <>
            <GalleryImages
              {...layerProps}
              incomingLayer={incomingLayer}
              onImageError={(index) => {
                if (index === visible) setFailed(index);
              }}
            />
            <span className="gallery-index">
              {String(visible + 1).padStart(2, "0")} /{" "}
              {String(count).padStart(2, "0")}
            </span>
            {allowLightbox && (
              <button
                ref={opener}
                className="gallery-expand"
                type="button"
                aria-label="Open image viewer"
                aria-haspopup="dialog"
                onClick={() => setLightboxOpen(true)}
              >
                <span>
                  <Maximize2 size={16} aria-hidden="true" /> Open image viewer
                </span>
              </button>
            )}
          </>
        )}
      </div>
      <div className="thumbnails">
        {product.images.map((src, index) => (
          <button
            key={index}
            className={index === requested ? "active" : ""}
            aria-label={`View product image ${index + 1}`}
            aria-pressed={index === requested}
            onClick={() => select(index)}
          >
            <img
              src={src}
              alt={
                product.imageDetails[index]?.alt ||
                `${product.name} illustration ${index + 1}`
              }
            />
          </button>
        ))}
      </div>
      {allowLightbox && lightboxOpen && (
        <GalleryLightbox
          openerRef={opener}
          onDismiss={() => setLightboxOpen(false)}
          images={<GalleryImages {...layerProps} />}
          index={visible}
          count={count}
          failed={failed}
          onStep={(direction) =>
            select((latestRequest.current + direction + count) % count)
          }
        />
      )}
    </div>
  );
}
