/**
 * @drivenx/db — Prisma client and generated types.
 *
 * The exported client is wrapped in the audit extension (P0-09), so every mutation
 * writes an audit row automatically. Application code should never construct its own
 * PrismaClient: one built directly would bypass auditing entirely.
 *
 * The client is a module-level singleton. Next.js dev-mode hot reload re-evaluates
 * modules on every change, and a fresh PrismaClient per reload exhausts the Postgres
 * connection pool within minutes, so in non-production we stash it on globalThis.
 */

import { createAuditExtension } from "./audit/extension";
import { PrismaClient } from "../generated/client";

function createClient() {
  // Query logging is opt-in even in development: genuinely useful when tuning a
  // report, unreadable noise everywhere else (seeds, migrations, test runs).
  const logQueries = process.env.PRISMA_LOG_QUERIES === "true";

  const base = new PrismaClient({
    log: logQueries ? ["query", "warn", "error"] : ["warn", "error"],
  });

  // The extension reads and writes through `base`, so audit reads and the audit
  // insert itself are never re-intercepted.
  return base.$extends(createAuditExtension(base));
}

export type DrivenxPrismaClient = ReturnType<typeof createClient>;

const globalForPrisma = globalThis as unknown as {
  drivenxPrisma?: DrivenxPrismaClient;
};

export const prisma: DrivenxPrismaClient = globalForPrisma.drivenxPrisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.drivenxPrisma = prisma;
}

export * from "../generated/client";
export { nextCustomerCode, nextSupplierCode, nextVehicleCode } from "./parties/codes";
export {
  changeVehicleStatus,
  ConcurrentVehicleChangeError,
  createVehicle,
  MileageRejectedError,
  recordMileage,
  VehicleNotFoundError,
  VehicleStatusManagedByContractError,
  type NewVehicle,
} from "./fleet";
export { customerIdentityGaps } from "./identity";
export {
  activateContract,
  ContractRuleError,
  createContract,
  issueDueInstallments,
  nextInvoiceNumber,
  recordPayment,
  refreshOverdue,
  waiveInstallment,
  type ContractRuleCode,
  type NewContract,
  type NewPayment,
} from "./contracts";
export {
  raiseDueSupplierInvoices,
  recordSupplierPayment,
  refreshSupplierOverdue,
  setSupplierReference,
  SupplierInvoiceRuleError,
  type NewSupplierPayment,
  type SupplierInvoiceRuleCode,
} from "./supplier-invoices";
export {
  contractCounts,
  expiringDocuments,
  fleetCounts,
  monthResult,
  overdueInstallments,
  payables,
  receivables,
  type FleetCounts,
  type MonthResult,
  type OverdueItem,
  type Payables,
  type Receivables,
} from "./kpis";
export {
  categoryTotals,
  periodMonth,
  profitReport,
  REPORT_DIMENSIONS,
  vehicleLifetime,
  type CategoryTotal,
  type ProfitFigures,
  type ProfitReport,
  type ProfitRow,
  type ReportDimension,
  type ReportFilters,
  type VehicleLifetime,
} from "./reports";
export {
  customerStatement,
  supplierStatement,
  type Statement,
  type StatementLine,
  type StatementLineKind,
} from "./statements";
export {
  changeLeadStatus,
  convertLead,
  createLead,
  leadScope,
  LeadRuleError,
  saveQuote,
  updateLead,
  type LeadFields,
  type LeadRuleCode,
  type NewQuote,
} from "./leads";
export { leadFunnel, type FunnelCounts, type FunnelReport } from "./funnel";
export {
  cancelPolicy,
  createPolicy,
  currentPolicy,
  InsuranceRuleError,
  policiesDueForRenewal,
  policyState,
  type InsuranceRuleCode,
  type NewPolicy,
  type PolicyState,
} from "./insurance";
export {
  addSettlementLine,
  openSettlement,
  removeSettlementLine,
  settlementTotals,
  settleSettlement,
  SettlementRuleError,
  terminateContract,
  type NewSettlementLine,
  type SettlementRuleCode,
  type SettlementTotals,
  type TerminationOptions,
} from "./settlements";
export {
  MaintenanceRuleError,
  recordMaintenance,
  serviceStatus,
  vehiclesDueForService,
  type MaintenanceRuleCode,
  type NewMaintenance,
  type ServiceStatus,
} from "./maintenance";
export {
  addDamagePoint,
  discardHandover,
  excessMileageForContract,
  handoverById,
  handoversForContract,
  HandoverRuleError,
  recordHandover,
  removeDamagePoint,
  signHandover,
  updateHandover,
  type ContractExcessMileage,
  type HandoverRuleCode,
  type HandoverSignatures,
  type NewDamagePoint,
  type NewHandover,
} from "./handovers";
export {
  FineRuleError,
  finesForContract,
  finesForVehicle,
  outstandingFines,
  recordFine,
  recoverFine,
  setFinePayer,
  transitionFine,
  type FineRuleCode,
  type FineTransition,
  type NewFine,
} from "./fines";
export {
  accidentCosts,
  accidentsForVehicle,
  AccidentRuleError,
  lodgeClaim,
  recordAccident,
  recordRepair,
  transitionAccident,
  transitionClaim,
  type AccidentCost,
  type AccidentRuleCode,
  type ClaimMove,
  type NewAccident,
  type NewClaim,
  type RepairBill,
} from "./accidents";
export {
  expenseTotals,
  ExpenseRuleError,
  listExpenses,
  recordExpense,
  type ExpenseQuery,
  type ExpenseRuleCode,
  type NewExpense,
} from "./expenses";
export {
  ChequeRuleError,
  chequesComingUp,
  issueCheques,
  listCheques,
  postDueCheques,
  receiveCheques,
  settleCheque,
  type ChequeCost,
  type ChequeRuleCode,
  type NewIssuedCheque,
  type NewReceivedCheque,
} from "./cheques";
export {
  claimDeliveries,
  markDelivered,
  markFailed,
  markSkipped,
  undeliveredNotifications,
  type ClaimedDelivery,
  type DeliveryRecipient,
} from "./deliveries";
export { reconcile, type Violation } from "./reconcile";
export { fromDbDate, toDbDate } from "./dates";
export { postToLedger, type LedgerPosting } from "./ledger";
export { globalSearch, type SearchHit, type SearchKind, type SearchOptions } from "./search";
export {
  withAuditContext,
  withoutAudit,
  currentAuditActor,
  isAuditSuppressed,
  type AuditActor,
} from "./audit/context";
