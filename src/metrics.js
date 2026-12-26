import { query } from './db.js';

// "Rescued" means the TMS accepted a fix that keeps the order alive. It does not mean delivered.
export async function getMetrics() {
  const { rows } = await query(`
    select count(*)::int                                                                     as total,
           count(contacted_at)::int                                                          as contacted,
           count(outcome)::int                                                               as resolved,
           (count(*) filter (where outcome in ('reattempt','address_update','prepaid')))::int as rescued,
           (percentile_cont(0.5) within group (order by extract(epoch from resolved_at - created_at) / 60)
              filter (where resolved_at is not null))::float                                 as median_resolve_minutes,
           (select coalesce(sum(cost_inr), 0) from llm_calls)::float                         as llm_cost_inr
    from conversations`);
  const { llm_cost_inr, ...metrics } = rows[0];
  return {
    ...metrics,
    rescued_pct: metrics.contacted ? round((100 * metrics.rescued) / metrics.contacted) : 0,
    median_resolve_minutes: metrics.median_resolve_minutes === null ? null : round(metrics.median_resolve_minutes),
    cost_per_rescue_inr: metrics.rescued ? round(llm_cost_inr / metrics.rescued, 4) : null,
  };
}

function round(number, digits = 1) {
  return Number(number.toFixed(digits));
}
