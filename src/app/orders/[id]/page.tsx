"use client";

import React, { useEffect, useState, use, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Container } from "@/components/ui/Container";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { formatRupee } from "@/lib/formatters";
import {
  Clock,
  AlertTriangle,
  ArrowLeft,
  Truck,
  MapPin,
  Phone,
  Banknote,
  ChefHat,
  ShieldCheck,
  CreditCard,
  XCircle,
  X,
  RefreshCw,
  Home,
  Check,
  Loader2,
  Lock,
  Star,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ReviewFormModal } from "@/components/reviews/ReviewFormModal";
import {
  OnlineChannel,
  OnlinePaymentChannelPanel,
  getOnlineChannelLabel,
} from "@/components/checkout/OnlinePaymentChannelPanel";

interface OrderTrackingData {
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
  deliveryDetails: {
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
  };
  customerNote?: string;
  isGuest: boolean;
  canCancel?: boolean;
  isMultiSellerCheckout?: boolean;
  groupOrders?: OrderTrackingData[];
  createdAt: string;
  updatedAt: string;
}

const ORDER_STATUS_STEPS = [
  { key: "pending", label: "Order Placed", desc: "Waiting for kitchen review" },
  { key: "confirmed", label: "Confirmed", desc: "Kitchen accepted your order" },
  { key: "preparing", label: "Preparing", desc: "Chef is cooking your fresh meal" },
  { key: "ready", label: "Ready", desc: "Packed & awaiting delivery partner" },
  { key: "out_for_delivery", label: "Out for Delivery", desc: "Meal is on its way to you" },
  { key: "delivered", label: "Delivered", desc: "Meal delivered! Enjoy your food" },
];

function OrderTrackingContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = use(paramsPromise);
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const urlToken = searchParams.get("token") || searchParams.get("guestToken") || "";
  const [token, setToken] = useState<string>(urlToken);

  const [order, setOrder] = useState<OrderTrackingData | null>(null);
  const [activeOrderNumber, setActiveOrderNumber] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isUnauthorized, setIsUnauthorized] = useState(false);

  // Review state
  const [eligibleReviewKeys, setEligibleReviewKeys] = useState<Set<string>>(new Set());
  const [reviewModalData, setReviewModalData] = useState<{
    isOpen: boolean;
    orderId: string;
    orderNumber: string;
    dishId: string;
    dishName: string;
    sellerName: string;
  } | null>(null);

  // Manual token input for guest tracking if cookie/URL token not present
  const [manualToken, setManualToken] = useState("");

  // Payment simulation modal
  const [showSimulateModal, setShowSimulateModal] = useState(false);
  const [selectedOnlineChannel, setSelectedOnlineChannel] = useState<OnlineChannel>("UPI");
  const [simulatingLoading, setSimulatingLoading] = useState(false);
  const [simulateError, setSimulateError] = useState<string | null>(null);

  // Cancellation states
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const fetchOrder = async (overrideToken = token) => {
    setIsLoading(true);
    setError(null);
    setIsUnauthorized(false);
    try {
      const url = `/api/orders/${encodeURIComponent(id)}${overrideToken ? `?token=${encodeURIComponent(overrideToken)}` : ""}`;
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          ...(overrideToken ? { "x-guest-token": overrideToken } : {}),
        },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (res.status === 403) {
          setIsUnauthorized(true);
        }
        throw new Error(data.error?.message || "Order details could not be found.");
      }
      setOrder(data.data);
      if (!activeOrderNumber) {
        setActiveOrderNumber(data.data.orderNumber);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load order status.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    async function initialLoad() {
      try {
        const url = `/api/orders/${encodeURIComponent(id)}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
        const res = await fetch(url, {
          headers: {
            Accept: "application/json",
            ...(token ? { "x-guest-token": token } : {}),
          },
        });
        const data = await res.json();
        if (!isMounted) return;
        if (!res.ok || !data.success) {
          if (res.status === 403) {
            setIsUnauthorized(true);
          }
          throw new Error(data.error?.message || "Order details could not be found.");
        }
        setOrder(data.data);
        setActiveOrderNumber(data.data.orderNumber);

        // Fetch eligible review items for authenticated user
        if (user && !data.data.isGuest) {
          fetch("/api/reviews/eligible")
            .then((res) => res.json())
            .then((json) => {
              if (isMounted && json?.data?.eligibleItems) {
                const keys = new Set<string>(
                  json.data.eligibleItems.map(
                    (item: { orderId: string; dishId: string }) => `${item.orderId}_${item.dishId}`
                  )
                );
                setEligibleReviewKeys(keys);
              }
            })
            .catch(() => {});
        }
      } catch (err: unknown) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : "Failed to load order status.");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    initialLoad();

    return () => {
      isMounted = false;
    };
  }, [id, token, user]);

  // Selected order (supports multi-seller checkout group switching)
  const currentOrder =
    order?.groupOrders && order.groupOrders.length > 1
      ? order.groupOrders.find((o) => o.orderNumber === activeOrderNumber) || order
      : order;

  // Handle Online Payment Simulation
  const handleSimulate = async (outcome: "success" | "failure" | "cancel") => {
    if (!currentOrder) return;
    setSimulatingLoading(true);
    setSimulateError(null);
    try {
      const res = await fetch("/api/payments/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: currentOrder.orderNumber,
          outcome,
          paymentChannel: selectedOnlineChannel,
          guestToken: token,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to process payment simulation.");
      }
      setShowSimulateModal(false);
      await fetchOrder();
    } catch (err: unknown) {
      setSimulateError(err instanceof Error ? err.message : "Simulation request failed.");
    } finally {
      setSimulatingLoading(false);
    }
  };

  // Handle Customer Cancellation
  const handleCancelOrder = async () => {
    if (!currentOrder) return;
    setIsCancelling(true);
    setCancelFeedback(null);
    try {
      const res = await fetch(`/api/orders/${currentOrder.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestToken: token }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || "Failed to cancel order.");
      }
      setShowCancelModal(false);
      setCancelFeedback({
        type: "success",
        text: `Order #${currentOrder.orderNumber} was cancelled successfully.`,
      });
      await fetchOrder();
    } catch (err: unknown) {
      setCancelFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to cancel order.",
      });
    } finally {
      setIsCancelling(false);
    }
  };

  // Handle manual guest token submission
  const handleManualTokenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    setToken(manualToken.trim());
    fetchOrder(manualToken.trim());
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] py-16 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-3 border-[#C85A32] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-stone-600">
            Loading Cash on Delivery (COD) and Online order tracking...
          </p>
        </div>
      </div>
    );
  }

  // Unauthorized guest state: Prompt for secret tracking token
  if (isUnauthorized) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] py-16">
        <Container>
          <div className="max-w-md mx-auto bg-white rounded-3xl border border-[#ECE5DC] p-8 text-center space-y-5 shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-bold font-serif text-stone-900">
                Secret Tracking Token Required
              </h1>
              <p className="text-xs text-stone-600 leading-relaxed">
                To protect customer privacy and prevent sequential order lookup, guest tracking requires your secret token.
              </p>
            </div>

            <form onSubmit={handleManualTokenSubmit} className="space-y-3 text-left">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Secret Guest Tracking Token
                </label>
                <input
                  type="text"
                  required
                  placeholder="Paste your 48-character tracking token"
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-[#FAF7F2] text-xs font-mono text-stone-900 focus:bg-white focus:outline-none focus:border-[#C85A32]"
                />
              </div>

              <Button type="submit" variant="primary" size="md" fullWidth className="text-xs">
                <span>Unlock Order Status</span>
              </Button>
            </form>

            <div className="pt-2 border-t border-[#ECE5DC] flex justify-between items-center text-xs">
              <Link href="/my-orders" className="text-[#C85A32] hover:underline font-semibold">
                ← Look Up Another Order
              </Link>
              <Link href="/login" className="text-stone-600 hover:underline">
                Sign In With Account
              </Link>
            </div>
          </div>
        </Container>
      </div>
    );
  }

  if (error || !currentOrder) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] py-16">
        <Container>
          <div className="max-w-md mx-auto bg-white rounded-3xl border border-[#ECE5DC] p-8 text-center space-y-4 shadow-2xs">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-bold font-serif text-stone-900">
              Unable to Track Order
            </h1>
            <p className="text-xs text-stone-600 leading-relaxed">
              {error || "Could not retrieve order details."}
            </p>
            <div className="pt-2 flex flex-col gap-2">
              <Button variant="primary" size="md" onClick={() => fetchOrder()}>
                Retry
              </Button>
              <Link href="/my-orders">
                <Button variant="outline" size="md" fullWidth>
                  Return to Orders
                </Button>
              </Link>
            </div>
          </div>
        </Container>
      </div>
    );
  }

  const isCancelled = currentOrder.orderStatus === "cancelled";
  const currentStepIdx = ORDER_STATUS_STEPS.findIndex((s) => s.key === currentOrder.orderStatus);
  const activeStep = currentStepIdx === -1 ? 0 : currentStepIdx;
  const canCancel = currentOrder.canCancel || currentOrder.orderStatus === "pending" || currentOrder.orderStatus === "confirmed";

  return (
    <div className="min-h-screen bg-[#FAF7F2] py-8 sm:py-12">
      <Container>
        {/* Navigation Breadcrumb */}
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/my-orders"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-[#C85A32] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>My Orders &amp; History</span>
          </Link>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => fetchOrder()}
            className="text-xs text-stone-600 hover:text-stone-900 gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Status</span>
          </Button>
        </div>

        {/* Cancellation / Action Feedback */}
        {cancelFeedback && (
          <div
            className={`mb-6 p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold transition-all shadow-xs ${
              cancelFeedback.type === "success"
                ? "bg-[#EBF3EB] border-[#CDE1CE] text-[#2C4A2D]"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {cancelFeedback.type === "success" ? (
                <Check className="w-4 h-4 text-[#547B55] shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>{cancelFeedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setCancelFeedback(null)}
              className="p-1 hover:opacity-75 focus:outline-none"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Multi-Seller Checkout Group Banner */}
        {order?.groupOrders && order.groupOrders.length > 1 && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-50/90 border border-amber-200 text-xs text-amber-950 space-y-3 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Home className="w-4 h-4 text-[#C85A32] shrink-0" />
                <span className="font-bold text-sm">
                  Multi-Kitchen Checkout Group ({order.groupOrders.length} Kitchens)
                </span>
              </div>
              <span className="text-[11px] text-amber-800">
                Independent orders prepared fresh by each home chef
              </span>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {order.groupOrders.map((grpOrder, idx) => {
                const isSelected = grpOrder.orderNumber === currentOrder.orderNumber;
                return (
                  <button
                    key={grpOrder.id}
                    type="button"
                    onClick={() => setActiveOrderNumber(grpOrder.orderNumber)}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      isSelected
                        ? "bg-[#C85A32] text-white shadow-xs"
                        : "bg-white text-stone-700 border border-amber-200 hover:border-amber-300"
                    }`}
                  >
                    <span>Kitchen #{idx + 1}: {grpOrder.seller.displayName}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-md font-bold uppercase ${
                        isSelected ? "bg-white/20 text-white" : "bg-stone-100 text-stone-600"
                      }`}
                    >
                      {grpOrder.orderStatus}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Page Header */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-bold font-serif text-stone-900 tracking-tight">
                Order #{currentOrder.orderNumber}
              </h1>
              <Badge variant={currentOrder.paymentMethod === "COD" ? "terracotta" : "neutral"} size="md">
                {currentOrder.paymentMethod === "COD" ? "Cash on Delivery (COD)" : "Online Payment (Demo)"}
              </Badge>
              {currentOrder.isGuest && (
                <Badge variant="outline" size="sm">
                  Guest Order
                </Badge>
              )}
            </div>
            <p className="text-xs sm:text-sm text-stone-600 mt-1 flex items-center gap-1.5 flex-wrap">
              <MapPin className="w-3.5 h-3.5 text-[#C85A32]" />
              <span>Home Kitchen:</span>
              <strong>{currentOrder.seller.displayName}</strong>
              <span className="text-stone-400">({currentOrder.seller.publicLocation})</span>
            </p>
          </div>

          {canCancel && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowCancelModal(true)}
              className="text-xs text-red-600 hover:text-red-700 hover:border-red-300 self-start sm:self-auto"
            >
              <span>Cancel Order</span>
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Status Timeline & Items (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Status Progress Card */}
            <Card className="p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-[#ECE5DC] pb-4">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[#C85A32]" />
                  <div>
                    <h2 className="font-serif font-bold text-base text-stone-900">
                      Live Order Progress
                    </h2>
                    <p className="text-[11px] text-stone-500">
                      Placed: {new Date(currentOrder.createdAt).toLocaleTimeString()} • Updated:{" "}
                      {new Date(currentOrder.updatedAt).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
                <Badge
                  variant={
                    isCancelled
                      ? "terracotta"
                      : currentOrder.orderStatus === "delivered"
                      ? "sage"
                      : "warning"
                  }
                  size="sm"
                >
                  {currentOrder.orderStatus.replace(/_/g, " ").toUpperCase()}
                </Badge>
              </div>

              {/* CANCELLED STATE NOTICE */}
              {isCancelled ? (
                <div className="p-5 rounded-2xl bg-stone-100 border border-stone-200 space-y-2 text-stone-700">
                  <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
                    <XCircle className="w-5 h-5 text-red-600" />
                    <span>Order Cancelled</span>
                  </div>
                  <p className="text-xs leading-relaxed text-stone-600">
                    This order was cancelled on {new Date(currentOrder.updatedAt).toLocaleString()}. The kitchen has ceased all preparation, and no delivery will take place.
                  </p>
                  {currentOrder.paymentMethod === "ONLINE" && (
                    <p className="text-[11px] text-stone-500 italic pt-1 border-t border-stone-200">
                      Simulated Online Payment: In demo mode, no real money was transferred.
                    </p>
                  )}
                </div>
              ) : (
                /* Step Timeline */
                <div className="space-y-4 pt-1">
                  {ORDER_STATUS_STEPS.map((step, idx) => {
                    const isDone = idx <= activeStep;
                    const isCurrent = idx === activeStep;

                    return (
                      <div key={step.key} className="flex items-start gap-3">
                        <div className="flex flex-col items-center">
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                              isCurrent
                                ? "bg-[#C85A32] text-white ring-4 ring-[#FBEBE5]"
                                : isDone
                                ? "bg-emerald-600 text-white"
                                : "bg-stone-200 text-stone-500"
                            }`}
                          >
                            {isDone ? "✓" : idx + 1}
                          </div>
                          {idx < ORDER_STATUS_STEPS.length - 1 && (
                            <div
                              className={`w-0.5 h-7 my-1 ${
                                idx < activeStep ? "bg-emerald-500" : "bg-stone-200"
                              }`}
                            />
                          )}
                        </div>
                        <div className="space-y-0.5 pt-0.5">
                          <p
                            className={`text-xs font-bold ${
                              isCurrent
                                ? "text-[#C85A32]"
                                : isDone
                                ? "text-stone-900"
                                : "text-stone-400"
                            }`}
                          >
                            {step.label}
                          </p>
                          <p className="text-[11px] text-stone-500">{step.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Payment Status Notice (COD or ONLINE) */}
            {currentOrder.paymentMethod === "COD" ? (
              <Card className="p-5 border-emerald-200 bg-emerald-50/50 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-xs">
                  <Banknote className="w-4 h-4 text-emerald-700" />
                  <span>Cash on Delivery (COD)</span>
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  Payment status remains <strong>Pending</strong> until cash or UPI scan is handed to the delivery partner upon arrival at your door. You do not need to pay anything in advance.
                </p>
              </Card>
            ) : currentOrder.paymentStatus === "paid" ? (
              <Card className="p-5 border-emerald-200 bg-emerald-50/60 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-xs">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>Online Payment Simulated &amp; Confirmed (Demo)</span>
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  This transaction was simulated as paid. Demo reference: <strong>{currentOrder.paymentReference || "DEMO-PAY"}</strong>. No real funds were charged.
                </p>
              </Card>
            ) : currentOrder.paymentStatus === "refunded" ? (
              <Card className="p-5 border-stone-200 bg-stone-50 space-y-2">
                <div className="flex items-center gap-2 text-stone-900 font-bold text-xs">
                  <RefreshCw className="w-4 h-4 text-stone-600" />
                  <span>Simulated Refund Recorded</span>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Because this simulated online order was cancelled before cooking began, payment was recorded as refunded.
                </p>
              </Card>
            ) : currentOrder.paymentStatus === "failed" ? (
              <Card className="p-5 border-red-200 bg-red-50/70 space-y-3">
                <div className="flex items-center gap-2 text-red-900 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4 text-red-700" />
                  <span>Simulated Online Payment Failed</span>
                </div>
                <p className="text-xs text-red-800 leading-relaxed">
                  {currentOrder.paymentFailureReason || "The simulated payment was declined. Your order remains pending."}
                </p>
                <div className="pt-1">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setShowSimulateModal(true)}
                    className="bg-red-700 hover:bg-red-800 text-white text-xs cursor-pointer"
                  >
                    Retry Payment Simulation
                  </Button>
                </div>
              </Card>
            ) : (
              <Card className="p-5 border-amber-200 bg-amber-50/70 space-y-3">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                  <CreditCard className="w-4 h-4 text-amber-700" />
                  <span>Online Payment Awaiting Simulation</span>
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  This online order is awaiting simulated payment completion. Click below to test payment simulation:
                </p>
                <div className="pt-1">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setShowSimulateModal(true)}
                    className="text-xs cursor-pointer"
                  >
                    Complete Payment Simulation
                  </Button>
                </div>
              </Card>
            )}

            {/* Items Card */}
            <Card className="p-6 space-y-4">
              <h3 className="font-serif font-bold text-base text-stone-900 border-b border-[#ECE5DC] pb-3 flex items-center gap-2">
                <ChefHat className="w-4 h-4 text-[#C85A32]" />
                <span>Dishes in this Order</span>
              </h3>

              <div className="divide-y divide-[#ECE5DC] space-y-3">
                {currentOrder.items.map((item) => {
                  const isDeliveredAndPaid = currentOrder.orderStatus === "delivered" && currentOrder.paymentStatus === "paid";
                  const canRate = !currentOrder.isGuest && Boolean(user) && isDeliveredAndPaid && eligibleReviewKeys.has(`${currentOrder.id}_${item.dishId}`);
                  const isAlreadyReviewed = !currentOrder.isGuest && Boolean(user) && isDeliveredAndPaid && !eligibleReviewKeys.has(`${currentOrder.id}_${item.dishId}`);

                  return (
                    <div
                      key={item.dishId}
                      className="pt-3 first:pt-0 flex items-center justify-between text-xs py-1"
                    >
                      <div className="flex-1 pr-2">
                        <p className="font-bold text-stone-900">{item.name}</p>
                        <p className="text-[11px] text-stone-500">
                          {item.quantity} portion{item.quantity > 1 ? "s" : ""} × ₹{item.price} ({item.portionSize})
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-extrabold text-stone-900">₹{item.itemTotal}</span>
                        {canRate && (
                          <button
                            type="button"
                            onClick={() =>
                              setReviewModalData({
                                isOpen: true,
                                orderId: currentOrder.id,
                                orderNumber: currentOrder.orderNumber,
                                dishId: item.dishId,
                                dishName: item.name,
                                sellerName: currentOrder.seller.displayName,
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
              </div>
            </Card>
          </div>

          {/* Right Column: Billing & Delivery Summary (5 cols) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Bill Summary */}
            <Card className="p-6 space-y-4">
              <h3 className="font-bold text-sm text-stone-900 border-b border-[#ECE5DC] pb-3">
                Payment Summary
              </h3>

              <div className="space-y-2 text-xs text-stone-600">
                <div className="flex justify-between">
                  <span>Items Subtotal</span>
                  <span className="font-semibold text-stone-900">₹{currentOrder.subtotal}</span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Delivery Fee</span>
                  </span>
                  <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 text-[11px]">
                    FREE (Demo)
                  </span>
                </div>

                <div className="flex justify-between">
                  <span>Payment Method</span>
                  <span className="font-bold text-stone-900">
                    {currentOrder.paymentMethod === "COD" ? "Cash on Delivery" : "Online Payment (Demo)"}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span>Payment Status</span>
                  <Badge
                    variant={
                      currentOrder.paymentStatus === "paid"
                        ? "sage"
                        : currentOrder.paymentStatus === "failed"
                        ? "terracotta"
                        : "warning"
                    }
                    size="sm"
                  >
                    {currentOrder.paymentStatus.toUpperCase()}
                  </Badge>
                </div>

                {currentOrder.paymentReference && (
                  <div className="flex justify-between items-center pt-1 border-t border-[#ECE5DC] text-[11px]">
                    <span className="text-stone-500">Demo Reference</span>
                    <code className="font-mono font-bold text-stone-800">{currentOrder.paymentReference}</code>
                  </div>
                )}

                {currentOrder.paidAt && (
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-stone-500">Paid At</span>
                    <span className="text-stone-700">{new Date(currentOrder.paidAt).toLocaleTimeString()}</span>
                  </div>
                )}
              </div>

              <div className="border-t border-[#ECE5DC] pt-3 flex justify-between items-baseline">
                <div>
                  <p className="font-bold text-sm text-stone-900">
                    {currentOrder.paymentStatus === "paid"
                      ? "Amount Paid (Demo)"
                      : currentOrder.paymentMethod === "COD"
                      ? "Amount Due on Delivery"
                      : "Amount Payable (Online)"}
                  </p>
                  <p className="text-[10px] text-stone-500">
                    {currentOrder.paymentStatus === "paid"
                      ? "Simulated transaction completed"
                      : currentOrder.paymentMethod === "COD"
                      ? "Pay cash or scan UPI QR upon arrival"
                      : "Simulated online transaction"}
                  </p>
                </div>
                <span className="text-xl font-extrabold text-[#C85A32]">
                  {formatRupee(currentOrder.totalAmount)}
                </span>
              </div>
            </Card>

            {/* Delivery Recipient Info */}
            <Card className="p-5 space-y-3 text-xs">
              <h4 className="font-bold text-stone-900 flex items-center gap-1.5 border-b border-[#ECE5DC] pb-2">
                <MapPin className="w-4 h-4 text-[#C85A32]" />
                <span>Delivery Details</span>
              </h4>

              <div className="space-y-1 text-stone-700">
                <p className="font-bold text-stone-900">{currentOrder.deliveryDetails.customerName}</p>
                <p className="flex items-center gap-1.5 text-stone-600">
                  <Phone className="w-3.5 h-3.5" />
                  <span>+91 {currentOrder.deliveryDetails.customerPhone}</span>
                </p>
                <p className="text-stone-600 leading-relaxed pt-1">
                  {currentOrder.deliveryDetails.deliveryAddress}
                </p>
                {currentOrder.customerNote && (
                  <p className="text-stone-500 italic pt-1 border-t border-[#ECE5DC] mt-2">
                    Note: &ldquo;{currentOrder.customerNote}&rdquo;
                  </p>
                )}
              </div>
            </Card>

            {/* Quality Promise */}
            <div className="bg-white rounded-2xl border border-[#ECE5DC] p-4 text-xs text-stone-500 space-y-2 shadow-2xs">
              <div className="flex items-center gap-2 text-stone-800 font-bold text-xs">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>SheCook Authenticity</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Thank you for supporting women home chefs in your neighborhood!
              </p>
            </div>
          </div>
        </div>

        {/* Cancellation Confirmation Modal */}
        {showCancelModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-4 shadow-2xl border border-[#ECE5DC] animate-fade-in">
              <div className="flex items-center justify-between border-b border-[#ECE5DC] pb-3">
                <div className="flex items-center gap-2 text-amber-700">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                  <h3 className="font-serif font-bold text-base text-stone-900">
                    Cancel Order #{currentOrder.orderNumber}?
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  className="p-1 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 text-xs text-stone-600 leading-relaxed">
                <p>
                  Are you sure you want to cancel this order from <strong>{currentOrder.seller.displayName}</strong>?
                </p>
                <p className="text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-200">
                  ⚡ <strong>Cancellation Policy:</strong> Orders can be cancelled while in <em>Order Placed</em> or <em>Confirmed</em> status. Once food preparation begins, orders cannot be cancelled.
                </p>
                {currentOrder.paymentMethod === "ONLINE" && currentOrder.paymentStatus === "paid" && (
                  <p className="text-stone-500 italic text-[11px]">
                    * Demo Notice: This is a simulated transaction. No actual money was charged.
                  </p>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#ECE5DC]">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCancelModal(false)}
                  disabled={isCancelling}
                >
                  Keep Order
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleCancelOrder}
                  disabled={isCancelling}
                  className="bg-red-600 hover:bg-red-700 text-white"
                >
                  {isCancelling ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                  <span>Confirm Cancellation</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Online Payment Simulation Modal */}
        {showSimulateModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-[#ECE5DC] animate-fade-in">
              <div className="flex items-center justify-between border-b border-[#ECE5DC] pb-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-[#C85A32]" />
                  <h3 className="font-serif font-bold text-base text-stone-900">
                    Online Payment Simulation
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSimulateModal(false)}
                  className="p-1 rounded-lg text-stone-400 hover:text-stone-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2 text-xs text-stone-600">
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                  <span className="font-bold block">College Demo Notice:</span>
                  <p>
                    Demo Payment Mode — This is a simulated transaction. No real money will be charged or collected.
                  </p>
                </div>
                <div className="flex justify-between py-1 border-b border-stone-200 font-semibold text-stone-800">
                  <span>Amount Payable:</span>
                  <span className="text-base text-[#C85A32] font-bold">
                    ₹{currentOrder.totalAmount}
                  </span>
                </div>
              </div>

              <OnlinePaymentChannelPanel
                channel={selectedOnlineChannel}
                onChannelChange={setSelectedOnlineChannel}
                showSwitcher
              />

              {simulateError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {simulateError}
                </div>
              )}

              <div className="space-y-2 pt-2">
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  disabled={simulatingLoading}
                  onClick={() => handleSimulate("success")}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs"
                >
                  Simulate Successful {getOnlineChannelLabel(selectedOnlineChannel)} Payment
                </Button>

                <Button
                  variant="outline"
                  size="md"
                  fullWidth
                  disabled={simulatingLoading}
                  onClick={() => handleSimulate("failure")}
                  className="border-red-300 text-red-700 hover:bg-red-50 text-xs"
                >
                  Simulate Failed Payment
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  fullWidth
                  disabled={simulatingLoading}
                  onClick={() => handleSimulate("cancel")}
                  className="text-stone-500 hover:text-stone-800 text-xs"
                >
                  Cancel / Close Payment
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Review Form Modal */}
        {reviewModalData && (
          <ReviewFormModal
            isOpen={reviewModalData.isOpen}
            orderId={reviewModalData.orderId}
            orderNumber={reviewModalData.orderNumber}
            dishId={reviewModalData.dishId}
            dishName={reviewModalData.dishName}
            sellerName={reviewModalData.sellerName}
            onClose={() => setReviewModalData(null)}
            onSuccess={() => {
              setEligibleReviewKeys((prev) => {
                const next = new Set(prev);
                next.delete(`${reviewModalData.orderId}_${reviewModalData.dishId}`);
                return next;
              });
            }}
          />
        )}
      </Container>
    </div>
  );
}

export default function OrderTrackingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF7F2] py-16 flex items-center justify-center">
          <div className="text-center space-y-3">
            <div className="w-10 h-10 border-3 border-[#C85A32] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-medium text-stone-600">
              Loading Cash on Delivery (COD) and Online order tracking...
            </p>
          </div>
        </div>
      }
    >
      <OrderTrackingContent paramsPromise={params} />
    </Suspense>
  );
}
