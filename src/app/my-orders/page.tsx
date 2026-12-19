"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Container } from "@/components/ui/Container";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { formatRupee } from "@/lib/formatters";
import {
  ShoppingBag,
  Clock,
  MapPin,
  UtensilsCrossed,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Truck,
  ChefHat,
  Banknote,
  CreditCard,
  Check,
  Circle,
  Loader2,
  LogIn,
  Search,
  X,
  AlertTriangle,
  Star,
} from "lucide-react";
import { ReviewFormModal } from "@/components/reviews/ReviewFormModal";
import { CustomerReviewsList } from "@/components/reviews/CustomerReviewsList";

interface CustomerOrder {
  id: string;
  orderNumber: string;
  checkoutGroupId: string | null;
  seller: {
    id: string;
    displayName: string;
    publicLocation: string;
  };
  items: {
    dishId: string;
    name: string;
    price: number;
    portionSize: string;
    quantity: number;
    itemTotal: number;
  }[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  orderStatus: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference?: string | null;
  paidAt?: string | null;
  paymentFailureReason?: string | null;
  isDemoPayment?: boolean;
  canCancel: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StatusCounts {
  all: number;
  active: number;
  delivered: number;
  cancelled: number;
}

const FILTER_TABS = [
  { id: "all", label: "All Orders" },
  { id: "active", label: "Active Orders" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];

function OrderStatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const map: Record<string, { icon: React.ReactNode; cls: string; label: string }> = {
    pending: {
      icon: <Circle className="w-3.5 h-3.5" />,
      cls: "bg-blue-50 text-blue-700 border-blue-200",
      label: "Order Placed",
    },
    confirmed: {
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      cls: "bg-indigo-50 text-indigo-700 border-indigo-200",
      label: "Confirmed",
    },
    preparing: {
      icon: <ChefHat className="w-3.5 h-3.5" />,
      cls: "bg-amber-50 text-amber-800 border-amber-200",
      label: "Preparing",
    },
    ready: {
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
      label: "Ready for Pickup",
    },
    out_for_delivery: {
      icon: <Truck className="w-3.5 h-3.5" />,
      cls: "bg-purple-50 text-purple-800 border-purple-200",
      label: "Out for Delivery",
    },
    delivered: {
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      cls: "bg-[#EBF3EB] text-[#2C4A2D] border-[#CDE1CE]",
      label: "Delivered",
    },
    cancelled: {
      icon: <XCircle className="w-3.5 h-3.5" />,
      cls: "bg-stone-100 text-stone-600 border-stone-200",
      label: "Cancelled",
    },
  };

  const cfg = map[normalized] ?? {
    icon: <Circle className="w-3.5 h-3.5" />,
    cls: "bg-stone-100 text-stone-700 border-stone-200",
    label: status,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${cfg.cls}`}
    >
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

function PaymentBadge({
  method,
  status,
  isDemo,
}: {
  method: string;
  status: string;
  isDemo?: boolean;
}) {
  const isPaid = status === "paid";
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 border border-stone-200">
        {method === "COD" ? (
          <Banknote className="w-3 h-3 text-orange-600" />
        ) : (
          <CreditCard className="w-3 h-3 text-sky-600" />
        )}
        <span>{method === "COD" ? "Cash on Delivery" : `Online ${isDemo ? "(Demo)" : ""}`}</span>
      </span>

      <span
        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
          isPaid
            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
            : status === "failed"
            ? "bg-red-50 text-red-800 border-red-200"
            : "bg-amber-50 text-amber-800 border-amber-200"
        }`}
      >
        {isPaid ? <Check className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
        <span>{isPaid ? "Paid" : status === "failed" ? "Failed" : "Pending"}</span>
      </span>
    </div>
  );
}

export default function MyOrdersPage() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [activeMainSection, setActiveMainSection] = useState<"orders" | "reviews">("orders");
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [statusCounts, setStatusCounts] = useState<StatusCounts>({
    all: 0,
    active: 0,
    delivered: 0,
    cancelled: 0,
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [orderToCancel, setOrderToCancel] = useState<CustomerOrder | null>(null);
  const [toastMessage, setToastMessage] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Review Modal state & Eligible items
  const [eligibleReviewKeys, setEligibleReviewKeys] = useState<Set<string>>(new Set());
  const [reviewModalData, setReviewModalData] = useState<{
    isOpen: boolean;
    orderId: string;
    orderNumber: string;
    dishId: string;
    dishName: string;
    sellerName: string;
    dishImage?: string;
  } | null>(null);

  // Guest order tracking search form states
  const [guestOrderNumber, setGuestOrderNumber] = useState<string>("");
  const [guestSecretToken, setGuestSecretToken] = useState<string>("");
  const [guestLookupError, setGuestLookupError] = useState<string | null>(null);

  const fetchEligibleReviews = async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/reviews/eligible");
      const json = await res.json().catch(() => null);
      if (res.ok && json?.data?.eligibleItems) {
        const keys = new Set<string>(
          json.data.eligibleItems.map(
            (item: { orderId: string; dishId: string }) => `${item.orderId}_${item.dishId}`
          )
        );
        setEligibleReviewKeys(keys);
      }
    } catch (err) {
      console.error("Failed to load eligible review items:", err);
    }
  };

  const fetchOrders = async (filter = activeFilter) => {
    setIsLoading(true);
    try {
      const url = filter && filter !== "all" ? `/api/customer/orders?status=${filter}` : `/api/customer/orders`;
      const res = await fetch(url);
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setOrders(json.data || []);
        if (json.meta?.statusCounts) {
          setStatusCounts(json.meta.statusCounts);
        }
      }
    } catch (err) {
      console.error("Failed to load customer orders:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    async function loadInitial() {
      if (!user) {
        if (!authLoading && isMounted) {
          setIsLoading(false);
        }
        return;
      }

      try {
        const url = activeFilter && activeFilter !== "all" ? `/api/customer/orders?status=${activeFilter}` : `/api/customer/orders`;
        const res = await fetch(url);
        const json = await res.json().catch(() => null);
        if (isMounted && res.ok && json?.success) {
          setOrders(json.data || []);
          if (json.meta?.statusCounts) {
            setStatusCounts(json.meta.statusCounts);
          }
        }
      } catch (err) {
        console.error("Failed to load customer orders:", err);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadInitial();

    return () => {
      isMounted = false;
    };
  }, [user, authLoading, activeFilter]);

  const handleFilterChange = (tabId: string) => {
    setActiveFilter(tabId);
  };

  const handleConfirmCancel = async () => {
    if (!orderToCancel) return;
    setCancellingOrderId(orderToCancel.id);
    try {
      const res = await fetch(`/api/orders/${orderToCancel.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setToastMessage({
          type: "error",
          text: json?.error?.message || "Failed to cancel order.",
        });
        return;
      }

      setToastMessage({
        type: "success",
        text: `Order #${orderToCancel.orderNumber} was cancelled successfully.`,
      });
      setOrderToCancel(null);
      await fetchOrders(activeFilter);
    } catch {
      setToastMessage({
        type: "error",
        text: "Network error while cancelling order.",
      });
    } finally {
      setCancellingOrderId(null);
    }
  };

  const handleGuestTrackingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setGuestLookupError(null);
    const trimmedOrder = guestOrderNumber.trim();
    if (!trimmedOrder) {
      setGuestLookupError("Please enter your Order Number (e.g. ORD-261105-XXXXXX).");
      return;
    }
    const tokenQuery = guestSecretToken.trim() ? `?token=${encodeURIComponent(guestSecretToken.trim())}` : "";
    router.push(`/orders/${encodeURIComponent(trimmedOrder)}${tokenQuery}`);
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] py-8 sm:py-12">
      <Container>
        {/* Toast Feedback */}
        {toastMessage && (
          <div
            className={`mb-6 p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold transition-all shadow-xs ${
              toastMessage.type === "success"
                ? "bg-[#EBF3EB] border-[#CDE1CE] text-[#2C4A2D]"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {toastMessage.type === "success" ? (
                <Check className="w-4 h-4 text-[#547B55] shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>{toastMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="p-1 hover:opacity-75 focus:outline-none"
              aria-label="Dismiss alert"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Page Title & Breadcrumb */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FBEBE5] text-[#923A1A] border border-[#F6D4C7]/60 text-xs font-semibold mb-2">
              <ShoppingBag className="w-3.5 h-3.5 text-[#C85A32]" />
              <span>Customer Order History</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900 tracking-tight">
              {user ? `Your Orders, ${user.name.split(" ")[0]} 🍱` : "Track Your Home-Cooked Orders"}
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 mt-1">
              {user
                ? "View your past orders, track preparation in real-time, and monitor home delivery."
                : "Look up guest orders or sign in to view your complete order history."}
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {user && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => fetchOrders(activeFilter)}
                disabled={isLoading}
                className="text-xs gap-1.5 shadow-2xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-[#C85A32]" : ""}`} />
                <span>Refresh</span>
              </Button>
            )}

            <Link href="/customer">
              <Button variant="primary" size="sm" className="text-xs gap-1.5 shadow-xs">
                <UtensilsCrossed className="w-3.5 h-3.5" />
                <span>Order Food</span>
              </Button>
            </Link>
          </div>
        </div>

        {/* =========================================================================
            AUTHENTICATED CUSTOMER VIEW
            ========================================================================= */}
        {user ? (
          <div>
            {/* Top Level Section Switcher: Orders vs Reviews */}
            <div className="flex items-center gap-2 mb-6 border-b border-[#ECE5DC] pb-4">
              <button
                type="button"
                onClick={() => setActiveMainSection("orders")}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeMainSection === "orders"
                    ? "bg-[#C85A32] text-white shadow-xs"
                    : "bg-white text-stone-600 hover:text-stone-900 border border-[#ECE5DC] hover:bg-stone-50"
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>My Orders</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    activeMainSection === "orders" ? "bg-white/20 text-white" : "bg-stone-100 text-stone-600"
                  }`}
                >
                  {statusCounts.all}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveMainSection("reviews")}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeMainSection === "reviews"
                    ? "bg-[#C85A32] text-white shadow-xs"
                    : "bg-white text-stone-600 hover:text-stone-900 border border-[#ECE5DC] hover:bg-stone-50"
                }`}
              >
                <Star className="w-3.5 h-3.5 fill-current text-amber-400" />
                <span>My Reviews</span>
                {eligibleReviewKeys.size > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-amber-400 text-amber-950 animate-pulse">
                    {eligibleReviewKeys.size} to rate
                  </span>
                )}
              </button>
            </div>

            {activeMainSection === "reviews" ? (
              <CustomerReviewsList />
            ) : (
              <div>
                {/* Filter Tabs Bar */}
                <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6 no-scrollbar">
                  {FILTER_TABS.map((tab) => {
                    const count = statusCounts[tab.id as keyof StatusCounts] ?? 0;
                    const isSelected = activeFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleFilterChange(tab.id)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#2C4A2D] text-white shadow-xs"
                            : "bg-white text-stone-600 border border-stone-200 hover:border-stone-300 hover:bg-stone-50"
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                            isSelected ? "bg-white/20 text-white" : "bg-stone-100 text-stone-600"
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Orders Content */}
                {isLoading ? (
                  <div className="bg-white rounded-3xl border border-[#ECE5DC] p-12 text-center text-stone-500 space-y-3">
                    <Loader2 className="w-7 h-7 animate-spin mx-auto text-[#C85A32]" />
                    <p className="text-sm font-medium">Loading your orders from SheCook...</p>
                  </div>
                ) : orders.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-[#ECE5DC] p-10 sm:p-14 text-center max-w-lg mx-auto space-y-4 shadow-2xs">
                    <div className="w-16 h-16 rounded-full bg-[#FAF7F2] text-[#C85A32] flex items-center justify-center mx-auto border border-[#ECE5DC]">
                      <ShoppingBag className="w-8 h-8" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="font-serif font-bold text-lg text-stone-900">
                        {activeFilter === "all" ? "No Orders Placed Yet" : `No ${activeFilter} orders found`}
                      </h3>
                      <p className="text-xs text-stone-500 leading-relaxed">
                        {activeFilter === "all"
                          ? "When you order homemade meals from neighborhood home kitchens, they will appear here with live preparation status."
                          : `You currently do not have any orders in the "${activeFilter}" category.`}
                      </p>
                    </div>
                    <div className="pt-2">
                      <Link href="/customer">
                        <Button variant="primary" size="md">
                          Browse Home Kitchens
                        </Button>
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {orders.map((order) => (
                      <div
                        key={order.id}
                        className="bg-white rounded-3xl border border-[#ECE5DC] p-5 sm:p-6 shadow-xs space-y-4 transition-all hover:border-[#C85A32]/40"
                      >
                        {/* Header Row */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#ECE5DC]">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-extrabold text-stone-900 text-sm sm:text-base">
                                Order #{order.orderNumber}
                              </span>
                              {order.checkoutGroupId && (
                                <span className="text-[10px] text-stone-400 font-mono">
                                  (Group: {order.checkoutGroupId.slice(-6)})
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-stone-500 flex items-center gap-1.5 mt-0.5">
                              <Clock className="w-3.5 h-3.5 text-stone-400" />
                              <span>{new Date(order.createdAt).toLocaleString()}</span>
                              <span className="text-stone-300">•</span>
                              <MapPin className="w-3.5 h-3.5 text-[#C85A32]" />
                              <span className="font-semibold text-stone-700">{order.seller.displayName}</span>
                              <span className="text-stone-400">({order.seller.publicLocation})</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <OrderStatusBadge status={order.orderStatus} />
                            <PaymentBadge
                              method={order.paymentMethod}
                              status={order.paymentStatus}
                              isDemo={order.isDemoPayment}
                            />
                          </div>
                        </div>

                        {/* Dishes summary */}
                        <div className="bg-[#FAF7F2] rounded-2xl p-4 space-y-2 text-xs">
                          {order.items.map((item, idx) => {
                            const isDeliveredAndPaid = order.orderStatus === "delivered" && order.paymentStatus === "paid";
                            const isEligibleToRate = isDeliveredAndPaid && eligibleReviewKeys.has(`${order.id}_${item.dishId}`);
                            const isAlreadyReviewed = isDeliveredAndPaid && !eligibleReviewKeys.has(`${order.id}_${item.dishId}`);

                            return (
                              <div key={idx} className="flex items-center justify-between text-stone-700 py-1">
                                <div className="flex-1 pr-2">
                                  <span className="font-bold text-stone-900">{item.quantity}×</span>{" "}
                                  <span className="font-medium text-stone-800">{item.name}</span>{" "}
                                  <span className="text-stone-400">({item.portionSize})</span>
                                </div>
                                <div className="flex items-center gap-3">
                                  <span className="font-semibold text-stone-900">{formatRupee(item.itemTotal)}</span>
                                  {isEligibleToRate && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReviewModalData({
                                          isOpen: true,
                                          orderId: order.id,
                                          orderNumber: order.orderNumber,
                                          dishId: item.dishId,
                                          dishName: item.name,
                                          sellerName: order.seller.displayName,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FAF0EB] text-[#C85A32] border border-[#F6D4C7] hover:bg-[#C85A32] hover:text-white transition-all cursor-pointer shadow-2xs"
                                    >
                                      <Star className="w-3 h-3 fill-current text-amber-500" />
                                      <span>Rate Your Food</span>
                                    </button>
                                  )}
                                  {isAlreadyReviewed && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200">
                                      <Check className="w-2.5 h-2.5 text-emerald-600" />
                                      <span>Reviewed</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          <div className="pt-2 border-t border-[#ECE5DC] flex justify-between font-bold text-stone-900 text-sm">
                            <span>Total ({order.paymentMethod})</span>
                            <span className="text-[#C85A32]">{formatRupee(order.totalAmount)}</span>
                          </div>
                        </div>

                        {/* Actions Row */}
                        <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            {order.orderStatus === "cancelled" && (
                              <span className="text-xs text-stone-500 italic">
                                Order was cancelled. No charges apply.
                              </span>
                            )}
                            {order.orderStatus === "delivered" && (
                              <span className="inline-flex items-center gap-1 text-xs text-[#2C4A2D] font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Delivered successfully</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2.5 ml-auto">
                            {order.orderStatus === "delivered" &&
                              order.paymentStatus === "paid" &&
                              order.items.some((item) => eligibleReviewKeys.has(`${order.id}_${item.dishId}`)) && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    const firstEligible = order.items.find((item) =>
                                      eligibleReviewKeys.has(`${order.id}_${item.dishId}`)
                                    );
                                    if (firstEligible) {
                                      setReviewModalData({
                                        isOpen: true,
                                        orderId: order.id,
                                        orderNumber: order.orderNumber,
                                        dishId: firstEligible.dishId,
                                        dishName: firstEligible.name,
                                        sellerName: order.seller.displayName,
                                      });
                                    }
                                  }}
                                  className="text-xs gap-1.5 bg-[#FAF0EB] text-[#C85A32] border-[#F6D4C7] hover:bg-[#C85A32] hover:text-white font-bold shadow-2xs cursor-pointer"
                                >
                                  <Star className="w-3.5 h-3.5 fill-current text-amber-500" />
                                  <span>Rate Your Food</span>
                                </Button>
                              )}

                            {order.canCancel && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={cancellingOrderId === order.id}
                                onClick={() => setOrderToCancel(order)}
                                className="text-xs text-red-600 hover:text-red-700 hover:border-red-300"
                              >
                                <span>Cancel Order</span>
                              </Button>
                            )}

                            <Link href={`/orders/${order.orderNumber}`}>
                              <Button variant="primary" size="sm" className="text-xs gap-1.5 shadow-xs">
                                <span>Track Order Details</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </Button>
                            </Link>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* =========================================================================
             GUEST / UNAUTHENTICATED CUSTOMER VIEW
             ========================================================================= */
          <div className="max-w-2xl mx-auto space-y-6">
            {/* Card 1: Track Guest Order */}
            <Card className="p-6 sm:p-8 space-y-4 shadow-sm">
              <div className="flex items-center gap-3 border-b border-[#ECE5DC] pb-4">
                <div className="w-10 h-10 rounded-xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center shrink-0">
                  <Search className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-serif font-bold text-lg text-stone-900">
                    Track a Guest Order
                  </h2>
                  <p className="text-xs text-stone-500">
                    Look up live preparation status using your Order Number
                  </p>
                </div>
              </div>

              {guestLookupError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{guestLookupError}</span>
                </div>
              )}

              <form onSubmit={handleGuestTrackingSubmit} className="space-y-4 pt-1">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Order Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ORD-261105-XXXXXX"
                    value={guestOrderNumber}
                    onChange={(e) => setGuestOrderNumber(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-[#FAF7F2] text-xs font-mono text-stone-900 focus:bg-white focus:outline-none focus:border-[#C85A32]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Secret Tracking Token (Optional if ordered on this device)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 48-character secret token from order confirmation"
                    value={guestSecretToken}
                    onChange={(e) => setGuestSecretToken(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-[#FAF7F2] text-xs font-mono text-stone-900 focus:bg-white focus:outline-none focus:border-[#C85A32]"
                  />
                  <p className="text-[11px] text-stone-400 mt-1">
                    If you placed the order on this browser, your tracking credential is automatically verified via secure HttpOnly cookie.
                  </p>
                </div>

                <Button type="submit" variant="primary" size="md" fullWidth className="text-xs">
                  <Search className="w-4 h-4 mr-1.5" />
                  <span>Track Order Status</span>
                </Button>
              </form>
            </Card>

            {/* Card 2: Sign In Invitation */}
            <Card className="p-6 sm:p-8 bg-gradient-to-br from-white to-[#FAF7F2] border border-[#ECE5DC] text-center space-y-4 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-800 flex items-center justify-center mx-auto">
                <LogIn className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-serif font-bold text-base text-stone-900">
                  Have a Registered SheCook Account?
                </h3>
                <p className="text-xs text-stone-600 max-w-sm mx-auto">
                  Sign in to view all your previous orders, repeat favorite dishes, and manage your addresses.
                </p>
              </div>

              <div className="pt-2">
                <Link href="/login?redirect=/my-orders">
                  <Button variant="outline" size="md">
                    <span>Sign In to View All Orders</span>
                    <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                  </Button>
                </Link>
              </div>
            </Card>
          </div>
        )}

        {/* Cancellation Confirmation Modal */}
        {orderToCancel && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-4 shadow-2xl border border-[#ECE5DC] animate-fade-in">
              <div className="flex items-center justify-between border-b border-[#ECE5DC] pb-3">
                <div className="flex items-center gap-2 text-amber-700">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                  <h3 className="font-serif font-bold text-base text-stone-900">
                    Cancel Order #{orderToCancel.orderNumber}?
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOrderToCancel(null)}
                  className="p-1 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 text-xs text-stone-600 leading-relaxed">
                <p>
                  You are about to cancel your order from <strong>{orderToCancel.seller.displayName}</strong>.
                </p>
                <p className="text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-200">
                  ⚡ <strong>Cancellation Policy:</strong> Orders can only be cancelled before food preparation begins. Once the chef starts cooking, orders can no longer be cancelled.
                </p>
                {orderToCancel.paymentMethod === "ONLINE" && orderToCancel.paymentStatus === "paid" && (
                  <p className="text-stone-500 italic text-[11px]">
                    * Note: This was a simulated demo payment. In production, simulated refunds would follow standard payment processing guidelines.
                  </p>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#ECE5DC]">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setOrderToCancel(null)}
                  disabled={cancellingOrderId !== null}
                >
                  Keep Order
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleConfirmCancel}
                  disabled={cancellingOrderId !== null}
                  className="bg-red-600 hover:bg-red-700 text-white"
                >
                  {cancellingOrderId ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                  <span>Confirm Cancellation</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Rate Your Food Review Modal */}
        {reviewModalData && (
          <ReviewFormModal
            isOpen={reviewModalData.isOpen}
            orderId={reviewModalData.orderId}
            orderNumber={reviewModalData.orderNumber}
            dishId={reviewModalData.dishId}
            dishName={reviewModalData.dishName}
            dishImage={reviewModalData.dishImage}
            sellerName={reviewModalData.sellerName}
            onClose={() => setReviewModalData(null)}
            onSuccess={() => {
              fetchEligibleReviews();
              setToastMessage({
                type: "success",
                text: "Thank you! Your verified review has been submitted and is pending moderation.",
              });
            }}
          />
        )}
      </Container>
    </div>
  );
}
