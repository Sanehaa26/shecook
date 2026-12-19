"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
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
  RefreshCw,
} from "lucide-react";

export interface OrderTrackingData {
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
  deliveryDetails: {
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    locality?: string;
    city?: string;
    pincode?: string;
    landmark?: string;
  };
  customerNote?: string;
  isGuest: boolean;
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

interface OrderTrackingClientProps {
  initialOrder: OrderTrackingData | null;
  initialError: string | null;
  orderIdentifier: string;
  token?: string;
}

export function OrderTrackingClient({
  initialOrder,
  initialError,
  orderIdentifier,
  token = "",
}: OrderTrackingClientProps) {
  const [order, setOrder] = useState<OrderTrackingData | null>(initialOrder);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const fetchOrder = async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      const url = `/api/orders/${encodeURIComponent(orderIdentifier)}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Order details could not be found.");
      }
      setOrder(data.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load order status.");
    } finally {
      setIsRefreshing(false);
    }
  };

  if (error || !order) {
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
              {error || "Could not retrieve order details. Guest orders require a secret tracking token."}
            </p>
            <div className="pt-2 flex flex-col gap-2">
              <Button variant="primary" size="md" onClick={fetchOrder}>
                Retry
              </Button>
              <Link href="/customer">
                <Button variant="outline" size="md" fullWidth>
                  Return to Home
                </Button>
              </Link>
            </div>
          </div>
        </Container>
      </div>
    );
  }

  const currentStepIdx = ORDER_STATUS_STEPS.findIndex((s) => s.key === order.orderStatus);
  const activeStep = currentStepIdx === -1 ? 0 : currentStepIdx;

  return (
    <div className="min-h-screen bg-[#FAF7F2] py-8 sm:py-12">
      <Container>
        {/* Navigation Breadcrumb */}
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/customer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-[#C85A32] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Continue Shopping</span>
          </Link>

          <Button
            variant="ghost"
            size="sm"
            onClick={fetchOrder}
            disabled={isRefreshing}
            className="text-xs text-stone-600 hover:text-stone-900 gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            <span>{isRefreshing ? "Updating..." : "Refresh Status"}</span>
          </Button>
        </div>

        {/* Page Header */}
        <div className="mb-8">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold font-serif text-stone-900 tracking-tight">
              Order #{order.orderNumber}
            </h1>
            <Badge variant="terracotta" size="md">
              Cash on Delivery (COD)
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-stone-600 mt-1">
            Home Kitchen: <strong>{order.seller.displayName}</strong> ({order.seller.publicLocation})
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Status Timeline & Items (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Status Progress Card */}
            <Card className="p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-[#ECE5DC] pb-4">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[#C85A32]" />
                  <h2 className="font-serif font-bold text-base text-stone-900">
                    Live Order Status
                  </h2>
                </div>
                <Badge variant={order.orderStatus === "delivered" ? "sage" : "warning"} size="sm">
                  {order.orderStatus.replace(/_/g, " ").toUpperCase()}
                </Badge>
              </div>

              {/* Step Timeline */}
              <div className="space-y-4">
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
            </Card>

            {/* COD Payment Rule Notice */}
            <Card className="p-5 border-emerald-200 bg-emerald-50/50 space-y-2">
              <div className="flex items-center gap-2 text-emerald-900 font-bold text-xs">
                <Banknote className="w-4 h-4 text-emerald-700" />
                <span>Cash on Delivery (COD) Payment Pending</span>
              </div>
              <p className="text-xs text-emerald-800 leading-relaxed">
                As per SheCook safety regulations, payment status remains <strong>Pending</strong> until cash or UPI scan payment is physically collected upon arrival at your door. You do not need to pay anything in advance.
              </p>
            </Card>

            {/* Items Card */}
            <Card className="p-6 space-y-4">
              <h3 className="font-serif font-bold text-base text-stone-900 border-b border-[#ECE5DC] pb-3 flex items-center gap-2">
                <ChefHat className="w-4 h-4 text-[#C85A32]" />
                <span>Dishes in this Order</span>
              </h3>

              <div className="divide-y divide-[#ECE5DC] space-y-3">
                {order.items.map((item) => (
                  <div
                    key={item.dishId}
                    className="pt-3 first:pt-0 flex items-center justify-between text-xs"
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
                  <span className="font-semibold text-stone-900">₹{order.subtotal}</span>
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
                  <span className="font-bold text-stone-900">Cash on Delivery</span>
                </div>

                <div className="flex justify-between items-center">
                  <span>Payment Status</span>
                  <Badge variant="warning" size="sm">
                    {order.paymentStatus.toUpperCase()}
                  </Badge>
                </div>
              </div>

              <div className="border-t border-[#ECE5DC] pt-3 flex justify-between items-baseline">
                <div>
                  <p className="font-bold text-sm text-stone-900">Amount Due on Delivery</p>
                  <p className="text-[10px] text-stone-500">Pay cash or scan UPI QR upon arrival</p>
                </div>
                <span className="text-xl font-extrabold text-[#C85A32]">
                  ₹{order.totalAmount}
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
                <p className="font-bold text-stone-900">{order.deliveryDetails.customerName}</p>
                <p className="flex items-center gap-1.5 text-stone-600">
                  <Phone className="w-3.5 h-3.5" />
                  <span>+91 {order.deliveryDetails.customerPhone}</span>
                </p>
                <p className="text-stone-600 leading-relaxed pt-1">
                  {order.deliveryDetails.deliveryAddress}
                </p>
                {order.customerNote && (
                  <p className="text-stone-500 italic pt-1 border-t border-[#ECE5DC] mt-2">
                    Note: &ldquo;{order.customerNote}&rdquo;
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
      </Container>
    </div>
  );
}

