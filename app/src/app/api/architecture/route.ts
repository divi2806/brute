import { NextResponse } from "next/server";
import { architecture } from "@/lib/architecture";

export async function GET() {
  return NextResponse.json(architecture);
}
