/**
 * Google Business Profile Integration
 * ─────────────────────────────────────
 * Handles:
 *   - Fetching Google Reviews for display on the website
 *   - Replying to Google Reviews from the dashboard
 *   - Getting the business's Google Maps review link
 *
 * Uses the same Google OAuth2 credentials as Gmail/Calendar.
 * Requires the `business.manage` scope (added to Gmail OAuth).
 * The Google Business Account ID and Location ID are stored in business_settings.
 *
 * Setup: Owner must have a verified Google Business Profile.
 * In Google Cloud Console, enable the "My Business Business Information API"
 * and "My Business Account Management API".
 */

import { google } from "googleapis";
import { createOAuth2Client, isGoogleConfigured } from "./gmail";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface GoogleReview {
  reviewId: string;
  reviewer: {
    displayName: string;
    profilePhotoUrl?: string;
  };
  starRating: "ONE" | "TWO" | "THREE" | "FOUR" | "FIVE";
  comment?: string;
  createTime: string;
  updateTime: string;
  reply?: {
    comment: string;
    updateTime: string;
  };
}

export interface GoogleReviewsResult {
  success: boolean;
  reviews: GoogleReview[];
  averageRating?: number;
  totalReviewCount?: number;
  nextPageToken?: string;
  error?: string;
}

// ─── Star rating conversion ─────────────────────────────────────────────────

const STAR_MAP: Record<string, number> = {
  ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5,
};

export function starRatingToNumber(rating: string): number {
  return STAR_MAP[rating] ?? 0;
}

// ─── Fetch Google Reviews ───────────────────────────────────────────────────

/**
 * Fetches reviews from Google Business Profile.
 * Requires accountId and locationId from business_settings.
 */
export async function fetchGoogleReviews(
  refreshToken: string,
  accountId: string,
  locationId: string,
  pageSize = 50,
  pageToken?: string
): Promise<GoogleReviewsResult> {
  if (!isGoogleConfigured()) {
    return { success: false, reviews: [], error: "Google OAuth not configured" };
  }

  try {
    const oauth2Client = createOAuth2Client();
    oauth2Client.setCredentials({ refresh_token: refreshToken });

    // Use the My Business API directly via REST
    const url = new URL(
      `https://mybusiness.googleapis.com/v4/accounts/${accountId}/locations/${locationId}/reviews`
    );
    url.searchParams.set("pageSize", String(pageSize));
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const { token } = await oauth2Client.getAccessToken();
    const response = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error("[GoogleBusiness] Failed to fetch reviews:", response.status, errText);
      return { success: false, reviews: [], error: `API error: ${response.status}` };
    }

    const data = await response.json();

    const reviews: GoogleReview[] = (data.reviews ?? []).map((r: any) => ({
      reviewId: r.reviewId ?? r.name?.split("/").pop() ?? "",
      reviewer: {
        displayName: r.reviewer?.displayName ?? "Google User",
        profilePhotoUrl: r.reviewer?.profilePhotoUrl,
      },
      starRating: r.starRating ?? "FIVE",
      comment: r.comment,
      createTime: r.createTime,
      updateTime: r.updateTime,
      reply: r.reviewReply
        ? { comment: r.reviewReply.comment, updateTime: r.reviewReply.updateTime }
        : undefined,
    }));

    return {
      success: true,
      reviews,
      averageRating: data.averageRating ? Number(data.averageRating) : undefined,
      totalReviewCount: data.totalReviewCount ? Number(data.totalReviewCount) : undefined,
      nextPageToken: data.nextPageToken,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[GoogleBusiness] Error fetching reviews:", message);
    return { success: false, reviews: [], error: message };
  }
}

// ─── Reply to a Google Review ───────────────────────────────────────────────

export async function replyToGoogleReview(
  refreshToken: string,
  accountId: string,
  locationId: string,
  reviewId: string,
  replyText: string
): Promise<{ success: boolean; error?: string }> {
  if (!isGoogleConfigured()) {
    return { success: false, error: "Google OAuth not configured" };
  }

  try {
    const oauth2Client = createOAuth2Client();
    oauth2Client.setCredentials({ refresh_token: refreshToken });

    const url = `https://mybusiness.googleapis.com/v4/accounts/${accountId}/locations/${locationId}/reviews/${reviewId}/reply`;
    const { token } = await oauth2Client.getAccessToken();

    const response = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ comment: replyText }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return { success: false, error: `API error: ${response.status} — ${errText}` };
    }

    console.log(`[GoogleBusiness] Replied to review ${reviewId}`);
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  }
}

// ─── Get Google Review Link ─────────────────────────────────────────────────

/**
 * Generates the direct link for a customer to leave a Google Review.
 * Uses the Place ID format: https://search.google.com/local/writereview?placeid=PLACE_ID
 *
 * The placeId can be found by searching for the business on Google Maps
 * and extracting it from the URL, or via the Places API.
 */
export function getGoogleReviewLink(placeId: string): string {
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
}

/**
 * Generates a short link to view the business on Google Maps.
 */
export function getGoogleMapsLink(placeId: string): string {
  return `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`;
}
