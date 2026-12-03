import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { money } from "./api";

export function useMobilePurchaseBar(productId) {
  const [sticky, setSticky] = useState(false);
  const slotRef = useRef(null);
  const actionRef = useRef(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    const mobile = window.matchMedia("(max-width: 640px)");
    const viewport = window.visualViewport;
    const bounds = slot.getBoundingClientRect();
    const viewportHeight = document.documentElement.clientHeight;
    let visible = Math.min(viewportHeight, bounds.bottom) - Math.max(0, bounds.top) >= bounds.height * 0.75;
    let lastSticky;
    function update() {
      const focused = document.activeElement;
      const typing = focused?.matches("input, textarea, select, [contenteditable]:not([contenteditable=false])");
      const keyboard = viewport?.scale === 1 && viewport.height < window.innerHeight * 0.78;
      const nextSticky = mobile.matches && !visible && !typing && !keyboard;
      if (nextSticky === lastSticky) return;
      lastSticky = nextSticky;
      restoreFocus.current ||= focused === actionRef.current;
      setSticky(nextSticky);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.75;
      update();
    }, { threshold: [0, 0.75] });
    observer.observe(slot);
    mobile.addEventListener("change", update);
    viewport?.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    update();
    return () => {
      observer.disconnect();
      mobile.removeEventListener("change", update);
      viewport?.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
    };
  }, [productId]);

  useLayoutEffect(() => {
    if (restoreFocus.current) {
      restoreFocus.current = false;
      actionRef.current?.focus({ preventScroll: true });
    }
  }, [sticky]);

  return { sticky, slotRef, actionRef };
}

export function MobilePurchaseBar({ variant, quantity, action, feedback }) {
  const barRef = useRef(null);
  useLayoutEffect(() => {
    const bar = barRef.current;
    const rootStyle = document.documentElement.style;
    function reserveSpace() {
      rootStyle.setProperty("--mobile-purchase-height", `${Math.ceil(bar.getBoundingClientRect().height)}px`);
    }
    const observer = new ResizeObserver(reserveSpace);
    observer.observe(bar);
    reserveSpace();
    return () => {
      observer.disconnect();
      rootStyle.removeProperty("--mobile-purchase-height");
    };
  }, []);

  const configuration = Object.values(variant.attributes ?? {}).filter(Boolean).join(" / ");
  return createPortal(
    <aside className="sticky-purchase-bar" aria-label="Selected product purchase" ref={barRef}>
      <div className="sticky-purchase-row">
        <div className="sticky-purchase-info">
          <strong>{money(variant.priceVnd)}</strong>
          {configuration && <span className="sticky-configuration">{configuration}</span>}
          <small>Qty {quantity} · {variant.isAvailable ? variant.stock + " in stock" : "Out of stock"}</small>
        </div>
        {action}
      </div>
      {feedback}
    </aside>,
    document.body,
  );
}
