"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  UtensilsCrossed,
  Store,
  ChefHat,
  ShieldCheck,
  Menu,
  X,
  Sparkles,
  LogIn,
  LogOut,
  User as UserIcon,
  ShoppingBag,
  Clock,
  Star,
} from "lucide-react";
import { useSheCook } from "@/context/SheCookContext";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";

export function Navbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { sellers } = useSheCook();
  const { user, logout, isLoading } = useAuth();
  const { totalItemCount } = useCart();

  const activeSellersCount = sellers.filter((s) => s.isAvailable).length;

  const mainLinks = [
    {
      name: "Home",
      href: "/",
      icon: Sparkles,
      exact: true,
    },
    {
      name: "Explore Food",
      href: "/customer",
      icon: UtensilsCrossed,
      exact: false,
    },
  ];

  const portalLinks = [
    {
      name: "Customer",
      href: "/customer",
      icon: Store,
    },
    {
      name: "Food Seller",
      href: "/seller",
      icon: ChefHat,
    },
    {
      name: "Admin",
      href: "/admin",
      icon: ShieldCheck,
    },
  ];

  const isActive = (href: string, exact = false) => {
    if (exact) return pathname === href;
    return pathname.startsWith(href);
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case "admin":
        return "bg-purple-100 text-purple-800 border-purple-200";
      case "seller":
        return "bg-amber-100 text-amber-800 border-amber-200";
      default:
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF7F2]/95 backdrop-blur-md border-b border-[#ECE5DC]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-18">
          {/* Brand Logo & Name */}
          <Link
            href="/"
            className="flex items-center gap-3 group focus:outline-none shrink-0"
          >
            <div className="w-10 h-10 rounded-xl bg-[#C85A32] flex items-center justify-center text-white shadow-sm transition-transform group-hover:scale-105 duration-200">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="font-bold text-xl tracking-tight text-stone-900 group-hover:text-[#C85A32] transition-colors">
                  SheCook
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider bg-[#FBEBE5] text-[#923A1A] px-2 py-0.5 rounded-full border border-[#F6D4C7]/60">
                  Homemade
                </span>
              </div>
              <span className="text-[11px] text-stone-500 font-medium hidden sm:inline-block">
                Her Passion. Her Kitchen. Her Business.
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1">
            {mainLinks.map((link) => {
              const active = isActive(link.href, link.exact);
              const Icon = link.icon;
              return (
                <Link
                  key={link.name}
                  href={link.href}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200 ${
                    active
                      ? "bg-white text-[#C85A32] shadow-xs border border-[#ECE5DC] font-semibold"
                      : "text-stone-600 hover:text-stone-900 hover:bg-[#F2ECE3]"
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${
                      active ? "text-[#C85A32]" : "text-stone-500"
                    }`}
                  />
                  <span>{link.name}</span>
                </Link>
              );
            })}

            <div className="h-4 w-px bg-stone-300 mx-1.5" />

            <div className="flex items-center gap-1">
              {portalLinks.map((link) => {
                const active = pathname.startsWith(link.href);
                const Icon = link.icon;
                return (
                  <Link
                    key={link.name}
                    href={link.href}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200 ${
                      active
                        ? "bg-white text-[#C85A32] shadow-xs border border-[#ECE5DC] font-semibold"
                        : "text-stone-600 hover:text-stone-900 hover:bg-[#F2ECE3]"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${
                        active ? "text-[#C85A32]" : "text-stone-500"
                      }`}
                    />
                    <span>{link.name}</span>
                  </Link>
                );
              })}
            </div>
          </nav>

          {/* Right Status Badge, Cart & Auth Actions */}
          <div className="hidden sm:flex items-center gap-3">
            {/* Customer Cart Link with Item Counter */}
            <Link
              href="/cart"
              className={`flex items-center gap-1.5 py-1.5 px-3 rounded-full text-xs font-semibold transition-all shadow-xs border ${
                pathname === "/cart"
                  ? "bg-[#C85A32] text-white border-[#C85A32]"
                  : "bg-white text-stone-700 hover:text-[#C85A32] border-[#ECE5DC] hover:border-[#C85A32]/40"
              }`}
              title="View your shopping cart"
            >
              <div className="relative">
                <ShoppingBag className="w-4 h-4" />
                {totalItemCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-[#C85A32] text-white text-[9px] font-extrabold w-3.5 h-3.5 rounded-full flex items-center justify-center">
                    {totalItemCount}
                  </span>
                )}
              </div>
              <span className="ml-1">Cart</span>
              {totalItemCount > 0 && (
                <span className="text-[11px] font-bold text-[#C85A32]">
                  ({totalItemCount})
                </span>
              )}
            </Link>

            {/* Customer Orders Link */}
            <Link
              href="/my-orders"
              className={`flex items-center gap-1.5 py-1.5 px-3 rounded-full text-xs font-semibold transition-all shadow-xs border ${
                pathname === "/my-orders"
                  ? "bg-[#2C4A2D] text-white border-[#2C4A2D]"
                  : "bg-white text-stone-700 hover:text-[#2C4A2D] border-[#ECE5DC] hover:border-[#2C4A2D]/40"
              }`}
              title="Track and view your orders"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Orders</span>
            </Link>

            {/* Customer Reviews Link */}
            {user && (
              <Link
                href="/my-reviews"
                className={`flex items-center gap-1.5 py-1.5 px-3 rounded-full text-xs font-semibold transition-all shadow-xs border ${
                  pathname === "/my-reviews"
                    ? "bg-amber-600 text-white border-amber-600"
                    : "bg-white text-stone-700 hover:text-amber-700 border-[#ECE5DC] hover:border-amber-400/50"
                }`}
                title="My verified reviews and ratings"
              >
                <Star className="w-3.5 h-3.5" />
                <span>Reviews</span>
              </Link>
            )}

            <Link
              href="/customer"
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#EBF3EB] border border-[#CDE1CE] text-xs font-medium text-[#2C4A2D] hover:bg-[#E1EDE1] transition-colors"
              title="Real-time open kitchen status from shared state"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#426343] opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#426343]"></span>
              </span>
              <span>
                {activeSellersCount} {activeSellersCount === 1 ? "Kitchen" : "Kitchens"} Open
              </span>
            </Link>

            {/* Auth Buttons */}
            {!isLoading && (
              <>
                {user ? (
                  <div className="flex items-center gap-2 pl-2 border-l border-stone-300">
                    <Link
                      href={
                        user.role === "admin"
                          ? "/admin"
                          : user.role === "seller"
                          ? "/seller"
                          : "/customer"
                      }
                      className="flex items-center gap-1.5 py-1 px-2.5 rounded-xl bg-white border border-[#ECE5DC] hover:border-stone-400 text-xs font-medium text-stone-800 transition-all shadow-xs"
                      title="Go to dashboard"
                    >
                      <UserIcon className="w-3.5 h-3.5 text-[#C85A32]" />
                      <span className="max-w-[100px] truncate">{user.name}</span>
                      <span
                        className={`text-[9px] uppercase px-1.5 py-0.2 rounded-md font-bold border ${getRoleBadge(
                          user.role
                        )}`}
                      >
                        {user.role}
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => logout()}
                      className="p-1.5 rounded-xl text-stone-500 hover:text-stone-800 hover:bg-[#F2ECE3] transition-colors"
                      title="Sign Out"
                      aria-label="Sign Out"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 pl-2 border-l border-stone-300">
                    <Link
                      href="/login"
                      className="flex items-center gap-1.5 py-1.5 px-3 rounded-xl text-xs font-semibold text-stone-700 hover:text-stone-900 hover:bg-[#F2ECE3] transition-colors"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In</span>
                    </Link>
                    <Link
                      href="/register"
                      className="py-1.5 px-3 rounded-xl bg-[#C85A32] hover:bg-[#B34E29] text-white text-xs font-semibold shadow-xs transition-colors"
                    >
                      Register
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Mobile menu trigger */}
          <div className="flex lg:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl text-stone-700 hover:bg-[#F2ECE3] focus:outline-none"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? (
                <X className="w-6 h-6" />
              ) : (
                <Menu className="w-6 h-6" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile navigation panel */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#ECE5DC] bg-[#FAF7F2] px-4 pt-3 pb-5 space-y-3">
          <div className="px-3 py-2 bg-[#EBF3EB] rounded-xl text-xs font-medium text-[#2C4A2D] flex items-center justify-between">
            <span>Kitchen Availability:</span>
            <span className="font-semibold">
              {activeSellersCount} / {sellers.length} Active
            </span>
          </div>

          {/* Mobile Auth Status */}
          {user ? (
            <div className="p-3 bg-white rounded-xl border border-[#ECE5DC] flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-bold text-stone-900">{user.name}</span>
                <span className="text-[10px] text-stone-500 uppercase">{user.role} Account</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="flex items-center gap-1 text-xs text-stone-600 hover:text-stone-900 py-1 px-2.5 rounded-lg border border-stone-200"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 text-center rounded-xl bg-white border border-[#ECE5DC] text-xs font-semibold text-stone-800"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 text-center rounded-xl bg-[#C85A32] text-white text-xs font-semibold"
              >
                Register
              </Link>
            </div>
          )}

          <div className="space-y-1">
            {/* Mobile Cart Link */}
            <Link
              href="/cart"
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                pathname === "/cart"
                  ? "bg-white text-[#C85A32] font-semibold border border-[#ECE5DC]"
                  : "text-stone-700 hover:bg-[#F2ECE3]"
              }`}
            >
              <div className="flex items-center gap-3">
                <ShoppingBag className="w-4 h-4 text-[#C85A32]" />
                <span>Shopping Cart</span>
              </div>
              {totalItemCount > 0 && (
                <span className="bg-[#C85A32] text-white text-xs font-bold px-2 py-0.5 rounded-full">
                  {totalItemCount} {totalItemCount === 1 ? "item" : "items"}
                </span>
              )}
            </Link>

            {/* Mobile My Orders Link */}
            <Link
              href="/my-orders"
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                pathname === "/my-orders"
                  ? "bg-white text-[#2C4A2D] font-semibold border border-[#ECE5DC]"
                  : "text-stone-700 hover:bg-[#F2ECE3]"
              }`}
            >
              <Clock className="w-4 h-4 text-[#2C4A2D]" />
              <span>My Orders &amp; Tracking</span>
            </Link>

            {/* Mobile My Reviews Link */}
            {user && (
              <Link
                href="/my-reviews"
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  pathname === "/my-reviews"
                    ? "bg-white text-amber-700 font-semibold border border-[#ECE5DC]"
                    : "text-stone-700 hover:bg-[#F2ECE3]"
                }`}
              >
                <Star className="w-4 h-4 text-amber-600" />
                <span>My Reviews</span>
              </Link>
            )}

            {mainLinks.map((link) => {
              const active = isActive(link.href, link.exact);
              const Icon = link.icon;
              return (
                <Link
                  key={link.name}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? "bg-white text-[#C85A32] font-semibold border border-[#ECE5DC]"
                      : "text-stone-700 hover:bg-[#F2ECE3]"
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${
                      active ? "text-[#C85A32]" : "text-stone-500"
                    }`}
                  />
                  <span>{link.name}</span>
                </Link>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[#ECE5DC]">
            <div className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Platform Portals
            </div>
            {portalLinks.map((link) => {
              const active = pathname.startsWith(link.href);
              const Icon = link.icon;
              return (
                <Link
                  key={link.name}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? "bg-white text-[#C85A32] font-semibold border border-[#ECE5DC]"
                      : "text-stone-700 hover:bg-[#F2ECE3]"
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${
                      active ? "text-[#C85A32]" : "text-stone-500"
                    }`}
                  />
                  <span>{link.name} Portal</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
