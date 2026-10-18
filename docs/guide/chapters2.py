# Edition 2 chapters (replace the earlier text of chapters 4, 5, 7, 8, 9, 11, 12)
replace('4', 'Clients &amp; sales', f'''
<p class="lead">Every record you create in Alpha opens in a window with <b>tabs</b>, so you only see what you need and nothing is hidden: required fields carry a red star, and Alpha tells you exactly which field is missing when you press Save.</p>
<h2 class="h2">4.1 Customers</h2>
<p>Customers are the companies you quote and invoice. Open <i>Clients &amp; sales &rarr; Customers</i>.</p>
{fig('customers','The customer list. Use the pills (All, Leads, Cash, Restricted, Owing, No tax identity), the Columns button to show more columns, and the filter row.')}
{steps('Press <b>Add customer</b>. The window has two tabs: <b>Customer</b> and <b>Contacts</b>.','On <b>Customer</b>: name, Arabic name, legal name, <b>type</b> (contractor, consultant, owner, governmental, private, supplier), the registration date, location and Arabic location, country and city. The customer code is created when you save.','Fill the national-address block (district, street, post code, PO box, building number, address block) if you will issue tax invoices. Tick <b>Has identity</b> to enter the tax and registration numbers; Alpha lists anything still missing for tax invoices.','Set the commercial terms: payment terms, default discount, credit limit and VAT profile. Tick <b>Cash customer</b>, or restrict quotations, orders or deliveries if needed.','On <b>Contacts</b> add the people you deal with (title, name, job title, mobile without the leading zero, e-mail, landline, fax). Press <b>Save</b>.')}
<div class="two">{fig('customer-form','The Customer tab.')}{fig('customer-form-contacts','The Contacts tab.')}</div>
{fig('customer-detail2','The customer page: overview with key figures, terms, address and tax-readiness, then tabs for Contacts, Projects, Quotations / Orders / Invoices and Files.')}
{tip('Edit, delete and open the customer&rsquo;s files from the buttons above the list after you click a row.')}
<h2 class="h2">4.2 Contacts</h2>
<p>All contacts in one list, at company level or project level, with filters for <i>No e-mail</i> and <i>No mobile</i>. A mobile number and an e-mail are the minimum; Alpha checks them.</p>
{fig('contact-list','The contact list.','half')}
<h2 class="h2">4.3 Projects</h2>
<p>A project is the job site or contract a customer asks you to survey. Quotations and orders hang off a project. The Projects page filters by <b>Incomplete</b>, <b>In progress</b>, <b>Not started</b>, <b>Opportunities</b> and <b>Completed</b>.</p>
{fig('projects','The project list with state chips, progress bars and a Columns chooser.')}
{steps('Press <b>Add project</b>. The window has eight tabs: <b>Main Info, Contacts, Major Client, Settings, Specifications, Templates, Report Rules, Portal Accounts</b>.','<b>Main Info</b>: reference numbers, the <b>Opportunity</b> tick (leave it on until the work is won), names (English and Arabic), coordinates (use <i>Use my location</i>), region and department, the <b>customer who pays</b>, and the other parties (owner, consultant, contractor, project client, PM committee), each with <i>Copy from customer</i>. <b>Calculate distance &amp; time</b> estimates the drive from your laboratory.','<b>Contacts</b>: the technical people of this project (offered when you quote).','<b>Major Client</b>: choose the end client if a large authority requires approved laboratories.','<b>Settings</b>: origin location, stage, type, size, expected values and duration, and the options - monthly billing, site laboratory, unbillable (charity) project, track orders and quotations, verification QR codes, accreditation logo, plus a list of services that are free for this project.','<b>Specifications, Templates, Report Rules, Portal Accounts</b>: the project&rsquo;s specifications, the document templates to use, rules such as the report footer or QR, and the customer-portal logins (on/off).','Press <b>Save</b>. The project code is created for you.')}
<div class="two">{fig('project-form','Main Info.')}{fig('project-form-settings','Settings.')}</div>
{fig('project-form-major','Major Client.','half')}
{fig('project-detail2','The project page: the journey tracker, what is left, and a tab for each part of the project.')}
<p>When a project has a completion date <i>and</i> the stage is <i>Completed</i>, Alpha stops new orders and services being added to it. Clear either to reopen it.</p>
{fig('projects-completed','Completed projects: all work performed, approved, delivered and invoiced.')}
<h2 class="h2">4.4 Inquiries</h2>
<p>Log every request that comes in (by e-mail, phone or tender portal) with a response date. When you create the quotation from it, the inquiry is marked <i>quoted</i>.</p>
{fig('inquiries','Inquiry register.','half')}
<h2 class="h2">4.5 Quotations</h2>
<p>A quotation is your price offer. Its number is created from its category (<code>ALP-Q-26-00012</code> for geophysical, <code>ALP-G-Q-...</code> for geotechnical, <code>ALP-MT-Q-...</code> for materials testing) and keeps the same number across revisions.</p>
{fig('quotation-list','The quotation list: Period / Year / Filtered-by bar, status dots (grey draft, red checking, orange checked, green approved) and the toolbar - Add, Edit, Create copy, Revise, Confirm quote, Open document, Market analysis.')}
<p>A quotation opens in a window with seven tabs and a live side panel (Financials, Quote status, Approval):</p>
{table(['Tab','What it holds'],[
 ['Quote Header','Category, quote number and revision, date, project (customer, project number and details fill in), subject, legacy number, <b>From</b> (who signs), <b>Contact</b> (Attn, position and address block fill in), how the inquiry arrived, currency, discount, VAT, validity, payment terms and method, remarks.'],
 ['Quote Lines','The services offered. <b>Add services</b> opens a picker with search, grouped by service group; tick services, set quantity and unit price (or <i>Price only</i> when the quantity is open) and insert them with or without group headings. Each line has a full dialog: description, method, accreditation, location, borehole depth, limits, unit, price only, included, minimum price and quantity.'],
 ['Confirmation','Every confirmation recorded against this quotation.'],
 ['Additional Information','Conditions, scope of work, site clearance, accessibility, requires NOC, start of work, expected start and completion, work schedule, header and footer. The green <b>+</b> inserts your standard text.'],
 ['Status &amp; Market','Inquiry source, expected value, win probability, competitors, reason lost - used for market analysis.'],
 ['Approval Activities','A timeline of who submitted, checked, approved or declined, with comments.'],
 ['Published Contacts','Who receives the quotation.']])}
{fig('quote-header','The Quote Header tab.')}
{fig('quote-lines','The Quote Lines tab with group headings.')}
<div class="two">{fig('quote-additional','Additional Information.')}{fig('quote-market','Status &amp; Market.')}</div>
{steps('Press <b>New quotation</b>, choose the category and project, and fill the header. The number is shown as <i>&lt;&lt;Save to get number&gt;&gt;</i> until the first save.','Add the services on <b>Quote Lines</b> and check the totals (discount and VAT are calculated).','Press <b>Preview</b> to see the printed proposal. When it is right, press <b>Submit for approval</b>. A document copy is stored with the quotation and the quotation is locked.','The checker presses <b>Check</b>; the manager presses <b>Approve</b> (a comment is optional). A declined quotation returns with the reason; use <b>Remove document &amp; recreate</b>, edit and submit again.','Send the approved quotation to the customer from <b>Quote document</b> or <b>Preview &rarr; Print</b>.')}
{fig('quote-print','The printed proposal: header block, proposed-to and contact details, one table per service group with sub-totals, totals with and without tax, conditions, scope, clearances and signature.')}
{table(['Status','Meaning','What you can do'],[
 ['Draft','Being prepared','Edit, delete, submit'],
 ['Checking','Waiting for the checker','Locked - the checker may decline'],
 ['Approval','Checked, waiting for the manager','Locked'],
 ['Approved','Ready to send','Print, Revise, Create copy, Confirm'],
 ['Declined','Sent back with a reason','Edit and submit again'],
 ['Part confirmed / Confirmed','The customer confirmed some or all lines','Create orders']])}
{note('<b>Revise</b> creates revision 1, 2, ... of the same quotation. <b>Create copy</b> makes a new quotation (new number) for another project with the same lines. Market data stays editable even after approval.')}
<h2 class="h2">4.6 Confirmations (contract review)</h2>
<p>A confirmation records that the customer accepted the offer (purchase order, contract or e-mail). The services and quantities on it are the only things you may register on orders.</p>
{fig('confirmations','The confirmation list with status dots (orange = needs review, green = approved) and the toolbar: Add from quote, Add direct confirmation, Edit, Approve, Cancel approval.')}
{steps('From an approved quotation press <b>Confirm quote</b>: tick the lines the customer confirmed, adjust quantities, enter the reference (PO / contract / e-mail), its date, the payment terms and any discount, and attach the evidence.','For a customer who pays cash and wants no quotation, use <b>Add direct confirmation</b>: choose the source <i>Authorization</i>, the receipt number and date, and pick the services yourself.','The window has <b>Confirmation Header</b>, <b>Confirmation Lines</b> and <b>Contract Review</b> tabs, with Financials and status on the side.','A <b>second person</b> opens <b>Contract Review</b>, ticks the checklist (attachment correct, header correct, lines match), and presses <b>Approve</b>. A manager can <b>Cancel approval</b> to correct it.')}
{fig('confirmation-window','The confirmation window.')}
{fig('confirmation-review','The contract-review tab.','half')}
<h2 class="h2">4.7 Quotation approvals</h2>
<p>Under <i>Approvals &amp; quality &rarr; Quotation approvals</i> checkers and managers see only what needs <i>their</i> action: tabs Pending, Declined, Approved and All, an <i>Action required</i> filter (Checking required / Approval required) and group-by. Open a quotation in the viewer and Check, Approve or Decline right there.</p>
{fig('quote-approvals','The approval queue.')}
''')

replace('5', 'Project delivery', f'''
<h2 class="h2">5.1 Orders &amp; activities</h2>
<p>An order is the work package for a confirmed job. Each line on an order is an <b>activity</b> (for example "ERT survey - 500 m"). Activities are what your crew performs and what gets reported and invoiced.</p>
{fig('orders2','Orders: filter by category, period, year or a detailed search. Orders on the left, the services of the selected order on the right, and the order&rsquo;s files underneath.')}
{ul('The order grid shows order number, RFI/WIR, internal number, date, tracking switch, project and customer. The service grid shows report number (red until a report exists), report status, date reported, pass/fail, expected date, service, quantity (editable), scheduled, performed, price, line total, invoice and delivery. The <b>Columns</b> button reveals about seventeen more columns.','The service toolbar: <b>Add service</b> (from confirmation, or another phase), <b>Edit</b>, <b>Set dates</b>, <b>Actions</b>, service files, delete.')}
<h3>The order window</h3>
<p>Click an order number to open its window. The tabs run along the top:</p>
{table(['Tab','What it holds'],[
 ['Services','All activities of the order with progress.'],
 ['Order Header','Category, order number and date, project, project number, expected reporting date, RFI/WIR, subcontractor, reference order, field report, remarks and footer; the parties (customer, contractor, consultant, owner, project client, PMC) with a contact for each; terms: payment terms, currency, show prices, confirmation, sales tax, discount.'],
 ['Team &amp; Additional Info','Supervisor and the crew assigned to the order.'],
 ['Plan &amp; Coordination','Planned mobilisation and demobilisation, site contact, access permits and expiry, coordination notes and the equipment plan.'],
 ['Boreholes / Drilling Schedule','Link the order&rsquo;s boreholes and see the drilling timeline.'],
 ['Published Contacts','Who may see this order&rsquo;s reports (and a publish switch).'],
 ['Report Packager','Tick approved reports and print them as one binder, or download a ZIP of the files with a contents list.']])}
{fig('order-window','The order window - Services tab.')}
<div class="two">{fig('order-header','Order Header.')}{fig('order-plan','Plan &amp; Coordination.')}</div>
<h3>Adding, planning and performing activities</h3>
{steps('Press <b>Add service &rarr; From confirmation</b>. Alpha lists the confirmed services with the quantity still available and the phases so far. Tick them, enter the quantity for <b>this phase</b>, and optionally a schedule and expected report date. You cannot exceed the confirmed quantity; register the rest later as another phase. Each registration gets its own report number.','Select activities and use <b>Set dates &rarr; Set schedule</b> to give start, end and the person responsible, or <b>Set service performed</b> to record the actual start and completion.','Double-click an activity (or press <b>Edit</b>) to open the <b>Edit service</b> window.')}
{fig('edit-service','Edit service: the Service Line tab (description, depth, unit, quantity, price, schedule, performer, priority, location, remarks) and the Service Actions tab (dates started and completed, the report, the approval cycle and who created, checked and approved it).')}
{tip('Pick the instrument on the activity. Alpha only offers instruments that support the method, are within calibration on the date and are free; a double booking is refused.')}
<h2 class="h2">5.2 Activity board, Crew calendar and Planning list</h2>
{ul('<b>Activity board:</b> cards in columns by stage (registered, scheduled, performed, report in review ...).','<b>Crew calendar:</b> a timeline of who is where; scheduling conflicts and overdue work are highlighted.','<b>Planning list:</b> a sortable list for planners.')}
{fig('board','Activity board.')}
<h2 class="h2">5.3 Field reports, drilling and design parameters</h2>
{ul('<b>Field reports:</b> the daily site report - shift, crew, weather, quantity done, equipment notes, progress, issues and safety notes, with approval.','<b>Drilling:</b> borehole register with planned and drilled depth, method, rig, driller and water level; <b>Drilling analysis</b> shows productivity.','<b>Design parameters:</b> recommended geotechnical values per project with basis and status.')}
<h2 class="h2">5.4 Reports and the document viewer</h2>
<p>A <b>report</b> is the technical document for one performed activity. Its status moves: <b>Original created &rarr; PDF created &rarr; Submitted &rarr; Checked &rarr; Approved</b> (or Declined).</p>
{fig('reports2','The report register.')}
{steps('Open the activity (or <i>Reports</i>) and use <b>Actions &rarr; Create report</b>: attach the combined PDF, Word or Excel file, or write the report in Alpha. Enter title, date, result (pass / fail) and the approval cycle.','Click the report to open the <b>document viewer</b>. It shows the document with the details, the approval timeline, notes and history. Press <b>Submit for approval</b>.','The checker presses <b>Check</b> (or <b>Decline</b> with a comment). The manager presses <b>Approve</b>. A declined report can be reopened or removed and created again.','An approved report is stamped with the checker, the approver, the date and a <b>QR verification code</b>, and carries the line "electronically generated and digitally signed".')}
{fig('doc-viewer','The document viewer: the buttons enable according to the report status and your role.')}
{fig('report-approvals2','Report approvals: filter by Checking required / Approval required, then Check or Approve one or many at once.')}
{fig('report-print','The printed, approved report with stamp and QR code.','half')}
<h2 class="h2">5.5 Deliveries</h2>
<p>A delivery records that approved reports were handed to the customer. The list shows a status dot (orange = waiting for the signed copy, green = signed and approved), a <b>!</b> for a delivery with no reports, and a PDF icon once the receipt exists.</p>
{fig('deliveries2','The delivery register.')}
{steps('Press <b>New delivery</b>. On <b>Delivery Header</b> choose the project, contact, who delivered and who received (with the channel, e.g. "eng. Sami by e-mail").','On <b>Delivery Lines</b> press <b>Add</b> to pick the approved reports not yet delivered.','On <b>Additional Information</b> choose the method (by hand, courier, e-mail, WhatsApp, portal) and enter the tracking reference.','Press <b>Create PDF</b> - the delivery receipt (with barcode) is stored with the delivery. Use <b>Send</b> to e-mail or WhatsApp it; Alpha logs when and to whom.','When the signed copy returns, upload it and press <b>Approve</b>. The delivery turns green.')}
{fig('delivery-window','The delivery window with its three tabs and the stage tracker.')}
{fig('delivery-print','The delivery receipt.','half')}
<h2 class="h2">5.6 Incomplete and Complete activities</h2>
<p>Two management screens under <i>Overview</i> show the whole pipeline of work.</p>
{ul('<b>Incomplete activities</b> - what is still outstanding. Choose the period, category, locations and tests, then one of: <i>require to be performed</i>, <i>to be reported</i>, <i>awaiting approval</i>, <i>to be delivered</i>, <i>to be invoiced</i>. Group by category, project or location; the grid shows subtotals and a grand total. <b>Export to Excel</b> or <b>Show Report</b> for a printable Activity Report.','<b>Complete activities (Report generation)</b> - the history of what is done: search for ordered, performed, reported, PDF created, PDF approved, delivered or invoiced work; export the list; <b>Download approved reports as binder</b> (one printable document with a cover and contents); and record uploads to an authority.')}
{fig('act-incomplete','Incomplete activities - the backlog by stage.')}
{fig('act-complete','Complete activities (report generation).')}
''')

replace('7', 'Equipment &amp; instrument data', f'''
<h2 class="h2">7.1 Equipment register</h2>
<p>Every instrument has a record with its identity, calibration and maintenance, files and usage.</p>
{fig('equipment2','The equipment register with calibration chips (valid, due soon, overdue), filters and Columns.')}
<p>Press <b>Register equipment</b> (or open an item and press Edit). The window has five tabs:</p>
{table(['Tab','What it holds'],[
 ['Equipment Details','Asset tag, alternative id, legacy id, type, make, model, manufacturer, serial, size, master-equipment flag, tolerance basis and tolerance, range / capacity and unit, resolution and unit, traceability, display type, department, custodian, project, location, status and the uncertainty list. The small <b>+</b> next to a list adds a new value.'],
 ['Additional Info','Supplier, purchase date, price and note, in-service date, retired date, notes, history.'],
 ['Calibrations','Method, procedure number, last calibration date, <b>Schedule</b> (yearly on a day and month, every N months, or once), next date (calculated), reminder, calibrated externally and the provider, last certificate, calibration status, and the full history with certificate, report and NCR numbers.'],
 ['Maintenance','The same schedule logic for servicing.'],
 ['Equipment Files','Manuals, certificates and maintenance records.']])}
<div class="two">{fig('equipment-form','Equipment Details.')}{fig('equipment-form-calib','Calibrations with the schedule.')}</div>
{fig('equipment-detail','An instrument page: calibration, maintenance, usage and data.')}
<h3>Calibration and maintenance</h3>
{ul('<b>Calibration schedule</b> shows what is due; <b>Calibration records</b> keeps every certificate; <b>Maintenance plan</b> does the same for servicing.','Alpha calculates the next due date from the schedule and warns you through the bell. An instrument whose calibration has expired is blocked from new assignments and returns to service when you record a passing calibration.','<b>Print calibration label</b> prints a two-page sticker in three sizes: page 1 has a QR code with name, type, department, serial, alternative id, model and calibrated date; page 2 shows the next calibration, last maintenance and next maintenance.')}
{fig('equipment-label','The calibration label.','half')}
<h3>Linking instruments to activities</h3>
<p>When you plan an activity Alpha shows only suitable instruments, checking the method, the calibration status on the date of the work and the bookings. If a calibration is later found to be bad, <b>impact analysis</b> lists every activity and report that used the instrument.</p>
<h2 class="h2">7.2 Instrument hub and field data library</h2>
<p>The <b>Instrument hub</b> connects instruments to Alpha: create an API key for an instrument or logger, bind it to the equipment record, and post readings to <code>/api/ingest</code>. The data appears in the <b>Field data library</b> with summary statistics and quality flags, linked to the activity.</p>
{fig('instruments','Instrument hub.')}
{fig('datasets','Field data library.')}
<pre>curl -X POST https://YOUR-ALPHA/api/ingest \\
  -H "X-Alpha-Key: alpha_xxxxxxxx" -H "Content-Type: application/json" \\
  -d '{{"item_id": 123, "name": "ERT line 4", "columns": [{{"name":"depth"}},{{"name":"rho"}}], "rows": [[1,120.4],[2,118.9]]}}'</pre>
''')

replace('8', 'Finance', f'''
<p class="lead">Alpha separates the technical bill of quantity (BoQ) from the finance approval and the tax invoice, so the technical team prepares the quantities and finance stays in control of what is billed.</p>
{fig('financial2','Financial transactions: KPI cards, the Transactions list (orange = prepared, green = approved), and tabs for Payments and Receivables.')}
<p>The toolbar acts on the ticked row: <b>Add</b> (choose the department - it decides the number prefix), <b>Edit</b>, <b>Preview</b>, <b>Print</b>, <b>Approve</b> (finance), <b>Approve for sales tax</b>, <b>Cancel approval</b>, <b>Transfer to ERP</b> (records the transfer; Alpha says plainly that no ERP is connected), <b>Send</b> (e-mail or WhatsApp, logged) and <b>Delete</b>.</p>
<h3>Preparing a Bill of Quantity</h3>
{steps('Check that every completed activity has the right actual quantity.','Press <b>Add</b>, choose <b>Department invoice</b> and the department. The invoice window has three tabs and a right-hand panel with <b>Integration</b> and <b>Financials</b>.','<b>Invoice Header</b>: dates (invoice, proforma, due, delivery), custom reference and period, monthly and advance flags, the project (compare it with the customer), contact and attention, discount, payment method, VAT type and profile, retention %, payment terms, currency.','<b>Invoice Lines</b>: press <b>Add lines</b>. Completed activities are listed by default; switch on <i>uncompleted</i> or <i>already accounted</i> to include more. Use <i>Select all</i>, <i>Select all filtered</i>, <i>Unselect all</i> and <i>Clear filters</i>. Lines can be edited or removed.','<b>Additional Information</b>: references, printed remarks, bank details, payment instructions, internal notes, attachments and the send log. Press <b>Save</b>.')}
{fig('invoice-header','Invoice Header with the Integration and Financials panel (total lines, discount, tax, grand total, remaining).')}
{fig('invoice-lines','Invoice Lines.')}
<h3>Finance approval, tax invoice and payment</h3>
{steps('Finance reviews the BoQ and presses <b>Approve</b>. It is now locked and turns green.','Press <b>Approve for sales tax</b>. The customer must have a tax number; otherwise Alpha shows "Customer TRN No does not exist". The tax invoice is bilingual (English/Arabic) with a QR code.','When money arrives press <b>Record payment</b> (date, amount, method, reference). Partial payments are supported. Retention is held back from the amount due; an advance invoice is due for its down payment.')}
{fig('invoice-print','The printed bilingual tax invoice with QR code.','half')}
<p>The <b>Receivables</b> tab ages unpaid invoices (not yet due, 1-30, 31-60, 61-90, over 90 days).</p>
{fig('receivables','Receivables ageing.')}
''')

replace('9', 'Fleet', f'''
<p><b>Vehicles</b> holds each vehicle; the bell warns you a month before a licence or insurance expires. <b>Fuel log</b> records every fill-up and calculates consumption (km per litre).</p>
{fig('fleet2','Vehicles, with Arabic type, name and plate columns and a "renewals due" filter.')}
<p>Press <b>Add vehicle</b>: id, odometer and unit, year, external vehicle, name, group and type (add new values with the <b>+</b>), manufacturer, colour, custom number, chassis and engine numbers, engine capacity, gear, tyres, fuel type and brand, status; <b>Operation, licensing &amp; insurance</b> (service started and ended, department, plate, licence number and renewal date, insurance company, number, fees, expiry); the <b>drivers</b> (tick employees); the <b>rental</b> details; and a photo. Each vehicle has its own files.</p>
{fig('vehicle-form','Add vehicle.')}
{fig('fuel','Fuel log and consumption.','half')}
''')

replace('11', 'Dashboards and analytics', f'''
<p>The <b>Dashboard</b> (home) shows your day: items needing attention, key figures, progress and the work queue. Under <i>Analytics</i> there are seven dashboards with a <b>My department / All departments</b> switch.</p>
<h3>Every dashboard</h3>
{ul('A <b>period strip</b>: Last year, This year, Last quarter, This quarter, Last month, Last 6 months, Last 3 months, This month, Year-to-date, Today, or <b>Set filter</b> for your own dates. Your choice is remembered.','<b>Cross-filter lists</b> on the right (customers, projects, sample type, RFI/WIR sender, tests &amp; services; on Reporting also category, activity status, action required, declined, report status). Tick a name and <b>every chart on the page</b> follows. Clicking a bar, slice or tile in a chart also filters.','Every widget has an <b>export menu</b>: Print preview, Export to PDF, Export to image, Export to Excel; plus Reset and Maximise.')}
<h3>The dashboards</h3>
{ul('<b>Quotations</b> - value by status and month, top customers, win rate.','<b>Quotation approval</b> - how long each approval step takes.','<b>Orders</b> - department sales, orders by category, monthly sales against target, orders and samples registered, tests per employee (registered, performed, not performed), customers sales map, customers and projects sales.','<b>Scheduling &amp; testing</b> - planned vs performed work, crew load.','<b>Sales</b> - invoiced, collected, outstanding, sales by service group and customer.','<b>Reporting</b> - activities list, activity status, action required, approval progress, and reports created, submitted, checked and approved per user.','<b>Approval analysis</b> - items at each approval stage, hours per stage, approvals per month.')}
{fig('dash-orders','My department orders.')}
{fig('dash-reporting','My department reporting.')}
{fig('dash-sales2','Sales.')}
''')

replace('12', 'Administration &amp; security', f'''
<h2 class="h2">12.1 People, catalogue and master data</h2>
<p><b>Employees</b> - the list has a department, status and staff-type filter. Press <b>Add employee</b>: the <b>Employee</b> tab holds initials, names (full name builds itself), title, e-mail, active, supervisor, department, certification, a second identification, business unit, photo, and the staff types (office, lab, site, driver, driller); <b>Additional Information</b> holds start and end dates, vacation and visa details. Each employee has a personal file folder (CV, certificates).</p>
<div class="two">{fig('employees2','Employees.')}{fig('employee-form','Add employee.')}</div>
<p><b>Service catalogue</b> - every test and service, filtered by group, type and status, with a copy button. Press <b>Add service</b>: the window has five tabs.</p>
{table(['Tab','What it holds'],[
 ['Service Header','Test code, short name, service group, department, <i>generate report</i>, description (and Arabic), type (service or test), activity type, location; test settings (method, sampling and preparation methods, specification code, pass/fail required, parameters); template settings (type, report title, file template); service periods in days (preparation, testing, reporting); prices and controls (unit price, unit, show in price list, visible to customer, conducted by others, active).'],
 ['Additional Info','The uncertainty list.'],
 ['Elements &amp; Parameters','An editable table of the elements and parameters the test measures.'],
 ['Equipment','Which instruments may be used for this service (they are offered first on activities).'],
 ['Service Staff','Who is allowed to perform it.']])}
{fig('services2','Service catalogue.')}
{fig('service-form','Add service.')}
<p><b>Master lists</b> - Suppliers, Manufacturers, Business units, Labs &amp; locations, Departments, Categories, Templates and Currencies share one engine. Departments and categories take an <b>abbreviation</b> that builds the document numbers (a preview such as <code>GPH-Q-26-00001</code> is shown). Currencies have a symbol, rate and decimals. <b>Lookups</b> edits all the drop-down lists, one value per line.</p>
{fig('masters','A master list.','half')}
<h2 class="h2">12.2 Users, roles and permissions</h2>
{ul('<b>Security centre</b> - everyone can turn on <b>two-factor sign-in</b> (an authenticator app) and change their password; administrators see a live security health score, choose the Standard or Strict policy, require two-factor for roles, and manage users&rsquo; protection (reset two-factor, force a new password, unlock, sign out everywhere).','<b>Users</b> - create users, assign a role, link an employee, reset the password, switch <b>Enable / Disable</b> (you cannot disable yourself or the last administrator).','<b>Permissions</b> - see what each role may do and switch individual permissions on or off per role.','<b>Active sessions</b> - who is signed in; end a session if needed.','<b>Login history</b> and <b>Audit log</b> - every login, creation, change, approval and deletion with user, time and address.')}
{fig('sec-centre','The Security centre.')}
<p>After two-factor is on, signing in asks for the 6-digit code from the app (or one of your recovery codes). Five wrong passwords lock the account for a few minutes; an administrator can unlock it.</p>
{fig('users2','Users.')}
{fig('permissions','Role permissions.')}
{table(['Role','Main permissions'],[
 ['Administrator','Everything'],
 ['Department Manager','Create/edit, delete, configuration, approve quotations, reports, confirmations and deliveries, record payments'],
 ['Technical Checker','Create/edit, prepare BoQs, check quotations and reports'],
 ['Engineer','Create/edit, prepare BoQs'],
 ['Finance','Approve BoQs, issue tax invoices, record payments'],
 ['Read-only','View only']])}
<h2 class="h2">12.3 Settings, preferences, backup</h2>
{ul('<b>Company settings</b> - company name (and Arabic name), address, tax and registration numbers, website, bank details, report footer, reminder window, working week and default conditions printed on quotations.','<b>Preferences</b> - your colour theme, mode, density and layout.','<b>Updates &amp; backup</b> - system information and one-click database backup.','<b>My files</b>, <b>Archive</b> and <b>Deep search</b> - every document you attached, searchable.')}
{fig('settings','Company settings.','half')}
<h2 class="h2">12.4 Documents on every record</h2>
<p>Almost every record has a <b>Files</b> button. Files are grouped by <b>category</b> (CR, VAT certificate, contract, PO, drawing, report, signed receipt, photo ...). You can search, <b>change a file&rsquo;s category</b>, <b>rename</b>, <b>check out</b> a file for editing (others see it locked) and <b>check in</b> a new version, <b>paste</b> an image from the clipboard, <b>capture a photo</b> on a phone, and <b>download all files as one ZIP</b>.</p>
''')
