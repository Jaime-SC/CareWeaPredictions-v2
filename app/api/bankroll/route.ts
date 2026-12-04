import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hasWriteAccess } from "@/app/_server/access";
import { errorMessage, jsonError } from "@/lib/api-response";
import { authorizeBearerSecret, requireMutationAuth, unauthorizedJson } from "@/lib/auth";
import {
  debitBankrollTotal,
  getOrCreateBankroll,
  patchBankrollSettings,
  recordBankrollMovement,
  refundBankrollTotal,
  type BankrollRow,
} from "@/lib/bankroll-db";

function jsonSettings(row: BankrollRow, extra?: Record<string, unknown>) {
  return NextResponse.json({
    success: true as const,
    settings: {
      totalBankroll: row.totalBankroll,
      currency: row.currency,
      minBookmakerStake: row.minBookmakerStake,
      maxRiskSingle: row.maxRiskSingle,
      maxRiskParlay: row.maxRiskParlay,
    },
    virgin: row.virgin,
    updatedAt: row.updatedAt,
    createdAt: row.createdAt,
    ...extra,
  });
}

/**
 * GET /api/bankroll — singleton settings (creates defaults if missing).
 */
export async function GET() {
  try {
    const row = await getOrCreateBankroll();
    return jsonSettings(row);
  } catch (error) {
    console.error("[api/bankroll GET]", error);
    return jsonError(
      errorMessage(error, "Error al leer la banca.")
    );
  }
}

// Trust boundary: whole CLP, at most 100M, and a reason. Only a correction may be negative.
const Movement = z
  .object({
    kind: z.enum(["DEPOSIT", "WITHDRAWAL", "CORRECTION"]),
    amountCLP: z.number().int().min(-100_000_000).max(100_000_000).refine((n) => n !== 0),
    reason: z.string().trim().min(3).max(200),
  })
  .refine((m) => m.kind === "CORRECTION" || m.amountCLP > 0, { path: ["amountCLP"] });

/**
 * PUT /api/bankroll — F8: register a manual movement (deposit, withdrawal, correction) with its reason.
 * Same write gate as the UI (the F3 passcode cookie), or the bearer secret for scripts.
 * Body: { kind, amountCLP, reason }. 409 when a withdrawal or correction would leave the bankroll below 0.
 */
export async function PUT(request: NextRequest) {
  if (!authorizeBearerSecret(request) && !(await hasWriteAccess())) return unauthorizedJson();

  try {
    const parsed = Movement.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return jsonError("Body inválido: kind, amountCLP (entero, ≠ 0) y reason (3–200).", 400);
    }
    const { kind, amountCLP, reason } = parsed.data;
    const result = await recordBankrollMovement(kind, amountCLP, reason);
    if (!result.ok) {
      return NextResponse.json(
        { success: false as const, error: "El bankroll no puede quedar bajo 0.", reason: result.reason },
        { status: 409 }
      );
    }
    return jsonSettings(result.settings);
  } catch (error) {
    console.error("[api/bankroll PUT]", error);
    return jsonError(
      errorMessage(error, "Error al registrar el movimiento.")
    );
  }
}

type PatchBody =
  | { op: "debit"; amount: number }
  | { op: "refund"; amount: number }
  | { op: "patch"; totalBankroll?: number; currency?: string; minBookmakerStake?: number; maxRiskSingle?: number; maxRiskParlay?: number };

/**
 * PATCH /api/bankroll — atomic debit / refund / settings patch.
 * F8: "set" and "adjust" are gone, and patch ignores totalBankroll: the balance moves only with bets and PUT movements.
 */
export async function PATCH(request: NextRequest) {
  const denied = requireMutationAuth(request);
  if (denied) return denied;

  try {
    const body = (await request.json().catch(() => null)) as PatchBody | null;
    if (!body || typeof body !== "object" || !("op" in body)) {
      return jsonError("Body inválido: se requiere op.", 400);
    }

    switch (body.op) {
      case "debit": {
        if (typeof body.amount !== "number") {
          return jsonError("Body inválido: amount.", 400);
        }
        const result = await debitBankrollTotal(body.amount);
        if (!result.ok) {
          return NextResponse.json(
            {
              success: false as const,
              error:
                result.reason === "insufficient"
                  ? "Banca insuficiente."
                  : "Monto inválido.",
              reason: result.reason,
              settings: {
                totalBankroll: result.settings.totalBankroll,
                currency: result.settings.currency,
                minBookmakerStake: result.settings.minBookmakerStake,
                maxRiskSingle: result.settings.maxRiskSingle,
                maxRiskParlay: result.settings.maxRiskParlay,
              },
            },
            { status: 409 }
          );
        }
        return jsonSettings(result.settings);
      }
      case "refund": {
        if (typeof body.amount !== "number") {
          return jsonError("Body inválido: amount.", 400);
        }
        return jsonSettings(await refundBankrollTotal(body.amount));
      }
      case "patch": {
        const { op: _op, totalBankroll: _total, ...patch } = body;
        return jsonSettings(await patchBankrollSettings(patch));
      }
      default:
        return jsonError("op desconocida.", 400);
    }
  } catch (error) {
    console.error("[api/bankroll PATCH]", error);
    return jsonError(
      errorMessage(error, "Error al actualizar la banca.")
    );
  }
}
