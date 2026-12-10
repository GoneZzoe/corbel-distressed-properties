import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

export function demoRole(authorization: string | null): "realtor" | "viewer" | null {
  if (process.env.DEMO_PUBLIC_REALTOR === "true") return "realtor";
  const encoded = authorization?.match(/^Basic ([A-Za-z0-9+/]+={0,2})$/i)?.[1];
  if (!encoded) return null;
  const credentials = Buffer.from(encoded, "base64").toString("utf8");
  const separator = credentials.indexOf(":");
  if (separator < 0) return null;

  const username = credentials.slice(0, separator);
  if (username !== "realtor" && username !== "viewer") return null;
  const password = credentials.slice(separator + 1);
  const realtorPassword = process.env.REALTOR_DEMO_REALTOR_PASSWORD;
  const viewerPassword = process.env.REALTOR_DEMO_VIEWER_PASSWORD;
  if (realtorPassword === viewerPassword) return null;
  const configured = username === "realtor" ? realtorPassword : viewerPassword;
  if (!configured || configured.length < 16) return null;

  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(configured), digest(password)) ? username : null;
}
