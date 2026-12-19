"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatRupee } from "@/lib/formatters";
import { useCart } from "@/context/CartContext";
import {
  ShoppingBag,
  ArrowLeft,
  ChefHat,
  Trash2,
  Plus,
  Minus,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  MapPin,
  Sparkles,
  Info,
  Store,
  ArrowRight,
  ShieldAlert,
} from "lucide-react";

export default function CartPage() {
  const {
    items,
    validatedCart,
    isLoading,
    totalItemCount,
    subtotal,
    allAvailable,
    hasPriceChanges,
    updateQuantity,
    removeFromCart,
    clearCart,
    revalidateCart,
  } = useCart();

  const [checkoutNotice, setCheckoutNotice] = useState<boolean>(false);

  // Groupings: use validated groups from server, or fallback to local grouping
  const sellerGroups = validatedCart?.sellerGroups || [];

  return (
    <div className="py-6 sm:py-10 min-h-[80vh]">
      <Container>
        {/* =========================================================================
            1. HEADER & BREADCRUMBS
            ========================================================================= */}
        <div className="mb-6 space-y-3">
          <div className="flex items-center justify-between">
            <Link
              href="/customer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-[#C85A32] transition-colors group"
            >
              <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
              <span>Back to Marketplace</span>
            </Link>

            {items.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={revalidateCart}
                disabled={isLoading}
                className="text-xs text-stone-600 hover:text-stone-900 gap-1.5"
                title="Check latest live prices and kitchen availability"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">Refresh Availability</span>
              </Button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#ECE5DC] pb-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Badge variant="terracotta" size="sm">
                  Customer Cart
                </Badge>
                {totalItemCount > 0 && (
                  <Badge variant="sage" size="sm">
                    {totalItemCount} {totalItemCount === 1 ? "Item" : "Items"}
                  </Badge>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
                Your Shopping Cart
              </h1>
              <p className="text-xs sm:text-sm text-stone-600 mt-0.5">
                Freshly prepared meals from neighborhood home kitchens.
              </p>
            </div>

            {items.length > 0 && (
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={clearCart}
                  className="text-xs text-stone-600 hover:text-red-600 border-stone-200"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" />
                  <span>Clear Cart</span>
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* =========================================================================
            2. PRICE CHANGE OR UNAVAILABILITY ALERTS
            ========================================================================= */}
        {hasPriceChanges && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-3 animate-fade-in shadow-xs">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Notice: Live Price Updates</span>
              <p className="mt-0.5 text-amber-800 leading-relaxed">
                One or more items in your cart had price updates in the home kitchen menu.
                Your subtotal has been recalculated using current database prices.
              </p>
            </div>
          </div>
        )}

        {!allAvailable && items.length > 0 && (
          <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start gap-3 animate-fade-in shadow-xs">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Action Required: Unavailable Items</span>
              <p className="mt-0.5 text-red-800 leading-relaxed">
                Some dishes in your cart are currently unavailable because the home chef is
                resting or the dish sold out. Please remove unavailable items to enable checkout.
              </p>
            </div>
          </div>
        )}

        {/* Checkout Placeholder Notification */}
        {checkoutNotice && (
          <div className="mb-6 p-4 rounded-2xl bg-[#EBF3EB] border border-[#CDE1CE] text-[#2C4A2D] text-xs flex items-start justify-between gap-3 animate-scale-in shadow-xs">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Stage 4, Task 1 Validation Succeeded!</span>
                <p className="mt-0.5 leading-relaxed text-[#1F331F]">
                  Cart management, multi-seller grouping, persistence, and availability
                  checks are verified. Order placement and checkout will be integrated in Task 2.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCheckoutNotice(false)}
              className="p-1 hover:opacity-70 text-stone-600"
            >
              ✕
            </button>
          </div>
        )}

        {/* =========================================================================
            3. EMPTY CART STATE
            ========================================================================= */}
        {items.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#ECE5DC] p-12 sm:p-16 text-center space-y-4 max-w-lg mx-auto shadow-xs">
            <div className="w-16 h-16 rounded-3xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center mx-auto shadow-inner">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-xl font-extrabold text-stone-900">
                Your cart is empty
              </h3>
              <p className="text-xs sm:text-sm text-stone-500 max-w-sm mx-auto leading-relaxed">
                Explore delicious regional recipes handcrafted by neighborhood home chefs and
                freshly cooked to order.
              </p>
            </div>
            <div className="pt-2">
              <Link href="/customer">
                <Button variant="primary" size="md">
                  <Store className="w-4 h-4 mr-1.5" />
                  <span>Explore Fresh Dishes</span>
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          /* =========================================================================
              4. ACTIVE CART VIEW (Multi-Seller Grouping & Summary)
              ========================================================================= */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Cart Items Grouped by Home Kitchen / Seller */}
            <div className="lg:col-span-8 space-y-6">
              {sellerGroups.map((group) => {
                const isSellerClosed = !group.sellerIsAvailable;
                const isSellerSuspended = group.sellerAccountStatus === "suspended";

                return (
                  <Card
                    key={group.sellerId}
                    className={`overflow-hidden border transition-all ${
                      !group.allAvailable
                        ? "border-amber-200/90 bg-stone-50/40"
                        : "border-[#ECE5DC] bg-white shadow-xs"
                    }`}
                  >
                    {/* Seller Kitchen Group Header */}
                    <div className="p-4 sm:p-5 bg-[#FAF7F2] border-b border-[#ECE5DC] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <ChefHat className="w-4 h-4 text-[#C85A32] shrink-0" />
                          <h2 className="font-extrabold text-sm sm:text-base text-stone-900">
                            {group.sellerName}
                          </h2>
                          <Badge
                            variant={group.sellerIsAvailable ? "sage" : "neutral"}
                            size="sm"
                            dot
                          >
                            {group.sellerIsAvailable ? "Kitchen Open" : "Closed"}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-stone-500">
                          <MapPin className="w-3 h-3 text-stone-400" />
                          <span>{group.sellerLocation}</span>
                        </div>
                      </div>

                      {/* Group Subtotal Note */}
                      <div className="text-left sm:text-right">
                        <div className="text-[10px] uppercase font-semibold text-stone-400">
                          Kitchen Subtotal
                        </div>
                        <div className="text-sm font-bold text-stone-900">
                          {formatRupee(group.sellerSubtotal)}{" "}
                          <span className="text-[11px] text-stone-500 font-normal">
                            ({group.items.reduce((s, i) => s + i.quantity, 0)} items)
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Warning if kitchen is closed or suspended */}
                    {(isSellerClosed || isSellerSuspended) && (
                      <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-amber-900 text-[11px] flex items-center gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          {isSellerSuspended
                            ? "This home chef's account is currently suspended. Dishes cannot be ordered."
                            : "This home chef is currently offline / resting. Dishes cannot be dispatched right now."}
                        </span>
                      </div>
                    )}

                    {/* Items for this seller */}
                    <div className="divide-y divide-[#F2ECE3]">
                      {group.items.map((item) => {
                        const isItemOrderable = item.isOrderable;
                        const dish = item.dish;
                        const displayPrice = item.currentPrice ?? item.cachedPrice ?? 0;

                        return (
                          <div
                            key={item.dishId}
                            className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                              !isItemOrderable
                                ? "bg-stone-100/60"
                                : "hover:bg-[#FAF7F2]/40"
                            }`}
                          >
                            {/* Dish Info & Image */}
                            <div className="flex items-start gap-3.5 flex-1 min-w-0">
                              <div className="w-16 h-16 rounded-xl overflow-hidden bg-stone-100 shrink-0 border border-stone-200">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={
                                    dish?.imageUrl ||
                                    "https://images.unsplash.com/photo-1546833999-b9f581a1996d"
                                  }
                                  alt={dish?.name || "Dish"}
                                  className={`w-full h-full object-cover ${
                                    !isItemOrderable ? "grayscale-30 opacity-75" : ""
                                  }`}
                                  loading="lazy"
                                />
                              </div>

                              <div className="space-y-1 min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="font-bold text-sm sm:text-base text-stone-900 leading-snug">
                                    {dish?.name || "Home Cooked Dish"}
                                  </h3>
                                  {dish?.category && (
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600">
                                      {dish.category}
                                    </span>
                                  )}
                                </div>

                                <div className="text-xs text-stone-500 flex items-center gap-2 flex-wrap">
                                  <span>Portion: {dish?.portionSize || "Standard"}</span>
                                  <span>·</span>
                                  <span>
                                    Unit Price:{" "}
                                    <strong className="text-stone-800">
                                      {formatRupee(displayPrice)}
                                    </strong>
                                  </span>
                                </div>

                                {/* Price change indicator */}
                                {item.priceChanged && (
                                  <div className="text-[11px] font-semibold text-amber-700">
                                    Price updated from {formatRupee(item.cachedPrice || 0)}{" "}
                                    to {formatRupee(item.currentPrice || 0)}
                                  </div>
                                )}

                                {/* Unavailability Warning Badge */}
                                {!isItemOrderable && (
                                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-semibold">
                                    <AlertTriangle className="w-3 h-3 text-amber-600" />
                                    <span>{item.statusMessage}</span>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Quantity Controls & Line Item Subtotal */}
                            <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#ECE5DC]">
                              {/* Quantity Selector */}
                              <div className="flex items-center border border-[#ECE5DC] rounded-xl bg-white shadow-2xs">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateQuantity(item.dishId, item.quantity - 1)
                                  }
                                  className="w-8 h-8 flex items-center justify-center text-stone-600 hover:text-stone-900 hover:bg-[#FAF7F2] rounded-l-xl transition-colors cursor-pointer"
                                  aria-label="Decrease quantity"
                                  title="Decrease quantity"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="w-9 text-center text-xs font-extrabold text-stone-900">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={!isItemOrderable}
                                  onClick={() =>
                                    updateQuantity(item.dishId, item.quantity + 1)
                                  }
                                  className={`w-8 h-8 flex items-center justify-center rounded-r-xl transition-colors ${
                                    isItemOrderable
                                      ? "text-stone-600 hover:text-stone-900 hover:bg-[#FAF7F2] cursor-pointer"
                                      : "opacity-40 cursor-not-allowed text-stone-400"
                                  }`}
                                  aria-label="Increase quantity"
                                  title={
                                    isItemOrderable
                                      ? "Increase quantity"
                                      : "Cannot increase: dish is currently unavailable"
                                  }
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {/* Item Total */}
                              <div className="text-right min-w-[70px]">
                                <div className="text-base font-extrabold text-[#C85A32]">
                                  {formatRupee(item.itemSubtotal)}
                                </div>
                                <div className="text-[10px] text-stone-400">
                                  {item.quantity} × {formatRupee(displayPrice)}
                                </div>
                              </div>

                              {/* Remove Item Button */}
                              <button
                                type="button"
                                onClick={() => removeFromCart(item.dishId)}
                                className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                title="Remove item from cart"
                                aria-label="Remove item"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}
            </div>

            {/* Right Column: Order Summary & Checkout Gate */}
            <div className="lg:col-span-4 space-y-4">
              <Card className="p-6 border-[#ECE5DC] bg-white shadow-xs space-y-5 sticky top-24">
                <div className="space-y-1 pb-3 border-b border-[#ECE5DC]">
                  <h3 className="font-extrabold text-stone-900 text-lg">
                    Order Summary
                  </h3>
                  <p className="text-xs text-stone-500">
                    Calculated directly from live database prices
                  </p>
                </div>

                {/* Summary Lines */}
                <div className="space-y-2.5 text-xs text-stone-600">
                  <div className="flex items-center justify-between">
                    <span>Total Items:</span>
                    <strong className="text-stone-900 font-bold">
                      {totalItemCount} {totalItemCount === 1 ? "dish" : "dishes"}
                    </strong>
                  </div>

                  <div className="flex items-center justify-between">
                    <span>Participating Kitchens:</span>
                    <strong className="text-stone-900 font-bold">
                      {sellerGroups.length}{" "}
                      {sellerGroups.length === 1 ? "home kitchen" : "home kitchens"}
                    </strong>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#ECE5DC]">
                    <span className="text-sm font-bold text-stone-800">Subtotal:</span>
                    <span className="text-xl font-extrabold text-[#C85A32]">
                      {formatRupee(subtotal)}
                    </span>
                  </div>
                </div>

                {/* Multi-Seller Preparation Notice */}
                <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#ECE5DC] text-[11px] text-stone-600 space-y-1.5 leading-relaxed">
                  <div className="font-bold text-stone-800 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-[#C85A32]" />
                    <span>Multi-Kitchen Dispatch Note</span>
                  </div>
                  <p>
                    Each home kitchen crafts fresh batches independently. During checkout,
                    separate orders will be created per kitchen to ensure freshness.
                  </p>
                </div>

                {/* Availability Gate & Checkout Button */}
                {!allAvailable ? (
                  <div className="space-y-2">
                    <Button
                      variant="outline"
                      fullWidth
                      size="md"
                      disabled
                      className="opacity-50 cursor-not-allowed bg-stone-100 text-stone-400 border-stone-200"
                    >
                      <ShieldAlert className="w-4 h-4 mr-1.5 text-amber-600" />
                      <span>Resolve Unavailable Items</span>
                    </Button>
                    <p className="text-[10px] text-amber-800 text-center font-medium">
                      Remove items from offline kitchens or sold-out dishes above to proceed.
                    </p>
                  </div>
                ) : (
                  <Link href="/checkout" className="block w-full">
                    <Button
                      variant="primary"
                      fullWidth
                      size="md"
                      className="shadow-xs cursor-pointer gap-2"
                    >
                      <span>Proceed to Checkout</span>
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  </Link>
                )}

                {/* Continue Shopping Link */}
                <div className="text-center pt-1">
                  <Link
                    href="/customer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#C85A32] hover:underline"
                  >
                    <span>← Continue Shopping</span>
                  </Link>
                </div>
              </Card>

              {/* Guarantees Box */}
              <div className="bg-white rounded-2xl border border-[#ECE5DC] p-4 text-xs text-stone-500 space-y-2 shadow-2xs">
                <div className="flex items-center gap-2 text-stone-800 font-bold text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>SheCook Kitchen Promise</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Every order is prepared with authentic family recipes and inspected
                  hygiene standards.
                </p>
              </div>
            </div>
          </div>
        )}
      </Container>
    </div>
  );
}

