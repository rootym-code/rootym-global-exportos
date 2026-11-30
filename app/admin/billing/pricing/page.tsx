"use client";

import { useEffect, useState } from "react";

type BillingInterval = "MONTHLY" | "ANNUAL";

interface PricingPlan {
  code: string;
  name: string;
  amount: number;
  currency: string;
  billingInterval: BillingInterval;
  razorpayPlanId: string | null;
}

interface PricingAudit {
  id: string;
  planCode: string;
  billingInterval: BillingInterval;
  oldAmount: number;
  newAmount: number;
  currency: string;
  changedByAdminId: string | null;
  changedByName: string;
  changedByEmail: string;
  createdAt: string;
}
interface PlanIdAudit {
  id: string;
  planCode: string;
  billingInterval: BillingInterval;
  oldRazorpayPlanId: string | null;
  newRazorpayPlanId: string;
  changedByName: string;
  changedByEmail: string;
  createdAt: string;
}
interface PricingData {
  monthly: PricingPlan;
  annual: PricingPlan;
  history: PricingAudit[];
  planIdHistory: PlanIdAudit[];
}

function formatCurrency(amount: number, currency = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(date: string) {
  return new Date(date).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function SubscriptionPricingPage() {
  const [pricing, setPricing] = useState<PricingData | null>(null);
  const [monthlyAmount, setMonthlyAmount] = useState("");
  const [annualAmount, setAnnualAmount] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [planIdModal, setPlanIdModal] = useState<BillingInterval | null>(null);
  const [planIdValidating, setPlanIdValidating] = useState(false);
  const [newPlanId, setNewPlanId] = useState("");
  const [planIdModalError, setPlanIdModalError] = useState<string | null>(null);
  const [planIdModalMessage, setPlanIdModalMessage] = useState<string | null>(null);
  const [planIdSaving, setPlanIdSaving] = useState(false);
const [planIdValidated, setPlanIdValidated] = useState(false);
  async function loadPricing() {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/admin/billing/pricing", {
        method: "GET",
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load pricing.");
      }

      const data: PricingData = result.data;

      setPricing(data);
      setMonthlyAmount(String(data.monthly.amount));
      setAnnualAmount(String(data.annual.amount));
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load pricing.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPricing();
  }, []);

  function hasChanges() {
    if (!pricing) return false;

    return (
      Number(monthlyAmount) !== pricing.monthly.amount ||
      Number(annualAmount) !== pricing.annual.amount
    );
  }

  function validatePrices() {
    const monthly = Number(monthlyAmount);
    const annual = Number(annualAmount);

    if (
      !Number.isInteger(monthly) ||
      monthly <= 0 ||
      monthly > 100_000_000
    ) {
      setError("Enter a valid monthly price in whole rupees.");
      return false;
    }

    if (
      !Number.isInteger(annual) ||
      annual <= 0 ||
      annual > 100_000_000
    ) {
      setError("Enter a valid annual price in whole rupees.");
      return false;
    }

    return true;
  }

  async function savePricing() {
    if (!pricing || !hasChanges()) return;
    if (!validatePrices()) return;

    const confirmed = window.confirm(
      `Confirm subscription pricing change?\n\nMonthly: ${formatCurrency(pricing.monthly.amount)} → ${formatCurrency(Number(monthlyAmount))}\nAnnual: ${formatCurrency(pricing.annual.amount)} → ${formatCurrency(Number(annualAmount))}\n\nThis will affect new subscriptions. Existing subscriptions will remain unchanged.`,
    );

    if (!confirmed) return;

    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const response = await fetch("/api/admin/billing/pricing", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          monthlyAmount: Number(monthlyAmount),
          annualAmount: Number(annualAmount),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to save pricing.");
      }

      setMessage(result.message || "Pricing updated successfully.");
      await loadPricing();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save pricing.",
      );
    } finally {
      setSaving(false);
    }
  }
  function validateNewPlanId(value: string) {
    const trimmed = value.trim();
  
    if (!trimmed) {
      return "Please enter a Razorpay Plan ID.";
    }
  
    if (!/^plan_[A-Za-z0-9]+$/.test(trimmed)) {
      return "Plan ID must start with 'plan_' and contain only letters and numbers after it.";
    }
  
    if (trimmed.length > 100) {
      return "Plan ID is too long.";
    }
  
    const currentPlanId =
      planIdModal === "MONTHLY"
        ? pricing?.monthly.razorpayPlanId
        : pricing?.annual.razorpayPlanId;
  
    if (trimmed === currentPlanId) {
      return "The new Plan ID is identical to the current Plan ID.";
    }
  
    return null;
  }
  async function saveNewPlanId() {
    if (!planIdModal || !planIdValidated || planIdSaving) return;
  
    const trimmedPlanId = newPlanId.trim();
    const interval = planIdModal;
  
    const currentPlanId =
      interval === "MONTHLY"
        ? pricing?.monthly.razorpayPlanId
        : pricing?.annual.razorpayPlanId;
  
    const confirmed = window.confirm(
      `Confirm Razorpay Plan ID replacement?\n\nBilling: ${
        interval === "MONTHLY" ? "Monthly" : "Annual"
      }\n\nOld ID: ${currentPlanId || "Not configured"}\nNew ID: ${trimmedPlanId}\n\nThis will affect new subscriptions using this plan. Existing subscriptions will remain unchanged.`
    );
  
    if (!confirmed) return;
  
    try {
      setPlanIdSaving(true);
      setPlanIdModalError(null);
      setPlanIdModalMessage(null);
  
      const response = await fetch(
        "/api/admin/billing/pricing/replace-plan-id",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            billingInterval: interval,
            razorpayPlanId: trimmedPlanId,
          }),
        }
      );
  
      const result = await response.json();
  
      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to replace Razorpay Plan ID."
        );
      }
  
      setPlanIdModalMessage(
        result.message || "Razorpay Plan ID replaced successfully."
      );
  
      await loadPricing();
  
      setPlanIdModal(null);
      setNewPlanId("");
      setPlanIdValidated(false);
      setPlanIdModalError(null);
      setPlanIdModalMessage(null);
    } catch (saveError) {
      setPlanIdModalError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save Razorpay Plan ID."
      );
    } finally {
      setPlanIdSaving(false);
    }
  }
  function resetChanges() {
    if (!pricing) return;
    setMonthlyAmount(String(pricing.monthly.amount));
    setAnnualAmount(String(pricing.annual.amount));
    setError(null);
    setMessage(null);
  }

  if (loading) {
    return (
      <div className="p-6 text-sm text-gray-500">
        Loading subscription pricing...
      </div>
    );
  }

  if (!pricing) {
    return (
      <div className="p-6">
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || "Unable to load pricing information."}
        </div>
        <button
          onClick={() => void loadPricing()}
          className="mt-4 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Subscription Pricing
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Manage ROOTYM SaaS monthly and annual subscription prices.
          </p>
        </div>

        <button
          onClick={() => void loadPricing()}
          disabled={loading || saving}
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {/* Information notice */}
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
        <p className="text-sm font-semibold text-blue-900">
          Pricing changes apply to new subscriptions only
        </p>
        <p className="mt-1 text-sm text-blue-800">
          Existing customers retain their subscription terms, original price
          snapshots, and provider subscriptions. Changing prices here does not
          change existing Razorpay subscriptions.
        </p>
      </div>

      {/* Feedback */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          {message}
        </div>
      )}

      {/* Pricing cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Monthly */}
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm md:p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                Monthly Plan
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Billed monthly
              </p>
            </div>
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
              MONTHLY
            </span>
          </div>

          <div className="mt-5">
            <label
              htmlFor="monthlyPrice"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Price (INR)
            </label>

            <div className="flex overflow-hidden rounded-xl border border-gray-300 focus-within:border-green-600 focus-within:ring-2 focus-within:ring-green-100">
              <span className="flex items-center border-r border-gray-200 bg-gray-50 px-4 text-gray-500">
                ₹
              </span>
              <input
                id="monthlyPrice"
                type="number"
                min="1"
                step="1"
                value={monthlyAmount}
                onChange={(e) => {
                  setMonthlyAmount(e.target.value);
                  setError(null);
                  setMessage(null);
                }}
                className="w-full px-4 py-3 text-lg font-semibold text-gray-900 outline-none"
              />
            </div>

            <p className="mt-2 text-sm text-gray-500">
              Current price: {formatCurrency(pricing.monthly.amount)}
            </p>
          </div>

{/* Razorpay Plan ID Section */}
<div className="mt-6 border-t border-gray-200 pt-5">
  <div className="mb-2 text-sm font-medium text-gray-700">
    Razorpay Plan ID
  </div>

  <div className="flex items-center gap-2">
    <div className="min-w-0 flex-1 rounded-md border border-gray-300 bg-gray-50 px-3 py-2">
    <p className="truncate text-sm text-gray-600">
  {pricing.monthly.razorpayPlanId ?? "Not configured"}
</p>
    </div>

    <button
      type="button"
      disabled
      title="Plan ID not available"
      className="rounded-md border border-gray-300 p-2 text-gray-400 cursor-not-allowed"
    >
      {/* Copy icon */}
    </button>
  </div>

  <button
  type="button"
  onClick={() => {
    setPlanIdModal("MONTHLY");
    setNewPlanId("");
    setPlanIdModalError(null);
    setPlanIdModalMessage(null);
    setPlanIdValidated(false);
    setPlanIdSaving(false);
  }}
  className="mt-3 inline-flex items-center rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
>
  Replace Plan ID
</button>
</div>

        </div>

        {/* Annual */}
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm md:p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                Annual Plan
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Billed annually
              </p>
            </div>
            <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
              ANNUAL
            </span>
          </div>

          <div className="mt-5">
            <label
              htmlFor="annualPrice"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Price (INR)
            </label>

            <div className="flex overflow-hidden rounded-xl border border-gray-300 focus-within:border-green-600 focus-within:ring-2 focus-within:ring-green-100">
              <span className="flex items-center border-r border-gray-200 bg-gray-50 px-4 text-gray-500">
                ₹
              </span>
              <input
                id="annualPrice"
                type="number"
                min="1"
                step="1"
                value={annualAmount}
                onChange={(e) => {
                  setAnnualAmount(e.target.value);
                  setError(null);
                  setMessage(null);
                }}
                className="w-full px-4 py-3 text-lg font-semibold text-gray-900 outline-none"
              />
            </div>

            <p className="mt-2 text-sm text-gray-500">
              Current price: {formatCurrency(pricing.annual.amount)}
            </p>
          </div>
        {/* Razorpay Plan ID Section */}
<div className="mt-6 border-t border-gray-200 pt-5">
  <div className="mb-2 text-sm font-medium text-gray-700">
    Razorpay Plan ID
  </div>

  <div className="flex items-center gap-2">
    <div className="min-w-0 flex-1 rounded-md border border-gray-300 bg-gray-50 px-3 py-2">
    <p className="truncate text-sm text-gray-600">
  {pricing.annual.razorpayPlanId ?? "Not configured"}
</p>
    </div>

    <button
      type="button"
      disabled
      title="Plan ID not available"
      className="rounded-md border border-gray-300 p-2 text-gray-400 cursor-not-allowed"
    >
      {/* Copy icon */}
    </button>
  </div>

  <button
  type="button"
  onClick={() => {
    setPlanIdModal("ANNUAL");
    setNewPlanId("");
    setPlanIdModalError(null);
    setPlanIdModalMessage(null);
    setPlanIdValidated(false);
    setPlanIdSaving(false);
  }}
  className="mt-3 inline-flex items-center rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
>
  Replace Plan ID
</button>
</div>
        </div>
      </div>

      {/* Save controls */}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          onClick={resetChanges}
          disabled={!hasChanges() || saving}
          className="rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Reset
        </button>

        <button
          onClick={() => void savePricing()}
          disabled={!hasChanges() || saving}
          className="rounded-lg bg-green-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? "Saving..." : "Save Pricing"}
        </button>
      </div>

      {/* Audit history */}
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 p-5">
          <h2 className="text-lg font-semibold text-gray-900">
            Pricing Change History
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Recent administrative price changes.
          </p>
        </div>

        {pricing.history.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">
            No pricing changes have been recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    Date
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    Plan
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    Previous Price
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    New Price
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    Admin
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-200">
                {pricing.history.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                      {formatDate(item.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-900">
                      {item.billingInterval === "MONTHLY" ? "Monthly" : "Annual"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                      {formatCurrency(item.oldAmount, item.currency)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-gray-900">
                      {formatCurrency(item.newAmount, item.currency)}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      <div>{item.changedByName}</div>
                      <div className="text-xs text-gray-400">
                        {item.changedByEmail}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
            {/* Razorpay Plan ID Change History */}
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 p-5">
          <h2 className="text-lg font-semibold text-gray-900">
            Razorpay Plan ID Change History
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Historical records of Razorpay subscription Plan ID replacements.
          </p>
        </div>

        {!pricing.planIdHistory || pricing.planIdHistory.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">
            No Razorpay Plan ID changes have been recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    Date & Time
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    Plan
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    Previous Plan ID
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    New Plan ID
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">
                    Admin
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-200">
                {pricing.planIdHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                      {formatDate(item.createdAt)}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 font-medium text-gray-900">
                      {item.billingInterval === "MONTHLY" ? "Monthly" : "Annual"}
                    </td>

                    <td className="px-4 py-3 text-gray-600">
                      <span className="break-all font-mono text-xs">
                        {item.oldRazorpayPlanId ?? "—"}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-gray-600">
                      <span className="break-all font-mono text-xs">
                        {item.newRazorpayPlanId}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-gray-600">
                      <div>{item.changedByName || "Unknown Admin"}</div>
                      <div className="break-all text-xs text-gray-400">
                        {item.changedByEmail}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
            {/* Replace Razorpay Plan ID Modal - UI only */}
            {planIdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-xl font-semibold text-gray-900">
              Replace Razorpay Plan ID
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              {planIdModal === "MONTHLY" ? "Monthly Plan" : "Annual Plan"}
            </p>

            <div className="mt-5">
              <label className="mb-2 block text-sm font-medium text-gray-700">
                Current Plan ID
              </label>

              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600 break-all">
                {planIdModal === "MONTHLY"
                  ? pricing.monthly.razorpayPlanId || "Not configured"
                  : pricing.annual.razorpayPlanId || "Not configured"}
              </div>
            </div>

            <div className="mt-4">
              <label
                htmlFor="newRazorpayPlanId"
                className="mb-2 block text-sm font-medium text-gray-700"
              >
                New Razorpay Plan ID
              </label>

              <input
                id="newRazorpayPlanId"
                type="text"
                value={newPlanId}
                onChange={(e) => {
                  setNewPlanId(e.target.value);
                  setPlanIdModalError(null);
                  setPlanIdModalMessage(null);
                  setPlanIdValidated(false);
                }}
                placeholder="plan_XXXXXXXXXXXX"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 outline-none focus:border-green-600 focus:ring-2 focus:ring-green-100"
              />
            </div>

            {planIdModalError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {planIdModalError}
              </div>
            )}

            {planIdModalMessage && (
              <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                {planIdModalMessage}
              </div>
            )}

            <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              This is a validation preview only. The Plan ID will not be saved or
              changed at this stage.
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setPlanIdModal(null);
                  setNewPlanId("");
                  setPlanIdModalError(null);
                  setPlanIdModalMessage(null);
                }}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={planIdValidating}
                onClick={async () => {
                  if (!planIdModal) return;
                
                  setPlanIdModalError(null);
                  setPlanIdModalMessage(null);
                  setPlanIdValidating(true);
                
                  try {
                    const response = await fetch(
                      "/api/admin/billing/pricing/validate-plan-id",
                      {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                        },
                        body: JSON.stringify({
                          billingInterval: planIdModal,
                          razorpayPlanId: newPlanId,
                        }),
                      },
                    );
                
                    const result = await response.json();
                
                    if (!response.ok || !result.success) {
                      setPlanIdModalError(
                        result.message || "Plan ID validation failed.",
                      );
                      return;
                    }
                
                    setPlanIdModalMessage(result.message);
                    setPlanIdValidated(true);
                  } catch {
                    setPlanIdModalError(
                      "Unable to connect to the validation service. Please try again.",
                    );
                  } finally {
                    setPlanIdValidating(false);
                  }
                }}
                className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800"
              >
                {planIdValidating ? "Validating..." : "Validate ID"}
              </button>
              <button
  type="button"
  onClick={() => void saveNewPlanId()}
  disabled={!planIdValidated || planIdSaving || planIdValidating}
  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
>
  {planIdSaving ? "Replacing..." : "Replace Plan ID"}
</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}