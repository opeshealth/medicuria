import { NextRequest, NextResponse } from "next/server";
import { demoLoginEnabled } from "../../../../../lib/demo-login.mjs";
import { opsConfig } from "../../../../../lib/operations-auth";
import { exchangeSyntheticCode, signSyntheticToken, syntheticJwks } from "../../../../../lib/synthetic-oidc";

export async function GET() {
  if (!demoLoginEnabled(process.env)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json(syntheticJwks());
}

export async function POST(request: NextRequest) {
  if (!demoLoginEnabled(process.env)) {
    return NextResponse.json({ error: "demo_login_disabled" }, { status: 404 });
  }
  const body = new URLSearchParams(await request.text());
  const code = body.get("code") || "";
  const persona = exchangeSyntheticCode(code);
  if (!persona) {
    return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
  }
  const config = opsConfig();
  const access_token = signSyntheticToken(persona, config.clientId);
  return NextResponse.json({
    token_type: "Bearer",
    access_token,
    expires_in: 3600,
  });
}
