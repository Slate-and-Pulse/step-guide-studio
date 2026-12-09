import { SCHEMA_VERSION, type StepGuideV1 } from './schema.js';

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function makeExpenseDashboardSvg(): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#f8fafc"/>
  <rect x="0" y="0" width="248" height="720" fill="#0f172a"/>
  <text x="28" y="54" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="21" font-weight="700">Northstar</text>
  <text x="28" y="76" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="13">Expenses &amp; Travel</text>

  <rect x="16" y="108" width="216" height="44" rx="8" fill="#1e293b"/>
  <text x="36" y="136" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="15">Overview</text>
  <rect x="16" y="164" width="216" height="44" rx="8" fill="#2563eb"/>
  <text x="36" y="192" fill="#ffffff" font-family="system-ui, sans-serif" font-size="15" font-weight="600">My Reports</text>
  <rect x="16" y="220" width="216" height="44" rx="8" fill="#1e293b"/>
  <text x="36" y="248" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="15">Saved Receipts</text>
  <rect x="16" y="276" width="216" height="44" rx="8" fill="#1e293b"/>
  <text x="36" y="304" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="15">Travel Policy</text>

  <rect x="284" y="28" width="960" height="64" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="312" y="68" fill="#0f172a" font-family="system-ui, sans-serif" font-size="22" font-weight="700">My Expense Reports</text>
  <rect x="920" y="42" width="304" height="36" rx="18" fill="#eff6ff" stroke="#bfdbfe"/>
  <text x="938" y="65" fill="#1d4ed8" font-family="system-ui, sans-serif" font-size="13.5">claire.bennett@northstar-co.internal</text>

  <rect x="284" y="116" width="960" height="80" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="312" y="150" fill="#0f172a" font-family="system-ui, sans-serif" font-size="17" font-weight="600">Q4 Travel &amp; Client Expenses</text>
  <text x="312" y="176" fill="#64748b" font-family="system-ui, sans-serif" font-size="14">Submit receipts within 14 days of returning for next-payroll payout.</text>
  <rect x="964" y="132" width="240" height="48" rx="10" fill="#ea580c"/>
  <text x="1084" y="162" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="16" font-weight="700">+ New Expense Report</text>

  <rect x="284" y="220" width="304" height="140" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="312" y="256" fill="#64748b" font-family="system-ui, sans-serif" font-size="14">Submitted This Quarter</text>
  <text x="312" y="314" fill="#0f172a" font-family="system-ui, sans-serif" font-size="38" font-weight="700">$1,284.00</text>

  <rect x="612" y="220" width="304" height="140" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="640" y="256" fill="#64748b" font-family="system-ui, sans-serif" font-size="14">Awaiting Approval</text>
  <text x="640" y="314" fill="#d97706" font-family="system-ui, sans-serif" font-size="38" font-weight="700">1 Report</text>

  <rect x="940" y="220" width="304" height="140" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="968" y="256" fill="#64748b" font-family="system-ui, sans-serif" font-size="14">Paid Out (YTD)</text>
  <text x="968" y="314" fill="#059669" font-family="system-ui, sans-serif" font-size="38" font-weight="700">$4,920.50</text>

  <rect x="284" y="388" width="960" height="288" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="312" y="432" fill="#0f172a" font-family="system-ui, sans-serif" font-size="18" font-weight="600">Recent Submissions</text>
  <line x1="312" y1="452" x2="1216" y2="452" stroke="#e2e8f0"/>
  <text x="312" y="494" fill="#1e293b" font-family="system-ui, sans-serif" font-size="15" font-weight="600">October Customer Workshop - Austin</text>
  <text x="930" y="494" fill="#059669" font-family="system-ui, sans-serif" font-size="14" font-weight="600">Paid ($814.20)</text>
  <line x1="312" y1="518" x2="1216" y2="518" stroke="#f1f5f9"/>
  <text x="312" y="556" fill="#1e293b" font-family="system-ui, sans-serif" font-size="15" font-weight="600">Q3 Partner Lunch - Boston</text>
  <text x="930" y="556" fill="#059669" font-family="system-ui, sans-serif" font-size="14" font-weight="600">Paid ($248.00)</text>
  <line x1="312" y1="580" x2="1216" y2="580" stroke="#f1f5f9"/>
  <text x="312" y="618" fill="#1e293b" font-family="system-ui, sans-serif" font-size="15" font-weight="600">Home Office Monitor Stand</text>
  <text x="930" y="618" fill="#d97706" font-family="system-ui, sans-serif" font-size="14" font-weight="600">Manager Review ($89.00)</text>
</svg>
`);
}

function makeExpenseFormSvg(): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#f8fafc"/>
  <rect x="0" y="0" width="248" height="720" fill="#0f172a"/>
  <text x="28" y="54" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="21" font-weight="700">Northstar</text>
  <rect x="16" y="164" width="216" height="44" rx="8" fill="#2563eb"/>
  <text x="36" y="192" fill="#ffffff" font-family="system-ui, sans-serif" font-size="15" font-weight="600">My Reports</text>

  <rect x="296" y="40" width="932" height="632" rx="14" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="340" y="96" fill="#0f172a" font-family="system-ui, sans-serif" font-size="24" font-weight="700">New Expense Report - Step 1: Trip Details</text>
  <text x="340" y="128" fill="#64748b" font-family="system-ui, sans-serif" font-size="15">Fill in your trip name, travel dates, and department cost center.</text>

  <text x="340" y="182" fill="#334155" font-family="system-ui, sans-serif" font-size="14" font-weight="600">Report Title</text>
  <rect x="340" y="194" width="820" height="50" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="360" y="225" fill="#0f172a" font-family="system-ui, sans-serif" font-size="16">Q4 Regional Client Summit - Chicago</text>

  <text x="340" y="284" fill="#334155" font-family="system-ui, sans-serif" font-size="14" font-weight="600">Travel Dates</text>
  <rect x="340" y="296" width="380" height="50" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="360" y="327" fill="#0f172a" font-family="system-ui, sans-serif" font-size="16">Nov 12 - Nov 14, 2026</text>

  <text x="756" y="284" fill="#334155" font-family="system-ui, sans-serif" font-size="14" font-weight="600">Department</text>
  <rect x="756" y="296" width="404" height="50" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="776" y="327" fill="#0f172a" font-family="system-ui, sans-serif" font-size="16">Field Sales - Midwest</text>

  <text x="340" y="388" fill="#334155" font-family="system-ui, sans-serif" font-size="14" font-weight="600">Business Purpose</text>
  <rect x="340" y="400" width="380" height="54" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="360" y="432" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15">Annual customer renewal meetings</text>

  <text x="756" y="388" fill="#0f172a" font-family="system-ui, sans-serif" font-size="14" font-weight="700">Cost Center *</text>
  <rect x="756" y="400" width="404" height="54" rx="8" fill="#eff6ff" stroke="#2563eb" stroke-width="2"/>
  <text x="776" y="433" fill="#1e3a8a" font-family="system-ui, sans-serif" font-size="16" font-weight="700">CC-4210 (Client Travel)</text>

  <line x1="340" y1="544" x2="1160" y2="544" stroke="#e2e8f0"/>
  <rect x="340" y="580" width="140" height="50" rx="10" fill="#f1f5f9" stroke="#cbd5e1"/>
  <text x="410" y="611" text-anchor="middle" fill="#475569" font-family="system-ui, sans-serif" font-size="15" font-weight="600">Save Draft</text>

  <rect x="920" y="580" width="240" height="50" rx="10" fill="#2563eb"/>
  <text x="1040" y="611" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="16" font-weight="700">Continue to Receipts</text>
</svg>
`);
}

function makeExpenseReceiptSvg(): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#f8fafc"/>
  <rect x="40" y="32" width="1200" height="656" rx="14" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="80" y="84" fill="#0f172a" font-family="system-ui, sans-serif" font-size="24" font-weight="700">Attach Receipts - Hotel Folio Preview</text>
  <text x="80" y="114" fill="#64748b" font-family="system-ui, sans-serif" font-size="15">Check that the merchant, dates, and total are clear before saving.</text>

  <rect x="80" y="148" width="430" height="404" rx="12" fill="#f8fafc" stroke="#cbd5e1" stroke-dasharray="6 4"/>
  <text x="116" y="198" fill="#0f172a" font-family="system-ui, sans-serif" font-size="17" font-weight="700">Uploaded Files (1)</text>
  <rect x="116" y="220" width="358" height="64" rx="10" fill="#ffffff" stroke="#2563eb" stroke-width="2"/>
  <text x="138" y="250" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15" font-weight="600">grand-harbor-hotel.pdf</text>
  <text x="138" y="272" fill="#059669" font-family="system-ui, sans-serif" font-size="13">Matched $642.50 - 2 nights</text>

  <text x="116" y="340" fill="#475569" font-family="system-ui, sans-serif" font-size="14">Category: Lodging / Hotel</text>
  <text x="116" y="372" fill="#475569" font-family="system-ui, sans-serif" font-size="14">Check-in: Nov 12, 2026</text>
  <text x="116" y="404" fill="#475569" font-family="system-ui, sans-serif" font-size="14">Check-out: Nov 14, 2026</text>
  <text x="116" y="446" fill="#0f172a" font-family="system-ui, sans-serif" font-size="19" font-weight="700">Total Claimed: $642.50</text>

  <rect x="560" y="148" width="640" height="404" rx="12" fill="#fffdf8" stroke="#cbd5e1" stroke-width="2"/>
  <text x="600" y="196" fill="#0f172a" font-family="system-ui, sans-serif" font-size="21" font-weight="700">GRAND HARBOR HOTEL - CHICAGO</text>
  <text x="600" y="224" fill="#64748b" font-family="system-ui, sans-serif" font-size="14">Folio #GH-90241   |   Guest: Claire Bennett</text>
  <line x1="600" y1="242" x2="1160" y2="242" stroke="#e2e8f0"/>
  <text x="600" y="278" fill="#1e293b" font-family="system-ui, sans-serif" font-size="15">Standard King Room (2 nights @ $275.00)</text>
  <text x="1080" y="278" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15" font-weight="600">$550.00</text>
  <text x="600" y="310" fill="#1e293b" font-family="system-ui, sans-serif" font-size="15">City Occupancy &amp; State Tax</text>
  <text x="1080" y="310" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15" font-weight="600">$92.50</text>

  <rect x="600" y="356" width="450" height="42" rx="6" fill="#fef3c7" stroke="#f59e0b"/>
  <text x="616" y="383" fill="#78350f" font-family="monospace" font-size="16" font-weight="700">CARD: 4532-8819-3304-8841</text>

  <rect x="600" y="432" width="390" height="38" rx="6" fill="#f1f5f9" stroke="#cbd5e1"/>
  <text x="616" y="456" fill="#334155" font-family="system-ui, sans-serif" font-size="14">Billing: 742 Oakridge Lane, Apt 4B</text>

  <text x="600" y="518" fill="#0f172a" font-family="system-ui, sans-serif" font-size="18" font-weight="700">Balance Paid</text>
  <text x="1064" y="518" fill="#059669" font-family="system-ui, sans-serif" font-size="20" font-weight="700">$642.50</text>

  <rect x="960" y="590" width="240" height="50" rx="10" fill="#059669"/>
  <text x="1080" y="621" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="16" font-weight="700">Save Receipt</text>
</svg>
`);
}

function makeExpenseLineItemsSvg(): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#f8fafc"/>
  <rect x="44" y="36" width="1192" height="648" rx="14" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="84" y="92" fill="#0f172a" font-family="system-ui, sans-serif" font-size="24" font-weight="700">Review Itemized Expenses &amp; Tax Codes</text>
  <text x="84" y="124" fill="#64748b" font-family="system-ui, sans-serif" font-size="15">Verify the tax code on each line item so Finance can process your payout without delays.</text>

  <rect x="84" y="164" width="1112" height="46" rx="8" fill="#f1f5f9"/>
  <text x="108" y="193" fill="#475569" font-family="system-ui, sans-serif" font-size="14" font-weight="700">Date</text>
  <text x="240" y="193" fill="#475569" font-family="system-ui, sans-serif" font-size="14" font-weight="700">Merchant &amp; Description</text>
  <text x="640" y="193" fill="#475569" font-family="system-ui, sans-serif" font-size="14" font-weight="700">Category</text>
  <text x="856" y="193" fill="#475569" font-family="system-ui, sans-serif" font-size="14" font-weight="700">Tax Code</text>
  <text x="1080" y="193" fill="#475569" font-family="system-ui, sans-serif" font-size="14" font-weight="700">Amount</text>

  <line x1="84" y1="274" x2="1196" y2="274" stroke="#e2e8f0"/>
  <text x="108" y="250" fill="#334155" font-family="system-ui, sans-serif" font-size="15">Nov 12</text>
  <text x="240" y="250" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15" font-weight="600">Grand Harbor Hotel (2 nights)</text>
  <text x="640" y="250" fill="#475569" font-family="system-ui, sans-serif" font-size="15">Lodging</text>
  <rect x="854" y="228" width="154" height="32" rx="6" fill="#eff6ff" stroke="#93c5fd"/>
  <text x="866" y="249" fill="#1d4ed8" font-family="system-ui, sans-serif" font-size="13" font-weight="700">T2 - Lodging 100%</text>
  <text x="1080" y="250" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15" font-weight="600">$642.50</text>

  <line x1="84" y1="338" x2="1196" y2="338" stroke="#e2e8f0"/>
  <text x="108" y="314" fill="#334155" font-family="system-ui, sans-serif" font-size="15">Nov 12</text>
  <text x="240" y="314" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15" font-weight="600">O'Hare Airport Taxi to Downtown</text>
  <text x="640" y="314" fill="#475569" font-family="system-ui, sans-serif" font-size="15">Ground Transit</text>
  <rect x="854" y="292" width="154" height="32" rx="6" fill="#eff6ff" stroke="#93c5fd"/>
  <text x="866" y="313" fill="#1d4ed8" font-family="system-ui, sans-serif" font-size="13" font-weight="700">T1 - Transit 100%</text>
  <text x="1080" y="314" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15" font-weight="600">$58.00</text>

  <line x1="84" y1="402" x2="1196" y2="402" stroke="#e2e8f0"/>
  <text x="108" y="378" fill="#334155" font-family="system-ui, sans-serif" font-size="15">Nov 13</text>
  <text x="240" y="378" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15" font-weight="600">Riverfront Bistro (Client Dinner - 3 guests)</text>
  <text x="640" y="378" fill="#475569" font-family="system-ui, sans-serif" font-size="15">Client Meals</text>
  <rect x="854" y="356" width="154" height="32" rx="6" fill="#fef3c7" stroke="#fbbf24"/>
  <text x="866" y="377" fill="#92400e" font-family="system-ui, sans-serif" font-size="13" font-weight="700">M1 - Meals 50%</text>
  <text x="1080" y="378" fill="#0f172a" font-family="system-ui, sans-serif" font-size="15" font-weight="600">$164.00</text>

  <rect x="84" y="454" width="1112" height="72" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="112" y="497" fill="#0f172a" font-family="system-ui, sans-serif" font-size="18" font-weight="700">Report Total (3 items)</text>
  <text x="1068" y="498" fill="#059669" font-family="system-ui, sans-serif" font-size="22" font-weight="700">$864.50</text>

  <rect x="956" y="588" width="240" height="50" rx="10" fill="#059669"/>
  <text x="1076" y="619" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="16" font-weight="700">Save &amp; Continue</text>
</svg>
`);
}

function makeExpenseApprovalDiagramSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 250" role="img" aria-label="Expense report approval and payout timeline">
  <rect width="920" height="250" rx="16" fill="#f8fafc" stroke="#e2e8f0" stroke-width="2"/>
  <rect x="28" y="68" width="186" height="114" rx="12" fill="#ffffff" stroke="#ea580c" stroke-width="2"/>
  <text x="121" y="106" text-anchor="middle" fill="#ea580c" font-family="system-ui, sans-serif" font-size="12" font-weight="700">STAGE 1</text>
  <text x="121" y="132" text-anchor="middle" fill="#0f172a" font-family="system-ui, sans-serif" font-size="16" font-weight="700">You Submit</text>
  <text x="121" y="156" text-anchor="middle" fill="#64748b" font-family="system-ui, sans-serif" font-size="12.5">Within 14 days of trip</text>

  <line x1="214" y1="125" x2="250" y2="125" stroke="#94a3b8" stroke-width="2.5"/>
  <polygon points="248,119 260,125 248,131" fill="#94a3b8"/>

  <rect x="262" y="68" width="186" height="114" rx="12" fill="#ffffff" stroke="#2563eb" stroke-width="2"/>
  <text x="355" y="106" text-anchor="middle" fill="#2563eb" font-family="system-ui, sans-serif" font-size="12" font-weight="700">STAGE 2</text>
  <text x="355" y="132" text-anchor="middle" fill="#0f172a" font-family="system-ui, sans-serif" font-size="16" font-weight="700">Manager Review</text>
  <text x="355" y="156" text-anchor="middle" fill="#64748b" font-family="system-ui, sans-serif" font-size="12.5">Usually 2 business days</text>

  <line x1="448" y1="125" x2="484" y2="125" stroke="#94a3b8" stroke-width="2.5"/>
  <polygon points="482,119 494,125 482,131" fill="#94a3b8"/>

  <rect x="496" y="68" width="186" height="114" rx="12" fill="#ffffff" stroke="#d97706" stroke-width="2"/>
  <text x="589" y="106" text-anchor="middle" fill="#d97706" font-family="system-ui, sans-serif" font-size="12" font-weight="700">STAGE 3</text>
  <text x="589" y="132" text-anchor="middle" fill="#0f172a" font-family="system-ui, sans-serif" font-size="16" font-weight="700">Finance Check</text>
  <text x="589" y="156" text-anchor="middle" fill="#64748b" font-family="system-ui, sans-serif" font-size="12.5">Receipts &amp; tax codes</text>

  <line x1="682" y1="125" x2="718" y2="125" stroke="#94a3b8" stroke-width="2.5"/>
  <polygon points="716,119 728,125 716,131" fill="#94a3b8"/>

  <rect x="730" y="68" width="162" height="114" rx="12" fill="#ecfdf5" stroke="#059669" stroke-width="2"/>
  <text x="811" y="106" text-anchor="middle" fill="#059669" font-family="system-ui, sans-serif" font-size="12" font-weight="700">STAGE 4</text>
  <text x="811" y="132" text-anchor="middle" fill="#064e3b" font-family="system-ui, sans-serif" font-size="16" font-weight="700">Direct Deposit</text>
  <text x="811" y="156" text-anchor="middle" fill="#047857" font-family="system-ui, sans-serif" font-size="12.5">Next payroll run</text>
</svg>`;
}

function makeNewHireRoadmapSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 250" role="img" aria-label="New hire first 30 days onboarding roadmap">
  <rect width="920" height="250" rx="16" fill="#fbf8f3" stroke="#e5dccb" stroke-width="2"/>
  <line x1="110" y1="126" x2="810" y2="126" stroke="#d6c8b2" stroke-width="4" stroke-linecap="round"/>

  <circle cx="120" cy="126" r="14" fill="#c2410c"/>
  <text x="120" y="76" text-anchor="middle" fill="#9a3412" font-family="system-ui, sans-serif" font-size="13" font-weight="700">WEEK 1</text>
  <text x="120" y="100" text-anchor="middle" fill="#292524" font-family="system-ui, sans-serif" font-size="15" font-weight="700">Settle In</text>
  <text x="120" y="170" text-anchor="middle" fill="#57534e" font-family="system-ui, sans-serif" font-size="12.5">Desk setup, accounts,</text>
  <text x="120" y="188" text-anchor="middle" fill="#57534e" font-family="system-ui, sans-serif" font-size="12.5">&amp; welcome lunches</text>

  <circle cx="350" cy="126" r="14" fill="#d97706"/>
  <text x="350" y="76" text-anchor="middle" fill="#b45309" font-family="system-ui, sans-serif" font-size="13" font-weight="700">WEEK 2</text>
  <text x="350" y="100" text-anchor="middle" fill="#292524" font-family="system-ui, sans-serif" font-size="15" font-weight="700">Learn the Ropes</text>
  <text x="350" y="170" text-anchor="middle" fill="#57534e" font-family="system-ui, sans-serif" font-size="12.5">Shadow teammates</text>
  <text x="350" y="188" text-anchor="middle" fill="#57534e" font-family="system-ui, sans-serif" font-size="12.5">&amp; customer calls</text>

  <circle cx="580" cy="126" r="14" fill="#0d9488"/>
  <text x="580" y="76" text-anchor="middle" fill="#0f766e" font-family="system-ui, sans-serif" font-size="13" font-weight="700">WEEK 3</text>
  <text x="580" y="100" text-anchor="middle" fill="#292524" font-family="system-ui, sans-serif" font-size="15" font-weight="700">First Project</text>
  <text x="580" y="170" text-anchor="middle" fill="#57534e" font-family="system-ui, sans-serif" font-size="12.5">Lead your first</text>
  <text x="580" y="188" text-anchor="middle" fill="#57534e" font-family="system-ui, sans-serif" font-size="12.5">guided deliverable</text>

  <circle cx="800" cy="126" r="14" fill="#15803d"/>
  <text x="800" y="76" text-anchor="middle" fill="#166534" font-family="system-ui, sans-serif" font-size="13" font-weight="700">WEEK 4</text>
  <text x="800" y="100" text-anchor="middle" fill="#292524" font-family="system-ui, sans-serif" font-size="15" font-weight="700">30-Day Check-In</text>
  <text x="800" y="170" text-anchor="middle" fill="#57534e" font-family="system-ui, sans-serif" font-size="12.5">Review goals &amp; plan</text>
  <text x="800" y="188" text-anchor="middle" fill="#57534e" font-family="system-ui, sans-serif" font-size="12.5">months 2 and 3</text>
</svg>`;
}

function makeWorkPortalSvg(): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#0f172a"/>
  <rect x="0" y="0" width="252" height="720" fill="#111827"/>
  <text x="28" y="54" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="20" font-weight="700">Work Portal</text>
  <text x="28" y="76" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="13">Employee Self-Service</text>

  <rect x="20" y="104" width="212" height="44" rx="8" fill="#1e293b"/>
  <text x="40" y="132" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="15">My Profile</text>
  <rect x="20" y="160" width="212" height="44" rx="8" fill="#1e293b"/>
  <text x="40" y="188" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="15">Connected Apps</text>
  <rect x="20" y="216" width="212" height="46" rx="8" fill="#2563eb"/>
  <text x="40" y="245" fill="#ffffff" font-family="system-ui, sans-serif" font-size="15" font-weight="700">Account Security</text>
  <rect x="20" y="274" width="212" height="44" rx="8" fill="#1e293b"/>
  <text x="40" y="302" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="15">IT Helpdesk</text>

  <rect x="288" y="28" width="952" height="64" rx="12" fill="#1e293b" stroke="#334155" stroke-width="2"/>
  <text x="318" y="68" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="22" font-weight="700">Welcome back, Alex</text>
  <rect x="916" y="42" width="304" height="36" rx="18" fill="#0f172a" stroke="#475569"/>
  <text x="936" y="65" fill="#93c5fd" font-family="system-ui, sans-serif" font-size="13.5">alex.rivera@northstar-co.internal</text>

  <rect x="288" y="120" width="952" height="220" rx="14" fill="#1e293b" stroke="#334155" stroke-width="2"/>
  <text x="324" y="168" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="20" font-weight="700">Action Needed: Turn On Two-Step Sign-In</text>
  <text x="324" y="202" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="15">Protect your work email, calendar, and HR documents by pairing an authenticator app.</text>
  <rect x="324" y="238" width="280" height="44" rx="8" fill="#451a03" stroke="#f59e0b"/>
  <text x="344" y="266" fill="#fde68a" font-family="system-ui, sans-serif" font-size="14" font-weight="600">Status: Not yet enabled (Due Friday)</text>

  <rect x="288" y="368" width="460" height="288" rx="14" fill="#1e293b" stroke="#334155" stroke-width="2"/>
  <text x="324" y="416" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="18" font-weight="700">Your Signed-In Devices</text>
  <text x="324" y="464" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="15">Work Laptop (Chrome - Active now)</text>
  <text x="324" y="504" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="14">Office Wi-Fi - Chicago HQ</text>

  <rect x="780" y="368" width="460" height="288" rx="14" fill="#1e293b" stroke="#334155" stroke-width="2"/>
  <text x="816" y="416" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="18" font-weight="700">Quick Help</text>
  <text x="816" y="464" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="15">Setup takes about 2 minutes on any phone.</text>
  <text x="816" y="504" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="14">Need a hardware key instead? Contact IT.</text>
</svg>
`);
}

function makeTwoStepSettingsSvg(): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#0f172a"/>
  <rect x="0" y="0" width="252" height="720" fill="#111827"/>
  <text x="28" y="54" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="20" font-weight="700">Work Portal</text>
  <rect x="20" y="216" width="212" height="46" rx="8" fill="#2563eb"/>
  <text x="40" y="245" fill="#ffffff" font-family="system-ui, sans-serif" font-size="15" font-weight="700">Account Security</text>

  <rect x="288" y="40" width="952" height="632" rx="14" fill="#1e293b" stroke="#334155" stroke-width="2"/>
  <text x="332" y="96" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="24" font-weight="700">Two-Step Sign-In Protection</text>
  <text x="332" y="130" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="15">Require a 6-digit code from your phone whenever you sign in on a new device.</text>

  <rect x="332" y="178" width="860" height="96" rx="10" fill="#0f172a" stroke="#334155"/>
  <text x="360" y="220" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="18" font-weight="600">Enable Two-Step Sign-In</text>
  <text x="360" y="250" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="14">Works with Microsoft Authenticator, Google Authenticator, or Apple Passwords.</text>
  <rect x="1084" y="212" width="76" height="40" rx="20" fill="#2563eb"/>
  <circle cx="1140" cy="232" r="15" fill="#ffffff"/>

  <rect x="332" y="308" width="860" height="140" rx="10" fill="#292524" stroke="#d97706"/>
  <text x="360" y="346" fill="#fde68a" font-family="system-ui, sans-serif" font-size="16" font-weight="600">Personal Backup Code (Keep Private)</text>
  <rect x="348" y="372" width="420" height="44" rx="6" fill="#0f172a" stroke="#f59e0b"/>
  <text x="368" y="400" fill="#f8fafc" font-family="monospace" font-size="18">HELP-8824-R9T1-55QX</text>
  <text x="796" y="400" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="14">Use if you ever lose your phone</text>

  <rect x="952" y="580" width="240" height="50" rx="10" fill="#059669"/>
  <text x="1072" y="611" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="16" font-weight="700">Save Protection</text>
</svg>
`);
}

function textToBase64DataUrl(text: string, mimeType: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return `data:${mimeType};base64,${b64}`;
}

function makeExpenseTemplateAttachmentUrl(): string {
  const csv = [
    'Date,Merchant,Category,Tax Code,Amount,Notes',
    '2026-11-12,Grand Harbor Hotel,Lodging,T2 - Lodging 100%,642.50,2 nights itemized folio',
    '2026-11-12,Airport Taxi,Ground Transit,T1 - Transit 100%,58.00,Receipt attached',
    '2026-11-13,Riverfront Bistro,Client Meals,M1 - Meals 50%,164.00,3 attendees listed',
  ].join('\n');
  return textToBase64DataUrl(csv, 'text/csv');
}

export const STARTER_DEMOS: readonly StepGuideV1[] = [
  {
    schemaVersion: SCHEMA_VERSION,
    id: 'demo-expense-report',
    title: 'Submit a Travel Expense Report',
    subtitle:
      'An 8-step interactive guide covering receipts, hiding private info, zoom callouts, approval flow, and a final checklist.',
    author: 'Finance & Operations',
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-09T09:00:00.000Z',
    theme: 'paper-light',
    frameStyle: 'browser',
    defaultViewMode: 'tour',
    steps: [
      {
        id: 'step-01',
        kind: 'image',
        title: 'Open Expenses and start a new report',
        bodyMarkdown:
          'Sign in to **Northstar Expenses**, go to **My Reports**, and click **+ New Expense Report**. Notice how the employee email in the top-right is covered so it is permanently hidden when you share this guide.',
        media: {
          src: makeExpenseDashboardSvg(),
          mimeType: 'image/svg+xml',
          width: 1280,
          height: 720,
          alt: 'Northstar Expenses dashboard highlighting the New Expense Report button',
        },
        annotations: [
          {
            id: 'ann-01',
            type: 'hotspot',
            x: 8469,
            y: 2167,
            label: 'Click + New Expense Report',
            stepBadge: '1',
            advanceOnClick: true,
          },
          {
            id: 'ann-02',
            type: 'highlight',
            x: 7531,
            y: 1833,
            w: 1875,
            h: 667,
            color: 'amber',
          },
          {
            id: 'ann-03',
            type: 'redaction',
            x: 7188,
            y: 583,
            w: 2375,
            h: 500,
            mode: 'pixelate',
            strength: 7,
          },
        ],
      },
      {
        id: 'step-02',
        kind: 'image',
        title: 'Enter your trip details and cost center',
        bodyMarkdown:
          'Give your report a clear title (for example, the event name and city), enter your travel dates, and pick your team **Cost Center** so Finance routes it to the right budget.',
        media: {
          src: makeExpenseFormSvg(),
          mimeType: 'image/svg+xml',
          width: 1280,
          height: 720,
          alt: 'New Expense Report form showing trip dates, department, and Cost Center CC-4210',
        },
        annotations: [
          {
            id: 'ann-01',
            type: 'arrow',
            x1: 5200,
            y1: 5930,
            x2: 5880,
            y2: 5930,
            color: 'accent',
          },
          {
            id: 'ann-02',
            type: 'callout',
            x: 4100,
            y: 5300,
            text: 'Use CC-4210 for client travel',
          },
          {
            id: 'ann-03',
            type: 'hotspot',
            x: 8125,
            y: 8403,
            label: 'Continue to Receipts',
            stepBadge: '2',
            advanceOnClick: true,
          },
        ],
      },
      {
        id: 'step-03',
        kind: 'image',
        title: 'Attach your hotel receipt and hide private details',
        bodyMarkdown:
          'Upload your itemized hotel folio (PDF or photo) and check that the check-in dates and total match. Before sharing examples with teammates, cover personal card numbers and home addresses using **Hide Info**.',
        callout: {
          tone: 'warning',
          text: 'Never share personal credit card numbers or home addresses in team guides. Covered boxes below are permanently removed when exported.',
        },
        media: {
          src: makeExpenseReceiptSvg(),
          mimeType: 'image/svg+xml',
          width: 1280,
          height: 720,
          alt: 'Hotel receipt preview with personal card number and home billing address covered',
        },
        annotations: [
          {
            id: 'ann-01',
            type: 'redaction',
            x: 4688,
            y: 4944,
            w: 3516,
            h: 583,
            mode: 'solid',
            strength: 8,
          },
          {
            id: 'ann-02',
            type: 'redaction',
            x: 4688,
            y: 6000,
            w: 3047,
            h: 528,
            mode: 'pixelate',
            strength: 7,
          },
          {
            id: 'ann-03',
            type: 'hotspot',
            x: 8438,
            y: 8542,
            label: 'Save Receipt',
            stepBadge: '3',
            advanceOnClick: true,
          },
        ],
      },
      {
        id: 'step-04',
        kind: 'image',
        title: 'Double-check the tax code on each line item',
        bodyMarkdown:
          'Review every line item before moving on. Lodging and transit use **T1/T2 (100%)**, while client meals use **M1 (50%)**. Notice how the zoom magnifier highlights small labels so readers never have to squint.',
        media: {
          src: makeExpenseLineItemsSvg(),
          mimeType: 'image/svg+xml',
          width: 1280,
          height: 720,
          alt: 'Itemized expenses table with zoom magnifier over the Tax Code column',
        },
        annotations: [
          {
            id: 'ann-01',
            type: 'zoomLoupe',
            x: 6563,
            y: 3050,
            w: 1641,
            h: 2550,
            zoomFactor: 2.25,
          },
          {
            id: 'ann-02',
            type: 'highlight',
            x: 7469,
            y: 8167,
            w: 1875,
            h: 694,
            color: 'green',
          },
          {
            id: 'ann-03',
            type: 'hotspot',
            x: 8406,
            y: 8514,
            label: 'Save & Continue',
            stepBadge: '4',
            advanceOnClick: true,
          },
        ],
      },
      {
        id: 'step-05',
        kind: 'note',
        title: 'Check daily limits and trip currency',
        bodyMarkdown: [
          'Before submitting, confirm your receipts fall within standard company travel guidelines:',
          '',
          '| Expense Type | Standard Guideline | Receipt Required? |',
          '| :--- | :--- | :--- |',
          '| Hotel & Lodging | Up to $300 / night (major cities) | Always (itemized folio) |',
          '| Meals (Solo) | Up to $75 / day | Over $25 |',
          '| Client Dinners | List all attendee names | Always |',
          '| Airport Transit | Economy taxi, rail, or rideshare | Over $25 |',
        ].join('\n'),
        choices: [
          {
            id: 'ch-domestic',
            label: 'Domestic trip (same currency)',
            targetStepId: 'step-07',
          },
          {
            id: 'ch-intl',
            label: 'International trip (foreign currency)',
            targetStepId: 'step-06',
          },
        ],
        annotations: [],
      },
      {
        id: 'step-06',
        kind: 'note',
        title: 'International trips: confirm your exchange rate',
        bodyMarkdown: [
          'If any receipt is in EUR, GBP, CAD, or another foreign currency:',
          '',
          '- Select the **original receipt currency** in the portal rather than converting it manually.',
          '- Northstar automatically applies the bank rate for the transaction date.',
          '- For personal cards, attach a screenshot of the posted statement line if your bank charged a foreign transaction fee.',
        ].join('\n'),
        callout: {
          tone: 'tip',
          text: 'Foreign transaction fees are reimbursable - add them as a separate Bank Fee line item.',
        },
        annotations: [],
      },
      {
        id: 'step-07',
        kind: 'diagram',
        title: 'How your report gets approved and paid',
        bodyMarkdown:
          'Once you click Submit, your report moves through four automatic stages. Most approved reports are paid out on the very next payroll run.',
        diagramSvg: makeExpenseApprovalDiagramSvg(),
        annotations: [],
      },
      {
        id: 'step-08',
        kind: 'note',
        title: 'Final check before you submit',
        bodyMarkdown: [
          'Check off each item below before sending your report to your manager:',
          '',
          '- [x] Trip title, dates, and cost center match your approved travel',
          '- [x] Itemized receipts attached for all hotels and charges over $25',
          '- [ ] Attendee names listed on any client meals',
          '- [ ] Submitted within 14 days of returning',
        ].join('\n'),
        callout: {
          tone: 'tip',
          text: 'Click Export in the top bar to download an offline Interactive HTML guide, Word doc, or Print / PDF.',
        },
        widgets: [
          {
            id: 'wdg-expense-msg',
            type: 'templateText',
            title: 'Manager Approval Message',
            body: 'Hi {{Manager Name}},\n\nI submitted my travel expense report for {{Trip Dates}} with itemized receipts attached. Could you please review and approve when you have a moment?\n\nThanks!',
            placeholders: ['Manager Name', 'Trip Dates'],
          },
          {
            id: 'wdg-expense-csv',
            type: 'attachment',
            filename: 'travel-itemized-template.csv',
            mimeType: 'text/csv',
            sizeBytes: 244,
            dataUrl: makeExpenseTemplateAttachmentUrl(),
            description: 'Offline sample spreadsheet for multi-leg trips',
          },
        ],
        annotations: [],
      },
    ],
  },
  {
    schemaVersion: SCHEMA_VERSION,
    id: 'demo-new-hire-handbook',
    title: 'New Hire First-Week Welcome Guide',
    subtitle:
      'A friendly, printable onboarding handbook with checklists, key contacts, and a 30-day roadmap.',
    author: 'People & Workplace',
    createdAt: '2026-12-03T10:15:00.000Z',
    updatedAt: '2026-12-09T10:15:00.000Z',
    theme: 'warm-editorial',
    frameStyle: 'minimal',
    defaultViewMode: 'guide',
    steps: [
      {
        id: 'step-01',
        kind: 'note',
        title: 'Your Day 1 checklist',
        bodyMarkdown: [
          'Welcome to the team! Take your first day at a relaxed pace and check off these essentials as you go:',
          '',
          '- [x] Pick up your office badge and welcome kit at reception',
          '- [x] Meet your onboarding buddy for a quick coffee and tour',
          '- [ ] Adjust your desk, chair, and monitor height for comfort',
          '- [ ] Check your calendar for Thursday\'s team welcome lunch',
        ].join('\n'),
        annotations: [],
      },
      {
        id: 'step-02',
        kind: 'note',
        title: 'Who to ask for help',
        bodyMarkdown: [
          'Not sure who handles what? Keep this quick directory handy during your first month:',
          '',
          '| What you need | Team | Best way to reach them |',
          '| :--- | :--- | :--- |',
          '| Payroll, benefits, or time off | People Ops | `#ask-people` or `people@company.com` |',
          '| Office badge, keys, or supplies | Workplace Team | Front desk (Floor 4) |',
          '| Laptop, Wi-Fi, or app access | IT Helpdesk | `#it-help` or Help Portal |',
          '| Role goals & team priorities | Your Manager | Weekly 1:1 check-in |',
        ].join('\n'),
        callout: {
          tone: 'tip',
          text: 'No question is too small in your first 30 days - your onboarding buddy is always happy to help.',
        },
        annotations: [],
      },
      {
        id: 'step-03',
        kind: 'diagram',
        title: 'Your first 30 days at a glance',
        bodyMarkdown:
          'We structure your first month so you have plenty of time to meet people and learn the context before taking on big projects.',
        diagramSvg: makeNewHireRoadmapSvg(),
        annotations: [],
      },
      {
        id: 'step-04',
        kind: 'note',
        title: 'Book intro chats and claim your setup budget',
        bodyMarkdown: [
          'Two easy wins before the end of Week 1:',
          '',
          '1. **Schedule three 15-minute intro chats** with teammates outside your immediate group to learn how teams work together.',
          '2. **Use your $400 workspace budget** for a comfortable headset, desk lamp, or home-office accessories, then submit the receipt in the Expenses portal.',
        ].join('\n'),
        callout: {
          tone: 'info',
          text: 'Tip: Export this handbook as a single offline HTML file or Word document to attach directly to new-hire welcome emails.',
        },
        widgets: [
          {
            id: 'wdg-nh-faq',
            type: 'accordion',
            items: [
              {
                id: 'acc-benefits',
                title: 'When do health benefits and commuter perks start?',
                bodyMarkdown:
                  'Coverage begins on your **first day of employment**. Enrollment instructions arrive in your work inbox by Day 2.',
              },
              {
                id: 'acc-ergo',
                title: 'What qualifies under the $400 workspace budget?',
                bodyMarkdown:
                  'Monitors, ergonomic chairs, keyboards, headsets, and desk lighting all qualify. Submit receipts under **Home Office Setup**.',
              },
            ],
          },
          {
            id: 'wdg-nh-links',
            type: 'links',
            heading: 'Quick Links',
            items: [
              {
                id: 'lnk-people',
                label: 'Email People Ops',
                url: 'mailto:people@northstar-co.example',
              },
              {
                id: 'lnk-handbook',
                label: 'Step Guide Studio',
                url: 'https://stepguide.studio',
              },
            ],
          },
        ],
        annotations: [],
      },
    ],
  },
  {
    schemaVersion: SCHEMA_VERSION,
    id: 'demo-work-account-security',
    title: 'Set Up Two-Step Sign-In for Your Work Account',
    subtitle:
      'An everyday IT self-service guide to protecting your work login with an authenticator app.',
    author: 'IT Helpdesk',
    createdAt: '2026-12-02T14:30:00.000Z',
    updatedAt: '2026-12-09T14:30:00.000Z',
    theme: 'midnight-slate',
    frameStyle: 'window',
    defaultViewMode: 'tour',
    steps: [
      {
        id: 'step-01',
        kind: 'image',
        title: 'Open Account Security in the Work Portal',
        bodyMarkdown:
          'Sign in to your **Work Portal** and select **Account Security** in the left menu. Setup takes about 2 minutes and keeps your work email and files protected.',
        media: {
          src: makeWorkPortalSvg(),
          mimeType: 'image/svg+xml',
          width: 1280,
          height: 720,
          alt: 'Work Portal dashboard highlighting Account Security in the left navigation',
        },
        annotations: [
          {
            id: 'ann-01',
            type: 'hotspot',
            x: 984,
            y: 3319,
            label: 'Click Account Security',
            stepBadge: '1',
            advanceOnClick: true,
          },
          {
            id: 'ann-02',
            type: 'highlight',
            x: 156,
            y: 3000,
            w: 1656,
            h: 639,
            color: 'amber',
          },
          {
            id: 'ann-03',
            type: 'redaction',
            x: 7156,
            y: 583,
            w: 2375,
            h: 500,
            mode: 'pixelate',
            strength: 7,
          },
        ],
      },
      {
        id: 'step-02',
        kind: 'image',
        title: 'Turn on Two-Step Sign-In and save your backup code',
        bodyMarkdown:
          'Switch **Enable Two-Step Sign-In** to On, pair your authenticator app, store your personal backup code somewhere safe, and click **Save Protection**.',
        callout: {
          tone: 'warning',
          text: 'Never share personal backup codes in screenshots. Covered areas are permanently erased before export.',
        },
        media: {
          src: makeTwoStepSettingsSvg(),
          mimeType: 'image/svg+xml',
          width: 1280,
          height: 720,
          alt: 'Two-Step Sign-In settings screen with toggle, covered backup code, and Save Protection button',
        },
        annotations: [
          {
            id: 'ann-01',
            type: 'arrow',
            x1: 7700,
            y1: 3222,
            x2: 8380,
            y2: 3222,
            color: 'amber',
          },
          {
            id: 'ann-02',
            type: 'redaction',
            x: 2719,
            y: 5167,
            w: 3281,
            h: 611,
            mode: 'solid',
            strength: 8,
          },
          {
            id: 'ann-03',
            type: 'hotspot',
            x: 8375,
            y: 8403,
            label: 'Save Protection',
            stepBadge: '2',
            advanceOnClick: true,
          },
        ],
      },
      {
        id: 'step-03',
        kind: 'note',
        title: 'Confirm everything works smoothly',
        bodyMarkdown: [
          'Before closing the portal, verify these three quick checks:',
          '',
          '- [x] Your phone authenticator app shows a 6-digit code for your work email',
          '- [x] Your personal backup code is stored in your company password manager',
          '- [ ] You tested signing in once from a fresh browser tab',
        ].join('\n'),
        annotations: [],
      },
      {
        id: 'step-04',
        kind: 'note',
        title: 'Quick troubleshooting & IT Helpdesk',
        bodyMarkdown: [
          'Running into a snag? Here is what to do:',
          '',
          '| Situation | What to do |',
          '| :--- | :--- |',
          '| Switching to a new phone | Set up your new phone in **Account Security** before wiping the old one |',
          '| Code says invalid | Check that automatic date & time is turned on in your phone settings |',
          '| Lost phone or locked out | Use your saved backup code, or call IT Helpdesk at ext. 4400 |',
        ].join('\n'),
        callout: {
          tone: 'info',
          text: 'Prefer a USB security key instead of a phone app? Request one anytime from IT Helpdesk.',
        },
        widgets: [
          {
            id: 'wdg-sec-quiz',
            type: 'quiz',
            question: 'What should you do before wiping or trading in your old phone?',
            options: [
              {
                id: 'opt-transfer',
                label: 'Pair your new phone in Account Security first',
              },
              {
                id: 'opt-wipe',
                label: 'Factory reset the old phone immediately',
              },
              {
                id: 'opt-share',
                label: 'Email your backup code to a coworker',
              },
            ],
            correctOptionId: 'opt-transfer',
            explanation:
              'Setting up the new authenticator while you still have your old device prevents a temporary account lockout.',
          },
          {
            id: 'wdg-sec-faq',
            type: 'accordion',
            items: [
              {
                id: 'acc-sync',
                title: 'Why is my 6-digit code rejected?',
                bodyMarkdown:
                  'Authenticator codes depend on accurate clock time. Enable **Automatic Date & Time** in your phone settings and try the next code.',
              },
            ],
          },
        ],
        annotations: [],
      },
    ],
  },
];
