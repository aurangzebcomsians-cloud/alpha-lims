#!/usr/bin/env python3
# Builds guide.html (then Chrome prints it to PDF). Usage: python3 docs/guide/build.py
import html, os, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
VERSION = os.environ.get('GUIDE_VERSION', '1.0')
chapters = []
def ch(num, title, body): chapters.append((num, title, body))
def fig(name, cap, cls=''):
    return f'<figure class="{cls}"><img src="imgj/{name}.jpg"><figcaption>{html.escape(cap)}</figcaption></figure>'
def steps(*items): return '<ol class="steps">' + ''.join(f'<li>{i}</li>' for i in items) + '</ol>'
def ul(*items): return '<ul>' + ''.join(f'<li>{i}</li>' for i in items) + '</ul>'
def tip(t): return f'<div class="tip"><b>Tip</b> {t}</div>'
def note(t): return f'<div class="note"><b>Good to know</b> {t}</div>'
def table(head, rows, cls=''):
    return f'<table class="t {cls}"><thead><tr>' + ''.join(f'<th>{h}</th>' for h in head) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in rows) + '</tbody></table>'

# ---------------------------------------------------------------- 1
ch('1', 'Welcome to Alpha', f'''
<p class="lead">Alpha is a Laboratory Information Management System (LIMS) for a geophysical and materials-testing laboratory. It follows the life of every job from the first customer enquiry to the cash in the bank, and ties every field survey and lab test to the calibrated instrument that produced it.</p>
{fig('dashboard','The home dashboard: your work queue, key numbers and progress at a glance.')}
<h3>What Alpha does for you</h3>
{ul('<b>Sales:</b> customers, contacts, projects, enquiries, quotations with revisions, customer confirmations (contract review).',
 '<b>Delivery:</b> orders, services (activities) scheduled and performed by your crew, field reports, drilling, technical reports with a check-and-approve cycle, signed delivery receipts.',
 '<b>Laboratory:</b> sample registration, chain of custody, tests and results with pass/fail limits, concrete crushing, in-situ field tests, disposal, non-conformances.',
 '<b>Equipment:</b> an equipment register with calibration and maintenance schedules, a booking guard (an expired instrument cannot be assigned), instrument data capture and a field data library.',
 '<b>Finance:</b> bills of quantity, finance approval, tax invoices with QR code, payments and receivables ageing.',
 '<b>Management:</b> 14 analytic dashboards, a Report centre with 34 printable reports, and a complete audit trail.')}
<h3>Signing in</h3>
{steps('Open the Alpha address in any modern browser (Chrome, Edge, Safari, Firefox) on a PC, tablet or phone.', 'Type your user name and password, then press <b>Sign in</b>. On the demo copy press <b>Fill demo login</b>.', 'Pick a colour theme with the small dots at the top right of the sign-in page - your choice is remembered.')}
{fig('login','The sign-in page.','half')}
<h3>Demo accounts</h3>
{table(['User name','Role','What it can do'],[
 ['demo','Administrator','Everything, including settings, users and permissions'],
 ['manager.demo','Department Manager','Approves quotations, reports, deliveries and confirmations; records payments; manages masters'],
 ['checker.demo','Technical Checker','Checks quotations and reports; reviews lab results'],
 ['engineer.demo','Engineer','Creates and edits records, prepares bills of quantity'],
 ['finance.demo','Finance','Approves bills of quantity, issues tax invoices, records payments'],
 ['viewer.demo','Read-only','Can look at everything but change nothing']])}
<p>All demo accounts use the password <b>Alpha@2026</b>. Change it under <i>Administration &rarr; Users</i> before using Alpha for real work. If two-factor is on for your account, Alpha then asks for the 6-digit code from your authenticator app.</p>
''')

# ---------------------------------------------------------------- 2
ch('2', 'Finding your way around', f'''
<p class="lead">Alpha is organised the way the laboratory works. Everything you need is in the left-hand menu, one click away, and every page looks and behaves the same.</p>
<h3>The menu groups</h3>
{table(['Group','What is inside'],[
 ['Overview','Dashboard, My tasks, Incomplete activities, Complete activities'],
 ['Clients &amp; sales','Customers, Contacts, Projects (with Completed / Incomplete views), Inquiries, Quotations, Confirmations, Email campaigns'],
 ['Project delivery','Orders &amp; activities, Activity board, Crew calendar, Planning list, Field reports, Drilling, Drilling analysis, Design parameters, Reports, Deliveries'],
 ['Laboratory','Samples, Results review, Lab orders, Daily program, Concrete crushing, Field tests (sand cone, density gauge, nuclear gauge, pours, asphalt), Mix analysis, Disposal, Sample preferences, Material sources'],
 ['Equipment &amp; data','Equipment register, Calibration schedule and records, Maintenance plan, Instrument hub, Field data library'],
 ['Approvals &amp; quality','Quotation approvals, Report approvals, Quality control (non-conformances)'],
 ['Finance','Financial transactions (bills of quantity, tax invoices, payments, receivables), Tax invoices'],
 ['Fleet','Vehicles, Fuel log'],
 ['Reports','The Report centre and your saved reports'],
 ['Analytics','Seven dashboards for quotations, approvals, orders, scheduling, sales, reporting and approval analysis'],
 ['Library &amp; help','My files, Archive, Deep search, Help centre, Updates &amp; backup'],
 ['Administration','Employees, service catalogue, masters, lookups, users, permissions, audit log, settings, preferences']])}
<p>Click a group heading to open or close it. Use <b>Collapse</b> at the bottom of the menu to turn it into a slim icon rail. On a phone the menu becomes a bottom bar with the five most used areas plus <b>Menu</b>.</p>
<h3>Search, notifications and shortcuts</h3>
{ul('<b>Search everything:</b> press <kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>&#8984;</kbd>+<kbd>K</kbd> on Mac) or click the search bar. Type a customer, project, quotation number, sample code or a page name and press Enter.',
 '<b>Bell:</b> shows what needs your attention (overdue samples, instruments due for calibration, items waiting for your approval). Click an item to jump straight to it.',
 '<b>+ button:</b> quick-create menu for the most common records.',
 '<b>Menu search:</b> the "Find a module" box filters the left-hand menu.')}
{fig('search','Search everything from any page with Ctrl/Cmd + K.','half')}
<h3>Make it yours</h3>
<p>Click the palette icon at the top right. You can choose a colour theme, <b>Light / Dark / Auto</b> mode, a coloured header, <b>row density</b> (comfortable or compact) and the navigation layout (modern sidebar or the classic ribbon). There is also an optional <b>Glass</b> surface style that places frosted panels over a landscape background.</p>
<div class="two">{fig('glass','Glass surface style (optional).')}{fig('dark','Dark mode.')}</div>
<h3>Using the data tables</h3>
<p>Every list in Alpha is a smart table:</p>
{ul('<b>Quick find</b> searches every column at once.','Type in the <b>filter row</b> under a heading. On number columns you can type <code>&gt; 100</code> or <code>&lt;= 5000</code>.','Click a column heading to sort; click again to reverse.','Status columns have a drop-down filter. <b>Clear filters</b> resets everything.','<b>Export CSV</b> downloads exactly what you see. <b>Print</b> prints all filtered rows with a company header; choose "Save as PDF" in the print dialog to keep a PDF copy.','The bottom bar shows the number of records and lets you page or show all.')}
''')

# ---------------------------------------------------------------- 3
ch('3', 'The job from enquiry to payment', f'''
<p class="lead">Every job follows the same path. Each step creates the record the next step needs, so nothing is typed twice.</p>
<div class="flow">
 <div class="fs">1<b>Customer &amp; project</b><small>who and where</small></div><div class="fa">&rarr;</div>
 <div class="fs">2<b>Quotation</b><small>price offer</small></div><div class="fa">&rarr;</div>
 <div class="fs">3<b>Confirmation</b><small>customer says yes</small></div><div class="fa">&rarr;</div>
 <div class="fs">4<b>Order</b><small>services to perform</small></div>
</div>
<div class="flow">
 <div class="fs">5<b>Field / lab work</b><small>crew + instruments</small></div><div class="fa">&rarr;</div>
 <div class="fs">6<b>Report</b><small>check, approve</small></div><div class="fa">&rarr;</div>
 <div class="fs">7<b>Delivery</b><small>signed receipt</small></div><div class="fa">&rarr;</div>
 <div class="fs">8<b>Invoice &amp; payment</b><small>BoQ, tax invoice</small></div>
</div>
{table(['Step','Where','What happens','Who'],[
 ['1','Clients &amp; sales &rarr; Customers, Projects','Register the customer once, then a project for each job site.','Engineer'],
 ['2','Clients &amp; sales &rarr; Quotations','Pick services from the catalogue, set quantities and prices, then Submit for approval. A checker checks it, a manager gives final approval. Revise or copy it later if needed.','Engineer, Checker, Manager'],
 ['3','Clients &amp; sales &rarr; Confirmations','When the customer sends a purchase order, record it (from the quotation or directly). A second person does the contract review and approves.','Engineer, Manager'],
 ['4','Project delivery &rarr; Orders &amp; activities','Create the order and add services from the confirmation. You can never register more than the customer confirmed.','Engineer'],
 ['5','Orders &amp; activities, Board, Crew calendar','Schedule each activity, assign the crew and the instrument (Alpha checks calibration and double-booking), then record the actual work.','Engineer, Crew'],
 ['6','Reports, Report approvals','Create the technical report for each performed activity, submit it; the checker checks, the manager approves and the report gets a QR verification code.','Engineer, Checker, Manager'],
 ['7','Deliveries','Hand the approved reports to the customer with a delivery receipt; attach the signed copy and approve the delivery.','Engineer, Manager'],
 ['8','Finance','Prepare the Bill of Quantity from completed work, finance approves it, issue the tax invoice, record payments.','Engineer, Finance']])}
{note('Alpha shows you where each project stands. Open <i>Clients &amp; sales &rarr; Projects</i>: every project has a status (Completed, In progress, Not started, Opportunity) and a progress bar. Open one to see its <b>journey</b> and a <b>What is left</b> list.')}
{fig('project-detail','A project page: the journey tracker shows the eight steps and what is still outstanding.')}
''')

# ---------------------------------------------------------------- 4
ch('4', 'Clients &amp; sales', f'''
<h2 class="h2">4.1 Customers</h2>
<p>Customers are the companies you quote and invoice. Open <i>Clients &amp; sales &rarr; Customers</i>.</p>
{fig('customers','The customer list - filter by any column; click a row to open the customer.')}
{steps('Press <b>Add customer</b>.','Fill in the name, Arabic name, legal name, type (contractor, consultant, owner, governmental, private, supplier), location, country and city. Fields marked with a red star are required.','Set the commercial terms: payment terms, default discount, credit limit and VAT profile.','If you will issue tax invoices, also fill the national-address fields and tick <b>Has identity</b> to enter the tax and commercial registration numbers.','Press <b>Save</b>. Add the customer&rsquo;s contacts on the customer page.')}
{fig('customer-form','The Add customer form.')}
{fig('customer-detail','A customer page with contacts, terms, address and linked projects.')}
{tip('Tick <b>Restrict quotations / orders / deliveries</b> on a customer to stop new work when they exceed their credit limit.')}
<h2 class="h2">4.2 Contacts</h2>
<p>Contacts belong to a customer or to a single project. They are offered when you create quotations, confirmations and deliveries. A mobile number and an e-mail are the minimum.</p>
{fig('contacts','All contacts in one list.','half')}
<h2 class="h2">4.3 Projects</h2>
<p>A project is the job site or contract a customer asks you to survey. Quotations and orders hang off a project.</p>
{fig('projects','The project list with status chips and progress bars.')}
{steps('Press <b>Add project</b> and choose the customer who will be invoiced.','Enter the project name, location (with coordinates if you have them), region, project type, size and expected value.','Add the parties (owner, consultant, contractor) so they appear on reports.','Leave <b>Opportunity</b> ticked while the work is not yet won.','Save. The project code is created automatically.')}
{fig('project-form','Add or edit a project.')}
<p>The tabs on the Projects page filter the list: <b>All</b>, <b>Incomplete</b>, <b>In progress</b>, <b>Not started</b>, <b>Opportunities</b> and <b>Completed</b>. The menu also has direct <i>Completed projects</i> and <i>Incomplete projects</i> entries.</p>
{fig('projects-completed','Completed projects: all work performed, approved, delivered and invoiced.')}
<h2 class="h2">4.4 Inquiries</h2>
<p>Log every request that comes in (by e-mail, phone or tender portal) with a response date. When you create the quotation from it, the inquiry is marked <i>quoted</i>.</p>
{fig('inquiries','Inquiry register.','half')}
<h2 class="h2">4.5 Quotations</h2>
<p>A quotation is your price offer. Its number is created automatically from its category (for example <code>ALP-Q-26-00012</code>) and keeps the same number across revisions.</p>
{fig('quotations','The quotation list. The status chip shows where each quotation is in the approval cycle.')}
{steps('Press <b>New quotation</b> (or use the + button). Choose the category and the project; contact, currency, VAT, validity and terms fill in from the customer.','On <b>Quote lines</b> press <b>Add services</b>. Search the catalogue, tick the services, set quantity and unit price (or tick <b>Price only</b> if the quantity is open) and insert them. Extra charges such as mobilisation are lines too.','Check the totals: discount and VAT are calculated for you.','Press <b>Save</b>, then <b>Submit for approval</b>. The quotation is locked.','The checker presses <b>Check</b>; the manager presses <b>Approve</b>. A declined quotation comes back to you with the reason.','Print the approved quotation (<b>Print</b> button) and send it to the customer.')}
{fig('quotation-detail','An approved quotation with its lines and approval history.')}
{table(['Status','Meaning','What you can do'],[
 ['Draft','Being prepared','Edit, delete, submit'],
 ['Checking','Waiting for the checker','Nothing (locked) - the checker may decline'],
 ['Approval','Checked, waiting for the manager','Nothing (locked)'],
 ['Approved','Ready to send to the customer','Print, Revise, Create copy, Confirm'],
 ['Declined','Sent back with a reason','Edit and submit again'],
 ['Part confirmed / Confirmed','The customer has confirmed some or all lines','Create orders']])}
{note('<b>Revise</b> creates revision 1, 2, ... of the same quotation when the customer asks for changes. <b>Create copy</b> makes a new quotation (new number) for another project with the same lines.')}
<h2 class="h2">4.6 Confirmations (contract review)</h2>
<p>A confirmation records that the customer accepted the offer (purchase order, contract or e-mail). The services and quantities on it are the only things you may register on orders.</p>
{fig('confirmations','The confirmation list.')}
{steps('Open an approved quotation and press <b>Confirm</b>. Tick the lines the customer confirmed and adjust quantities if they accepted less.','Enter the PO or contract number and the date; attach the PO copy with the <b>Files</b> button.','For a customer who pays cash and wants no quotation, use <b>Add direct confirmation</b> and choose the services yourself.','A second person opens the confirmation, checks the attachment, the header and the lines, and presses <b>Approve</b> (the ISO contract review). A manager can cancel an approval to correct it.')}
<h2 class="h2">4.7 Quotation approvals</h2>
<p>Managers and checkers see their queue under <i>Approvals &amp; quality &rarr; Quotation approvals</i>: only quotations that need <i>their</i> action are shown. Open one, read it, then Check, Approve or Decline with a comment.</p>
{fig('quote-approvals','The approval queue.')}
''')

# ---------------------------------------------------------------- 5
ch('5', 'Project delivery', f'''
<h2 class="h2">5.1 Orders &amp; activities</h2>
<p>An order is the work package for a confirmed job. Each line on an order is an <b>activity</b> (for example "ERT survey - 500 m"). Activities are what your crew performs and what gets reported and invoiced.</p>
{fig('orders','The order list with progress for each order.')}
{steps('Open <i>Project delivery &rarr; Orders &amp; activities</i> and press <b>New order</b>. Choose the category and the project.','On the order press <b>Add services</b>. Alpha lists the confirmed services with the quantity still available. Tick them, enter the quantity for this phase and optionally a schedule. You cannot exceed the confirmed quantity; register the rest later as another phase.','Each activity gets its own report number automatically.')}
{fig('order-detail','An order page: all activities with schedule, crew, report and billing status.')}
<h3>Planning and performing an activity</h3>
{steps('Click an activity to open it. Under <b>Plan</b> set the scheduled start and end, the person assigned and the expected report date.','Pick the instrument. Alpha only offers instruments that are within calibration and free on those dates; a double-booking is refused.','When the survey is done, fill in <b>Actual work</b>: start, completion and the actual quantity - this is the quantity that goes on the invoice.','Instruments that stream data can attach a dataset to the activity automatically (see chapter 7).')}
{tip('Select several activities and use <b>Set dates</b> to schedule or complete them in one go.')}
<h2 class="h2">5.2 Activity board, Crew calendar and Planning list</h2>
<p>Three views of the same activities:</p>
{ul('<b>Activity board:</b> cards in columns by stage (registered, scheduled, performed, report in review, ...).','<b>Crew calendar:</b> a timeline of who is where; overdue work is highlighted; drag-free, click to open.','<b>Planning list:</b> a sortable list for planners with the date and crew columns.')}
{fig('board','Activity board.')}
{fig('schedule','Crew calendar.')}
<h2 class="h2">5.3 Field reports, drilling and design parameters</h2>
{ul('<b>Field reports:</b> the daily site report - shift, crew, weather, quantity done, equipment notes, progress, issues and safety notes, with its own approval.','<b>Drilling:</b> borehole register with planned and drilled depth, method, rig, driller and water level.','<b>Drilling analysis:</b> productivity and depth analysis across boreholes.','<b>Design parameters:</b> the recommended geotechnical values per project with their basis and status.')}
{fig('drilling','Drilling tasks.','half')}
<h2 class="h2">5.4 Reports and report approval</h2>
<p>A <b>report</b> is the technical document for one performed activity.</p>
{steps('Open <i>Project delivery &rarr; Reports</i> (or open the activity) and press <b>Create report</b> for a performed activity. Enter the title, date and the summary of findings; attach the combined report file.','Press <b>Submit</b>. The report goes to the checker.','The checker opens it from <i>Report approvals</i> and presses <b>Check</b> (or <b>Decline</b> with a reason). The manager then gives <b>Final approval</b>.','An approved report is stamped with the approver, the date and a <b>QR verification code</b>. Anyone can scan the code to confirm the report is genuine.')}
{fig('reports','The report register with its status chain: created, submitted, checked, approved.')}
{fig('report-approvals','Report approvals queue.')}
<h2 class="h2">5.5 Deliveries</h2>
<p>A delivery records that approved reports were handed to the customer.</p>
{steps('Open <i>Project delivery &rarr; Deliveries</i> and press <b>New delivery</b>. Choose the project, the contact, who delivered and how (hand, courier, e-mail, WhatsApp).','Press <b>Add selected</b> to pick the approved reports that have not been delivered yet.','Print the <b>delivery receipt</b> (or Create PDF) for the customer to sign.','When the signed copy comes back, attach it to the delivery and press <b>Approve</b> - the delivery is closed and the reports show as delivered.')}
{fig('deliveries','The delivery register.')}
''')

# ---------------------------------------------------------------- 6
ch('6', 'Laboratory', f'''
<h2 class="h2">6.1 Samples and chain of custody</h2>
<p>Every sample gets a unique code and a full history from collection to disposal.</p>
{fig('samples','The sample register with status and due dates.')}
{steps('Open <i>Laboratory &rarr; Samples</i> and press <b>Register sample</b>.','Choose the project, sample type, source reference, depth, container, quantity, storage location and who collected and received it. Add the tests required from the test library.','Alpha prints the sample label and a <b>chain-of-custody form</b>. Every hand-over is recorded.','The status moves through registered, in storage, in testing, tested, reviewed, then returned or disposed.')}
{fig('sample-detail','A sample page: details, tests, custody history and QR label.')}
<h2 class="h2">6.2 Results and review</h2>
<p>Analysts enter results against each test; Alpha compares them with the specification limits and flags <b>Pass</b> or <b>Fail</b> automatically. A reviewer then approves them under <i>Results review</i> (a different person from the analyst).</p>
{fig('lab-review','Results review.')}
<h2 class="h2">6.3 Concrete crushing, field tests and mix analysis</h2>
{ul('<b>Concrete crushing:</b> register cube/cylinder specimens, enter crushing loads, and Alpha calculates strength and compares it with the specified grade.','<b>Field tests:</b> sand cone, soil density gauge, nuclear density gauge, fresh-concrete pours and asphalt monitoring, each with its calculator and specification check.','<b>Mix analysis:</b> compare trial mixes and strengths.')}
{fig('concrete','Concrete crushing: testing and reporting.')}
{fig('field-tests','An in-situ density test sheet with automatic calculation.')}
<h2 class="h2">6.4 Disposal and sample preferences</h2>
<p>The <b>Disposal program</b> lists samples whose retention period has ended; <b>Dispose samples</b> records disposal with a signature. <b>Sample preferences</b> holds default storage and retention rules; <b>Material sources</b> is the list of quarries and suppliers.</p>
<h2 class="h2">6.5 Quality control (non-conformances)</h2>
<p>Raise a non-conformance (NCR) from anywhere with its severity, owner and due date; record root cause, corrective and preventive action; close it after checking effectiveness.</p>
{fig('quality','The quality register.','half')}
''')

# ---------------------------------------------------------------- 7
ch('7', 'Equipment &amp; instrument data', f'''
<h2 class="h2">7.1 Equipment register</h2>
<p>Every instrument has a record with asset tag, model, serial, custodian, location, the survey methods it supports and its calibration and maintenance state.</p>
{fig('equipment','The equipment register with calibration status chips (valid, due soon, overdue).')}
{fig('equipment-detail','An instrument page: calibration, maintenance, usage and data tabs.')}
<h3>Calibration and maintenance</h3>
{ul('<b>Calibration schedule</b> shows what is due and when; <b>Calibration records</b> keeps every certificate with the result; <b>Maintenance plan</b> does the same for servicing.','Press <b>Record calibration</b> on an instrument, enter the certificate, date, provider and result. Alpha calculates the next due date from the frequency.','An instrument whose calibration has expired is blocked from new assignments and marked <i>out of service</i>; when you record a passing calibration it returns to service.','Print the <b>equipment label</b>: a sticker with a QR code that opens the instrument record when scanned.')}
{fig('calibration','Calibration schedule.')}
<h3>Linking instruments to activities</h3>
<p>When you plan an activity Alpha shows only suitable instruments. It checks the survey method, the calibration status on the date of the work and the instrument bookings. After the work you can run an <b>impact analysis</b> on an instrument: if a calibration is later found to be bad, Alpha lists every activity and report that used it.</p>
<h2 class="h2">7.2 Instrument hub and field data library</h2>
<p>The <b>Instrument hub</b> connects instruments to Alpha. Create an API key for an instrument or logger, bind it to the equipment record, and post readings to <code>/api/ingest</code>. The data appears in the <b>Field data library</b> with summary statistics and quality-control flags, linked to the activity.</p>
{fig('instruments','Instrument hub.')}
{fig('datasets','Field data library.')}
<p>Example (from the instrument or a script):</p>
<pre>curl -X POST https://YOUR-ALPHA/api/ingest \\
  -H "X-Alpha-Key: alpha_xxxxxxxx" -H "Content-Type: application/json" \\
  -d '{{"item_id": 123, "name": "ERT line 4", "columns": [{{"name":"depth"}},{{"name":"rho"}}], "rows": [[1,120.4],[2,118.9]]}}'</pre>
''')

# ---------------------------------------------------------------- 8
ch('8', 'Finance', f'''
<p class="lead">Alpha separates the technical bill of quantity (BoQ) from the finance approval and the tax invoice, so the technical team can prepare the quantities and finance stays in control of what is billed.</p>
{fig('financial','Financial transactions: bills of quantity, payments and receivables in one place.')}
<h3>Preparing a Bill of Quantity</h3>
{steps('Check that every completed activity on the order has the right actual quantity.','Open <i>Finance &rarr; Financial transactions</i> and press <b>New bill of quantity</b>. Choose the project (compare the project name with the customer to be sure).','Set the invoice-level discount, VAT, payment method and payment terms.','On <b>Add lines</b> pick the completed activities. Completed work is listed by default; tick the switch to include uncompleted work.','Save. The BoQ shows as <i>prepared</i> and can be printed for the customer.')}
<h3>Finance approval, tax invoice and payment</h3>
{steps('Finance reviews the BoQ and presses <b>Approve</b>. It is now locked.','Press <b>Issue tax invoice</b>. The customer must have a VAT number; Alpha tells you if it is missing. The tax invoice is bilingual (English/Arabic) with a QR code.','When money arrives press <b>Record payment</b> and enter the date, amount, method and reference. Partial payments are supported.')}
{fig('invoices','Tax invoices.')}
<h3>Receivables</h3>
<p>The <b>Receivables</b> tab shows unpaid approved invoices with their age (not yet due, 1-30, 31-60, 61-90, over 90 days) so you can chase the right customers.</p>
{fig('receivables','Receivables ageing.')}
''')

# ---------------------------------------------------------------- 9
ch('9', 'Fleet', f'''
<p><b>Vehicles</b> holds each vehicle with plate, type, driver, odometer, licence and insurance expiry; the bell warns you a month before anything expires. <b>Fuel log</b> records each fill-up and calculates the consumption (km per litre) for every vehicle.</p>
<div class="two">{fig('fleet','Vehicles.')}{fig('fuel','Fuel log and consumption.')}</div>
''')

# ---------------------------------------------------------------- 10
ch('10', 'The Report centre', f'''
<p class="lead">Every module has its own printable reports in one place. Open <i>Reports &rarr; Report centre</i>.</p>
{fig('rpt-centre','34 reports grouped by module.')}
{steps('Choose a module with the pills, or search for a report by name.','Open a report. Set the filters (dates, status, customer ...) or use the quick ranges: This month, Last 90 days, This year, All time.','Press <b>Run report</b>. You get summary tiles and a table you can sort and filter.','Press <b>Print / Save as PDF</b> for a clean A4 sheet with your company name, the filters and totals - choose <i>Save as PDF</i> in the print dialog to keep a PDF. Or press <b>Excel</b> or <b>Export CSV</b>.','Press <b>Save report</b> to keep it: <b>Save settings</b> remembers the filters and re-runs with the latest data each time; <b>Save snapshot</b> freezes today&rsquo;s numbers (ideal for month-end).')}
{fig('rpt-invoice','The Tax invoice register: summary tiles, filters and the result table.')}
{fig('rpt-ageing','Receivables ageing.')}
<h3>Reports available</h3>
{table(['Module','Reports'],[
 ['Customers &amp; sales','Customer register; Sales by customer'],
 ['Projects','Project status and completion; Projects by region and type'],
 ['Quotations','Quotation register; Conversion by month'],
 ['Confirmations &amp; orders','Confirmation register; Order progress'],
 ['Field &amp; lab activities','Activity register; Pending work by project; Crew productivity'],
 ['Technical reports','Report register; Report turnaround by service'],
 ['Deliveries','Delivery register'],
 ['Finance','Tax invoice register; Receivables ageing; Payments received; Sales by service group; Monthly sales and collections'],
 ['Laboratory','Sample register; Test results; Overdue samples'],
 ['Equipment &amp; calibration','Equipment register; Calibration due; Utilisation; Calibration and maintenance history'],
 ['Quality','Non-conformance register'],
 ['Field &amp; geotechnical','Field tests; Boreholes; Design parameters'],
 ['Fleet','Vehicle register and expiries; Fuel consumption'],
 ['People &amp; enquiries','Work tasks; Inquiry register']])}
{fig('rpt-saved','Saved reports - open, re-run or delete.','half')}
<p>Need something that is not listed? <i>Administration &rarr; Report designer</i> lets you pick a data source and columns, filter, export and save your own list report.</p>
''')

# ---------------------------------------------------------------- 11
ch('11', 'Dashboards and analytics', f'''
<p>The <b>Dashboard</b> (home) shows your day: items needing attention, key figures, overall progress and the work queue by stage. Under <i>Analytics</i> there are seven dashboards, each with a <b>My department / All departments</b> switch and a period selector (last 7, 30, 90 days, this year, all time or a custom range):</p>
{ul('<b>Quotations</b> - value by status and month, top customers, win rate.','<b>Quotation approval</b> - how long each approval step takes.','<b>Orders</b> - orders registered, services by group, customers by sales.','<b>Scheduling &amp; testing</b> - planned vs performed work, crew load.','<b>Sales</b> - invoiced, collected, outstanding, sales by service group and customer.','<b>Reporting</b> - reports created, approved, turnaround time by method.','<b>Approval analysis</b> - how many items wait at each approval stage.')}
{fig('dash-sales','The Sales dashboard.')}
{fig('dash-reporting','The Reporting dashboard.')}
<p>Every chart can be printed; every table can be exported.</p>
''')

# ---------------------------------------------------------------- 12
ch('12', 'Administration &amp; security', f'''
<h2 class="h2">12.1 People, catalogue and master data</h2>
{ul('<b>Employees</b> - staff with title, department, supervisor and type (office, lab, site, driver).','<b>Service catalogue</b> - every test and service with group, method, unit and default price; these feed quotations.','<b>Suppliers, Manufacturers, Business units, Labs &amp; locations, Departments, Categories, Templates, Currencies</b> - the master lists used in forms. Category abbreviations decide quotation number prefixes.','<b>Lookups</b> - edit the drop-down lists (payment terms, project types, file categories, regions...). One value per line; changes apply immediately.')}
<div class="two">{fig('employees','Employees.')}{fig('services','Service catalogue.')}</div>
<h2 class="h2">12.2 Users, roles and permissions</h2>
{ul('<b>Users</b> - create users, assign a role, reset passwords, enable or disable.','<b>Permissions</b> - see what each role may do and switch individual permissions on or off per role.','<b>Active sessions</b> - who is signed in; end a session if needed.','<b>Login history</b> and <b>Audit log</b> - every login, creation, change, approval and deletion with user, time and address.')}
{fig('permissions','Role permissions.')}
{table(['Role','Main permissions'],[
 ['Administrator','Everything'],
 ['Department Manager','Create/edit, delete, configuration, approve quotations, reports, confirmations and deliveries, record payments'],
 ['Technical Checker','Create/edit, prepare BoQs, check quotations and reports'],
 ['Engineer','Create/edit, prepare BoQs'],
 ['Finance','Approve BoQs, issue tax invoices, record payments'],
 ['Read-only','View only']])}
<h2 class="h2">12.3 Settings, preferences, backup</h2>
{ul('<b>Company settings</b> - company name, address, VAT and CR numbers, default conditions printed on quotations, numbering and currency.','<b>Preferences</b> - your colour theme, mode, density and layout.','<b>Updates &amp; backup</b> - system information and one-click database backup (a copy is saved on the server).','<b>My files</b> and <b>Archive</b> - every document you attached, searchable; <b>Deep search</b> searches records and files together.')}
{fig('settings','Company settings.','half')}
<h2 class="h2">12.4 Documents on every record</h2>
<p>Almost every record has a <b>Files</b> button: customer registrations, purchase orders, calibration certificates, signed delivery receipts, CVs. Choose a category, upload and download at any time. Files are stored on the Alpha server and appear in <i>My files</i> and in Deep search.</p>
''')

# ---------------------------------------------------------------- 13
ch('13', 'Working on a phone or tablet', f'''
<p>Alpha adapts to any screen. On a phone the menu becomes a bottom bar, forms open full-screen, and tables scroll sideways. Everything you can do on a PC you can do on site - register a sample, record a field test, check a report - with the same account.</p>
<div class="two">{fig('mobile-dashboard','Dashboard on a phone.','phone')}{fig('mobile-projects','Projects on a phone.','phone')}</div>
''')

# ---------------------------------------------------------------- 14
ch('14', 'Tips, troubleshooting and FAQ', f'''
{table(['Question','Answer'],[
 ['I cannot sign in','Check the user name and password (the password is case sensitive). If the account was disabled, ask an administrator to enable it under Administration &rarr; Users.'],
 ['I cannot see a button (Approve, Delete ...)','Buttons only appear if your role allows them. Ask an administrator to check your role under Permissions.'],
 ['Why can&rsquo;t I assign this instrument?','Its calibration is expired on the date of the work, it does not support that method, or it is already booked. Open the instrument to see why.'],
 ['I cannot register more of a service','The quantity is limited to what the customer confirmed. Raise another confirmation (variation) for extra work.'],
 ['I cannot edit a quotation','Once submitted it is locked. Ask the checker to decline it, or use Revise after approval.'],
 ['How do I get a PDF?','Press Print (on a page, a list, a report or a document) and choose <b>Save as PDF</b> as the printer.'],
 ['How do I export to Excel?','Press <b>Export CSV</b> on any list (opens in Excel) or <b>Excel</b> in the Report centre.'],
 ['Where is a document I uploaded?','Open <i>Library &amp; help &rarr; My files</i> or use Deep search.'],
 ['How do I take a backup?','Administration &rarr; Updates &amp; backup &rarr; Create backup. Copy the file out of the backups folder to keep it safe.'],
 ['The page looks different on my colleague&rsquo;s screen','Colour, mode, density and layout are personal settings (palette icon at the top right).']])}
<h3>Keyboard shortcuts</h3>
{table(['Keys','Action'],[['Ctrl/Cmd + K','Search everything'],['Esc','Close a dialog or menu'],['Enter','Run the highlighted search result'],['Arrow keys','Move in drop-down lists and search results']],'small')}
<h3>Numbering</h3>
{table(['Document','Format (example)'],[['Customer / Project','ALP-C-0001 / ALP-P-26-0001'],['Quotation','ALP-Q-26-00001 (revision 0, 1, 2 ...)'],['Confirmation','ALP-C-26-00001'],['Order','ALP-O-26-00001'],['Report','ALP-R-26-00001'],['Bill of quantity','ALP-I-26-00001'],['Tax invoice','ALP-TX-26-000001'],['Delivery','ALP-D-26-00001'],['Sample','SMP-26-00001']])}
<p>The year restarts the counter. Category and department abbreviations can be changed in the masters.</p>
<h3>Status colours</h3>
{ul('<b>Green</b> - approved, valid, completed, passed.','<b>Blue</b> - in progress, checked, in testing.','<b>Orange</b> - waiting, due soon, draft awaiting review.','<b>Red</b> - overdue, declined, failed, expired.','<b>Grey</b> - not started, draft, closed.')}
''')

# ---------------------------------------------------------------- 15
ch('15', 'Installing and running Alpha', f'''
<p>Alpha runs on any computer with <b>Node.js 24 or newer</b>. There is nothing else to install - the database is a single file.</p>
<h3>Start it</h3>
{steps('Install Node.js 24 from nodejs.org (once).','Open a terminal in the Alpha folder and run <code>npm install</code> (once).','Run <code>npm run seed</code> to create the demo data (once), then <code>npm start</code>.','Open <b>http://localhost:4300</b> and sign in with <b>demo / Alpha@2026</b>.')}
<p>On a Mac you can instead double-click <b>START-ALPHA.command</b> in the package folder; on Windows use <b>start-alpha.bat</b>. Other computers on your network can open the address shown in the terminal (for example <code>http://192.168.1.20:4300</code>).</p>
<h3>Your data</h3>
<p>Everything is stored in the <code>data</code> folder (<code>alpha.db</code> plus <code>uploads</code>). To back up, copy that folder or use the backup button. To start with an empty system, remove the demo data and create your own customers, masters and users.</p>
<h3>Sharing with a client over the internet</h3>
<p>For a quick demonstration link you can use a free Cloudflare tunnel: run <code>cloudflared tunnel --url http://localhost:4300</code> and send the address it prints. The address changes each time. For permanent use put Alpha behind your own domain and HTTPS.</p>
<h3>Glossary</h3>
{table(['Term','Meaning'],[['Activity','One service line on an order that your crew performs (for example a GPR survey of 300 m).'],['BoQ','Bill of quantity - the technical statement of work done, prepared before finance approval.'],['Confirmation','The customer&rsquo;s acceptance (PO/contract) of a quotation; the basis for orders.'],['Contract review','Second-person check of a confirmation before work starts.'],['ERT, GPR, MASW, MAG, EM, VES','Geophysical survey methods: electrical resistivity tomography, ground-penetrating radar, multichannel analysis of surface waves, magnetometry, electromagnetics, vertical electrical sounding.'],['NCR','Non-conformance report.'],['QR verification','A code on approved reports that confirms the document is genuine.'],['Chain of custody','The recorded history of who held a sample and when.']],'small')}
''')

def replace(num, title, body):
    for i, c in enumerate(chapters):
        if c[0] == num: chapters[i] = (num, title, body); return
    chapters.append((num, title, body))
if os.path.exists(os.path.join(HERE, 'chapters2.py')): exec(open(os.path.join(HERE, 'chapters2.py')).read())

def build():
    toc = ''.join(f'<li><span class="n">{n}</span><span>{t}</span></li>' for n, t, _ in chapters)
    body = ''.join(f'<section class="chapter"><div class="chap-head"><span class="cn">{n}</span><h1>{t}</h1></div>{b}</section>' for n, t, b in chapters)
    today = datetime.date.today().strftime('%d %B %Y')
    css = open(os.path.join(HERE, 'guide.css')).read()
    html_doc = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Alpha LIMS - Complete User Guide</title><style>{css}</style></head><body>
<section class="cover"><div class="cv-top"><div class="logo">&alpha;</div><div><b>Alpha</b><small>LABORATORY INFORMATION MANAGEMENT SYSTEM</small></div></div>
<div class="cv-mid"><h1>Complete User Guide</h1><p>From the first customer enquiry to the cash in the bank - quotations, orders, field and lab work, instruments, reports, deliveries, billing and analytics.</p></div>
<div class="cv-bot"><div>Version {VERSION}<br>{today}</div><div class="cv-demo">Demo sign-in<br><b>demo</b> &middot; <b>Alpha@2026</b></div></div></section>
<section class="toc"><h1>Contents</h1><ol>{toc}</ol><p class="muted">Tip: every screenshot in this guide was taken from the real software with the demo data.</p></section>
{body}
</body></html>'''
    open(os.path.join(HERE, 'guide.html'), 'w').write(html_doc)
    print('guide.html', len(html_doc) // 1024, 'KB,', len(chapters), 'chapters')
build()
