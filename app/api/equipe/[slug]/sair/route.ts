import { NextResponse } from "next/server";
import { COOKIE_EQUIPE } from "@/lib/auth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_EQUIPE, "", { path: "/", maxAge: 0 });
  return res;
}
