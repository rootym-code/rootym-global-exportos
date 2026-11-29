
import { NextRequest, NextResponse } from "next/server";

import prisma from "@/lib/prisma";
import { authenticateAdmin } from "@/lib/auth";
import { BillingInterval, PlanType } from "@/lib/generated/prisma";

export const dynamic = "force-dynamic";

const PLAN_CODES = {
  MONTHLY: "ROOTYM_MONTHLY",
  ANNUAL: "ROOTYM_ANNUAL",
} as const;

type ReplacePlanIdBody = {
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

  let body: ReplacePlanIdBody;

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

    body = parsedBody as ReplacePlanIdBody;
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

  const newPlanId = body.razorpayPlanId.trim();

  if (!newPlanId) {
    return NextResponse.json(
      {
        success: false,
        message: "Please enter a Razorpay Plan ID.",
      },
      { status: 400 },
    );
  }

  if (!/^plan_[A-Za-z0-9]+$/.test(newPlanId)) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Plan ID must start with 'plan_' and contain only letters and numbers after it.",
      },
      { status: 400 },
    );
  }

  if (newPlanId.length > 100) {
    return NextResponse.json(
      {
        success: false,
        message: "Plan ID is too long.",
      },
      { status: 400 },
    );
  }

  const planCode =
    body.billingInterval === "MONTHLY"
      ? PLAN_CODES.MONTHLY
      : PLAN_CODES.ANNUAL;

  const billingInterval =
    body.billingInterval === "MONTHLY"
      ? BillingInterval.MONTHLY
      : BillingInterval.ANNUAL;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const plan = await tx.plan.findUnique({
        where: { code: planCode },
      });

      if (
        !plan ||
        plan.type !== PlanType.PAID ||
        !plan.isActive ||
        plan.billingInterval !== billingInterval ||
        plan.currency !== "INR"
      ) {
        throw new Error("PLAN_CONFIGURATION_INVALID");
      }

      if (plan.razorpayPlanId === newPlanId) {
        throw new Error("PLAN_ID_UNCHANGED");
      }

      const existingPlan = await tx.plan.findFirst({
        where: {
          razorpayPlanId: newPlanId,
        },
        select: {
          code: true,
        },
      });

      if (existingPlan) {
        throw new Error("PLAN_ID_ALREADY_ASSIGNED");
      }

      const oldPlanId = plan.razorpayPlanId;

      const updatedPlan = await tx.plan.update({
        where: { id: plan.id },
        data: {
          razorpayPlanId: newPlanId,
        },
      });

      await tx.subscriptionPlanIdAudit.create({
        data: {
          planCode: plan.code,
          billingInterval: plan.billingInterval,
          oldRazorpayPlanId: oldPlanId,
          newRazorpayPlanId: newPlanId,
          changedByAdminId: auth.admin?.adminId ?? null,
          changedByName: auth.admin?.name ?? "Unknown Admin",
          changedByEmail: auth.admin?.email ?? "unknown",
        },
      });
      return {
        planCode: updatedPlan.code,
        billingInterval: updatedPlan.billingInterval,
        oldPlanId,
        newPlanId: updatedPlan.razorpayPlanId,
      };
    });

    return NextResponse.json({
      success: true,
      message: "Razorpay Plan ID replaced successfully.",
      data: result,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "PLAN_CONFIGURATION_INVALID") {
        return NextResponse.json(
          {
            success: false,
            message: "The selected ROOTYM plan is missing or incorrectly configured.",
          },
          { status: 500 },
        );
      }

      if (error.message === "PLAN_ID_UNCHANGED") {
        return NextResponse.json(
          {
            success: false,
            message: "The new Plan ID is identical to the current Plan ID.",
          },
          { status: 400 },
        );
      }

      if (error.message === "PLAN_ID_ALREADY_ASSIGNED") {
        return NextResponse.json(
          {
            success: false,
            message: "This Plan ID is already assigned to another plan.",
          },
          { status: 409 },
        );
      }
    }

    console.error(
      "POST /api/admin/billing/pricing/replace-plan-id",
      error,
    );

    return NextResponse.json(
      {
        success: false,
        message: "Unable to replace the Razorpay Plan ID.",
      },
      { status: 500 },
    );
  }
}
