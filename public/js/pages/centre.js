// The old "Pending work" / "Completed work" report centre now lives in the Incomplete / Complete Activities screens (pages/activities.js).
// This page only keeps old links (#/centre/pending?kind=to_deliver, notifications, project to-do lists) working.
const KIND = { to_perform: 'perform', to_report: 'report', to_approve: 'approve', to_deliver: 'deliver', to_invoice: 'invoice', performed: 'performed', reported: 'reported', approved: 'pdf_approved', delivered: 'delivered', invoiced: 'invoiced' };

export default async function render(root, args) {
  const done = args.segs[0] === 'completed';
  const kind = KIND[args.query.kind] || args.query.kind || '';
  location.replace(`#/activities/${done ? 'complete' : 'incomplete'}${kind ? '?kind=' + kind : ''}`);
}
