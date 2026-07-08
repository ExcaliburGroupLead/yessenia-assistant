import { Router } from "express";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { createSessionToken } from "./_core/session";
import * as db from "./db";

const devRouter = Router();

devRouter.get("/api/dev-login", async (req, res) => {
  try {
    // Create or update a dev user
    const devOpenId = "dev_local_admin";
    await db.upsertUser({
      openId: devOpenId,
      name: "Yessenia Rosales",
      email: "yessenia@dev.local",
      loginMethod: "dev",
      lastSignedIn: new Date(),
    });

    // Make dev user admin
    const user = await db.getUserByOpenId(devOpenId);
    if (user && user.role !== "admin") {
      await db.updateUserRole(user.id, "admin");
    }

    // Create session token using same system as Google OAuth
    const token = await createSessionToken({
      openId: devOpenId,
      name: "Yessenia Rosales",
      email: "yessenia@dev.local",
    });

    const cookieOptions = getSessionCookieOptions(req);
    res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: ONE_YEAR_MS });

    console.log("[Dev] Dev login successful — redirecting to /overview");
    res.redirect("/overview");
  } catch (error) {
    console.error("[Dev] Dev login failed:", error);
    res.status(500).json({ error: "Dev login failed" });
  }
});

export default devRouter;
