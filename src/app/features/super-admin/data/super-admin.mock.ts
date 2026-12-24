/**
 * Static showcase data for the Super Admin console.
 * Replace with API calls once the platform endpoints exist.
 */

export type TenantStatus = 'Active' | 'Trial' | 'Overdue' | 'Restricted';
/** 'basic' | 'starter' | 'premium' to start with; super admins can add more from the Plans page. */
export type PlanId = string;
export type RiskLevel = 'High' | 'Medium' | 'Low';
export type Industry = 'Salon' | 'Clinic' | 'Retail' | 'Fitness';

export interface Tenant {
  id: string;
  name: string;
  domain: string;
  owner: string;
  phone: string;
  gst: string;
  industry: Industry;
  city: string;
  plan: PlanId;
  status: TenantStatus;
  /** Days past due, for Overdue tenants. */
  overdueDays: number;
  users: number;
  /** 0–100 score from logins, usage, payments and message delivery. */
  health: number;
  /** WhatsApp message delivery rate, last 7 days (%). */
  delivery: number;
  apps: string[];
  mrr: number;
  joined: string;
  renewal: string;
  autoRenew: boolean;
  lastActive: string;
  tags: string[];
}

export interface Plan {
  id: PlanId;
  name: string;
  price: number;
  tagline: string;
  userLimit: string;
  apps: string[];
  features: string[];
  tenants: number;
  /** Limits; null means unlimited. */
  maxUsers: number | null;
  locations: number | null;
  messages: number | null;
  support: string;
  popular?: boolean;
}

/** Applications a tenant workspace can enable. */
export const APPS = ['Billing', 'WhatsApp', 'Appointments', 'Face Scan', 'Payroll', 'AI'];

export const INDUSTRIES: Industry[] = ['Salon', 'Clinic', 'Retail', 'Fitness'];

export const PLANS: Plan[] = [
  {
    id: 'basic',
    name: 'Basic',
    price: 10000,
    tagline: 'Billing and WhatsApp for a single outlet',
    userLimit: 'Up to 10 users',
    apps: ['Billing', 'WhatsApp'],
    features: ['1 business location', 'Billing & GST invoices', 'WhatsApp receipts & reminders', 'Email support'],
    tenants: 12,
    maxUsers: 10,
    locations: 1,
    messages: 2000,
    support: 'Email',
  },
  {
    id: 'starter',
    name: 'Starter',
    price: 20000,
    tagline: 'Appointments and attendance for growing teams',
    userLimit: 'Up to 40 users',
    apps: ['Billing', 'WhatsApp', 'Appointments', 'Face Scan'],
    features: ['Up to 3 locations', 'Online appointments', 'Face-scan attendance', 'Priority chat support'],
    tenants: 16,
    maxUsers: 40,
    locations: 3,
    messages: 10000,
    support: 'Priority chat',
    popular: true,
  },
  {
    id: 'premium',
    name: 'Premium',
    price: 30000,
    tagline: 'Payroll and AI insights for multi-branch businesses',
    userLimit: 'Unlimited users',
    apps: APPS,
    features: ['Unlimited locations', 'Automated payroll & payslips', 'AI insights & forecasts', 'Dedicated account manager'],
    tenants: 10,
    maxUsers: null,
    locations: null,
    messages: null,
    support: 'Account manager',
  },
];

const STATE_CODES: Record<string, string> = {
  Kochi: '32', Pune: '27', Mumbai: '27', Hyderabad: '36', Ahmedabad: '24', Chennai: '33',
  Jaipur: '08', Kolkata: '19', Delhi: '07', Bengaluru: '29',
};

type TenantRow = [
  id: string, name: string, slug: string, owner: string, industry: Industry, city: string,
  plan: PlanId, status: TenantStatus, users: number, health: number, delivery: number,
  lastActive: string, overdueDays?: number,
];

// 38 tenants: Basic 12, Starter 16, Premium 10. The first six feed the dashboard table.
const TENANT_ROWS: TenantRow[] = [
  ['T-1110', 'Lash Lab', 'lashlab', 'Priya Nair', 'Salon', 'Kochi', 'premium', 'Overdue', 42, 44, 84, '6 days ago', 8],
  ['T-1121', 'Care Dental', 'caredental', 'Dr. Kiran Shah', 'Clinic', 'Pune', 'starter', 'Active', 24, 90, 96, '3 h ago'],
  ['T-1134', 'Nail Nest', 'nailnest', 'Sneha Kulkarni', 'Salon', 'Mumbai', 'starter', 'Trial', 12, 61, 91, 'Yesterday'],
  ['T-1142', 'Pulse Studio', 'pulsestudio', 'Arjun Patel', 'Fitness', 'Ahmedabad', 'premium', 'Active', 18, 76, 93, 'Yesterday'],
  ['T-1150', 'Brow Bar', 'browbar', 'Ananya Rao', 'Salon', 'Hyderabad', 'basic', 'Restricted', 9, 18, 0, '14 days ago'],
  ['T-1163', 'Glow Studio Salon', 'glowstudio', 'Meera Iyer', 'Salon', 'Chennai', 'premium', 'Active', 64, 92, 98, '2 min ago'],
  ['T-1171', 'MedPlus Clinic', 'medplus', 'Dr. Vikram Joshi', 'Clinic', 'Jaipur', 'starter', 'Active', 31, 85, 95, '40 min ago'],
  ['T-1188', 'Trendy Threads', 'trendythreads', 'Neha Agarwal', 'Retail', 'Kolkata', 'basic', 'Active', 11, 79, 94, '1 h ago'],
  ['T-1194', 'FitZone Gym', 'fitzone', 'Rahul Verma', 'Fitness', 'Delhi', 'basic', 'Restricted', 7, 12, 0, '32 days ago'],
  ['T-1202', 'Fresh Mart', 'freshmart', 'Sanjay Gupta', 'Retail', 'Bengaluru', 'basic', 'Active', 3, 83, 97, '5 h ago'],
  ['T-1205', 'Urban Cuts', 'urbancuts', 'Rohan Desai', 'Salon', 'Bengaluru', 'starter', 'Active', 22, 88, 97, '1 h ago'],
  ['T-1208', 'Smile Studio Dental', 'smilestudio', 'Dr. Nisha Kapoor', 'Clinic', 'Delhi', 'premium', 'Active', 37, 91, 96, '12 min ago'],
  ['T-1211', 'Kurta Kraft', 'kurtakraft', 'Farhan Qureshi', 'Retail', 'Jaipur', 'basic', 'Active', 8, 72, 92, '2 h ago'],
  ['T-1214', 'Zen Yoga Loft', 'zenyoga', 'Kavya Reddy', 'Fitness', 'Hyderabad', 'starter', 'Active', 15, 86, 95, '30 min ago'],
  ['T-1217', 'Mane Attraction', 'maneattraction', 'Pooja Shetty', 'Salon', 'Mumbai', 'starter', 'Overdue', 19, 53, 88, '3 days ago', 5],
  ['T-1220', 'Healing Hands Physio', 'healinghands', 'Dr. Aman Bedi', 'Clinic', 'Pune', 'starter', 'Active', 14, 81, 94, '4 h ago'],
  ['T-1223', 'Style Street', 'stylestreet', 'Ishita Bose', 'Retail', 'Kolkata', 'starter', 'Active', 26, 77, 93, 'Yesterday'],
  ['T-1226', 'CrossFit Forge', 'crossfitforge', 'Vikram Rathore', 'Fitness', 'Bengaluru', 'premium', 'Active', 41, 89, 97, '8 min ago'],
  ['T-1229', 'The Barber Room', 'barberroom', 'Imran Sheikh', 'Salon', 'Hyderabad', 'basic', 'Active', 6, 68, 90, '6 h ago'],
  ['T-1232', 'Little Steps Pediatrics', 'littlesteps', 'Dr. Shalini Rao', 'Clinic', 'Chennai', 'premium', 'Active', 52, 94, 98, '5 min ago'],
  ['T-1235', 'Home Needs Mart', 'homeneeds', 'Ravi Menon', 'Retail', 'Kochi', 'starter', 'Overdue', 17, 41, 82, '9 days ago', 3],
  ['T-1238', 'Bliss Spa', 'blissspa', 'Tanvi Joshi', 'Salon', 'Pune', 'premium', 'Active', 33, 87, 96, '25 min ago'],
  ['T-1241', 'PowerHouse Gym', 'powerhouse', 'Sahil Khanna', 'Fitness', 'Delhi', 'starter', 'Trial', 10, 58, 90, '2 h ago'],
  ['T-1244', 'Clear Vision Eye Care', 'clearvision', 'Dr. Rajesh Iyer', 'Clinic', 'Bengaluru', 'starter', 'Active', 21, 84, 95, '1 h ago'],
  ['T-1247', 'Shoe Box', 'shoebox', 'Manish Jain', 'Retail', 'Ahmedabad', 'basic', 'Overdue', 5, 52, 86, '4 days ago', 2],
  ['T-1250', 'Curl Up Salon', 'curlup', 'Divya Pillai', 'Salon', 'Kochi', 'starter', 'Active', 13, 80, 94, '3 h ago'],
  ['T-1253', 'Dental Arch', 'dentalarch', 'Dr. Mehul Shah', 'Clinic', 'Ahmedabad', 'basic', 'Active', 9, 74, 93, 'Yesterday'],
  ['T-1256', 'Gadget Galaxy', 'gadgetgalaxy', 'Karthik Subramanian', 'Retail', 'Chennai', 'premium', 'Active', 46, 90, 97, '15 min ago'],
  ['T-1259', 'FlexFit Studio', 'flexfit', 'Neeraj Malik', 'Fitness', 'Jaipur', 'basic', 'Active', 7, 66, 91, '7 h ago'],
  ['T-1262', 'Glam Room', 'glamroom', 'Ritu Sharma', 'Salon', 'Delhi', 'starter', 'Active', 18, 83, 95, '50 min ago'],
  ['T-1265', 'CarePoint Diagnostics', 'carepoint', 'Dr. Anil Kumar', 'Clinic', 'Kolkata', 'premium', 'Active', 58, 93, 98, '3 min ago'],
  ['T-1268', 'Book Nook', 'booknook', 'Aditi Banerjee', 'Retail', 'Kolkata', 'basic', 'Trial', 4, 55, 89, 'Yesterday'],
  ['T-1271', 'Iron Paradise', 'ironparadise', 'Gurpreet Singh', 'Fitness', 'Pune', 'starter', 'Active', 24, 78, 92, '2 h ago'],
  ['T-1274', 'Polish Nail Bar', 'polishnailbar', 'Sana Mirza', 'Salon', 'Bengaluru', 'starter', 'Active', 11, 85, 96, '20 min ago'],
  ['T-1277', 'Wellness Plus Clinic', 'wellnessplus', 'Dr. Farah Khan', 'Clinic', 'Mumbai', 'starter', 'Active', 27, 39, 71, '5 days ago'],
  ['T-1280', 'Daily Fresh Grocers', 'dailyfresh', 'Prakash Nair', 'Retail', 'Kochi', 'basic', 'Active', 6, 35, 64, '11 days ago'],
  ['T-1283', 'Kick Boxing Club', 'kickboxing', 'Arjun Mehra', 'Fitness', 'Mumbai', 'premium', 'Active', 29, 88, 96, '1 h ago'],
  ['T-1286', 'Royal Trims', 'royaltrims', 'Abdul Rahman', 'Salon', 'Chennai', 'basic', 'Active', 16, 82, 95, '35 min ago'],
];

const pad = (n: number) => String(n).padStart(2, '0');

export const TENANTS: Tenant[] = TENANT_ROWS.map(
  ([id, name, slug, owner, industry, city, plan, status, users, health, delivery, lastActive, overdueDays = 0], i) => {
    const planInfo = PLANS.find((p) => p.id === plan)!;
    const letters = slug.replace(/[^a-z]/g, '').toUpperCase().padEnd(5, 'X').slice(0, 5);
    return {
      id,
      name,
      domain: slug + '.koowner.com',
      owner,
      phone: '+91 9' + String(812345670 + i * 7919).slice(0, 4) + ' ' + String(100000 + (i + 7) * 3571).slice(1),
      gst: STATE_CODES[city] + letters + String(1000 + i * 37).slice(-4) + 'K1Z' + (i % 9),
      industry,
      city,
      plan,
      status,
      overdueDays,
      users,
      health,
      delivery,
      apps: planInfo.apps,
      mrr: status === 'Trial' ? 0 : planInfo.price,
      joined: '2026-' + pad((i % 11) + 1) + '-' + pad(((i * 5) % 27) + 1),
      renewal: '2027-' + pad((i % 3) + 1) + '-' + pad(((i * 7) % 27) + 1),
      autoRenew: status === 'Active' && i % 4 !== 0,
      lastActive,
      tags: [],
    };
  },
);

/** MRR by month, in ₹ lakhs. */
export const MRR_TREND = [
  { month: 'Jul', value: 6.2 },
  { month: 'Aug', value: 6.8 },
  { month: 'Sep', value: 6.5 },
  { month: 'Oct', value: 7.1 },
  { month: 'Nov', value: 6.9 },
  { month: 'Dec', value: 7.4 },
];

export const MRR_BREAKDOWN = [
  { label: 'New', value: '+₹48k', tone: 'positive' },
  { label: 'Expansion', value: '+₹14k', tone: 'positive' },
  { label: 'Churn', value: '-₹12k', tone: 'negative' },
];

export const REVENUE_BY_INDUSTRY = [
  { industry: 'Salon', percent: 62 },
  { industry: 'Clinic', percent: 18 },
  { industry: 'Retail', percent: 12 },
  { industry: 'Fitness', percent: 8 },
];

export const AT_RISK = [
  { name: 'Lash Lab', reason: 'Payment overdue 8 days', level: 'High' as RiskLevel },
  { name: 'Brow Bar', reason: 'No logins for 14 days', level: 'High' as RiskLevel },
  { name: 'Nail Nest', reason: 'Trial ends in 2 days', level: 'Medium' as RiskLevel },
  { name: 'Care Dental', reason: 'Message failures up 12%', level: 'Medium' as RiskLevel },
];

export function planName(id: PlanId): string {
  return PLANS.find((plan) => plan.id === id)?.name ?? id;
}

export function statusBadge(status: TenantStatus): string {
  return {
    Active: 'badge-success',
    Trial: 'badge-warning',
    Overdue: 'badge-danger',
    Restricted: 'badge-danger',
  }[status];
}

export function initials(name: string): string {
  return name
    .replace(/^Dr\.\s*/, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

// =====================================================================
// Tickets
// =====================================================================

export type TicketStatus = 'Open' | 'In progress' | 'Waiting on tenant' | 'Resolved';
export type TicketPriority = 'Urgent' | 'High' | 'Normal' | 'Low';
export type SlaState = 'ok' | 'risk' | 'breached' | 'met';

export interface TicketMessage {
  from: 'tenant' | 'agent';
  author: string;
  text: string;
  time: string;
}

export interface Ticket {
  id: string;
  subject: string;
  tenant: string;
  domain: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignee: string;
  updated: string;
  sla: string;
  slaState: SlaState;
  messages: TicketMessage[];
}

export const TICKET_STATUSES: TicketStatus[] = ['Open', 'In progress', 'Waiting on tenant', 'Resolved'];
export const TICKET_PRIORITIES: TicketPriority[] = ['Urgent', 'High', 'Normal', 'Low'];
export const AGENTS = ['Unassigned', 'Rohit S.', 'Divya K.', 'Imran A.'];

export const TICKETS: Ticket[] = [
  {
    id: 'TCK-2291', subject: 'WhatsApp invoices not delivering since morning', tenant: 'Care Dental', domain: 'caredental.koowner.com',
    category: 'WhatsApp', priority: 'Urgent', status: 'Open', assignee: 'Unassigned', updated: '12 mins ago', sla: 'Breached 20m', slaState: 'breached',
    messages: [
      { from: 'tenant', author: 'Dr. Kiran Shah', text: 'Patients are not receiving their invoices on WhatsApp since 9 AM. The billing screen says "sent" but nothing arrives.', time: '9:42 AM' },
    ],
  },
  {
    id: 'TCK-2288', subject: 'Payment failed but amount debited', tenant: 'Lash Lab', domain: 'lashlab.koowner.com',
    category: 'Billing', priority: 'High', status: 'In progress', assignee: 'Rohit S.', updated: '35 mins ago', sla: 'Due in 1h 10m', slaState: 'risk',
    messages: [
      { from: 'tenant', author: 'Priya Nair', text: 'Our subscription renewal failed but ₹70,000 was debited from our account. Please check.', time: 'Yesterday, 6:10 PM' },
      { from: 'agent', author: 'Rohit S.', text: 'Thanks Priya, we can see the debit on our gateway. Reconciling with the bank now; we will update you shortly.', time: 'Today, 10:05 AM' },
    ],
  },
  {
    id: 'TCK-2284', subject: 'Face scan not recognising two new staff', tenant: 'Pulse Studio', domain: 'pulsestudio.koowner.com',
    category: 'Face Scan', priority: 'Normal', status: 'Waiting on tenant', assignee: 'Divya K.', updated: '2 hrs ago', sla: 'Paused', slaState: 'ok',
    messages: [
      { from: 'tenant', author: 'Arjun Patel', text: 'Two trainers who joined this week can check in only with PIN; face scan fails every time.', time: 'Yesterday, 11:30 AM' },
      { from: 'agent', author: 'Divya K.', text: 'Could you re-enrol them in good lighting and share a screenshot of the enrolment screen?', time: 'Yesterday, 2:15 PM' },
    ],
  },
  {
    id: 'TCK-2279', subject: 'Payroll export missing overtime column', tenant: 'MedPlus Clinic', domain: 'medplus.koowner.com',
    category: 'Payroll', priority: 'Normal', status: 'Open', assignee: 'Imran A.', updated: '3 hrs ago', sla: 'Due in 5h', slaState: 'ok',
    messages: [
      { from: 'tenant', author: 'Dr. Vikram Joshi', text: 'The December payroll Excel export does not include overtime hours. Last month it did.', time: '8:20 AM' },
    ],
  },
  {
    id: 'TCK-2275', subject: 'Need to add a second branch location', tenant: 'Glow Studio Salon', domain: 'glowstudio.koowner.com',
    category: 'Account', priority: 'Low', status: 'Open', assignee: 'Unassigned', updated: '5 hrs ago', sla: 'Due in 1d', slaState: 'ok',
    messages: [
      { from: 'tenant', author: 'Meera Iyer', text: 'We are opening a branch in Adyar next month. How do we add it to our workspace?', time: '6:55 AM' },
    ],
  },
  {
    id: 'TCK-2270', subject: 'Appointment reminders sent twice', tenant: 'Nail Nest', domain: 'nailnest.koowner.com',
    category: 'Appointments', priority: 'High', status: 'In progress', assignee: 'Divya K.', updated: 'Yesterday', sla: 'Due in 3h', slaState: 'ok',
    messages: [
      { from: 'tenant', author: 'Sneha Kulkarni', text: 'Clients are getting every reminder twice, a few have complained.', time: 'Yesterday, 4:40 PM' },
      { from: 'agent', author: 'Divya K.', text: 'Found a duplicate reminder rule on your workspace. Fix is being tested.', time: 'Today, 9:10 AM' },
    ],
  },
  {
    id: 'TCK-2262', subject: 'Unable to reset owner password', tenant: 'Brow Bar', domain: 'browbar.koowner.com',
    category: 'Access', priority: 'Normal', status: 'Resolved', assignee: 'Rohit S.', updated: '2 days ago', sla: 'Met', slaState: 'met',
    messages: [
      { from: 'tenant', author: 'Ananya Rao', text: 'Reset email is not arriving.', time: 'Mon, 10:00 AM' },
      { from: 'agent', author: 'Rohit S.', text: 'The email was going to spam. Whitelisted our sender and resent; please try now.', time: 'Mon, 10:25 AM' },
      { from: 'tenant', author: 'Ananya Rao', text: 'Got it, thank you!', time: 'Mon, 10:40 AM' },
    ],
  },
];

// =====================================================================
// Onboarding
// =====================================================================

/**
 * Milestones a new tenant passes after signing up. `stage` on an item is the last one reached.
 * A tenant with no progress for STUCK_AFTER_DAYS is shown in the "Stuck" column instead.
 */
export const ONBOARDING_STAGES = ['Signed up', 'Set up', 'First bill', 'Active in week 1'];

export const STUCK_AFTER_DAYS = 3;

/** What a new workspace needs before it can bill. Face Scan plans also need the device installed. */
export const SETUP_TASKS = [
  { id: 'profile', label: 'Business profile & GST added', hint: 'Legal name, address and GSTIN for invoices' },
  { id: 'whatsapp', label: 'WhatsApp number verified', hint: 'Needed for receipts and reminders' },
  { id: 'staff', label: 'Staff accounts added', hint: 'At least one staff login besides the owner' },
  { id: 'catalog', label: 'Services & price list added', hint: 'Imported from CSV or entered by hand' },
  { id: 'device', label: 'Face-scan device installed', hint: 'For attendance; only on plans with Face Scan' },
] as const;

export type SetupTaskId = (typeof SETUP_TASKS)[number]['id'];

/** The setup tasks a tenant on this plan has to finish. */
export function requiredTasks(planId: PlanId) {
  const apps = PLANS.find((plan) => plan.id === planId)?.apps ?? [];
  return SETUP_TASKS.filter((task) => task.id !== 'device' || apps.includes('Face Scan'));
}

export interface OnboardingItem {
  id: string;
  name: string;
  domain: string;
  industry: Industry;
  plan: PlanId;
  owner: string;
  phone: string;
  manager: string;
  /** Index into ONBOARDING_STAGES. Moves from 0 to 1 once every required setup task is done. */
  stage: number;
  /** Setup tasks finished so far. */
  tasks: SetupTaskId[];
  /** Days since sign-up. */
  day: number;
  /** Days without progress in the current stage. */
  stageDays: number;
  /** Day the first bill was raised, once it has been. */
  firstBillDay?: number;
}

type OnboardingRow = [string, Industry, PlanId, string, string, number, number, number, number?];

const ONBOARDING_ROWS: OnboardingRow[] = [
  // Signed up
  ['Fit Studio', 'Fitness', 'starter', 'Rahul Verma', 'Divya K.', 0, 0, 0],
  ['Spa Haven', 'Salon', 'basic', 'Meera Iyer', 'Rohit S.', 0, 1, 1],
  ['Zen Wellness', 'Clinic', 'starter', 'Dr. Arjun Nair', 'Imran A.', 0, 1, 1],
  ['Style Street', 'Retail', 'basic', 'Pooja Shah', 'Unassigned', 0, 2, 2],
  ['Pure Skin Clinic', 'Clinic', 'premium', 'Dr. Kavya Rao', 'Divya K.', 0, 2, 2],
  // Set up
  ['Care Dental 2', 'Clinic', 'starter', 'Dr. Nikhil Jain', 'Rohit S.', 1, 2, 1],
  ['Mane Event', 'Salon', 'basic', 'Ananya Das', 'Imran A.', 1, 3, 2],
  ['Corner Grocer', 'Retail', 'basic', 'Vikram Singh', 'Divya K.', 1, 2, 0],
  ['Power House Gym', 'Fitness', 'starter', 'Karan Malhotra', 'Rohit S.', 1, 3, 1],
  // First bill
  ['Nail Nest', 'Salon', 'starter', 'Sneha Kulkarni', 'Divya K.', 2, 5, 1, 4],
  ['Bloom Beauty', 'Salon', 'basic', 'Ritika Bose', 'Imran A.', 2, 4, 1, 3],
  ['Smile Studio', 'Clinic', 'starter', 'Dr. Ritu Menon', 'Rohit S.', 2, 3, 0, 3],
  // Active in week 1
  ['Urban Cuts', 'Salon', 'starter', 'Aditya Rao', 'Divya K.', 3, 6, 0, 2],
  ['Glow Salon', 'Salon', 'premium', 'Neha Kapoor', 'Rohit S.', 3, 4, 0, 1],
  ['FitZone', 'Fitness', 'starter', 'Sameer Khan', 'Imran A.', 3, 7, 0, 2],
  ['Daily Needs', 'Retail', 'basic', 'Sanjay Gupta', 'Divya K.', 3, 5, 0, 1],
  ['Healing Hands', 'Clinic', 'premium', 'Dr. Farah Ali', 'Rohit S.', 3, 6, 0, 2],
  ['Kids Corner', 'Retail', 'basic', 'Lakshmi Menon', 'Imran A.', 3, 7, 0, 1],
  // Stuck
  ['Brow Bar', 'Salon', 'basic', 'Isha Patel', 'Rohit S.', 1, 11, 9],
  ['Quick Mart', 'Retail', 'basic', 'Manoj Yadav', 'Unassigned', 0, 3, 3],
];

export const ONBOARDING: OnboardingItem[] = ONBOARDING_ROWS.map(
  ([name, industry, plan, owner, manager, stage, day, stageDays, firstBillDay], i) => ({
    id: 'T-' + (1220 + i),
    name,
    domain: name.toLowerCase().replace(/[^a-z0-9]+/g, '') + '.koowner.com',
    industry,
    plan,
    owner,
    phone: '+91 98' + String(45012 + i * 4111).slice(0, 3) + ' ' + String(10000 + i * 7919).slice(-5),
    manager,
    stage,
    // Past sign-up, setup is complete; still signing up, a varying share of the checklist is done.
    tasks: requiredTasks(plan)
      .map((task) => task.id)
      .slice(0, stage > 0 ? undefined : i % 4),
    day,
    stageDays,
    firstBillDay,
  }),
);
