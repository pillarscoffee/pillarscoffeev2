/* Pillars Coffee — shopping cart (delivery only, Phase 1)
 *
 * Self-contained. Loaded site-wide after script.js. It:
 *  - keeps the cart in localStorage
 *  - injects a cart button into the nav and a slide-out cart drawer into the page
 *  - wires every [data-add-to-bag] button on bean pages
 *  - shows live subtotal + the delivery rule (free on 2 or more bags)
 *  - sends the shopper to /checkout.html
 *
 * Prices here are for DISPLAY ONLY. The server re-prices everything at checkout,
 * so a tampered price in the browser can never change what is charged.
 */
(function () {
  "use strict";

  var KEY = "pillars_cart_v1";
  var DELIVERY_FEE = 3.5;
  var FREE_DELIVERY_MIN_QTY = 2;

  /* ---------- storage ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }
  function save(cart) {
    try {
      localStorage.setItem(KEY, JSON.stringify(cart));
    } catch (e) {}
    window.dispatchEvent(new Event("pillars:cart-change"));
  }

  var cart = load();
  var remaining = {}; // public map from /api/stock; absent = untracked
  var stockKnown = false;
  function left(id) { return Object.prototype.hasOwnProperty.call(remaining, id) ? Number(remaining[id]) : null; }
  function canIncrease(id, existingQty) {
    var n=left(id);
    if (n !== null && existingQty >= n) {
      alert(n===0 ? "This coffee has sold out." : "Only " + n + (id === "christmas-2026-gift-set" ? " gift box(es) left. Please reduce your quantity." : " bag(s) left. Please reduce your quantity."));
      return false;
    }
    return true;
  }

  /* ---------- cart ops ---------- */
  function totalQty() {
    return cart.reduce(function (n, i) {
      return n + i.qty;
    }, 0);
  }
  function subtotal() {
    return cart.reduce(function (n, i) {
      return n + i.price * i.qty;
    }, 0);
  }
  function deliveryFee() {
    return (totalQty() >= FREE_DELIVERY_MIN_QTY || cart.some(function (i) { return i.id === "christmas-2026-gift-set" && i.qty > 0; })) ? 0 : DELIVERY_FEE;
  }
  function find(id) {
    for (var i = 0; i < cart.length; i++) if (cart[i].id === id) return cart[i];
    return null;
  }
  function addItem(item) {
    var existing = find(item.id);
    if (!canIncrease(item.id, existing ? existing.qty : 0)) return;
    if (existing) existing.qty += 1;
    else cart.push({ id: item.id, name: item.name, price: item.price, weight: item.weight, qty: 1 });
    save(cart);
    render();
    openDrawer();
    // Meta AddToCart — fires only after a successful add, once per click.
    // Consent-gated via PillarsTrack (no-op if the visitor opted out).
    try {
      if (window.PillarsTrack) {
        window.PillarsTrack.track('AddToCart', {
          content_ids: [item.id],
          content_name: item.name,
          content_type: 'product',
          value: Number(item.price) || 0,
          currency: 'SGD'
        });
      }
    } catch (e) {}
  }
  function setQty(id, qty) {
    var it = find(id);
    if (!it) return;
    if (qty > it.qty && !canIncrease(id, it.qty)) return;
    it.qty = qty;
    if (it.qty < 1) cart = cart.filter(function (x) { return x.id !== id; });
    save(cart);
    render();
  }

  function money(n) {
    return "$" + n.toFixed(2);
  }

  /* ---------- DOM: build nav button + drawer once ---------- */
  var elDrawer, elScrim, elItems, elSummary, elBadge, elFoot;

  function buildUI() {
    // Cart button in the nav (desktop links area + always-visible on mobile row)
    var navRow = document.querySelector(".nav .nav__row");
    if (navRow && !document.getElementById("cartBtn")) {
      var btn = document.createElement("button");
      btn.id = "cartBtn";
      btn.className = "cartbtn";
      btn.setAttribute("aria-label", "Open bag");
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">' +
        '<path d="M6 8h12l-1 11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 8z"/>' +
        '<path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>' +
        '<span class="cartbtn__count" id="cartCount">0</span>';
      // Group the cart button together with the burger at the far right,
      // so the cart sits in the top-right corner (not the middle of the header).
      var burger = navRow.querySelector(".nav__burger");
      if (burger) {
        var group = document.createElement("div");
        group.className = "nav__right";
        navRow.insertBefore(group, burger);
        group.appendChild(btn);
        group.appendChild(burger); // move the existing burger into the group
      } else {
        navRow.appendChild(btn);
      }
    }

    // Drawer + scrim
    if (!document.getElementById("cartDrawer")) {
      var scrim = document.createElement("div");
      scrim.className = "cart-scrim";
      scrim.id = "cartScrim";

      var drawer = document.createElement("aside");
      drawer.className = "cart-drawer";
      drawer.id = "cartDrawer";
      drawer.setAttribute("aria-label", "Your bag");
      drawer.innerHTML =
        '<div class="cart-drawer__head">' +
          '<span class="cart-drawer__title">Your bag</span>' +
          '<button class="cart-drawer__close" id="cartClose" aria-label="Close">&times;</button>' +
        '</div>' +
        '<div class="cart-drawer__items" id="cartItems"></div>' +
        '<div class="cart-drawer__foot" id="cartFoot"></div>';

      document.body.appendChild(scrim);
      document.body.appendChild(drawer);
    }

    elDrawer = document.getElementById("cartDrawer");
    elScrim = document.getElementById("cartScrim");
    elItems = document.getElementById("cartItems");
    elFoot = document.getElementById("cartFoot");
    elBadge = document.getElementById("cartCount");

    document.getElementById("cartBtn") &&
      document.getElementById("cartBtn").addEventListener("click", openDrawer);
    document.getElementById("cartClose") &&
      document.getElementById("cartClose").addEventListener("click", closeDrawer);
    elScrim && elScrim.addEventListener("click", closeDrawer);
  }

  function openDrawer() {
    elDrawer && elDrawer.classList.add("open");
    elScrim && elScrim.classList.add("open");
  }
  function closeDrawer() {
    elDrawer && elDrawer.classList.remove("open");
    elScrim && elScrim.classList.remove("open");
  }

  /* ---------- render ---------- */
  function render() {
    if (elBadge) {
      var q = totalQty();
      elBadge.textContent = q;
      elBadge.style.display = q > 0 ? "flex" : "none";
    }
    if (!elItems || !elFoot) return;

    if (cart.length === 0) {
      elItems.innerHTML = '<p class="cart-empty">Your bag is empty.</p>';
      elFoot.innerHTML =
        '<a href="/beans.html" class="btn btn--line btn--full">Shop Coffee</a>';
      return;
    }

    var rows = cart
      .map(function (i) {
        return (
          '<div class="cart-line">' +
            '<div class="cart-line__info">' +
              '<div class="cart-line__name">' + esc(i.name) + "</div>" +
              '<div class="cart-line__meta">' + esc(i.weight) + " &middot; " + money(i.price) + "</div>" +
            "</div>" +
            '<div class="cart-qty">' +
              '<button class="cart-qty__btn" data-dec="' + esc(i.id) + '" aria-label="Decrease">&minus;</button>' +
              '<span class="cart-qty__n">' + i.qty + "</span>" +
              '<button class="cart-qty__btn" data-inc="' + esc(i.id) + '" aria-label="Increase">+</button>' +
            "</div>" +
            '<div class="cart-line__sum">' + money(i.price * i.qty) + "</div>" +
          "</div>"
        );
      })
      .join("");
    elItems.innerHTML = rows;

    var fee = deliveryFee();
    var feeLabel = fee === 0 ? "FREE" : money(fee);
    var hint =
      fee === 0
        ? "Free delivery applied"
        : "Add 1 more bag for free delivery";

    elFoot.innerHTML =
      '<div class="cart-tot">' +
        '<div class="cart-tot__row"><span>Subtotal</span><span>' + money(subtotal()) + "</span></div>" +
        '<div class="cart-tot__row"><span>Delivery</span><span>' + feeLabel + "</span></div>" +
        '<div class="cart-tot__row cart-tot__row--grand"><span>Total</span><span>' +
          money(subtotal() + fee) + "</span></div>" +
      "</div>" +
      '<p class="cart-tot__hint">' + hint + "</p>" +
      '<a href="/checkout.html" class="btn btn--solid btn--full">Checkout</a>' +
      '<p class="cart-tot__note">' + (cart.some(function(i){return i.id === "christmas-2026-gift-set";}) ? "Christmas pre-order. Your order will be dispatched together by 15 December 2026. Free delivery." : "Standard Delivery &middot; 1 to 4 working days. $3.50, free for 2 or more bags or a Christmas Gift Set.") + "</p>";

    // wire qty buttons
    Array.prototype.forEach.call(elItems.querySelectorAll("[data-inc]"), function (b) {
      b.addEventListener("click", function () {
        var it = find(b.getAttribute("data-inc"));
        if (it) setQty(it.id, it.qty + 1);
      });
    });
    Array.prototype.forEach.call(elItems.querySelectorAll("[data-dec]"), function (b) {
      b.addEventListener("click", function () {
        var it = find(b.getAttribute("data-dec"));
        if (it) setQty(it.id, it.qty - 1);
      });
    });
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- wire "Add to Bag" buttons ---------- */
  var IG = "https://ig.me/m/pillars.sg";
  var IN_STOCK_NOTE = "Ships fresh from Pillars. Standard delivery, 1 to 4 working days.";
  var OUT_OF_STOCK_NOTE = "This roast rotates in and out. DM us on @pillars.sg to check what is available now.";

  function wireAddButtons() {
    Array.prototype.forEach.call(
      document.querySelectorAll("[data-add-to-bag]"),
      function (b) {
        b.addEventListener("click", function (e) {
          e.preventDefault();
          if (b.disabled) return;
          addItem({
            id: b.getAttribute("data-id"),
            name: b.getAttribute("data-name"),
            price: parseFloat(b.getAttribute("data-price")),
            weight: b.getAttribute("data-weight"),
          });
        });
      }
    );
  }

  function setStockNote(button, message) {
    var note = button.parentNode.querySelector("[data-stock-note]");
    if (note) note.textContent = message;
  }

  function showCheckAvailability(button, message) {
    setStockNote(button, message);
    var link = document.createElement("a");
    link.href = IG;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = button.className;
    link.textContent = "Check Availability";
    button.parentNode.replaceChild(link, button);
  }

  // Product pages start with a disabled button while we check live D1 stock.
  // Always resolve BOTH directions from the Stock tab, including when ALL
  // beans are switched OFF. Never let an API failure default to "Add to Bag".
  function applyAvailability() {
    var buttons = document.querySelectorAll("[data-add-to-bag]");
    if (!buttons.length) {
      fetch("/api/stock", {cache:"no-store"}).then(function(r){if(!r.ok)throw new Error("stock");return r.json();})
        .then(function(d){remaining=(d && d.remaining)||{};stockKnown=true;}).catch(function(){});
      return;
    }
    fetch("/api/stock", { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("Stock lookup failed");
        return r.json();
      })
      .then(function (d) {
        if (!d || !Array.isArray(d.available)) throw new Error("Invalid stock response");
        var inStock = {};
        d.available.forEach(function (id) { inStock[id] = true; });
        remaining = (d.remaining && typeof d.remaining === "object") ? d.remaining : {};
        stockKnown = true;
        Array.prototype.forEach.call(buttons, function (b) {
          var id = b.getAttribute("data-id");
          if (inStock[id]) {
            b.disabled = false;
            var isGift = id === "christmas-2026-gift-set";
            b.textContent = isGift ? "Pre-order Now" : "Add to Bag";
            var n = left(id);
            var note = isGift ? "Complimentary Singapore delivery. Dispatch by 15 December 2026." : IN_STOCK_NOTE;
            setStockNote(b, n!==null && n<=3 ? ("Only " + n + (isGift ? " gift box(es) left. " : " bag(s) left. ") + note) : note);
          } else {
            showCheckAvailability(b, id === "christmas-2026-gift-set" ? "This seasonal gift set is currently unavailable. DM us on @pillars.sg to check availability." : OUT_OF_STOCK_NOTE);
          }
        });
      })
      .catch(function () {
        // If stock cannot be confirmed, offer a DM, not an unverified sale.
        Array.prototype.forEach.call(buttons, function (b) {
          showCheckAvailability(b, "Unable to confirm live stock. Please DM us on @pillars.sg.");
        });
      });
  }

  /* ---------- expose a tiny API for checkout.html ---------- */
  window.PillarsCart = {
    get: function () { return load(); },
    subtotal: subtotal,
    deliveryFee: deliveryFee,
    totalQty: totalQty,
    clear: function () { cart = []; save(cart); render(); },
  };

  /* ---------- boot ---------- */
  function init() {
    buildUI();
    render();
    wireAddButtons();
    applyAvailability();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
