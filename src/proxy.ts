import { NextResponse, type NextRequest } from "next/server";
import { demoRole } from "@/server/realtor-auth";

export function proxy(request: NextRequest) {
  const role = demoRole(request.headers.get("authorization"));
  const headers = new Headers({ "Cache-Control": "private, no-store", Vary: "Authorization" });
  if (role === null) {
    headers.set("WWW-Authenticate", 'Basic realm="Corbel local demo", charset="UTF-8"');
    return new NextResponse("Sign in to view the realtor dashboard.", { status: 401, headers });
  }
  if (role !== "realtor") {
    return new NextResponse("Realtor access is required.", { status: 403, headers });
  }
  return NextResponse.next({ headers });
}

export const config = { matcher: "/realtor" };
