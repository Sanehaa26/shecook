"use client";

import React, { useState, useEffect, useId, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { useCart, SellerCartGroup } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { Container } from "@/components/ui/Container";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import {
  ShoppingBag,
  ArrowLeft,
  Truck,
  ShieldCheck,
  Banknote,
  CheckCircle2,
  AlertTriangle,
  Info,
  MapPin,
  Phone,
  User as UserIcon,
  Home,
} from "lucide-react";
import {
  OnlineChannel,
  ONLINE_PAYMENT_CHANNELS,
  OnlineChannelIcon,
  OnlinePaymentChannelPanel,
  getOnlineChannelLabel,
} from "@/components/checkout/OnlinePaymentChannelPanel";

interface CustomerFormData {
  fullName: string;
  phone: string;
  deliveryAddress: string;
  locality: string;
  city: string;
  pincode: string;
  landmark: string;
  customerNote: string;
}

interface FormErrors {
  fullName?: string;
  phone?: string;
  deliveryAddress?: string;
  locality?: string;
  city?: string;
  pincode?: string;
}

type PaymentOption = "COD" | OnlineChannel;

interface PlacedOrderItem {
  dishId: string;
  name: string;
  price: number;
  portionSize: string;
  quantity: number;
  itemTotal: number;
}

interface PlacedOrder {
  id: string;
  orderNumber: string;
  sellerId: string;
  sellerName: string;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  itemCount: number;
  items: PlacedOrderItem[];
  orderStatus: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference?: string | null;
  paidAt?: string | null;
  paymentFailureReason?: string | null;
  isDemoPayment?: boolean;
  deliveryDetails?: {
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
  };
  createdAt: string;
}

interface PlacedOrderResult {
  checkoutGroupId: string;
  orders: PlacedOrder[];
  totalAmount: number;
  totalItems: number;
  orderCount: number;
  isGuest: boolean;
  guestToken?: string;
}

export default function CheckoutPage() {
  const { user } = useAuth();
  const {
    items,
    validatedCart,
    subtotal,
    totalItemCount,
    allAvailable,
    isLoading: isCartLoading,
    hasPriceChanges,
    removeItems,
    clearCart,
  } = useCart();

  // Prefer server-validated seller groups, fallback to local cached grouping
  const sellerGroups: SellerCartGroup[] = useMemo(() => {
    if (validatedCart && validatedCart.sellerGroups.length > 0) {
      return validatedCart.sellerGroups;
    }
    const map = new Map<string, SellerCartGroup>();
    for (const item of items) {
      const sId = item.cachedDish?.sellerId || "kitchen-1";
      const sName = item.cachedDish?.sellerName || "Home Kitchen";
      if (!map.has(sId)) {
        map.set(sId, {
          sellerId: sId,
          sellerName: sName,
          sellerLocation: "Local Kitchen",
          sellerIsAvailable: true,
          sellerAccountStatus: "active",
          items: [],
          sellerSubtotal: 0,
          allAvailable: true,
        });
      }
      const g = map.get(sId)!;
      const price = item.cachedDish?.price || 0;
      const itemSubtotal = price * item.quantity;
      g.items.push({
        dishId: item.dishId,
        quantity: item.quantity,
        dish: {
          id: item.dishId,
          name: item.cachedDish?.name || "Dish",
          description: "",
          price,
          currency: "INR",
          portionSize: item.cachedDish?.portionSize || "1 portion",
          category: "General",
          imageUrl:
            item.cachedDish?.imageUrl ||
            "https://images.unsplash.com/photo-1546833999-b9f581a1996d",
          isAvailable: true,
          isActive: true,
          isOrderable: true,
        },
        seller: {
          id: sId,
          displayName: sName,
          publicLocation: "Local Kitchen",
          isAvailable: true,
          accountStatus: "active",
        },
        itemSubtotal,
        isOrderable: true,
        status: "available",
        priceChanged: false,
      });
      g.sellerSubtotal += itemSubtotal;
    }
    return Array.from(map.values());
  }, [validatedCart, items]);

  // Form State - strictly in memory, never in localStorage
  const [formData, setFormData] = useState<CustomerFormData>({
    fullName: "",
    phone: "",
    deliveryAddress: "",
    locality: "",
    city: "Gurugram",
    pincode: "",
    landmark: "",
    customerNote: "",
  });

  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentOption>("COD");
  const [isPrefilled, setIsPrefilled] = useState(false);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [placedOrderData, setPlacedOrderData] = useState<PlacedOrderResult | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [isSimulatingOnlinePayment, setIsSimulatingOnlinePayment] = useState(false);
  const [simulationLoading, setSimulationLoading] = useState(false);
  const [simulationOutcome, setSimulationOutcome] = useState<"pending" | "failed" | "cancelled">("pending");
  const [simulationMessage, setSimulationMessage] = useState<string | null>(null);

  // Form field IDs for accessible labels
  const fullNameId = useId();
  const phoneId = useId();
  const addressId = useId();
  const localityId = useId();
  const cityId = useId();
  const pincodeId = useId();
  const landmarkId = useId();
  const customerNoteId = useId();

  // Prefill authenticated customer details once available
  useEffect(() => {
    if (user && !isPrefilled) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFormData((prev) => ({
        ...prev,
        fullName: prev.fullName || user.name || "",
        phone: prev.phone || user.phone || "",
      }));
      setIsPrefilled(true);
    }
  }, [user, isPrefilled]);

  // Pricing constants (Free Delivery for College Demo)
  const deliveryFee = 0;
  const estimatedTotal = subtotal + deliveryFee;

  // Indian Phone Number Validator
  const validatePhone = (val: string): boolean => {
    const clean = val.replace(/[\s\-+]/g, "");
    // Accepts 10 digits starting with 6-9, or 12 digits starting with 91 followed by 6-9
    if (/^[6-9]\d{9}$/.test(clean)) return true;
    if (/^91[6-9]\d{9}$/.test(clean)) return true;
    return false;
  };

  // Indian PIN Code Validator (6 digits, not starting with 0)
  const validatePincode = (val: string): boolean => {
    return /^[1-9][0-9]{5}$/.test(val.trim());
  };

  // Validation logic
  const validateForm = (): boolean => {
    const errs: FormErrors = {};

    if (!formData.fullName.trim()) {
      errs.fullName = "Full name is required";
    } else if (formData.fullName.trim().length < 2) {
      errs.fullName = "Name must be at least 2 characters";
    }

    if (!formData.phone.trim()) {
      errs.phone = "Phone number is required";
    } else if (!validatePhone(formData.phone)) {
      errs.phone = "Enter a valid 10-digit Indian mobile number (e.g. 9876543210)";
    }

    if (!formData.deliveryAddress.trim()) {
      errs.deliveryAddress = "Flat, house no. or street address is required";
    } else if (formData.deliveryAddress.trim().length < 5) {
      errs.deliveryAddress = "Please provide a complete street address";
    }

    if (!formData.locality.trim()) {
      errs.locality = "Locality or area is required (e.g. Sector 14, DLF Phase 2)";
    }

    if (!formData.city.trim()) {
      errs.city = "City is required";
    }

    if (!formData.pincode.trim()) {
      errs.pincode = "6-digit PIN code is required";
    } else if (!validatePincode(formData.pincode)) {
      errs.pincode = "Enter a valid 6-digit Indian PIN code (e.g. 122001)";
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleInputChange = (
    field: keyof CustomerFormData,
    value: string
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (touched[field]) {
      // Clear error as user types
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field as keyof FormErrors];
        return next;
      });
    }
  };

  const handleBlur = (field: keyof CustomerFormData) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    // Validate individual field
    validateForm();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderError(null);
    setTouched({
      fullName: true,
      phone: true,
      deliveryAddress: true,
      locality: true,
      city: true,
      pincode: true,
    });

    const isValid = validateForm();
    if (!isValid) {
      window.scrollTo({ top: 100, behavior: "smooth" });
      return;
    }

    if (!allAvailable) {
      setOrderError(
        "Some items in your cart are currently unavailable. Please review your cart first."
      );
      return;
    }

    setIsPlacingOrder(true);
    try {
      const idempotencyKey =
        "idemp_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 9);

      const payload = {
        items: items.map((i) => ({
          dishId: i.dishId,
          quantity: i.quantity,
        })),
        customer: formData,
        paymentMethod: paymentMethod === "COD" ? "COD" : "ONLINE",
        idempotencyKey,
      };

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json.error?.message || "Failed to place orders. Please try again."
        );
      }

      setPlacedOrderData(json.data);
      if (paymentMethod !== "COD") {
        setIsSimulatingOnlinePayment(true);
        setSimulationOutcome("pending");
        setSimulationMessage(null);
      }

      // Remove only confirmed dishes from the cart; retain any other dishes
      const confirmedDishIds = json.data.orders.flatMap((o: PlacedOrder) =>
        o.items.map((i) => i.dishId)
      );
      if (confirmedDishIds.length > 0) {
        removeItems(confirmedDishIds);
      } else {
        clearCart();
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: unknown) {
      setOrderError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred while placing your orders."
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const handleSimulatePayment = async (outcome: "success" | "failure" | "cancel") => {
    if (!placedOrderData) return;
    setSimulationLoading(true);
    setSimulationMessage(null);

    try {
      const activeChannel: OnlineChannel = paymentMethod === "COD" ? "UPI" : paymentMethod;
      const res = await fetch("/api/payments/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkoutGroupId: placedOrderData.checkoutGroupId,
          outcome,
          paymentChannel: activeChannel,
          guestToken: placedOrderData.guestToken,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to process payment simulation.");
      }

      // Update placedOrderData with authoritative server response
      const updatedOrdersMap = new Map<string, PlacedOrder>(
        json.data.orders.map((o: PlacedOrder) => [o.orderNumber, o])
      );

      setPlacedOrderData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          orders: prev.orders.map((ord) => {
            const upd = updatedOrdersMap.get(ord.orderNumber);
            if (upd) {
              return {
                ...ord,
                paymentStatus: upd.paymentStatus,
                paymentReference: upd.paymentReference,
                paidAt: upd.paidAt,
                paymentFailureReason: upd.paymentFailureReason,
                isDemoPayment: upd.isDemoPayment,
              };
            }
            return ord;
          }),
        };
      });

      if (outcome === "success") {
        setIsSimulatingOnlinePayment(false);
        setSimulationOutcome("pending");
      } else if (outcome === "failure") {
        const channelLabel = getOnlineChannelLabel(activeChannel);
        setSimulationOutcome("failed");
        setSimulationMessage(
          `Simulated ${channelLabel} Decline: The mock transaction was rejected for testing. Order paymentStatus is recorded as 'failed' in MongoDB.`
        );
      } else {
        setSimulationOutcome("cancelled");
        setSimulationMessage(
          "Simulated Payment Cancelled: The transaction session was abandoned. Order paymentStatus remains 'pending' in MongoDB."
        );
      }
    } catch (err: unknown) {
      setSimulationMessage(
        err instanceof Error ? err.message : "An unexpected error occurred during simulation."
      );
    } finally {
      setSimulationLoading(false);
    }
  };

  // -------------------------------------------------------------------------
  // 1. Loading & Empty Cart States (only when no order has just been placed)
  // -------------------------------------------------------------------------
  if (isCartLoading && items.length === 0 && !placedOrderData) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] py-16 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-3 border-[#C85A32] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-stone-600">Loading checkout details...</p>
        </div>
      </div>
    );
  }

  if (items.length === 0 && !placedOrderData) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] py-16">
        <Container>
          <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#ECE5DC] p-8 text-center shadow-xs space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center mx-auto">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-bold font-serif text-stone-900">Your Cart is Empty</h1>
              <p className="text-sm text-stone-600">
                You do not have any items in your cart yet. Explore our home kitchens and add some delicious fresh dishes!
              </p>
            </div>
            <Link href="/customer" className="inline-block pt-2">
              <Button variant="primary" size="md">
                Browse Home Kitchens
              </Button>
            </Link>
          </div>
        </Container>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 2. Main Checkout UI
  // -------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#FAF7F2] py-8 sm:py-12">
      <Container>
        {/* Navigation Breadcrumb */}
        <div className="flex items-center gap-3 mb-6">
          <Link
            href="/cart"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-[#C85A32] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Cart</span>
          </Link>
          <span className="text-stone-300">/</span>
          <span className="text-xs font-semibold text-[#C85A32]">Checkout</span>
        </div>

        {/* Page Header */}
        <div className="mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold font-serif text-stone-900 tracking-tight">
            Checkout & Delivery Details
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            Provide your delivery address and choose your payment method to complete your fresh home food order.
          </p>
        </div>

        {/* Unavailable items alert banner */}
        {!placedOrderData && !allAvailable && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 space-y-1">
              <p className="font-bold text-sm">Unavailable items detected in your cart</p>
              <p>
                One or more items in your cart are currently sold out or the kitchen is closed. You must remove these items before placing an order.
              </p>
              <Link
                href="/cart"
                className="inline-block mt-1 font-bold text-[#C85A32] underline hover:no-underline"
              >
                Return to Cart to resolve →
              </Link>
            </div>
          </div>
        )}

        {/* Price Change Banner */}
        {!placedOrderData && hasPriceChanges && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
            <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900">
              <span className="font-bold">Price Update: </span>
              Some dish prices have been updated in real-time to match current kitchen rates. Your order summary reflects live database prices.
            </div>
          </div>
        )}

        {/* Server Order Error Banner */}
        {orderError && (
          <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="text-xs text-red-900 space-y-1">
              <p className="font-bold text-sm">Order Processing Error</p>
              <p>{orderError}</p>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* SIMULATED ONLINE PAYMENT SCREEN (LOCAL DEMO ONLY)                */}
        {/* ================================================================= */}
        {placedOrderData && isSimulatingOnlinePayment ? (
          <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-[#ECE5DC] p-6 sm:p-10 shadow-sm space-y-6 animate-fade-in">
            {/* 1. Mandatory Academic Demo Notice */}
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 space-y-1">
                <p className="font-bold text-sm">
                  Demo Payment Mode — This is a simulated transaction. No real money will be charged.
                </p>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  This SheCook college project demo does not collect real banking credentials or transfer real funds. Use the options below to test server-side payment processing.
                </p>
              </div>
            </div>

            {/* 2. Header */}
            <div className="text-center space-y-2 border-b border-[#ECE5DC] pb-5">
              <div className="w-14 h-14 rounded-2xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center mx-auto shadow-2xs">
                <OnlineChannelIcon
                  channel={paymentMethod === "COD" ? "UPI" : paymentMethod}
                  className="w-7 h-7"
                />
              </div>
              <h2 className="text-xl sm:text-2xl font-serif font-bold text-stone-900">
                Simulated {getOnlineChannelLabel(paymentMethod === "COD" ? "UPI" : paymentMethod)} Payment
              </h2>
              <p className="text-xs text-stone-600">
                Order Reference: <strong className="font-mono text-stone-800">{placedOrderData.checkoutGroupId}</strong>
              </p>
            </div>

            {/* Interactive UPI / Card / Net Banking Channel Panel */}
            <OnlinePaymentChannelPanel
              channel={paymentMethod === "COD" ? "UPI" : paymentMethod}
              onChannelChange={(ch) => setPaymentMethod(ch)}
              showSwitcher
            />

            {/* 3. Order Summary & Amount Payable */}
            <div className="bg-[#FAF7F2] rounded-2xl p-5 border border-[#ECE5DC] space-y-3 text-xs">
              <div className="flex items-center justify-between text-stone-600">
                <span>Orders to be paid:</span>
                <span className="font-bold text-stone-900">
                  {placedOrderData.orders.length} Kitchen Order{placedOrderData.orders.length > 1 ? "s" : ""}
                </span>
              </div>

              <div className="divide-y divide-[#ECE5DC] space-y-2">
                {placedOrderData.orders.map((ord) => (
                  <div key={ord.id} className="pt-2 first:pt-0 flex justify-between items-center text-[11px]">
                    <div>
                      <span className="font-bold text-stone-800">{ord.orderNumber}</span>
                      <span className="text-stone-500"> ({ord.sellerName})</span>
                    </div>
                    <span className="font-semibold text-stone-900">₹{ord.totalAmount}</span>
                  </div>
                ))}
              </div>

              <div className="border-t border-[#ECE5DC] pt-3 flex justify-between items-baseline text-sm">
                <div>
                  <p className="font-bold text-stone-900">Amount Payable</p>
                  <p className="text-[10px] text-stone-500">Mock demo transaction total</p>
                </div>
                <span className="text-2xl font-extrabold text-[#C85A32]">
                  ₹{placedOrderData.totalAmount}
                </span>
              </div>
            </div>

            {/* 4. Feedback Alert for Failure or Cancellation */}
            {simulationMessage && (
              <div
                className={`p-4 rounded-2xl border text-xs space-y-1 ${
                  simulationOutcome === "failed"
                    ? "bg-red-50 border-red-200 text-red-900"
                    : "bg-amber-50 border-amber-200 text-amber-900"
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {simulationOutcome === "failed"
                      ? "Payment Simulation Failed (Demo Test)"
                      : "Payment Session Cancelled"}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed pl-6">{simulationMessage}</p>
              </div>
            )}

            {/* 5. Simulation Buttons */}
            <div className="space-y-3 pt-2">
              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                disabled={simulationLoading}
                onClick={() => handleSimulatePayment("success")}
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {simulationLoading
                    ? "Processing Simulation..."
                    : `Simulate Successful ${getOnlineChannelLabel(paymentMethod === "COD" ? "UPI" : paymentMethod)} Payment`}
                </span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="lg"
                fullWidth
                disabled={simulationLoading}
                onClick={() => handleSimulatePayment("failure")}
                className="border-red-300 text-red-700 hover:bg-red-50 font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <AlertTriangle className="w-4 h-4" />
                <span>Simulate Failed Payment</span>
              </Button>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={simulationLoading}
                  onClick={() => handleSimulatePayment("cancel")}
                  className="text-xs font-semibold text-stone-500 hover:text-stone-800 underline transition-colors cursor-pointer"
                >
                  Cancel Payment (Leave as Pending)
                </button>

                {simulationOutcome !== "pending" && (
                  <button
                    type="button"
                    onClick={() => setIsSimulatingOnlinePayment(false)}
                    className="text-xs font-bold text-[#C85A32] hover:underline cursor-pointer"
                  >
                    Proceed to Order Confirmation →
                  </button>
                )}
              </div>
            </div>

            {/* 6. Academic Disclaimer */}
            <div className="text-center pt-3 border-t border-[#ECE5DC] text-[11px] text-stone-400">
              SheCook Academic Demo • No real payment gateway branding • Safe local simulation
            </div>
          </div>
        ) : placedOrderData ? (
          <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-[#ECE5DC] p-6 sm:p-10 shadow-sm space-y-8 animate-fade-in">
            <div className="text-center space-y-3">
              <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-2xs">
                <CheckCircle2 className="w-12 h-12" />
              </div>
              <Badge variant="sage" size="md">
                Orders Confirmed &amp; Saved in MongoDB
              </Badge>
              <h2 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
                Thank You, {placedOrderData.orders[0]?.deliveryDetails?.customerName || formData.fullName}!
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto">
                Your fresh home-cooked order has been confirmed and queued for preparation by our neighborhood chefs.
              </p>
            </div>

            {/* Multi-Order Notification */}
            {placedOrderData.orders.length > 1 && (
              <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 space-y-1 shadow-2xs">
                <p className="font-bold text-amber-950 flex items-center gap-1.5">
                  <Home className="w-4 h-4 text-[#C85A32]" />
                  <span>
                    Multi-Kitchen Fulfillment ({placedOrderData.orders.length} Separate Orders)
                  </span>
                </p>
                <p className="text-[11px] leading-relaxed">
                  Because you ordered dishes from {placedOrderData.orders.length} independent home kitchens, each chef has been assigned an individual order to ensure food is cooked fresh.
                </p>
              </div>
            )}

            {/* Guest Order Tracking Box */}
            {placedOrderData.isGuest && placedOrderData.guestToken && (
              <div className="p-5 rounded-2xl bg-[#FAF7F2] border border-[#ECE5DC] text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Guest Order Secret Tracking Token</span>
                  </span>
                  <Badge variant="neutral" size="sm">
                    Guest Order
                  </Badge>
                </div>
                <p className="text-[11px] text-stone-600">
                  You placed this order as a guest. Please save your secret tracking token or order number to monitor food preparation and delivery:
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <code className="px-3 py-2 bg-white rounded-xl border border-stone-200 font-mono text-[11px] text-stone-800 break-all select-all flex-1">
                    {placedOrderData.guestToken}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (placedOrderData.guestToken) {
                        navigator.clipboard.writeText(placedOrderData.guestToken);
                        setCopiedToken(true);
                        setTimeout(() => setCopiedToken(false), 2000);
                      }
                    }}
                  >
                    {copiedToken ? "Copied!" : "Copy Token"}
                  </Button>
                </div>
              </div>
            )}

            {/* List of Orders Created */}
            <div className="space-y-4">
              <h3 className="font-serif font-bold text-stone-900 text-base">
                Your Orders Summary ({placedOrderData.orders.length})
              </h3>

              {placedOrderData.orders.map((ord, idx) => (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-[#ECE5DC] overflow-hidden bg-stone-50/40"
                >
                  <div className="p-4 bg-[#FAF7F2] border-b border-[#ECE5DC] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center font-bold text-[10px]">
                          {idx + 1}
                        </span>
                        <span className="font-extrabold text-stone-900">
                          Order #{ord.orderNumber}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        Kitchen: <strong>{ord.sellerName}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge variant={ord.orderStatus === "delivered" ? "sage" : "warning"} size="sm">
                        Order: {ord.orderStatus.replace(/_/g, " ").toUpperCase()}
                      </Badge>
                      <Badge
                        variant={
                          ord.paymentStatus === "paid"
                            ? "sage"
                            : ord.paymentStatus === "failed"
                            ? "terracotta"
                            : "warning"
                        }
                        size="sm"
                      >
                        Payment: {ord.paymentStatus.toUpperCase()}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-4 space-y-2 text-xs divide-y divide-[#ECE5DC]">
                    {ord.items.map((item) => (
                      <div
                        key={item.dishId}
                        className="pt-2 first:pt-0 flex items-center justify-between"
                      >
                        <div>
                          <p className="font-bold text-stone-900">{item.name}</p>
                          <p className="text-[11px] text-stone-500">
                            {item.quantity} portion{item.quantity > 1 ? "s" : ""} × ₹{item.price} ({item.portionSize})
                          </p>
                        </div>
                        <span className="font-extrabold text-stone-900">₹{item.itemTotal}</span>
                      </div>
                    ))}

                    <div className="pt-2.5 flex justify-between font-bold text-stone-900 border-t border-[#ECE5DC]">
                      <span>Kitchen Total</span>
                      <span className="text-[#C85A32]">₹{ord.totalAmount}</span>
                    </div>

                    {ord.paymentReference && (
                      <div className="pt-2 flex flex-wrap items-center justify-between text-[11px] text-stone-600 bg-emerald-50/60 p-2.5 rounded-xl border border-emerald-200">
                        <div>
                          <span className="font-bold text-emerald-950">Demo Payment Ref: </span>
                          <code className="font-mono font-bold text-emerald-800">{ord.paymentReference}</code>
                        </div>
                        {ord.paidAt && (
                          <span className="text-[10px] text-emerald-700">
                            Paid at {new Date(ord.paidAt).toLocaleTimeString()}
                          </span>
                        )}
                      </div>
                    )}

                    {ord.paymentMethod === "ONLINE" && ord.paymentStatus !== "paid" && (
                      <div className="pt-2 flex flex-wrap items-center justify-between text-[11px] bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                        <span className="text-amber-900 font-medium">
                          Simulated payment awaiting completion ({ord.paymentStatus})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsSimulatingOnlinePayment(true);
                            setSimulationOutcome("pending");
                            setSimulationMessage(null);
                          }}
                          className="font-bold text-[#C85A32] underline hover:no-underline cursor-pointer"
                        >
                          Retry Payment Simulation →
                        </button>
                      </div>
                    )}

                    <div className="pt-2 flex justify-end">
                      <Link
                        href={`/orders/${ord.orderNumber}${
                          placedOrderData.guestToken
                            ? `?token=${encodeURIComponent(placedOrderData.guestToken)}`
                            : ""
                        }`}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#C85A32] hover:underline"
                      >
                        <span>Track Order #{ord.orderNumber} Live →</span>
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Delivery Recipient Recap */}
            <div className="border border-[#ECE5DC] rounded-2xl p-4 bg-white space-y-2 text-xs">
              <h4 className="font-bold text-stone-900 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#C85A32]" />
                <span>Delivery Address</span>
              </h4>
              <p className="text-stone-700">
                {placedOrderData.orders[0]?.deliveryDetails?.deliveryAddress || formData.deliveryAddress}
              </p>
              <p className="text-stone-600 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" />
                <span>+91 {placedOrderData.orders[0]?.deliveryDetails?.customerPhone || formData.phone}</span>
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <Link href="/customer" className="w-full sm:w-1/3">
                <Button variant="outline" fullWidth size="md">
                  Continue Shopping
                </Button>
              </Link>
              <Link href="/my-orders" className="w-full sm:w-1/3">
                <Button variant="outline" fullWidth size="md">
                  My Orders
                </Button>
              </Link>
              {placedOrderData.orders.length > 0 && (
                <Link
                  href={`/orders/${placedOrderData.orders[0].orderNumber}${
                    placedOrderData.guestToken
                      ? `?token=${encodeURIComponent(placedOrderData.guestToken)}`
                      : ""
                  }`}
                  className="w-full sm:w-1/3"
                >
                  <Button variant="primary" fullWidth size="md">
                    Track Order Live
                  </Button>
                </Link>
              )}
            </div>
          </div>
        ) : (
          /* ================================================================= */
          /* CHECKOUT 2-COLUMN GRID                                            */
          /* ================================================================= */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* ------------------------------------------------------------- */}
            {/* LEFT COLUMN: Customer Details Form & Payment Method (7 cols)  */}
            {/* ------------------------------------------------------------- */}
            <div className="lg:col-span-7 space-y-6">
              {/* Account Status / Guest Banner */}
              {user ? (
                <div className="bg-[#EBF3EB] border border-[#CDE1CE] rounded-2xl p-4 text-xs text-[#2C4A2D] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <UserIcon className="w-4 h-4 shrink-0 text-[#2C4A2D]" />
                    <span>
                      Logged in as <strong>{user.name}</strong> ({user.email}). Details prefilled below.
                    </span>
                  </div>
                  <Badge variant="sage" size="sm">
                    Verified Account
                  </Badge>
                </div>
              ) : (
                <div className="bg-[#FAF0E6] border border-[#F4DACB] rounded-2xl p-4 text-xs text-stone-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <UserIcon className="w-4 h-4 shrink-0 text-[#C85A32]" />
                    <span>
                      Ordering as <strong>Guest</strong>. No account required!
                    </span>
                  </div>
                  <Link
                    href="/login?redirect=/checkout"
                    className="font-bold text-[#C85A32] underline hover:no-underline shrink-0"
                  >
                    Sign in to load saved profile →
                  </Link>
                </div>
              )}

              {/* Form Container */}
              <form onSubmit={handleSubmit} noValidate className="space-y-6">
                {/* 1. Customer Details Card */}
                <Card className="p-6 space-y-5">
                  <div className="flex items-center justify-between border-b border-[#ECE5DC] pb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center font-bold text-sm">
                        1
                      </div>
                      <h2 className="text-lg font-serif font-bold text-stone-900">
                        Delivery Recipient & Contact
                      </h2>
                    </div>
                    <span className="text-[11px] text-stone-500 font-medium">
                      * Required fields
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Full Name */}
                    <div>
                      <label
                        htmlFor={fullNameId}
                        className="block text-xs font-bold text-stone-700 mb-1.5"
                      >
                        Full Name <span className="text-[#C85A32]">*</span>
                      </label>
                      <div className="relative">
                        <input
                          id={fullNameId}
                          type="text"
                          required
                          value={formData.fullName}
                          onChange={(e) => handleInputChange("fullName", e.target.value)}
                          onBlur={() => handleBlur("fullName")}
                          placeholder="e.g. Rahul Sharma"
                          aria-invalid={Boolean(errors.fullName && touched.fullName)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-xs bg-white text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 transition-all ${
                            errors.fullName && touched.fullName
                              ? "border-red-400 focus:ring-red-200"
                              : "border-[#ECE5DC] focus:border-[#C85A32] focus:ring-[#FBEBE5]"
                          }`}
                        />
                      </div>
                      {errors.fullName && touched.fullName && (
                        <p className="mt-1 text-[11px] text-red-600 font-medium" role="alert">
                          {errors.fullName}
                        </p>
                      )}
                    </div>

                    {/* Phone Number */}
                    <div>
                      <label
                        htmlFor={phoneId}
                        className="block text-xs font-bold text-stone-700 mb-1.5"
                      >
                        Mobile Phone Number <span className="text-[#C85A32]">*</span>
                      </label>
                      <div className="relative flex">
                        <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-[#ECE5DC] bg-stone-50 text-stone-600 text-xs font-semibold select-none">
                          +91
                        </span>
                        <input
                          id={phoneId}
                          type="tel"
                          required
                          maxLength={10}
                          value={formData.phone}
                          onChange={(e) => {
                            // Only allow numbers
                            const val = e.target.value.replace(/\D/g, "");
                            handleInputChange("phone", val);
                          }}
                          onBlur={() => handleBlur("phone")}
                          placeholder="9876543210"
                          aria-invalid={Boolean(errors.phone && touched.phone)}
                          className={`w-full px-3.5 py-2.5 rounded-r-xl border text-xs bg-white text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 transition-all ${
                            errors.phone && touched.phone
                              ? "border-red-400 focus:ring-red-200"
                              : "border-[#ECE5DC] focus:border-[#C85A32] focus:ring-[#FBEBE5]"
                          }`}
                        />
                      </div>
                      {errors.phone && touched.phone && (
                        <p className="mt-1 text-[11px] text-red-600 font-medium" role="alert">
                          {errors.phone}
                        </p>
                      )}
                    </div>
                  </div>
                </Card>

                {/* 2. Delivery Address Card */}
                <Card className="p-6 space-y-5">
                  <div className="flex items-center gap-2.5 border-b border-[#ECE5DC] pb-4">
                    <div className="w-8 h-8 rounded-xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center font-bold text-sm">
                      2
                    </div>
                    <h2 className="text-lg font-serif font-bold text-stone-900">
                      Delivery Address
                    </h2>
                  </div>

                  <div className="space-y-4">
                    {/* Street Address */}
                    <div>
                      <label
                        htmlFor={addressId}
                        className="block text-xs font-bold text-stone-700 mb-1.5"
                      >
                        Flat, House No., Building & Street <span className="text-[#C85A32]">*</span>
                      </label>
                      <input
                        id={addressId}
                        type="text"
                        required
                        value={formData.deliveryAddress}
                        onChange={(e) => handleInputChange("deliveryAddress", e.target.value)}
                        onBlur={() => handleBlur("deliveryAddress")}
                        placeholder="e.g. Flat 402, Tower B, Palm Grove Apts, Main Road"
                        aria-invalid={Boolean(errors.deliveryAddress && touched.deliveryAddress)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-xs bg-white text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 transition-all ${
                          errors.deliveryAddress && touched.deliveryAddress
                            ? "border-red-400 focus:ring-red-200"
                            : "border-[#ECE5DC] focus:border-[#C85A32] focus:ring-[#FBEBE5]"
                        }`}
                      />
                      {errors.deliveryAddress && touched.deliveryAddress && (
                        <p className="mt-1 text-[11px] text-red-600 font-medium" role="alert">
                          {errors.deliveryAddress}
                        </p>
                      )}
                    </div>

                    {/* Locality & Landmark */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor={localityId}
                          className="block text-xs font-bold text-stone-700 mb-1.5"
                        >
                          Locality / Area <span className="text-[#C85A32]">*</span>
                        </label>
                        <input
                          id={localityId}
                          type="text"
                          required
                          value={formData.locality}
                          onChange={(e) => handleInputChange("locality", e.target.value)}
                          onBlur={() => handleBlur("locality")}
                          placeholder="e.g. Sector 14 / DLF Phase 2"
                          aria-invalid={Boolean(errors.locality && touched.locality)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-xs bg-white text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 transition-all ${
                            errors.locality && touched.locality
                              ? "border-red-400 focus:ring-red-200"
                              : "border-[#ECE5DC] focus:border-[#C85A32] focus:ring-[#FBEBE5]"
                          }`}
                        />
                        {errors.locality && touched.locality && (
                          <p className="mt-1 text-[11px] text-red-600 font-medium" role="alert">
                            {errors.locality}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={landmarkId}
                          className="block text-xs font-bold text-stone-700 mb-1.5"
                        >
                          Landmark <span className="text-stone-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          id={landmarkId}
                          type="text"
                          value={formData.landmark}
                          onChange={(e) => handleInputChange("landmark", e.target.value)}
                          placeholder="e.g. Near Mother Dairy / Community Center"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECE5DC] text-xs bg-white text-stone-900 placeholder-stone-400 focus:outline-none focus:border-[#C85A32] focus:ring-2 focus:ring-[#FBEBE5]"
                        />
                      </div>
                    </div>

                    {/* City & PIN Code */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor={cityId}
                          className="block text-xs font-bold text-stone-700 mb-1.5"
                        >
                          City <span className="text-[#C85A32]">*</span>
                        </label>
                        <input
                          id={cityId}
                          type="text"
                          required
                          value={formData.city}
                          onChange={(e) => handleInputChange("city", e.target.value)}
                          onBlur={() => handleBlur("city")}
                          placeholder="e.g. Gurugram"
                          aria-invalid={Boolean(errors.city && touched.city)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-xs bg-white text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 transition-all ${
                            errors.city && touched.city
                              ? "border-red-400 focus:ring-red-200"
                              : "border-[#ECE5DC] focus:border-[#C85A32] focus:ring-[#FBEBE5]"
                          }`}
                        />
                        {errors.city && touched.city && (
                          <p className="mt-1 text-[11px] text-red-600 font-medium" role="alert">
                            {errors.city}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={pincodeId}
                          className="block text-xs font-bold text-stone-700 mb-1.5"
                        >
                          PIN Code <span className="text-[#C85A32]">*</span>
                        </label>
                        <input
                          id={pincodeId}
                          type="text"
                          required
                          maxLength={6}
                          value={formData.pincode}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, "");
                            handleInputChange("pincode", val);
                          }}
                          onBlur={() => handleBlur("pincode")}
                          placeholder="e.g. 122001"
                          aria-invalid={Boolean(errors.pincode && touched.pincode)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-xs bg-white text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 transition-all ${
                            errors.pincode && touched.pincode
                              ? "border-red-400 focus:ring-red-200"
                              : "border-[#ECE5DC] focus:border-[#C85A32] focus:ring-[#FBEBE5]"
                          }`}
                        />
                        {errors.pincode && touched.pincode && (
                          <p className="mt-1 text-[11px] text-red-600 font-medium" role="alert">
                            {errors.pincode}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Delivery Instructions / Customer Note */}
                    <div>
                      <label
                        htmlFor={customerNoteId}
                        className="block text-xs font-bold text-stone-700 mb-1.5"
                      >
                        Delivery Instructions or Chef Note{" "}
                        <span className="text-stone-400 font-normal">(Optional)</span>
                      </label>
                      <textarea
                        id={customerNoteId}
                        rows={2}
                        value={formData.customerNote}
                        onChange={(e) => handleInputChange("customerNote", e.target.value)}
                        placeholder="e.g. Please leave with security / ring bell once / moderate spice preferred"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECE5DC] text-xs bg-white text-stone-900 placeholder-stone-400 focus:outline-none focus:border-[#C85A32] focus:ring-2 focus:ring-[#FBEBE5]"
                      />
                    </div>
                  </div>
                </Card>

                {/* 3. Payment Method Selection UI */}
                <Card className="p-6 space-y-4">
                  <div className="flex items-center gap-2.5 border-b border-[#ECE5DC] pb-4">
                    <div className="w-8 h-8 rounded-xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center font-bold text-sm">
                      3
                    </div>
                    <div>
                      <h2 className="text-lg font-serif font-bold text-stone-900">
                        Payment Selection
                      </h2>
                      <p className="text-xs text-stone-500">
                        Choose how you would like to pay upon arrival or for demo simulation
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {/* COD Option */}
                    <label
                      onClick={() => setPaymentMethod("COD")}
                      className={`relative flex items-start gap-3 p-4 rounded-2xl border cursor-pointer transition-all ${
                        paymentMethod === "COD"
                          ? "border-[#C85A32] bg-[#FBEBE5]/30 ring-2 ring-[#C85A32]/20 shadow-2xs"
                          : "border-[#ECE5DC] bg-white hover:border-stone-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="COD"
                        checked={paymentMethod === "COD"}
                        onChange={() => setPaymentMethod("COD")}
                        className="mt-1 text-[#C85A32] focus:ring-[#C85A32]"
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <Banknote className="w-4 h-4 text-emerald-600" />
                          <span className="text-xs font-bold text-stone-900">
                            Cash on Delivery (COD)
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500 leading-relaxed">
                          Pay cash or scan UPI QR upon food delivery at your door.
                        </p>
                      </div>
                    </label>

                    {/* Online Payment Channels: UPI, Card, Net Banking (Demo) */}
                    {ONLINE_PAYMENT_CHANNELS.map((ch) => {
                      const selected = paymentMethod === ch.id;
                      return (
                        <label
                          key={ch.id}
                          onClick={() => setPaymentMethod(ch.id)}
                          className={`relative flex items-start gap-3 p-4 rounded-2xl border cursor-pointer transition-all ${
                            selected
                              ? "border-[#C85A32] bg-[#FBEBE5]/30 ring-2 ring-[#C85A32]/20 shadow-2xs"
                              : "border-[#ECE5DC] bg-white hover:border-stone-300"
                          }`}
                        >
                          <input
                            type="radio"
                            name="paymentMethod"
                            value={ch.id}
                            checked={selected}
                            onChange={() => setPaymentMethod(ch.id)}
                            className="mt-1 text-[#C85A32] focus:ring-[#C85A32]"
                          />
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <OnlineChannelIcon
                                channel={ch.id}
                                className="w-4 h-4 text-[#C85A32]"
                              />
                              <span className="text-xs font-bold text-stone-900">
                                {ch.label} (Demo)
                              </span>
                            </div>
                            <p className="text-[11px] text-stone-500 leading-relaxed">
                              {ch.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  {paymentMethod !== "COD" && (
                    <OnlinePaymentChannelPanel channel={paymentMethod} />
                  )}

                  <div className="text-[11px] text-stone-500 bg-stone-50 p-3 rounded-xl border border-[#ECE5DC] flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Secure Checkout: Order records and pricing are verified live against MongoDB upon placement.
                    </span>
                  </div>
                </Card>

                {/* Submit Action */}
                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    size="lg"
                    disabled={!allAvailable || isPlacingOrder}
                    className="shadow-sm font-bold text-sm cursor-pointer"
                  >
                    {isPlacingOrder ? (
                      <span className="flex items-center gap-2">
                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Placing Your Orders in MongoDB...</span>
                      </span>
                    ) : (
                      <span>
                        {paymentMethod !== "COD"
                          ? `Place Order & Pay via ${getOnlineChannelLabel(paymentMethod)} (Demo)`
                          : "Place Order (Cash on Delivery)"}{" "}
                        · ₹{estimatedTotal}
                      </span>
                    )}
                  </Button>
                </div>
              </form>
            </div>

            {/* ------------------------------------------------------------- */}
            {/* RIGHT COLUMN: Order Summary & Multi-Seller Review (5 cols)    */}
            {/* ------------------------------------------------------------- */}
            <div className="lg:col-span-5 space-y-6">
              {/* Multi-Seller Explanation Banner */}
              {sellerGroups.length > 1 && (
                <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 space-y-1.5 shadow-2xs">
                  <div className="flex items-center gap-2 font-bold text-amber-950">
                    <Home className="w-4 h-4 text-[#C85A32]" />
                    <span>Multi-Seller Order ({sellerGroups.length} Kitchens)</span>
                  </div>
                  <p className="leading-relaxed text-[11px]">
                    You have chosen dishes from <strong>{sellerGroups.length} different home kitchens</strong>. Separate orders will be dispatched so each chef can prepare your meal fresh with authentic home care.
                  </p>
                </div>
              )}

              {/* Order Review Cards Grouped by Seller */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif font-bold text-stone-900 text-base">
                    Order Items Breakdown ({totalItemCount} {totalItemCount === 1 ? "item" : "items"})
                  </h3>
                  <Link
                    href="/cart"
                    className="text-xs font-semibold text-[#C85A32] hover:underline"
                  >
                    Edit Cart
                  </Link>
                </div>

                {sellerGroups.map((group, groupIndex) => (
                  <Card key={group.sellerId} className="overflow-hidden">
                    {/* Kitchen Header */}
                    <div className="bg-[#FAF7F2] p-4 border-b border-[#ECE5DC] flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center font-bold text-xs shrink-0">
                          {groupIndex + 1}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-bold text-xs text-stone-900 truncate">
                            {group.sellerName}
                          </h4>
                          <p className="text-[10px] text-stone-500 truncate flex items-center gap-1">
                            <MapPin className="w-2.5 h-2.5" />
                            <span>{group.sellerLocation}</span>
                          </p>
                        </div>
                      </div>
                      <Badge variant="sage" size="sm">
                        Order #{groupIndex + 1}
                      </Badge>
                    </div>

                    {/* Dish Items */}
                    <CardContent className="p-4 divide-y divide-[#ECE5DC] space-y-3">
                      {group.items.map((item) => {
                        const dishImage =
                          item.dish?.imageUrl ||
                          "https://images.unsplash.com/photo-1546833999-b9f581a1996d";
                        const dishName = item.dish?.name || "Home Cooked Dish";
                        const portion = item.dish?.portionSize || "1 portion";
                        const unitPrice = item.currentPrice ?? item.cachedPrice ?? 0;

                        return (
                          <div
                            key={item.dishId}
                            className="pt-3 first:pt-0 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-stone-100 shrink-0 border border-[#ECE5DC]">
                                <Image
                                  src={dishImage}
                                  alt={dishName}
                                  fill
                                  sizes="48px"
                                  unoptimized={dishImage.startsWith("/api/") || dishImage.startsWith("data:")}
                                  className="object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-bold text-stone-900 truncate">{dishName}</p>
                                <p className="text-[11px] text-stone-500">
                                  Qty: {item.quantity} × ₹{unitPrice}
                                </p>
                                <span className="text-[10px] text-stone-400">({portion})</span>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-extrabold text-stone-900">
                                ₹{item.itemSubtotal}
                              </span>
                            </div>
                          </div>
                        );
                      })}

                      {/* Seller Subtotal */}
                      <div className="pt-3 flex items-center justify-between text-xs font-bold text-stone-800">
                        <span>Kitchen Subtotal:</span>
                        <span className="text-[#C85A32]">₹{group.sellerSubtotal}</span>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Pricing & Billing Summary Card */}
              <Card className="p-5 space-y-4">
                <h4 className="font-bold text-sm text-stone-900 border-b border-[#ECE5DC] pb-3">
                  Bill Summary
                </h4>

                <div className="space-y-2 text-xs text-stone-600">
                  <div className="flex justify-between">
                    <span>Items Subtotal</span>
                    <span className="font-semibold text-stone-900">₹{subtotal}</span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Delivery Fee</span>
                    </span>
                    <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 text-[11px]">
                      FREE (College Demo)
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span>Taxes & Packaging</span>
                    <span className="font-semibold text-stone-900">₹0 (Included)</span>
                  </div>
                </div>

                <div className="border-t border-[#ECE5DC] pt-3 flex justify-between items-baseline">
                  <div>
                    <p className="font-bold text-sm text-stone-900">Estimated Total</p>
                    <p className="text-[10px] text-stone-500">Includes all applicable fees</p>
                  </div>
                  <span className="text-xl font-extrabold text-[#C85A32]">
                    ₹{estimatedTotal}
                  </span>
                </div>

                <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#ECE5DC] text-[11px] text-stone-500 space-y-1">
                  <div className="flex items-center gap-1.5 text-stone-700 font-bold">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>No Hidden Fees Guarantee</span>
                  </div>
                  <p>SheCook ensures 100% price transparency. What you see is what you pay.</p>
                </div>
              </Card>

              {/* Kitchen Hygiene & Quality Guarantee */}
              <div className="bg-white rounded-2xl border border-[#ECE5DC] p-4 text-xs text-stone-500 space-y-2 shadow-2xs">
                <div className="flex items-center gap-2 text-stone-800 font-bold text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>SheCook Freshness Promise</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Every meal is made-to-order by passionate home cooks in certified, hygienic residential kitchens.
                </p>
              </div>
            </div>
          </div>
        )}
      </Container>
    </div>
  );
}
