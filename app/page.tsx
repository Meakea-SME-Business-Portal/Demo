import { headers } from "next/headers";
import { redirect } from "next/navigation";
import ManagementWorkspace from "@/components/ManagementWorkspace";
import { getSessionUserFromCookies } from "@/lib/auth";
import {
  getAdminTelemetry,
  listChannels,
  listItems,
  type AdminTelemetry,
  type ChannelRecord,
  type ManagementItem,
  type PublicUser,
} from "@/lib/db";
import { resolveMeakeaRequestIdentity } from "@/lib/meakea";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function getSingleParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value) && value.length > 0) {
    return value[0];
  }
  return undefined;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const ssoCode = getSingleParam(params.code);
  const appId = getSingleParam(params.appId);
  const ssoErrorParam = getSingleParam(params.ssoError);

  if (ssoCode) {
    const callbackParams = new URLSearchParams({ code: ssoCode });
    if (appId) {
      callbackParams.set("appId", appId);
    }
    redirect(`/api/auth/meakea/callback?${callbackParams.toString()}`);
  }

  let user: PublicUser | null = null;
  let initialError = ssoErrorParam || null;

  try {
    const requestHeaders = await headers();
    const gatewayUser = await resolveMeakeaRequestIdentity(requestHeaders);
    if (gatewayUser) {
      user = gatewayUser;
    }
  } catch (error) {
    initialError =
      error instanceof Error ? error.message : "Blocked: Invalid MEAKEA Gateway identity.";
  }

  if (!user) {
    try {
      const cookieUser = await getSessionUserFromCookies();
      if (cookieUser) {
        user = cookieUser;
      }
    } catch (error) {
      initialError =
        error instanceof Error ? error.message : "Failed to load user session from Supabase.";
    }
  }

  let initialTelemetry: AdminTelemetry | null = null;
  let initialChannels: ChannelRecord[] = [];
  let initialItems: ManagementItem[] = [];

  if (user) {
    try {
      if (user.role === "ADMIN") {
        initialTelemetry = await getAdminTelemetry();
      } else {
        const [channels, items] = await Promise.all([
          listChannels({ ownerUserId: user.id }),
          listItems({ ownerUserId: user.id }),
        ]);
        initialChannels = channels;
        initialItems = items;
      }
    } catch (error) {
      initialError =
        error instanceof Error ? error.message : "Failed to load workspace data from Supabase.";
    }
  }

  return (
    <ManagementWorkspace
      initialUser={user}
      initialTelemetry={initialTelemetry}
      initialChannels={initialChannels}
      initialItems={initialItems}
      initialError={initialError}
    />
  );
}
