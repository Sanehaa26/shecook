"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  UtensilsCrossed,
  Mail,
  Lock,
  ArrowRight,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  CheckCircle,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");

  const { user, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage("Please enter both email and password.");
      return;
    }

    setIsSubmitting(true);
    const result = await login(email.trim(), password);
    setIsSubmitting(false);

    if (!result.success) {
      setErrorMessage(result.error || "Invalid email or password.");
      return;
    }

    // Role-based redirect
    if (redirectParam) {
      router.push(redirectParam);
    } else if (result.role === "admin") {
      router.push("/admin");
    } else if (result.role === "seller") {
      router.push("/seller");
    } else {
      router.push("/customer");
    }
  };

  if (user) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-[#ECE5DC] shadow-sm text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#EBF3EB] text-[#2C4A2D] flex items-center justify-center mx-auto mb-4">
            <CheckCircle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-stone-900 mb-1">
            Already Signed In
          </h2>
          <p className="text-sm text-stone-600 mb-6">
            You are signed in as <span className="font-semibold">{user.name}</span> ({user.role}).
          </p>
          <div className="flex flex-col gap-3">
            <Link
              href={
                user.role === "admin"
                  ? "/admin"
                  : user.role === "seller"
                    ? "/seller"
                    : "/customer"
              }
              className="w-full py-3 px-4 rounded-xl bg-[#C85A32] text-white font-medium hover:bg-[#B34E29] transition-colors"
            >
              Go to Your Dashboard
            </Link>
            <Link
              href="/customer"
              className="w-full py-3 px-4 rounded-xl bg-[#FAF7F2] text-stone-700 font-medium hover:bg-[#F2ECE3] transition-colors"
            >
              Browse Food Marketplace
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full">
        {/* Card Header */}
        <div className="text-center mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 mb-4 group focus:outline-none"
          >
            <div className="w-10 h-10 rounded-xl bg-[#C85A32] flex items-center justify-center text-white shadow-sm">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <span className="font-bold text-2xl text-stone-900">SheCook</span>
          </Link>
          <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
            Welcome back
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            Sign in to your Customer, Food Seller, or Admin account
          </p>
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
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold uppercase tracking-wider text-stone-700"
                >
                  Password
                </label>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-11 py-3 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 placeholder-stone-400 bg-white"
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

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-3.5 px-4 rounded-xl bg-[#C85A32] hover:bg-[#B34E29] text-white font-semibold text-sm shadow-sm transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-[#ECE5DC] text-center">
            <p className="text-sm text-stone-600">
              Don&apos;t have an account yet?{" "}
              <Link
                href="/register"
                className="font-semibold text-[#C85A32] hover:text-[#923A1A] transition-colors"
              >
                Register here
              </Link>
            </p>
          </div>
        </div>

        {/* Public Browsing Note */}
        <div className="mt-6 text-center">
          <p className="text-xs text-stone-500">
            Just want to explore dishes?{" "}
            <Link
              href="/customer"
              className="underline text-stone-700 hover:text-stone-900"
            >
              Browse the menu without signing in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#C85A32]" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

