/* Koroma Leone Tech — public storefront customer tools. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let api = null, store = null, favourites = [], wishlistMode = false, selectedReviewProduct = null;
  let mediaStream = null, scanActive = false, couponCode = '', couponBusy = false;
  const recentOrdersKey = () => 'klt-store-history-' + (store?.slug || 'unknown');
  const favouritesKey = () => 'klt-store-favourites-' + (store?.slug || 'unknown');
  const readJSON = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; } catch (_) { return fallback; } };
  const writeJSON = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {} };
  const note = (id, text, kind='') => { const node=$(id); if(node){node.textContent=text;node.className=kind;} };
  const currency = amount => api?.money ? api.money(amount) : String(amount);
  function getItems(){ return api?.getItems?.() || []; }
  function getCartSubtotal(){ return (api?.getCart?.() || []).reduce((n,row)=>n+Number(row.price||0)*Number(row.quantity||0),0); }
  function saveFavourites(){ writeJSON(favouritesKey(), favourites); updateWishlistButton(); }
  function updateWishlistButton(){ const b=$('wishlistToggle'); if(b)b.textContent=(wishlistMode?'Show all':'♡ Saved items')+' ('+favourites.length+')'; }
  function setWishlistMode(on){
    wishlistMode=!!on;
    api?.setProductFilter?.(wishlistMode ? p => favourites.includes(String(p.product_id)) : null);
    updateWishlistButton();
    note('message', wishlistMode ? 'Showing your saved products on this device.' : 'Showing all published products.', 'success');
  }
  function addCustomerCardTools(){
    if(!api || !store)return;
    document.querySelectorAll('#products .product-card').forEach(card=>{
      if(card.dataset.customerTools==='yes')return;
      const add=card.querySelector('[data-add]');
      const id=add?.dataset.add;
      const product=getItems().find(p=>String(p.product_id)===String(id));
      if(!id||!product)return;
      card.dataset.customerTools='yes';
      const rating=document.createElement('div');
      rating.className='customer-card-rating';
      const count=Number(product.review_count||0), average=Number(product.rating_average||0);
      rating.textContent=count ? '★ '+average.toFixed(1)+' · '+count+' review'+(count===1?'':'s') : 'No customer reviews yet';
      card.querySelector('.product-copy')?.appendChild(rating);
      const actions=document.createElement('div');
      actions.className='customer-card-tools';
      const fav=document.createElement('button');
      fav.type='button';fav.dataset.wishlist=id;
      fav.textContent=favourites.includes(String(id))?'♥ Saved':'♡ Save';
      const share=document.createElement('button');
      share.type='button';share.dataset.shareProduct=id;share.textContent='Share';
      const review=document.createElement('button');
      review.type='button';review.dataset.reviewProduct=id;review.textContent='Reviews / rate';
      actions.append(fav,share,review);
      card.querySelector('.product-copy')?.appendChild(actions);
    });
    renderRecommendations();
  }
  const productObserver = new MutationObserver(addCustomerCardTools);
  if($('products')) productObserver.observe($('products'),{childList:true,subtree:true});

  async function shareProduct(id){
    const p=getItems().find(x=>String(x.product_id)===String(id));
    if(!p)return;
    const url=new URL(location.href);url.hash='product-'+id;
    const data={title:p.name,text:p.name+' at '+store.display_name,url:url.href};
    try{
      if(navigator.share) await navigator.share(data);
      else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(data.text+' — '+url.href);note('message','Product link copied.','success')}
      else note('message',url.href);
    }catch(e){ if(e?.name!=='AbortError') note('message','Could not open the sharing options. Copy this link: '+url.href,'error'); }
  }
  function setWhatsapp(){
    const link=$('storeWhatsappLink');
    const digits=String(store.contact_phone||'').replace(/\D/g,'');
    if(link && digits.length>=7){link.href='https://wa.me/'+digits+'?text='+encodeURIComponent('Hello '+(store.display_name||'there')+', I am contacting you about your online store.');link.hidden=false;}
  }
  function renderRecommendations(){
    const panel=$('recommendedSection'),host=$('recommendedProducts');
    if(!panel||!host||!api)return;
    const rows=getItems(), cart=api.getCart?.()||[];
    const inCart=new Set(cart.map(x=>String(x.id)));
    const categories=new Set(cart.map(x=>rows.find(p=>String(p.product_id)===String(x.id))?.category).filter(Boolean));
    const candidates=rows.filter(p=>!inCart.has(String(p.product_id)) && Number(p.stock_available||0)>0)
      .sort((a,b)=>(Number(categories.has(b.category))-Number(categories.has(a.category))) || (Number(!!b.is_featured)-Number(!!a.is_featured)) || Number(b.rating_average||0)-Number(a.rating_average||0))
      .slice(0,4);
    panel.hidden=!candidates.length;
    host.innerHTML=candidates.map(p=>'<article class="recommend-item"><b>'+esc(p.name)+'</b><span>'+currency(p.price)+'</span><div style="margin-top:8px"><button type="button" class="secondary-button" data-rec-add="'+esc(p.product_id)+'">Add to basket</button></div></article>').join('');
  }

  function barcodeFind(code){
    const value=String(code||'').trim().toLowerCase();
    if(!value)return note('barcodeStatus','Enter or scan a barcode first.','error');
    const p=getItems().find(row=>String(row.barcode||'').trim().toLowerCase()===value || String(row.sku||'').trim().toLowerCase()===value);
    if(!p){note('barcodeStatus','No published product matches that barcode or SKU. Ask the store to check its product catalogue.','error');return}
    if(Number(p.stock_available||0)<=0){note('barcodeStatus',p.name+' is currently out of stock.','error');return}
    api.addToCart(p.product_id);
    note('barcodeStatus','Found '+p.name+'. Added to your basket.','success');
    document.getElementById('product-'+p.product_id)?.scrollIntoView({behavior:'smooth',block:'center'});
  }
  $('barcodeSearchForm')?.addEventListener('submit',e=>{e.preventDefault();barcodeFind($('barcodeInput').value)});
  async function stopScanner(){
    scanActive=false;
    if(mediaStream){mediaStream.getTracks().forEach(t=>t.stop());mediaStream=null}
    if($('barcodeVideo')){$('barcodeVideo').pause();$('barcodeVideo').srcObject=null;$('barcodeVideo').hidden=true}
    if($('barcodeStopButton'))$('barcodeStopButton').hidden=true;
    if($('barcodeScanButton'))$('barcodeScanButton').hidden=false;
  }
  $('barcodeStopButton')?.addEventListener('click',stopScanner);
  $('barcodeScanButton')?.addEventListener('click',async()=>{
    const video=$('barcodeVideo');
    if(!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia){
      note('barcodeStatus','This browser does not provide camera barcode detection. Enter the barcode or SKU manually above.');return;
    }
    try{
      let detector;try{const supported=await BarcodeDetector.getSupportedFormats?.();const wanted=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','qr_code'].filter(x=>!supported||supported.includes(x));detector=wanted.length?new BarcodeDetector({formats:wanted}):new BarcodeDetector()}catch(_){detector=new BarcodeDetector()}
      mediaStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      video.srcObject=mediaStream;video.hidden=false;await video.play();
      scanActive=true;$('barcodeStopButton').hidden=false;$('barcodeScanButton').hidden=true;
      note('barcodeStatus','Point the rear camera at the product barcode. Keep the code inside the camera frame.');
      const scan=async()=>{
        if(!scanActive)return;
        try{
          const found=await detector.detect(video);
          if(found.length){
            const raw=found[0].rawValue;
            $('barcodeInput').value=raw;
            await stopScanner();
            barcodeFind(raw);
            return;
          }
        }catch(_){}
        if(scanActive)requestAnimationFrame(scan);
      };
      requestAnimationFrame(scan);
    }catch(error){
      await stopScanner();
      note('barcodeStatus','Camera could not start. Allow camera access in your browser settings or enter the barcode manually.','error');
    }
  });

  $('wishlistToggle')?.addEventListener('click',()=>setWishlistMode(!wishlistMode));
  document.addEventListener('click',event=>{
    const target=event.target.closest?.('[data-wishlist],[data-share-product],[data-review-product],[data-rec-add]');
    if(!target)return;
    if(target.dataset.wishlist){
      const id=String(target.dataset.wishlist);
      favourites=favourites.includes(id)?favourites.filter(x=>x!==id):[...favourites,id];
      saveFavourites();
      target.textContent=favourites.includes(id)?'♥ Saved':'♡ Save';
      if(wishlistMode)api.setProductFilter(p=>favourites.includes(String(p.product_id)));
      addCustomerCardTools();
    }else if(target.dataset.shareProduct){shareProduct(target.dataset.shareProduct)}
    else if(target.dataset.reviewProduct){openReviews(target.dataset.reviewProduct)}
    else if(target.dataset.recAdd){api?.addToCart?.(target.dataset.recAdd)}
  });

  const recentOrders=()=>readJSON(recentOrdersKey(),[]);
  function saveRecentOrder(order){
    if(!order?.order_number)return;
    const list=recentOrders().filter(x=>x.order_number!==order.order_number);
    list.unshift({order_number:order.order_number,created_at:new Date().toISOString(),total_amount:Number(order.total_amount||0),currency_code:order.currency_code||store.currency_code||'SLE'});
    writeJSON(recentOrdersKey(),list.slice(0,8));renderOrderHistory();
  }
  function renderOrderHistory(){
    const host=$('orderHistoryList');if(!host)return;
    const rows=recentOrders();
    host.innerHTML=rows.length?rows.map(o=>'<button type="button" data-history-order="'+esc(o.order_number)+'">'+esc(o.order_number)+'</button>').join(''):'<small style="color:var(--muted)">Your recent orders from this device will appear here.</small>';
  }
  $('orderHistoryList')?.addEventListener('click',event=>{
    const b=event.target.closest('[data-history-order]');if(b)$('trackOrderNumber').value=b.dataset.historyOrder;
  });
  $('trackOrdersToggle')?.addEventListener('click',()=>{
    const panel=$('orderTrackerPanel');panel.hidden=!panel.hidden;
    if(!panel.hidden)panel.scrollIntoView({behavior:'smooth',block:'nearest'});
  });
  $('orderTrackerForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const orderNumber=$('trackOrderNumber').value.trim(),phone=$('trackOrderPhone').value.trim(),button=event.submitter||event.currentTarget.querySelector('button[type=submit]');
    button.disabled=true;button.textContent='Checking…';
    try{
      const {data,error}=await api.getClient().rpc('get_public_store_order_status',{p_slug:store.slug,p_order_number:orderNumber,p_customer_phone:phone});
      if(error)throw error;
      const host=$('orderTrackerResult');host.hidden=false;
      if(data?.status!=='success'){host.textContent=data?.message||'Order not found.';return}
      const o=data.order;
      const deliveryBlock=data.delivery?.tracking_code
        ? '<p><b>Delivery:</b> '+esc(String(data.delivery.delivery_status||'not yet dispatched').replaceAll('_',' '))+' · <a href="delivery-tracking.html?code='+encodeURIComponent(data.delivery.tracking_code)+'" target="_blank" rel="noopener">Open live tracking</a></p>'
        : (o.fulfilment_method==='delivery' ? '<p>Delivery tracking will appear here after your order is dispatched.</p>' : '');
      const returnBlock=o.return_eligible
        ? '<form id="publicReturnRequestForm" class="tracker-fields" style="margin-top:12px"><label style="grid-column:1/-1">Request a return <select id="publicReturnReason" required><option value="damaged">Item arrived damaged</option><option value="wrong_item">Wrong item received</option><option value="not_as_described">Item not as described</option><option value="missing_item">Missing item</option><option value="quality_issue">Quality issue</option><option value="other">Other reason</option></select></label><label style="grid-column:1/-1">Describe the issue <textarea id="publicReturnDescription" required minlength="5" maxlength="1500" rows="3" placeholder="Explain which item is affected and what happened"></textarea></label><button type="submit" id="publicReturnSubmit">Submit return request</button><p id="publicReturnMessage" role="status" aria-live="polite" style="grid-column:1/-1"></p></form>'
        : '<p><small>Return requests are available after delivery or collection, within the 14-day return window.</small></p>';
      host.innerHTML='<h4>Order '+esc(o.order_number)+'</h4><p><b>Order status:</b> '+esc(String(o.order_status).replaceAll('_',' '))+'</p><p><b>Payment:</b> '+esc(String(o.payment_status).replaceAll('_',' '))+'</p><p><b>Fulfilment:</b> '+esc(String(o.fulfilment_method).replaceAll('_',' '))+'</p>'+deliveryBlock+'<ul>'+(data.items||[]).map(i=>'<li>'+esc(i.product_name)+' × '+esc(i.quantity)+' — '+currency(i.line_total)+'</li>').join('')+'</ul><p><b>Total:</b> '+currency(o.total_amount)+' · Updated '+new Date(o.updated_at).toLocaleString()+'</p><div class="notice" style="margin-top:10px"><b>Returns and after-sales support</b>'+returnBlock+'</div>';
      host.querySelector('#publicReturnRequestForm')?.addEventListener('submit',async formEvent=>{
        formEvent.preventDefault();
        const submit=host.querySelector('#publicReturnSubmit'),messageNode=host.querySelector('#publicReturnMessage');
        submit.disabled=true;submit.textContent='Submitting request…';messageNode.textContent='';
        try{
          const {data:result,error:returnError}=await api.getClient().rpc('request_public_store_return',{
            p_slug:store.slug,p_order_number:orderNumber,p_customer_phone:phone,
            p_reason:host.querySelector('#publicReturnReason').value,
            p_description:host.querySelector('#publicReturnDescription').value.trim()
          });
          if(returnError)throw returnError;
          messageNode.textContent=result?.message||(result?.status==='already_open'?'A return request is already open: '+result.case_number:'Return request submitted.');
          if(result?.case_number)messageNode.textContent+=' Reference: '+result.case_number+'.';
          if(result?.status==='success'||result?.status==='already_open')host.querySelector('#publicReturnRequestForm').remove();
        }catch(returnError){messageNode.textContent=returnError.message||'Your return request could not be submitted.'}
        finally{if(host.querySelector('#publicReturnSubmit')){submit.disabled=false;submit.textContent='Submit return request'}}
      });
      saveRecentOrder({order_number:o.order_number,total_amount:o.total_amount,currency_code:o.currency_code});
    }catch(error){const host=$('orderTrackerResult');host.hidden=false;host.textContent=error.message||'Could not check this order.'}
    finally{button.disabled=false;button.textContent='Track order'}
  });

  async function applyCoupon(code,quiet=false){
    code=String(code||'').trim().toUpperCase();
    if(!code){api.setAppliedCoupon(null);couponCode='';note('couponMessage','Enter a coupon code first.');return}
    if(couponBusy)return;
    const subtotal=getCartSubtotal();
    if(subtotal<=0){note('couponMessage','Add products to your basket before applying a coupon.','error');return}
    couponBusy=true;
    if($('applyCouponButton'))$('applyCouponButton').disabled=true;
    try{
      const {data,error}=await api.getClient().rpc('get_public_store_coupon',{p_slug:store.slug,p_code:code,p_subtotal:subtotal});
      if(error)throw error;
      if(data?.status!=='success'){
        api.setAppliedCoupon(null);couponCode='';
        note('couponMessage',data?.message||'This coupon cannot be applied.','error');
        return;
      }
      couponCode=code;
      api.setAppliedCoupon({code:code,discount_amount:Number(data.discount_amount||0)});
      note('couponMessage',code+' applied. You save '+currency(data.discount_amount)+'.','success');
    }catch(error){
      api.setAppliedCoupon(null);couponCode='';
      note('couponMessage',error.message||'Coupon validation failed.','error');
    }finally{
      couponBusy=false;if($('applyCouponButton'))$('applyCouponButton').disabled=false;
    }
  }
  $('applyCouponButton')?.addEventListener('click',()=>applyCoupon($('couponInput').value));
  $('couponInput')?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();applyCoupon(event.currentTarget.value)}});
  let couponRefreshTimer=null;
  window.addEventListener('kltCartChanged',()=>{
    renderRecommendations();
    if(couponCode && !couponBusy){
      clearTimeout(couponRefreshTimer);
      couponRefreshTimer=setTimeout(()=>applyCoupon(couponCode,true),250);
    }
  });

  async function loadReviews(productId){
    const {data,error}=await api.getClient().rpc('get_public_store_reviews',{p_slug:store.slug,p_product_id:productId});
    if(error)throw error;
    const host=$('productReviewList'),rows=Array.isArray(data)?data:[];
    host.innerHTML=rows.length?'<b>Published customer reviews</b>'+rows.map(r=>'<div style="padding:8px 0;border-bottom:1px solid #edf2ee"><b>'+'★'.repeat(Number(r.rating)||0)+'</b> · '+esc(r.customer_name||'Customer')+'<p style="margin:4px 0">'+esc(r.review_text)+'</p><small>'+new Date(r.created_at).toLocaleDateString()+'</small></div>').join(''):'No approved reviews have been published for this product yet.';
  }
  async function openReviews(productId){
    selectedReviewProduct=getItems().find(p=>String(p.product_id)===String(productId));
    if(!selectedReviewProduct)return;
    $('reviewProductName').textContent=selectedReviewProduct.name;
    $('reviewMessage').textContent='Verified purchases only. New reviews are checked by the store before publication.';
    $('productReviewList').textContent='Loading published reviews…';
    $('reviewDialog').showModal ? $('reviewDialog').showModal() : ($('reviewDialog').open=true);
    try{await loadReviews(productId)}catch(e){$('productReviewList').textContent='Could not load reviews right now.'}
  }
  $('closeReviewDialog')?.addEventListener('click',()=>$('reviewDialog').close());
  $('reviewForm')?.addEventListener('submit',async event=>{
    event.preventDefault();if(!selectedReviewProduct)return;
    const button=$('submitReviewButton');button.disabled=true;button.textContent='Submitting…';
    try{
      const {data,error}=await api.getClient().rpc('submit_public_store_review',{
        p_slug:store.slug,p_order_number:$('reviewOrderNumber').value.trim(),
        p_customer_phone:$('reviewPhone').value.trim(),
        p_product_id:selectedReviewProduct.product_id,
        p_rating:Number($('reviewRating').value),p_review_text:$('reviewText').value.trim()
      });
      if(error)throw error;
      $('reviewMessage').textContent=data?.message||'Review submitted for moderation.';
      $('reviewText').value='';
    }catch(error){$('reviewMessage').textContent=error.message||'Review could not be submitted.'}
    finally{button.disabled=false;button.textContent='Submit review'}
  });

  function init(){
    api=window.kltOnlineStore;
    if(!api?.getStore?.())return;
    store=api.getStore();
    const saved=readJSON(favouritesKey(),[]);
    favourites=Array.isArray(saved)?saved.map(String):[];
    updateWishlistButton();renderOrderHistory();setWhatsapp();addCustomerCardTools();renderRecommendations();
    if(location.hash.startsWith('#product-'))setTimeout(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView({behavior:'smooth',block:'center'}),500);
  }
  window.addEventListener('kltStorefrontReady',init);
  window.addEventListener('kltOrderPlaced',event=>saveRecentOrder(event.detail));
  window.addEventListener('kltCartChanged',renderRecommendations);
  if(window.kltOnlineStore?.getStore?.())init();
})();