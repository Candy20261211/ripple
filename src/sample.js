/**
 * Built-in demo graph — so the app has something to show the moment it is installed.
 *
 * Why this exists: on a fresh Jira site almost no issue has a "blocks" link yet, so the
 * panel would open on an empty state and a judge would never see the product. This graph
 * is synthesised in code (no real customer data, no network) and every date is relative
 * to today, so the demo never goes stale. It is always labelled as sample data in the UI.
 *
 * Shape matches engine.toNode() output so computeRipple() consumes it unchanged.
 */

export const SAMPLE_FOCUS = 'PAY-142';

const iso = (offsetDays) => {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

const N = (key, summary, dueIn, assignee, status, statusCat, links, estimateDays = 3) => ({
  key,
  summary,
  status,
  statusCat,
  assignee,
  assigneeId: assignee ? `sample-${assignee.replace(/\s+/g, '-').toLowerCase()}` : null,
  dueDate: iso(dueIn),
  priority: 'Medium',
  estimateDays,
  links: links.map((k) => ({ key: k, type: 'blocks', dir: 'out' })),
});

/** An 11-issue release train, 5 layers deep. 5 commitments break under a 3-day slip. */
export function sampleNodes() {
  return [
    N('PAY-142', 'Checkout API contract', 8, 'Mara Okafor', 'In Progress', 'indeterminate',
      ['PAY-143', 'PAY-144', 'PAY-145'], 5),
    N('PAY-143', 'Refund flow UI', 6, 'Tobias Lund', 'To Do', 'new', ['PAY-151', 'PAY-152'], 5),
    N('PAY-144', 'Payment retries', 7, 'Mara Okafor', 'To Do', 'new', ['PAY-152'], 3),
    N('PAY-145', 'Reconciliation export', 2, 'Ines Duarte', 'In Progress', 'indeterminate',
      ['PAY-153'], 4),
    N('PAY-151', 'End-to-end payment suite', 3, 'Priya Raman', 'To Do', 'new', ['PAY-161'], 6),
    N('PAY-152', 'Merchant onboarding docs', 8, 'Tobias Lund', 'To Do', 'new', ['PAY-161'], 2),
    N('PAY-153', 'Dispute handling screen', 1, 'Ines Duarte', 'To Do', 'new', ['PAY-162'], 4),
    N('PAY-161', 'Release 4.2 candidate', 3, 'Priya Raman', 'To Do', 'new', ['PAY-171'], 2),
    N('PAY-162', 'PCI evidence pack', 8, 'Sam Whitfield', 'To Do', 'new', ['PAY-171'], 3),
    N('PAY-171', 'Merchant go-live', 4, 'Sam Whitfield', 'To Do', 'new', ['PAY-172'], 2),
    N('PAY-172', 'Support runbook handover', 10, 'Nadia Haddad', 'To Do', 'new', [], 2),
  ];
}
