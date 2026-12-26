// Turns the codes stored in the database into words for the screen.
import { el } from '../shared.js';

export const STATUS = {
  needs_human: 'Needs a person',
  active: 'Agent chatting',
  human: 'Staff chatting',
  resolved: 'Resolved',
  closed: 'Closed',
  opted_out: 'Opted out',
};

export const REASON = {
  CUSTOMER_NOT_REACHABLE: 'Not reachable',
  ADDRESS_ISSUE: 'Address issue',
  FUTURE_DELIVERY_REQUESTED: 'Wants a later date',
  CUSTOMER_REFUSED: 'Refused',
  COD_NOT_READY: 'Cash not ready',
};

export const LANGUAGE = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', ta: 'Tamil' };

export const OUTCOME = {
  reattempt: 'New delivery slot',
  address_update: 'Address corrected',
  prepaid: 'Switched to prepaid',
  rto: 'Return to seller',
};

export const EVENT = {
  ndr_received: 'Delivery failed',
  demo_customer: 'Simulated customer',
  contacted: 'Customer contacted',
  customer_replied: 'Customer replied',
  agent_replied: 'Agent replied',
  outcome_proposed: 'Fix proposed',
  write_started: 'TMS update started',
  write_retried: 'TMS update retried',
  write_done: 'TMS updated',
  write_rejected: 'TMS rejected the update',
  reminder_sent: 'Reminder sent',
  handed_to_ops: 'Handed to staff',
  human_took_over: 'Staff took over',
  human_released: 'Handed back to agent',
  human_replied: 'Staff replied',
  opted_out: 'Customer opted out',
  closed: 'Conversation closed',
};

// The label that marks a simulated customer. Empty for a real one.
export const demoLabel = (conversation) =>
  (conversation.is_demo ? [el('span', 'badge demo', 'Demo customer')] : []);

// An unknown code is shown as it is, so a new one is never hidden.
export const label = (labels, code) => labels[code] || code || 'Not known';
