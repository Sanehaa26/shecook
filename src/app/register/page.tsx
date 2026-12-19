"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UtensilsCrossed,
  User,
  Mail,
  Lock,
  Phone,
  ChefHat,
  MapPin,
  Sparkles,
  ArrowRight,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export default function RegisterPage() {
  const router = useRouter();
  const { registerCustomer, registerSeller } = useAuth();

  const [activeTab, setActiveTab] = useState<"customer" | "seller">("customer");

  // Common fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Seller specific fields
  const [displayName, setDisplayName] = useState("");
  const [cuisineInput, setCuisineInput] = useState("");
  const [publicLocation, setPublicLocation] = useState("");
  const [description, setDescription] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!name.trim() || !email.trim() || !password) {
      setErrorMessage("Please fill in all required fields.");
      return;
    }

    if (password.length < 6) {
      setErrorMessage("Password must be at least 6 characters long.");
      return;
    }

    setIsSubmitting(true);

    if (activeTab === "customer") {
      const result = await registerCustomer({
        name: name.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() || undefined,
      });

      setIsSubmitting(false);

      if (!result.success) {
        setErrorMessage(result.error || "Customer registration failed.");
        return;
      }

      router.push("/customer");
    } else {
      // Seller validation
      if (!cuisineInput.trim()) {
        setIsSubmitting(false);
        setErrorMessage("Please specify at least one cuisine or specialty.");
        return;
      }
      if (!publicLocation.trim()) {
        setIsSubmitting(false);
        setErrorMessage("Please enter your locality or service area (e.g., Indiranagar, Bangalore).");
        return;
      }

      const cuisineTypes = cuisineInput
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);

      const result = await registerSeller({
        name: name.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() || undefined,
        displayName: displayName.trim() || `${name.trim()}'s Kitchen`,
        cuisineTypes,
        publicLocation: publicLocation.trim(),
        description: description.trim() || undefined,
      });

      setIsSubmitting(false);

      if (!result.success) {
        setErrorMessage(result.error || "Seller registration failed.");
        return;
      }

      router.push("/seller");
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-4 py-12">
      <div className="max-w-xl w-full">
        {/* Header */}
        <div className="text-center mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 mb-3 group focus:outline-none"
          >
            <div className="w-10 h-10 rounded-xl bg-[#C85A32] flex items-center justify-center text-white shadow-sm">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <span className="font-bold text-2xl text-stone-900">SheCook</span>
          </Link>
          <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
            Create an account
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            Join the community of home food lovers and passionate home chefs
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 gap-2 bg-[#EDE7DD] p-1.5 rounded-2xl mb-6">
          <button
            type="button"
            onClick={() => {
              setActiveTab("customer");
              setErrorMessage(null);
            }}
            className={`py-2.5 px-4 rounded-xl text-sm font-semibold transition-all duration-200 flex items-center justify-center gap-2 ${
              activeTab === "customer"
                ? "bg-white text-[#C85A32] shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Customer</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("seller");
              setErrorMessage(null);
            }}
            className={`py-2.5 px-4 rounded-xl text-sm font-semibold transition-all duration-200 flex items-center justify-center gap-2 ${
              activeTab === "seller"
                ? "bg-white text-[#C85A32] shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            <ChefHat className="w-4 h-4" />
            <span>Food Seller (Chef)</span>
          </button>
        </div>

        {/* Card Box */}
        <div className="bg-white rounded-3xl p-8 border border-[#ECE5DC] shadow-sm">
          {errorMessage && (
            <div className="mb-6 p-4 rounded-2xl bg-[#FDF0ED] border border-[#F6D4C7] flex items-start gap-3 text-sm text-[#923A1A]">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#C85A32]" />
              <div className="font-medium">{errorMessage}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name */}
            <div>
              <label
                htmlFor="name"
                className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
              >
                {activeTab === "seller" ? "Your Full Name" : "Full Name"} *
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Anita Sharma"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
                />
              </div>
            </div>

            {/* Email */}
            <div>
              <label
                htmlFor="reg-email"
                className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
              >
                Email Address *
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
                />
              </div>
            </div>

            {/* Phone (optional) */}
            <div>
              <label
                htmlFor="phone"
                className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
              >
                Phone Number (optional)
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                  <Phone className="w-4 h-4" />
                </div>
                <input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="reg-password"
                className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
              >
                Password * (minimum 6 characters)
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="reg-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-stone-400 hover:text-stone-600 focus:outline-none"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Seller Specific Fields */}
            {activeTab === "seller" && (
              <div className="pt-2 border-t border-[#ECE5DC] space-y-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#C85A32]">
                  Seller Profile Information
                </div>

                <div>
                  <label
                    htmlFor="displayName"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
                  >
                    Kitchen / Business Name (optional)
                  </label>
                  <input
                    id="displayName"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Anita's Authentic Home Kitchen"
                    className="w-full px-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cuisineInput"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
                  >
                    Cuisines or Specialties * (comma-separated)
                  </label>
                  <input
                    id="cuisineInput"
                    type="text"
                    required
                    value={cuisineInput}
                    onChange={(e) => setCuisineInput(e.target.value)}
                    placeholder="e.g. North Indian, Hyderabadi, Gujarati"
                    className="w-full px-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="publicLocation"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
                  >
                    Public Locality / Service Area *
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <input
                      id="publicLocation"
                      type="text"
                      required
                      value={publicLocation}
                      onChange={(e) => setPublicLocation(e.target.value)}
                      placeholder="e.g. Indiranagar, Bangalore"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
                    />
                  </div>
                  <p className="text-[11px] text-stone-500 mt-1">
                    Your public neighborhood area shown to customers, not your private address.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="description"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
                  >
                    Short Kitchen Bio (optional)
                  </label>
                  <textarea
                    id="description"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tell customers about your recipes, culinary background, or fresh ingredients..."
                    className="w-full px-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-4 py-3.5 px-4 rounded-xl bg-[#C85A32] hover:bg-[#B34E29] text-white font-semibold text-sm shadow-sm transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating your account...</span>
                </>
              ) : (
                <>
                  <span>
                    {activeTab === "seller"
                      ? "Register as Food Seller"
                      : "Register as Customer"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-[#ECE5DC] text-center">
            <p className="text-sm text-stone-600">
              Already have an account?{" "}
              <Link
                href="/login"
                className="font-semibold text-[#C85A32] hover:text-[#923A1A] transition-colors"
              >
                Sign in here
              </Link>
            </p>
          </div>
        </div>

        {/* Public Browsing Note */}
        <div className="mt-6 text-center">
          <p className="text-xs text-stone-500">
            Customers can always{" "}
            <Link
              href="/customer"
              className="underline text-stone-700 hover:text-stone-900"
            >
              browse and view dishes without registering
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

