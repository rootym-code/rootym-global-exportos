/**
 * Author: Prem Singh
 * Purpose: Receives, verifies, stores, and processes Razorpay subscription webhook events for ROOTYM SaaS billing, including immediate trial-to-paid conversion.
 */

import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

import {
  NextRequest,
  NextResponse,
} from "next/server";

import prisma from "@/lib/prisma";

import type {
  Prisma,
} from "@/lib/generated/prisma";
import {
  processRazorpayWebhook,
} from "@/lib/services/billing/razorpay-webhook-processing.service";

interface RazorpaySubscriptionEntity {
  id?: string;
  plan_id?: string;
  customer_id?: string;
  status?: string;
  current_start?: number | null;
  current_end?: number | null;
  charge_at?: number | null;
  start_at?: number | null;
  end_at?: number | null;
  total_count?: number;
  paid_count?: number;
  remaining_count?: number;
  notes?: Record<string, string>;
}

interface RazorpayPaymentEntity {
  id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  order_id?: string | null;
  invoice_id?: string | null;
  subscription_id?: string | null;
  error_code?: string | null;
  error_description?: string | null;
  created_at?: number;
}

interface RazorpayWebhookPayload {
  entity?: string;
  account_id?: string;
  event?: string;
  contains?: string[];
  payload?: {
    subscription?: {
      entity?: RazorpaySubscriptionEntity;
    };
    payment?: {
      entity?: RazorpayPaymentEntity;
    };
  };
  created_at?: number;
}

function verifyWebhookSignature(
  rawBody: string,
  signature: string,
  secret: string
) {
  const expectedSignature =
    createHmac(
      "sha256",
      secret
    )
      .update(rawBody)
      .digest("hex");

  const expectedBuffer =
    Buffer.from(
      expectedSignature,
      "utf8"
    );

  const receivedBuffer =
    Buffer.from(
      signature,
      "utf8"
    );

  if (
    expectedBuffer.length !==
    receivedBuffer.length
  ) {
    return false;
  }

  return timingSafeEqual(
    expectedBuffer,
    receivedBuffer
  );
}

export async function POST(
  request: NextRequest
) {
  const webhookSecret =
    process.env
      .RAZORPAY_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error(
      "RAZORPAY_WEBHOOK_SECRET is not configured."
    );

    return NextResponse.json(
      {
        success: false,
        message:
          "Webhook configuration is incomplete.",
      },
      {
        status: 500,
      }
    );
  }

  /*
   * Razorpay requires the raw request body for
   * webhook signature verification.
   *
   * Do NOT call request.json() before verification.
   */
  const rawBody =
    await request.text();

  const signature =
    request.headers.get(
      "x-razorpay-signature"
    );

  if (!signature) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Razorpay webhook signature is missing.",
      },
      {
        status: 400,
      }
    );
  }

  if (
    !verifyWebhookSignature(
      rawBody,
      signature,
      webhookSecret
    )
  ) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Invalid Razorpay webhook signature.",
      },
      {
        status: 400,
      }
    );
  }

  let payload:
    RazorpayWebhookPayload;

  let payloadJson:
    Prisma.InputJsonValue;

  try {
    payloadJson =
      JSON.parse(rawBody) as
        Prisma.InputJsonValue;

    payload =
      payloadJson as
        RazorpayWebhookPayload;
  } catch {
    return NextResponse.json(
      {
        success: false,
        message:
          "Invalid Razorpay webhook payload.",
      },
      {
        status: 400,
      }
    );
  }

  const eventId =
    request.headers.get(
      "x-razorpay-event-id"
    );

  const event =
    payload.event;

  if (!event) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Razorpay webhook event is missing.",
      },
      {
        status: 400,
      }
    );
  }

  /*
   * Razorpay provides an event ID that should be
   * used for duplicate-event protection.
   */
  if (!eventId) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Razorpay webhook event ID is missing.",
      },
      {
        status: 400,
      }
    );
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        // Serialize processing for this Razorpay event ID.
        await tx.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtext(${eventId})
          )
        `;

        // Recheck event status AFTER acquiring the lock.
        const existingEvent =
          await tx.billingWebhookEvent.findUnique({
            where: {
              eventId,
            },
          });

        // Another request may have processed this event
        // while this request was waiting for the lock.
        if (
          existingEvent?.status ===
          "PROCESSED"
        ) {
          return NextResponse.json(
            {
              success: true,
              message:
                "Webhook already processed.",
            },
            {
              status: 200,
            }
          );
        }

        // Create event record if it does not exist.
        if (!existingEvent) {
          await tx.billingWebhookEvent.create({
            data: {
              provider: "RAZORPAY",
              eventId,
              eventType: event,
              status: "RECEIVED",
              payload: payloadJson,
            },
          });
        }

        try {
          // Process the webhook while the event lock
          // remains held by this transaction.
          await processRazorpayWebhook(
            event,
            payload
          );

          await tx.billingWebhookEvent.update({
            where: {
              eventId,
            },
            data: {
              status: "PROCESSED",
              processedAt: new Date(),
              errorMessage: null,
            },
          });

          return NextResponse.json(
            {
              success: true,
              message:
                "Razorpay webhook processed successfully.",
            },
            {
              status: 200,
            }
          );
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Unable to process Razorpay webhook.";

          console.error(
            "Razorpay webhook processing failed:",
            error
          );

          await tx.billingWebhookEvent.update({
            where: {
              eventId,
            },
            data: {
              status: "FAILED",
              errorMessage: message,
            },
          });

          // Return 500 so Razorpay can retry.
          return NextResponse.json(
            {
              success: false,
              message:
                "Razorpay webhook processing failed.",
            },
            {
              status: 500,
            }
          );
        }
      },
      {
        maxWait: 10000,
        timeout: 30000,
      }
    );
  } catch (error) {
    console.error(
      "Razorpay webhook lock/transaction failed:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        message:
          "Unable to process Razorpay webhook.",
      },
      {
        status: 500,
      }
    );
  }
}