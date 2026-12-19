"use client";

import React, { useState } from "react";
import { Smartphone, CreditCard, Landmark, ShieldCheck } from "lucide-react";

export type OnlineChannel = "UPI" | "CARD" | "NET_BANKING";

export const ONLINE_PAYMENT_CHANNELS: ReadonlyArray<{
  id: OnlineChannel;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: "UPI",
    label: "UPI",
    shortLabel: "UPI",
    description: "Pay with Google Pay, PhonePe, Paytm, or UPI ID (Demo).",
  },
  {
    id: "CARD",
    label: "Credit / Debit Card",
    shortLabel: "Card",
    description: "Pay using Visa, Mastercard, or RuPay card (Demo).",
  },
  {
    id: "NET_BANKING",
    label: "Net Banking",
    shortLabel: "Net Banking",
    description: "Pay directly from your bank account (Demo).",
  },
];

export function getOnlineChannelLabel(channel: OnlineChannel): string {
  return ONLINE_PAYMENT_CHANNELS.find((c) => c.id === channel)?.label || "Online Payment";
}

export function OnlineChannelIcon({
  channel,
  className = "w-4 h-4",
}: {
  channel: OnlineChannel;
  className?: string;
}) {
  if (channel === "UPI") return <Smartphone className={className} />;
  if (channel === "CARD") return <CreditCard className={className} />;
  return <Landmark className={className} />;
}

const UPI_APPS = ["Google Pay", "PhonePe", "Paytm", "BHIM UPI"];
const CARD_NETWORKS = ["Visa", "Mastercard", "RuPay"];
const NET_BANKING_BANKS = [
  "State Bank of India",
  "HDFC Bank",
  "ICICI Bank",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Bank of Baroda",
];

interface OnlinePaymentChannelPanelProps {
  channel: OnlineChannel;
  onChannelChange?: (channel: OnlineChannel) => void;
  showSwitcher?: boolean;
}

export function OnlinePaymentChannelPanel({
  channel,
  onChannelChange,
  showSwitcher = false,
}: OnlinePaymentChannelPanelProps) {
  const [selectedUpiApp, setSelectedUpiApp] = useState<string>("Google Pay");
  const [demoUpiId, setDemoUpiId] = useState<string>("demo@okicici");
  const [selectedCardNetwork, setSelectedCardNetwork] = useState<string>("Visa");
  const [demoCardNumber, setDemoCardNumber] = useState<string>("4111 •••• •••• 1111");
  const [demoCardExpiry, setDemoCardExpiry] = useState<string>("12/28");
  const [selectedBank, setSelectedBank] = useState<string>("State Bank of India");

  return (
    <div className="rounded-2xl border border-[#ECE5DC] bg-[#FAF7F2] p-4 space-y-3">
      {showSwitcher && onChannelChange && (
        <div className="grid grid-cols-3 gap-2">
          {ONLINE_PAYMENT_CHANNELS.map((item) => {
            const active = channel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChannelChange(item.id)}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? "bg-[#C85A32] text-white border-[#C85A32] shadow-2xs"
                    : "bg-white text-stone-700 border-[#ECE5DC] hover:border-[#C85A32]/50"
                }`}
              >
                <OnlineChannelIcon channel={item.id} className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      )}

      {channel === "UPI" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-700">
              Select UPI App (Demo)
            </span>
            <span className="text-[10px] font-semibold text-[#C85A32] bg-[#FBEBE5] px-2 py-0.5 rounded-full">
              Instant Demo UPI
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {UPI_APPS.map((app) => (
              <button
                key={app}
                type="button"
                onClick={() => setSelectedUpiApp(app)}
                className={`py-2 px-2.5 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                  selectedUpiApp === app
                    ? "border-[#C85A32] bg-white text-[#C85A32] ring-1 ring-[#C85A32]/30 shadow-2xs"
                    : "border-[#ECE5DC] bg-white/70 text-stone-700 hover:bg-white"
                }`}
              >
                {app}
              </button>
            ))}
          </div>
          <div>
            <label
              htmlFor="demoUpiIdInput"
              className="block text-[11px] font-semibold text-stone-600 mb-1"
            >
              Demo UPI ID ({selectedUpiApp})
            </label>
            <input
              id="demoUpiIdInput"
              type="text"
              value={demoUpiId}
              onChange={(e) => setDemoUpiId(e.target.value)}
              placeholder="yourname@okaxis"
              className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
            />
          </div>
        </div>
      )}

      {channel === "CARD" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-700">
              Credit / Debit Card (Demo)
            </span>
            <div className="flex items-center gap-1">
              {CARD_NETWORKS.map((net) => (
                <button
                  key={net}
                  type="button"
                  onClick={() => setSelectedCardNetwork(net)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                    selectedCardNetwork === net
                      ? "bg-[#C85A32] text-white border-[#C85A32]"
                      : "bg-white text-stone-600 border-stone-200 hover:border-stone-300"
                  }`}
                >
                  {net}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="demoCardNumberInput"
                className="block text-[11px] font-semibold text-stone-600 mb-1"
              >
                Demo {selectedCardNetwork} Card Number
              </label>
              <input
                id="demoCardNumberInput"
                type="text"
                value={demoCardNumber}
                onChange={(e) => setDemoCardNumber(e.target.value)}
                placeholder="4111 •••• •••• 1111"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs font-mono text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
              />
            </div>
            <div>
              <label
                htmlFor="demoCardExpiryInput"
                className="block text-[11px] font-semibold text-stone-600 mb-1"
              >
                Expiry (MM/YY)
              </label>
              <input
                id="demoCardExpiryInput"
                type="text"
                value={demoCardExpiry}
                onChange={(e) => setDemoCardExpiry(e.target.value)}
                placeholder="12/28"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs font-mono text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
              />
            </div>
          </div>
        </div>
      )}

      {channel === "NET_BANKING" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-700">
              Select Bank (Demo Net Banking)
            </span>
            <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
              Bank Redirect Demo
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {NET_BANKING_BANKS.map((bank) => (
              <button
                key={bank}
                type="button"
                onClick={() => setSelectedBank(bank)}
                className={`py-2 px-2.5 rounded-xl border text-[11px] font-semibold text-left truncate transition-all cursor-pointer ${
                  selectedBank === bank
                    ? "border-[#C85A32] bg-white text-[#C85A32] ring-1 ring-[#C85A32]/30 shadow-2xs"
                    : "border-[#ECE5DC] bg-white/70 text-stone-700 hover:bg-white"
                }`}
                title={bank}
              >
                {bank}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="text-[10px] text-stone-500 flex items-center gap-1.5 pt-0.5">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>
          Demo payment preview only — no real bank credentials are stored or charged.
        </span>
      </p>
    </div>
  );
}
