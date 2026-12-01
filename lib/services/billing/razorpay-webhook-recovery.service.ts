
import prisma from "@/lib/prisma";
import {
  processRazorpayWebhook,
} from "@/lib/services/billing/razorpay-webhook-processing.service";

const MAX_BATCH_SIZE = 25;

export interface RazorpayWebhookRecoveryResult {
  executionTime: Date;
  scannedCount: number;
  recoveredCount: number;
  failedCount: number;
}

export async function recoverFailedRazorpayWebhooks(
  batchSize: number = MAX_BATCH_SIZE
): Promise<RazorpayWebhookRecoveryResult> {
  const executionTime = new Date();

  const boundedBatchSize = Math.max(
    1,
    Math.min(batchSize, MAX_BATCH_SIZE)
  );

  const failedEvents =
    await prisma.billingWebhookEvent.findMany({
      where: {
        provider: "RAZORPAY",
        status: "FAILED",
      },
      orderBy: {
        updatedAt: "asc",
      },
      take: boundedBatchSize,
    });

  let recoveredCount = 0;
  let failedCount = 0;

  for (const webhookEvent of failedEvents) {
    try {
      const recovered =
        await prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw`
              SELECT pg_advisory_xact_lock(
                hashtext(${webhookEvent.eventId})
              )
            `;

            const currentEvent =
              await tx.billingWebhookEvent.findUnique({
                where: {
                  eventId: webhookEvent.eventId,
                },
              });

            if (
              !currentEvent ||
              currentEvent.status !== "FAILED"
            ) {
              return false;
            }

            await processRazorpayWebhook(
              currentEvent.eventType,
              currentEvent.payload as never
            );

            await tx.billingWebhookEvent.update({
              where: {
                eventId: currentEvent.eventId,
              },
              data: {
                status: "PROCESSED",
                processedAt: new Date(),
                errorMessage: null,
              },
            });

            return true;
          },
          {
            maxWait: 10000,
            timeout: 30000,
          }
        );

      if (recovered) {
        recoveredCount++;
      }
    } catch (error) {
      failedCount++;

      const message =
        error instanceof Error
          ? error.message
          : "Webhook recovery failed.";

      console.error(
        "Razorpay webhook recovery failed:",
        {
          eventId: webhookEvent.eventId,
          error: message,
        }
      );

      try {
        await prisma.billingWebhookEvent.updateMany({
          where: {
            eventId: webhookEvent.eventId,
            status: "FAILED",
          },
          data: {
            errorMessage: message,
          },
        });
      } catch (recordError) {
        console.error(
          "Failed to record Razorpay webhook recovery error:",
          {
            eventId: webhookEvent.eventId,
            error:
              recordError instanceof Error
                ? recordError.message
                : "Error recording recovery failure.",
          }
        );
      }
    }
  }

  return {
    executionTime,
    scannedCount: failedEvents.length,
    recoveredCount,
    failedCount,
  };
}
