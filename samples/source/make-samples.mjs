// Generates the sample PDFs in samples/ from HTML (fictional company, made-up figures).
// Usage: node samples/source/make-samples.mjs <path-to-playwright-module>
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const playwrightPath = process.argv[2];
if (!playwrightPath) throw new Error('Pass the path to a playwright install');
const { chromium } = await import(pathToFileURL(path.resolve(playwrightPath, 'index.mjs')).href);

function handbook({ version, basicPremium, plusPremium, roomRent, waitingDays, effective }) {
  const css = `
    body { font-family: Arial, sans-serif; font-size: 11pt; line-height: 1.45; color: #111; }
    h1 { font-size: 22pt; margin: 0 0 6px; } h2 { font-size: 15pt; margin: 22px 0 6px; }
    table { border-collapse: collapse; width: 100%; margin: 8px 0 12px; font-size: 10pt; }
    th, td { border: 1px solid #999; padding: 5px 8px; text-align: left; }
    .page { page-break-after: always; }`;
  const claimsRows = Array.from({ length: 24 }, (_, i) => {
    const city = ['Bengaluru', 'Chennai', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune'][i % 6];
    return `<tr><td>${city} Hospital ${i + 1}</td><td>${city}</td><td>${i % 3 === 0 ? 'Yes' : 'No'}</td><td>${(i % 4) + 2} hours</td></tr>`;
  }).join('');
  return `<html><head><style>${css}</style></head><body>
  <div class="page">
    <h1>Northwind Health Cover: Member Handbook</h1>
    <p>Version ${version}. Effective from ${effective}. This handbook explains what your Northwind Health Cover plan pays for, how to make a claim, and the limits that apply. It applies to all members enrolled through an employer group scheme.</p>
    <h2>1. Plans and premiums</h2>
    <p>Northwind offers two plans. Premiums are charged per member per year and include GST.</p>
    <table><tr><th>Plan</th><th>Annual premium</th><th>Sum insured</th><th>Room rent limit</th></tr>
      <tr><td>Basic</td><td>Rs. ${basicPremium}</td><td>Rs. 3,00,000</td><td>Rs. ${roomRent} per day</td></tr>
      <tr><td>Plus</td><td>Rs. ${plusPremium}</td><td>Rs. 10,00,000</td><td>Single private room</td></tr></table>
    <h2>2. Waiting periods</h2>
    <p>A waiting period of ${waitingDays} days applies to all illnesses from the date your cover starts, except accidents, which are covered from day one. Pre-existing conditions are covered after 2 years of continuous cover.</p>
  </div>
  <div class="page">
    <h2>3. What is not covered</h2>
    <p>The plan does not pay for cosmetic surgery, dental treatment unless caused by an accident, spectacles and contact lenses, or treatment taken outside India. Maternity expenses are covered only under the Plus plan, up to Rs. 50,000 per delivery, after a waiting period of 9 months.</p>
    <h2>4. Making a claim</h2>
    <p>For cashless treatment, show your Northwind card at a network hospital at least 48 hours before a planned admission. For emergencies, the hospital must inform Northwind within 24 hours of admission. For reimbursement claims, submit the claim form, original bills and the discharge summary within 30 days of discharge.</p>
  </div>
  <div>
    <h2>5. Network hospitals</h2>
    <p>The table below lists network hospitals, whether they offer cashless treatment, and the typical time to approve a cashless request.</p>
    <table><tr><th>Hospital</th><th>City</th><th>Cashless</th><th>Approval time</th></tr>${claimsRows}</table>
  </div>
  </body></html>`;
}

const browser = await chromium.launch();
const page = await browser.newPage();
for (const v of [
  { version: '1.0', basicPremium: '8,400', plusPremium: '14,900', roomRent: '3,000', waitingDays: 30, effective: '1 April 2026', file: 'v1/northwind-handbook.pdf' },
  { version: '2.0', basicPremium: '9,200', plusPremium: '15,800', roomRent: '4,000', waitingDays: 15, effective: '1 October 2026', file: 'v2/northwind-handbook.pdf' },
]) {
  await page.setContent(handbook(v));
  const pdf = await page.pdf({
    format: 'A4',
    margin: { top: '22mm', bottom: '20mm', left: '16mm', right: '16mm' },
    displayHeaderFooter: true,
    headerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#666">Northwind Health Cover - Member Handbook</div>',
    footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#666">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
  });
  writeFileSync(new URL(`../${v.file}`, import.meta.url), pdf);
  console.log('wrote', v.file);
}
await browser.close();
