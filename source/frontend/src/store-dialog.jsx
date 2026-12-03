import React, { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "./store-dialog.css";

export function StoreDialog({
  label,
  className = "",
  openerRef,
  onDismiss,
  onKeyDown,
  dismissOnBackdrop = false,
  children,
}) {
  const dialogRef = useRef(null);
  const backdropPointerDown = useRef(false);
  function isBackdrop(event) {
    if (!dismissOnBackdrop || event.currentTarget !== event.target) return false;
    const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
  }

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const opener = openerRef?.current ?? document.activeElement;
    const root = document.documentElement;
    const gutter = window.innerWidth - root.clientWidth;
    root.style.setProperty("--dialog-scrollbar-available", `${gutter}px`);
    dialog.showModal();
    return () => {
      dialog.close();
      root.style.removeProperty("--dialog-scrollbar-available");
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [openerRef]);

  return createPortal(
    <dialog
      ref={dialogRef}
      className={`store-dialog ${className}`}
      aria-label={label}
      onPointerDown={(event) => { backdropPointerDown.current = isBackdrop(event); }}
      onClick={(event) => {
        if (backdropPointerDown.current && isBackdrop(event)) onDismiss();
        backdropPointerDown.current = false;
      }}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
        else onKeyDown?.(event);
      }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
