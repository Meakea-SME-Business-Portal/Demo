"use client";

import { useState } from "react";
import { AlertCircle, Eye, EyeOff, Layers, Lock } from "lucide-react";

interface SignInViewProps {
  username: string;
  password: string;
  loading: boolean;
  error: string | null;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onFillAccount: (username: string, password: string) => void;
}

export default function SignInView({
  username,
  password,
  loading,
  error,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
  onFillAccount,
}: SignInViewProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="obsidian-backdrop grid min-h-screen w-full lg:grid-cols-12">
      {/* Left Panel: Editorial Showcase */}
      <section className="signin-left-grid flex flex-col justify-between border-b border-[#3f3f46] px-6 py-8 sm:px-12 sm:py-12 lg:col-span-7 lg:border-b-0 lg:border-r">
        <header className="flex items-center gap-4">
          <div className="glass-surface flex h-11 w-11 items-center justify-center rounded-xl border border-[rgba(148,163,184,0.4)]">
            <Layers className="h-[22px] w-[22px] text-[#f8fafc]" />
          </div>
          <div>
            <div className="text-[15px] font-semibold leading-[22px] tracking-[0.1px] text-white">
              Management System Demo
            </div>
            <div className="font-mono-code text-[11px] font-medium leading-[16px] tracking-[0.2px] text-[#a1a1aa]">
              MULTI-TENANT EDITION
            </div>
          </div>
        </header>

        <div className="my-14 max-w-[576px] space-y-6 lg:my-0">
          <h1 className="font-serif-display text-3xl font-semibold leading-[1.18] tracking-[-0.5px] text-[#f8fafc] sm:text-[44px] sm:leading-[52px]">
            Precision Command for
            <br />
            Multi-Tenant Operations.
          </h1>
          <p className="max-w-[500px] text-[14px] leading-[22px] tracking-[0.1px] text-[#a1a1aa]">
            Unified record governance, Supabase row-level isolation, and MEAKEA SSO
            federation engineered for executive and client-scoped workspaces.
          </p>
        </div>

        <div className="hidden h-6 lg:block" />
      </section>

      {/* Right Panel: Glassmorphic Workspace Sign-In */}
      <main className="flex items-center justify-center px-6 py-10 sm:px-12 lg:col-span-5">
        <div className="glass-surface w-full max-w-[448px] rounded-2xl border border-[rgba(148,163,184,0.35)] p-7 backdrop-blur-xl sm:p-[33px]">
          <div className="space-y-1">
            <h2 className="font-serif-display text-[30px] font-semibold leading-[38px] tracking-[-0.25px] text-[#f8fafc]">
              Workspace Sign-In
            </h2>
            <p className="text-[14px] leading-[22px] tracking-[0.1px] text-[#a1a1aa]">
              Enter your tenant credentials or select a seeded role profile below.
            </p>
          </div>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="username"
                className="block text-[13px] font-semibold tracking-[0.25px] text-white"
              >
                Username
              </label>
              <input
                id="username"
                type="text"
                required
                value={username}
                onChange={(e) => onUsernameChange(e.target.value)}
                placeholder="seavlang"
                className="font-mono-code w-full rounded-lg border border-[#3f3f46] bg-[#070709]/80 px-3.5 py-2.5 text-[13px] font-medium text-[#f8fafc] placeholder:text-[#a1a1aa]/60 focus:border-[#cbd5e1] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="password"
                className="block text-[13px] font-semibold tracking-[0.25px] text-white"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => onPasswordChange(e.target.value)}
                  placeholder="Enter workspace password"
                  className="font-mono-code w-full rounded-lg border border-[#3f3f46] bg-[#070709]/80 py-2.5 pl-3.5 pr-10 text-[13px] font-medium text-[#f8fafc] placeholder:text-[#a1a1aa]/60 focus:border-[#cbd5e1] focus:outline-none"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#a1a1aa] transition hover:text-[#f8fafc]"
                >
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="silver-cta mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg px-6 py-3 text-[13px] font-semibold tracking-[0.25px] transition disabled:opacity-60"
            >
              <Lock className="h-[18px] w-[18px]" />
              {loading ? "Signing In..." : "Sign In to Workspace"}
            </button>
          </form>

          {/* Seeded Accounts Quick-Fill Tray */}
          <div className="mt-6 space-y-2 border-t border-[#27272a] pt-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.55px] text-[#a1a1aa]">
              SEEDED ACCOUNTS
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#27272a] bg-[#070709]/60 px-3 py-3">
              <div>
                <div className="font-mono-code text-[13px] font-medium leading-[20px] text-white">
                  @seavlang · Admin
                </div>
                <div className="text-[11px] font-semibold leading-[16px] tracking-[0.5px] text-[#a1a1aa]">
                  Full tenant scope (ALL)
                </div>
              </div>
              <button
                type="button"
                onClick={() => onFillAccount("seavlang", "@STRONGPASSWORd1")}
                className="rounded-lg border border-[#3f3f46] bg-[#16181f] px-3 py-2 text-[11px] font-semibold tracking-[0.5px] text-[#cbd5e1] transition hover:border-[#94a3b8] hover:text-white"
              >
                Fill Admin
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#27272a] bg-[#070709]/60 px-3 py-3">
              <div>
                <div className="font-mono-code text-[13px] font-medium leading-[20px] text-white">
                  @seavlang.client · Client
                </div>
                <div className="text-[11px] font-semibold leading-[16px] tracking-[0.5px] text-[#a1a1aa]">
                  Isolated workspace (OWN)
                </div>
              </div>
              <button
                type="button"
                onClick={() => onFillAccount("seavlang.client", "@STRONGPASSWORd1")}
                className="rounded-lg border border-[#3f3f46] bg-[#16181f] px-3 py-2 text-[11px] font-semibold tracking-[0.5px] text-[#cbd5e1] transition hover:border-[#94a3b8] hover:text-white"
              >
                Fill Client
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
