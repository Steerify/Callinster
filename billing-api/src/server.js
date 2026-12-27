import { createClerkClient, verifyToken } from "@clerk/backend";
import express from "express";
import { createHash } from "node:crypto";
import { google } from "googleapis";
import { registerPaystackRoutes, registerPaystackWebhook } from "./paystack.js";

const PORT = Number(process.env.PORT || 8080);
const PACKAGE_NAME = process.env.GOOGLE_PLAY_PACKAGE_NAME || "com.callinster";
const CLERK_SECRET_KEY = process.env.CLERK_SECRET_KEY;
const GIVEAWAY_START_AT = Date.parse(process.env.GIVEAWAY_START_AT || "");
const GIVEAWAY_END_AT = Date.parse("2027-10-30T00:00:00.000Z");
const GIVEAWAY_NEXT_WINDOW_START_AT = Date.parse("2028-04-29T00:00:00.000Z");
const clerkClient = CLERK_SECRET_KEY
  ? createClerkClient({ secretKey: CLERK_SECRET_KEY })
  : null;
const PRODUCT_TIERS = new Map([
  ["callinster_premium_monthly", { tier: "premium", billingCycle: "monthly" }],
  ["callinster_premium_yearly", { tier: "premium", billingCycle: "yearly" }],
  ["callinster_elite_monthly", { tier: "elite", billingCycle: "monthly" }],
  ["callinster_elite_yearly", { tier: "elite", billingCycle: "yearly" }],
]);
const ENTITLED_STATES = new Set([
  "SUBSCRIPTION_STATE_ACTIVE",
  "SUBSCRIPTION_STATE_IN_GRACE_PERIOD",
  "SUBSCRIPTION_STATE_CANCELED",
]);

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true); // Cloud Run terminates TLS in front of the container
// The Paystack webhook needs the raw body for its signature check, so it is
// registered before the JSON body parser.
registerPaystackWebhook(app, { getClerkClient: () => clerkClient });
app.use(express.json({ limit: "10kb" }));

const publisher = google.androidpublisher({
  version: "v3",
  auth: new google.auth.GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/androidpublisher"],
  }),
});

function respondError(response, status, message) {
  response.status(status).json({ error: message });
}

async function getAuthenticatedUserId(request, response) {
  if (!CLERK_SECRET_KEY) {
    respondError(response, 503, "Billing verification is not configured.");
    return null;
  }
  const authorization = request.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    respondError(response, 401, "A valid sign-in session is required.");
    return null;
  }
  try {
    const claims = await verifyToken(match[1], { secretKey: CLERK_SECRET_KEY });
    if (typeof claims.sub === "string" && claims.sub) return claims.sub;
  } catch {
    // Keep token validation details out of the public API response.
  }
  respondError(response, 401, "Your sign-in session is invalid or expired.");
  return null;
}

function getGiveawayState(user) {
  const saved = user.privateMetadata?.callinsterGiveaway;
  if (saved?.status === "declined") {
    return { status: "declined", tier: null, expiresAt: null };
  }
  if (saved?.status === "claimed") {
    const expiresAt = typeof saved.expiresAt === "string" ? saved.expiresAt : null;
    if (expiresAt && Date.parse(expiresAt) > Date.now()) {
      return {
        status: "claimed",
        tier: saved.tier === "elite" ? "elite" : "premium",
        expiresAt,
      };
    }
    return { status: "expired", tier: null, expiresAt };
  }
  if (!Number.isFinite(GIVEAWAY_START_AT)) {
    return { status: "disabled", tier: null, expiresAt: null };
  }
  const now = Date.now();
  const window = getGiveawayWindow(now);
  if (!window) {
    return {
      status: now >= GIVEAWAY_END_AT ? "ended" : "ineligible",
      tier: null,
      expiresAt: null,
    };
  }
  return user.createdAt >= window.startsAt && user.createdAt < window.endsAt
    ? { status: "eligible", tier: null, expiresAt: null }
    : { status: "ineligible", tier: null, expiresAt: null };
}

function addCalendarMonths(date, months) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

function getGiveawayWindow(now) {
  if (now < GIVEAWAY_START_AT) return null;
  if (now < GIVEAWAY_END_AT) {
    return { startsAt: GIVEAWAY_START_AT, endsAt: GIVEAWAY_END_AT };
  }

  let startsAt = GIVEAWAY_NEXT_WINDOW_START_AT;
  while (startsAt <= now) {
    const date = new Date(startsAt);
    const endsAt = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    if (now < endsAt) return { startsAt, endsAt };
    startsAt = addCalendarMonths(date, 6).getTime();
  }
  return null;
}

app.get("/healthz", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

registerPaystackRoutes(app, {
  getAuthenticatedUserId,
  getClerkClient: () => clerkClient,
  respondError,
});

app.get("/v1/giveaway/status", async (request, response) => {
  const userId = await getAuthenticatedUserId(request, response);
  if (!userId) return;
  if (!clerkClient) {
    return respondError(response, 503, "The giveaway service is not configured.");
  }
  try {
    const user = await clerkClient.users.getUser(userId);
    return response.status(200).json(getGiveawayState(user));
  } catch (error) {
    console.error("Could not load giveaway status:", error?.status || "unknown");
    return respondError(response, 502, "Could not check giveaway eligibility. Please retry.");
  }
});

app.post("/v1/giveaway/claim", async (request, response) => {
  const userId = await getAuthenticatedUserId(request, response);
  if (!userId) return;
  if (!clerkClient || !Number.isFinite(GIVEAWAY_START_AT)) {
    return respondError(response, 503, "The giveaway service is not configured.");
  }
  const tier = request.body?.tier;
  if (tier !== "premium" && tier !== "elite") {
    return respondError(response, 400, "Choose either the Premium or Elite giveaway.");
  }
  try {
    const user = await clerkClient.users.getUser(userId);
    const existing = getGiveawayState(user);
    if (existing.status === "claimed") {
      if (existing.tier === tier) return response.status(200).json(existing);
      return respondError(response, 409, "A giveaway plan has already been claimed.");
    }
    if (existing.status !== "eligible") {
      return respondError(response, 409, "This account is not eligible to claim the giveaway.");
    }
    if (getGiveawayState(user).status !== "eligible") {
      return respondError(response, 409, "The giveaway claim window has ended.");
    }

    const claimedAt = new Date();
    const grant = {
      status: "claimed",
      tier,
      claimedAt: claimedAt.toISOString(),
      expiresAt: addCalendarMonths(claimedAt, 5).toISOString(),
    };
    await clerkClient.users.updateUserMetadata(userId, {
      privateMetadata: {
        ...user.privateMetadata,
        callinsterGiveaway: grant,
      },
    });
    const updatedUser = await clerkClient.users.getUser(userId);
    const result = getGiveawayState(updatedUser);
    if (result.status !== "claimed" || result.tier !== tier) {
      return respondError(response, 409, "A giveaway choice was already saved for this account.");
    }
    return response.status(200).json(result);
  } catch (error) {
    console.error("Could not save giveaway claim:", error?.status || "unknown");
    return respondError(response, 502, "Could not save your giveaway claim. Please retry.");
  }
});

app.post("/v1/giveaway/decline", async (request, response) => {
  const userId = await getAuthenticatedUserId(request, response);
  if (!userId) return;
  if (!clerkClient || !Number.isFinite(GIVEAWAY_START_AT)) {
    return respondError(response, 503, "The giveaway service is not configured.");
  }
  try {
    const user = await clerkClient.users.getUser(userId);
    const existing = getGiveawayState(user);
    if (existing.status === "declined") return response.status(200).json(existing);
    if (existing.status !== "eligible") {
      return respondError(response, 409, "This giveaway offer can no longer be declined.");
    }
    if (getGiveawayState(user).status !== "eligible") {
      return respondError(response, 409, "The giveaway choice window has ended.");
    }
    await clerkClient.users.updateUserMetadata(userId, {
      privateMetadata: {
        ...user.privateMetadata,
        callinsterGiveaway: {
          status: "declined",
          declinedAt: new Date().toISOString(),
        },
      },
    });
    return response.status(200).json({
      status: "declined",
      tier: null,
      expiresAt: null,
    });
  } catch (error) {
    console.error("Could not save giveaway choice:", error?.status || "unknown");
    return respondError(response, 502, "Could not save your choice. Please retry.");
  }
});

app.post("/v1/google-play/verify", async (request, response) => {
  const userId = await getAuthenticatedUserId(request, response);
  if (!userId) return;

  const purchaseToken = request.body?.purchaseToken;
  if (typeof purchaseToken !== "string" || purchaseToken.length < 20 || purchaseToken.length > 4096) {
    return respondError(response, 400, "A valid Google Play purchase token is required.");
  }

  try {
    const { data } = await publisher.purchases.subscriptionsv2.get({
      packageName: PACKAGE_NAME,
      token: purchaseToken,
    });

    const userBinding = createHash("sha256").update(userId).digest("hex");
    const linkedUser = data.externalAccountIdentifiers?.obfuscatedExternalAccountId;
    if (!linkedUser || linkedUser !== userBinding) {
      return respondError(response, 403, "This Google Play purchase is linked to a different Callinster account.");
    }

    const matchingLineItem = (data.lineItems || []).find((item) =>
      PRODUCT_TIERS.has(item.productId || "")
    );
    if (!matchingLineItem?.productId) {
      return respondError(response, 403, "This purchase does not match a Callinster subscription.");
    }

    const plan = PRODUCT_TIERS.get(matchingLineItem.productId);
    const expiryTime = matchingLineItem.expiryTime || null;
    const active =
      ENTITLED_STATES.has(data.subscriptionState || "") &&
      Boolean(expiryTime && Date.parse(expiryTime) > Date.now());

    if (
      active &&
      data.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING"
    ) {
      await publisher.purchases.subscriptions.acknowledge({
        packageName: PACKAGE_NAME,
        subscriptionId: matchingLineItem.productId,
        token: purchaseToken,
      });
    }

    return response.status(200).json({
      active,
      tier: active ? plan.tier : "basic",
      billingCycle: plan.billingCycle,
      expiresAt: active ? expiryTime : null,
    });
  } catch (error) {
    const status = error?.response?.status;
    if (status === 404 || status === 410) {
      return respondError(response, 403, "Google Play did not recognize this purchase token.");
    }
    console.error("Google Play purchase verification failed:", status || "unknown");
    return respondError(response, 502, "Google Play could not verify this purchase. Please retry.");
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Callinster billing API listening on ${PORT}`);
});
