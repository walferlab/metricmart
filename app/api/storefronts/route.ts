import { NextResponse, type NextRequest } from "next/server";
import { getPublicProductStoreMetaMap } from "@/lib/storefronts/server";

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("ids") ?? "";
  const ids = raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 50);

  if (ids.length === 0) {
    return NextResponse.json(
      {},
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
    );
  }

  const meta = await getPublicProductStoreMetaMap(ids);
  return NextResponse.json(meta, {
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
  });
}
