(() => {
'use strict';
const SUPABASE_URL='https://nclncqlgnxnijlumznnt.supabase.co';
const SUPABASE_KEY='sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX';
const $=id=>document.getElementById(id);
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeImage=value=>{try{const u=new URL(String(value||''),location.href);return u.protocol==='https:'?u.href:''}catch(_){return ''}};
let sb,store,items=[],cart=new Map(),category='All',search='',sort='featured',externalProductFilter=null,appliedCoupon=null;
const methodLabels={cash_on_delivery:'Cash on delivery',cash_on_pickup:'Cash on pickup',bank_transfer:'Bank transfer',mobile_money:'Mobile Money'};
const money=value=>{
 const currency=store?.currency_code||'SLE';
 try{return new Intl.NumberFormat('en-US',{style:'currency',currency,maximumFractionDigits:currency==='SLE'?0:2}).format(Number(value||0))}
 catch(_){return currency+' '+Number(value||0).toFixed(2)}
};
const methodAllowed=(method,fulfilment)=>method==='bank_transfer'||method==='mobile_money'||(method==='cash_on_delivery'&&fulfilment==='delivery')||(method==='cash_on_pickup'&&fulfilment==='pickup');
function message(text,kind=''){const node=$('message');node.className=kind;node.textContent=text}
function visibleItems(){
 let rows=items.slice();
 if(category!=='All')rows=rows.filter(p=>(p.category||'Uncategorised')===category);
 if(search){const q=search.toLowerCase();rows=rows.filter(p=>[p.name,p.sku,p.barcode,p.category,p.description].some(x=>String(x||'').toLowerCase().includes(q)))}
 if(externalProductFilter)rows=rows.filter(externalProductFilter);
 if(sort==='price-low')rows.sort((a,b)=>Number(a.price)-Number(b.price));
 else if(sort==='price-high')rows.sort((a,b)=>Number(b.price)-Number(a.price));
 else if(sort==='name')rows.sort((a,b)=>String(a.name).localeCompare(String(b.name)));
 else rows.sort((a,b)=>Number(!!b.is_featured)-Number(!!a.is_featured)||Number(a.sort_order)-Number(b.sort_order)||String(a.name).localeCompare(String(b.name)));
 return rows;
}
function totalQuantity(){return [...cart.values()].reduce((n,x)=>n+x.quantity,0)}
function subtotal(){return [...cart.values()].reduce((n,x)=>n+x.price*x.quantity,0)}
function selectedFulfilment(){return $('fulfilmentMethod')?.value||(store?.delivery_enabled?'delivery':'pickup')}
function currentDeliveryFee(){return selectedFulfilment()==='delivery'?Number(store?.delivery_fee||0):0}
function drawCategories(){
 const categories=['All',...new Set(items.map(p=>p.category||'Uncategorised').filter(Boolean))];
 $('categories').innerHTML=categories.map(c=>'<button type="button" class="category-chip '+(c===category?'active':'')+'" data-category="'+esc(c)+'">'+esc(c)+'</button>').join('');
 $('categories').querySelectorAll('[data-category]').forEach(b=>b.addEventListener('click',()=>{category=b.dataset.category;drawCategories();drawProducts()}));
}
function drawProducts(){
 const rows=visibleItems();
 $('productCount').textContent=rows.length+' product'+(rows.length===1?'':'s');
 $('products').innerHTML=rows.length?rows.map(p=>{
  const stock=Math.max(0,Number(p.stock_available||0)), entry=cart.get(p.product_id);
  const image=safeImage(p.image_url);
  return '<article class="product-card" id="product-'+esc(p.product_id)+'">'+
   '<div class="product-image">'+(image?'<img src="'+esc(image)+'" alt="'+esc(p.image_alt||p.name)+'" loading="lazy" referrerpolicy="no-referrer">':'<div class="image-placeholder"><span>KL</span><small>'+esc(p.category||'PRODUCT')+'</small></div>')+
   (p.is_featured?'<span class="featured-badge">Featured</span>':'')+'</div>'+
   '<div class="product-copy"><div class="product-category">'+esc(p.category||'General')+'</div><h3>'+esc(p.name)+'</h3><p>'+esc(p.description||'')+'</p>'+
   '<div class="stock-line '+(stock>0?'':'out')+'">'+(stock>0?'In stock · '+esc(stock)+' '+esc(p.unit||'units'):'Currently unavailable')+'</div>'+
   '<div class="product-buy"><strong>'+money(p.price)+'</strong><button type="button" class="add-button" data-add="'+esc(p.product_id)+'" '+(stock<=0?'disabled':'')+'>'+(entry?'Add another':'Add to basket')+' <span aria-hidden="true">＋</span></button></div></div></article>';
 }).join(''):'<div class="empty-products"><span>⌕</span><h3>No matching products</h3><p>Try another search or select a different category.</p><button type="button" class="secondary-button" id="clearFilters">Clear filters</button></div>';
 $('products').querySelectorAll('[data-add]').forEach(b=>b.addEventListener('click',()=>addToCart(b.dataset.add)));
 $('clearFilters')?.addEventListener('click',()=>{$('productSearch').value='';search='';category='All';drawCategories();drawProducts()});
}
function addToCart(id){
 const p=items.find(x=>String(x.product_id)===String(id));if(!p)return;
 const stock=Math.max(0,Number(p.stock_available||0));
 const row=cart.get(String(id))||{id:String(id),name:p.name,price:Number(p.price),quantity:0,max:stock,sku:p.sku};
 if(row.quantity+1>row.max){message('The available stock limit has been reached. Contact the store for current availability.','error');return}
 row.quantity++;cart.set(String(id),row);persistCart();drawCart();message('Added to your basket.','success');
}
function changeQuantity(id,delta){
 const row=cart.get(String(id));if(!row)return;
 const next=row.quantity+delta;
 if(next<=0)cart.delete(String(id));
 else if(next>row.max){message('The displayed stock limit has been reached.','error');return}
 else row.quantity=next;
 persistCart();drawCart();message('');
}
function buildCheckoutOptions(){
 const allowed=Array.isArray(store.payment_methods)?store.payment_methods:[];
 const fulfilSelect=$('fulfilmentMethod');
 const fulfilOptions=[];
 if(store.delivery_enabled)fulfilOptions.push('<option value="delivery">Home / business delivery</option>');
 if(store.pickup_enabled)fulfilOptions.push('<option value="pickup">Collect from store</option>');
 fulfilSelect.innerHTML=fulfilOptions.join('');
 if(!fulfilOptions.length){$('checkoutForm').hidden=true;message('This store has not enabled delivery or pickup. Please contact the business.','error');return}
 const paymentSelect=$('paymentMethod');
 const oldMethod=paymentSelect.value;
 function refreshPayments(){
  const mode=fulfilSelect.value;
  const choices=allowed.filter(x=>methodAllowed(x,mode));
  paymentSelect.innerHTML=choices.map(x=>'<option value="'+esc(x)+'">'+esc(methodLabels[x]||x)+'</option>').join('');
  if(choices.includes(oldMethod))paymentSelect.value=oldMethod;
  else if(choices.includes('cash_on_delivery'))paymentSelect.value='cash_on_delivery';
  else if(choices.includes('cash_on_pickup'))paymentSelect.value='cash_on_pickup';
  $('paymentEmpty').hidden=choices.length>0;
  $('paymentMethod').disabled=!choices.length;
  updatePaymentInstructions();
  updateAddressField();
  drawCartTotals();
 }
 function updatePaymentInstructions(){
  const method=paymentSelect.value;
  const needsInstructions=['bank_transfer','mobile_money'].includes(method);
  $('paymentInstructions').hidden=!needsInstructions;
  $('paymentInstructionsText').textContent=store.payment_instructions||'Contact the store using the details above to request its payment instructions. Do not send a payment to an unverified account.';
  $('paymentReferenceField').hidden=!needsInstructions;
 }
 function updateAddressField(){
  const delivery=fulfilSelect.value==='delivery';
  $('deliveryAddressField').hidden=!delivery;
  $('deliveryAddress').required=delivery;
 }
 fulfilSelect.addEventListener('change',()=>{refreshPayments()});
 paymentSelect.addEventListener('change',updatePaymentInstructions);
 refreshPayments();
}
function drawCartTotals(){
 const fee=currentDeliveryFee(),sub=subtotal(),discount=Number(appliedCoupon?.discount_amount||0),total=Math.max(0,sub+fee-discount),min=Number(store?.minimum_order_amount||0);
 const discountLine=$('couponDiscountLine');if(discountLine){discountLine.hidden=discount<=0;$('couponDiscountAmount').textContent='−'+money(discount)}
 $('cartSubtotal').textContent=money(sub);
 $('cartDelivery').textContent=money(fee);
 $('cartTotal').textContent=money(total);
 $('cartItemCount').textContent=String(totalQuantity());
 $('minimumNotice').hidden=!(min>0);
 $('minimumNotice').textContent=min>0?'Minimum order: '+money(min)+'. '+(sub<min?'Add '+money(min-sub)+' more to continue.':'Minimum reached.'):'';
 const belowMinimum=sub<min;
 $('submitOrder').disabled=!cart.size||belowMinimum||!store?.accepts_orders;
 $('checkoutHint').textContent=!cart.size?'Add products to your basket to place an order.':belowMinimum?'Your basket has not reached the minimum order amount.':'Review your details and place your order.';
}
function drawCart(){
 const entries=[...cart.values()];
 $('cart').innerHTML=entries.length?entries.map(x=>'<div class="cart-row"><div class="cart-row-main"><b>'+esc(x.name)+'</b><small>'+money(x.price)+' each</small><div class="qty"><button type="button" data-minus="'+esc(x.id)+'" aria-label="Remove one '+esc(x.name)+'">−</button><span>'+x.quantity+'</span><button type="button" data-plus="'+esc(x.id)+'" aria-label="Add one '+esc(x.name)+'">+</button></div></div><b>'+money(x.price*x.quantity)+'</b></div>').join(''):'<div class="empty-cart"><span>🛍</span><p>Your basket is empty.</p><small>Choose products to begin your order.</small></div>';
 $('cart').querySelectorAll('[data-minus]').forEach(b=>b.addEventListener('click',()=>changeQuantity(b.dataset.minus,-1)));
 $('cart').querySelectorAll('[data-plus]').forEach(b=>b.addEventListener('click',()=>changeQuantity(b.dataset.plus,1)));
 drawCartTotals();
 window.dispatchEvent(new Event('kltCartChanged'));
}
function persistCart(){
 if(!store?.slug)return;
 try{localStorage.setItem('klt-store-cart-'+store.slug,JSON.stringify([...cart.values()].map(x=>({id:x.id,quantity:x.quantity}))))}catch(e){}
}
function restoreCart(){
 if(!store?.slug)return;
 try{
  const saved=JSON.parse(localStorage.getItem('klt-store-cart-'+store.slug)||'[]');
  if(!Array.isArray(saved))return;
  saved.forEach(row=>{
   const p=items.find(x=>String(x.product_id)===String(row.id));
   const q=Math.max(0,Math.min(Number(row.quantity)||0,Number(p?.stock_available)||0));
   if(p&&q>0)cart.set(String(p.product_id),{id:String(p.product_id),name:p.name,price:Number(p.price),quantity:q,max:Number(p.stock_available)||0,sku:p.sku});
  });
 }catch(e){}
}
async function start(){
 try{
  if(!window.supabase?.createClient)throw new Error('The store service could not load. Refresh this page.');
  sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const slug=new URLSearchParams(location.search).get('store');
  if(!slug)throw new Error('This storefront link is incomplete. Ask the business for its store link.');
  const {data,error}=await sb.rpc('get_public_storefront',{p_slug:slug});
  if(error)throw error;
  if(!data||data.status!=='success')throw new Error(data?.message||'This storefront is unavailable.');
  store=data.storefront;items=data.products||[];restoreCart();$('storeBrand').textContent=store.display_name||'ONLINE STORE';
  const color=/^#[0-9a-f]{6}$/i.test(store.accent_color||'')?store.accent_color:'#087a43';
  document.documentElement.style.setProperty('--brand',color);
  document.title=(store.display_name||'Online Store')+' | Shop online';
  $('storeName').textContent=store.display_name||'Online Store';
  $('storeTagline').textContent=store.tagline||'Shop directly with this business.';
  $('storeDescription').textContent=store.description||'Explore the collection and place an order directly with the business.';
  $('storeContact').textContent=[store.contact_phone,store.contact_email].filter(Boolean).join(' · ');
  $('storeContact').hidden=!$('storeContact').textContent;
  $('storeCurrency').textContent=store.currency_code||'SLE';
  if(store.logo_url&&safeImage(store.logo_url)){$('storeLogo').src=safeImage(store.logo_url);$('storeLogo').hidden=false;$('storeMonogram').hidden=true}
  const cover=safeImage(store.cover_image_url);
  if(cover){$('storeHero').style.backgroundImage='linear-gradient(90deg,rgba(5,26,22,.9),rgba(5,26,22,.43)),url("'+cover.replace(/["\\]/g,'')+'")';$('storeHero').classList.add('has-cover')}
  if(store.announcement){$('announcement').textContent=store.announcement;$('announcement').hidden=false}
  if(!store.accepts_orders){message('This store is currently not accepting online orders. You can browse the catalogue or contact the business.','error');$('checkoutForm').hidden=true}
  buildCheckoutOptions();
  drawCategories();drawProducts();drawCart();
  window.dispatchEvent(new Event('kltStorefrontReady'));
 }catch(e){
  message(e.message||String(e),'error');
  $('products').innerHTML='<div class="empty-products"><h3>Storefront unavailable</h3><p>Check the store link or contact the business.</p></div>';
  $('checkoutForm').hidden=true;
 }
}
$('productSearch').addEventListener('input',e=>{search=e.target.value.trim();drawProducts()});
$('productSort').addEventListener('change',e=>{sort=e.target.value;drawProducts()});
$('clearBasket').addEventListener('click',()=>{cart.clear();persistCart();drawCart();message('Basket cleared.');clearCheckoutIdempotencyKey()});
// Duplicate-checkout protection: a slow/dropped mobile connection can make a
// request that actually succeeded server-side look like it failed in the
// browser. Reusing the same idempotency key across retries of the SAME
// checkout attempt lets the server recognise a retry and return the
// original order instead of creating a second, duplicate one. The key only
// rotates after a successful order (or if the customer clears their basket).
const IDEMPOTENCY_STORAGE_KEY='kltStorefrontCheckoutIdempotencyKey';
function newIdempotencyKey(){
 return(crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
  const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16)
 }))
}
function getCheckoutIdempotencyKey(){
 try{
  let key=sessionStorage.getItem(IDEMPOTENCY_STORAGE_KEY);
  if(!key){key=newIdempotencyKey();sessionStorage.setItem(IDEMPOTENCY_STORAGE_KEY,key)}
  return key
 }catch(_e){return newIdempotencyKey()}
}
function clearCheckoutIdempotencyKey(){
 try{sessionStorage.removeItem(IDEMPOTENCY_STORAGE_KEY)}catch(_e){/* best effort */}
}
$('checkoutForm').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!store||!store.accepts_orders){message('This store is not accepting orders.','error');return}
 const basket=[...cart.values()].map(x=>({product_id:x.id,quantity:x.quantity}));
 if(!basket.length){message('Add at least one product to your basket.','error');return}
 const sub=subtotal(),min=Number(store.minimum_order_amount||0);
 if(sub<min){message('Your basket is below the minimum order amount of '+money(min)+'.','error');return}
 const fd=new FormData(e.currentTarget),button=$('submitOrder');
 button.disabled=true;button.textContent='Submitting order…';message('Submitting your order securely…');
 try{
  const {data,error}=await sb.rpc('submit_public_store_order_v3',{
   p_slug:store.slug,
   p_customer_name:fd.get('customer_name'),
   p_customer_phone:fd.get('customer_phone'),
   p_delivery_address:fd.get('delivery_address')||null,
   p_items:basket,
   p_customer_email:fd.get('customer_email')||null,
   p_customer_notes:fd.get('customer_notes')||null,
   p_fulfilment_method:fd.get('fulfilment_method'),
   p_payment_method:fd.get('payment_method'),
   p_payment_reference:fd.get('payment_reference')||null,
   p_coupon_code:appliedCoupon?.code||null,
   p_idempotency_key:getCheckoutIdempotencyKey()
  });
  if(error)throw error;
  clearCheckoutIdempotencyKey();
  cart.clear();persistCart();appliedCoupon=null;drawCart();e.currentTarget.reset();
  $('orderConfirmationNumber').textContent=data.order_number;
  window.dispatchEvent(new CustomEvent('kltOrderPlaced',{detail:{order_number:data.order_number,total_amount:data.total_amount,currency_code:data.currency_code}}));
  $('orderConfirmationTotal').textContent=money(data.total_amount);
  $('orderConfirmation').hidden=false;
  $('orderConfirmation').scrollIntoView({behavior:'smooth',block:'center'});
  message('Your order was received. The business will contact you to confirm fulfilment and manual payment.','success');
 }catch(err){message(err.message||String(err),'error')}
 finally{button.disabled=false;button.textContent='Place order'}
});
window.kltOnlineStore={
 getStore:()=>store,
 getItems:()=>items.slice(),
 getCart:()=>[...cart.values()],
 addToCart,
 drawProducts,
 drawCart,
 setProductFilter(fn){externalProductFilter=typeof fn==='function'?fn:null;drawProducts()},
 setAppliedCoupon(value){appliedCoupon=value||null;drawCartTotals()},
 getAppliedCoupon:()=>appliedCoupon,
 getClient:()=>sb,
 money
};
start();
})();