import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, X } from "lucide-react";
import { cartItemStockNotice, money } from "./api";
import { ErrorBox, Loading } from "./ui";
import { isSameTabClick } from "./navigation";
import { StoreDialog } from "./store-dialog";
import "./mini-cart.css";

export function MiniCart({ query, sessionPending, sessionReady, openerRef, onDismiss }) {
  const cart = query.data?.data;
  const error = query.error ?? (!sessionReady && !sessionPending
    ? { message: "Your bag could not be loaded." }
    : null);
  const items = !error && cart ? cart.items : [];
  const refreshing = Boolean(cart && query.isFetching);
  const checkoutReady = !refreshing && items.length > 0 && items.every((item) => !cartItemStockNotice(item));
  const closeOnNavigation = (event) => {
    if (isSameTabClick(event)) onDismiss();
  };

  return (
    <StoreDialog
      label="Shopping bag"
      className="mini-cart"
      openerRef={openerRef}
      onDismiss={onDismiss}
      dismissOnBackdrop
    >
      <header className="mini-cart-header">
        <h2>Your bag</h2>
        <button type="button" className="icon-button" aria-label="Close shopping bag" onClick={onDismiss}>
          <X size={22} aria-hidden="true" />
        </button>
      </header>
      <div className="mini-cart-content">
        {refreshing && <p className="muted" role="status">Updating your bag…</p>}
        {error ? (
          <ErrorBox error={error} />
        ) : query.isPending || sessionPending ? (
          <Loading />
        ) : !items.length ? (
          <p className="muted">Your bag is empty.</p>
        ) : (
          <ul className="mini-cart-items">
            {items.map((item) => {
              const notice = cartItemStockNotice(item);
              const config = Object.values(item.attributes ?? {}).join(" / ");
              return (
                <li key={item.id}>
                  {item.imageUrl ? <img src={item.imageUrl} alt="" /> : <div aria-hidden="true" />}
                  <div className="mini-cart-item-info">
                    <h3>{item.name}</h3>
                    {config && <p>{config}</p>}
                    <p><span>Qty {item.quantity}</span> · {money(item.unitPriceVnd)} each</p>
                    {notice && <p className="danger">{notice}</p>}
                  </div>
                  <strong>{money(item.lineTotalVnd)}</strong>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <footer className="mini-cart-footer">
        {!!items.length && (
          <dl className="mini-cart-subtotal">
            <dt>Subtotal</dt>
            <dd>{money(cart.subtotalVnd)}</dd>
          </dl>
        )}
        <Link className="button secondary full" to="/cart" onClick={closeOnNavigation}>View cart</Link>
        {checkoutReady && (
          <Link className="button full" to="/checkout" onClick={closeOnNavigation}>
            Continue to checkout <ArrowRight size={17} />
          </Link>
        )}
      </footer>
    </StoreDialog>
  );
}
