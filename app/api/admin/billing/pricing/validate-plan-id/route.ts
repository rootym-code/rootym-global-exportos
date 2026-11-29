
import { NextRequest, NextResponse } from "next/server";

import prisma from "@/lib/prisma";
import { authenticateAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

const PLAN_CODES = ["ROOTYM_MONTHLY", "ROOTYM_ANNUAL"] as const;

type ValidationBody = {
  billingInterval?: unknown;
  razorpayPlanId?: unknown;
};

export async function POST(request: NextRequest) {
  const auth = await authenticateAdmin(request);

  if (!auth.authenticated || !auth.admin) {
    return NextResponse.json(
      {
        success: false,
        message: auth.error ?? "Authentication required.",
      },
      { status: auth.status ?? 401 },
    );
  }

  let body: ValidationBody;

  try {
    const parsedBody: unknown = await request.json();

    if (
      typeof parsedBody !== "object" ||
      parsedBody === null ||
      Array.isArray(parsedBody)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "A valid request object is required.",
        },
        { status: 400 },
      );
    }

    body = parsedBody as ValidationBody;
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "A valid JSON request body is required.",
      },
      { status: 400 },
    );
  }

  if (
    body.billingInterval !== "MONTHLY" &&
    body.billingInterval !== "ANNUAL"
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid billing interval.",
      },
      { status: 400 },
    );
  }

  if (typeof body.razorpayPlanId !== "string") {
    return NextResponse.json(
      {
        success: false,
        message: "Razorpay Plan ID must be a string.",
      },
      { status: 400 },
    );
  }

  const planId = body.razorpayPlanId.trim();

  if (!planId) {
    return NextResponse.json(
      {
        success: false,
        message: "Please enter a Razorpay Plan ID.",
      },
      { status: 400 },
    );
  }

  if (!/^plan_[A-Za-z0-9]+$/.test(planId)) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Plan ID must start with 'plan_' and contain only letters and numbers after it.",
      },
      { status: 400 },
    );
  }

  if (planId.length > 100) {
    return NextResponse.json(
      {
        success: false,
        message: "Plan ID is too long.",
      },
      { status: 400 },
    );
  }

  try {
    const plans = await prisma.plan.findMany({
      where: {
        code: {
          in: [...PLAN_CODES],
        },
      },
      select: {
        code: true,
        razorpayPlanId: true,
      },
    });

    const targetCode =
      body.billingInterval === "MONTHLY"
        ? "ROOTYM_MONTHLY"
        : "ROOTYM_ANNUAL";

    const targetPlan = plans.find((plan) => plan.code === targetCode);

    if (!targetPlan) {
      return NextResponse.json(
        {
          success: false,
          message: "The selected ROOTYM subscription plan was not found.",
        },
        { status: 404 },
      );
    }

    if (targetPlan.razorpayPlanId === planId) {
      return NextResponse.json(
        {
          success: false,
          message: "The new Plan ID is identical to the current Plan ID.",
        },
        { status: 400 },
      );
    }

    const duplicatePlan = plans.find(
      (plan) =>
        plan.code !== targetCode && plan.razorpayPlanId === planId,
    );

    if (duplicatePlan) {
      return NextResponse.json(
        {
          success: false,
          message: "This Plan ID is already assigned to another ROOTYM plan.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      success: true,
      valid: true,
      message: "Plan ID format and duplicate checks passed.",
      data: {
        billingInterval: body.billingInterval,
        razorpayPlanId: planId,
      },
    });
  } catch (error) {
    console.error(
      "POST /api/admin/billing/pricing/validate-plan-id",
      error,
    );

    return NextResponse.json(
      {
        success: false,
        message: "Unable to validate the Razorpay Plan ID.",
      },
      { status: 500 },
    );
  }
}
