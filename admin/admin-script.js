(function() {
    var ADM_URL = 'https://klnxybjaaxtlfabnzxcd.supabase.co';
    var ADM_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtsbnh5YmphYXh0bGZhYm56eGNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4NjA2MjksImV4cCI6MjA4OTQzNjYyOX0.uUAxzL-8nBkgqoYkQg74Ych0BzKFBVcN_IJlqoZ8tQM';
    var db = window.supabase.createClient(ADM_URL, ADM_KEY);
    var ADM_LOGIN_TIME_KEY = 'gi_admin_login_timestamp';
    var ADM_SESSION_MAX_AGE_MS = 10 * 60 * 60 * 1000; // 10 hours

    window.currentTableData = {};
    window.editState = {
        minibar_items: null,
        services: null,
        tours: null,
        rules: null,
        translations: null
    };

    // --- IMAGE UPLOAD ---
    async function uploadImage(file) {
        if (!file) return null;
        var ext = file.name.split('.').pop();
        var path = Date.now() + '_' + Math.random().toString(36).slice(2) + '.' + ext;
        var { error } = await db.storage.from('images').upload(path, file);
        if (error) { console.error('Upload Error:', error); alert('Upload failed: ' + error.message); return null; }
        var { data } = db.storage.from('images').getPublicUrl(path);
        return data.publicUrl;
    }

    // --- AUTH ---
    window.applyRolePermissions = function(role) {
        var sidebarLinks = document.querySelectorAll('.sidebar a');
        var allowedForAdmin = ['Notifications', 'Housekeeping Logs', 'HK Ratings', 'Bookings'];
        
        sidebarLinks.forEach(function(link) {
            if (link.classList.contains('logout-btn')) return; // always show logout
            var text = link.textContent.trim();
            
            if (role === 'guest') {
                link.style.display = 'none';
            } else if (role === 'admin') {
                var isAllowed = allowedForAdmin.some(function(allowed) { return text.includes(allowed); });
                link.style.display = isAllowed ? 'flex' : 'none';
            } else {
                // owner
                link.style.display = 'flex';
            }
        });
    };

    window.initializeAdminSession = async function(email) {
        var userRole = 'owner'; // Default fallback
        try {
            var { data, error } = await db.from('staff_roles').select('role').eq('email', email).single();
            if (data && data.role) {
                userRole = data.role;
            }
        } catch (e) {
            console.error('Role fetch error:', e);
        }

        applyRolePermissions(userRole);

        document.getElementById('login-screen').style.display = 'none';
        document.getElementById('dashboard').style.display = 'block';

        if (userRole === 'guest') {
            document.querySelector('.content').innerHTML = '<div style="padding: 40px; text-align: center;"><h2>Access Denied</h2><p>Guests do not have access to the admin panel.</p></div>';
        } else if (userRole === 'admin') {
            // Click the front most allowed link
            var firstAllowed = document.querySelector('.sidebar a[style*="display: flex"]');
            if (firstAllowed) firstAllowed.click();
            else loadData('bookings', renderBookings);
        } else {
            loadData('minibar_items', renderMinibar);
        }
    };

    window.login = async function() {
        var email = document.getElementById('email').value;
        var pass = document.getElementById('password').value;
        var { data, error } = await db.auth.signInWithPassword({ email: email, password: pass });
        if (error) { alert('Login Failed: ' + error.message); return; }
        localStorage.setItem(ADM_LOGIN_TIME_KEY, String(Date.now()));
        await initializeAdminSession(data.session.user.email);
    };

    window.logout = async function() {
        await db.auth.signOut();
        localStorage.removeItem(ADM_LOGIN_TIME_KEY);
        location.reload();
    };

    db.auth.getSession().then(async function(result) {
        if (result.data.session) {
            // Check 10-hour expiry
            var loginTime = localStorage.getItem(ADM_LOGIN_TIME_KEY);
            var elapsed = loginTime ? (Date.now() - parseInt(loginTime, 10)) : Infinity;
            if (elapsed >= ADM_SESSION_MAX_AGE_MS) {
                console.log('Admin: Session expired (10h). Signing out.');
                await db.auth.signOut();
                localStorage.removeItem(ADM_LOGIN_TIME_KEY);
                return; // stays on login screen
            }
            await initializeAdminSession(result.data.session.user.email);
        }
    });

    // --- SECTIONS ---
    var sectionMap = {
        'minibar_items': 'minibar-section',
        'services': 'services-section',
        'tours': 'tours-section',
        'rules': 'rules-section',
        'translations': 'translations-section',
        'notification_recipients': 'notifications-section',
        'housekeeping_requests': 'housekeeping-section',
        'housekeeping_ratings': 'ratings-section',
        'bookings': 'bookings-section',
        'hot_deals': 'hot-deals-section',
        'announcements': 'announcements-section',
        'app_settings': 'menu-toggles-section'
    };

    // Tables that support manual ordering via order_index
    var orderableTables = ['minibar_items', 'services', 'tours', 'rules', 'translations', 'hot_deals'];

    window.loadData = async function(table, renderCallback) {
        Object.values(sectionMap).forEach(function(id) {
            var el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        var sectionId = sectionMap[table];
        if (sectionId) {
            var el = document.getElementById(sectionId);
            if (el) el.style.display = 'block';
        }
        try {
            var selectFields = table === 'bookings' ? '*, services(title_ru, title_en), tours(title_ru, title_en)' : '*';
            var query = db.from(table).select(selectFields);

            // Orderable tables: sort by order_index first, then created_at as tiebreaker
            if (orderableTables.indexOf(table) !== -1) {
                query = query.order('order_index', { ascending: true }).order('created_at', { ascending: true });
            } else {
                query = query.order('created_at', { ascending: false });
            }

            var { data, error } = await query;
            if (error) { console.error('Load error:', error); renderCallback([]); return; }
            window.currentTableData[table] = data || [];
            renderCallback(data || []);
        } catch (e) {
            console.error('Fatal load error:', e);
            renderCallback([]);
        }
    };

    // --- MINIBAR ---
    window.renderMinibar = function(data) {
        var html = '<table><tr><th style="width:40px;"></th><th>Image</th><th>Name EN</th><th>Name RU</th><th>Name HY</th><th>Price</th><th>Actions</th></tr>';
        data.forEach(function(item) {
            html += '<tr draggable="true" data-id="' + item.id + '">' +
                '<td><span class="drag-handle" title="Drag to reorder">⠿</span></td>' +
                '<td><img src="' + item.image_url + '" width="50" onerror="this.src=\'https://placehold.co/50x50?text=No+Image\'"></td>' +
                '<td>' + (item.name_en || item.name || '') + '</td><td>' + (item.name_ru || '') + '</td><td>' + (item.name_hy || '') + '</td><td>' + item.price + ' AMD</td>' +
                '<td><div style="display:flex;gap:6px;">' +
                '<button class="btn-edit" onclick="startEditMinibar(\'' + item.id + '\')">Edit</button>' +
                '<button class="btn-danger" onclick="deleteItem(\'minibar_items\',\'' + item.id + '\',renderMinibar)">Delete</button></div></td></tr>';
        });
        html += '</table>';
        document.getElementById('minibar-table').innerHTML = html;
        initDragAndDrop('minibar-table', 'minibar_items', renderMinibar);
    };

    window.startEditMinibar = function(id) {
        var item = window.currentTableData['minibar_items'].find(function(i) { return i.id === id; });
        if (!item) return;
        window.editState.minibar_items = id;
        document.getElementById('mb-name-en').value = item.name_en || item.name || '';
        document.getElementById('mb-name-ru').value = item.name_ru || '';
        document.getElementById('mb-name-hy').value = item.name_hy || '';
        document.getElementById('mb-price').value = item.price || '';
        document.getElementById('mb-submit-btn').textContent = 'Update Item';
        document.getElementById('mb-cancel-btn').style.display = 'inline-flex';
        document.getElementById('minibar-section').scrollIntoView({behavior: "smooth"});
    };

    window.cancelEditMinibar = function() {
        window.editState.minibar_items = null;
        document.getElementById('mb-name-en').value = '';
        document.getElementById('mb-name-ru').value = '';
        document.getElementById('mb-name-hy').value = '';
        document.getElementById('mb-price').value = '';
        document.getElementById('mb-file').value = '';
        document.getElementById('mb-submit-btn').textContent = '+ Add Item';
        document.getElementById('mb-cancel-btn').style.display = 'none';
    };

    window.addMinibarItem = async function() {
        var name_en = document.getElementById('mb-name-en').value;
        var name_ru = document.getElementById('mb-name-ru').value || name_en;
        var name_hy = document.getElementById('mb-name-hy').value || name_en;
        var price = document.getElementById('mb-price').value;
        if (!name_en || !price) { alert('Fill in English name and price!'); return; }
        
        var file = document.getElementById('mb-file').files[0];
        var isEditing = window.editState.minibar_items !== null;
        var uploadUrl = null;
        if (file) { uploadUrl = await uploadImage(file); if (!uploadUrl) return; }
        
        var updateData = { name_en: name_en, name_ru: name_ru, name_hy: name_hy, price: parseInt(price) };
        if (uploadUrl) updateData.image_url = uploadUrl;

        var error;
        if (isEditing) {
            var res = await db.from('minibar_items').update(updateData).eq('id', window.editState.minibar_items);
            error = res.error;
        } else {
            updateData.image_url = uploadUrl || '';
            // Auto-assign order_index = max + 1 so new item appears at end
            updateData.order_index = getNextOrderIndex('minibar_items');
            var res = await db.from('minibar_items').insert([updateData]);
            error = res.error;
        }

        if (error) { alert('Error: ' + error.message); return; }
        window.cancelEditMinibar();
        loadData('minibar_items', renderMinibar);
    };

    // --- SERVICES (multi-lang) ---
    window.toggleServicePrice = function() {
        var type = document.getElementById('svc-type').value;
        var container = document.getElementById('svc-price-container');
        container.style.display = type === 'paid' ? 'block' : 'none';
    };

    window.renderServices = function(data) {
        var html = '<table><tr><th style="width:40px;"></th><th>Icon</th><th>Key</th><th>Title EN</th><th>Title RU</th><th>Title HY</th><th>Type & Price</th><th>Actions</th></tr>';
        data.forEach(function(item) {
            var priceDisplay = item.status_type === 'paid' && item.price ? ' (' + item.price + ')' : '';
            html += '<tr draggable="true" data-id="' + item.id + '">' +
                '<td><span class="drag-handle" title="Drag to reorder">⠿</span></td>' +
                '<td>' + item.icon + '</td><td>' + item.service_key + '</td>' +
                '<td>' + item.title_en + '</td><td>' + item.title_ru + '</td><td>' + item.title_hy + '</td>' +
                '<td>' + item.status_type + priceDisplay + '</td>' +
                '<td style="display:flex;gap:6px;">' +
                '<button class="btn-edit" onclick="startEditService(\'' + item.id + '\')">Edit</button>' +
                '<button class="btn-danger" onclick="deleteItem(\'services\',\'' + item.id + '\',renderServices)">Delete</button></td></tr>';
        });
        html += '</table>';
        document.getElementById('services-table').innerHTML = html;
        initDragAndDrop('services-table', 'services', renderServices);
    };

    window.startEditService = function(id) {
        var item = window.currentTableData['services'].find(function(i) { return i.id === id; });
        if (!item) return;
        window.editState.services = id;
        document.getElementById('svc-key').value = item.service_key || '';
        document.getElementById('svc-title-en').value = item.title_en || '';
        document.getElementById('svc-title-ru').value = item.title_ru || '';
        document.getElementById('svc-title-hy').value = item.title_hy || '';
        document.getElementById('svc-desc-en').value = item.description_en || '';
        document.getElementById('svc-desc-ru').value = item.description_ru || '';
        document.getElementById('svc-desc-hy').value = item.description_hy || '';
        document.getElementById('svc-type').value = item.status_type || 'free';
        document.getElementById('svc-price').value = item.price || '';
        document.getElementById('svc-icon').value = item.icon || '';
        document.getElementById('svc-has-calendar').checked = item.has_calendar || false;
        window.toggleServicePrice();
        document.getElementById('svc-submit-btn').textContent = 'Update Service';
        document.getElementById('svc-cancel-btn').style.display = 'inline-flex';
        document.getElementById('services-section').scrollIntoView({behavior: "smooth"});
    };

    window.cancelEditService = function() {
        window.editState.services = null;
        document.getElementById('svc-key').value = '';
        document.getElementById('svc-title-en').value = '';
        document.getElementById('svc-title-ru').value = '';
        document.getElementById('svc-title-hy').value = '';
        document.getElementById('svc-desc-en').value = '';
        document.getElementById('svc-desc-ru').value = '';
        document.getElementById('svc-desc-hy').value = '';
        document.getElementById('svc-type').value = 'free';
        document.getElementById('svc-price').value = '';
        document.getElementById('svc-icon').value = '';
        document.getElementById('svc-has-calendar').checked = false;
        document.getElementById('svc-file').value = '';
        window.toggleServicePrice();
        document.getElementById('svc-submit-btn').textContent = '+ Add Service';
        document.getElementById('svc-cancel-btn').style.display = 'none';
    };

    window.addService = async function() {
        var service_key = document.getElementById('svc-key').value;
        var title_en = document.getElementById('svc-title-en').value;
        var title_ru = document.getElementById('svc-title-ru').value || title_en;
        var title_hy = document.getElementById('svc-title-hy').value || title_en;
        var description_en = document.getElementById('svc-desc-en').value;
        var description_ru = document.getElementById('svc-desc-ru').value || description_en;
        var description_hy = document.getElementById('svc-desc-hy').value || description_en;
        var status_type = document.getElementById('svc-type').value;
        var price = status_type === 'paid' ? document.getElementById('svc-price').value : '';
        var icon = document.getElementById('svc-icon').value;
        var has_calendar = document.getElementById('svc-has-calendar').checked;
        var is_paid = status_type === 'paid';
        if (!service_key || !title_en) { alert('Fill in key and English title!'); return; }
        
        var files = document.getElementById('svc-file').files;
        var isEditing = window.editState.services !== null;
        var updateData = {
            service_key: service_key, title_en: title_en, title_ru: title_ru, title_hy: title_hy,
            description_en: description_en, description_ru: description_ru, description_hy: description_hy,
            status_type: status_type, price: price, icon: icon,
            has_calendar: has_calendar, is_paid: is_paid
        };

        if (files.length > 0) {
            var images = [];
            for (let i = 0; i < files.length; i++) {
                var url = await uploadImage(files[i]);
                if (url) images.push(url);
            }
            updateData.images = images;
        }

        var error;
        if (isEditing) {
            var res = await db.from('services').update(updateData).eq('id', window.editState.services);
            error = res.error;
        } else {
            if (!updateData.images) updateData.images = [];
            updateData.order_index = getNextOrderIndex('services');
            var res = await db.from('services').insert([updateData]);
            error = res.error;
        }

        if (error) { alert('Error: ' + error.message); return; }
        window.cancelEditService();
        loadData('services', renderServices);
    };

    // --- TOURS (multi-lang) ---
    window.renderTours = function(data) {
        var html = '<table><tr><th style="width:40px;"></th><th>Icon</th><th>Key</th><th>Title EN</th><th>Title RU</th><th>Title HY</th><th>Price</th><th>Actions</th></tr>';
        data.forEach(function(item) {
            html += '<tr draggable="true" data-id="' + item.id + '">' +
                '<td><span class="drag-handle" title="Drag to reorder">⠿</span></td>' +
                '<td>' + item.icon + '</td><td>' + item.tour_key + '</td>' +
                '<td>' + item.title_en + '</td><td>' + item.title_ru + '</td><td>' + item.title_hy + '</td>' +
                '<td>' + item.price + '</td>' +
                '<td style="display:flex;gap:6px;">' +
                '<button class="btn-edit" onclick="startEditTour(\'' + item.id + '\')">Edit</button>' +
                '<button class="btn-danger" onclick="deleteItem(\'tours\',\'' + item.id + '\',renderTours)">Delete</button></td></tr>';
        });
        html += '</table>';
        document.getElementById('tours-table').innerHTML = html;
        initDragAndDrop('tours-table', 'tours', renderTours);
    };

    window.startEditTour = function(id) {
        var item = window.currentTableData['tours'].find(function(i) { return i.id === id; });
        if (!item) return;
        window.editState.tours = id;
        document.getElementById('tour-key').value = item.tour_key || '';
        document.getElementById('tour-title-en').value = item.title_en || '';
        document.getElementById('tour-title-ru').value = item.title_ru || '';
        document.getElementById('tour-title-hy').value = item.title_hy || '';
        document.getElementById('tour-desc-en').value = item.description_en || '';
        document.getElementById('tour-desc-ru').value = item.description_ru || '';
        document.getElementById('tour-desc-hy').value = item.description_hy || '';
        document.getElementById('tour-price').value = item.price || '';
        document.getElementById('tour-icon').value = item.icon || '';
        document.getElementById('tour-has-calendar').checked = item.has_calendar !== false;
        document.getElementById('tour-submit-btn').textContent = 'Update Tour';
        document.getElementById('tour-cancel-btn').style.display = 'inline-flex';
        document.getElementById('tours-section').scrollIntoView({behavior: "smooth"});
    };

    window.cancelEditTour = function() {
        window.editState.tours = null;
        document.getElementById('tour-key').value = '';
        document.getElementById('tour-title-en').value = '';
        document.getElementById('tour-title-ru').value = '';
        document.getElementById('tour-title-hy').value = '';
        document.getElementById('tour-desc-en').value = '';
        document.getElementById('tour-desc-ru').value = '';
        document.getElementById('tour-desc-hy').value = '';
        document.getElementById('tour-price').value = '';
        document.getElementById('tour-icon').value = '';
        document.getElementById('tour-has-calendar').checked = true;
        document.getElementById('tour-file').value = '';
        document.getElementById('tour-submit-btn').textContent = '+ Add Tour';
        document.getElementById('tour-cancel-btn').style.display = 'none';
    };

    window.addTour = async function() {
        var tour_key = document.getElementById('tour-key').value;
        var title_en = document.getElementById('tour-title-en').value;
        var title_ru = document.getElementById('tour-title-ru').value || title_en;
        var title_hy = document.getElementById('tour-title-hy').value || title_en;
        var description_en = document.getElementById('tour-desc-en').value;
        var description_ru = document.getElementById('tour-desc-ru').value || description_en;
        var description_hy = document.getElementById('tour-desc-hy').value || description_en;
        var price = document.getElementById('tour-price').value;
        var icon = document.getElementById('tour-icon').value;
        var has_calendar = document.getElementById('tour-has-calendar').checked;
        if (!tour_key || !title_en) { alert('Fill in key and English title!'); return; }
        
        var files = document.getElementById('tour-file').files;
        var isEditing = window.editState.tours !== null;
        var updateData = {
            tour_key: tour_key, title_en: title_en, title_ru: title_ru, title_hy: title_hy,
            description_en: description_en, description_ru: description_ru, description_hy: description_hy,
            price: price, icon: icon, has_calendar: has_calendar
        };

        if (files.length > 0) {
            var images = [];
            for (let i = 0; i < files.length; i++) {
                var url = await uploadImage(files[i]);
                if (url) images.push(url);
            }
            updateData.images = images;
        }

        var error;
        if (isEditing) {
            var res = await db.from('tours').update(updateData).eq('id', window.editState.tours);
            error = res.error;
        } else {
            if (!updateData.images) updateData.images = [];
            updateData.order_index = getNextOrderIndex('tours');
            var res = await db.from('tours').insert([updateData]);
            error = res.error;
        }

        if (error) { alert('Error: ' + error.message); return; }
        window.cancelEditTour();
        loadData('tours', renderTours);
    };

    // --- RULES (multi-lang) ---
    window.renderRules = function(data) {
        var html = '<table><tr><th style="width:40px;"></th><th>Icon</th><th>Text EN</th><th>Text RU</th><th>Text HY</th><th>Actions</th></tr>';
        data.forEach(function(item) {
            html += '<tr draggable="true" data-id="' + item.id + '">' +
                '<td><span class="drag-handle" title="Drag to reorder">⠿</span></td>' +
                '<td>' + item.icon + '</td><td>' + item.text_en + '</td><td>' + item.text_ru + '</td><td>' + item.text_hy + '</td>' +
                '<td style="display:flex;gap:6px;">' +
                '<button class="btn-edit" onclick="startEditRule(\'' + item.id + '\')">Edit</button>' +
                '<button class="btn-danger" onclick="deleteItem(\'rules\',\'' + item.id + '\',renderRules)">Delete</button></td></tr>';
        });
        html += '</table>';
        document.getElementById('rules-table').innerHTML = html;
        initDragAndDrop('rules-table', 'rules', renderRules);
    };

    window.startEditRule = function(id) {
        var item = window.currentTableData['rules'].find(function(i) { return i.id === id; });
        if (!item) return;
        window.editState.rules = id;
        document.getElementById('rule-icon').value = item.icon || '';
        document.getElementById('rule-text-en').value = item.text_en || '';
        document.getElementById('rule-text-ru').value = item.text_ru || '';
        document.getElementById('rule-text-hy').value = item.text_hy || '';
        document.getElementById('rule-submit-btn').textContent = 'Update Rule';
        document.getElementById('rule-cancel-btn').style.display = 'inline-flex';
        document.getElementById('rules-section').scrollIntoView({behavior: "smooth"});
    };

    window.cancelEditRule = function() {
        window.editState.rules = null;
        document.getElementById('rule-icon').value = '';
        document.getElementById('rule-text-en').value = '';
        document.getElementById('rule-text-ru').value = '';
        document.getElementById('rule-text-hy').value = '';
        document.getElementById('rule-submit-btn').textContent = '+ Add Rule';
        document.getElementById('rule-cancel-btn').style.display = 'none';
    };

    window.addRule = async function() {
        var icon = document.getElementById('rule-icon').value;
        var text_en = document.getElementById('rule-text-en').value;
        var text_ru = document.getElementById('rule-text-ru').value || text_en;
        var text_hy = document.getElementById('rule-text-hy').value || text_en;
        if (!text_en) { alert('Fill in English text!'); return; }
        
        var isEditing = window.editState.rules !== null;
        var updateData = { icon: icon || '', text_en: text_en, text_ru: text_ru, text_hy: text_hy };
        var error;

        if (isEditing) {
            var res = await db.from('rules').update(updateData).eq('id', window.editState.rules);
            error = res.error;
        } else {
            updateData.order_index = getNextOrderIndex('rules');
            var res = await db.from('rules').insert([updateData]);
            error = res.error;
        }

        if (error) { alert('Error: ' + error.message); return; }
        window.cancelEditRule();
        loadData('rules', renderRules);
    };

    // --- TRANSLATIONS ---
    window.renderTranslations = function(data) {
        var html = '<table><tr><th style="width:40px;"></th><th>Key</th><th>EN</th><th>RU</th><th>HY</th><th>Actions</th></tr>';
        data.forEach(function(item) {
            html += '<tr draggable="true" data-id="' + item.id + '">' +
                '<td><span class="drag-handle" title="Drag to reorder">⠿</span></td>' +
                '<td><b>' + item.key + '</b></td><td>' + item.en + '</td><td>' + item.ru + '</td><td>' + item.hy + '</td>' +
                '<td style="display:flex;gap:6px;">' +
                '<button class="btn-edit" onclick="startEditTranslation(\'' + item.id + '\')">Edit</button>' +
                '<button class="btn-danger" onclick="deleteItem(\'translations\',\'' + item.id + '\',renderTranslations)">Delete</button></td></tr>';
        });
        html += '</table>';
        document.getElementById('translations-table').innerHTML = html;
        initDragAndDrop('translations-table', 'translations', renderTranslations);
    };

    window.startEditTranslation = function(id) {
        var item = window.currentTableData['translations'].find(function(i) { return i.id === id; });
        if (!item) return;
        window.editState.translations = id;
        document.getElementById('trans-key').value = item.key || '';
        document.getElementById('trans-en').value = item.en || '';
        document.getElementById('trans-ru').value = item.ru || '';
        document.getElementById('trans-hy').value = item.hy || '';
        document.getElementById('trans-submit-btn').textContent = 'Update Translation';
        document.getElementById('trans-cancel-btn').style.display = 'inline-flex';
        document.getElementById('translations-section').scrollIntoView({behavior: "smooth"});
    };

    window.cancelEditTranslation = function() {
        window.editState.translations = null;
        document.getElementById('trans-key').value = '';
        document.getElementById('trans-en').value = '';
        document.getElementById('trans-ru').value = '';
        document.getElementById('trans-hy').value = '';
        document.getElementById('trans-submit-btn').textContent = 'Save / Update';
        document.getElementById('trans-cancel-btn').style.display = 'none';
    };

    window.addTranslation = async function() {
        var key = document.getElementById('trans-key').value;
        var en = document.getElementById('trans-en').value;
        var ru = document.getElementById('trans-ru').value;
        var hy = document.getElementById('trans-hy').value;
        if (!key) { alert('Fill in the key!'); return; }
        
        var isEditing = window.editState.translations !== null;
        var updateData = { key: key, en: en, ru: ru, hy: hy };
        var error;
        
        if (isEditing) {
            var res = await db.from('translations').update(updateData).eq('id', window.editState.translations);
            error = res.error;
        } else {
            updateData.order_index = getNextOrderIndex('translations');
            var res = await db.from('translations').upsert([updateData], { onConflict: 'key' });
            error = res.error;
        }

        if (error) { alert('Error: ' + error.message); return; }
        window.cancelEditTranslation();
        loadData('translations', renderTranslations);
    };
    // --- NOTIFICATIONS ---

    // Custom loadData override for notifications - shows both cards
    var originalLoadData = window.loadData;
    window.loadData = async function(table, renderCallback) {
        // Show/hide the recipients card together with notifications section
        var recipientsCard = document.getElementById('notifications-recipients-card');
        if (recipientsCard) recipientsCard.style.display = (table === 'notification_recipients') ? 'block' : 'none';
        var tgWorkersCard = document.getElementById('telegram-workers-card');
        if (tgWorkersCard) tgWorkersCard.style.display = (table === 'notification_recipients') ? 'block' : 'none';

        await originalLoadData(table, renderCallback);

        // Load staff password when entering notifications
        if (table === 'notification_recipients') {
            loadStaffPassword();
            loadTelegramWorkers();
        }
    };

    async function loadStaffPassword() {
        try {
            var { data } = await db.from('app_settings').select('value').eq('key', 'staff_password').single();
            var input = document.getElementById('staff-password');
            if (input && data) input.value = data.value;
        } catch (e) { console.error('Password load error:', e); }
    }

    window.saveStaffPassword = async function() {
        var pw = document.getElementById('staff-password').value.trim();
        if (!pw) { alert('Password cannot be empty!'); return; }
        var { error } = await db.from('app_settings').upsert([{ key: 'staff_password', value: pw, updated_at: new Date().toISOString() }], { onConflict: 'key' });
        if (error) { alert('Error: ' + error.message); return; }
        alert('✅ Password saved!');
    };

    window.renderNotifications = function(data) {
        // Filter to show only email recipients
        var emailData = data.filter(function(item) { return item.type === 'email'; });
        var html = '<table><tr><th>Email</th><th>Name</th><th>Status</th><th>Actions</th></tr>';
        emailData.forEach(function(item) {
            var isBlocked = !item.enabled;
            var statusColor = isBlocked ? '#f87171' : '#4ade80';
            var statusText = isBlocked ? '🔴 BLOCKED' : '🟢 ACTIVE';
            var toggleText = isBlocked ? 'Unblock' : 'Block';
            var toggleColor = isBlocked ? '#4ade80' : '#f87171';

            html += '<tr' + (isBlocked ? ' style="opacity:0.6;"' : '') + '>' +
                '<td><code>' + item.value + '</code></td>' +
                '<td>' + (item.label || '-') + '</td>' +
                '<td style="color:' + statusColor + '"><b>' + statusText + '</b></td>' +
                '<td style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button style="background:' + toggleColor + '; color:#fff; border:none; padding:6px 12px; border-radius:6px; font-weight:600; cursor:pointer; font-size:12px;" onclick="toggleRecipient(\'' + item.id + '\',' + isBlocked + ')">' + toggleText + '</button>' +
                '<button class="btn-danger" onclick="deleteItem(\'notification_recipients\',\'' + item.id + '\',renderNotifications)">Delete</button>' +
                '</td></tr>';
        });
        html += '</table>';
        document.getElementById('notifications-table').innerHTML = html;
    };

    window.addNotificationRecipient = async function() {
        var value = document.getElementById('notif-value').value.trim();
        var label = document.getElementById('notif-label').value.trim();
        if (!value) { alert('Please enter an email address!'); return; }
        if (!value.includes('@')) { alert('Please enter a valid email address!'); return; }
        var { error } = await db.from('notification_recipients').insert([{ type: 'email', value: value, label: label, enabled: true }]);
        if (error) { alert('Error: ' + error.message); return; }
        document.getElementById('notif-value').value = '';
        document.getElementById('notif-label').value = '';
        loadData('notification_recipients', renderNotifications);
    };

    window.toggleRecipient = async function(id, shouldEnable) {
        var { error } = await db.from('notification_recipients').update({ enabled: shouldEnable }).eq('id', id);
        if (error) { alert('Error: ' + error.message); return; }
        loadData('notification_recipients', renderNotifications);
    };

    // --- TELEGRAM WORKERS ---
    async function loadTelegramWorkers() {
        try {
            var { data, error } = await db.from('notification_recipients').select('*').eq('type', 'telegram');
            if (error) { console.error('TG workers load error:', error); return; }
            renderTelegramWorkers(data || []);
        } catch (e) { console.error('TG workers error:', e); }
    }

    function renderTelegramWorkers(data) {
        var container = document.getElementById('telegram-workers-table');
        if (!container) return;
        if (data.length === 0) {
            container.innerHTML = '<p style="color:#71767b; padding:16px; text-align:center;">No workers registered yet. Staff can register via the Telegram bot.</p>';
            return;
        }
        var html = '<table><tr><th>Name</th><th>Username</th><th>Chat ID</th><th>Status</th><th>Actions</th></tr>';
        data.forEach(function(item) {
            var isBlocked = !item.enabled;
            var statusColor = isBlocked ? '#f87171' : '#4ade80';
            var statusText = isBlocked ? '🔴 BLOCKED' : '🟢 ACTIVE';
            var toggleText = isBlocked ? 'Unblock' : 'Block';
            var toggleColor = isBlocked ? '#4ade80' : '#f87171';
            var usernameDisplay = item.username ? '<a href="https://t.me/' + item.username + '" target="_blank" style="color:#4ade80; text-decoration:none;">@' + item.username + '</a>' : '-';

            html += '<tr' + (isBlocked ? ' style="opacity:0.6;"' : '') + '>' +
                '<td><b>' + (item.label || '-') + '</b></td>' +
                '<td>' + usernameDisplay + '</td>' +
                '<td><code>' + item.value + '</code></td>' +
                '<td style="color:' + statusColor + '"><b>' + statusText + '</b></td>' +
                '<td style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button style="background:' + toggleColor + '; color:#fff; border:none; padding:6px 12px; border-radius:6px; font-weight:600; cursor:pointer; font-size:12px;" onclick="toggleTgWorker(\'' + item.id + '\',' + isBlocked + ')">' + toggleText + '</button>' +
                '<button class="btn-danger" onclick="deleteTgWorker(\'' + item.id + '\')">' + 'Delete' + '</button>' +
                '</td></tr>';
        });
        html += '</table>';
        container.innerHTML = html;
    }

    window.toggleTgWorker = async function(id, shouldEnable) {
        var { error } = await db.from('notification_recipients').update({ enabled: shouldEnable }).eq('id', id);
        if (error) { alert('Error: ' + error.message); return; }
        loadTelegramWorkers();
        loadData('notification_recipients', renderNotifications);
    };

    window.deleteTgWorker = async function(id) {
        if (!confirm('Remove this worker? They will need to re-register via the Telegram bot.')) return;
        var { error } = await db.from('notification_recipients').delete().eq('id', id);
        if (error) { alert('Delete error: ' + error.message); return; }
        loadTelegramWorkers();
        loadData('notification_recipients', renderNotifications);
    };

    // --- HOUSEKEEPING REQUESTS ---
    window.renderHousekeeping = function(data) {
        var html = '<table><tr><th>Room</th><th>Code</th><th>Status</th><th>Requested</th><th>Accepted By</th><th>Completed</th><th>Actions</th></tr>';
        data.forEach(function(item) {
            var currentStatus = (item.status || 'pending').toLowerCase();
            var color = (currentStatus === 'completed' || currentStatus === 'accepted') ? 'green' : 'orange';
            var actionBtn = currentStatus !== 'completed' 
                ? '<button style="background:#22c55e; color:#fff; border:none; padding:4px 8px; border-radius:4px; font-weight:bold; cursor:pointer;" onclick="completeHousekeeping(\'' + item.id + '\')">Complete ✓</button>' 
                : '<span style="color:#22c55e; font-weight:bold;">COMPLETED</span>';
                
            var acceptedInfo = item.accepted_by 
                ? (item.accepted_by + '<br><small>' + new Date(item.accepted_at).toLocaleString() + '</small>') 
                : '-';

            html += '<tr><td><b>' + item.room_number + '</b></td><td><code>' + item.code + '</code></td>' +
                '<td style="color:' + color + '"><b>' + currentStatus.toUpperCase() + '</b></td>' +
                '<td>' + (item.created_at ? new Date(item.created_at).toLocaleString() : '-') + '</td>' +
                '<td>' + acceptedInfo + '</td>' +
                '<td>' + (item.completed_at ? new Date(item.completed_at).toLocaleString() : '-') + '</td>' +
                '<td>' + actionBtn + '</td></tr>';
        });
        html += '</table>';
        document.getElementById('hk-table').innerHTML = html;
    };

    window.completeHousekeeping = async function(id) {
        var { error } = await db.from('housekeeping_requests').update({ 
            status: 'completed', 
            completed_at: new Date().toISOString() 
        }).eq('id', id);
        if (error) { alert('Error updating status: ' + error.message); return; }
        loadData('housekeeping_requests', renderHousekeeping);
    };

    // --- HOUSEKEEPING RATINGS ---
    window.renderRatings = function(data) {
        var html = '';
        var sum = 0;
        data.forEach(function(item) { sum += item.rating; });
        var avg = data.length > 0 ? (sum / data.length).toFixed(1) : '0';
        html += '<h4>Average Rating: ' + avg + '/5 (' + data.length + ' reviews)</h4>';
        html += '<table><tr><th>Code</th><th>Rating</th><th>Comment</th><th>Time</th></tr>';
        data.forEach(function(item) {
            var stars = '';
            for (var i = 0; i < item.rating; i++) stars += '&#11088;';
            html += '<tr><td><code>' + item.code + '</code></td><td>' + stars + '</td><td>' + (item.comment || '-') + '</td>' +
                '<td>' + (item.created_at ? new Date(item.created_at).toLocaleString() : '-') + '</td></tr>';
        });
        html += '</table>';
        document.getElementById('ratings-table').innerHTML = html;
    };

    // --- BOOKINGS ---
    window.currentBookingFilter = 'all';

    window.filterBookings = function(status) {
        window.currentBookingFilter = status;
        if (window.currentTableData['bookings']) {
            renderBookings(window.currentTableData['bookings']);
        }
    };

    window.renderBookings = function(data) {
        var filteredData = data;
        if (window.currentBookingFilter !== 'all') {
            filteredData = data.filter(function(b) { return b.status === window.currentBookingFilter; });
        }

        // Get current Armenia time for past/future comparison
        var armeniaNowStr = new Date().toLocaleString("en-US", { timeZone: "Asia/Yerevan" });
        var armeniaNow = new Date(armeniaNowStr);

        var html = '<table><tr><th>Submitted</th><th>Service / Tour</th><th>Guest</th><th>Room</th><th>Date &amp; Time</th><th>Status</th><th>Actions</th></tr>';
        filteredData.forEach(function(item) {
            // Determine row color based on status + timing
            var rowColor = '';
            var statusColor = '';
            var statusLabel = item.status.toUpperCase();

            if (item.status === 'rejected') {
                // RED for rejected/cancelled
                rowColor = 'style="background: rgba(248, 113, 113, 0.08); border-left: 3px solid #f87171;"';
                statusColor = 'color:#f87171;';
            } else if (item.status === 'approved' || item.status === 'pending') {
                // Check if booking is in the past
                var isPast = false;
                if (item.date) {
                    var parts = item.date.split('-');
                    var bookingDate = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
                    if (item.time_to) {
                        var tp = item.time_to.split(':');
                        bookingDate.setHours(parseInt(tp[0]), parseInt(tp[1]));
                    } else if (item.time_from) {
                        var tp = item.time_from.split(':');
                        bookingDate.setHours(parseInt(tp[0]), parseInt(tp[1]));
                    } else {
                        bookingDate.setHours(23, 59);
                    }
                    isPast = bookingDate < armeniaNow;
                }

                if (isPast) {
                    // ORANGE for past (completed)
                    rowColor = 'style="background: rgba(249, 115, 22, 0.08); border-left: 3px solid #f97316;"';
                    statusColor = 'color:#f97316;';
                    statusLabel = (item.status === 'approved' ? '✅ Passed' : '⏳ Passed (Unconfirmed)');
                } else {
                    if (item.status === 'approved') {
                        // GREEN for upcoming approved
                        rowColor = 'style="background: rgba(74, 222, 128, 0.08); border-left: 3px solid #4ade80;"';
                        statusColor = 'color:#4ade80;';
                        statusLabel = '✅ ' + statusLabel;
                    } else {
                        // ORANGE for upcoming pending
                        rowColor = 'style="background: rgba(249, 115, 22, 0.08); border-left: 3px solid #f97316;"';
                        statusColor = 'color:#f97316;';
                        statusLabel = '⏳ ' + statusLabel;
                    }
                }
            }

            var actions = '';
            if (item.status === 'pending') {
                actions = '<button onclick="approveBooking(\'' + item.id + '\')" style="background:#4ade80; color:#000; padding:6px; border:none; border-radius:4px; margin-right:4px;">Approve</button>' +
                          '<button onclick="rejectBooking(\'' + item.id + '\')" style="background:#f87171; color:#fff; padding:6px; border:none; border-radius:4px;">Reject</button>';
            } else if (item.status === 'rejected') {
                actions = '<span style="color:#f87171; font-size:12px;">' + (item.reject_reason || 'Rejected') + '</span>';
            } else if (item.status === 'approved') {
                if (!isPast) {
                    actions = '<button onclick="cancelBooking(\'' + item.id + '\')" style="background:#f87171; color:#fff; padding:6px; border:none; border-radius:4px;">Cancel</button>';
                }
            }

            // Service/Tour name display
            var serviceDisplay = '<span style="color:#71767b; font-size:11px;">—</span>';
            if (item.services && (item.services.title_ru || item.services.title_en)) {
                serviceDisplay = '<b>' + (item.services.title_ru || item.services.title_en) + '</b>';
            } else if (item.tours && (item.tours.title_ru || item.tours.title_en)) {
                serviceDisplay = '<b>🗺️ ' + (item.tours.title_ru || item.tours.title_en) + '</b>';
            } else if (item.service_id) {
                serviceDisplay = '<small title="' + item.service_id + '">' + item.service_id.substring(0,8) + '...</small>';
            } else if (item.tour_id) {
                serviceDisplay = '<small title="' + item.tour_id + '">Tour: ' + item.tour_id.substring(0,8) + '...</small>';
            }

            // Date + time display
            var dateDisplay = item.date || '-';
            if (item.time_from && item.time_to) {
                dateDisplay += '<br><span style="font-size:13px; color: #a8e063; font-weight:600;">🕐 ' + item.time_from + ' &mdash; ' + item.time_to + '</span>';
            } else if (item.time_from) {
                dateDisplay += '<br><span style="font-size:13px; color: #a8e063; font-weight:600;">🕐 ' + item.time_from + '</span>';
            }

            html += '<tr ' + rowColor + '>' +
                '<td>' + new Date(item.created_at).toLocaleString() + '</td>' +
                '<td>' + serviceDisplay + '</td>' +
                '<td>' + item.guest_name + '</td>' +
                '<td>' + item.room_number + '</td>' +
                '<td>' + dateDisplay + '</td>' +
                '<td style="' + statusColor + '"><b>' + statusLabel + '</b></td>' +
                '<td>' + actions + '</td></tr>';
        });
        html += '</table>';
        var container = document.getElementById('bookings-table-container');
        if (container) container.innerHTML = html;
    };

    window.approveBooking = async function(id) {
        if (!confirm('Approve this booking?')) return;
        var { error } = await db.from('bookings').update({ status: 'approved' }).eq('id', id);
        if (error) alert('Error: ' + error.message);
        else loadData('bookings', renderBookings);
    };

    window.rejectBooking = async function(id) {
        var reason = prompt('Enter rejection reason:');
        if (reason === null) return; // cancelled
        var { error } = await db.from('bookings').update({ status: 'rejected', reject_reason: reason }).eq('id', id);
        if (error) alert('Error: ' + error.message);
        else loadData('bookings', renderBookings);
    };

    window.cancelBooking = async function(id) {
        var reason = prompt('Enter cancellation reason (sent to user):');
        if (reason === null) return; // cancelled
        var { error } = await db.from('bookings').update({ status: 'rejected', reject_reason: reason }).eq('id', id);
        if (error) alert('Error: ' + error.message);
        else loadData('bookings', renderBookings);
    };

    // --- DELETE ---
    function getFilePathFromUrl(url) {
        if (!url || typeof url !== 'string') return null;
        var splitStr = '/public/images/';
        if (url.includes(splitStr)) {
            var path = url.split(splitStr)[1];
            if (path.includes('?')) path = path.split('?')[0];
            return path;
        }
        return null;
    }

    window.deleteItem = async function(table, id, renderCallback) {
        if (!confirm('Delete this item? (Associated images will also be removed from storage)')) return;
        
        // 1. Fetch item to see if it has images
        try {
            var { data: itemData } = await db.from(table).select('*').eq('id', id).single();
            if (itemData) {
                var pathsToDelete = [];
                // Minibar uses image_url
                if (itemData.image_url) {
                    var path = getFilePathFromUrl(itemData.image_url);
                    if (path) pathsToDelete.push(path);
                }
                // Services/Tours use images array
                if (itemData.images) {
                    var imgs = itemData.images;
                    if (typeof imgs === 'string') {
                        try { imgs = JSON.parse(imgs); } catch(e) { imgs = []; }
                    }
                    if (Array.isArray(imgs)) {
                        imgs.forEach(function(url) {
                            var p = getFilePathFromUrl(url);
                            if (p) pathsToDelete.push(p);
                        });
                    }
                }
                // 2. Delete files from storage
                if (pathsToDelete.length > 0) {
                    var { error: storageError } = await db.storage.from('images').remove(pathsToDelete);
                    if (storageError) console.error('Storage deletion error:', storageError);
                }
            }
        } catch (e) {
            console.error('Error fetching item for image deletion:', e);
        }

        // 3. Delete row from database
        var { error } = await db.from(table).delete().eq('id', id);
        if (error) { alert('Delete error: ' + error.message); return; }
        
        loadData(table, renderCallback);
    };

    // --- HOT DEALS ---
    window.editState.hot_deals = null;
    
    window.loadHotDealsAdmin = async function(data) {
        await checkHotDealsStatus();
        renderHotDealsTable(data);
        
        // Ensure reference data is loaded before building dropdown
        var promises = [];
        if (!window.currentTableData['minibar_items']) {
             promises.push(db.from('minibar_items').select('*').order('order_index', { ascending: true }).then(function(res) { if (!res.error) window.currentTableData['minibar_items'] = res.data || []; }));
        }
        if (!window.currentTableData['services']) {
             promises.push(db.from('services').select('*').order('order_index', { ascending: true }).then(function(res) { if (!res.error) window.currentTableData['services'] = res.data || []; }));
        }
        if (!window.currentTableData['tours']) {
             promises.push(db.from('tours').select('*').order('order_index', { ascending: true }).then(function(res) { if (!res.error) window.currentTableData['tours'] = res.data || []; }));
        }
        if (promises.length > 0) {
            await Promise.all(promises);
        }
        
        populateReferencesDropdown();
    };

    async function checkHotDealsStatus() {
        var btn = document.getElementById('hd-toggle-btn');
        var st = document.getElementById('hd-toggle-status');
        if (!btn) return;
        var { data } = await db.from('app_settings').select('value').eq('key', 'hot_deals_active').single();
        var isActive = data && data.value === 'true';
        if (isActive) {
            btn.textContent = 'DISABLE Hot Deals Button';
            btn.style.background = '#f87171';
            st.textContent = 'App is currently SHOWING the Hot Deals button.';
            btn.setAttribute('data-target', 'false');
        } else {
            btn.textContent = 'ENABLE Hot Deals Button';
            btn.style.background = '#4ade80';
            st.textContent = 'App is currently HIDING the Hot Deals button.';
            btn.setAttribute('data-target', 'true');
        }
    }

    window.toggleHotDealsFeature = async function() {
        var btn = document.getElementById('hd-toggle-btn');
        var targetVal = btn.getAttribute('data-target');
        var { error } = await db.from('app_settings').upsert({ key: 'hot_deals_active', value: targetVal }, { onConflict: 'key' });
        if (error) { alert('Error: ' + error.message); return; }
        checkHotDealsStatus();
    };

    function renderHotDealsTable(data) {
        var html = '<table><tr><th style="width:40px;"></th><th>Image</th><th>Type</th><th>Title EN</th><th>New Price</th><th>Status</th><th>Actions</th></tr>';
        var discountsOnly = data.filter(function(item) { return item.type === 'discount'; });
        discountsOnly.forEach(function(item) {
            var typeLabel = '💰 Sale';
            var statusColor = item.is_active ? '#4ade80' : '#8b98a5';
            var statusText = item.is_active ? 'Active' : 'Hidden';
            var toggleText = item.is_active ? 'Hide' : 'Show';
            
            html += '<tr draggable="true" data-id="' + item.id + '" style="' + (item.is_active ? '' : 'opacity:0.6') + '">' +
                '<td><span class="drag-handle" title="Drag to reorder">⠿</span></td>' +
                '<td><img src="' + item.image_url + '" width="50" onerror="this.src=\'https://placehold.co/50x50?text=No+Image\'"></td>' +
                '<td>' + typeLabel + '</td>' +
                '<td><b>' + (item.title_en || '-') + '</b></td>' +
                '<td>' + (item.new_price || '-') + '</td>' +
                '<td style="color:' + statusColor + '"><b>' + statusText + '</b></td>' +
                '<td style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button style="background:rgba(255,255,255,0.1); color:#fff; border:none; padding:6px 10px; border-radius:6px; font-weight:600; cursor:pointer;" onclick="toggleHotDealActive(\'' + item.id + '\',' + !item.is_active + ')">' + toggleText + '</button>' +
                '<button class="btn-edit" onclick="startEditHotDeal(\'' + item.id + '\')">Edit</button>' +
                '<button class="btn-danger" onclick="deleteItem(\'hot_deals\',\'' + item.id + '\',loadHotDealsDataDirect)">Delete</button></td></tr>';
        });
        html += '</table>';
        document.getElementById('hot-deals-table-container').innerHTML = html;
        initDragAndDrop('hot-deals-table-container', 'hot_deals', function() { loadHotDealsDataDirect(); });
    }

    window.loadHotDealsDataDirect = function() {
        loadData('hot_deals', window.loadHotDealsAdmin);
    };

    function populateReferencesDropdown() {
        var sel = document.getElementById('hd-ref-id');
        if (!sel) return;
        sel.innerHTML = '<option value="">-- No link (Standalone) --</option>';
        ['minibar_items', 'services', 'tours'].forEach(function(t) {
            if (window.currentTableData[t]) {
                var group = document.createElement('optgroup');
                var labelMap = { minibar_items: 'MINIBAR', services: 'SERVICES', tours: 'TOURS' };
                group.label = labelMap[t];
                window.currentTableData[t].forEach(function(item) {
                    var tName = item.name || item.title_en || item.tour_key;
                    var val = item.id;
                    if (t === 'services') val = item.service_key;
                    if (t === 'tours') val = item.tour_key;
                    group.innerHTML += '<option value="' + val + '">' + tName + '</option>';
                });
                sel.appendChild(group);
            }
        });
    }

    window.toggleHotDealTypeFields = function() {
        var type = document.getElementById('hd-type').value;
        if (type === 'announcement') {
            document.getElementById('hd-ref-group').style.display = 'none';
        } else {
            document.getElementById('hd-ref-group').style.display = 'block';
        }
    };

    window.toggleHotDealActive = async function(id, val) {
        var { error } = await db.from('hot_deals').update({ is_active: val }).eq('id', id);
        if (error) { alert('Error: ' + error.message); return; }
        loadHotDealsDataDirect();
    };

    window.addHdPriceRow = function(oldPrice = '', newPrice = '') {
        var container = document.getElementById('hd-price-rows-container');
        var row = document.createElement('div');
        row.className = 'hd-price-entry form-row';
        row.style.display = 'grid';
        row.style.gridTemplateColumns = '1fr 1fr auto';
        row.style.gap = '8px';
        row.innerHTML = 
            '<input type="text" class="hd-old-price-input" value="' + oldPrice + '" placeholder="Old Price (e.g. 1h - 20000 AMD)" style="width:100%; padding:10px; background:rgba(0,0,0,0.2); border:1px solid rgba(255,255,255,0.1); color:#fff; border-radius:6px;">' +
            '<input type="text" class="hd-new-price-input" value="' + newPrice + '" placeholder="New Price (e.g. 1h - 15000 AMD)" style="width:100%; padding:10px; background:rgba(0,0,0,0.2); border:1px solid rgba(255,255,255,0.1); color:#fff; border-radius:6px;">' +
            '<button type="button" onclick="this.parentElement.remove()" tabindex="-1" style="background:rgba(255,71,87,0.2); color:#ff4757; border:none; padding:0 12px; border-radius:6px; cursor:pointer; font-weight:bold;">X</button>';
        container.appendChild(row);
    };

    window.startEditHotDeal = function(id) {
        var item = window.currentTableData['hot_deals'].find(function(i) { return i.id === id; });
        if (!item) return;
        window.editState.hot_deals = id;
        document.getElementById('hd-type').value = item.type;
        document.getElementById('hd-ref-id').value = item.reference_id || '';
        document.getElementById('hd-title-en').value = item.title_en || '';
        document.getElementById('hd-title-ru').value = item.title_ru || '';
        document.getElementById('hd-title-hy').value = item.title_hy || '';
        document.getElementById('hd-desc-en').value = item.description_en || '';
        document.getElementById('hd-desc-ru').value = item.description_ru || '';
        document.getElementById('hd-desc-hy').value = item.description_hy || '';
        
        document.getElementById('hd-price-rows-container').innerHTML = '';
        var opLines = (item.old_price || '').split('\n');
        var npLines = (item.new_price || '').split('\n');
        var maxLines = Math.max(opLines.length, npLines.length);
        if (maxLines === 0 || (maxLines === 1 && !opLines[0] && !npLines[0])) {
            window.addHdPriceRow();
        } else {
            for (var i = 0; i < maxLines; i++) {
                window.addHdPriceRow(opLines[i] || '', npLines[i] || '');
            }
        }
        
        toggleHotDealTypeFields();
        document.getElementById('hd-submit-btn-title').textContent = 'Edit Hot Deal';
        document.getElementById('hd-submit-btn-action').textContent = 'Update Deal';
        document.getElementById('hd-cancel-btn').style.display = 'inline-block';
        document.getElementById('hot-deals-section').scrollIntoView({behavior: "smooth"});
    };

    window.cancelEditHotDeal = function() {
        window.editState.hot_deals = null;
        document.getElementById('hd-type').value = 'discount';
        document.getElementById('hd-ref-id').value = '';
        document.getElementById('hd-title-en').value = '';
        document.getElementById('hd-title-ru').value = '';
        document.getElementById('hd-title-hy').value = '';
        document.getElementById('hd-desc-en').value = '';
        document.getElementById('hd-desc-ru').value = '';
        document.getElementById('hd-desc-hy').value = '';
        
        document.getElementById('hd-price-rows-container').innerHTML = '';
        window.addHdPriceRow();
        
        document.getElementById('hd-file').value = '';
        toggleHotDealTypeFields();
        document.getElementById('hd-submit-btn-title').textContent = 'Create New Hot Deal';
        document.getElementById('hd-submit-btn-action').textContent = 'Save & Publish';
        document.getElementById('hd-cancel-btn').style.display = 'none';
    };

    window.saveHotDeal = async function() {
        var type = document.getElementById('hd-type').value;
        var ref = document.getElementById('hd-ref-id').value;
        var tEn = document.getElementById('hd-title-en').value;
        var tRu = document.getElementById('hd-title-ru').value || tEn;
        var tHy = document.getElementById('hd-title-hy').value || tEn;
        if (!tEn) { alert('English Title is required!'); return; }
        
        var dEn = document.getElementById('hd-desc-en').value;
        var dRu = document.getElementById('hd-desc-ru').value || dEn;
        var dHy = document.getElementById('hd-desc-hy').value || dEn;
        
        var opArr = [];
        var npArr = [];
        document.querySelectorAll('.hd-old-price-input').forEach(function(el) { opArr.push(el.value.trim()); });
        document.querySelectorAll('.hd-new-price-input').forEach(function(el) { npArr.push(el.value.trim()); });
        
        while(opArr.length > 0 && !opArr[opArr.length-1] && !npArr[npArr.length-1]) {
            opArr.pop();
            npArr.pop();
        }
        
        var op = opArr.join('\n');
        var np = npArr.join('\n');
        var isEditing = window.editState.hot_deals !== null;
        
        var file = document.getElementById('hd-file').files[0];
        var uploadUrl = null;
        if (file) {
            uploadUrl = await uploadImage(file);
        } else if (!isEditing && type === 'discount' && ref) {
            // Try to clone image from reference if available
            var rItem = null;
            ['minibar_items','services','tours'].forEach(t => {
                var found = (window.currentTableData[t]||[]).find(x => x.id === ref || x.service_key === ref || x.tour_key === ref);
                if (found) rItem = found;
            });
            if (rItem) {
                if (rItem.image_url) uploadUrl = rItem.image_url;
                else if (rItem.images && rItem.images.length > 0) uploadUrl = rItem.images[0];
            }
        }
        
        var updateData = {
            type: type,
            reference_id: type === 'discount' ? (ref || null) : null,
            title_en: tEn, title_ru: tRu, title_hy: tHy,
            description_en: dEn, description_ru: dRu, description_hy: dHy,
            old_price: op, new_price: np,
            is_active: true
        };
        
        if (uploadUrl) updateData.image_url = uploadUrl;

        var err;
        if (isEditing) {
            var res = await db.from('hot_deals').update(updateData).eq('id', window.editState.hot_deals);
            err = res.error;
        } else {
            updateData.image_url = updateData.image_url || '';
            updateData.order_index = getNextOrderIndex('hot_deals');
            var res = await db.from('hot_deals').insert([updateData]);
            err = res.error;
        }

        if (err) { alert('Error saving: ' + err.message); return; }

        // Send Broadcast Web Push if checkbox is checked
        var sendPush = document.getElementById('hd-send-push').checked;
        if (sendPush && !isEditing) {
            try {
                await fetch(ADM_URL + '/functions/v1/send-web-push', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': 'Bearer ' + ADM_KEY
                    },
                    body: JSON.stringify({
                        broadcast: true,
                        title: "🔥 " + tEn,
                        body: dEn || `Check out our new ${type}!`,
                        url: '/'
                    })
                });
            } catch (e) {
                console.error("Broadcast push error:", e);
            }
        }

    cancelEditHotDeal();
        loadHotDealsDataDirect();
    };

    // --- ANNOUNCEMENTS ---
    window.editState.announcements = null;

    window.loadAnnouncementsAdmin = async function() {
        // Load announcements (type=announcement) from hot_deals table
        Object.values(sectionMap).forEach(function(id) {
            var el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        var el = document.getElementById('announcements-section');
        if (el) el.style.display = 'block';

        var { data, error } = await db.from('hot_deals').select('*').eq('type', 'announcement').order('order_index', { ascending: true }).order('created_at', { ascending: false });
        if (error) { console.error('Load announcements error:', error); return; }
        window.currentTableData['announcements'] = data || [];
        renderAnnouncementsTable(data || []);
    };

    function renderAnnouncementsTable(data) {
        var html = '<table><tr><th style="width:40px;"></th><th>Image</th><th>Title EN</th><th>Status</th><th>Actions</th></tr>';
        data.forEach(function(item) {
            var statusColor = item.is_active ? '#4ade80' : '#8b98a5';
            var statusText = item.is_active ? 'Active' : 'Hidden';
            var toggleText = item.is_active ? 'Hide' : 'Show';
            html += '<tr draggable="true" data-id="' + item.id + '" style="' + (item.is_active ? '' : 'opacity:0.6') + '">' +
                '<td><span class="drag-handle" title="Drag to reorder">⠿</span></td>' +
                '<td><img src="' + (item.image_url || '') + '" width="50" onerror="this.src=\'https://placehold.co/50x50?text=No+Image\'"></td>' +
                '<td><b>' + (item.title_en || '-') + '</b></td>' +
                '<td style="color:' + statusColor + '"><b>' + statusText + '</b></td>' +
                '<td style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button style="background:rgba(255,255,255,0.1); color:#fff; border:none; padding:6px 10px; border-radius:6px; font-weight:600; cursor:pointer;" onclick="toggleAnnouncementActive(\'' + item.id + '\',' + !item.is_active + ')">' + toggleText + '</button>' +
                '<button class="btn-edit" onclick="startEditAnnouncement(\'' + item.id + '\')">Edit</button>' +
                '<button class="btn-danger" onclick="deleteAnnouncement(\'' + item.id + '\')">Delete</button></td></tr>';
        });
        html += '</table>';
        document.getElementById('announcements-table-container').innerHTML = html;
        initDragAndDrop('announcements-table-container', 'hot_deals', function() { loadAnnouncementsAdmin(); });
    }

    window.toggleAnnouncementActive = async function(id, val) {
        await db.from('hot_deals').update({ is_active: val }).eq('id', id);
        loadAnnouncementsAdmin();
    };

    window.deleteAnnouncement = async function(id) {
        if (!confirm('Delete this announcement?')) return;
        await db.from('hot_deals').delete().eq('id', id);
        loadAnnouncementsAdmin();
    };

    window.startEditAnnouncement = function(id) {
        var item = (window.currentTableData['announcements'] || []).find(function(i) { return i.id === id; });
        if (!item) return;
        window.editState.announcements = id;
        document.getElementById('ann-title-en').value = item.title_en || '';
        document.getElementById('ann-title-ru').value = item.title_ru || '';
        document.getElementById('ann-title-hy').value = item.title_hy || '';
        document.getElementById('ann-desc-en').value = item.description_en || '';
        document.getElementById('ann-desc-ru').value = item.description_ru || '';
        document.getElementById('ann-desc-hy').value = item.description_hy || '';
        document.getElementById('ann-submit-btn-title').textContent = 'Edit Announcement';
        document.getElementById('ann-cancel-btn').style.display = 'inline-block';
    };

    window.cancelEditAnnouncement = function() {
        window.editState.announcements = null;
        document.getElementById('ann-title-en').value = '';
        document.getElementById('ann-title-ru').value = '';
        document.getElementById('ann-title-hy').value = '';
        document.getElementById('ann-desc-en').value = '';
        document.getElementById('ann-desc-ru').value = '';
        document.getElementById('ann-desc-hy').value = '';
        document.getElementById('ann-image').value = '';
        document.getElementById('ann-submit-btn-title').textContent = 'Create New Announcement';
        document.getElementById('ann-cancel-btn').style.display = 'none';
    };

    window.saveAnnouncement = async function() {
        var isEditing = !!window.editState.announcements;
        var titleEn = document.getElementById('ann-title-en').value.trim();
        if (!titleEn) { alert('Title (EN) is required'); return; }

        var obj = {
            type: 'announcement',
            title_en: titleEn,
            title_ru: document.getElementById('ann-title-ru').value.trim() || titleEn,
            title_hy: document.getElementById('ann-title-hy').value.trim() || titleEn,
            description_en: document.getElementById('ann-desc-en').value.trim(),
            description_ru: document.getElementById('ann-desc-ru').value.trim(),
            description_hy: document.getElementById('ann-desc-hy').value.trim(),
            is_active: true
        };

        var imageFile = document.getElementById('ann-image').files[0];
        if (imageFile) {
            var url = await uploadImage(imageFile);
            if (url) obj.image_url = url;
        }

        if (isEditing) {
            await db.from('hot_deals').update(obj).eq('id', window.editState.announcements);
        } else {
            obj.order_index = getNextOrderIndex('announcements');
            await db.from('hot_deals').insert([obj]);
        }

        var sendPush = document.getElementById('ann-send-push').checked;
        if (sendPush && !isEditing) {
            try {
                await fetch(ADM_URL + '/functions/v1/send-web-push', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ADM_KEY },
                    body: JSON.stringify({ broadcast: true, title: '📢 ' + titleEn, body: obj.description_en || 'New announcement!', url: '/GardenInnInfo/' })
                });
            } catch (e) { console.error('Push error:', e); }
        }

        cancelEditAnnouncement();
        loadAnnouncementsAdmin();
    };

    // ==================== DRAG & DROP REORDER ENGINE ====================

    var dragState = {
        draggedRow: null,
        sourceTable: null,
        reorderTimer: null
    };

    /**
     * Get the next order_index value for a table (max + 1).
     * Uses cached currentTableData to avoid extra DB calls.
     */
    function getNextOrderIndex(table) {
        var items = window.currentTableData[table] || [];
        var maxIdx = 0;
        items.forEach(function(item) {
            var idx = item.order_index || 0;
            if (idx > maxIdx) maxIdx = idx;
        });
        return maxIdx + 1;
    }

    /**
     * Initialize drag-and-drop for a table container.
     * Rewritten to eliminate layout-shift jitter:
     * - Uses box-shadow indicators (no border = no layout shift)
     * - Throttled dragover to prevent rapid class toggling
     * - Dead zone in center of rows to reduce flicker
     * - DOM reorder happens only on drop, not during drag
     */
    function initDragAndDrop(containerId, tableName, renderCallback) {
        var container = document.getElementById(containerId);
        if (!container) return;

        var table = container.querySelector('table');
        if (!table) return;

        var rows = table.querySelectorAll('tr[draggable="true"]');
        var lastIndicator = { id: null, pos: null }; // throttle: only update if changed

        function clearAllIndicators() {
            table.querySelectorAll('.drag-over-above, .drag-over-below').forEach(function(r) {
                r.classList.remove('drag-over-above', 'drag-over-below');
            });
        }

        rows.forEach(function(row) {
            // --- DRAG START ---
            row.addEventListener('dragstart', function(e) {
                dragState.draggedRow = row;
                dragState.sourceTable = tableName;
                // Small delay so browser captures the row for ghost image before we fade it
                setTimeout(function() { row.classList.add('dragging'); }, 0);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', row.dataset.id);
            });

            // --- DRAG OVER (throttled + dead zone) ---
            row.addEventListener('dragover', function(e) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (!dragState.draggedRow || dragState.draggedRow === row) return;

                var rect = row.getBoundingClientRect();
                var relY = e.clientY - rect.top;
                var pct = relY / rect.height;

                // Dead zone: 30%-70% center band — don't change indicator
                var pos;
                if (pct < 0.4) {
                    pos = 'above';
                } else if (pct > 0.6) {
                    pos = 'below';
                } else {
                    // In dead zone — keep whatever was shown, or default
                    return;
                }

                // Only update DOM if the indicator actually changed
                var rowId = row.dataset.id;
                if (lastIndicator.id === rowId && lastIndicator.pos === pos) return;

                clearAllIndicators();
                row.classList.add('drag-over-' + pos);
                lastIndicator.id = rowId;
                lastIndicator.pos = pos;
            });

            // --- DRAG ENTER ---
            row.addEventListener('dragenter', function(e) {
                e.preventDefault();
            });

            // --- DRAG LEAVE ---
            row.addEventListener('dragleave', function(e) {
                // Only clear if actually leaving the row (not entering a child element)
                if (!row.contains(e.relatedTarget)) {
                    row.classList.remove('drag-over-above', 'drag-over-below');
                    if (lastIndicator.id === row.dataset.id) {
                        lastIndicator.id = null;
                        lastIndicator.pos = null;
                    }
                }
            });

            // --- DROP ---
            row.addEventListener('drop', function(e) {
                e.preventDefault();
                if (!dragState.draggedRow || dragState.draggedRow === row) {
                    clearAllIndicators();
                    return;
                }

                var tbody = table.querySelector('tbody') || table;
                var isAbove = row.classList.contains('drag-over-above');

                clearAllIndicators();

                if (isAbove) {
                    tbody.insertBefore(dragState.draggedRow, row);
                } else {
                    tbody.insertBefore(dragState.draggedRow, row.nextSibling);
                }

                // Debounced save
                clearTimeout(dragState.reorderTimer);
                dragState.reorderTimer = setTimeout(function() {
                    saveReorder(containerId, tableName);
                }, 500);
            });

            // --- DRAG END ---
            row.addEventListener('dragend', function() {
                row.classList.remove('dragging');
                clearAllIndicators();
                lastIndicator.id = null;
                lastIndicator.pos = null;
                dragState.draggedRow = null;
            });

            // --- TOUCH SUPPORT (Mobile) ---
            row.addEventListener('touchstart', function(e) {
                if (!e.target.classList.contains('drag-handle')) return;
                e.preventDefault();
                dragState.draggedRow = row;
                dragState.sourceTable = tableName;
                row.classList.add('dragging');
            }, { passive: false });

            row.addEventListener('touchmove', function(e) {
                if (!dragState.draggedRow || dragState.draggedRow !== row) return;
                e.preventDefault();

                var touchY = e.touches[0].clientY;
                var allRows = Array.from(table.querySelectorAll('tr[draggable="true"]'));
                clearAllIndicators();

                for (var i = 0; i < allRows.length; i++) {
                    var r = allRows[i];
                    if (r === dragState.draggedRow) continue;
                    var rect = r.getBoundingClientRect();
                    if (touchY > rect.top && touchY < rect.bottom) {
                        var mid = rect.top + rect.height / 2;
                        r.classList.add(touchY < mid ? 'drag-over-above' : 'drag-over-below');
                        break;
                    }
                }
            }, { passive: false });

            row.addEventListener('touchend', function(e) {
                if (!dragState.draggedRow || dragState.draggedRow !== row) return;

                var allRows = Array.from(table.querySelectorAll('tr[draggable="true"]'));
                var overAbove = allRows.find(function(r) { return r.classList.contains('drag-over-above'); });
                var overBelow = allRows.find(function(r) { return r.classList.contains('drag-over-below'); });
                var overRow = overAbove || overBelow;

                clearAllIndicators();
                row.classList.remove('dragging');

                if (overRow && overRow !== dragState.draggedRow) {
                    var tbody = table.querySelector('tbody') || table;
                    if (overAbove) {
                        tbody.insertBefore(dragState.draggedRow, overRow);
                    } else {
                        tbody.insertBefore(dragState.draggedRow, overRow.nextSibling);
                    }

                    clearTimeout(dragState.reorderTimer);
                    dragState.reorderTimer = setTimeout(function() {
                        saveReorder(containerId, tableName);
                    }, 500);
                }

                dragState.draggedRow = null;
            });
        });
    }

    /**
     * Save the current DOM order to Supabase.
     * Reads all row data-id attributes in DOM order, assigns sequential order_index,
     * and batch-updates via Promise.all.
     */
    async function saveReorder(containerId, tableName) {
        var container = document.getElementById(containerId);
        if (!container) return;

        var tableEl = container.querySelector('table');
        if (!tableEl) return;

        var rows = tableEl.querySelectorAll('tr[data-id]');
        var updates = [];

        rows.forEach(function(row, index) {
            updates.push({
                id: row.dataset.id,
                order_index: index + 1
            });
        });

        if (updates.length === 0) return;

        try {
            // Batch update: each item gets its new order_index
            var promises = updates.map(function(u) {
                return db.from(tableName).update({ order_index: u.order_index }).eq('id', u.id);
            });
            var results = await Promise.all(promises);

            // Check for errors
            var hasError = results.some(function(r) { return r.error; });
            if (hasError) {
                showReorderToast('⚠️ Error saving order', true);
                console.error('Reorder errors:', results.filter(function(r) { return r.error; }));
            } else {
                showReorderToast('✓ Order saved');
                // Update local cache to reflect new order
                var cachedData = window.currentTableData[tableName];
                if (cachedData) {
                    updates.forEach(function(u) {
                        var item = cachedData.find(function(d) { return d.id === u.id; });
                        if (item) item.order_index = u.order_index;
                    });
                }
            }
        } catch (e) {
            console.error('Reorder save error:', e);
            showReorderToast('⚠️ Error saving order', true);
        }
    }

    /**
     * Show a small toast notification for reorder feedback.
     */
    function showReorderToast(message, isError) {
        // Remove existing toast
        var existing = document.querySelector('.reorder-toast');
        if (existing) existing.remove();

        var toast = document.createElement('div');
        toast.className = 'reorder-toast' + (isError ? ' error' : '');
        toast.textContent = message;
        document.body.appendChild(toast);

        // Auto-remove after 2.5 seconds
        setTimeout(function() {
            toast.style.animation = 'toastSlideOut 0.3s ease forwards';
            setTimeout(function() { toast.remove(); }, 300);
        }, 2500);
    }

    // Expose for use by render functions
    window.initDragAndDrop = initDragAndDrop;

    window.renderMenuToggles = function(data) {
        var settingsMap = {};
        if (data) {
            data.forEach(function(item) {
                settingsMap[item.key] = item.value;
            });
        }

        var togglesList = [
            { key: 'hot_deals_active', name: 'Hot Deals', emoji: '🔥', desc: 'Main navigation button and modal for discounts.' },
            { key: 'announcements_active', name: 'Announcements', emoji: '📢', desc: 'Main navigation button and modal for resort announcements.' },
            { key: 'wifi_active', name: 'WiFi Connection', emoji: '📶', desc: 'Displays network name, copy password button, and QR.' },
            { key: 'contact_active', name: 'Contact Us', emoji: '📞', desc: 'WhatsApp and other contact details trigger.' },
            { key: 'services_active', name: 'Services', emoji: '✨', desc: 'Resort amenities card listings modal.' },
            { key: 'rules_active', name: 'Resort Rules', emoji: '📋', desc: 'Hotel policies and guidelines list modal.' },
            { key: 'minibar_active', name: 'Mini Bar', emoji: '🍫', desc: 'In-room drinks and snacks prices modal.' },
            { key: 'tours_active', name: 'Tours', emoji: '🗺️', desc: 'Available local tours and packages modal.' },
            { key: 'housekeeping_active', name: 'Housekeeping', emoji: '🧹', desc: 'Housekeeping call form and rating modal.' },
            { key: 'my_bookings_active', name: 'My Bookings', emoji: '📋', desc: 'Allows guests to view their active service and tour bookings.' }
        ];

        var html = '';
        togglesList.forEach(function(item) {
            var value = settingsMap[item.key];
            var isEnabled = value !== 'false'; // default to true if not set
            var btnText = isEnabled ? 'Disable Button' : 'Enable Button';
            var btnBg = isEnabled ? '#f87171' : '#4ade80';
            var btnColor = isEnabled ? '#fff' : '#000';
            var statusColor = isEnabled ? '#4ade80' : '#f87171';
            var statusText = isEnabled ? 'SHOWING on Website' : 'HIDDEN from Website';

            html += '<div class="card" style="border: 1px solid rgba(255,255,255,0.06); padding: 16px; margin: 0; background: rgba(255,255,255,0.02); display: flex; flex-direction: column; justify-content: space-between; gap: 12px;">' +
                '<div>' +
                '<h4 style="font-size: 16px; font-weight: 600; display: flex; align-items: center; gap: 8px; color: #fff;">' +
                '<span>' + item.emoji + '</span> ' + item.name + '</h4>' +
                '<p style="font-size: 12px; color: #8b98a5; margin-top: 6px; line-height: 1.4;">' + item.desc + '</p>' +
                '</div>' +
                '<div>' +
                '<div style="font-size: 12px; font-weight: bold; color: ' + statusColor + '; margin-bottom: 8px;">' + statusText + '</div>' +
                '<button onclick="toggleMenuButton(\'' + item.key + '\', ' + !isEnabled + ')" style="width: 100%; background: ' + btnBg + '; color: ' + btnColor + '; padding: 8px 12px; border-radius: 6px; border: none; font-weight: bold; cursor: pointer; transition: opacity 0.2s;">' + btnText + '</button>' +
                '</div>' +
                '</div>';
        });

        var grid = document.getElementById('menu-toggles-grid');
        if (grid) grid.innerHTML = html;
    };

    window.toggleMenuButton = async function(key, targetVal) {
        var stringVal = targetVal ? 'true' : 'false';
        var { error } = await db.from('app_settings').upsert({ key: key, value: stringVal }, { onConflict: 'key' });
        if (error) { alert('Error: ' + error.message); return; }
        
        loadData('app_settings', renderMenuToggles);
        
        if (key === 'hot_deals_active' && typeof checkHotDealsStatus === 'function') {
            checkHotDealsStatus();
        }
    };

})();
