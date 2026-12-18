import { automaticMessagesEnabled } from "../automation";
import { ENV } from "./env";

export type NotificationPayload = {
  title: string;
  content: string;
};

export async function notifyOwner(payload: NotificationPayload): Promise<boolean> {
  if (!automaticMessagesEnabled()) return false;
  if (!ENV.forgeApiUrl || !ENV.forgeApiKey) {
    console.log("[Notification] Skipping - not configured");
    return false;
  }
  try {
    const url = ENV.forgeApiUrl.endsWith("/") ? ENV.forgeApiUrl : ENV.forgeApiUrl + "/";
    const response = await fetch(url + "webdevtoken.v1.WebDevService/SendNotification", {
      method: "POST",
      headers: { accept: "application/json", authorization: "Bearer " + ENV.forgeApiKey, "content-type": "application/json", "connect-protocol-version": "1" },
      body: JSON.stringify({ title: payload.title, content: payload.content }),
    });
    return response.ok;
  } catch (error) {
    console.warn("[Notification] Error:", error);
    return false;
  }
}
