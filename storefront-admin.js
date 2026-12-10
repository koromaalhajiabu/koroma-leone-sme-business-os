/* Koroma Leone SME — Online Storefront and Order Desk */
(() => {
  'use strict';

  if (!document.getElementById('klStoreOrderTimelineStyles')) {
    const style = document.createElement('style');
    style.id = 'klStoreOrderTimelineStyles';
    style.textContent = '.store-order-timeline{display:grid;gap:0}.store-order-event{position:relative;padding:12px 14px 12px 22px;border-left:2px solid #d7e9df;border-bottom:1px solid #edf2ee}.store-order-event:before{content:"";position:absolute;left:-6px;top:17px;width:10px;height:10px;border-radius:50%;background:#087a43;box-shadow:0 0 0 3px #e8f5ed}.store-order-event div+div{margin-top:3px;color:#435b4d}.store-order-event small{display:block;margin-top:4px;color:#718078;font-size:11px}';
    document.head.appendChild(style);
  }
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = (v) => { const code=business()?.currency_code || 'SLE'; try{return new Intl.NumberFormat('en-US',{style:'currency',currency:code,maximumFractionDigits:code==='SLE'?0:2}).format(Number(v||0));}catch(_){return code+' '+Number(v||0).toFixed(2);} };
  const cloud = () => window.whiteLionCloud || {};
  const client = () => cloud().getClient && cloud().getClient();
  const business = () => cloud().getActiveBusiness && cloud().getActiveBusiness();
  const branches = () => cloud().getBranches ? cloud().getBranches() : [];
  let currentTab = 'orders';
  let currentStore = null;
  let products = [];
  let storeProducts = [];
  let orders = [];
  let coupons = [];
  let reviews = [];
  let orderEvents = [];
  let refundRecords = [];
  let returnCases = [];
  let returnCaseEvents = [];
  let canManageStoreExtras = true;

  function notify(message) {
    const toast = document.getElementById('toast');
    if (toast) { toast.textContent = message; toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 3200); }
    else alert(message);
  }
  function setActiveNav() {
    document.querySelectorAll('[data-page]').forEach((b) => b.classList.toggle('active', b.dataset.page === 'storefront'));
    const link = document.getElementById('storefrontNavLink');
    if (link) link.classList.add('active');
    const crumb = document.getElementById('crumb');
    if (crumb) crumb.textContent = 'Online Store';
    document.getElementById('sidebar')?.classList.remove('open');
  }
  function openPage() {
    if (typeof state !== 'undefined') state.page = 'storefront';
    setActiveNav();
    render();
  }
  async function loadData() {
    const sb = client(), biz = business();
    if (!sb || !biz?.id) throw new Error('Sign in and select an active business workspace first.');
    const roleResult=await sb.rpc('has_business_role',{p_business_id:biz.id,p_roles:['owner','admin','manager']});
    if(roleResult.error)throw roleResult.error;
    canManageStoreExtras=roleResult.data===true;
    const [storeResult, productResult, listingResult, orderResult, couponResult, reviewResult, eventResult, refundResult, returnCaseResult, returnEventResult] = await Promise.all([
      sb.from('online_storefronts').select('*').eq('business_id', biz.id).maybeSingle(),
      sb.from('products').select('id,name,sku,selling_price,is_active').eq('business_id', biz.id).eq('is_active', true).order('name'),
      sb.from('online_store_products').select('product_id,is_published,online_price,description').eq('business_id', biz.id),
      sb.from('online_store_orders').select('*').eq('business_id', biz.id).order('created_at',{ascending:false}).limit(100),
      canManageStoreExtras ? sb.from('online_store_coupons').select('*').eq('business_id', biz.id).order('created_at',{ascending:false}) : Promise.resolve({data:[],error:null}),
      canManageStoreExtras ? sb.from('online_store_reviews').select('*').eq('business_id', biz.id).order('created_at',{ascending:false}).limit(100) : Promise.resolve({data:[],error:null}),
      sb.from('online_store_order_events').select('id,order_id,event_type,previous_value,new_value,created_at').eq('business_id',biz.id).order('created_at',{ascending:false}).limit(100),
      canManageStoreExtras ? sb.from('online_store_refunds').select('id,order_id,amount,currency_code,reason,refund_reference,created_at').eq('business_id',biz.id).order('created_at',{ascending:false}).limit(100) : Promise.resolve({data:[],error:null}),
      canManageStoreExtras ? sb.from('online_store_return_cases').select('*').eq('business_id',biz.id).order('created_at',{ascending:false}).limit(100) : Promise.resolve({data:[],error:null}),
      canManageStoreExtras ? sb.from('online_store_return_case_events').select('*').eq('business_id',biz.id).order('created_at',{ascending:false}).limit(200) : Promise.resolve({data:[],error:null})
    ]);
    if (storeResult.error) throw storeResult.error;
    if (productResult.error) throw productResult.error;
    if (listingResult.error) throw listingResult.error;
    if (orderResult.error) throw orderResult.error;
    if (eventResult.error) throw eventResult.error;
    if (canManageStoreExtras && refundResult.error) throw refundResult.error;
    if (canManageStoreExtras && returnCaseResult.error) throw returnCaseResult.error;
    if (canManageStoreExtras && returnEventResult.error) throw returnEventResult.error;
    canManageStoreExtras = canManageStoreExtras && !couponResult.error && !reviewResult.error;
    currentStore = storeResult.data || null;
    products = productResult.data || [];
    storeProducts = listingResult.data || [];
    orders = orderResult.data || [];
    coupons = couponResult.data || [];
    reviews = reviewResult.data || [];
    orderEvents = eventResult.data || [];
    refundRecords = refundResult.data || [];
    returnCases = returnCaseResult.data || [];
    returnCaseEvents = returnEventResult.data || [];
  }
  function tabButton(key,label) {
    return '<button class="btn '+(currentTab===key?'primary':'')+'" type="button" data-store-tab="'+key+'">'+label+'</button>';
  }
  function shell(body) {
    const biz = business();
    return '<div class="welcome"><div><div class="eyebrow">Commerce channel</div><h1>Online Store</h1><p>Publish products, receive customer orders and manage fulfilment from this business workspace.</p></div><button class="btn" id="storeRefresh" type="button">↻ Refresh</button></div>'+
      '<div class="notice">Customer orders are created through the secure Supabase order functions. Stock is checked and deducted only when staff fulfil an order from a selected branch.</div>'+
      '<div class="toolbar" style="margin-bottom:16px">'+tabButton('orders','Customer orders')+tabButton('catalogue','Store catalogue')+(canManageStoreExtras?tabButton('coupons','Coupons')+tabButton('reviews','Customer reviews')+tabButton('returns','Returns & disputes'):'')+tabButton('settings','Store settings')+'</div>'+
      '<div id="storeTabContent">'+body+'</div>';
  }
  function renderSettings() {
    const s = currentStore || {};
    const publicUrl = s.slug ? new URL('storefront.html?store='+encodeURIComponent(s.slug), location.href).href : '';
    const methods = Array.isArray(s.payment_methods) ? s.payment_methods : ['cash_on_delivery','cash_on_pickup'];
    const methodOption = (value,label) => '<label class="store-payment-option"><input type="checkbox" name="payment_methods" value="'+value+'" '+(methods.includes(value)?'checked':'')+'> '+label+'</label>';
    return '<div class="panel"><div class="panel-head"><div><h3>Store identity and publishing</h3><div class="panel-sub">Control the public shopping experience for this business.</div></div><span class="pill '+(s.is_published?'':'warn')+'">'+(s.is_published?'Published':'Not published')+'</span></div>'+
      '<form id="storeSettingsForm"><div class="form-grid">'+
      '<div class="field"><label>Store display name</label><input name="display_name" required maxlength="100" value="'+esc(s.display_name || bizName())+'"></div>'+
      '<div class="field"><label>Store web address (slug)</label><input name="slug" required pattern="[a-z0-9][a-z0-9-]{2,59}" maxlength="60" placeholder="e.g. my-business" value="'+esc(s.slug||'')+'"><small>Use lowercase letters, numbers and hyphens.</small></div>'+
      '<div class="field full"><label>Tagline</label><input name="tagline" maxlength="140" placeholder="A short line that describes your store" value="'+esc(s.tagline||'')+'"></div>'+
      '<div class="field full"><label>Store description</label><textarea name="description" rows="3" maxlength="1000">'+esc(s.description||'')+'</textarea></div>'+
      '<div class="field full"><label>Announcement banner</label><input name="announcement" maxlength="240" placeholder="Optional announcement, promotion or opening information" value="'+esc(s.announcement||'')+'"></div>'+
      '<div class="field"><label>Logo image URL (HTTPS)</label><input name="logo_url" type="url" placeholder="https://…" value="'+esc(s.logo_url||'')+'"></div>'+
      '<div class="field"><label>Cover image URL (HTTPS)</label><input name="cover_image_url" type="url" placeholder="https://…" value="'+esc(s.cover_image_url||'')+'"></div>'+
      '<div class="field"><label>Brand accent colour</label><input name="accent_color" type="color" value="'+esc(/^#[0-9a-f]{6}$/i.test(s.accent_color||'')?s.accent_color:'#087a43')+'"></div>'+
      '<div class="field"><label>Customer contact phone</label><input name="contact_phone" maxlength="40" value="'+esc(s.contact_phone||'')+'"></div>'+
      '<div class="field"><label>Customer contact email</label><input name="contact_email" type="email" maxlength="160" value="'+esc(s.contact_email||'')+'"></div>'+
      '<div class="field"><label>Delivery fee ('+esc(business()?.currency_code||'SLE')+')</label><input name="delivery_fee" type="number" min="0" step="0.01" value="'+esc(s.delivery_fee??0)+'"></div>'+
      '<div class="field"><label>Minimum order ('+esc(business()?.currency_code||'SLE')+')</label><input name="minimum_order_amount" type="number" min="0" step="0.01" value="'+esc(s.minimum_order_amount??0)+'"></div>'+
      '<div class="field full"><label>Fulfilment options</label><div class="store-toggle-grid"><label><input type="checkbox" name="delivery_enabled" '+(s.delivery_enabled!==false?'checked':'')+'> Offer delivery</label><label><input type="checkbox" name="pickup_enabled" '+(s.pickup_enabled!==false?'checked':'')+'> Offer store pickup</label></div></div>'+
      '<div class="field full"><label>Payment methods customers can choose</label><div class="store-payment-grid">'+
        methodOption('cash_on_delivery','Cash on delivery')+
        methodOption('cash_on_pickup','Cash on pickup')+
        methodOption('bank_transfer','Bank transfer')+
        methodOption('mobile_money','Mobile Money')+
      '</div><small>These are manual payment instructions. No online card or automatic payment gateway is connected.</small></div>'+
      '<div class="field full"><label>Payment instructions shown at checkout</label><textarea name="payment_instructions" rows="3" maxlength="1200" placeholder="Enter the business bank/mobile money details and how customers should confirm payment.">'+esc(s.payment_instructions||'')+'</textarea></div>'+
      '<div class="field full"><div class="store-toggle-grid"><label><input type="checkbox" name="is_published" '+(s.is_published?'checked':'')+'> Publish storefront</label><label><input type="checkbox" name="accepts_orders" '+(s.accepts_orders?'checked':'')+'> Accept customer orders</label></div></div>'+
      '</div><div class="modal-actions"><button class="btn primary" type="submit">Save store settings</button></div></form>'+
      (publicUrl?'<div class="notice" style="margin-top:15px"><b>Public storefront link</b><br><a href="'+esc(publicUrl)+'" target="_blank" rel="noopener">'+esc(publicUrl)+'</a><br><div class="toolbar" style="margin-top:9px"><button class="btn small" type="button" id="copyStoreLink">Copy link</button><button class="btn small" type="button" id="shareStoreWhatsApp">WhatsApp</button><button class="btn small" type="button" id="shareStoreFacebook">Facebook</button><button class="btn small" type="button" id="shareStoreSMS">SMS</button><button class="btn small" type="button" id="shareStoreEmail">Email</button><button class="btn small" type="button" id="shareStoreNative">More sharing options</button></div><small>Share your public shop with customers using WhatsApp, Facebook, SMS, email or your phone sharing menu.</small></div>':'')+
      '<div class="notice" style="margin-top:12px">Orders submitted by customers appear in the order desk. Staff verify manual transfers and mobile-money payments before marking an order as paid.</div></div>';
  }
  function bizName() { return business()?.name || 'My Business'; }
  function renderCatalogue() {
    const mapped = new Map(storeProducts.map(x=>[String(x.product_id),x]));
    const rows = products.map(p=>{
      const entry = mapped.get(String(p.id)) || {};
      const onlinePrice = entry.online_price == null ? p.selling_price : entry.online_price;
      return '<tr><td><b>'+esc(p.name)+'</b><br><small>'+esc(p.category||'Uncategorised')+' · '+esc(p.sku||'')+'</small></td>'+
        '<td>'+money(p.selling_price)+'</td>'+
        '<td><input aria-label="Online price for '+esc(p.name)+'" type="number" min="0" step="0.01" style="width:115px" data-online-price="'+esc(p.id)+'" value="'+esc(onlinePrice==null?'':onlinePrice)+'"></td>'+
        '<td><input aria-label="Product image URL for '+esc(p.name)+'" type="url" placeholder="https://…" style="min-width:190px" data-product-image="'+esc(p.id)+'" value="'+esc(entry.image_url||'')+'"></td>'+
        '<td><input aria-label="Store description for '+esc(p.name)+'" type="text" maxlength="500" style="min-width:180px" data-product-description="'+esc(p.id)+'" value="'+esc(entry.description||'')+'"></td>'+
        '<td><label><input type="checkbox" data-feature-product="'+esc(p.id)+'" '+(entry.is_featured?'checked':'')+'> Featured</label><br><label><input type="checkbox" data-publish-product="'+esc(p.id)+'" '+(entry.is_published?'checked':'')+'> Publish</label></td>'+
        '<td><button class="btn small" type="button" data-save-product="'+esc(p.id)+'">Save</button></td></tr>';
    }).join('');
    return '<div class="panel"><div class="panel-head"><div><h3>Online product catalogue</h3><div class="panel-sub">Set the online price, product photograph URL, customer-facing description and featured status for each business product.</div></div><span class="pill">'+products.length+' products</span></div>'+
      (products.length?'<div class="table-wrap"><table><thead><tr><th>Product</th><th>Business price</th><th>Online price</th><th>Image URL</th><th>Shop description</th><th>Visibility</th><th>Action</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty">No active products found. Add products to your business catalogue first.</div>')+
      '<div class="notice">For image URLs, use an HTTPS address to an image you own or are licensed to use. Product prices are recalculated by the server when a customer checks out.</div></div>';
  }

  function renderCoupons() {
    const rows=coupons.map(c=>'<tr><td><b>'+esc(c.code)+'</b><br><small>'+esc(c.description||'')+'</small></td>'+
      '<td>'+esc(c.discount_type==='percentage'?c.discount_value+'%':money(c.discount_value))+'</td>'+
      '<td>'+money(c.minimum_order_amount||0)+'</td>'+
      '<td>'+Number(c.usage_count||0)+' / '+(c.usage_limit==null?'Unlimited':Number(c.usage_limit))+'</td>'+
      '<td>'+statusPill(c.is_active?'active':'inactive')+'</td>'+
      '<td><button class="btn small" type="button" data-coupon-toggle="'+esc(c.id)+'" data-active="'+(c.is_active?'true':'false')+'">'+(c.is_active?'Disable':'Enable')+'</button></td></tr>').join('');
    return '<div class="panel"><div class="panel-head"><div><h3>Discount coupons</h3><div class="panel-sub">Create store promotions. Coupon eligibility and discount totals are validated by the database during checkout.</div></div><span class="pill">'+coupons.length+' coupons</span></div>'+
      '<form id="storeCouponForm"><div class="form-grid">'+
      '<div class="field"><label>Coupon code</label><input name="code" required minlength="3" maxlength="40" pattern="[A-Za-z0-9_-]{3,40}" placeholder="e.g. WELCOME10"></div>'+
      '<div class="field"><label>Discount type</label><select name="discount_type"><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></div>'+
      '<div class="field"><label>Discount value</label><input name="discount_value" type="number" min="0.01" step="0.01" required></div>'+
      '<div class="field"><label>Minimum basket ('+esc(business()?.currency_code||'SLE')+')</label><input name="minimum_order_amount" type="number" min="0" step="0.01" value="0"></div>'+
      '<div class="field"><label>Usage limit (optional)</label><input name="usage_limit" type="number" min="1" step="1" placeholder="Leave blank for unlimited"></div>'+
      '<div class="field"><label>Starts at (optional)</label><input name="starts_at" type="datetime-local"></div>'+
      '<div class="field"><label>Ends at (optional)</label><input name="ends_at" type="datetime-local"></div>'+
      '<div class="field full"><label>Customer-facing description</label><input name="description" maxlength="240" placeholder="Optional promotion details"></div>'+
      '</div><div class="modal-actions"><button class="btn primary" type="submit">Create coupon</button></div></form></div>'+
      '<div class="panel"><div class="panel-head"><div><h3>Existing coupons</h3><div class="panel-sub">Disable a coupon to stop new checkouts using it. Historical orders retain their discount.</div></div></div>'+
      (rows?'<div class="table-wrap"><table><thead><tr><th>Code</th><th>Discount</th><th>Minimum</th><th>Uses</th><th>Status</th><th>Action</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty">No coupons created for this store yet.</div>')+'</div>';
  }
  function renderReviews() {
    const rows=reviews.map(r=>'<tr><td><b>'+esc(r.customer_name)+'</b><br><small>'+new Date(r.created_at).toLocaleString()+'</small></td>'+
      '<td>'+esc(products.find(p=>String(p.id)===String(r.product_id))?.name||'Product')+'</td>'+
      '<td>'+('★'.repeat(Number(r.rating)||0))+'</td><td>'+esc(r.review_text)+'</td><td>'+statusPill(r.status)+'</td>'+
      '<td>'+(r.status!=='approved'?'<button class="btn small primary" data-review-status="'+esc(r.id)+'" data-next-status="approved">Approve</button>':'')+
      (r.status!=='rejected'?'<button class="btn small" data-review-status="'+esc(r.id)+'" data-next-status="rejected">Reject</button>':'')+'</td></tr>').join('');
    return '<div class="panel"><div class="panel-head"><div><h3>Customer reviews</h3><div class="panel-sub">Only approved reviews appear publicly on the storefront. Reviews require a paid or fulfilled order and the checkout phone number.</div></div><span class="pill">'+reviews.filter(r=>r.status==='pending').length+' pending</span></div>'+
      (rows?'<div class="table-wrap"><table><thead><tr><th>Customer</th><th>Product</th><th>Rating</th><th>Review</th><th>Status</th><th>Moderation</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty">No customer reviews have been received.</div>')+'</div>';
  }

  function renderReturnCases() {
    const orderFor = id => orders.find(o => String(o.id) === String(id));
    const transitions = {
      submitted:[['reviewing','Start review'],['approved','Approve'],['rejected','Reject']],
      reviewing:[['approved','Approve'],['rejected','Reject']],
      approved:[['received','Confirm item received']],
      received:[['resolved','Resolve case']],
      rejected:[['closed','Close case']],
      resolved:[['closed','Close case']]
    };
    const rows = returnCases.map(c => {
      const order = orderFor(c.order_id);
      const actions = (transitions[c.status] || []).map(([status,label]) =>
        '<button class="btn small '+(['approved','resolved'].includes(status)?'primary':'')+'" type="button" data-return-case="'+esc(c.id)+'" data-next-status="'+status+'">'+label+'</button>'
      ).join(' ');
      const history = returnCaseEvents.filter(e => String(e.case_id)===String(c.id));
      return '<tr><td><b>'+esc(c.case_number)+'</b><br><small>'+new Date(c.created_at).toLocaleString()+'</small></td>'+
        '<td><b>'+esc(order?.order_number||'Order')+'</b><br><small>'+esc(order?.customer_name||'Customer')+' · '+esc(order?.customer_phone||'')+'</small></td>'+
        '<td>'+esc(String(c.reason||'').replaceAll('_',' '))+'<br><small>'+esc(c.customer_description)+'</small></td>'+
        '<td>'+statusPill(c.status)+(c.resolution_note?'<br><small>'+esc(c.resolution_note)+'</small>':'')+'</td>'+
        '<td>'+actions+(history.length?'<br><small>'+history.length+' recorded events</small>':'')+'</td></tr>';
    }).join('');
    return '<div class="panel"><div class="panel-head"><div><h3>Returns and customer disputes</h3><div class="panel-sub">Review requests linked to verified customer orders. Approving a return does not automatically issue a refund; record any actual refund separately after the money is returned.</div></div><span class="pill">'+returnCases.filter(c=>['submitted','reviewing','approved','received'].includes(c.status)).length+' open</span></div>'+
      (rows?'<div class="table-wrap"><table><thead><tr><th>Case</th><th>Order / customer</th><th>Reason / description</th><th>Status / decision</th><th>Review actions</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty">No customer return requests have been submitted.</div>')+
      '</div>'+
      '<div class="panel"><div class="panel-head"><div><h3>Return case activity</h3><div class="panel-sub">Auditable record of submitted requests and staff decisions.</div></div><span class="pill">'+returnCaseEvents.length+' events</span></div>'+
      (returnCaseEvents.length?'<div class="store-order-timeline">'+returnCaseEvents.map(e=>{const c=returnCases.find(x=>String(x.id)===String(e.case_id));return '<div class="store-order-event"><div><b>'+esc(c?.case_number||'Return case')+'</b> · '+esc(String(e.event_type||'case update').replaceAll('_',' '))+'</div><div>'+esc(String(e.previous_status?e.previous_status+' → ':'')+e.new_status).replaceAll('_',' ')+'</div><small>'+new Date(e.created_at).toLocaleString()+(e.event_note?' · '+esc(e.event_note):'')+'</small></div>'}).join('')+'</div>':'<div class="empty">Return case activity will appear here.</div>')+'</div>';
  }

  function statusPill(status) {
    const warning = ['pending','cancelled','failed'].includes(String(status));
    return '<span class="pill '+(warning?'warn':'')+'">'+esc(String(status||'').replaceAll('_',' '))+'</span>';
  }
  function renderOrders() {
    const branchList = branches();
    const rows = orders.map(o=>{
      const next = o.order_status==='pending' ? '<button class="btn small primary" data-order-status="'+esc(o.id)+'" data-next="confirmed">Confirm</button>' :
        o.order_status==='confirmed' ? '<button class="btn small" data-order-status="'+esc(o.id)+'" data-next="processing">Processing</button><button class="btn small" data-order-status="'+esc(o.id)+'" data-next="ready">Ready</button>' :
        o.order_status==='processing' ? '<button class="btn small" data-order-status="'+esc(o.id)+'" data-next="ready">Ready</button>' : '';
      const fulfil = ['confirmed','processing','ready'].includes(o.order_status) && !o.fulfilled_sale_id ?
        '<div class="field" style="min-width:155px"><select data-branch-for="'+esc(o.id)+'"><option value="">Choose branch…</option>'+branchList.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.name)+'</option>').join('')+'</select><button class="btn small primary" type="button" data-fulfil-order="'+esc(o.id)+'">Fulfil order</button></div>' : '';
      const payment = o.payment_status==='paid' || ['refunded','partially_refunded'].includes(o.payment_status) ? '' :
        '<button class="btn small" type="button" data-payment-order="'+esc(o.id)+'">Mark payment received</button>';
      const refund = canManageStoreExtras && ['paid','partially_refunded'].includes(o.payment_status) ? '<button class="btn small" type="button" data-refund-order="'+esc(o.id)+'">Record refund</button>' : '';
      const reference = o.customer_payment_reference ? '<small>Reference: '+esc(o.customer_payment_reference)+'</small>' : '';
      const method = String(o.payment_method||'not selected').replaceAll('_',' ');
      const fulfilment = String(o.fulfilment_method||'delivery').replaceAll('_',' ');
      return '<tr><td><b>'+esc(o.order_number)+'</b><br><small>'+new Date(o.created_at).toLocaleString()+'</small></td>'+
        '<td><b>'+esc(o.customer_name)+'</b><br><small>'+esc(o.customer_phone||'')+'</small><br><small>'+esc(o.customer_email||'')+'</small></td>'+
        '<td>'+money(o.total_amount)+'<br><small>'+esc(o.currency_code||business()?.currency_code||'SLE')+'</small></td>'+
        '<td>'+statusPill(o.order_status)+'<br>'+statusPill(o.payment_status)+'</td>'+
        '<td><small>'+esc(fulfilment)+' · '+esc(method)+'</small><br>'+reference+'</td>'+
        '<td>'+next+' '+payment+' '+refund+' '+fulfil+(o.fulfilled_sale_id?'<small>Sale recorded: '+esc(o.fulfilled_sale_id)+'</small>':'')+'</td></tr>';
    }).join('');
    return '<div class="stats"><div class="stat"><div class="stat-head">All orders</div><strong>'+orders.length+'</strong></div><div class="stat"><div class="stat-head">Awaiting confirmation</div><strong>'+orders.filter(o=>o.order_status==='pending').length+'</strong></div><div class="stat"><div class="stat-head">Awaiting payment</div><strong>'+orders.filter(o=>!['paid','refunded','partially_refunded'].includes(o.payment_status)).length+'</strong></div><div class="stat"><div class="stat-head">Fulfilled</div><strong>'+orders.filter(o=>!!o.fulfilled_sale_id).length+'</strong></div></div>'+
      '<div class="panel"><div class="panel-head"><div><h3>Customer orders</h3><div class="panel-sub">Review incoming orders, confirm payment, update progress and fulfil against a branch.</div></div><button class="btn small" type="button" id="refreshOrders">Refresh orders</button></div>'+
      (orders.length?'<div class="table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Order / payment status</th><th>Fulfilment / payment method</th><th>Actions</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty">No online orders have arrived yet. Publish your store and share its link with customers.</div>')+
      '</div>'+
      '<div class="panel"><div class="panel-head"><div><h3>Order activity timeline</h3><div class="panel-sub">A record of order creation and order/payment status changes for this business workspace.</div></div><span class="pill">'+orderEvents.length+' events</span></div>'+
      (orderEvents.length?'<div class="store-order-timeline">'+orderEvents.map(ev=>{const order=orders.find(o=>String(o.id)===String(ev.order_id));const label=ev.event_type==='order_created'?'Order received':ev.event_type==='payment_status_changed'?'Payment status changed':'Order status changed';const change=(ev.previous_value?String(ev.previous_value).replaceAll('_',' ')+' → ':'')+String(ev.new_value||'').replaceAll('_',' ');return '<div class="store-order-event"><div><b>'+esc(order?.order_number||'Online order')+'</b> · '+esc(label)+'</div><div>'+esc(change)+'</div><small>'+new Date(ev.created_at).toLocaleString()+(order?.customer_name?' · '+esc(order.customer_name):'')+'</small></div>'}).join('')+'</div>':'<div class="empty">New order activity will appear here automatically.</div>')+'</div>'+
      (canManageStoreExtras?'<div class="panel"><div class="panel-head"><div><h3>Refund register</h3><div class="panel-sub">Refunds recorded by an owner or administrator. Actual money transfers must be completed through your payment provider or bank.</div></div><span class="pill">'+refundRecords.length+' records</span></div>'+(refundRecords.length?'<div class="table-wrap"><table><thead><tr><th>Order</th><th>Refund amount</th><th>Reason</th><th>Reference</th><th>Date</th></tr></thead><tbody>'+refundRecords.map(x=>'<tr><td>'+esc(orders.find(o=>o.id===x.order_id)?.order_number||'Order')+'</td><td>'+money(x.amount)+'</td><td>'+esc(x.reason)+'</td><td>'+esc(x.refund_reference||'—')+'</td><td>'+new Date(x.created_at).toLocaleString()+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">No refunds have been recorded.</div>')+'</div>':'');
  }
  async function render() {
    const view = document.getElementById('view');
    if (!view) return;
    view.innerHTML = '<div class="panel"><h3>Loading Online Store…</h3><p class="panel-sub">Connecting to your active business workspace.</p></div>';
    try {
      await loadData();
      const body = currentTab==='settings' ? renderSettings() : currentTab==='catalogue' ? renderCatalogue() : currentTab==='coupons' && canManageStoreExtras ? renderCoupons() : currentTab==='reviews' && canManageStoreExtras ? renderReviews() : currentTab==='returns' && canManageStoreExtras ? renderReturnCases() : renderOrders();
      view.innerHTML = shell(body);
      bind();
    } catch (e) {
      view.innerHTML = '<div class="panel"><h2>Online Store could not load</h2><p class="panel-sub">'+esc(e.message||e)+'</p><p class="panel-sub">Check that you are signed in and your account has an active business role. Store settings require owner, admin or manager access; order management also supports cashiers.</p><button class="btn primary" id="storeRetry" type="button">Try again</button></div>';
      document.getElementById('storeRetry')?.addEventListener('click',render);
    }
  }
  function bind() {
    document.querySelectorAll('[data-store-tab]').forEach(b=>b.addEventListener('click',()=>{currentTab=b.dataset.storeTab;render()}));
    document.getElementById('storeRefresh')?.addEventListener('click',render);
    document.getElementById('refreshOrders')?.addEventListener('click',render);
    document.querySelectorAll('[data-return-case]').forEach(b=>b.addEventListener('click',async()=>{
      const next=b.dataset.nextStatus;
      const needsNote=['rejected','resolved','closed'].includes(next);
      const noteText=prompt(needsNote?'Enter the reason or resolution note (required):':'Optional staff note for this decision:','');
      if(noteText===null)return;
      if(needsNote&&noteText.trim().length<5){notify('Enter at least five characters explaining this decision.');return}
      b.disabled=true;
      const {data,error}=await client().rpc('manage_online_store_return_case',{p_case_id:b.dataset.returnCase,p_new_status:next,p_resolution_note:noteText.trim()||null});
      if(error){notify(error.message);b.disabled=false;return}
      notify('Return case updated: '+next.replaceAll('_',' ')+'.');await render();
    }));
    document.getElementById('storeCouponForm')?.addEventListener('submit',async e=>{
      e.preventDefault();
      const fd=new FormData(e.currentTarget),code=String(fd.get('code')||'').trim().toUpperCase(),type=String(fd.get('discount_type')||'percentage'),value=Number(fd.get('discount_value')),minimum=Number(fd.get('minimum_order_amount')||0),limitText=String(fd.get('usage_limit')||'').trim();
      const limit=limitText?Number(limitText):null;
      if(!/^[A-Z0-9_-]{3,40}$/.test(code)){notify('Use 3–40 letters, numbers, hyphens or underscores for the coupon code.');return}
      if(!Number.isFinite(value)||value<=0||(type==='percentage'&&value>100)||!Number.isFinite(minimum)||minimum<0||(limit!==null&&(!Number.isInteger(limit)||limit<1))){notify('Check the discount, minimum basket and usage limit.');return}
      const parseDate=x=>x?new Date(x).toISOString():null;
      let startsAt,endsAt;try{startsAt=parseDate(fd.get('starts_at'));endsAt=parseDate(fd.get('ends_at'));if(startsAt&&endsAt&&new Date(endsAt)<=new Date(startsAt))throw new Error()}catch(_){notify('The coupon end date must be after its start date.');return}
      const {error}=await client().from('online_store_coupons').insert({business_id:business().id,code,description:String(fd.get('description')||'').trim()||null,discount_type:type,discount_value:value,minimum_order_amount:minimum,usage_limit:limit,starts_at:startsAt,ends_at:endsAt,is_active:true});
      if(error){notify(error.code==='23505'?'That coupon code already exists for this business.':error.message);return}
      notify('Coupon created.');await render();
    });
    document.querySelectorAll('[data-coupon-toggle]').forEach(b=>b.addEventListener('click',async()=>{
      b.disabled=true;const {error}=await client().from('online_store_coupons').update({is_active:b.dataset.active!=='true',updated_at:new Date().toISOString()}).eq('id',b.dataset.couponToggle).eq('business_id',business().id);
      if(error){notify(error.message);b.disabled=false;return}notify('Coupon status updated.');await render();
    }));
    document.querySelectorAll('[data-review-status]').forEach(b=>b.addEventListener('click',async()=>{
      b.disabled=true;const {error}=await client().from('online_store_reviews').update({status:b.dataset.nextStatus,updated_at:new Date().toISOString()}).eq('id',b.dataset.reviewStatus).eq('business_id',business().id);
      if(error){notify(error.message);b.disabled=false;return}notify('Review '+b.dataset.nextStatus+'.');await render();
    }));
    document.getElementById('storeSettingsForm')?.addEventListener('submit',async e=>{
      e.preventDefault();
      const form=e.currentTarget, fd=new FormData(form), biz=business();
      const slug=String(fd.get('slug')||'').trim().toLowerCase();
      if(!/^[a-z0-9][a-z0-9-]{2,59}$/.test(slug)){notify('Use a valid store slug: 3–60 lowercase letters, numbers or hyphens.');return}
      const methods=fd.getAll('payment_methods').map(x=>String(x));
      const deliveryEnabled=fd.get('delivery_enabled')==='on';
      const pickupEnabled=fd.get('pickup_enabled')==='on';
      const compatibleDelivery=methods.some(x=>['cash_on_delivery','bank_transfer','mobile_money'].includes(x));
      const compatiblePickup=methods.some(x=>['cash_on_pickup','bank_transfer','mobile_money'].includes(x));
      if(!methods.length){notify('Enable at least one customer payment method.');return}
      if(deliveryEnabled&&!compatibleDelivery){notify('Enable cash on delivery, bank transfer or Mobile Money for delivery orders.');return}
      if(pickupEnabled&&!compatiblePickup){notify('Enable cash on pickup, bank transfer or Mobile Money for pickup orders.');return}
      const imageUrl=(value,label)=>{const raw=String(value||'').trim();if(!raw)return null;try{const u=new URL(raw);if(u.protocol!=='https:')throw new Error();return u.href}catch(_){throw new Error('Enter a valid HTTPS '+label+' URL.')}};
      let logoUrl,coverUrl;try{logoUrl=imageUrl(fd.get('logo_url'),'logo image');coverUrl=imageUrl(fd.get('cover_image_url'),'cover image')}catch(err){notify(err.message);return}
      const fee=Number(fd.get('delivery_fee')||0),minimum=Number(fd.get('minimum_order_amount')||0);
      if(!Number.isFinite(fee)||fee<0||!Number.isFinite(minimum)||minimum<0){notify('Delivery fee and minimum order must be zero or greater.');return}
      const payload={business_id:biz.id,slug,display_name:String(fd.get('display_name')||'').trim(),tagline:String(fd.get('tagline')||'').trim()||null,description:String(fd.get('description')||'').trim()||null,announcement:String(fd.get('announcement')||'').trim()||null,logo_url:logoUrl,cover_image_url:coverUrl,accent_color:String(fd.get('accent_color')||'#087a43'),contact_phone:String(fd.get('contact_phone')||'').trim()||null,contact_email:String(fd.get('contact_email')||'').trim()||null,delivery_enabled:fd.get('delivery_enabled')==='on',pickup_enabled:fd.get('pickup_enabled')==='on',delivery_fee:fee,minimum_order_amount:minimum,payment_methods:methods,payment_instructions:String(fd.get('payment_instructions')||'').trim()||null,is_published:fd.get('is_published')==='on',accepts_orders:fd.get('accepts_orders')==='on',updated_at:new Date().toISOString()};
      if(!payload.delivery_enabled&&!payload.pickup_enabled&&payload.accepts_orders){notify('Enable delivery or pickup before accepting orders.');return}
      const {error}=await client().from('online_storefronts').upsert(payload,{onConflict:'business_id'});
      if(error){notify(error.message);return}
      notify('Store settings saved.');
      await render();
    });
    const storeShareUrl=()=>new URL('storefront.html?store='+encodeURIComponent(currentStore.slug),location.href).href;
    const storeShareText=()=> 'Shop online at '+(currentStore.display_name||bizName())+': '+storeShareUrl();
    document.getElementById('shareStoreWhatsApp')?.addEventListener('click',()=>window.open('https://wa.me/?text='+encodeURIComponent(storeShareText()),'_blank','noopener'));
    document.getElementById('shareStoreFacebook')?.addEventListener('click',()=>window.open('https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(storeShareUrl()),'_blank','noopener'));
    document.getElementById('shareStoreSMS')?.addEventListener('click',()=>location.href='sms:?body='+encodeURIComponent(storeShareText()));
    document.getElementById('shareStoreEmail')?.addEventListener('click',()=>location.href='mailto:?subject='+encodeURIComponent('Shop online at '+(currentStore.display_name||bizName()))+'&body='+encodeURIComponent(storeShareText()));
    document.getElementById('shareStoreNative')?.addEventListener('click',async()=>{const data={title:currentStore.display_name||bizName(),text:storeShareText(),url:storeShareUrl()};if(navigator.share){try{await navigator.share(data)}catch(e){}}else{try{await navigator.clipboard.writeText(storeShareText());notify('Store link copied.')}catch(e){notify(storeShareText())}}});
    document.getElementById('copyStoreLink')?.addEventListener('click',async()=>{
      const url=storeShareUrl();
      try{await navigator.clipboard.writeText(url);notify('Storefront link copied.')}catch(e){notify(url)}
    });
    document.querySelectorAll('[data-save-product]').forEach(b=>b.addEventListener('click',async()=>{
      const id=b.dataset.saveProduct, price=document.querySelector('[data-online-price="'+id+'"]')?.value, published=document.querySelector('[data-publish-product="'+id+'"]')?.checked, featured=document.querySelector('[data-feature-product="'+id+'"]')?.checked, image=document.querySelector('[data-product-image="'+id+'"]')?.value||'', description=document.querySelector('[data-product-description="'+id+'"]')?.value||'';
      if(price!==''&&(!Number.isFinite(Number(price))||Number(price)<0)){notify('Enter a valid online price.');return}
      let imageUrl=null;if(image.trim()){try{const u=new URL(image.trim());if(u.protocol!=='https:')throw new Error();imageUrl=u.href}catch(_){notify('Use a valid HTTPS product image URL.');return}}
      const {error}=await client().from('online_store_products').upsert({business_id:business().id,product_id:id,is_published:!!published,online_price:price===''?null:Number(price),image_url:imageUrl,image_alt:products.find(p=>String(p.id)===String(id))?.name||'',description:description.trim()||null,is_featured:!!featured},{onConflict:'business_id,product_id'});
      if(error){notify(error.message);return}
      notify('Product online settings saved.');
      await render();
    }));
    document.querySelectorAll('[data-payment-order]').forEach(b=>b.addEventListener('click',async()=>{
      const order=orders.find(o=>String(o.id)===String(b.dataset.paymentOrder));
      const reference=prompt('Payment reference or receipt number (optional; leave blank for cash on delivery/pickup):',order?.customer_payment_reference||'');
      if(reference===null)return;
      if(!confirm('Confirm that the full payment for '+(order?.order_number||'this order')+' has actually been received and independently verified?'))return;
      b.disabled=true;
      const {error}=await client().rpc('update_online_store_order_payment',{p_order_id:b.dataset.paymentOrder,p_new_status:'paid',p_payment_reference:reference.trim()||null});
      if(error){notify(error.message);b.disabled=false;return}
      notify('Payment verification recorded.');
      await render();
    }));
    document.querySelectorAll('[data-refund-order]').forEach(b=>b.addEventListener('click',async()=>{
      const order=orders.find(o=>String(o.id)===String(b.dataset.refundOrder));if(!order)return;
      const amountText=prompt('Refund amount (maximum '+money(order.total_amount)+')');if(amountText===null)return;
      const amount=Number(amountText);if(!Number.isFinite(amount)||amount<=0){notify('Enter a valid refund amount.');return}
      const reason=prompt('Reason for refund:');if(reason===null||reason.trim().length<3){notify('A refund reason is required.');return}
      const reference=prompt('Refund transaction reference (optional):');if(reference===null)return;
      if(!confirm('Record '+money(amount)+' as refunded for '+order.order_number+'? Confirm only after the money has actually been returned to the customer.'))return;
      b.disabled=true;const {data,error}=await client().rpc('record_online_store_refund',{p_order_id:order.id,p_amount:amount,p_reason:reason.trim(),p_refund_reference:reference.trim()||null});
      if(error){notify(error.message);b.disabled=false;return}notify('Refund recorded. Payment status: '+data.payment_status.replaceAll('_',' '));await render();
    }));
    document.querySelectorAll('[data-order-status]').forEach(b=>b.addEventListener('click',async()=>{
      b.disabled=true;
      const {data,error}=await client().rpc('update_online_store_order_status',{p_order_id:b.dataset.orderStatus,p_new_status:b.dataset.next,p_internal_notes:null});
      if(error){notify(error.message);b.disabled=false;return}
      notify('Order updated: '+b.dataset.next);
      await render();
    }));
    document.querySelectorAll('[data-fulfil-order]').forEach(b=>b.addEventListener('click',async()=>{
      const id=b.dataset.fulfilOrder, branchId=document.querySelector('[data-branch-for="'+id+'"]')?.value;
      if(!branchId){notify('Select the branch that will fulfil this order.');return}
      if(!confirm('Fulfil this order from the selected branch? This will deduct stock and create a business sale.'))return;
      b.disabled=true;
      const {data,error}=await client().rpc('fulfil_online_store_order',{p_order_id:id,p_branch_id:branchId});
      if(error){notify(error.message);b.disabled=false;return}
      notify(data?.status==='already_fulfilled'?'This order was already fulfilled.':'Order fulfilled and sale recorded.');
      await render();
    }));
  }
  window.whiteLionStorefront = {open:openPage,render};
  function attachStorefrontNavigation(){
    const nav=document.getElementById('nav');
    if(!nav)return;
    let button=document.getElementById('storefrontNavLink');
    if(!button){
      button=document.createElement('button');
      button.id='storefrontNavLink';button.type='button';button.innerHTML='<span class="ico">🛍</span>Online Store';
      nav.appendChild(button);
    }
    if(button.dataset.storefrontBound!=='yes'){
      button.dataset.storefrontBound='yes';
      button.addEventListener('click',openPage);
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attachStorefrontNavigation);
  else attachStorefrontNavigation();
  window.addEventListener('whiteLionCloudReady',()=>{if(typeof state!=='undefined'&&state.page==='storefront')render()});
  window.addEventListener('whiteLionWorkspaceChanged',()=>{if(typeof state!=='undefined'&&state.page==='storefront')render()});
})();