
import { NextRequest, NextResponse } from "next/server";
import {
  recoverFailedRazorpayWebhooks,
} from "@/lib/services/billing/razorpay-webhook-recovery.service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    console.error("CRON_SECRET is not configured.");

    return NextResponse.json(
      { error: "Server configuration error." },
      { status: 500 }
    );
  }

  const authorizationHeader =
    request.headers.get("authorization");

  if (authorizationHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  try {
    const result =
      await recoverFailedRazorpayWebhooks();

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error(
      "Razorpay webhook recovery cron failed:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error: "Webhook recovery execution failed.",
      },
      { status: 500 }
    );
  }
}
