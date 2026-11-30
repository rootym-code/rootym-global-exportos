
import { NextRequest, NextResponse } from "next/server";

import prisma from "@/lib/prisma";
import { authenticateAdmin } from "@/lib/auth";
import { BillingInterval, PlanType } from "@/lib/generated/prisma";

export const dynamic = "force-dynamic";

const PLAN_CODES = {
  MONTHLY: "ROOTYM_MONTHLY",
  ANNUAL: "ROOTYM_ANNUAL",
} as const;

const MAX_PRICE = 100_000_000;

type PricingUpdateBody = {
  monthlyAmount?: unknown;
  annualAmount?: unknown;
};

function validatePrice(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_PRICE
  );
}

function formatPlan(plan: {
  code: string;
  name: string;
  amount: number;
  currency: string;
  billingInterval: BillingInterval;
  razorpayPlanId: string | null;
}) {
  return {
    code: plan.code,
    name: plan.name,
    amount: plan.amount,
    currency: plan.currency,
    billingInterval: plan.billingInterval,
    razorpayPlanId: plan.razorpayPlanId,
  };
}

export async function GET(request: NextRequest) {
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

  try {
    const [monthlyPlan, annualPlan, history, planIdHistory] = await Promise.all([
      prisma.plan.findUnique({
        where: { code: PLAN_CODES.MONTHLY },
      }),
      prisma.plan.findUnique({
        where: { code: PLAN_CODES.ANNUAL },
      }),
      prisma.subscriptionPricingAudit.findMany({
        where: {
          planCode: {
            in: [PLAN_CODES.MONTHLY, PLAN_CODES.ANNUAL],
          },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.subscriptionPlanIdAudit.findMany({
        where: {
          planCode: {
            in: [PLAN_CODES.MONTHLY, PLAN_CODES.ANNUAL],
          },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    if (!monthlyPlan || !annualPlan) {
      return NextResponse.json(
        {
          success: false,
          message: "ROOTYM subscription pricing plans are not configured.",
        },
        { status: 500 },
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          monthly: formatPlan(monthlyPlan),
          annual: formatPlan(annualPlan),
          history,
          planIdHistory,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("GET /api/admin/billing/pricing", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to load subscription pricing.",
      },
      { status: 500 },
    );
  }
}

export async function PUT(request: NextRequest) {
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

  const admin = auth.admin;
  let body: PricingUpdateBody;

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
          message: "Request body must be a valid pricing object.",
        },
        { status: 400 },
      );
    }

    body = parsedBody as PricingUpdateBody;
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "A valid JSON request body is required.",
      },
      { status: 400 },
    );
  }

  const hasMonthly = body.monthlyAmount !== undefined;
  const hasAnnual = body.annualAmount !== undefined;

  if (!hasMonthly && !hasAnnual) {
    return NextResponse.json(
      {
        success: false,
        message: "At least one pricing value must be provided.",
      },
      { status: 400 },
    );
  }

  if (hasMonthly && !validatePrice(body.monthlyAmount)) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Monthly price must be a positive whole number within the permitted limit.",
      },
      { status: 400 },
    );
  }

  if (hasAnnual && !validatePrice(body.annualAmount)) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Annual price must be a positive whole number within the permitted limit.",
      },
      { status: 400 },
    );
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const changes = [];

      const targets = [
        {
          code: PLAN_CODES.MONTHLY,
          interval: BillingInterval.MONTHLY,
          amount: body.monthlyAmount,
          submitted: hasMonthly,
        },
        {
          code: PLAN_CODES.ANNUAL,
          interval: BillingInterval.ANNUAL,
          amount: body.annualAmount,
          submitted: hasAnnual,
        },
      ];

      for (const target of targets) {
        if (!target.submitted) continue;

        const plan = await tx.plan.findUnique({
          where: { code: target.code },
        });

        if (
          !plan ||
          plan.type !== PlanType.PAID ||
          !plan.isActive ||
          plan.billingInterval !== target.interval ||
          plan.currency !== "INR"
        ) {
          throw new Error(
            `The ${target.interval.toLowerCase()} ROOTYM plan is missing or incorrectly configured.`,
          );
        }

        const newAmount = target.amount as number;

        if (plan.amount === newAmount) {
          continue;
        }

        await tx.plan.update({
          where: { id: plan.id },
          data: {
            amount: newAmount,
          },
        });

        await tx.subscriptionPricingAudit.create({
          data: {
            planCode: plan.code,
            billingInterval: plan.billingInterval,
            oldAmount: plan.amount,
            newAmount,
            currency: plan.currency,
            changedByAdminId: admin.adminId,
            changedByName: admin.name,
            changedByEmail: admin.email,
          },
        });

        changes.push({
          planCode: plan.code,
          billingInterval: plan.billingInterval,
          oldAmount: plan.amount,
          newAmount,
          currency: plan.currency,
        });
      }

      const [monthlyPlan, annualPlan] = await Promise.all([
        tx.plan.findUnique({
          where: { code: PLAN_CODES.MONTHLY },
        }),
        tx.plan.findUnique({
          where: { code: PLAN_CODES.ANNUAL },
        }),
      ]);

      if (!monthlyPlan || !annualPlan) {
        throw new Error("Unable to reload ROOTYM subscription pricing.");
      }

      return {
        monthly: formatPlan(monthlyPlan),
        annual: formatPlan(annualPlan),
        changes,
      };
    });

    return NextResponse.json({
      success: true,
      message:
        result.changes.length > 0
          ? "Subscription pricing updated successfully."
          : "No pricing changes were necessary.",
      data: result,
    });
  } catch (error) {
    console.error("PUT /api/admin/billing/pricing", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to update subscription pricing.",
      },
      { status: 500 },
    );
  }
}
