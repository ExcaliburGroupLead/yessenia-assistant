/**
 * Image upload + serving for shop products and marketing flyers.
 *
 * Content lives in the database because Railway's filesystem is ephemeral.
 * Uploads are admin-only JSON (the client downscales to ≤1600px first, so
 * payloads stay small); serving is public under an unguessable key — Twilio
 * must be able to fetch MMS media without auth.
 */
import { randomBytes } from "crypto";
import type { Express, Request, Response } from "express";
import { parse as parseCookieHeader } from "cookie";
import { COOKIE_NAME } from "@shared/const";
import { effectiveRole } from "./_core/authz";
import { verifySessionToken } from "./_core/session";
import * as db from "./db";

const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

async function requireAdmin(req: Request): Promise<boolean> {
  try {
    const cookies = req.headers.cookie ? parseCookieHeader(req.headers.cookie) : {};
    const session = await verifySessionToken(cookies[COOKIE_NAME]);
    if (!session) return false;
    const user = await db.getUserByOpenId(session.openId);
    return !!user && effectiveRole(user) === "admin";
  } catch {
    return false;
  }
}

export function registerMediaRoutes(app: Express) {
  app.post("/api/uploads", async (req: Request, res: Response) => {
    if (!(await requireAdmin(req))) {
      res.status(403).json({ ok: false, error: "Admin only" });
      return;
    }
    const { filename, mimeType, dataBase64 } = (req.body ?? {}) as {
      filename?: string;
      mimeType?: string;
      dataBase64?: string;
    };
    if (!mimeType || !ALLOWED_TYPES.has(mimeType)) {
      res.status(400).json({ ok: false, error: "Upload a JPEG, PNG, WebP, or GIF image." });
      return;
    }
    if (!dataBase64 || typeof dataBase64 !== "string") {
      res.status(400).json({ ok: false, error: "Missing image data." });
      return;
    }
    const sizeBytes = Math.floor(dataBase64.length * 0.75);
    if (sizeBytes > MAX_UPLOAD_BYTES) {
      res.status(413).json({ ok: false, error: "Image too large — keep it under 6 MB." });
      return;
    }
    try {
      const mediaKey = randomBytes(16).toString("hex");
      await db.createMediaUpload({
        mediaKey,
        filename: (filename ?? "").slice(0, 255) || null,
        mimeType,
        sizeBytes,
        dataBase64,
      });
      res.json({ ok: true, key: mediaKey, url: `/api/media/${mediaKey}` });
    } catch (err) {
      console.error("[Media] upload failed:", err);
      res.status(500).json({ ok: false, error: "Upload failed — please try again." });
    }
  });

  app.get("/api/media/:key", async (req: Request, res: Response) => {
    const key = String(req.params.key ?? "");
    if (!/^[a-f0-9]{32}$/.test(key)) {
      res.status(404).end();
      return;
    }
    try {
      const media = await db.getMediaByKey(key);
      if (!media) {
        res.status(404).end();
        return;
      }
      res.setHeader("Content-Type", media.mimeType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.send(Buffer.from(media.dataBase64, "base64"));
    } catch (err) {
      console.error("[Media] serve failed:", err);
      res.status(500).end();
    }
  });
}
