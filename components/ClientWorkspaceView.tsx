"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Layers,
  LogOut,
  MessageSquarePlus,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type {
  ChannelRecord,
  ChannelStatus,
  ItemCategory,
  ItemPriority,
  ItemReply,
  ItemStatus,
  ManagementItem,
  PublicUser,
} from "@/lib/db";

const CATEGORIES: ItemCategory[] = [
  "Operations",
  "Finance",
  "Compliance",
  "Customer",
  "Infrastructure",
];

const STATUSES: ItemStatus[] = ["ACTIVE", "IN_REVIEW", "COMPLETED", "ARCHIVED"];
const PRIORITIES: ItemPriority[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

interface ClientWorkspaceViewProps {
  user: PublicUser;
  initialChannels: ChannelRecord[];
  initialItems: ManagementItem[];
  onSignOut: () => void;
}

interface TopicFormState {
  title: string;
  category: ItemCategory;
  status: ItemStatus;
  priority: ItemPriority;
  channelId: string;
  description: string;
  budgetUsd: string;
}

interface ChannelFormState {
  name: string;
  description: string;
  status: ChannelStatus;
  memberCount: string;
}

function formatStatusLabel(status: ItemStatus): string {
  switch (status) {
    case "ACTIVE":
      return "Active";
    case "IN_REVIEW":
      return "In Review";
    case "COMPLETED":
      return "Completed";
    case "ARCHIVED":
      return "Archived";
  }
}

function statusTextColor(status: ItemStatus): string {
  switch (status) {
    case "ACTIVE":
      return "text-[#26c289]";
    case "IN_REVIEW":
      return "text-[#ee9800]";
    case "COMPLETED":
      return "text-[#cbd5e1]";
    case "ARCHIVED":
      return "text-[#a1a1aa]";
  }
}

function statusDotBg(status: ItemStatus): string {
  switch (status) {
    case "ACTIVE":
      return "bg-[#26c289]";
    case "IN_REVIEW":
      return "bg-[#ee9800]";
    case "COMPLETED":
      return "bg-[#cbd5e1]";
    case "ARCHIVED":
      return "bg-[#a1a1aa]";
  }
}

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function ClientWorkspaceView({
  user,
  initialChannels,
  initialItems,
  onSignOut,
}: ClientWorkspaceViewProps) {
  const [channels, setChannels] = useState<ChannelRecord[]>(initialChannels);
  const [items, setItems] = useState<ManagementItem[]>(initialItems);
  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    initialChannels[0]?.id ?? "ALL",
  );
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Mobile search & category filters
  const [mobileSearch, setMobileSearch] = useState("");
  const [mobileCategory, setMobileCategory] = useState<string>("ALL");

  // Horizontal scroller refs
  const channelScrollRef = useRef<HTMLDivElement | null>(null);
  const metricsScrollRef = useRef<HTMLDivElement | null>(null);

  // Drawer state (Topic Inspect / Edit / Delete / Replies)
  const [drawerItem, setDrawerItem] = useState<ManagementItem | null>(null);
  const [replies, setReplies] = useState<ItemReply[]>([]);
  const [repliesLoading, setRepliesLoading] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replySubmitting, setReplySubmitting] = useState(false);

  // Modals: Channel Create/Edit, Topic Create/Edit, Delete Confirm
  const [channelModalMode, setChannelModalMode] = useState<"create" | "edit" | null>(null);
  const [editingChannel, setEditingChannel] = useState<ChannelRecord | null>(null);
  const [channelForm, setChannelForm] = useState<ChannelFormState>({
    name: "",
    description: "",
    status: "Open",
    memberCount: "12",
  });

  const [topicModalMode, setTopicModalMode] = useState<"create" | "edit" | null>(null);
  const [editingTopic, setEditingTopic] = useState<ManagementItem | null>(null);
  const [topicForm, setTopicForm] = useState<TopicFormState>({
    title: "",
    category: "Operations",
    status: "ACTIVE",
    priority: "HIGH",
    channelId: initialChannels[0]?.id ?? "",
    description: "",
    budgetUsd: "0",
  });

  const [deletingTarget, setDeletingTarget] = useState<
    { kind: "topic"; item: ManagementItem } | { kind: "channel"; channel: ChannelRecord } | null
  >(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const refreshWorkspace = async (preferredChannelId?: string) => {
    try {
      const [chRes, itRes] = await Promise.all([
        fetch("/api/channels", { cache: "no-store" }),
        fetch("/api/items", { cache: "no-store" }),
      ]);
      const chJson = (await chRes.json()) as { channels?: ChannelRecord[]; error?: string };
      const itJson = (await itRes.json()) as { items?: ManagementItem[]; error?: string };

      if (!chRes.ok) {
        setBannerError(chJson.error || "Failed to refresh channels.");
        return;
      }
      if (!itRes.ok) {
        setBannerError(itJson.error || "Failed to refresh records.");
        return;
      }

      const nextChannels = chJson.channels ?? [];
      const nextItems = itJson.items ?? [];
      setChannels(nextChannels);
      setItems(nextItems);

      if (preferredChannelId) {
        setSelectedChannelId(preferredChannelId);
      } else if (
        selectedChannelId !== "ALL" &&
        !nextChannels.some((c) => c.id === selectedChannelId)
      ) {
        setSelectedChannelId(nextChannels[0]?.id ?? "ALL");
      }

      if (drawerItem) {
        const refreshed = nextItems.find((i) => i.id === drawerItem.id) ?? null;
        setDrawerItem(refreshed);
      }
    } catch {
      setBannerError("Network error while refreshing workspace.");
    }
  };

  const scrollStrip = (ref: React.RefObject<HTMLDivElement | null>, delta: number) => {
    ref.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  const selectedChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) ?? null,
    [channels, selectedChannelId],
  );

  const channelTopics = useMemo(() => {
    if (!selectedChannel) {
      return items;
    }
    return items.filter((item) => item.channelId === selectedChannel.id);
  }, [items, selectedChannel]);

  const mobileFilteredItems = useMemo(() => {
    const q = mobileSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (mobileCategory !== "ALL" && item.category !== mobileCategory) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.title.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [items, mobileSearch, mobileCategory]);

  const metrics = useMemo(() => {
    return {
      total: items.length,
      active: items.filter((i) => i.status === "ACTIVE").length,
      inReview: items.filter((i) => i.status === "IN_REVIEW").length,
      completed: items.filter((i) => i.status === "COMPLETED").length,
      totalBudget: items.reduce((sum, i) => sum + (Number.isFinite(i.budgetUsd) ? i.budgetUsd : 0), 0),
    };
  }, [items]);

  const openTopicDrawer = async (item: ManagementItem) => {
    setDrawerItem(item);
    setReplies([]);
    setReplyText("");
    setRepliesLoading(true);
    try {
      const res = await fetch(`/api/items/${item.id}/replies`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { replies?: ItemReply[] };
        setReplies(data.replies ?? []);
      }
    } finally {
      setRepliesLoading(false);
    }
  };

  const handlePostReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawerItem || !replyText.trim()) return;
    setReplySubmitting(true);
    try {
      const res = await fetch(`/api/items/${drawerItem.id}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: replyText.trim() }),
      });
      const data = (await res.json()) as {
        reply?: ItemReply;
        replyCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setBannerError(data.error || "Failed to post reply.");
        return;
      }
      if (data.reply) {
        setReplies((prev) => [...prev, data.reply!]);
      }
      setReplyText("");
      await refreshWorkspace();
    } finally {
      setReplySubmitting(false);
    }
  };

  const openCreateChannel = () => {
    setChannelModalMode("create");
    setEditingChannel(null);
    setChannelForm({ name: "", description: "", status: "Open", memberCount: "12" });
    setModalError(null);
  };

  const openEditChannel = (channel: ChannelRecord) => {
    setChannelModalMode("edit");
    setEditingChannel(channel);
    setChannelForm({
      name: channel.name,
      description: channel.description,
      status: channel.status,
      memberCount: String(channel.memberCount),
    });
    setModalError(null);
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const url =
        channelModalMode === "edit" && editingChannel
          ? `/api/channels/${editingChannel.id}`
          : "/api/channels";
      const method = channelModalMode === "edit" ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: channelForm.name,
          description: channelForm.description,
          status: channelForm.status,
          memberCount: Number(channelForm.memberCount || 1),
        }),
      });
      const data = (await res.json()) as { channel?: ChannelRecord; error?: string };
      if (!res.ok) {
        setModalError(data.error || "Failed to save channel.");
        return;
      }
      setChannelModalMode(null);
      await refreshWorkspace(data.channel?.id);
    } catch {
      setModalError("Network error while saving channel.");
    } finally {
      setSaving(false);
    }
  };

  const openCreateTopic = () => {
    setTopicModalMode("create");
    setEditingTopic(null);
    setTopicForm({
      title: "",
      category: mobileCategory !== "ALL" ? (mobileCategory as ItemCategory) : "Operations",
      status: "ACTIVE",
      priority: "HIGH",
      channelId: selectedChannel?.id ?? channels[0]?.id ?? "",
      description: "",
      budgetUsd: "0",
    });
    setModalError(null);
  };

  const openEditTopic = (item: ManagementItem) => {
    setTopicModalMode("edit");
    setEditingTopic(item);
    setTopicForm({
      title: item.title,
      category: item.category,
      status: item.status,
      priority: item.priority,
      channelId: item.channelId ?? "",
      description: item.description,
      budgetUsd: String(item.budgetUsd),
    });
    setModalError(null);
  };

  const handleSaveTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const url =
        topicModalMode === "edit" && editingTopic
          ? `/api/items/${editingTopic.id}`
          : "/api/items";
      const method = topicModalMode === "edit" ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: topicForm.title,
          category: topicForm.category,
          status: topicForm.status,
          priority: topicForm.priority,
          channelId: topicForm.channelId || null,
          description: topicForm.description,
          budgetUsd: Number(topicForm.budgetUsd || 0),
        }),
      });
      const data = (await res.json()) as { item?: ManagementItem; error?: string };
      if (!res.ok) {
        setModalError(data.error || "Failed to save topic.");
        return;
      }
      setTopicModalMode(null);
      await refreshWorkspace();
    } catch {
      setModalError("Network error while saving topic.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setSaving(true);
    try {
      if (deletingTarget.kind === "topic") {
        const res = await fetch(`/api/items/${deletingTarget.item.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const d = (await res.json()) as { error?: string };
          setBannerError(d.error || "Delete failed.");
        } else {
          if (drawerItem?.id === deletingTarget.item.id) {
            setDrawerItem(null);
          }
        }
      } else {
        const res = await fetch(`/api/channels/${deletingTarget.channel.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const d = (await res.json()) as { error?: string };
          setBannerError(d.error || "Channel delete failed.");
        }
      }
      setDeletingTarget(null);
      await refreshWorkspace();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="obsidian-backdrop min-h-screen w-full text-[#f8fafc]">
      {/* ================= DESKTOP VIEW (Screen 3: Channels & Topics) ================= */}
      <div className="hidden md:block">
        <header className="sticky top-0 z-30 border-b border-[rgba(148,163,184,0.25)] bg-[rgba(22,24,31,0.8)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-6 py-3.5">
            <div className="flex items-center gap-4">
              <div className="glass-surface flex h-10 w-10 items-center justify-center rounded-xl border border-[rgba(148,163,184,0.4)]">
                <Layers className="h-5 w-5 text-[#f8fafc]" />
              </div>
              <div>
                <h1 className="text-[18px] font-semibold leading-[26px] text-[#f8fafc]">
                  Management System Demo
                </h1>
                <p className="font-mono-code text-[11px] font-medium leading-[16px] tracking-[0.2px] text-[#a1a1aa]">
                  Client Workspace · Channels &amp; Topics · @{user.username}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openCreateChannel}
                className="silver-cta inline-flex h-9 items-center gap-1 rounded-lg px-4 text-[13px] font-semibold tracking-[0.25px]"
              >
                <Plus className="h-[18px] w-[18px]" />
                Create Channel
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="glass-surface inline-flex h-9 items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.35)] px-3.5 text-[13px] font-semibold tracking-[0.25px] text-white transition hover:border-[#cbd5e1]"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] space-y-8 p-6">
          {bannerError && (
            <div className="flex items-center justify-between rounded-xl border border-red-500/40 bg-red-950/50 px-4 py-3 text-xs text-red-200">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4" />
                {bannerError}
              </span>
              <button type="button" onClick={() => setBannerError(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Section: Your Channels */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-serif-display text-[24px] font-semibold leading-[32px] tracking-[-0.2px] text-[#f8fafc]">
                  Your Channels
                </h2>
                <p className="text-[14px] leading-[22px] tracking-[0.1px] text-[#a1a1aa]">
                  Select a channel to browse or publish topics inside it.
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Scroll channels left"
                  onClick={() => scrollStrip(channelScrollRef, -340)}
                  className="glass-surface flex h-9 w-9 items-center justify-center rounded-lg border border-[rgba(148,163,184,0.3)] text-[#cbd5e1] transition hover:border-[#cbd5e1] hover:text-white"
                >
                  <ChevronLeft className="h-[18px] w-[18px]" />
                </button>
                <button
                  type="button"
                  aria-label="Scroll channels right"
                  onClick={() => scrollStrip(channelScrollRef, 340)}
                  className="glass-surface flex h-9 w-9 items-center justify-center rounded-lg border border-[rgba(148,163,184,0.3)] text-[#cbd5e1] transition hover:border-[#cbd5e1] hover:text-white"
                >
                  <ChevronRight className="h-[18px] w-[18px]" />
                </button>
              </div>
            </div>

            {channels.length === 0 ? (
              <div className="glass-surface flex flex-col items-start justify-between gap-4 rounded-xl border border-[rgba(148,163,184,0.25)] p-6 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-[16px] font-semibold text-[#f8fafc]">
                    No channels in your workspace yet
                  </h3>
                  <p className="mt-1 text-sm text-[#a1a1aa]">
                    Create your first channel to organize operations, finances, or client workflows.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateChannel}
                  className="silver-cta inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  Create Channel
                </button>
              </div>
            ) : (
              <div
                ref={channelScrollRef}
                className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2"
              >
                {channels.map((channel) => {
                  const isSelected = selectedChannel?.id === channel.id;
                  return (
                    <article
                      key={channel.id}
                      onClick={() => setSelectedChannelId(channel.id)}
                      className={`glass-surface flex w-[320px] shrink-0 cursor-pointer snap-start flex-col justify-between gap-5 rounded-xl border p-6 transition ${
                        isSelected
                          ? "border-[#cbd5e1]"
                          : "border-[rgba(148,163,184,0.25)] hover:border-[rgba(203,213,225,0.55)]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-code text-[11px] font-medium tracking-[0.2px] text-[#cbd5e1]">
                          {channel.code}
                        </span>
                        <span
                          className={`font-mono-code text-[11px] font-medium tracking-[0.2px] ${
                            isSelected ? "text-[#26c289]" : "text-[#a1a1aa]"
                          }`}
                        >
                          {isSelected ? "Selected" : channel.status}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <h3 className="text-[18px] font-semibold leading-[26px] text-[#f8fafc]">
                          {channel.name}
                        </h3>
                        <p className="line-clamp-2 text-[14px] leading-[22px] tracking-[0.1px] text-[#a1a1aa]">
                          {channel.description || "Isolated business workflow channel."}
                        </p>
                      </div>

                      <div className="flex items-center justify-between border-t border-[#27272a] pt-2.5">
                        <span className="font-mono-code text-[11px] font-medium tracking-[0.2px] text-[#a1a1aa]">
                          {channel.topicCount} Topics · {channel.memberCount} Joined
                        </span>
                        <ArrowRight className="h-[18px] w-[18px] text-[#cbd5e1]" />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section: Channel Topics */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#27272a] pb-4">
              <div>
                <h2 className="font-serif-display text-[24px] font-semibold leading-[32px] tracking-[-0.2px] text-[#f8fafc]">
                  {selectedChannel ? `${selectedChannel.name} — Topics` : "Workspace Topics"}
                </h2>
                <p className="font-mono-code text-[11px] font-medium leading-[16px] tracking-[0.2px] text-[#a1a1aa]">
                  {selectedChannel
                    ? `${channelTopics.length} Topics · ${selectedChannel.memberCount} Joined`
                    : `${channelTopics.length} Total Topics`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {selectedChannel && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditChannel(selectedChannel)}
                      className="glass-surface inline-flex h-9 items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.3)] px-3 text-xs font-semibold text-[#cbd5e1] hover:border-[#cbd5e1] hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit Channel
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeletingTarget({ kind: "channel", channel: selectedChannel })
                      }
                      className="glass-surface inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/30 px-3 text-xs font-semibold text-red-300 hover:border-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={openCreateTopic}
                  className="silver-cta inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold tracking-[0.25px]"
                >
                  <MessageSquarePlus className="h-[18px] w-[18px]" />
                  New Topic
                </button>
              </div>
            </div>

            {channelTopics.length === 0 ? (
              <div className="glass-surface rounded-xl border border-[rgba(148,163,184,0.25)] p-8 text-center">
                <p className="text-sm text-[#a1a1aa]">
                  No topics published in this channel yet. Click{" "}
                  <strong className="text-white">New Topic</strong> to create one.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {channelTopics.map((topic) => (
                  <article
                    key={topic.id}
                    className="glass-surface flex flex-col justify-between gap-4 rounded-xl border border-[rgba(148,163,184,0.25)] p-6 transition hover:border-[rgba(203,213,225,0.5)]"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-code text-[11px] font-medium tracking-[0.2px] text-[#cbd5e1]">
                          {topic.code} · {topic.category}
                        </span>
                        <span
                          className={`font-mono-code text-[11px] font-medium tracking-[0.2px] ${statusTextColor(
                            topic.status,
                          )}`}
                        >
                          {formatStatusLabel(topic.status)}
                        </span>
                      </div>

                      <h3 className="text-[18px] font-semibold leading-[26px] text-[#f8fafc]">
                        {topic.title}
                      </h3>

                      <p className="line-clamp-2 text-[14px] leading-[22px] tracking-[0.1px] text-[#a1a1aa]">
                        {topic.description || "No summary provided."}
                      </p>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#27272a] pt-2.5">
                      <span className="font-mono-code text-[11px] font-medium tracking-[0.2px] text-[#a1a1aa]">
                        {topic.replyCount} {topic.replyCount === 1 ? "reply" : "replies"}
                      </span>
                      <button
                        type="button"
                        onClick={() => openTopicDrawer(topic)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-[0.5px] text-[#cbd5e1] transition hover:text-white"
                      >
                        Open Drawer
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* ================= MOBILE VIEW (Screen 4: Mobile Snap Scrollers) ================= */}
      <div className="md:hidden">
        <header className="sticky top-0 z-30 border-b border-[rgba(148,163,184,0.25)] bg-[rgba(22,24,31,0.85)] backdrop-blur-xl">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="glass-surface flex h-9 w-9 items-center justify-center rounded-xl border border-[rgba(148,163,184,0.4)]">
                <Layers className="h-[18px] w-[18px] text-[#f8fafc]" />
              </div>
              <div>
                <h1 className="text-[15px] font-semibold leading-[22px] tracking-[0.1px] text-[#f8fafc]">
                  Management Demo
                </h1>
                <p className="font-mono-code text-[11px] font-medium leading-[16px] tracking-[0.2px] text-[#a1a1aa]">
                  Client Workspace · OWN
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-label="Sign out"
              onClick={onSignOut}
              className="glass-surface flex h-9 w-9 items-center justify-center rounded-lg border border-[rgba(148,163,184,0.3)] text-[#f8fafc]"
            >
              <LogOut className="h-[18px] w-[18px]" />
            </button>
          </div>
        </header>

        <main className="space-y-4 p-4">
          {/* KPI Snap Scroller */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.55px] text-[#a1a1aa]">
                WORKSPACE METRICS
              </h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Scroll metrics left"
                  onClick={() => scrollStrip(metricsScrollRef, -168)}
                  className="glass-surface flex h-7 w-7 items-center justify-center rounded-lg border border-[rgba(148,163,184,0.3)] text-[#cbd5e1]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Scroll metrics right"
                  onClick={() => scrollStrip(metricsScrollRef, 168)}
                  className="glass-surface flex h-7 w-7 items-center justify-center rounded-lg border border-[rgba(148,163,184,0.3)] text-[#cbd5e1]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div
              ref={metricsScrollRef}
              className="no-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto pb-2"
            >
              <MobileMetricCard label="Total Records" value={String(metrics.total)} />
              <MobileMetricCard label="Active" value={String(metrics.active)} accent="text-[#26c289]" />
              <MobileMetricCard label="In Review" value={String(metrics.inReview)} accent="text-[#ee9800]" />
              <MobileMetricCard label="Completed" value={String(metrics.completed)} accent="text-[#cbd5e1]" />
              <MobileMetricCard label="Total Budget USD" value={formatUsd(metrics.totalBudget)} wide />
            </div>
          </section>

          {/* Search + New */}
          <section className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#a1a1aa]" />
              <input
                type="search"
                value={mobileSearch}
                onChange={(e) => setMobileSearch(e.target.value)}
                placeholder="Search records..."
                className="h-10 w-full rounded-lg border border-[#3f3f46] bg-[#0f1014] pl-9 pr-3 text-[14px] text-[#f8fafc] placeholder:text-[#a1a1aa]/60 focus:border-[#cbd5e1] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={openCreateTopic}
              className="silver-cta inline-flex h-10 items-center gap-1 rounded-lg px-3.5 text-[13px] font-semibold tracking-[0.25px]"
            >
              <Plus className="h-[18px] w-[18px]" />
              New
            </button>
          </section>

          {/* Horizontal Category Pill Bar */}
          <section className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {["ALL", ...CATEGORIES].map((cat) => {
              const active = mobileCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setMobileCategory(cat)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.5px] transition ${
                    active
                      ? "bg-[#cbd5e1] text-[#070709]"
                      : "border border-[#27272a] bg-[#0f1014] text-[#a1a1aa]"
                  }`}
                >
                  {cat === "ALL" ? "All" : cat}
                </button>
              );
            })}
          </section>

          {/* Workspace Records Vertical Feed */}
          <section className="space-y-4">
            {mobileFilteredItems.length === 0 ? (
              <div className="glass-surface rounded-xl border border-[rgba(148,163,184,0.25)] p-6 text-center text-xs text-[#a1a1aa]">
                No matching records found. Tap <strong className="text-white">+ New</strong> to create one.
              </div>
            ) : (
              mobileFilteredItems.map((item) => (
                <article
                  key={item.id}
                  className="glass-surface space-y-2 rounded-xl border border-[rgba(148,163,184,0.25)] p-[17px]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-code text-[11px] font-medium tracking-[0.2px] text-[#cbd5e1]">
                      {item.code} · {item.category}
                    </span>
                    <span className={`font-mono-code inline-flex items-center gap-1.5 text-[11px] font-medium ${statusTextColor(item.status)}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${statusDotBg(item.status)}`} />
                      {formatStatusLabel(item.status)}
                    </span>
                  </div>

                  <h3 className="text-[18px] font-semibold leading-[26px] text-[#f8fafc]">
                    {item.title}
                  </h3>
                  <p className="line-clamp-2 text-[14px] leading-[22px] tracking-[0.1px] text-[#a1a1aa]">
                    {item.description || "No summary provided."}
                  </p>

                  <div className="flex items-center justify-between border-t border-[#27272a] pt-2.5">
                    <span className="font-mono-code text-[13px] font-medium text-[#f8fafc]">
                      {formatUsd(item.budgetUsd)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openTopicDrawer(item)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-[0.5px] text-[#cbd5e1]"
                    >
                      Inspect
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>
        </main>
      </div>

      {/* ================= SLIDE-OVER TOPIC / RECORD DRAWER ================= */}
      {drawerItem && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
          <div className="glass-surface flex h-full w-full max-w-lg flex-col border-l border-[rgba(148,163,184,0.35)]">
            <div className="flex items-start justify-between gap-4 border-b border-[#27272a] p-6">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-code text-xs font-medium text-[#cbd5e1]">
                    {drawerItem.code} · {drawerItem.category}
                  </span>
                  <span className={`font-mono-code text-xs font-medium ${statusTextColor(drawerItem.status)}`}>
                    {formatStatusLabel(drawerItem.status)}
                  </span>
                </div>
                <h2 className="mt-1 font-serif-display text-2xl font-semibold text-[#f8fafc]">
                  {drawerItem.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close drawer"
                onClick={() => setDrawerItem(null)}
                className="rounded-lg p-1.5 text-[#a1a1aa] hover:bg-white/5 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              <div className="rounded-xl border border-[#27272a] bg-[#070709]/60 p-4 text-sm leading-relaxed text-[#cbd5e1]">
                {drawerItem.description || "No detailed notes added yet."}
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-[#27272a] bg-[#070709]/60 px-3 py-2.5">
                  <dt className="text-[#a1a1aa]">Priority</dt>
                  <dd className="font-mono-code mt-0.5 font-semibold text-white">
                    {drawerItem.priority}
                  </dd>
                </div>
                <div className="rounded-lg border border-[#27272a] bg-[#070709]/60 px-3 py-2.5">
                  <dt className="text-[#a1a1aa]">Budget</dt>
                  <dd className="font-mono-code mt-0.5 font-semibold text-white">
                    {formatUsd(drawerItem.budgetUsd)}
                  </dd>
                </div>
              </dl>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditTopic(drawerItem)}
                  className="silver-cta inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Record
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingTarget({ kind: "topic", item: drawerItem })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-950/40 px-4 py-2 text-xs font-semibold text-red-200 hover:bg-red-950/70"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>

              {/* Replies Thread */}
              <div className="space-y-3 border-t border-[#27272a] pt-5">
                <h3 className="font-mono-code text-xs font-semibold uppercase tracking-[0.5px] text-[#a1a1aa]">
                  Topic Replies ({replies.length})
                </h3>

                {repliesLoading ? (
                  <p className="text-xs text-[#a1a1aa]">Loading thread...</p>
                ) : replies.length === 0 ? (
                  <p className="text-xs text-[#a1a1aa]">
                    No replies yet. Add an execution update below.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {replies.map((reply) => (
                      <div
                        key={reply.id}
                        className="rounded-lg border border-[#27272a] bg-[#070709]/60 p-3"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-white">{reply.authorName}</span>
                          <span className="font-mono-code text-[#a1a1aa]">
                            {reply.createdAt.slice(0, 10)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#cbd5e1]">{reply.body}</p>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handlePostReply} className="flex gap-2 pt-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a reply or update..."
                    className="flex-1 rounded-lg border border-[#3f3f46] bg-[#070709]/80 px-3 py-2 text-xs text-white placeholder:text-[#a1a1aa]/60 focus:border-[#cbd5e1] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={replySubmitting || !replyText.trim()}
                    className="silver-cta inline-flex items-center gap-1 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= CHANNEL MODAL ================= */}
      {channelModalMode && (
        <DarkModal
          title={channelModalMode === "edit" ? `Edit ${editingChannel?.code}` : "Create Channel"}
          onClose={() => setChannelModalMode(null)}
        >
          <form onSubmit={handleSaveChannel} className="space-y-4 text-sm">
            {modalError && <ErrorBox message={modalError} />}

            <div>
              <label className="block text-xs font-semibold text-[#f8fafc]">Channel Name *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={channelForm.name}
                onChange={(e) => setChannelForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Geneva Atelier Ops"
                className="mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#070709]/80 px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#f8fafc]">Status</label>
                <select
                  value={channelForm.status}
                  onChange={(e) =>
                    setChannelForm((p) => ({ ...p, status: e.target.value as ChannelStatus }))
                  }
                  className="mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#0f1014] px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
                >
                  <option value="Open">Open</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#f8fafc]">Members</label>
                <input
                  type="number"
                  min={1}
                  value={channelForm.memberCount}
                  onChange={(e) => setChannelForm((p) => ({ ...p, memberCount: e.target.value }))}
                  className="font-mono-code mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#070709]/80 px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#f8fafc]">Description</label>
              <textarea
                rows={3}
                value={channelForm.description}
                onChange={(e) => setChannelForm((p) => ({ ...p, description: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#070709]/80 px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setChannelModalMode(null)}
                className="rounded-lg border border-[#3f3f46] px-4 py-2 text-xs font-semibold text-[#cbd5e1] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="silver-cta rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                {saving ? "Saving..." : channelModalMode === "edit" ? "Save Changes" : "Create Channel"}
              </button>
            </div>
          </form>
        </DarkModal>
      )}

      {/* ================= TOPIC / RECORD MODAL ================= */}
      {topicModalMode && (
        <DarkModal
          title={topicModalMode === "edit" ? `Edit ${editingTopic?.code}` : "New Topic / Record"}
          onClose={() => setTopicModalMode(null)}
        >
          <form onSubmit={handleSaveTopic} className="space-y-4 text-sm">
            {modalError && <ErrorBox message={modalError} />}

            <div>
              <label className="block text-xs font-semibold text-[#f8fafc]">Title *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={topicForm.title}
                onChange={(e) => setTopicForm((p) => ({ ...p, title: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#070709]/80 px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#f8fafc]">Category</label>
                <select
                  value={topicForm.category}
                  onChange={(e) =>
                    setTopicForm((p) => ({ ...p, category: e.target.value as ItemCategory }))
                  }
                  className="mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#0f1014] px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#f8fafc]">Status</label>
                <select
                  value={topicForm.status}
                  onChange={(e) =>
                    setTopicForm((p) => ({ ...p, status: e.target.value as ItemStatus }))
                  }
                  className="mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#0f1014] px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {formatStatusLabel(s)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#f8fafc]">Priority</label>
                <select
                  value={topicForm.priority}
                  onChange={(e) =>
                    setTopicForm((p) => ({ ...p, priority: e.target.value as ItemPriority }))
                  }
                  className="mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#0f1014] px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
                >
                  {PRIORITIES.map((pr) => (
                    <option key={pr} value={pr}>
                      {pr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#f8fafc]">Channel</label>
                <select
                  value={topicForm.channelId}
                  onChange={(e) => setTopicForm((p) => ({ ...p, channelId: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#0f1014] px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
                >
                  <option value="">General Workspace</option>
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.code} · {ch.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#f8fafc]">Budget (USD)</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={topicForm.budgetUsd}
                  onChange={(e) => setTopicForm((p) => ({ ...p, budgetUsd: e.target.value }))}
                  className="font-mono-code mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#070709]/80 px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#f8fafc]">Description</label>
              <textarea
                rows={3}
                value={topicForm.description}
                onChange={(e) => setTopicForm((p) => ({ ...p, description: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#3f3f46] bg-[#070709]/80 px-3 py-2 text-sm text-white focus:border-[#cbd5e1] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTopicModalMode(null)}
                className="rounded-lg border border-[#3f3f46] px-4 py-2 text-xs font-semibold text-[#cbd5e1] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="silver-cta rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                {saving ? "Saving..." : topicModalMode === "edit" ? "Save Changes" : "Publish Topic"}
              </button>
            </div>
          </form>
        </DarkModal>
      )}

      {/* ================= DELETE CONFIRMATION MODAL ================= */}
      {deletingTarget && (
        <DarkModal title="Confirm Deletion" onClose={() => setDeletingTarget(null)}>
          <div className="space-y-4 text-sm">
            <p className="text-[#cbd5e1]">
              Are you sure you want to permanently delete{" "}
              <strong className="text-white">
                {deletingTarget.kind === "topic"
                  ? `${deletingTarget.item.code} (${deletingTarget.item.title})`
                  : `${deletingTarget.channel.code} (${deletingTarget.channel.name})`}
              </strong>
              ?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingTarget(null)}
                className="rounded-lg border border-[#3f3f46] px-4 py-2 text-xs font-semibold text-[#cbd5e1]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {saving ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </DarkModal>
      )}
    </div>
  );
}

function MobileMetricCard({
  label,
  value,
  accent = "text-[#f8fafc]",
  wide = false,
}: {
  label: string;
  value: string;
  accent?: string;
  wide?: boolean;
}) {
  return (
    <article
      className={`glass-surface flex h-[90px] shrink-0 snap-start flex-col justify-between rounded-xl border border-[rgba(148,163,184,0.25)] p-[17px] ${
        wide ? "w-[192px]" : "w-[160px]"
      }`}
    >
      <div className="text-[11px] font-semibold leading-[16px] tracking-[0.5px] text-[#a1a1aa]">
        {label}
      </div>
      <div className={`font-mono-code text-[24px] font-semibold leading-[32px] tracking-[-0.2px] ${accent}`}>
        {value}
      </div>
    </article>
  );
}

function DarkModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="glass-surface w-full max-w-lg rounded-2xl border border-[rgba(148,163,184,0.35)] p-6">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-serif-display text-xl font-semibold text-[#f8fafc]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#a1a1aa] hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
      {message}
    </div>
  );
}
