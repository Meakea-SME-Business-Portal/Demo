"use client";

import { useState } from "react";
import {
  Layers,
  LogOut,
  Network,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import type { AdminTelemetry, AuthProvider, PublicUser } from "@/lib/db";

interface AdminDashboardViewProps {
  user: PublicUser;
  telemetry: AdminTelemetry | null;
  onSignOut: () => void;
}

function formatAuthProvider(provider: AuthProvider): string {
  switch (provider) {
    case "MEAKEA_SSO":
      return "MEAKEA SSO";
    case "MEAKEA_GATEWAY":
      return "MEAKEA Gateway";
    case "LOCAL":
      return "Local Auth";
  }
}

export default function AdminDashboardView({
  user,
  telemetry,
  onSignOut,
}: AdminDashboardViewProps) {
  const [inspectingUser, setInspectingUser] = useState<
    AdminTelemetry["recentUsers"][number] | null
  >(null);

  const kpis = telemetry?.kpis ?? {
    totalJoinedUsers: 0,
    joinedThisWeek: 0,
    activeChannels: 0,
    meakeaSsoLoginPercent: 0,
  };
  const velocity = telemetry?.joinVelocity ?? [];
  const momGrowthPercent = telemetry?.momGrowthPercent ?? 0;
  const usersByChannel = telemetry?.usersByChannel ?? [];
  const recentUsers = telemetry?.recentUsers ?? [];

  const maxChannelMembers = Math.max(
    1,
    ...usersByChannel.map((c) => c.memberCount),
  );

  // Build SVG path coordinates cleanly for the 7-month User Join Velocity area chart
  const chartWidth = 720;
  const chartHeight = 200;
  const padLeft = 40;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 34;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const maxY = Math.max(4, ...velocity.map((v) => v.cumulativeUsers));

  const points = velocity.map((pt, idx) => {
    const x =
      velocity.length > 1
        ? padLeft + (idx / (velocity.length - 1)) * plotW
        : padLeft + plotW / 2;
    const y = padTop + plotH - (pt.cumulativeUsers / maxY) * plotH;
    return { ...pt, x, y };
  });

  const linePath =
    points.length > 0
      ? points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")
      : "";
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : "";

  return (
    <div className="obsidian-backdrop min-h-screen w-full text-[#f8fafc]">
      {/* Sticky Glass Header */}
      <header className="sticky top-0 z-30 border-b border-[rgba(148,163,184,0.25)] bg-[rgba(22,24,31,0.8)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-4">
            <div className="glass-surface flex h-10 w-10 items-center justify-center rounded-xl border border-[rgba(148,163,184,0.4)]">
              <Layers className="h-5 w-5 text-[#f8fafc]" />
            </div>
            <div>
              <h1 className="text-[18px] font-semibold leading-[26px] text-[#f8fafc]">
                Management System Demo
              </h1>
              <p className="font-mono-code text-[11px] font-medium leading-[16px] tracking-[0.2px] text-[#a1a1aa]">
                Admin Telemetry · User Joins &amp; Growth
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="glass-surface flex items-center gap-2 rounded-full border border-[rgba(148,163,184,0.25)] px-3.5 py-1.5">
              <span className="text-[13px] font-semibold tracking-[0.25px] text-white">
                {user.displayName}
              </span>
              <span className="font-mono-code text-[11px] font-medium tracking-[0.2px] text-[#cbd5e1]">
                {user.role}
              </span>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="glass-surface inline-flex items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.35)] px-3.5 py-2 text-[13px] font-semibold tracking-[0.25px] text-white transition hover:border-[#cbd5e1]"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 p-6">
        {/* KPI Metric Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="TOTAL JOINED USERS"
            value={String(kpis.totalJoinedUsers)}
            icon={<Users className="h-[18px] w-[18px] text-[#cbd5e1]" />}
            highlighted
          />
          <KpiCard
            label="JOINED THIS WEEK"
            value={`+${kpis.joinedThisWeek}`}
            valueColor="text-[#26c289]"
            icon={<TrendingUp className="h-[18px] w-[18px] text-[#26c289]" />}
          />
          <KpiCard
            label="ACTIVE CHANNELS"
            value={String(kpis.activeChannels)}
            valueColor="text-[#cbd5e1]"
            icon={<Network className="h-[18px] w-[18px] text-[#cbd5e1]" />}
          />
          <KpiCard
            label="MEAKEA SSO LOGINS"
            value={`${kpis.meakeaSsoLoginPercent}%`}
            icon={<ShieldCheck className="h-[18px] w-[18px] text-[#cbd5e1]" />}
          />
        </section>

        {/* Graphs Grid */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Brushed Silver Area Line Graph */}
          <article className="glass-surface rounded-xl border border-[rgba(148,163,184,0.25)] p-6 lg:col-span-8">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-serif-display text-[24px] font-semibold leading-[32px] tracking-[-0.2px] text-[#f8fafc]">
                  User Join Velocity
                </h2>
                <p className="text-[14px] leading-[22px] tracking-[0.1px] text-[#a1a1aa]">
                  Cumulative tenant member joins over the last 7 months (client notes hidden).
                </p>
              </div>
              <span className="font-mono-code text-[11px] font-medium tracking-[0.2px] text-[#26c289]">
                {momGrowthPercent >= 0 ? `+${momGrowthPercent}%` : `${momGrowthPercent}%`} MoM
              </span>
            </div>

            <div className="mt-6 w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="h-[224px] w-full"
                role="img"
                aria-label="User join velocity over the last 7 months"
              >
                <defs>
                  <linearGradient id="silverAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(203, 213, 225, 0.28)" />
                    <stop offset="100%" stopColor="rgba(203, 213, 225, 0)" />
                  </linearGradient>
                </defs>

                {[0.25, 0.5, 0.75, 1].map((fraction) => {
                  const y = padTop + plotH * (1 - fraction);
                  return (
                    <line
                      key={fraction}
                      x1={padLeft}
                      y1={y}
                      x2={chartWidth - padRight}
                      y2={y}
                      stroke="rgba(148, 163, 184, 0.14)"
                      strokeDasharray={fraction === 0 ? undefined : "3 3"}
                    />
                  );
                })}
                <line
                  x1={padLeft}
                  y1={padTop + plotH}
                  x2={chartWidth - padRight}
                  y2={padTop + plotH}
                  stroke="rgba(148, 163, 184, 0.22)"
                />

                {areaPath && <path d={areaPath} fill="url(#silverAreaGrad)" />}
                {linePath && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke="#cbd5e1"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {points.map((pt, idx) => {
                  const isLast = idx === points.length - 1;
                  return (
                    <g key={pt.monthKey}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isLast ? 4.5 : 3.2}
                        fill={isLast ? "#f8fafc" : "#cbd5e1"}
                        stroke="#070709"
                        strokeWidth="1.5"
                      >
                        <title>
                          {pt.label}: {pt.cumulativeUsers} total users (+{pt.joinsInMonth} joined)
                        </title>
                      </circle>
                      <text
                        x={pt.x}
                        y={chartHeight - 10}
                        textAnchor="middle"
                        className="font-mono-code text-[11px]"
                        fill={isLast ? "#f8fafc" : "#a1a1aa"}
                      >
                        {pt.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </article>

          {/* Users by Channel */}
          <article className="glass-surface flex flex-col justify-between rounded-xl border border-[rgba(148,163,184,0.25)] p-6 lg:col-span-4">
            <div>
              <h2 className="font-serif-display text-[24px] font-semibold leading-[32px] tracking-[-0.2px] text-[#f8fafc]">
                Users by Channel
              </h2>
              <p className="text-[14px] leading-[22px] tracking-[0.1px] text-[#a1a1aa]">
                Headcount distribution across active channels.
              </p>
            </div>

            <div className="mt-8 space-y-4">
              {usersByChannel.length === 0 ? (
                <p className="text-xs text-[#a1a1aa]">No channels created yet.</p>
              ) : (
                usersByChannel.map((channel, index) => {
                  const pct = Math.max(8, Math.round((channel.memberCount / maxChannelMembers) * 100));
                  const barTone =
                    index === 0
                      ? "bg-[#cbd5e1]"
                      : index === 1
                        ? "bg-[#94a3b8]"
                        : index === 2
                          ? "bg-[#a1a1aa]"
                          : "bg-[#3f3f46]";

                  return (
                    <div key={channel.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold tracking-[0.25px] text-white">
                          {channel.name}
                        </span>
                        <span className="font-mono-code text-[11px] font-medium text-[#f8fafc]">
                          {channel.memberCount}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#070709]">
                        <div
                          className={`h-full rounded-full ${barTone}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </article>
        </section>

        {/* Recent Joined Users Directory */}
        <section className="glass-surface overflow-hidden rounded-xl border border-[rgba(148,163,184,0.25)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#27272a] px-4 py-4">
            <h2 className="text-[18px] font-semibold leading-[26px] text-[#f8fafc]">
              Recent Joined Users
            </h2>
            <span className="font-mono-code text-[11px] font-medium tracking-[0.2px] text-[#a1a1aa]">
              Privacy Mode · Notes Hidden
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-[#27272a] bg-[#070709]/60 text-[11px] font-semibold uppercase tracking-[0.55px] text-[#a1a1aa]">
                <tr>
                  <th className="px-4 py-3">USER</th>
                  <th className="px-4 py-3">ROLE</th>
                  <th className="px-4 py-3">AUTH SOURCE</th>
                  <th className="px-4 py-3">JOINED</th>
                  <th className="px-4 py-3 text-right">DETAILS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272a]">
                {recentUsers.map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.02]">
                    <td className="font-mono-code whitespace-nowrap px-4 py-3.5 text-[13px] font-medium text-[#f8fafc]">
                      @{entry.username}
                    </td>
                    <td className="font-mono-code whitespace-nowrap px-4 py-3.5 text-[11px] font-medium tracking-[0.2px] text-[#cbd5e1]">
                      {entry.role}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[14px] tracking-[0.1px] text-[#a1a1aa]">
                      {formatAuthProvider(entry.authProvider)}
                    </td>
                    <td className="font-mono-code whitespace-nowrap px-4 py-3.5 text-[11px] font-medium tracking-[0.2px] text-[#a1a1aa]">
                      {entry.joinedAt}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectingUser(entry)}
                        className="text-[11px] font-semibold tracking-[0.5px] text-[#cbd5e1] transition hover:text-white"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Non-private User Inspection Modal */}
      {inspectingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="glass-surface w-full max-w-md rounded-2xl border border-[rgba(148,163,184,0.35)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="font-mono-code text-[11px] uppercase tracking-[0.4px] text-[#a1a1aa]">
                  Privacy Mode · Metadata Only
                </div>
                <h3 className="mt-1 font-serif-display text-xl font-semibold text-[#f8fafc]">
                  @{inspectingUser.username}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectingUser(null)}
                className="rounded-lg p-1.5 text-[#a1a1aa] hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between rounded-lg border border-[#27272a] bg-[#070709]/60 px-3 py-2">
                <dt className="text-[#a1a1aa]">Display Name</dt>
                <dd className="font-semibold text-white">{inspectingUser.displayName}</dd>
              </div>
              <div className="flex justify-between rounded-lg border border-[#27272a] bg-[#070709]/60 px-3 py-2">
                <dt className="text-[#a1a1aa]">Role &amp; Auth</dt>
                <dd className="font-mono-code text-[#cbd5e1]">
                  {inspectingUser.role} · {formatAuthProvider(inspectingUser.authProvider)}
                </dd>
              </div>
              <div className="flex justify-between rounded-lg border border-[#27272a] bg-[#070709]/60 px-3 py-2">
                <dt className="text-[#a1a1aa]">Joined Date</dt>
                <dd className="font-mono-code text-[#f8fafc]">{inspectingUser.joinedAt}</dd>
              </div>
              <div className="flex justify-between rounded-lg border border-[#27272a] bg-[#070709]/60 px-3 py-2">
                <dt className="text-[#a1a1aa]">Workspace Footprint</dt>
                <dd className="font-mono-code text-[#26c289]">
                  {inspectingUser.channelCount} Channels · {inspectingUser.topicCount} Topics
                </dd>
              </div>
              {inspectingUser.meakeaUserId && (
                <div className="flex justify-between gap-2 rounded-lg border border-[#27272a] bg-[#070709]/60 px-3 py-2">
                  <dt className="text-[#a1a1aa]">MEAKEA ID</dt>
                  <dd className="font-mono-code truncate text-[#cbd5e1]">
                    {inspectingUser.meakeaUserId}
                  </dd>
                </div>
              )}
            </dl>

            <p className="mt-4 text-[11px] leading-[16px] text-[#a1a1aa]">
              Client topic notes, budgets, and conversation threads are strictly hidden under Tenant Privacy Mode.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon,
  valueColor = "text-[#f8fafc]",
  highlighted = false,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  valueColor?: string;
  highlighted?: boolean;
}) {
  return (
    <article
      className={`glass-surface flex flex-col justify-between gap-2 rounded-xl border p-[17px] ${
        highlighted ? "border-[rgba(148,163,184,0.35)]" : "border-[rgba(148,163,184,0.25)]"
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.55px] text-[#a1a1aa]">
          {label}
        </span>
        {icon}
      </div>
      <div className={`font-mono-code text-[30px] font-semibold leading-[38px] tracking-[-0.25px] ${valueColor}`}>
        {value}
      </div>
    </article>
  );
}
