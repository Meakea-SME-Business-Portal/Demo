"use client";

import { useState } from "react";
import AdminDashboardView from "@/components/AdminDashboardView";
import ClientWorkspaceView from "@/components/ClientWorkspaceView";
import SignInView from "@/components/SignInView";
import type {
  AdminTelemetry,
  ChannelRecord,
  ManagementItem,
  PublicUser,
} from "@/lib/db";

interface ManagementWorkspaceProps {
  initialUser: PublicUser | null;
  initialTelemetry: AdminTelemetry | null;
  initialChannels: ChannelRecord[];
  initialItems: ManagementItem[];
  initialError: string | null;
}

export default function ManagementWorkspace({
  initialUser,
  initialTelemetry,
  initialChannels,
  initialItems,
  initialError,
}: ManagementWorkspaceProps) {
  const [user, setUser] = useState<PublicUser | null>(initialUser);
  const [telemetry, setTelemetry] = useState<AdminTelemetry | null>(initialTelemetry);
  const [channels, setChannels] = useState<ChannelRecord[]>(initialChannels);
  const [items, setItems] = useState<ManagementItem[]>(initialItems);
  const [authError, setAuthError] = useState<string | null>(initialError);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as {
        user?: PublicUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setAuthError(data.error || "Sign in failed.");
        return;
      }

      const loggedInUser = data.user;
      if (loggedInUser.role === "ADMIN") {
        const telRes = await fetch("/api/admin/telemetry", { cache: "no-store" });
        const telJson = (await telRes.json()) as AdminTelemetry & { error?: string };
        if (!telRes.ok) {
          setAuthError(telJson.error || "Failed to load admin telemetry.");
          return;
        }
        setTelemetry(telJson);
        setChannels([]);
        setItems([]);
      } else {
        const [chRes, itRes] = await Promise.all([
          fetch("/api/channels", { cache: "no-store" }),
          fetch("/api/items", { cache: "no-store" }),
        ]);
        const chJson = (await chRes.json()) as { channels?: ChannelRecord[] };
        const itJson = (await itRes.json()) as { items?: ManagementItem[] };
        setTelemetry(null);
        setChannels(chJson.channels ?? []);
        setItems(itJson.items ?? []);
      }

      setUser(loggedInUser);
      setUsername("");
      setPassword("");
    } catch {
      setAuthError("Network error while signing in.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setTelemetry(null);
    setChannels([]);
    setItems([]);
    setAuthError(null);
  };

  if (!user) {
    return (
      <SignInView
        username={username}
        password={password}
        loading={authLoading}
        error={authError}
        onUsernameChange={setUsername}
        onPasswordChange={setPassword}
        onSubmit={handleLogin}
        onFillAccount={(u, p) => {
          setUsername(u);
          setPassword(p);
        }}
      />
    );
  }

  if (user.role === "ADMIN") {
    return (
      <AdminDashboardView
        user={user}
        telemetry={telemetry}
        onSignOut={handleLogout}
      />
    );
  }

  return (
    <ClientWorkspaceView
      user={user}
      initialChannels={channels}
      initialItems={items}
      onSignOut={handleLogout}
    />
  );
}
