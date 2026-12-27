import express from "express";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Paystack subscriptions for Callinster.
 *
 * Flow: the app asks /initialize for a checkout link, the user pays on Paystack's
 * hosted page, and the app calls /verify. The server checks the transaction with
 * Paystack (status, owner, plan, amount, currency) and stores the entitlement in the
 * user's Clerk private metadata. Renewals are picked up by the webhook and, as a
 * fallback, by checking the Paystack subscription when the paid period is ending.
 *
 * Configuration (Cloud Run env):
 *   PAYSTACK_SECRET_KEY            secret, from Secret Manager (never in the app)
 *   PAYSTACK_PLAN_PREMIUM_MONTHLY  plan codes (PLN_...) created in the Paystack dashboard
 *   PAYSTACK_PLAN_PREMIUM_YEARLY
 *   PAYSTACK_PLAN_ELITE_MONTHLY
 *   PAYSTACK_PLAN_ELITE_YEARLY
 *   PUBLIC_BASE_URL                optional, this service's https URL
 */

const PAYSTACK_API = "https://api.paystack.co";
const SECRET = process.env.PAYSTACK_SECRET_KEY || "";
const APP_RETURN_URL = process.env.PAYSTACK_APP_RETURN_URL || "callinster://paystack";
const PLAN_CODES = {
  premium: {
    monthly: process.env.PAYSTACK_PLAN_PREMIUM_MONTHLY || "",
    yearly: process.env.PAYSTACK_PLAN_PREMIUM_YEARLY || "",
  },
  elite: {
    monthly: process.env.PAYSTACK_PLAN_ELITE_MONTHLY || "",
    yearly: process.env.PAYSTACK_PLAN_ELITE_YEARLY || "",
  },
};
const TIER_RANK = { basic: 0, premium: 1, elite: 2 };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const REFERENCE_RE = /^[A-Za-z0-9._=-]{6,100}$/;

export const paystackConfigured = () => Boolean(SECRET);

// ─── Helpers ────────────────────────────────────────────────────────────────

async function paystack(path, { method = "GET", body } = {}) {
  const response = await fetch(`${PAYSTACK_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${SECRET}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.status) {
    const error = new Error(payload?.message || `Paystack HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return payload.data;
}

function planForCode(code) {
  if (!code) return null;
  for (const tier of ["premium", "elite"]) {
    for (const billingCycle of ["monthly", "yearly"]) {
      if (PLAN_CODES[tier][billingCycle] === code) return { tier, billingCycle };
    }
  }
  return null;
}

function addPeriod(date, billingCycle) {
  const months = billingCycle === "yearly" ? 12 : 1;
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

function formatPrice(amount, currency, billingCycle) {
  let value;
  try {
    value = new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount / 100);
  } catch {
    value = `${currency} ${(amount / 100).toFixed(2)}`;
  }
  return `${value} / ${billingCycle === "monthly" ? "month" : "year"}`;
}

let plansCache = { at: 0, plans: [] };
async function loadPlans() {
  if (plansCache.plans.length && Date.now() - plansCache.at < 10 * 60_000) {
    return plansCache.plans;
  }
  const plans = [];
  for (const tier of ["premium", "elite"]) {
    for (const billingCycle of ["monthly", "yearly"]) {
      const code = PLAN_CODES[tier][billingCycle];
      if (!code) continue;
      try {
        const plan = await paystack(`/plan/${encodeURIComponent(code)}`);
        const expected = billingCycle === "monthly" ? "monthly" : "annually";
        if (plan.interval !== expected) {
          console.error(`Paystack plan ${code} has interval ${plan.interval}, expected ${expected}.`);
          continue;
        }
        plans.push({
          tier,
          billingCycle,
          planCode: plan.plan_code,
          amount: plan.amount,
          currency: plan.currency,
          displayPrice: formatPrice(plan.amount, plan.currency, billingCycle),
        });
      } catch (error) {
        console.error(`Could not load Paystack plan ${code}:`, error.message);
      }
    }
  }
  plansCache = { at: Date.now(), plans };
  return plans;
}

function primaryEmail(user) {
  const primary = user.emailAddresses?.find((e) => e.id === user.primaryEmailAddressId);
  return (primary || user.emailAddresses?.[0])?.emailAddress || null;
}

function toEntitlement(saved) {
  const expiresMs = Date.parse(saved?.expiresAt || "") || 0;
  const active = Boolean(saved?.tier) && expiresMs > Date.now();
  return {
    provider: "paystack",
    active,
    tier: active ? saved.tier : "basic",
    billingCycle: saved?.billingCycle === "yearly" ? "yearly" : "monthly",
    expiresAt: active ? saved.expiresAt : null,
    subscriptionStatus: saved?.subscriptionStatus || null,
  };
}

async function saveState(clerkClient, user, next) {
  await clerkClient.users.updateUserMetadata(user.id, {
    privateMetadata: { ...user.privateMetadata, callinsterPaystack: next },
  });
  return next;
}

function parseMetadata(metadata) {
  if (!metadata) return {};
  if (typeof metadata === "object") return metadata;
  try {
    return JSON.parse(metadata);
  } catch {
    return {};
  }
}

function planCodeOf(data) {
  if (typeof data?.plan === "string" && data.plan) return data.plan;
  return data?.plan?.plan_code || data?.plan_object?.plan_code || null;
}

/** Applies one successful charge to the saved state (idempotent per reference). */
function applyCharge(saved, charge) {
  const plan = planForCode(charge.planCode);
  if (!plan) return null;
  const processed = saved?.processedReferences || [];
  if (processed.includes(charge.reference)) return saved;

  const paidAt = Date.parse(charge.paidAt || "") || Date.now();
  const periodEnd = addPeriod(new Date(paidAt), plan.billingCycle).getTime();
  const samePlan = saved?.planCode === charge.planCode;
  const previousExpiry = samePlan ? Date.parse(saved?.expiresAt || "") || 0 : 0;

  return {
    tier: plan.tier,
    billingCycle: plan.billingCycle,
    planCode: charge.planCode,
    expiresAt: new Date(Math.max(periodEnd, previousExpiry)).toISOString(),
    customerId: charge.customerId ?? saved?.customerId ?? null,
    customerCode: charge.customerCode ?? saved?.customerCode ?? null,
    subscriptionCode: samePlan ? saved?.subscriptionCode ?? null : null,
    subscriptionStatus: samePlan ? saved?.subscriptionStatus ?? "active" : "active",
    previousSubscriptionCode:
      !samePlan && saved?.subscriptionCode ? saved.subscriptionCode : saved?.previousSubscriptionCode ?? null,
    lastReference: charge.reference,
    processedReferences: [charge.reference, ...processed].slice(0, 25),
    updatedAt: new Date().toISOString(),
  };
}

async function findSubscription(saved) {
  if (saved.subscriptionCode) {
    return paystack(`/subscription/${encodeURIComponent(saved.subscriptionCode)}`);
  }
  if (!saved.customerId) return null;
  const list = await paystack(`/subscription?customer=${encodeURIComponent(saved.customerId)}&perPage=50`);
  return (Array.isArray(list) ? list : [])
    .filter((s) => s?.plan?.plan_code === saved.planCode)
    .sort((a, b) => Date.parse(b.createdAt || b.created_at || 0) - Date.parse(a.createdAt || a.created_at || 0))[0] || null;
}

/** Cancels the old subscription after an upgrade/downgrade so it stops charging. */
async function disablePreviousSubscription(clerkClient, user, saved) {
  if (!saved?.previousSubscriptionCode) return saved;
  try {
    const old = await paystack(`/subscription/${encodeURIComponent(saved.previousSubscriptionCode)}`);
    if (old?.status === "active" && old.email_token) {
      await paystack("/subscription/disable", {
        method: "POST",
        body: { code: old.subscription_code, token: old.email_token },
      });
    }
    return saveState(clerkClient, user, { ...saved, previousSubscriptionCode: null });
  } catch (error) {
    console.error("Could not disable the previous Paystack subscription:", error.message);
    return saved;
  }
}

/** Near the end of a paid period, asks Paystack whether the subscription renewed. */
async function refreshFromPaystack(clerkClient, user) {
  let saved = user.privateMetadata?.callinsterPaystack;
  if (!saved?.planCode) return saved || null;
  saved = await disablePreviousSubscription(clerkClient, user, saved);

  const now = Date.now();
  const expiresMs = Date.parse(saved.expiresAt || "") || 0;
  const checkedMs = Date.parse(saved.checkedAt || "") || 0;
  const needsCodeLookup = !saved.subscriptionCode;
  if (!needsCodeLookup && (expiresMs - now > 3 * DAY || now - checkedMs < 6 * HOUR)) {
    return saved;
  }
  if (needsCodeLookup && now - checkedMs < 10 * 60_000) return saved;

  const next = { ...saved, checkedAt: new Date().toISOString() };
  try {
    const subscription = await findSubscription(saved);
    if (subscription) {
      next.subscriptionCode = subscription.subscription_code;
      next.subscriptionStatus = subscription.status;
      const nextPayment = Date.parse(subscription.next_payment_date || "") || 0;
      if (["active", "non-renewing"].includes(subscription.status) && nextPayment > expiresMs) {
        next.expiresAt = new Date(nextPayment).toISOString();
      }
    }
  } catch (error) {
    console.error("Could not refresh Paystack subscription:", error.message);
  }
  return saveState(clerkClient, user, next);
}

function publicBaseUrl(request) {
  const configured = process.env.PUBLIC_BASE_URL?.replace(/\/+$/, "");
  return configured || `https://${request.get("host")}`;
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function findUserByEmail(clerkClient, email) {
  if (!email) return null;
  const result = await clerkClient.users.getUserList({ emailAddress: [email], limit: 2 });
  const users = Array.isArray(result) ? result : result?.data || [];
  return users.length === 1 ? users[0] : null;
}

// ─── Routes ─────────────────────────────────────────────────────────────────

/** Must be registered BEFORE express.json(): the signature is computed over the raw body. */
export function registerPaystackWebhook(app, { getClerkClient }) {
  app.post(
    "/v1/paystack/webhook",
    express.raw({ type: "*/*", limit: "200kb" }),
    async (request, response) => {
      const clerkClient = getClerkClient();
      if (!SECRET || !clerkClient) return response.sendStatus(503);
      const signature = Buffer.from(String(request.get("x-paystack-signature") || ""), "utf8");
      const expected = Buffer.from(
        createHmac("sha512", SECRET).update(request.body || Buffer.alloc(0)).digest("hex"),
        "utf8"
      );
      if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
        return response.sendStatus(401);
      }

      let event;
      try {
        event = JSON.parse(request.body.toString("utf8"));
      } catch {
        return response.sendStatus(400);
      }

      try {
        const data = event?.data || {};
        const email = data.customer?.email || null;
        const metadata = parseMetadata(data.metadata);
        const user = metadata.userId
          ? await clerkClient.users.getUser(metadata.userId).catch(() => null)
          : await findUserByEmail(clerkClient, email);
        if (!user) return response.sendStatus(200); // not a Callinster subscriber

        const saved = user.privateMetadata?.callinsterPaystack || null;

        if (event.event === "charge.success") {
          const planCode = planCodeOf(data);
          const plans = await loadPlans();
          const configured = plans.find((p) => p.planCode === planCode);
          if (configured && data.currency === configured.currency && data.amount >= configured.amount) {
            const next = applyCharge(saved, {
              planCode,
              reference: data.reference,
              paidAt: data.paid_at || data.paidAt,
              customerId: data.customer?.id,
              customerCode: data.customer?.customer_code,
            });
            if (next && next !== saved) await saveState(clerkClient, user, next);
          }
        } else if (event.event === "subscription.create" && saved) {
          if (data.plan?.plan_code === saved.planCode) {
            await saveState(clerkClient, user, {
              ...saved,
              subscriptionCode: data.subscription_code,
              subscriptionStatus: data.status || "active",
            });
          }
        } else if (
          ["subscription.disable", "subscription.not_renew", "invoice.payment_failed"].includes(event.event) &&
          saved?.subscriptionCode &&
          (data.subscription_code || data.subscription?.subscription_code) === saved.subscriptionCode
        ) {
          await saveState(clerkClient, user, {
            ...saved,
            subscriptionStatus:
              event.event === "invoice.payment_failed"
                ? "attention"
                : event.event === "subscription.not_renew"
                  ? "non-renewing"
                  : "cancelled",
          });
        }
        return response.sendStatus(200);
      } catch (error) {
        console.error("Paystack webhook processing failed:", error.message);
        return response.sendStatus(500); // Paystack retries
      }
    }
  );
}

export function registerPaystackRoutes(app, { getAuthenticatedUserId, getClerkClient, respondError }) {
  const requireSetup = (response) => {
    const clerkClient = getClerkClient();
    if (!SECRET || !clerkClient) {
      respondError(response, 503, "Paystack payments are not configured yet.");
      return null;
    }
    return clerkClient;
  };

  app.get("/v1/paystack/plans", async (_request, response) => {
    if (!SECRET) return respondError(response, 503, "Paystack payments are not configured yet.");
    const plans = await loadPlans();
    return response.status(200).json({
      plans: plans.map(({ tier, billingCycle, amount, currency, displayPrice }) => ({
        tier,
        billingCycle,
        amount,
        currency,
        displayPrice,
      })),
    });
  });

  app.get("/v1/paystack/entitlement", async (request, response) => {
    const userId = await getAuthenticatedUserId(request, response);
    if (!userId) return;
    const clerkClient = requireSetup(response);
    if (!clerkClient) return;
    try {
      const user = await clerkClient.users.getUser(userId);
      const saved = await refreshFromPaystack(clerkClient, user);
      return response.status(200).json(toEntitlement(saved));
    } catch (error) {
      console.error("Could not load Paystack entitlement:", error.message);
      return respondError(response, 502, "Could not check your subscription. Please retry.");
    }
  });

  app.post("/v1/paystack/initialize", async (request, response) => {
    const userId = await getAuthenticatedUserId(request, response);
    if (!userId) return;
    const clerkClient = requireSetup(response);
    if (!clerkClient) return;

    const tier = request.body?.tier;
    const billingCycle = request.body?.billingCycle;
    if (!["premium", "elite"].includes(tier) || !["monthly", "yearly"].includes(billingCycle)) {
      return respondError(response, 400, "Choose a valid plan.");
    }
    const planCode = PLAN_CODES[tier][billingCycle];
    const plan = (await loadPlans()).find((p) => p.planCode === planCode);
    if (!planCode || !plan) {
      return respondError(response, 503, "This plan is not available yet.");
    }

    try {
      const user = await clerkClient.users.getUser(userId);
      const email = primaryEmail(user);
      if (!email) return respondError(response, 400, "Add an email address to your account first.");

      const current = toEntitlement(user.privateMetadata?.callinsterPaystack);
      if (current.active && TIER_RANK[current.tier] >= TIER_RANK[tier]) {
        return respondError(response, 409, "You already have this plan or a higher one. Use Manage plan instead.");
      }

      const base = publicBaseUrl(request);
      const reference = `cls_${Date.now().toString(36)}_${randomBytes(6).toString("hex")}`;
      const data = await paystack("/transaction/initialize", {
        method: "POST",
        body: {
          email,
          amount: String(plan.amount),
          currency: plan.currency,
          plan: planCode,
          reference,
          callback_url: `${base}/v1/paystack/return`,
          metadata: {
            userId,
            tier,
            billingCycle,
            cancel_action: `${base}/v1/paystack/return?reference=${reference}&cancelled=1`,
          },
        },
      });
      return response.status(200).json({
        authorizationUrl: data.authorization_url,
        reference: data.reference,
      });
    } catch (error) {
      console.error("Could not start Paystack checkout:", error.message);
      return respondError(response, 502, "Could not start the payment. Please retry.");
    }
  });

  app.post("/v1/paystack/verify", async (request, response) => {
    const userId = await getAuthenticatedUserId(request, response);
    if (!userId) return;
    const clerkClient = requireSetup(response);
    if (!clerkClient) return;

    const reference = request.body?.reference;
    if (typeof reference !== "string" || !REFERENCE_RE.test(reference)) {
      return respondError(response, 400, "A valid payment reference is required.");
    }

    try {
      const transaction = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
      const user = await clerkClient.users.getUser(userId);
      const saved = user.privateMetadata?.callinsterPaystack || null;

      if (transaction.status !== "success") {
        return response.status(200).json({
          ...toEntitlement(saved),
          paymentStatus: transaction.status, // abandoned, failed, ongoing, pending, reversed
        });
      }

      const metadata = parseMetadata(transaction.metadata);
      if (metadata.userId !== userId) {
        return respondError(response, 403, "This payment belongs to a different Callinster account.");
      }
      const planCode = planCodeOf(transaction);
      const plan = (await loadPlans()).find((p) => p.planCode === planCode);
      if (!plan) return respondError(response, 403, "This payment is not for a Callinster plan.");
      if (transaction.currency !== plan.currency || transaction.amount < plan.amount) {
        return respondError(response, 403, "The payment amount does not match the plan price.");
      }

      let next = applyCharge(saved, {
        planCode,
        reference,
        paidAt: transaction.paid_at || transaction.paidAt,
        customerId: transaction.customer?.id,
        customerCode: transaction.customer?.customer_code,
      });
      if (next && next !== saved) {
        next = await saveState(clerkClient, user, next);
        // Stop the old plan's renewals after an upgrade (best effort).
        const fresh = await clerkClient.users.getUser(userId);
        next = await disablePreviousSubscription(clerkClient, fresh, next);
      }
      return response.status(200).json({ ...toEntitlement(next), paymentStatus: "success" });
    } catch (error) {
      if (error.status === 400 || error.status === 404) {
        return respondError(response, 404, "Paystack did not recognise this payment.");
      }
      console.error("Paystack verification failed:", error.message);
      return respondError(response, 502, "Could not confirm the payment with Paystack. Please retry.");
    }
  });

  app.post("/v1/paystack/manage-link", async (request, response) => {
    const userId = await getAuthenticatedUserId(request, response);
    if (!userId) return;
    const clerkClient = requireSetup(response);
    if (!clerkClient) return;
    try {
      const user = await clerkClient.users.getUser(userId);
      let saved = user.privateMetadata?.callinsterPaystack;
      if (saved && !saved.subscriptionCode) {
        saved = await refreshFromPaystack(clerkClient, user);
      }
      if (!saved?.subscriptionCode) {
        return respondError(response, 404, "No Paystack subscription was found for this account.");
      }
      const data = await paystack(`/subscription/${encodeURIComponent(saved.subscriptionCode)}/manage/link`);
      return response.status(200).json({ link: data.link });
    } catch (error) {
      console.error("Could not create Paystack manage link:", error.message);
      return respondError(response, 502, "Could not open subscription management. Please retry.");
    }
  });

  // Paystack sends the browser here after checkout; hand control back to the app.
  app.get("/v1/paystack/return", (request, response) => {
    const reference = String(request.query.reference || request.query.trxref || "")
      .replace(/[^A-Za-z0-9._=-]/g, "")
      .slice(0, 100);
    const cancelled = request.query.cancelled ? "&cancelled=1" : "";
    const target = `${APP_RETURN_URL}?reference=${encodeURIComponent(reference)}${cancelled}`;
    const safeTarget = escapeHtml(target);
    response
      .status(200)
      .type("html")
      .send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Back to Callinster</title>
<style>body{font-family:system-ui,sans-serif;background:#091556;color:#fff;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;text-align:center;padding:24px}
a{display:inline-block;margin-top:18px;background:#fff;color:#091556;padding:14px 26px;border-radius:14px;font-weight:700;text-decoration:none}</style>
</head><body><div>
<h2>${cancelled ? "Payment cancelled" : "Payment received"}</h2>
<p>${cancelled ? "No money was taken." : "Return to Callinster to finish activating your plan."}</p>
<a href="${safeTarget}">Return to Callinster</a>
</div><script>setTimeout(function(){location.replace(${JSON.stringify(target)})},300)</script></body></html>`);
  });
}
