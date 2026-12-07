/* Koroma Leone Tech — private customer support ticket centre. */
(function () {
  'use strict';

  if (window.__koromaSupportTicketsLoaded) return;
  window.__koromaSupportTicketsLoaded = true;

  const SUPABASE_URL = 'https://nclncqlgnxnijlumznnt.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX';
  const BUCKET = 'platform-support-attachments';
  const root = document.getElementById('support-ticket-centre');
  if (!root) return;

  const $ = function (id) { return document.getElementById(id); };
  const state = { client:null, user:null, developer:false, tickets:[], businesses:[], selectedId:null, filter:'all', busy:false };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]);
    });
  }
  function statusLabel(value) {
    return ({submitted:'Submitted',in_progress:'In progress',resolved:'Resolved',closed:'Closed'})[value] || value || 'Unknown';
  }
  function categoryLabel(value) {
    return ({
      account_access:'Account access',
      billing_payments:'Billing and payments',
      technical_issue:'Technical issue',
      data_sync:'Data and synchronisation',
      training:'Training and how-to',
      other:'Other'
    })[value] || value || 'Other';
  }
  function dateLabel(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
  }
  function setStatus(message, isError) {
    const node = $('st-app-status');
    if (!node) return;
    node.textContent = message || '';
    node.classList.toggle('st-error', !!isError);
  }
  function showMode(mode) {
    $('st-auth-gate').hidden = mode !== 'auth';
    $('st-customer-panel').hidden = mode !== 'customer';
    $('st-developer-panel').hidden = mode !== 'developer';
    $('st-signed-in').textContent = state.user ? state.user.email || 'Signed in' : '';
  }
  function loadSdk() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    const sources = [
      'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js',
      'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'
    ];
    return new Promise(function (resolve, reject) {
      let index = 0;
      function next() {
        if (window.supabase && window.supabase.createClient) return resolve();
        if (index >= sources.length) return reject(new Error('The secure sign-in library could not be loaded. Check your internet connection and reload this page.'));
        const script = document.createElement('script');
        script.src = sources[index++];
        script.async = true;
        script.onload = function () {
          if (window.supabase && window.supabase.createClient) resolve();
          else next();
        };
        script.onerror = function () { script.remove(); next(); };
        document.head.appendChild(script);
      }
      next();
    });
  }

  async function loadBusinesses() {
    const select = $('st-business');
    if (!select) return;
    select.innerHTML = '<option value="">General account support (no workspace)</option>';
    const result = await state.client.from('businesses').select('id,name').order('name');
    if (result.error) return;
    state.businesses = result.data || [];
    state.businesses.forEach(function (business) {
      const option = document.createElement('option');
      option.value = business.id;
      option.textContent = business.name;
      select.appendChild(option);
    });
  }

  function ticketListMarkup(rows) {
    if (!rows.length) return '<div class="st-empty">No support requests found. Submit a request and its reference will appear here.</div>';
    return rows.map(function (ticket) {
      const active = String(ticket.id) === String(state.selectedId);
      return '<button type="button" class="st-ticket-item" data-st-ticket="' + escapeHtml(ticket.id) + '" aria-current="' + (active ? 'true' : 'false') + '">' +
        '<span class="st-ticket-item-top"><strong>' + escapeHtml(ticket.reference) + '</strong><span class="st-status-pill st-status-' + escapeHtml(ticket.status) + '">' + escapeHtml(statusLabel(ticket.status)) + '</span></span>' +
        '<span class="st-ticket-subject">' + escapeHtml(ticket.subject) + '</span>' +
        '<small>' + escapeHtml(categoryLabel(ticket.category)) + ' · ' + escapeHtml(dateLabel(ticket.last_activity_at || ticket.created_at)) + '</small>' +
        (state.developer ? '<small class="st-requester">' + escapeHtml(ticket.requester_email || 'Customer account') + '</small>' : '') +
      '</button>';
    }).join('');
  }

  async function loadTickets() {
    setStatus('Loading support requests…');
    let query = state.client.from('platform_support_tickets')
      .select('id,reference,user_id,requester_email,business_id,category,subject,description,attachment_path,status,priority,created_at,updated_at,last_activity_at')
      .order('last_activity_at', {ascending:false})
      .limit(state.developer ? 200 : 50);
    if (!state.developer) query = query.eq('user_id', state.user.id);
    const result = await query;
    if (result.error) throw result.error;
    state.tickets = result.data || [];

    if (state.developer) {
      const filter = state.filter;
      const filtered = filter === 'all' ? state.tickets : state.tickets.filter(function (ticket) { return ticket.status === filter; });
      $('st-developer-list').innerHTML = ticketListMarkup(filtered);
      $('st-total-count').textContent = String(state.tickets.length);
      $('st-open-count').textContent = String(state.tickets.filter(function (ticket) { return ['submitted','in_progress'].includes(ticket.status); }).length);
      $('st-resolved-count').textContent = String(state.tickets.filter(function (ticket) { return ticket.status === 'resolved'; }).length);
      $('st-closed-count').textContent = String(state.tickets.filter(function (ticket) { return ticket.status === 'closed'; }).length);
    } else {
      $('st-customer-list').innerHTML = ticketListMarkup(state.tickets);
    }

    if (!state.selectedId || !state.tickets.some(function (ticket) { return String(ticket.id) === String(state.selectedId); })) {
      state.selectedId = state.tickets.length ? state.tickets[0].id : null;
    }
    if (state.developer) {
      const visibleTicket = state.tickets.find(function (ticket) { return String(ticket.id) === String(state.selectedId); });
      if (visibleTicket && state.filter !== 'all' && visibleTicket.status !== state.filter) state.selectedId = null;
    }
    if (state.selectedId) await openTicket(state.selectedId);
    else {
      $('st-customer-thread').innerHTML = '<div class="st-empty">Select a support request to read the conversation.</div>';
      $('st-developer-thread').innerHTML = '<div class="st-empty">Select a ticket from the queue to review and respond.</div>';
    }
    setStatus(state.tickets.length ? 'Support requests loaded.' : 'No support requests yet.');
  }

  async function attachmentLink(path) {
    if (!path) return '';
    const result = await state.client.storage.from(BUCKET).createSignedUrl(path, 300);
    if (result.error || !result.data || !result.data.signedUrl) return '<p class="st-attachment-note">An attachment is recorded, but it could not be opened.</p>';
    return '<p class="st-attachment"><a href="' + escapeHtml(result.data.signedUrl) + '" target="_blank" rel="noopener noreferrer">Open attached screenshot ↗</a><small>Private link · expires in 5 minutes</small></p>';
  }

  async function openTicket(id) {
    state.selectedId = id;
    const ticket = state.tickets.find(function (item) { return String(item.id) === String(id); });
    if (!ticket) return;
    const listId = state.developer ? 'st-developer-list' : 'st-customer-list';
    const list = $(listId);
    if (list) list.innerHTML = ticketListMarkup(state.developer && state.filter !== 'all'
      ? state.tickets.filter(function (item) { return item.status === state.filter; })
      : state.tickets);
    const host = $(state.developer ? 'st-developer-thread' : 'st-customer-thread');
    host.innerHTML = '<div class="st-empty">Loading conversation…</div>';

    const result = await state.client.from('platform_support_ticket_messages')
      .select('id,ticket_id,author_user_id,author_role,message,created_at')
      .eq('ticket_id', id)
      .order('created_at', {ascending:true});
    if (result.error) throw result.error;

    const messages = result.data || [];
    const attachment = await attachmentLink(ticket.attachment_path);
    const messagesHtml = messages.map(function (message) {
      const mine = String(message.author_user_id) === String(state.user.id);
      const author = message.author_role === 'developer' ? 'Koroma Leone Tech Support' : (mine ? 'You' : 'Customer');
      return '<div class="st-message ' + (message.author_role === 'developer' ? 'st-from-developer' : 'st-from-customer') + '">' +
        '<div class="st-message-meta"><strong>' + escapeHtml(author) + '</strong><time>' + escapeHtml(dateLabel(message.created_at)) + '</time></div>' +
        '<p>' + escapeHtml(message.message).replace(/\n/g, '<br>') + '</p></div>';
    }).join('');

    const header = '<div class="st-thread-head"><div><span class="st-ticket-ref">' + escapeHtml(ticket.reference) + '</span>' +
      '<h3>' + escapeHtml(ticket.subject) + '</h3><p>' + escapeHtml(categoryLabel(ticket.category)) + ' · Submitted ' + escapeHtml(dateLabel(ticket.created_at)) + '</p>' +
      (state.developer ? '<p class="st-requester-line">Customer: ' + escapeHtml(ticket.requester_email || 'Account email unavailable') + '</p>' : '') +
      '</div><span class="st-status-pill st-status-' + escapeHtml(ticket.status) + '">' + escapeHtml(statusLabel(ticket.status)) + '</span></div>';
    const details = '<div class="st-ticket-description"><strong>Request details</strong><p>' + escapeHtml(ticket.description).replace(/\n/g, '<br>') + '</p>' + attachment + '</div>';
    let controls = '';
    if (state.developer) {
      controls = '<div class="st-admin-controls"><label>Status<select id="st-ticket-status">' +
        ['submitted','in_progress','resolved','closed'].map(function (value) { return '<option value="' + value + '"' + (ticket.status === value ? ' selected' : '') + '>' + statusLabel(value) + '</option>'; }).join('') +
        '</select></label><label>Priority<select id="st-ticket-priority">' +
        ['low','normal','high','urgent'].map(function (value) { return '<option value="' + value + '"' + (ticket.priority === value ? ' selected' : '') + '>' + value.charAt(0).toUpperCase() + value.slice(1) + '</option>'; }).join('') +
        '</select></label><button class="btn small" id="st-save-ticket">Save ticket settings</button></div>';
    }
    const reply = ticket.status === 'closed' && !state.developer
      ? '<p class="st-closed-note">This request is closed. Submit a new request if you need further assistance.</p>'
      : '<form class="st-reply-form" id="st-reply-form"><label for="st-reply-message">Reply</label><textarea id="st-reply-message" rows="3" maxlength="5000" required placeholder="Write your reply…"></textarea><button class="btn primary" type="submit">Send reply</button></form>';
    host.innerHTML = header + details + controls + '<div class="st-conversation"><h4>Conversation</h4>' +
      (messagesHtml || '<div class="st-empty">No messages are available for this request.</div>') + '</div>' + reply;

    $('st-reply-form')?.addEventListener('submit', sendReply);
    $('st-save-ticket')?.addEventListener('click', saveTicketSettings);
  }

  async function submitTicket(event) {
    event.preventDefault();
    if (state.busy) return;
    const form = $('st-new-ticket');
    const subject = $('st-subject').value.trim();
    const message = $('st-message').value.trim();
    const category = $('st-category').value;
    const businessId = $('st-business').value || null;
    const file = $('st-attachment').files[0] || null;
    if (subject.length < 4 || message.length < 10) {
      setStatus('Enter a subject of at least 4 characters and a description of at least 10 characters.', true);
      return;
    }
    if (file && (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5242880)) {
      setStatus('Attach a JPG, PNG or WebP image no larger than 5 MB.', true);
      return;
    }
    state.busy = true;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    let uploadedPath = null;
    try {
      if (file) {
        const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        uploadedPath = state.user.id + '/' + crypto.randomUUID() + '.' + ext;
        const upload = await state.client.storage.from(BUCKET).upload(uploadedPath, file, {
          cacheControl:'3600', upsert:false, contentType:file.type
        });
        if (upload.error) throw upload.error;
      }
      const created = await state.client.from('platform_support_tickets').insert({
        business_id:businessId,
        category:category,
        subject:subject,
        description:message,
        attachment_path:uploadedPath
      }).select('id').single();
      if (created.error) throw created.error;
      state.selectedId = created.data.id;
      form.reset();
      setStatus('Your request has been submitted. A ticket reference has been created.');
      await loadTickets();
    } catch (error) {
      if (uploadedPath) {
        try { await state.client.storage.from(BUCKET).remove([uploadedPath]); } catch (_) {}
      }
      setStatus(error && error.message ? error.message : 'The support request could not be submitted. Please retry.', true);
    } finally {
      state.busy = false;
      button.disabled = false;
    }
  }

  async function sendReply(event) {
    event.preventDefault();
    if (state.busy || !state.selectedId) return;
    const input = $('st-reply-message');
    const message = input.value.trim();
    if (message.length < 2) return;
    state.busy = true;
    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const result = await state.client.from('platform_support_ticket_messages').insert({
        ticket_id:state.selectedId,
        message:message
      });
      if (result.error) throw result.error;
      setStatus('Reply sent.');
      await loadTickets();
    } catch (error) {
      setStatus(error && error.message ? error.message : 'Your reply could not be sent.', true);
    } finally {
      state.busy = false;
      if (button) button.disabled = false;
    }
  }

  async function saveTicketSettings() {
    if (state.busy || !state.developer || !state.selectedId) return;
    state.busy = true;
    const status = $('st-ticket-status').value;
    const priority = $('st-ticket-priority').value;
    try {
      const result = await state.client.from('platform_support_tickets')
        .update({status:status,priority:priority})
        .eq('id', state.selectedId)
        .select('id')
        .maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) throw new Error('The ticket settings were not saved. Check developer permissions and retry.');
      setStatus('Ticket settings saved.');
      await loadTickets();
    } catch (error) {
      setStatus(error && error.message ? error.message : 'Ticket settings could not be saved.', true);
    } finally {
      state.busy = false;
    }
  }

  function attachEvents() {
    $('st-new-ticket')?.addEventListener('submit', submitTicket);
    $('st-refresh-customer')?.addEventListener('click', function () { loadTickets().catch(function (e) { setStatus(e.message, true); }); });
    $('st-refresh-developer')?.addEventListener('click', function () { loadTickets().catch(function (e) { setStatus(e.message, true); }); });
    $('st-developer-filter')?.addEventListener('change', function (event) {
      state.filter = event.target.value;
      $('st-developer-list').innerHTML = ticketListMarkup(state.filter === 'all'
        ? state.tickets
        : state.tickets.filter(function (ticket) { return ticket.status === state.filter; }));
      const active = state.tickets.find(function (ticket) { return String(ticket.id) === String(state.selectedId); });
      if (active && state.filter !== 'all' && active.status !== state.filter) {
        state.selectedId = null;
        $('st-developer-thread').innerHTML = '<div class="st-empty">Select a ticket from this filter.</div>';
      }
    });
    root.addEventListener('click', function (event) {
      const button = event.target.closest('[data-st-ticket]');
      if (!button) return;
      const id = button.getAttribute('data-st-ticket');
      openTicket(id).catch(function (e) { setStatus(e.message, true); });
    });
  }

  async function start() {
    try {
      setStatus('Connecting to the secure support centre…');
      await loadSdk();
      state.client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
      });
      const sessionResult = await state.client.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      if (!sessionResult.data.session) {
        showMode('auth');
        setStatus('Sign in to your Koroma Leone Tech account before submitting or viewing support requests.');
        return;
      }
      const userResult = await state.client.auth.getUser();
      if (userResult.error || !userResult.data.user) {
        showMode('auth');
        setStatus('Your sign-in session could not be verified. Return to the platform and sign in again.', true);
        return;
      }
      state.user = userResult.data.user;
      const developerResult = await state.client.rpc('is_platform_developer');
      state.developer = !developerResult.error && developerResult.data === true;
      attachEvents();
      if (state.developer) {
        showMode('developer');
        await loadTickets();
      } else {
        showMode('customer');
        await loadBusinesses();
        await loadTickets();
      }
    } catch (error) {
      showMode('auth');
      setStatus(error && error.message ? error.message : 'The support centre could not connect. Reload while online and try again.', true);
    }
  }

  start();
})();