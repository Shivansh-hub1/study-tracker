import { NextResponse } from "next/server";
import { firebaseClientConfig } from "@/lib/firebase-phone";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  return NextResponse.json(firebaseClientConfig(), {
    headers: { "Cache-Control": "no-store" },
  });
}
