

// ── State ────────────────────────────────────
let currentUser = null;
let currentPage = 'dashboard';
let calendarDate = new Date();
let chartInstances = {};
let allCampaigns = [];
let allTasks = [];
let allDocuments = [];
let allNotifications = [];
let allUsers = [];
let useSupabase = true; // set false to fallback to mock data

// ── Fallback Mock Data (used if Supabase not connected) ──
const MOCK_USERS = [
    { id: 1, full_name: 'Admin User', email: 'admin@imcats.com', role: { role_name: 'admin' }, initials: 'AU', status: 'active' },
    { id: 2, full_name: 'Arifatun Aqilah', email: 'arifatun@imcats.com', role: { role_name: 'staff' }, initials: 'AA', status: 'active' },
    { id: 3, full_name: 'Ahmad Razif', email: 'ahmad@imcats.com', role: { role_name: 'staff' }, initials: 'AR', status: 'active' },
    { id: 4, full_name: 'Siti Nurhaliza', email: 'siti@imcats.com', role: { role_name: 'manager' }, initials: 'SN', status: 'active' },
    { id: 5, full_name: 'Muhammad Faris', email: 'faris@imcats.com', role: { role_name: 'staff' }, initials: 'MF', status: 'active' },
];
const AVATAR_COLORS = { 1:'#0D9488', 2:'#F59E0B', 3:'#06B6D4', 4:'#8B5CF6', 5:'#EF4444', 6:'#10B981' };
const CAMPAIGN_TYPES = ['Social Media Campaign','Digital Advertising','Event Promotion','Email Marketing','Print Media','Product Launch','Brand Awareness','Roadshow'];
const DEPARTMENTS = ['Sales','Product','HR','Corporate','Marketing','Finance','Operations'];

// ── Utility ──────────────────────────────────
function getUserById(id) { return allUsers.find(u => u.id === id); }
function getCampaignById(id) { return allCampaigns.find(c => c.id === id); }
function getTasksByCampaign(cId) { return allTasks.filter(t => t.campaign_request_id === cId); }
function getDocsByCampaign(cId) { return allDocuments.filter(d => d.campaign_request_id === cId); }
function formatDate(d) { if (!d) return '-'; return new Date(d).toLocaleDateString('en-MY',{day:'2-digit',month:'short',year:'numeric'}); }
function getRole() { return currentUser?.role?.role_name || 'staff'; }
function getName() { return currentUser?.full_name || 'User'; }
function getInitials() { return currentUser?.initials || '??'; }
function getColor() { return AVATAR_COLORS[currentUser?.id] || '#0D9488'; }
function fileIcon(t) { return {pdf:'fa-file-pdf',xlsx:'fa-file-excel',docx:'fa-file-word',zip:'fa-file-archive',psd:'fa-file-image',png:'fa-file-image',jpg:'fa-file-image'}[t]||'fa-file'; }
function fileColor(t) { return {pdf:'#EF4444',xlsx:'#10B981',docx:'#3B82F6',zip:'#F59E0B',psd:'#8B5CF6',png:'#06B6D4',jpg:'#06B6D4'}[t]||'#8B9DC3'; }
function statusBadge(s) { return `<span class="badge badge-${s}">${s.replace(/-/g,' ')}</span>`; }
function priorityBadge(p) { return `<span class="badge badge-${p}">${p}</span>`; }

// ── Toast ────────────────────────────────────
function showToast(msg, type='info') {
    const c = document.getElementById('toastContainer');
    const icons = {success:'fa-check-circle',error:'fa-times-circle',info:'fa-info-circle',warning:'fa-exclamation-triangle'};
    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.innerHTML = `<i class="fas ${icons[type]||icons.info}"></i><span>${msg}</span>`;
    c.appendChild(t);
    setTimeout(()=>{t.classList.add('toast-exit');setTimeout(()=>t.remove(),300);},3500);
}

// ── Modal ────────────────────────────────────
function showModal(html) {
    document.getElementById('modalBox').innerHTML = html;
    document.getElementById('modalOverlay').style.display = 'flex';
    document.body.style.overflow = 'hidden';
}
function closeModal() { document.getElementById('modalOverlay').style.display='none'; document.body.style.overflow=''; }
function closeModalOnOverlay(e) { if(e.target===e.currentTarget) closeModal(); }

// ── Password Toggle ─────────────────────────
function togglePassword() {
    const i=document.getElementById('loginPassword'), ic=document.getElementById('pwIcon');
    if(i.type==='password'){i.type='text';ic.className='fas fa-eye-slash';}else{i.type='password';ic.className='fas fa-eye';}
}

// ── LOGIN ────────────────────────────────────
async function handleLogin() {
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const errDiv = document.getElementById('loginError');
    const btn = document.getElementById('loginBtn');
    const btnText = document.getElementById('loginBtnText');
    const spinner = document.getElementById('loginSpinner');

    errDiv.style.display = 'none';

    if (!email || !password) {
        errDiv.textContent = 'Please enter your email and password.';
        errDiv.style.display = 'block';
        return;
    }

    btn.disabled = true;
    btnText.textContent = 'Signing in...';
    spinner.style.display = 'inline';

    try {
        // Connect to Supabase Auth
        const sb = window.supabase.createClient(
            SupabaseBackend.config.url,
            SupabaseBackend.config.anonKey
        );

        const { data: authData, error: authError } = await sb.auth.signInWithPassword({
            email: email,
            password: password,
        });

        if (authError) {
            errDiv.textContent = authError.message;
            errDiv.style.display = 'block';
            btn.disabled = false;
            btnText.textContent = 'Sign In';
            spinner.style.display = 'none';
            return;
        }

        if (!authData || !authData.user) {
            errDiv.textContent = 'Login failed. Please try again.';
            errDiv.style.display = 'block';
            btn.disabled = false;
            btnText.textContent = 'Sign In';
            spinner.style.display = 'none';
            return;
        }

        // Fetch user profile from public.user table
        const { data: profile, error: profError } = await sb
            .from('user')
            .select('id, full_name, email, initials, status, role:role_id(id, role_name)')
            .eq('auth_id', authData.user.id)
            .single();

        if (profError || !profile) {
            errDiv.textContent = 'User profile not found. Please contact admin.';
            errDiv.style.display = 'block';
            btn.disabled = false;
            btnText.textContent = 'Sign In';
            spinner.style.display = 'none';
            return;
        }

        // Login berjaya
        currentUser = profile;
        btn.disabled = false;
        btnText.textContent = 'Sign In';
        spinner.style.display = 'none';

        document.getElementById('loginPage').style.display = 'none';
        document.getElementById('appShell').style.display = 'flex';

        await loadAllData();
        renderSidebar();
        renderTopbarUser();
        updateNotifBadge();
        navigateTo('dashboard');
        showToast('Welcome back, ' + profile.full_name + '!', 'success');

        // Start realtime
        if (window.SupabaseBackend && SupabaseBackend.Realtime) {
            startRealtime();
        }

    } catch (err) {
        console.error('Login error:', err);
        errDiv.textContent = 'Connection error: ' + err.message;
        errDiv.style.display = 'block';
        btn.disabled = false;
        btnText.textContent = 'Sign In';
        spinner.style.display = 'none';
    }
}

// Helper: reset login button ke keadaan asal
function resetLoginBtn() {
    const btn = document.getElementById('loginBtn');
    const btnText = document.getElementById('loginBtnText');
    const spinner = document.getElementById('loginSpinner');
    btn.disabled = false;
    btnText.textContent = 'Sign In';
    spinner.style.display = 'none';
}

async function handleLogout() {
    try {
        const sb = window.supabase.createClient(
            SupabaseBackend.config.url,
            SupabaseBackend.config.anonKey
        );
        await sb.auth.signOut();
    } catch (e) {
        console.log('Logout error:', e);
    }

    if (window.SupabaseBackend && SupabaseBackend.Realtime) {
        SupabaseBackend.Realtime.unsubscribeAll();
    }

    currentUser = null;
    currentPage = 'dashboard';
    allCampaigns = [];
    allTasks = [];
    allDocuments = [];
    allNotifications = [];
    allUsers = [];
    Object.values(chartInstances).forEach(c => c.destroy());
    chartInstances = {};
    document.getElementById('appShell').style.display = 'none';
    document.getElementById('loginPage').style.display = 'flex';
    document.getElementById('userDropdown').style.display = 'none';
    document.getElementById('loginEmail').value = '';
    document.getElementById('loginPassword').value = '';
    showToast('Signed out successfully.', 'info');
}

// ── LOAD ALL DATA FROM SUPABASE ──────────────
async function loadAllData() {
    if (!window.supabase || !SupabaseBackend || !SupabaseBackend.config.url) {
        allUsers = [];
        allCampaigns = [];
        allTasks = [];
        allDocuments = [];
        allNotifications = [];
        return;
    }

    const sb = window.supabase.createClient(
        SupabaseBackend.config.url,
        SupabaseBackend.config.anonKey
    );

    try {
        const [campRes, taskRes, docRes, notifRes, userRes] = await Promise.all([
            sb.from('campaign_request').select('*').order('created_at', { ascending: false }),
            sb.from('task').select('*').order('due_date', { ascending: true }),
            sb.from('campaign_document').select('*').order('uploaded_at', { ascending: false }),
            sb.from('notification').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: false }).limit(50),
            sb.from('user').select('*, role:role_id(id, role_name)').order('created_at', { ascending: false }),
        ]);

        allCampaigns = campRes.data || [];
        allTasks = taskRes.data || [];
        allDocuments = docRes.data || [];
        allNotifications = notifRes.data || [];
        allUsers = userRes.data || [];
    } catch (err) {
        console.error('Load data error:', err);
        allCampaigns = [];
        allTasks = [];
        allDocuments = [];
        allNotifications = [];
        allUsers = [];
    }
}

function loadMockData() {
    allUsers = [...MOCK_USERS];
    allCampaigns = [];
    allTasks = [];
    allDocuments = [];
    allNotifications = [];
}

// ── REALTIME SUBSCRIPTIONS ───────────────────
function startRealtime() {
    if (!window.SupabaseBackend) return;
    SupabaseBackend.Realtime.onNewCampaign(() => { loadAllData(); if(currentPage==='dashboard'||currentPage==='campaigns') navigateTo(currentPage); });
    SupabaseBackend.Realtime.onApprovalUpdate(() => { loadAllData(); });
    SupabaseBackend.Realtime.onNewTask(() => { loadAllData(); if(currentPage==='tasks') navigateTo(currentPage); });
    SupabaseBackend.Realtime.onNotification(currentUser.id, (n) => {
        allNotifications.unshift(n);
        updateNotifBadge();
        renderSidebar();
        showToast(n.message, 'info');
    });
}

// ── SIDEBAR ──────────────────────────────────
function renderSidebar() {
    const nav = document.getElementById('sidebarNav');
    const r = getRole();
    const pending = allCampaigns.filter(c=>c.status==='pending').length;
    const unread = allNotifications.filter(n=>!n.is_read).length;
    let items = [
        {s:'Main'},{id:'dashboard',icon:'fa-th-large',label:'Dashboard'},
        {id:'campaigns',icon:'fa-paper-plane',label:'Campaign Requests',badge:r==='manager'||r==='admin'?pending:0},
        {id:'approvals',icon:'fa-check-double',label:'Approvals',roles:['manager','admin'],badge:pending},
        {id:'tasks',icon:'fa-tasks',label:'Tasks'},
        {s:'Planning'},{id:'calendar',icon:'fa-calendar-alt',label:'Campaign Calendar'},
        {id:'documents',icon:'fa-folder-open',label:'Documents'},
        {s:'Communication'},{id:'notifications',icon:'fa-bell',label:'Notifications',badge:unread},
        {s:'Admin',roles:['admin','manager']},
        {id:'reports',icon:'fa-chart-bar',label:'Reports',roles:['admin','manager']},
        {id:'users',icon:'fa-users-cog',label:'User Management',roles:['admin']},
    ];
    let h='';
    items.forEach(i=>{
        if(i.s){if(i.roles&&!i.roles.includes(r))return;h+=`<div class="nav-section-label">${i.s}</div>`;}
        else{if(i.roles&&!i.roles.includes(r))return;const a=currentPage===i.id?'active':'';const b=i.badge>0?`<span class="nav-badge">${i.badge}</span>`:'';h+=`<div class="nav-item ${a}" onclick="navigateTo('${i.id}')"><i class="fas ${i.icon}"></i><span>${i.label}</span>${b}</div>`;}
    });
    nav.innerHTML=h;
    document.getElementById('sidebarFooter').innerHTML=`<div class="sidebar-user-card" onclick="navigateTo('profile')"><div class="avatar avatar-sm" style="background:${getColor()}">${getInitials()}</div><div class="user-info"><div class="name">${getName()}</div><div class="role-label">${r}</div></div></div>`;
}

function toggleSidebar(){document.getElementById('sidebar').classList.toggle('open');document.getElementById('sidebarOverlay').classList.toggle('active');}

// ── TOPBAR ───────────────────────────────────
function renderTopbarUser(){document.getElementById('topbarAvatar').textContent=getInitials();document.getElementById('topbarAvatar').style.background=getColor();document.getElementById('topbarName').textContent=getName();}
function toggleUserMenu(){const d=document.getElementById('userDropdown');d.style.display=d.style.display==='none'?'block':'none';document.getElementById('notifPanel').style.display='none';}
function toggleNotifPanel(){const n=document.getElementById('notifPanel');n.style.display=n.style.display==='none'?'flex':'none';document.getElementById('userDropdown').style.display='none';renderNotifPanel();}
function renderNotifPanel(){const b=document.getElementById('notifPanelBody');if(!allNotifications.length){b.innerHTML='<div class="notif-empty">No notifications</div>';return;}b.innerHTML=allNotifications.slice(0,8).map(n=>{const ic=`type-${n.type}`;const icons={request:'fa-paper-plane',approval:'fa-check-circle',task:'fa-tasks',system:'fa-cog'};return`<div class="notif-item ${n.is_read?'':'unread'}" onclick="handleNotifClick(${n.id})"><div class="notif-icon ${ic}"><i class="fas ${icons[n.type]||'fa-bell'}"></i></div><div class="notif-content"><div class="notif-text">${n.message}</div><div class="notif-time">${timeAgo(n.created_at)}</div></div></div>`;}).join('');}
function handleNotifClick(id){const n=allNotifications.find(x=>x.id===id);if(n&&!n.is_read){n.is_read=true;if(useSupabase)SupabaseBackend.Notification.markAsRead(id);updateNotifBadge();renderNotifPanel();renderSidebar();}if(n&&n.campaign_request_id){toggleNotifPanel();navigateTo('campaigns');}}
async function markAllRead(){allNotifications.forEach(n=>n.is_read=true);if(useSupabase&&currentUser)await SupabaseBackend.Notification.markAllAsRead(currentUser.id);updateNotifBadge();renderNotifPanel();renderSidebar();showToast('All notifications marked as read.','success');}
function updateNotifBadge(){const c=allNotifications.filter(n=>!n.is_read).length;document.getElementById('notifBadge').style.display=c>0?'block':'none';}
function timeAgo(d){if(!d)return'';const s=Math.floor((Date.now()-new Date(d))/1000);if(s<60)return'Just now';if(s<3600)return Math.floor(s/60)+' min ago';if(s<86400)return Math.floor(s/3600)+' hours ago';return Math.floor(s/86400)+' days ago';}
function handleGlobalSearch(e){if(e.key==='Enter'){const q=e.target.value.trim().toLowerCase();if(q){navigateTo('campaigns',{search:q});e.target.value='';}}}
document.addEventListener('click',e=>{const ud=document.getElementById('userDropdown'),np=document.getElementById('notifPanel');if(ud&&!e.target.closest('.topbar-user')&&!e.target.closest('.user-dropdown'))ud.style.display='none';if(np&&!e.target.closest('.notif-panel')&&!e.target.closest('#notifBtn'))np.style.display='none';});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();document.getElementById('userDropdown').style.display='none';document.getElementById('notifPanel').style.display='none';}});

// ── NAVIGATION ──────────────────────────────
function navigateTo(page,params={}){
    currentPage=page;renderSidebar();
    document.getElementById('sidebar').classList.remove('open');document.getElementById('sidebarOverlay').classList.remove('active');document.getElementById('userDropdown').style.display='none';document.getElementById('notifPanel').style.display='none';
    Object.values(chartInstances).forEach(c=>c.destroy());chartInstances={};
    const content=document.getElementById('content'),breadcrumb=document.getElementById('breadcrumb');
    const pages={dashboard:{l:'Dashboard',r:renderDashboard},campaigns:{l:'Campaign Requests',r:()=>renderCampaigns(params.search)},approvals:{l:'Approvals',r:renderApprovals},tasks:{l:'Tasks',r:renderTasks},calendar:{l:'Campaign Calendar',r:renderCalendar},documents:{l:'Documents',r:renderDocuments},notifications:{l:'Notifications',r:renderNotifications},reports:{l:'Reports',r:renderReports},users:{l:'User Management',r:renderUsers},profile:{l:'My Profile',r:renderProfile},settings:{l:'Settings',r:renderSettings}};
    const p=pages[page]||pages.dashboard;
    breadcrumb.innerHTML=`<span>IMCATS</span><span>/</span><span class="bc-current">${p.l}</span>`;
    content.innerHTML='';p.r();content.scrollTop=0;
}

// ── DASHBOARD ────────────────────────────────
function renderDashboard(){
    const c=document.getElementById('content');
    const total=allCampaigns.length,pending=allCampaigns.filter(x=>x.status==='pending').length,inProg=allCampaigns.filter(x=>x.status==='in-progress').length,comp=allCampaigns.filter(x=>x.status==='completed').length;
    const budget=allCampaigns.filter(x=>x.status!=='rejected').reduce((s,x)=>s+(x.budget||0),0);
    const rate=total>0?Math.round((allCampaigns.filter(x=>['approved','in-progress','completed'].includes(x.status)).length/total)*100):0;
    c.innerHTML=`
    <div class="page-header"><div><h1>Dashboard</h1><p>Overview of marketing campaign activities</p></div>${getRole()!=='staff'?'<button class="btn btn-primary" onclick="navigateTo(\'campaigns\')"><i class="fas fa-plus"></i> New Campaign</button>':''}</div>
    <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--info-ghost);color:var(--info)"><i class="fas fa-paper-plane"></i></div><div class="kpi-info"><div class="kpi-value">${total}</div><div class="kpi-label">Total Campaigns</div></div></div>
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--warning-ghost);color:var(--warning)"><i class="fas fa-clock"></i></div><div class="kpi-info"><div class="kpi-value">${pending}</div><div class="kpi-label">Pending Approval</div></div></div>
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--primary-ghost);color:var(--primary-light)"><i class="fas fa-spinner"></i></div><div class="kpi-info"><div class="kpi-value">${inProg}</div><div class="kpi-label">In Progress</div></div></div>
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--success-ghost);color:var(--success)"><i class="fas fa-check-circle"></i></div><div class="kpi-info"><div class="kpi-value">${comp}</div><div class="kpi-label">Completed</div><div class="kpi-change up"><i class="fas fa-arrow-up"></i> ${rate}% success rate</div></div></div>
    </div>
    <div class="charts-grid">
        <div class="chart-card"><h3>Campaign Status</h3><canvas id="chartStatus"></canvas></div>
        <div class="chart-card"><h3>Budget Allocation (RM)</h3><canvas id="chartBudget"></canvas></div>
    </div>
    <div class="card"><div class="card-header"><h3>Recent Campaign Requests</h3></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Title</th><th>Type</th><th>Status</th><th>Priority</th><th>Target Date</th><th>Action</th></tr></thead><tbody>${allCampaigns.slice(0,5).map(x=>{const req=getUserById(x.requester_id);return`<tr><td style="font-weight:600">${x.title}</td><td>${x.campaign_type||x.type}</td><td>${statusBadge(x.status)}</td><td>${priorityBadge(x.priority)}</td><td>${formatDate(x.target_date||x.targetDate)}</td><td><button class="btn btn-ghost btn-sm" onclick="showCampaignDetail(${x.id})"><i class="fas fa-eye"></i></button></td></tr>`;}).join('')||'<tr><td colspan="6" style="text-align:center;padding:40px;color:var(--text-muted)">No campaigns yet. Submit your first request!</td></tr>'}</tbody></table></div></div>`;
    initDashboardCharts();
}

function initDashboardCharts(){
    const ss=['pending','approved','in-progress','completed','rejected'];
    const sc=ss.map(s=>allCampaigns.filter(c=>c.status===s).length);
    const scl=['#F59E0B','#10B981','#06B6D4','#818CF8','#EF4444'];
    chartInstances.status=new Chart(document.getElementById('chartStatus'),{type:'doughnut',data:{labels:ss.map(s=>s.replace(/-/g,' ')),datasets:[{data:sc,backgroundColor:scl,borderWidth:0}]},options:{responsive:true,maintainAspectRatio:true,plugins:{legend:{position:'bottom',labels:{color:'#333',padding:14,font:{size:12,weight:'500'}}}},cutout:'65%'}});
    const active=allCampaigns.filter(c=>c.status!=='rejected');
    chartInstances.budget=new Chart(document.getElementById('chartBudget'),{type:'bar',data:{labels:active.map(c=>c.title.length>20?c.title.substring(0,20)+'...':c.title),datasets:[{label:'Budget (RM)',data:active.map(c=>c.budget||0),backgroundColor:'#FFD000',borderRadius:6,borderSkipped:false}]},options:{responsive:true,maintainAspectRatio:true,plugins:{legend:{display:false}},scales:{x:{grid:{display:false},ticks:{color:'#555',font:{size:11},maxRotation:45}},y:{grid:{color:'#D0D0D0'},ticks:{color:'#555',font:{size:11},callback:v=>'RM '+(v/1000)+'k'}}}}});
}

// ── CAMPAIGNS ────────────────────────────────
function renderCampaigns(sq=''){
    const c=document.getElementById('content');
    let list=allCampaigns;if(sq)list=list.filter(x=>x.title.toLowerCase().includes(sq.toLowerCase()));
    c.innerHTML=`
    <div class="page-header"><div><h1>Campaign Requests</h1><p>Manage all marketing campaign requests</p></div>
    <button class="btn btn-primary" onclick="showCampaignForm()"><i class="fas fa-plus"></i> New Request</button></div>
    <div class="filter-bar">
        <select id="fStatus" onchange="filterCampaigns()"><option value="">All Statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="in-progress">In Progress</option><option value="completed">Completed</option><option value="rejected">Rejected</option></select>
        <select id="fPriority" onchange="filterCampaigns()"><option value="">All Priorities</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
        <select id="fDept" onchange="filterCampaigns()"><option value="">All Departments</option>${DEPARTMENTS.map(d=>`<option value="${d}">${d}</option>`).join('')}</select>
        ${sq?`<span style="color:var(--text-secondary);font-size:13px;">Results for "<strong>${sq}</strong>"</span>`:''}
    </div>
    <div class="card" style="padding:0"><div class="table-wrap"><table class="data-table" id="campTable"><thead><tr><th>Title</th><th>Type</th><th>Department</th><th>Requester</th><th>Status</th><th>Priority</th><th>Target Date</th><th>Budget</th><th>Actions</th></tr></thead><tbody id="campBody">${renderCampRows(list)}</tbody></table></div></div>`;
}

function renderCampRows(list){
    if(!list.length)return'<tr><td colspan="9" style="text-align:center;padding:40px;color:var(--text-muted)">No campaigns found</td></tr>';
    return list.map(c=>{const req=getUserById(c.requester_id);const canApprove=c.status==='pending'&&(getRole()==='manager'||getRole()==='admin');return`<tr data-status="${c.status}" data-priority="${c.priority}" data-dept="${c.department}"><td style="font-weight:600;max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.title}</td><td style="font-size:12px;color:var(--text-secondary)">${c.campaign_type||c.type}</td><td>${c.department}</td><td><div class="flex items-center gap-3"><div class="avatar avatar-sm" style="background:${AVATAR_COLORS[req?.id]||'#666'};width:28px;height:28px;font-size:10px">${req?.initials||'?'}</div><span style="font-size:13px">${req?.full_name||req?.name||'-'}</span></div></td><td>${statusBadge(c.status)}</td><td>${priorityBadge(c.priority)}</td><td style="white-space:nowrap">${formatDate(c.target_date||c.targetDate)}</td><td>RM ${(c.budget||0).toLocaleString()}</td><td><div class="action-btns"><button class="btn btn-ghost btn-sm" onclick="showCampaignDetail(${c.id})"><i class="fas fa-eye"></i></button>${canApprove?`<button class="btn btn-ghost btn-sm text-success" onclick="quickApprove(${c.id})" title="Approve"><i class="fas fa-check"></i></button><button class="btn btn-ghost btn-sm text-danger" onclick="quickReject(${c.id})" title="Reject"><i class="fas fa-times"></i></button>`:''}</div></td></tr>`;}).join('');
}

function filterCampaigns(){const s=document.getElementById('fStatus').value,p=document.getElementById('fPriority').value,d=document.getElementById('fDept').value;let f=allCampaigns;if(s)f=f.filter(c=>c.status===s);if(p)f=f.filter(c=>c.priority===p);if(d)f=f.filter(c=>c.department===d);document.getElementById('campBody').innerHTML=renderCampRows(f);}

async function quickApprove(id) {
    const sb = window.supabase.createClient(
        SupabaseBackend.config.url,
        SupabaseBackend.config.anonKey
    );

    try {
        await sb.from('approval')
            .update({ status: 'approved', manager_id: currentUser.id, decided_at: new Date().toISOString() })
            .eq('campaign_request_id', id)
            .eq('status', 'pending');

        await sb.from('campaign_request')
            .update({ status: 'approved', updated_at: new Date().toISOString() })
            .eq('id', id);

        // Notify requester
        const c = getCampaignById(id);
        if (c) {
            await sb.from('notification').insert({
                user_id: c.requester_id,
                type: 'approval',
                message: 'Your campaign "' + c.title + '" has been approved.',
                campaign_request_id: id,
                is_read: false,
            });
            c.status = 'approved';
        }

        showToast('Campaign approved!', 'success');
        navigateTo('campaigns');
    } catch (err) {
        showToast('Error: ' + err.message, 'error');
    }
}

async function confirmReject(id) {
    const reason = document.getElementById('rejectReason').value.trim();
    if (!reason) { showToast('Please provide a reason.', 'warning'); return; }

    const sb = window.supabase.createClient(
        SupabaseBackend.config.url,
        SupabaseBackend.config.anonKey
    );

    try {
        await sb.from('approval')
            .update({ status: 'rejected', manager_id: currentUser.id, comments: reason, decided_at: new Date().toISOString() })
            .eq('campaign_request_id', id)
            .eq('status', 'pending');

        await sb.from('campaign_request')
            .update({ status: 'rejected', updated_at: new Date().toISOString() })
            .eq('id', id);

        const c = getCampaignById(id);
        if (c) {
            await sb.from('notification').insert({
                user_id: c.requester_id,
                type: 'approval',
                message: 'Your campaign "' + c.title + '" has been rejected. Reason: ' + reason,
                campaign_request_id: id,
                is_read: false,
            });
            c.status = 'rejected';
        }

        closeModal();
        showToast('Campaign rejected.', 'error');
        navigateTo('campaigns');
    } catch (err) {
        closeModal();
        showToast('Error: ' + err.message, 'error');
    }
}

function showCampaignDetail(id){
    const c=getCampaignById(id);if(!c)return;
    const req=getUserById(c.requester_id);
    const cT=getTasksByCampaign(id),cD=getDocsByCampaign(id);
    const done=cT.filter(t=>t.status==='completed').length;
    const pct=cT.length?Math.round((done/cT.length)*100):0;
    showModal(`<div class="modal-header"><h2>${c.title}</h2><button class="modal-close" onclick="closeModal()"><i class="fas fa-times"></i></button></div><div class="modal-body">
        <div class="detail-row"><div class="detail-label">Status</div><div class="detail-value">${statusBadge(c.status)}</div></div>
        <div class="detail-row"><div class="detail-label">Priority</div><div class="detail-value">${priorityBadge(c.priority)}</div></div>
        <div class="detail-row"><div class="detail-label">Type</div><div class="detail-value">${c.campaign_type||c.type}</div></div>
        <div class="detail-row"><div class="detail-label">Department</div><div class="detail-value">${c.department}</div></div>
        <div class="detail-row"><div class="detail-label">Requester</div><div class="detail-value">${req?.full_name||req?.name||'-'}</div></div>
        <div class="detail-row"><div class="detail-label">Target Date</div><div class="detail-value">${formatDate(c.target_date||c.targetDate)}</div></div>
        <div class="detail-row"><div class="detail-label">Budget</div><div class="detail-value" style="font-weight:700;color:var(--accent)">RM ${(c.budget||0).toLocaleString()}</div></div>
        <div class="detail-row"><div class="detail-label">Description</div><div class="detail-value" style="line-height:1.6">${c.description}</div></div>
        ${cT.length?`<div style="margin-top:20px"><h4 style="margin-bottom:10px">Progress (${pct}%)</h4><div class="progress-bar" style="margin-bottom:14px"><div class="progress-fill" style="width:${pct}%;background:var(--primary)"></div></div>${cT.map(t=>{const a=t.assigned_to_user||getUserById(t.assigned_to);return`<div style="display:flex;align-items:center;gap:10px;font-size:13px;padding:6px 0;border-bottom:1px solid var(--border)"><i class="fas ${t.status==='completed'?'fa-check-circle text-success':t.status==='in-progress'?'fa-spinner text-warning':'fa-circle text-muted'}"></i><span style="flex:1">${t.title}</span><span style="color:var(--text-muted);font-size:11px">${a?.initials||a?.name||''}</span>${statusBadge(t.status)}</div>`;}).join('')}</div>`:''}
        ${cD.length?`<div style="margin-top:20px"><h4 style="margin-bottom:10px">Documents (${cD.length})</h4>${cD.map(d=>`<div style="display:flex;align-items:center;gap:10px;font-size:13px;padding:6px 0"><i class="fas ${fileIcon(d.file_type)}" style="color:${fileColor(d.file_type)}"></i><span style="flex:1">${d.file_name}</span><span style="color:var(--text-muted);font-size:11px">${d.file_size?formatFileSize(d.file_size):''}</span></div>`).join('')}</div>`:''}
    </div><div class="modal-footer">${c.status==='approved'?'<button class="btn btn-primary btn-sm" onclick="startCampaign('+c.id+')"><i class="fas fa-play"></i> Start Campaign</button>':''}<button class="btn btn-outline btn-sm" onclick="closeModal()">Close</button></div>`);
}

function formatFileSize(b){if(!b)return'';if(b<1024)return b+' B';if(b<1048576)return(b/1024).toFixed(1)+' KB';return(b/1048576).toFixed(1)+' MB';}

async function startCampaign(id){
    if(useSupabase)await SupabaseBackend.CampaignRequest.update(id,{status:'in-progress'});
    const c=getCampaignById(id);if(c)c.status='in-progress';closeModal();showToast(`"${c.title}" is now in progress!`,'success');navigateTo('campaigns');
}

function showCampaignForm(){
    showModal(`<div class="modal-header"><h2>New Campaign Request</h2><button class="modal-close" onclick="closeModal()"><i class="fas fa-times"></i></button></div><div class="modal-body"><form id="cfForm" onsubmit="return false">
        <div class="form-group"><label>Campaign Title *</label><input type="text" id="cfTitle" placeholder="Enter campaign title" required></div>
        <div class="form-row"><div class="form-group"><label>Type *</label><select id="cfType">${CAMPAIGN_TYPES.map(t=>`<option value="${t}">${t}</option>`).join('')}</select></div><div class="form-group"><label>Department *</label><select id="cfDept">${DEPARTMENTS.map(d=>`<option value="${d}">${d}</option>`).join('')}</select></div></div>
        <div class="form-row"><div class="form-group"><label>Priority *</label><select id="cfPrio"><option value="high">High</option><option value="medium" selected>Medium</option><option value="low">Low</option></select></div><div class="form-group"><label>Target Date *</label><input type="date" id="cfDate" required></div></div>
        <div class="form-group"><label>Budget (RM) *</label><input type="number" id="cfBudget" min="0" step="100" placeholder="Estimated budget" required></div>
        <div class="form-group"><label>Description *</label><textarea id="cfDesc" placeholder="Campaign objectives, requirements, expected outcomes..." required></textarea></div>
        <div class="form-group"><label>Documents</label><input type="file" id="cfDocs" multiple style="color:var(--text-secondary);font-size:13px"></div>
    </form></div><div class="modal-footer"><button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="submitCampaign()"><i class="fas fa-paper-plane"></i> Submit Request</button></div>`);
}

async function submitCampaign() {
    const title = document.getElementById('cfTitle').value.trim();
    const type = document.getElementById('cfType').value;
    const dept = document.getElementById('cfDept').value;
    const prio = document.getElementById('cfPrio').value;
    const date = document.getElementById('cfDate').value;
    const budget = parseFloat(document.getElementById('cfBudget').value) || 0;
    const desc = document.getElementById('cfDesc').value.trim();

    if (!title || !date || !desc || budget <= 0) {
        showToast('Please fill all required fields.', 'warning');
        return;
    }

    const sb = window.supabase.createClient(
        SupabaseBackend.config.url,
        SupabaseBackend.config.anonKey
    );

    try {
        // Insert campaign
        const { data: newCamp, error: campErr } = await sb.from('campaign_request').insert({
            title: title,
            campaign_type: type,
            department: dept,
            description: desc,
            target_date: date,
            budget: budget,
            priority: prio,
            status: 'pending',
            requester_id: currentUser.id,
        }).select().single();

        if (campErr) { showToast(campErr.message, 'error'); return; }

        // Insert approval record
        await sb.from('approval').insert({
            campaign_request_id: newCamp.id,
            status: 'pending',
        });

        // Upload documents if any
        const fileInput = document.getElementById('cfDocs');
        if (fileInput && fileInput.files.length > 0) {
            for (const file of fileInput.files) {
                const timestamp = Date.now();
                const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
                const filePath = 'campaigns/' + newCamp.id + '/' + timestamp + '_' + safeName;

                await sb.storage.from('campaign-documents').upload(filePath, file);
                const { data: urlData } = sb.storage.from('campaign-documents').getPublicUrl(filePath);

                await sb.from('campaign_document').insert({
                    campaign_request_id: newCamp.id,
                    file_name: file.name,
                    file_path: filePath,
                    file_url: urlData.publicUrl,
                    file_type: file.name.split('.').pop().toLowerCase(),
                    file_size: file.size,
                    uploaded_by: currentUser.id,
                });
            }
        }

        // Create notification for managers
        const managers = allUsers.filter(u => u.role?.role_name === 'manager' || u.role?.role_name === 'admin');
        for (const m of managers) {
            await sb.from('notification').insert({
                user_id: m.id,
                type: 'request',
                message: 'New campaign request: "' + title + '" submitted by ' + currentUser.full_name + '.',
                campaign_request_id: newCamp.id,
                is_read: false,
            });
        }

        allCampaigns.unshift(newCamp);
        closeModal();
        showToast('Campaign request submitted!', 'success');
        renderSidebar();
        navigateTo('campaigns');

    } catch (err) {
        console.error('Submit error:', err);
        showToast('Failed to submit: ' + err.message, 'error');
    }
}

// ── APPROVALS ────────────────────────────────
function renderApprovals(){
    const c=document.getElementById('content');const pending=allCampaigns.filter(x=>x.status==='pending');
    c.innerHTML=`<div class="page-header"><div><h1>Approvals</h1><p>Review campaign approval requests</p></div></div>
    ${!pending.length?'<div class="empty-state"><i class="fas fa-check-circle"></i><h3>All Caught Up</h3><p>No pending requests.</p></div>':
    `<div style="display:flex;flex-direction:column;gap:12px">${pending.map(x=>{const req=getUserById(x.requester_id);return`<div class="card" style="display:flex;align-items:flex-start;gap:16px;flex-wrap:wrap"><div class="avatar avatar-md" style="background:${AVATAR_COLORS[req?.id]||'#666'}">${req?.initials||'?'}</div><div style="flex:1;min-width:200px"><h4 style="font-size:15px;font-weight:600;margin-bottom:4px">${x.title}</h4><p style="font-size:13px;color:var(--text-secondary);margin-bottom:8px">${x.campaign_type||x.type} &middot; ${x.department} &middot; by ${req?.full_name||req?.name||'-'} on ${formatDate(x.created_at)}</p><p style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;line-height:1.5">${x.description}</p><div style="display:flex;gap:16px;font-size:12px;color:var(--text-muted)"><span>${priorityBadge(x.priority)}</span><span><i class="fas fa-calendar"></i> ${formatDate(x.target_date||x.targetDate)}</span><span><i class="fas fa-money-bill"></i> RM ${(x.budget||0).toLocaleString()}</span></div></div><div style="display:flex;gap:8px;flex-shrink:0"><button class="btn btn-success btn-sm" onclick="quickApprove(${x.id})"><i class="fas fa-check"></i> Approve</button><button class="btn btn-danger btn-sm" onclick="quickReject(${x.id})"><i class="fas fa-times"></i> Reject</button><button class="btn btn-outline btn-sm" onclick="showCampaignDetail(${x.id})"><i class="fas fa-eye"></i></button></div></div>`;}).join('')}</div>`}`;
}

// ── TASKS ────────────────────────────────────
function renderTasks(){
    const c=document.getElementById('content');const r=getRole();
    let list=r==='staff'?allTasks.filter(t=>t.assigned_to===currentUser.id):allTasks;
    c.innerHTML=`<div class="page-header"><div><h1>Tasks</h1><p>${r==='staff'?'Your assigned tasks':'Manage all campaign tasks'}</p></div>${r!=='staff'?'<button class="btn btn-primary" onclick="showTaskForm()"><i class="fas fa-plus"></i> Assign Task</button>':''}</div>
    <div class="filter-bar"><select id="tfStatus" onchange="filterTasks()"><option value="">All Statuses</option><option value="pending">Pending</option><option value="in-progress">In Progress</option><option value="completed">Completed</option></select></div>
    <div class="card" style="padding:0"><div class="table-wrap"><table class="data-table" id="taskTable"><thead><tr><th>Task</th><th>Campaign</th>${r!=='staff'?'<th>Assigned To</th>':''}<th>Due Date</th><th>Priority</th><th>Status</th><th>Actions</th></tr></thead><tbody id="taskBody">${renderTaskRows(list,r)}</tbody></table></div></div>`;
}

function renderTaskRows(list,r){
    if(!list.length)return'<tr><td colspan="7" style="text-align:center;padding:40px;color:var(--text-muted)">No tasks found</td></tr>';
    return list.map(t=>{const camp=getCampaignById(t.campaign_request_id);const a=t.assigned_to_user||getUserById(t.assigned_to);return`<tr><td style="font-weight:500">${t.title}</td><td style="font-size:12px;color:var(--text-secondary)">${camp?.title||'-'}</td>${r!=='staff'?`<td><div class="flex items-center gap-3"><div class="avatar avatar-sm" style="background:${AVATAR_COLORS[a?.id]||'#666'};width:26px;height:26px;font-size:9px">${a?.initials||'?'}</div><span style="font-size:13px">${a?.full_name||a?.name||'-'}</span></div></td>`:''}<td style="white-space:nowrap">${formatDate(t.due_date||t.dueDate)}</td><td>${priorityBadge(t.priority)}</td><td>${statusBadge(t.status)}</td><td>${t.status!=='completed'?`<button class="btn btn-ghost btn-sm" onclick="updateTaskStatus(${t.id},'${t.status==='pending'?'in-progress':'completed'}')" title="${t.status==='pending'?'Start':'Complete'}"><i class="fas ${t.status==='pending'?'fa-play':'fa-check'}"></i></button>`:'<span style="color:var(--success);font-size:12px"><i class="fas fa-check-double"></i></span>'}</td></tr>`;}).join('');
}

function filterTasks(){const s=document.getElementById('tfStatus').value;let f=getRole()==='staff'?allTasks.filter(t=>t.assigned_to===currentUser.id):allTasks;if(s)f=f.filter(t=>t.status===s);document.getElementById('taskBody').innerHTML=renderTaskRows(f,getRole());}

async function updateTaskStatus(id, newStatus) {
    const sb = window.supabase.createClient(
        SupabaseBackend.config.url,
        SupabaseBackend.config.anonKey
    );

    try {
        const updates = { status: newStatus, updated_at: new Date().toISOString() };
        if (newStatus === 'completed') updates.completed_at = new Date().toISOString();

        const { error } = await sb.from('task').update(updates).eq('id', id);
        if (error) { showToast(error.message, 'error'); return; }

        const t = allTasks.find(x => x.id === id);
        if (t) {
            t.status = newStatus;

            if (newStatus === 'completed') {
                const cTasks = allTasks.filter(x => x.campaign_request_id === t.campaign_request_id);
                if (cTasks.length > 0 && cTasks.every(x => x.status === 'completed')) {
                    await sb.from('campaign_request')
                        .update({ status: 'completed', updated_at: new Date().toISOString() })
                        .eq('id', t.campaign_request_id);
                    const c = getCampaignById(t.campaign_request_id);
                    if (c) c.status = 'completed';
                }
            }

            showToast('Task "' + t.title + '" ' + (newStatus === 'completed' ? 'completed' : 'started') + '!', 'success');
            navigateTo('tasks');
        }
    } catch (err) {
        showToast('Error: ' + err.message, 'error');
    }
}

function showTaskForm(){
    const staff=allUsers.filter(u=>u.role?.role_name==='staff'&&u.status==='active');
    const active=allCampaigns.filter(c=>c.status==='approved'||c.status==='in-progress');
    showModal(`<div class="modal-header"><h2>Assign Task</h2><button class="modal-close" onclick="closeModal()"><i class="fas fa-times"></i></button></div><div class="modal-body">
        <div class="form-group"><label>Task Title *</label><input type="text" id="tfTitle" required></div>
        <div class="form-row"><div class="form-group"><label>Campaign *</label><select id="tfCamp">${active.map(c=>`<option value="${c.id}">${c.title}</option>`).join('')}</select></div><div class="form-group"><label>Assign To *</label><select id="tfAssign">${staff.map(u=>`<option value="${u.id}">${u.full_name||u.name}</option>`).join('')}</select></div></div>
        <div class="form-row"><div class="form-group"><label>Due Date *</label><input type="date" id="tfDue" required></div><div class="form-group"><label>Priority</label><select id="tfPrio"><option value="high">High</option><option value="medium" selected>Medium</option><option value="low">Low</option></select></div></div>
    </div><div class="modal-footer"><button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="submitTask()"><i class="fas fa-plus"></i> Create Task</button></div>`);
}

async function submitTask() {
    const title = document.getElementById('tfTitle').value.trim();
    const campId = parseInt(document.getElementById('tfCamp').value);
    const assignTo = parseInt(document.getElementById('tfAssign').value);
    const due = document.getElementById('tfDue').value;
    const prio = document.getElementById('tfPrio').value;

    if (!title || !due) { showToast('Please fill required fields.', 'warning'); return; }

    const sb = window.supabase.createClient(
        SupabaseBackend.config.url,
        SupabaseBackend.config.anonKey
    );

    try {
        const { data: newTask, error } = await sb.from('task').insert({
            campaign_request_id: campId,
            title: title,
            assigned_to: assignTo,
            due_date: due,
            priority: prio,
            status: 'pending',
        }).select().single();

        if (error) { showToast(error.message, 'error'); return; }

        await sb.from('notification').insert({
            user_id: assignTo,
            type: 'task',
            message: 'New task assigned: "' + title + '"',
            campaign_request_id: campId,
            is_read: false,
        });

        allTasks.unshift(newTask);
        closeModal();
        showToast('Task assigned!', 'success');
        navigateTo('tasks');
    } catch (err) {
        showToast('Error: ' + err.message, 'error');
    }
}

// ── CALENDAR ─────────────────────────────────
function renderCalendar(){
    const c=document.getElementById('content');const y=calendarDate.getFullYear(),m=calendarDate.getMonth();
    const mn=calendarDate.toLocaleString('default',{month:'long',year:'numeric'});
    const fd=new Date(y,m,1).getDay(),dim=new Date(y,m+1,0).getDate(),dip=new Date(y,m,0).getDate(),today=new Date();
    const mc=allCampaigns.filter(x=>{const d=new Date(x.target_date||x.targetDate);return d.getFullYear()===y&&d.getMonth()===m;});
    let cells='';const dn=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];dn.forEach(d=>{cells+=`<div class="cal-header-cell">${d}</div>`;});
    for(let i=fd-1;i>=0;i--)cells+=`<div class="cal-cell other-month"><div class="cal-date">${dip-i}</div></div>`;
    for(let d=1;d<=dim;d++){const ds=`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;const isT=today.getFullYear()===y&&today.getMonth()===m&&today.getDate()===d;const dc=mc.filter(x=>(x.target_date||x.targetDate)===ds);cells+=`<div class="cal-cell ${isT?'today':''}"><div class="cal-date">${d}</div>${dc.map(x=>`<div class="cal-event status-${x.status}" onclick="showCampaignDetail(${x.id})" title="${x.title}">${x.title}</div>`).join('')}</div>`;}
    const rem=(7-(fd+dim)%7)%7;for(let i=1;i<=rem;i++)cells+=`<div class="cal-cell other-month"><div class="cal-date">${i}</div></div>`;
    c.innerHTML=`<div class="page-header"><div><h1>Campaign Calendar</h1><p>View campaign schedule by month</p></div></div>
    <div class="calendar-card"><div class="calendar-nav"><button onclick="changeMonth(-1)"><i class="fas fa-chevron-left"></i></button><h3>${mn}</h3><button onclick="changeMonth(1)"><i class="fas fa-chevron-right"></i></button></div><div class="calendar-grid">${cells}</div></div>
    <div class="card mt-6"><div class="card-header"><h3>This Month (${mc.length})</h3></div>${!mc.length?'<p style="color:var(--text-muted);font-size:13px">No campaigns this month.</p>':`<div class="table-wrap"><table class="data-table"><thead><tr><th>Title</th><th>Status</th><th>Priority</th><th>Target</th><th>Action</th></tr></thead><tbody>${mc.map(x=>`<tr><td style="font-weight:600">${x.title}</td><td>${statusBadge(x.status)}</td><td>${priorityBadge(x.priority)}</td><td>${formatDate(x.target_date||x.targetDate)}</td><td><button class="btn btn-ghost btn-sm" onclick="showCampaignDetail(${x.id})"><i class="fas fa-eye"></i></button></td></tr>`).join('')}</tbody></table></div>`}</div>`;
}
function changeMonth(d){calendarDate.setMonth(calendarDate.getMonth()+d);navigateTo('calendar');}

// ── DOCUMENTS ────────────────────────────────
function renderDocuments(){
    const c=document.getElementById('content');
    c.innerHTML=`<div class="page-header"><div><h1>Documents</h1><p>All uploaded campaign documents</p></div></div>
    <div class="card" style="padding:0"><div class="table-wrap"><table class="data-table"><thead><tr><th>File</th><th>Campaign</th><th>Uploaded By</th><th>Date</th><th>Size</th><th>Action</th></tr></thead><tbody>${!allDocuments.length?'<tr><td colspan="6" style="text-align:center;padding:40px;color:var(--text-muted)">No documents uploaded yet</td></tr>':allDocuments.map(d=>{const camp=getCampaignById(d.campaign_request_id);const up=d.uploader||getUserById(d.uploaded_by);return`<tr><td><div class="flex items-center gap-3"><i class="fas ${fileIcon(d.file_type)}" style="color:${fileColor(d.file_type)};font-size:18px;width:22px;text-align:center"></i><span style="font-weight:500;font-size:13px">${d.file_name}</span></div></td><td style="font-size:12px;color:var(--text-secondary)">${camp?.title||'-'}</td><td style="font-size:13px">${up?.full_name||up?.name||'-'}</td><td style="white-space:nowrap;font-size:13px">${formatDate(d.uploaded_at)}</td><td style="font-size:13px;color:var(--text-muted)">${formatFileSize(d.file_size)}</td><td><button class="btn btn-ghost btn-sm" onclick="downloadDoc(${d.id})"><i class="fas fa-download"></i></button></td></tr>`;}).join('')}</tbody></table></div></div>`;
}
async function downloadDoc(id) {
    const sb = window.supabase.createClient(
        SupabaseBackend.config.url,
        SupabaseBackend.config.anonKey
    );

    try {
        // Step 1: Get file path from database
        const { data: doc, error: docErr } = await sb
            .from('campaign_document')
            .select('file_path, file_name')
            .eq('id', id)
            .single();

        if (docErr) {
            showToast('File record not found.', 'error');
            return;
        }

        if (!doc || !doc.file_path) {
            showToast('File path is missing.', 'error');
            return;
        }

        // Step 2: Try get public URL first
        const { data: urlData } = sb.storage
            .from('campaign-documents')
            .getPublicUrl(doc.file_path);

        if (urlData && urlData.publicUrl) {
            // Open in new tab to download
            const link = document.createElement('a');
            link.href = urlData.publicUrl;
            link.download = doc.file_name;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            showToast('Downloading ' + doc.file_name, 'info');
            return;
        }

        // Step 3: If public URL fails, try signed URL
        const { data: signedData, error: signedErr } = await sb.storage
            .from('campaign-documents')
            .createSignedUrl(doc.file_path, 3600, {
                download: doc.file_name,
            });

        if (signedErr) {
            showToast('File not found in storage. It may have been moved or deleted.', 'error');
            console.error('Storage error:', signedErr);
            return;
        }

        if (signedData && signedData.signedUrl) {
            const link = document.createElement('a');
            link.href = signedData.signedUrl;
            link.download = doc.file_name;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            showToast('Downloading ' + doc.file_name, 'info');
        }

    } catch (err) {
        console.error('Download error:', err);
        showToast('Download failed: ' + err.message, 'error');
    }
}

// ── NOTIFICATIONS PAGE ───────────────────────
function renderNotifications(){
    const c=document.getElementById('content');const unread=allNotifications.filter(n=>!n.is_read).length;
    c.innerHTML=`<div class="page-header"><div><h1>Notifications</h1><p>${unread} unread</p></div><button class="btn btn-outline btn-sm" onclick="markAllRead()"><i class="fas fa-check-double"></i> Mark All Read</button></div>
    ${!allNotifications.length?'<div class="empty-state"><i class="fas fa-bell-slash"></i><h3>No Notifications</h3></div>':
    `<div style="display:flex;flex-direction:column;gap:2px">${allNotifications.map(n=>{const icons={request:'fa-paper-plane',approval:'fa-check-circle',task:'fa-tasks',system:'fa-cog'};return`<div class="card" style="display:flex;gap:14px;padding:16px 20px;cursor:pointer;${n.is_read?'opacity:0.6;':'border-left:3px solid var(--primary);'}" onclick="handleNotifClick(${n.id})"><div class="notif-icon type-${n.type}" style="width:40px;height:40px;font-size:16px"><i class="fas ${icons[n.type]||'fa-bell'}"></i></div><div style="flex:1"><p style="font-size:14px;line-height:1.5;${n.is_read?'':'font-weight:500;'}">${n.message}</p><p style="font-size:12px;color:var(--text-muted);margin-top:4px">${timeAgo(n.created_at)}</p></div>${!n.is_read?'<div style="width:8px;height:8px;background:var(--primary);border-radius:50%;margin-top:6px"></div>':''}</div>`;}).join('')}</div>`}`;
}

// ── REPORTS ──────────────────────────────────
function renderReports(){
    const c=document.getElementById('content');
    const totalB=allCampaigns.filter(x=>x.status!=='rejected').reduce((s,x)=>s+(x.budget||0),0);
    const spentB=allCampaigns.filter(x=>['completed','in-progress'].includes(x.status)).reduce((s,x)=>s+(x.budget||0),0);
    const comp=allCampaigns.filter(x=>x.status==='completed').length;
    c.innerHTML=`<div class="page-header"><div><h1>Reports</h1><p>Campaign performance and analytics</p></div><button class="btn btn-primary" onclick="showToast('Report exported!','success')"><i class="fas fa-file-pdf"></i> Export Report</button></div>
    <div class="kpi-grid" style="grid-template-columns:repeat(4,1fr)">
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--accent-ghost);color:var(--accent)"><i class="fas fa-money-bill-wave"></i></div><div class="kpi-info"><div class="kpi-value">RM ${(totalB/1000).toFixed(1)}k</div><div class="kpi-label">Total Budget</div></div></div>
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--primary-ghost);color:var(--primary-light)"><i class="fas fa-receipt"></i></div><div class="kpi-info"><div class="kpi-value">RM ${(spentB/1000).toFixed(1)}k</div><div class="kpi-label">Active Spend</div></div></div>
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--success-ghost);color:var(--success)"><i class="fas fa-trophy"></i></div><div class="kpi-info"><div class="kpi-value">${comp}</div><div class="kpi-label">Completed</div></div></div>
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--info-ghost);color:var(--info)"><i class="fas fa-users"></i></div><div class="kpi-info"><div class="kpi-value">${allUsers.filter(u=>u.status==='active').length}</div><div class="kpi-label">Active Staff</div></div></div>
    </div>
    <div class="charts-grid"><div class="chart-card"><h3>Status Overview</h3><canvas id="rChart1"></canvas></div><div class="chart-card"><h3>Staff Workload</h3><canvas id="rChart2"></canvas></div></div>
    <div class="card"><div class="card-header"><h3>Campaign Summary</h3></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Campaign</th><th>Status</th><th>Budget</th><th>Tasks</th><th>Progress</th></tr></thead><tbody>${allCampaigns.map(x=>{const t=getTasksByCampaign(x.id);const d=t.filter(t=>t.status==='completed').length;const p=t.length?Math.round((d/t.length)*100):0;const pc=p>=80?'var(--success)':p>=40?'var(--warning)':'var(--danger)';return`<tr><td style="font-weight:600">${x.title}</td><td>${statusBadge(x.status)}</td><td>RM ${(x.budget||0).toLocaleString()}</td><td>${d}/${t.length}</td><td style="min-width:120px"><div class="progress-bar"><div class="progress-fill" style="width:${p}%;background:${pc}"></div></div><span style="font-size:11px;color:var(--text-muted)">${p}%</span></td></tr>`;}).join('')||'<tr><td colspan="5" style="text-align:center;padding:40px;color:var(--text-muted)">No data</td></tr>'}</tbody></table></div></div>`;
    const darkText = '#343741';
    const mutedText = '#1a1446';
    const gridColor = '#1a1446';

    const ss=['pending','approved','in-progress','completed','rejected'];const sc=ss.map(s=>allCampaigns.filter(c=>c.status===s).length);
    chartInstances.r1=new Chart(document.getElementById('rChart1'),{type:'bar',data:{labels:ss.map(s=>s.replace(/-/g,' ')),datasets:[{data:sc,backgroundColor:['#F59E0B','#22C55E','#38BDF8','#A855F7','#EF4444'],borderRadius:8,borderSkipped:false}]},options:{responsive:true,maintainAspectRatio:true,plugins:{legend:{display:false}},scales:{x:{grid:{display:false},ticks:{color:darkText,font:{size:12}}},y:{grid:{color:gridColor},ticks:{color:mutedText,stepSize:1,font:{size:11}}}}}});
    const staffW=allUsers.filter(u=>u.role?.role_name==='staff').map(u=>({name:u.full_name||u.name,tasks:allTasks.filter(t=>t.assigned_to===u.id&&t.status!=='completed').length,color:AVATAR_COLORS[u.id]||'#666'}));
    chartInstances.r2=new Chart(document.getElementById('rChart2'),{type:'doughnut',data:{labels:staffW.map(u=>u.name),datasets:[{data:staffW.map(u=>u.tasks),backgroundColor:staffW.map(u=>u.color),borderWidth:0}]},options:{responsive:true,maintainAspectRatio:true,plugins:{legend:{position:'bottom',labels:{color:darkText,padding:12,font:{size:11}}}},cutout:'55%'}});
}

// ── USER MANAGEMENT ──────────────────────────
function renderUsers(){
    const c=document.getElementById('content');
    c.innerHTML=`<div class="page-header"><div><h1>User Management</h1><p>Manage system users and roles</p></div><button class="btn btn-primary" onclick="showUserForm()"><i class="fas fa-user-plus"></i> Add User</button></div>
    <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--info-ghost);color:var(--info)"><i class="fas fa-users"></i></div><div class="kpi-info"><div class="kpi-value">${allUsers.length}</div><div class="kpi-label">Total Users</div></div></div>
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--success-ghost);color:var(--success)"><i class="fas fa-user-check"></i></div><div class="kpi-info"><div class="kpi-value">${allUsers.filter(u=>u.status==='active').length}</div><div class="kpi-label">Active</div></div></div>
        <div class="kpi-card"><div class="kpi-icon" style="background:var(--danger-ghost);color:var(--danger)"><i class="fas fa-user-times"></i></div><div class="kpi-info"><div class="kpi-value">${allUsers.filter(u=>u.status==='inactive').length}</div><div class="kpi-label">Inactive</div></div></div>
    </div>
    <div class="card" style="padding:0"><div class="table-wrap"><table class="data-table"><thead><tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>${allUsers.map(u=>`<tr><td><div class="flex items-center gap-3"><div class="avatar avatar-sm" style="background:${AVATAR_COLORS[u.id]||'#666'}">${u.initials}</div><span style="font-weight:600">${u.full_name||u.name}</span></div></td><td style="font-size:13px;color:var(--text-secondary)">${u.email}</td><td style="text-transform:capitalize;color:var(--primary-light)">${u.role?.role_name||u.role||'-'}</td><td>${statusBadge(u.status)}</td><td><div class="action-btns"><button class="btn btn-ghost btn-sm" onclick="showToast('Edit user','info')"><i class="fas fa-edit"></i></button>${u.id!==currentUser.id?`<button class="btn btn-ghost btn-sm text-danger" onclick="toggleUserStatus(${u.id})" title="${u.status==='active'?'Deactivate':'Activate'}"><i class="fas ${u.status==='active'?'fa-ban':'fa-check'}"></i></button>`:''}</div></td></tr>`).join('')}</tbody></table></div></div>`;
}

async function toggleUserStatus(id){
    if(useSupabase&&window.SupabaseBackend){const r=await SupabaseBackend.UserManagement.toggleStatus(id);if(r.error){showToast(r.error,'error');return;}}
    const u=allUsers.find(x=>x.id===id);if(u){u.status=u.status==='active'?'inactive':'active';showToast(`"${u.full_name||u.name}" is now ${u.status}.`,'success');navigateTo('users');}
}

function showUserForm(){
    showModal(`<div class="modal-header"><h2>Add New User</h2><button class="modal-close" onclick="closeModal()"><i class="fas fa-times"></i></button></div><div class="modal-body">
        <p style="font-size:13px;color:var(--text-secondary);margin-bottom:16px;background:var(--accent-ghost);padding:12px;border-radius:var(--radius-sm);border:1px solid rgba(245,158,11,0.2)"><i class="fas fa-info-circle"></i> This will create an auth account and user profile for the new user.</p>
        <div class="form-group"><label>Full Name *</label><input type="text" id="ufName" required></div>
        <div class="form-group"><label>Email *</label><input type="email" id="ufEmail" required></div>
        <div class="form-group"><label>Role *</label><select id="ufRole"><option value="staff">Marketing Staff</option><option value="manager">Marketing Manager</option><option value="admin">Admin</option></select></div>
        <div class="form-group"><label>Password *</label><input type="password" id="ufPw" placeholder="Min 6 characters" required></div>
    </div><div class="modal-footer"><button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="submitUserForm()"><i class="fas fa-user-plus"></i> Add User</button></div>`);
}

async function submitUserForm(){
    const name=document.getElementById('ufName').value.trim();
    const email=document.getElementById('ufEmail').value.trim();
    const role=document.getElementById('ufRole').value;
    const pw=document.getElementById('ufPw').value;

    if(!name||!email||!pw||pw.length<6){
        showToast('Please fill all fields. Password min 6 characters.','warning');
        return;
    }

    const sb = window.supabase.createClient(
        SupabaseBackend.config.url,
        SupabaseBackend.config.anonKey
    );

    try {
        // Step 1: Create auth user
        const { data: authData, error: authErr } = await sb.auth.signUp({
            email: email,
            password: pw,
            options: {
                data: { full_name: name, role: role },
                email_redirect_to: window.location.href,
            },
        });

        if (authErr) {
            // Handle rate limit error specifically
            if (authErr.message.includes('rate limit') || authErr.message.includes('exceeded') || authErr.message.includes('For security purposes')) {
                showToast('Email rate limit reached. Wait a few minutes and try again, or turn off email confirmation in Supabase Dashboard → Authentication → Providers → Email → Confirm email → OFF.', 'error');
            } else {
                showToast('Auth error: ' + authErr.message, 'error');
            }
            return;
        }

        if (!authData || !authData.user) {
            showToast('Failed to create auth account.', 'error');
            return;
        }

        // Step 2: Get role_id
        const { data: roleData, error: roleErr } = await sb
            .from('role')
            .select('id')
            .eq('role_name', role)
            .single();

        if (roleErr || !roleData) {
            showToast('Role not found: ' + role, 'error');
            return;
        }

        // Step 3: Create profile in user table
        const initials = name.split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase();
        const { error: profErr } = await sb.from('user').insert({
            auth_id: authData.user.id,
            full_name: name,
            email: email,
            initials: initials,
            role_id: roleData.id,
            status: 'active',
        });

        if (profErr) {
            showToast('Profile error: ' + profErr.message, 'error');
            return;
        }

        // Step 4: Add to local array
        allUsers.push({
            id: Date.now(),
            full_name: name,
            email: email,
            initials: initials,
            role: { role_name: role },
            status: 'active',
        });

        closeModal();
        showToast('User "' + name + '" added successfully!', 'success');
        navigateTo('users');

    } catch (err) {
        if (err.message && (err.message.includes('rate limit') || err.message.includes('exceeded'))) {
            showToast('Email rate limit reached. Turn off email confirmation in Supabase Dashboard (Authentication → Providers → Email → Confirm email → OFF).', 'error');
        } else {
            showToast('Error: ' + err.message, 'error');
        }
    }
}

// ── PROFILE ──────────────────────────────────
function renderProfile(){
    const c=document.getElementById('content');const u=currentUser;
    const uc=allCampaigns.filter(x=>x.requester_id===u.id);
    const ut=allTasks.filter(x=>x.assigned_to===u.id);
    const done=ut.filter(x=>x.status==='completed').length;
    c.innerHTML=`<div class="page-header"><div><h1>My Profile</h1><p>Your account information</p></div></div>
    <div class="grid-2">
        <div class="card" style="text-align:center;padding:32px"><div class="avatar avatar-lg" style="background:${getColor()};margin:0 auto 16px;font-size:24px">${getInitials()}</div><h2 style="font-family:var(--font-display);font-size:22px">${getName()}</h2><p style="color:var(--text-secondary);text-transform:capitalize;margin-top:4px">${getRole()}</p><p style="color:var(--text-muted);font-size:13px;margin-top:4px">${u.email}</p><div style="display:flex;justify-content:center;gap:24px;margin-top:24px;padding-top:20px;border-top:1px solid var(--border)"><div><div style="font-family:var(--font-display);font-size:24px;font-weight:700">${uc.length}</div><div style="font-size:12px;color:var(--text-muted)">Campaigns</div></div><div><div style="font-family:var(--font-display);font-size:24px;font-weight:700">${ut.length}</div><div style="font-size:12px;color:var(--text-muted)">Tasks</div></div><div><div style="font-family:var(--font-display);font-size:24px;font-weight:700">${done}</div><div style="font-size:12px;color:var(--text-muted)">Completed</div></div></div></div>
        <div class="card"><h3 style="margin-bottom:20px;font-size:16px;font-weight:600">Account Details</h3>
        <div class="detail-row"><div class="detail-label">Full Name</div><div class="detail-value">${getName()}</div></div>
        <div class="detail-row"><div class="detail-label">Email</div><div class="detail-value">${u.email}</div></div>
        <div class="detail-row"><div class="detail-label">Role</div><div class="detail-value" style="text-transform:capitalize">${getRole()}</div></div>
        <div class="detail-row"><div class="detail-label">Status</div><div class="detail-value">${statusBadge(u.status)}</div></div>
        <div class="detail-row"><div class="detail-label">User ID</div><div class="detail-value" style="font-family:monospace;color:var(--text-muted)">${u.id}</div></div></div>
    </div>`;
}

// ── SETTINGS ─────────────────────────────────
function renderSettings(){
    const c=document.getElementById('content');
    c.innerHTML=`<div class="page-header"><div><h1>Settings</h1><p>System preferences</p></div></div>
    <div class="card mb-6"><h3 style="margin-bottom:16px;font-size:16px;font-weight:600">Notification Preferences</h3>${['Email notifications for new requests','Email notifications for approvals','Browser push notifications','Daily summary email'].map(l=>`<label style="display:flex;align-items:center;gap:12px;cursor:pointer;font-size:14px;margin-bottom:12px"><input type="checkbox" checked style="accent-color:var(--primary);width:18px;height:18px">${l}</label>`).join('')}</div>
    <div class="card mb-6"><h3 style="margin-bottom:16px;font-size:16px;font-weight:600">Display</h3><div class="form-group"><label>Items Per Page</label><select style="max-width:300px"><option>10</option><option selected>25</option><option>50</option></select></div></div>
    <button class="btn btn-primary" onclick="showToast('Settings saved!','success')"><i class="fas fa-save"></i> Save Settings</button>`;
}

(async function init() {
    if (!window.supabase || !SupabaseBackend || !SupabaseBackend.config.url) return;
    try {
        const sb = window.supabase.createClient(
            SupabaseBackend.config.url,
            SupabaseBackend.config.anonKey
        );
        const { data: { session } } = await sb.auth.getSession();
        if (session && session.user) {
            const { data: profile } = await sb
                .from('user')
                .select('id, full_name, email, initials, status, role:role_id(id, role_name)')
                .eq('auth_id', session.user.id)
                .single();
            if (profile) {
                currentUser = profile;
                await loadAllData();
                document.getElementById('loginPage').style.display = 'none';
                document.getElementById('appShell').style.display = 'flex';
                renderSidebar();
                renderTopbarUser();
                updateNotifBadge();
                navigateTo('dashboard');
                startRealtime();
            }
        }
    } catch (e) {
        // User tak login, biar login page terpapar
    }
})();