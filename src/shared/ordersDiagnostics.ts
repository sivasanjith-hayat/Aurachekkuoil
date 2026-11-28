import type { Order } from './types.ts';

export const EXPECTED_ORDERS_SQL_COLUMNS = [
  'id',
  'order_number',
  'invoice_number',
  'customer_id',
  'uid',
  'customer_name',
  'customer_phone',
  'customer_email',
  'status',
  'payment_method',
  'payment_status',
  'subtotal_paise',
  'shipping_paise',
  'total_paise',
  'courier_name',
  'awb',
  'placed_at',
  'updated_at',
  'sort_order',
  'payload_json',
] as const;

export const EXPECTED_ORDER_ENTITY_FIELDS = [
  'id',
  'orderNumber',
  'invoiceNumber',
  'customerId',
  'customerName',
  'customerPhone',
  'address',
  'status',
  'totalPaise',
  'items',
  'events',
  'packingChecklist',
  'placedAt',
  'updatedAt',
] as const;

export interface SupabaseOrdersQueryLogEntry {
  id: string;
  table: 'orders' | 'order_items';
  operation: 'select' | 'insert' | 'delete' | 'count' | 'schema';
  query: string;
  durationMs: number;
  rowCount: number;
  ok: boolean;
  error: string | null;
  executedAt: string;
}

export interface OrdersSchemaComparison {
  expectedSqlColumns: string[];
  actualSqlColumns: string[];
  missingSqlColumns: string[];
  unexpectedSqlColumns: string[];
  expectedEntityFields: string[];
  missingEntityFieldsByOrder: Array<{
    orderId: string;
    orderNumber: string;
    missingFields: string[];
    hasSnakeCaseMismatch: boolean;
  }>;
}

export interface OrderRowAnomaly {
  orderId: string;
  orderNumber: string;
  severity: 'warning' | 'error';
  issue: string;
}

export interface OrdersDiagnosticFinding {
  code: string;
  severity: 'ok' | 'warning' | 'error';
  title: string;
  detail: string;
}

export interface OrdersRlsPolicySummary {
  policyName: string;
  cmd: string;
  roles: string[];
  qual: string;
}

export interface OrdersDiagnosticInput {
  databaseMode: string;
  supabaseConnected: boolean;
  supabaseLastError: string | null;
  actualSqlColumns: string[];
  rlsPolicies?: OrdersRlsPolicySummary[];
  rawSupabaseOrderRows: Array<Record<string, unknown>>;
  rawSupabaseOrderItemRows: Array<Record<string, unknown>>;
  apiOrders: Array<Partial<Order> | Record<string, unknown>>;
  queryLogs: SupabaseOrdersQueryLogEntry[];
  activeFilters: {
    statusTab: string;
    searchQuery: string;
    staffRole: string;
    visibleOrdersCount: number;
  };
}

export interface OrdersDiagnosticReport {
  checkedAt: string;
  status: 'healthy' | 'warning' | 'error';
  summary: string;
  counts: {
    supabaseOrdersTableRows: number;
    supabaseOrderItemsRows: number;
    apiOrdersReturned: number;
    uiVisibleOrders: number;
    ordersQueryLogsCount: number;
    failedOrdersQueries: number;
  };
  schemaComparison: OrdersSchemaComparison;
  rlsPolicies: OrdersRlsPolicySummary[];
  rowAnomalies: OrderRowAnomaly[];
  findings: OrdersDiagnosticFinding[];
  ordersQueryLogs: SupabaseOrdersQueryLogEntry[];
}

export function runAdminOrdersDiagnostic(input: OrdersDiagnosticInput): OrdersDiagnosticReport {
  const ordersQueryLogs = (input.queryLogs || []).filter(
    (entry) => entry.table === 'orders' || entry.table === 'order_items'
  );
  const failedLogs = ordersQueryLogs.filter((entry) => !entry.ok);

  const expectedSql = [...EXPECTED_ORDERS_SQL_COLUMNS];
  const actualSql = Array.from(new Set(input.actualSqlColumns || []));
  const missingSqlColumns = expectedSql.filter((col) => !actualSql.includes(col));
  const unexpectedSqlColumns = actualSql.filter((col) => !expectedSql.includes(col as (typeof EXPECTED_ORDERS_SQL_COLUMNS)[number]));

  const expectedEntityFields = [...EXPECTED_ORDER_ENTITY_FIELDS];
  const missingEntityFieldsByOrder: OrdersSchemaComparison['missingEntityFieldsByOrder'] = [];
  const rowAnomalies: OrderRowAnomaly[] = [];

  for (const rawRow of input.apiOrders || []) {
    const row = rawRow as Record<string, unknown>;
    const orderId = String(row.id || '(missing id)');
    const orderNumber = String(row.orderNumber || row.order_number || orderId);
    const missingFields = expectedEntityFields.filter((field) => row[field] === undefined || row[field] === null);
    const hasSnakeCaseMismatch = Boolean(
      ('order_number' in row && !('orderNumber' in row)) ||
      ('total_paise' in row && !('totalPaise' in row)) ||
      ('customer_name' in row && !('customerName' in row))
    );

    if (missingFields.length > 0 || hasSnakeCaseMismatch) {
      missingEntityFieldsByOrder.push({
        orderId,
        orderNumber,
        missingFields,
        hasSnakeCaseMismatch,
      });
    }

    const items = Array.isArray(row.items) ? row.items : [];
    const totalPaise = Number(row.totalPaise ?? 0);
    if (items.length === 0) {
      rowAnomalies.push({
        orderId,
        orderNumber,
        severity: 'warning',
        issue: 'Order has 0 linked rows in order_items (empty line items).',
      });
    }
    if (totalPaise <= 0) {
      rowAnomalies.push({
        orderId,
        orderNumber,
        severity: 'warning',
        issue: `Order totalPaise is ${totalPaise} (₹0).`,
      });
    }
    if (!row.address || typeof row.address !== 'object') {
      rowAnomalies.push({
        orderId,
        orderNumber,
        severity: 'error',
        issue: 'Order is missing a structured address object.',
      });
    }
  }

  const findings: OrdersDiagnosticFinding[] = [];

  if (!input.supabaseConnected) {
    findings.push({
      code: 'SUPABASE_NOT_CONNECTED',
      severity: 'error',
      title: 'Supabase client is not connected',
      detail: input.supabaseLastError
        ? `Running in ${input.databaseMode} fallback mode. Last Supabase error: ${input.supabaseLastError}`
        : `Running in ${input.databaseMode} fallback mode. Configure SUPABASE_DB_URL or SUPABASE_SERVICE_ROLE_KEY.`,
    });
  } else {
    findings.push({
      code: 'SUPABASE_CONNECTED',
      severity: 'ok',
      title: `Connected via ${input.databaseMode}`,
      detail: `Supabase returned ${input.rawSupabaseOrderRows.length} rows from public.orders and ${input.rawSupabaseOrderItemRows.length} rows from public.order_items.`,
    });
  }

  if (failedLogs.length > 0) {
    findings.push({
      code: 'ORDERS_QUERY_ERRORS',
      severity: 'error',
      title: `${failedLogs.length} Supabase query error(s) on orders table`,
      detail: failedLogs
        .slice(0, 3)
        .map((l) => `${l.table}.${l.operation}: ${l.error || 'Unknown error'}`)
        .join(' | '),
    });
  } else {
    findings.push({
      code: 'ORDERS_QUERY_LOGS_OK',
      severity: 'ok',
      title: `${ordersQueryLogs.length} Supabase orders query log(s) healthy`,
      detail:
        ordersQueryLogs.length > 0
          ? `Latest query (${ordersQueryLogs[0].table}.${ordersQueryLogs[0].operation}) returned ${ordersQueryLogs[0].rowCount} row(s) in ${ordersQueryLogs[0].durationMs}ms.`
          : 'No orders queries recorded yet in this process.',
    });
  }

  if (actualSql.length > 0 && missingSqlColumns.length > 0) {
    findings.push({
      code: 'SQL_SCHEMA_MISMATCH',
      severity: 'error',
      title: `Supabase public.orders table is missing ${missingSqlColumns.length} expected column(s)`,
      detail: `Missing columns: ${missingSqlColumns.join(', ')}. Re-run supabase/schema.sql to align the schema.`,
    });
  } else if (actualSql.length > 0) {
    findings.push({
      code: 'SQL_SCHEMA_MATCH',
      severity: 'ok',
      title: `Supabase public.orders SQL schema matches expected ${expectedSql.length} columns`,
      detail: `Verified all expected columns (${expectedSql.length}/${expectedSql.length}) on public.orders.`,
    });
  }

  const rlsPolicies = input.rlsPolicies || [];
  if (input.supabaseConnected && input.rlsPolicies !== undefined) {
    const hasAdminSelectPolicy = rlsPolicies.some(
      (p) =>
        (p.cmd === 'SELECT' || p.cmd === 'ALL') &&
        (p.policyName.toLowerCase().includes('admin') || p.roles.includes('service_role') || p.roles.includes('authenticated'))
    );
    if (hasAdminSelectPolicy) {
      findings.push({
        code: 'RLS_ADMIN_SELECT_OK',
        severity: 'ok',
        title: `Supabase RLS policies verified on public.orders (${rlsPolicies.length} active)`,
        detail: `Policies: ${rlsPolicies.map((p) => `${p.policyName} (${p.cmd})`).join(', ')}.`,
      });
    } else {
      findings.push({
        code: 'RLS_MISSING_ADMIN_SELECT_POLICY',
        severity: 'error',
        title: 'Missing Admin SELECT RLS policy on public.orders',
        detail: 'RLS is enabled on public.orders without an Admin SELECT policy, which causes empty queries in production.',
      });
    }
  }

  const snakeMismatchCount = missingEntityFieldsByOrder.filter((m) => m.hasSnakeCaseMismatch).length;
  if (snakeMismatchCount > 0) {
    findings.push({
      code: 'ENTITY_CASING_MISMATCH',
      severity: 'error',
      title: 'Raw snake_case Supabase columns returned without camelCase hydration',
      detail: `${snakeMismatchCount} order row(s) contain raw SQL keys (order_number/total_paise) instead of hydrated Order fields (orderNumber/totalPaise).`,
    });
  } else if (missingEntityFieldsByOrder.length > 0) {
    findings.push({
      code: 'ENTITY_FIELDS_MISSING',
      severity: 'warning',
      title: `${missingEntityFieldsByOrder.length} order(s) have incomplete entity fields`,
      detail: missingEntityFieldsByOrder
        .map((m) => `${m.orderNumber}: missing ${m.missingFields.join(', ')}`)
        .join(' | '),
    });
  }

  if (input.activeFilters.staffRole === 'Content editor') {
    findings.push({
      code: 'RBAC_ROLE_HIDES_ORDERS',
      severity: 'error',
      title: 'Current Admin role ("Content editor") has no Orders permission',
      detail: 'Switch the top Staff Role dropdown to Owner, Manager, or Packing to view orders.',
    });
  } else if (input.rawSupabaseOrderRows.length > 0 && input.apiOrders.length === 0) {
    findings.push({
      code: 'HYDRATION_DROPPED_ORDERS',
      severity: 'error',
      title: 'Supabase has orders rows, but the API returned 0 orders',
      detail: `Supabase public.orders has ${input.rawSupabaseOrderRows.length} row(s) while API returned 0. Check payload_json hydration or RBAC headers.`,
    });
  } else if (input.apiOrders.length > 0 && input.activeFilters.visibleOrdersCount === 0) {
    findings.push({
      code: 'UI_FILTER_HIDES_ORDERS',
      severity: 'warning',
      title: 'Orders exist in Supabase, but active UI filters hide them',
      detail: `API returned ${input.apiOrders.length} order(s), but statusTab="${input.activeFilters.statusTab}" and search="${input.activeFilters.searchQuery}" filtered visible rows to 0.`,
    });
  } else if (input.rawSupabaseOrderRows.length === 0) {
    findings.push({
      code: 'DATABASE_EMPTY',
      severity: 'warning',
      title: 'Supabase public.orders table currently has 0 rows',
      detail: 'Place a storefront checkout order or create a Manual Phone/WhatsApp order to populate orders.',
    });
  }

  if (rowAnomalies.length > 0) {
    findings.push({
      code: 'ORDER_DATA_ANOMALIES',
      severity: 'warning',
      title: `${rowAnomalies.length} order data anomaly(ies) detected`,
      detail: rowAnomalies.map((a) => `${a.orderNumber}: ${a.issue}`).join(' | '),
    });
  }

  const hasError = findings.some((f) => f.severity === 'error');
  const hasWarning = findings.some((f) => f.severity === 'warning');
  const status: OrdersDiagnosticReport['status'] = hasError ? 'error' : hasWarning ? 'warning' : 'healthy';

  const summary = hasError
    ? `Found blocking issue(s) affecting Admin orders (${findings.filter((f) => f.severity === 'error').map((f) => f.code).join(', ')}).`
    : hasWarning
      ? `Supabase orders connection & schema are valid (${input.rawSupabaseOrderRows.length} DB rows, ${input.activeFilters.visibleOrdersCount} shown), with ${findings.filter((f) => f.severity === 'warning').length} warning(s).`
      : `All checks passed: ${input.rawSupabaseOrderRows.length} Supabase orders match expected schema and ${input.activeFilters.visibleOrdersCount} are visible in Admin.`;

  return {
    checkedAt: new Date().toISOString(),
    status,
    summary,
    counts: {
      supabaseOrdersTableRows: input.rawSupabaseOrderRows.length,
      supabaseOrderItemsRows: input.rawSupabaseOrderItemRows.length,
      apiOrdersReturned: input.apiOrders.length,
      uiVisibleOrders: input.activeFilters.visibleOrdersCount,
      ordersQueryLogsCount: ordersQueryLogs.length,
      failedOrdersQueries: failedLogs.length,
    },
    schemaComparison: {
      expectedSqlColumns: expectedSql,
      actualSqlColumns: actualSql,
      missingSqlColumns,
      unexpectedSqlColumns,
      expectedEntityFields,
      missingEntityFieldsByOrder,
    },
    rlsPolicies,
    rowAnomalies,
    findings,
    ordersQueryLogs,
  };
}
