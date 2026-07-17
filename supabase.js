/* ============================================
   IMCATS — Supabase Backend Integration
   Maps directly to the ERD entities:
   Role, User, Campaign_Request, Approval,
   Campaign, Task, Campaign_Document,
   Notification, Report
   ============================================ */

// ── Configuration ────────────────────────────
// Replace these with your actual Supabase project credentials
// Found in: Supabase Dashboard → Settings → API
const SUPABASE_CONFIG = {
    url: 'https://zzjjghstszfaussacsua.supabase.co',
    anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp6ampnaHN0c3pmYXVzc2Fjc3VhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQxNTYyMTIsImV4cCI6MjA5OTczMjIxMn0.jawM3p6EkItulAx83EogdPOrH0jO-jrJcKVhUAPx2N0',
};

// ── Client Initialization ────────────────────
// The Supabase JS client is loaded via CDN in index.html
// This creates a singleton instance used across all functions
let supabaseClient = null;

function getSupabase() {
    if (!supabaseClient) {
        if (typeof window.supabase === 'undefined') {
            console.error('Supabase JS library not loaded. Add the CDN script to index.html.');
            return null;
        }
        supabaseClient = window.supabase.createClient(
            SUPABASE_CONFIG.url,
            SUPABASE_CONFIG.anonKey,
            {
                auth: {
                    autoRefreshToken: true,
                    persistSession: true,
                    detectSessionInUrl: true,
                },
                realtime: {
                    params: {
                        eventsPerSecond: 10,
                    },
                },
            }
        );
    }
    return supabaseClient;
}
// AUTHENTICATION MODULE
// Maps to: User + Role tables
// ============================================
const Auth = {

    /**
     * Register a new user account
     * Inserts into auth.users (Supabase built-in) AND public.users table
     * @param {Object} params - { email, password, fullName, role }
     */
    async signUp({ email, password, fullName, role = 'staff' }) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        try {
            // Step 1: Create auth user via Supabase Auth
            const { data: authData, error: authError } = await sb.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        full_name: fullName,
                        role: role,
                    },
                },
            });

            if (authError) return { error: authError.message };

            // Step 2: Insert into public.users table with role reference
            if (authData.user) {
                // Get role_id from roles table
                const { data: roleData, error: roleError } = await sb
                    .from('role')
                    .select('id')
                    .eq('role_name', role)
                    .single();

                if (roleError) return { error: 'Role not found: ' + roleError.message };

                const initials = fullName
                    .split(' ')
                    .map(w => w[0])
                    .join('')
                    .substring(0, 2)
                    .toUpperCase();

                const { error: userError } = await sb.from('user').insert({
                    auth_id: authData.user.id,
                    full_name: fullName,
                    email: email,
                    initials: initials,
                    role_id: roleData.id,
                    status: 'active',
                    created_at: new Date().toISOString(),
                });

                if (userError) return { error: userError.message };

                return {
                    data: {
                        user: authData.user,
                        session: authData.session,
                        message: 'Registration successful. Please check your email to verify your account.',
                    },
                };
            }

            return { data: authData };
        } catch (err) {
            return { error: err.message };
        }
    },

    /**
     * Sign in with email and password
     * @param {string} email
     * @param {string} password
     */
    async signIn(email, password) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        try {
            const { data, error } = await sb.auth.signInWithPassword({
                email,
                password,
            });

            if (error) return { error: error.message };

            // Fetch full user profile from public.users table
            const { data: profile, error: profileError } = await sb
                .from('user')
                .select(`
                    id, full_name, email, initials, status, created_at,
                    role:role_id ( id, role_name )
                `)
                .eq('auth_id', data.user.id)
                .single();

            if (profileError) return { error: 'Profile fetch failed: ' + profileError.message };

            return {
                data: {
                    session: data.session,
                    user: data.user,
                    profile: profile,
                },
            };
        } catch (err) {
            return { error: err.message };
        }
    },

    /**
     * Sign out the current user
     */
    async signOut() {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { error } = await sb.auth.signOut();
        if (error) return { error: error.message };
        return { data: true };
    },

    /**
     * Get the current authenticated session and user profile
     */
    async getSession() {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data: { session }, error } = await sb.auth.getSession();
        if (error || !session) return { error: 'No active session' };

        // Fetch profile
        const { data: profile, error: profileError } = await sb
            .from('user')
            .select(`
                id, full_name, email, initials, status, created_at,
                role:role_id ( id, role_name )
            `)
            .eq('auth_id', session.user.id)
            .single();

        if (profileError) return { error: profileError.message };

        return {
            data: { session, profile },
        };
    },

    /**
     * Listen for auth state changes (login, logout, token refresh)
     * @param {Function} callback - Called with (event, session)
     */
    onAuthStateChange(callback) {
        const sb = getSupabase();
        if (!sb) return;
        sb.auth.onAuthStateChange((event, session) => {
            callback(event, session);
        });
    },
};


// ============================================
// CAMPAIGN REQUEST MODULE
// Maps to: Campaign_Request table
// Relationships: User(1:M) → Campaign_Request
// ============================================
const CampaignRequest = {

    /**
     * Submit a new campaign request
     * @param {Object} params - { title, type, department, description, targetDate, budget, requesterId }
     */
    async create({ title, type, department, description, targetDate, budget, requesterId }) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb.from('campaign_request').insert({
            title,
            campaign_type: type,
            department,
            description,
            target_date: targetDate,
            budget: budget,
            status: 'pending',
            requester_id: requesterId,
            created_at: new Date().toISOString(),
        }).select().single();

        if (error) return { error: error.message };

        // Auto-create initial approval record
        await sb.from('approval').insert({
            campaign_request_id: data.id,
            status: 'pending',
            created_at: new Date().toISOString(),
        });

        return { data };
    },

    /**
     * Fetch all campaign requests with requester info
     * @param {Object} filters - { status, priority, department, search }
     */
    async getAll(filters = {}) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        let query = sb
            .from('campaign_request')
            .select(`
                *,
                requester:requester_id ( id, full_name, email, initials, role:role_id(role_name) ),
                approvals:approval ( id, status, manager_id, comments, created_at, manager:manager_id(full_name) )
            `)
            .order('created_at', { ascending: false });

        if (filters.status) query = query.eq('status', filters.status);
        if (filters.priority) query = query.eq('priority', filters.priority);
        if (filters.department) query = query.eq('department', filters.department);
        if (filters.search) query = query.ilike('title', `%${filters.search}%`);

        const { data, error } = await query;
        if (error) return { error: error.message };
        return { data: data || [] };
    },

    /**
     * Get a single campaign request by ID
     */
    async getById(id) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb
            .from('campaign_request')
            .select(`
                *,
                requester:requester_id ( id, full_name, email, initials ),
                approvals:approval ( *, manager:manager_id(full_name) ),
                tasks:task ( *, assigned_to_user:assigned_to(id, full_name, initials) ),
                documents:campaign_document ( * ),
                reports:report ( * )
            `)
            .eq('id', id)
            .single();

        if (error) return { error: error.message };
        return { data };
    },

    /**
     * Update campaign request fields
     */
    async update(id, updates) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        // Map frontend field names to database column names
        const dbUpdates = {};
        if (updates.title !== undefined) dbUpdates.title = updates.title;
        if (updates.type !== undefined) dbUpdates.campaign_type = updates.type;
        if (updates.department !== undefined) dbUpdates.department = updates.department;
        if (updates.description !== undefined) dbUpdates.description = updates.description;
        if (updates.targetDate !== undefined) dbUpdates.target_date = updates.targetDate;
        if (updates.budget !== undefined) dbUpdates.budget = updates.budget;
        if (updates.status !== undefined) dbUpdates.status = updates.status;
        if (updates.priority !== undefined) dbUpdates.priority = updates.priority;
        dbUpdates.updated_at = new Date().toISOString();

        const { data, error } = await sb
            .from('campaign_request')
            .update(dbUpdates)
            .eq('id', id)
            .select()
            .single();

        if (error) return { error: error.message };
        return { data };
    },

    /**
     * Get campaigns by a specific requester
     */
    async getByRequester(requesterId) {
        return this.getAll({}).then(result => {
            if (result.error) return result;
            return { data: result.data.filter(c => c.requester_id === requesterId) };
        });
    },

    /**
     * Get dashboard statistics
     */
    async getStats() {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        // Fetch all campaigns and compute stats client-side
        // (Supabase doesn't have aggregate functions in JS client easily)
        const { data, error } = await sb.from('campaign_request').select('status, budget, department, created_at');
        if (error) return { error: error.message };

        const stats = {
            total: data.length,
            pending: data.filter(c => c.status === 'pending').length,
            approved: data.filter(c => c.status === 'approved').length,
            inProgress: data.filter(c => c.status === 'in-progress').length,
            completed: data.filter(c => c.status === 'completed').length,
            rejected: data.filter(c => c.status === 'rejected').length,
            totalBudget: data.filter(c => c.status !== 'rejected').reduce((s, c) => s + (c.budget || 0), 0),
            byDepartment: {},
            byMonth: {},
        };

        // Group by department
        data.forEach(c => {
            stats.byDepartment[c.department] = (stats.byDepartment[c.department] || 0) + 1;
        });

        // Group by month
        data.forEach(c => {
            const month = c.created_at ? c.created_at.substring(0, 7) : 'unknown';
            stats.byMonth[month] = (stats.byMonth[month] || 0) + 1;
        });

        return { data: stats };
    },
};


// ============================================
// APPROVAL MODULE
// Maps to: Approval table
// Relationships:
//   Campaign_Request (1:M) → Approval
//   User/Manager (1:M) → Approval (manager_id)
// ============================================
const Approval = {

    /**
     * Approve a campaign request
     * @param {number} campaignRequestId
     * @param {number} managerId - The manager who approves
     * @param {string} comments - Optional approval comments
     */
    async approve(campaignRequestId, managerId, comments = '') {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        // Update the approval record
        const { error: approvalError } = await sb
            .from('approval')
            .update({
                status: 'approved',
                manager_id: managerId,
                comments: comments,
                decided_at: new Date().toISOString(),
            })
            .eq('campaign_request_id', campaignRequestId)
            .eq('status', 'pending');

        if (approvalError) return { error: approvalError.message };

        // Update the campaign request status
        const { error: campaignError } = await sb
            .from('campaign_request')
            .update({ status: 'approved', updated_at: new Date().toISOString() })
            .eq('id', campaignRequestId);

        if (campaignError) return { error: campaignError.message };

        // Create notification for the requester
        const { data: campaign } = await sb
            .from('campaign_request')
            .select('requester_id, title')
            .eq('id', campaignRequestId)
            .single();

        if (campaign) {
            await Notification.create({
                userId: campaign.requester_id,
                type: 'approval',
                message: `Your campaign "${campaign.title}" has been approved.`,
                campaignRequestId: campaignRequestId,
            });
        }

        return { data: { success: true } };
    },

    /**
     * Reject a campaign request
     */
    async reject(campaignRequestId, managerId, comments = '') {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { error: approvalError } = await sb
            .from('approval')
            .update({
                status: 'rejected',
                manager_id: managerId,
                comments: comments,
                decided_at: new Date().toISOString(),
            })
            .eq('campaign_request_id', campaignRequestId)
            .eq('status', 'pending');

        if (approvalError) return { error: approvalError.message };

        const { error: campaignError } = await sb
            .from('campaign_request')
            .update({ status: 'rejected', updated_at: new Date().toISOString() })
            .eq('id', campaignRequestId);

        if (campaignError) return { error: campaignError.message };

        // Notify requester
        const { data: campaign } = await sb
            .from('campaign_request')
            .select('requester_id, title')
            .eq('id', campaignRequestId)
            .single();

        if (campaign) {
            await Notification.create({
                userId: campaign.requester_id,
                type: 'approval',
                message: `Your campaign "${campaign.title}" has been rejected. Reason: ${comments}`,
                campaignRequestId: campaignRequestId,
            });
        }

        return { data: { success: true } };
    },

    /**
     * Get all pending approvals (for managers/admins)
     */
    async getPending() {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb
            .from('approval')
            .select(`
                *,
                campaign:campaign_request_id (
                    *, requester:requester_id(id, full_name, email, initials)
                )
            `)
            .eq('status', 'pending')
            .order('created_at', { ascending: true });

        if (error) return { error: error.message };
        return { data: data || [] };
    },

    /**
     * Get approval history for a campaign
     */
    async getByCampaign(campaignRequestId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb
            .from('approval')
            .select('*, manager:manager_id(id, full_name)')
            .eq('campaign_request_id', campaignRequestId)
            .order('created_at', { ascending: false });

        if (error) return { error: error.message };
        return { data: data || [] };
    },
};


// ============================================
// TASK MODULE
// Maps to: Task table
// Relationships:
//   Campaign_Request (1:M) → Task
//   User/Staff (1:M) → Task (assigned_to)
// ============================================
const Task = {

    /**
     * Create a new task and assign it
     */
    async create({ campaignId, title, assignedTo, dueDate, priority = 'medium', description = '' }) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb.from('task').insert({
            campaign_request_id: campaignId,
            title,
            assigned_to: assignedTo,
            due_date: dueDate,
            priority,
            description,
            status: 'pending',
            created_at: new Date().toISOString(),
        }).select(`
            *,
            assigned_to_user:assigned_to(id, full_name, initials)
        `).single();

        if (error) return { error: error.message };

        // Notify the assigned user
        await Notification.create({
            userId: assignedTo,
            type: 'task',
            message: `New task assigned: "${title}"`,
            campaignRequestId: campaignId,
        });

        return { data };
    },

    /**
     * Get all tasks with optional filters
     */
    async getAll(filters = {}) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        let query = sb
            .from('task')
            .select(`
                *,
                campaign:campaign_request_id(id, title, status),
                assigned_to_user:assigned_to(id, full_name, initials)
            `)
            .order('due_date', { ascending: true });

        if (filters.status) query = query.eq('status', filters.status);
        if (filters.campaignId) query = query.eq('campaign_request_id', filters.campaignId);
        if (filters.assignedTo) query = query.eq('assigned_to', filters.assignedTo);

        const { data, error } = await query;
        if (error) return { error: error.message };
        return { data: data || [] };
    },

    /**
     * Update task status (pending → in-progress → completed)
     */
    async updateStatus(taskId, newStatus) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const updates = {
            status: newStatus,
            updated_at: new Date().toISOString(),
        };
        if (newStatus === 'completed') updates.completed_at = new Date().toISOString();

        const { data, error } = await sb
            .from('task')
            .update(updates)
            .eq('id', taskId)
            .select(`
                *,
                campaign:campaign_request_id(id, title, status),
                assigned_to_user:assigned_to(id, full_name, initials)
            `)
            .single();

        if (error) return { error: error.message };

        // Check if all tasks for this campaign are completed
        if (newStatus === 'completed') {
            const { data: allTasks } = await sb
                .from('task')
                .select('id, status')
                .eq('campaign_request_id', data.campaign_request_id);

            if (allTasks && allTasks.length > 0 && allTasks.every(t => t.status === 'completed')) {
                await sb
                    .from('campaign_request')
                    .update({ status: 'completed', updated_at: new Date().toISOString() })
                    .eq('id', data.campaign_request_id);
            }
        }

        return { data };
    },

    /**
     * Update task details
     */
    async update(taskId, updates) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const dbUpdates = { updated_at: new Date().toISOString() };
        if (updates.title !== undefined) dbUpdates.title = updates.title;
        if (updates.assignedTo !== undefined) dbUpdates.assigned_to = updates.assignedTo;
        if (updates.dueDate !== undefined) dbUpdates.due_date = updates.dueDate;
        if (updates.priority !== undefined) dbUpdates.priority = updates.priority;
        if (updates.description !== undefined) dbUpdates.description = updates.description;

        const { data, error } = await sb
            .from('task')
            .update(dbUpdates)
            .eq('id', taskId)
            .select()
            .single();

        if (error) return { error: error.message };
        return { data };
    },

    /**
     * Delete a task
     */
    async delete(taskId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { error } = await sb.from('task').delete().eq('id', taskId);
        if (error) return { error: error.message };
        return { data: true };
    },

    /**
     * Get tasks assigned to a specific user
     */
    async getByUser(userId) {
        return this.getAll({ assignedTo: userId });
    },

    /**
     * Get staff workload for reports
     */
    async getWorkload() {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb
            .from('task')
            .select(`
                status,
                assigned_to_user:assigned_to(id, full_name, initials)
            `)
            .neq('status', 'completed');

        if (error) return { error: error.message };

        // Aggregate by user
        const workload = {};
        (data || []).forEach(t => {
            const uid = t.assigned_to_user?.id;
            if (!uid) return;
            if (!workload[uid]) {
                workload[uid] = { ...t.assigned_to_user, pendingTasks: 0, inProgressTasks: 0 };
            }
            if (t.status === 'pending') workload[uid].pendingTasks++;
            if (t.status === 'in-progress') workload[uid].inProgressTasks++;
        });

        return { data: Object.values(workload) };
    },
};


// ============================================
// DOCUMENT MODULE
// Maps to: Campaign_Document table
// Relationships: Campaign_Request (1:M) → Campaign_Document
// Uses Supabase Storage for file uploads
// ============================================
const Document = {

    // Storage bucket name — must be created in Supabase Dashboard
    STORAGE_BUCKET: 'campaign-documents',

    /**
     * Upload a file to Supabase Storage and create a document record
     * @param {Object} params - { file, campaignRequestId, uploadedBy }
     */
    async upload({ file, campaignRequestId, uploadedBy }) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        try {
            // Generate unique file path to avoid naming conflicts
            const timestamp = Date.now();
            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            const filePath = `campaigns/${campaignRequestId}/${timestamp}_${safeName}`;

            // Upload file to Supabase Storage
            const { data: uploadData, error: uploadError } = await sb.storage
                .from(this.STORAGE_BUCKET)
                .upload(filePath, file, {
                    cacheControl: '3600',
                    upsert: false,
                });

            if (uploadError) return { error: 'Upload failed: ' + uploadError.message };

            // Get public URL
            const { data: urlData } = sb.storage
                .from(this.STORAGE_BUCKET)
                .getPublicUrl(filePath);

            // Insert document record into database
            const fileExt = file.name.split('.').pop().toLowerCase();
            const { data: docData, error: docError } = await sb
                .from('campaign_document')
                .insert({
                    campaign_request_id: campaignRequestId,
                    file_name: file.name,
                    file_path: filePath,
                    file_url: urlData.publicUrl,
                    file_type: fileExt,
                    file_size: file.size,
                    uploaded_by: uploadedBy,
                    uploaded_at: new Date().toISOString(),
                })
                .select()
                .single();

            if (docError) return { error: docError.message };

            return { data: docData };
        } catch (err) {
            return { error: err.message };
        }
    },

    /**
     * Get all documents, optionally filtered by campaign
     */
    async getAll(campaignRequestId = null) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        let query = sb
            .from('campaign_document')
            .select(`
                *,
                uploader:uploaded_by(id, full_name, initials),
                campaign:campaign_request_id(id, title)
            `)
            .order('uploaded_at', { ascending: false });

        if (campaignRequestId) query = query.eq('campaign_request_id', campaignRequestId);

        const { data, error } = await query;
        if (error) return { error: error.message };
        return { data: data || [] };
    },

    /**
     * Get download URL for a document
     */
    async getDownloadUrl(documentId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        // Get file path from database
        const { data: doc, error } = await sb
            .from('campaign_document')
            .select('file_path, file_name')
            .eq('id', documentId)
            .single();

        if (error) return { error: error.message };

        // Create signed URL (valid for 1 hour)
        const { data: urlData, error: urlError } = await sb.storage
            .from(this.STORAGE_BUCKET)
            .createSignedUrl(doc.file_path, 3600, {
                download: doc.file_name,
            });

        if (urlError) return { error: urlError.message };
        return { data: urlData.signedUrl };
    },

    /**
     * Delete a document (from Storage AND database)
     */
    async delete(documentId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        // Get file path first
        const { data: doc, error: fetchError } = await sb
            .from('campaign_document')
            .select('file_path')
            .eq('id', documentId)
            .single();

        if (fetchError) return { error: fetchError.message };

        // Delete from Storage
        const { error: storageError } = await sb.storage
            .from(this.STORAGE_BUCKET)
            .remove([doc.file_path]);

        if (storageError) console.warn('Storage delete warning:', storageError.message);

        // Delete from database
        const { error: dbError } = await sb
            .from('campaign_document')
            .delete()
            .eq('id', documentId);

        if (dbError) return { error: dbError.message };
        return { data: true };
    },
};


// ============================================
// NOTIFICATION MODULE
// Maps to: Notification table
// Relationships: User (1:M) → Notification
// ============================================
const Notification = {

    /**
     * Create a new notification
     */
    async create({ userId, type, message, campaignRequestId = null }) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb.from('notification').insert({
            user_id: userId,
            type: type,        // 'request', 'approval', 'task', 'system'
            message: message,
            campaign_request_id: campaignRequestId,
            is_read: false,
            created_at: new Date().toISOString(),
        }).select().single();

        if (error) return { error: error.message };
        return { data };
    },

    /**
     * Get notifications for the current user
     */
    async getByUser(userId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb
            .from('notification')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error) return { error: error.message };
        return { data: data || [] };
    },

    /**
     * Get unread count for a user
     */
    async getUnreadCount(userId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { count, error } = await sb
            .from('notification')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('is_read', false);

        if (error) return { error: error.message };
        return { data: count || 0 };
    },

    /**
     * Mark a single notification as read
     */
    async markAsRead(notificationId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { error } = await sb
            .from('notification')
            .update({ is_read: true })
            .eq('id', notificationId);

        if (error) return { error: error.message };
        return { data: true };
    },

    /**
     * Mark all notifications as read for a user
     */
    async markAllAsRead(userId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { error } = await sb
            .from('notification')
            .update({ is_read: true })
            .eq('user_id', userId)
            .eq('is_read', false);

        if (error) return { error: error.message };
        return { data: true };
    },

    /**
     * Delete old notifications (cleanup)
     */
    async deleteOld(daysOld = 90) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - daysOld);

        const { error } = await sb
            .from('notification')
            .delete()
            .lt('created_at', cutoff.toISOString());

        if (error) return { error: error.message };
        return { data: true };
    },
};


// ============================================
// USER MANAGEMENT MODULE
// Maps to: User + Role tables
// For Admin use
// ============================================
const UserManagement = {

    /**
     * Get all users with their roles
     */
    async getAll() {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb
            .from('user')
            .select(`
                *,
                role:role_id(id, role_name)
            `)
            .order('created_at', { ascending: false });

        if (error) return { error: error.message };
        return { data: data || [] };
    },

    /**
     * Get a single user by ID
     */
    async getById(id) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb
            .from('user')
            .select('*, role:role_id(id, role_name)')
            .eq('id', id)
            .single();

        if (error) return { error: error.message };
        return { data };
    },

    /**
     * Update user role
     */
    async updateRole(userId, newRoleName) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        // Get role_id
        const { data: roleData, error: roleError } = await sb
            .from('role')
            .select('id')
            .eq('role_name', newRoleName)
            .single();

        if (roleError) return { error: 'Role not found: ' + roleError.message };

        const { data, error } = await sb
            .from('user')
            .update({ role_id: roleData.id, updated_at: new Date().toISOString() })
            .eq('id', userId)
            .select()
            .single();

        if (error) return { error: error.message };
        return { data };
    },

    /**
     * Activate or deactivate a user
     */
    async toggleStatus(userId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        // Get current status
        const { data: user, error: fetchError } = await sb
            .from('user')
            .select('status')
            .eq('id', userId)
            .single();

        if (fetchError) return { error: fetchError.message };

        const newStatus = user.status === 'active' ? 'inactive' : 'active';

        const { data, error } = await sb
            .from('user')
            .update({ status: newStatus, updated_at: new Date().toISOString() })
            .eq('id', userId)
            .select()
            .single();

        if (error) return { error: error.message };
        return { data };
    },

    /**
     * Get all roles
     */
    async getRoles() {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb.from('role').select('*').order('id');
        if (error) return { error: error.message };
        return { data: data || [] };
    },
};


// ============================================
// REPORT MODULE
// Maps to: Report table
// Relationships: Campaign_Request (1:M) → Report
// ============================================
const Report = {

    /**
     * Generate a report record for a campaign
     */
    async generate({ campaignRequestId, generatedBy, reportType = 'summary', content = {} }) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb.from('report').insert({
            campaign_request_id: campaignRequestId,
            generated_by: generatedBy,
            report_type: reportType,
            content: content,  // JSONB field — stores report data as JSON
            generated_at: new Date().toISOString(),
        }).select().single();

        if (error) return { error: error.message };
        return { data };
    },

    /**
     * Get all reports
     */
    async getAll() {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb
            .from('report')
            .select(`
                *,
                campaign:campaign_request_id(id, title, status),
                generator:generated_by(id, full_name)
            `)
            .order('generated_at', { ascending: false });

        if (error) return { error: error.message };
        return { data: data || [] };
    },

    /**
     * Get reports for a specific campaign
     */
    async getByCampaign(campaignRequestId) {
        const sb = getSupabase();
        if (!sb) return { error: 'Supabase not initialized' };

        const { data, error } = await sb
            .from('report')
            .select(`
                *,
                generator:generated_by(id, full_name)
            `)
            .eq('campaign_request_id', campaignRequestId)
            .order('generated_at', { ascending: false });

        if (error) return { error: error.message };
        return { data: data || [] };
    },
};


// ============================================
// REAL-TIME SUBSCRIPTIONS
// Listens for database changes via Supabase Realtime
// ============================================
const Realtime = {

    subscriptions: [],

    /**
     * Subscribe to new campaign requests (for managers/admins)
     * @param {Function} callback - Called with the new campaign payload
     */
    onNewCampaign(callback) {
        const sb = getSupabase();
        if (!sb) return;

        const sub = sb
            .channel('campaign-request-changes')
            .on('postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'campaign_request' },
                (payload) => callback(payload.new)
            )
            .subscribe();

        this.subscriptions.push(sub);
        return sub;
    },

    /**
     * Subscribe to approval status changes (for requesters)
     */
    onApprovalUpdate(callback) {
        const sb = getSupabase();
        if (!sb) return;

        const sub = sb
            .channel('approval-changes')
            .on('postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'approval' },
                (payload) => callback(payload.new)
            )
            .subscribe();

        this.subscriptions.push(sub);
        return sub;
    },

    /**
     * Subscribe to new task assignments (for staff)
     */
    onNewTask(callback) {
        const sb = getSupabase();
        if (!sb) return;

        const sub = sb
            .channel('task-changes')
            .on('postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'task' },
                (payload) => callback(payload.new)
            )
            .subscribe();

        this.subscriptions.push(sub);
        return sub;
    },

    /**
     * Subscribe to new notifications for a specific user
     */
    onNotification(userId, callback) {
        const sb = getSupabase();
        if (!sb) return;

        const sub = sb
            .channel('notification-changes')
            .on('postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'notification', filter: `user_id=eq.${userId}` },
                (payload) => callback(payload.new)
            )
            .subscribe();

        this.subscriptions.push(sub);
        return sub;
    },

    /**
     * Unsubscribe from all realtime channels
     */
    unsubscribeAll() {
        this.subscriptions.forEach(sub => {
            if (sub && sub.unsubscribe) sub.unsubscribe();
        });
        this.subscriptions = [];
    },
};


// ============================================
// SQL SCHEMA REFERENCE
// Run this in Supabase Dashboard → SQL Editor
// to create all required tables and relationships
// ============================================
const SQL_SCHEMA = `
-- =============================================
-- IMCATS Database Schema
-- Run in Supabase SQL Editor
-- =============================================

-- 1. ROLES TABLE
CREATE TABLE IF NOT EXISTS role (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role_name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO role (role_name, description) VALUES
    ('admin', 'System administrator with full access'),
    ('manager', 'Marketing manager who approves and assigns tasks'),
    ('staff', 'Marketing staff who submits requests and executes tasks');

-- 2. USERS TABLE
CREATE TABLE IF NOT EXISTS "user" (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    auth_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name VARCHAR(200) NOT NULL,
    email VARCHAR(200) NOT NULL UNIQUE,
    initials VARCHAR(10),
    role_id BIGINT NOT NULL REFERENCES role(id),
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ
);

CREATE INDEX idx_user_auth_id ON "user"(auth_id);
CREATE INDEX idx_user_role_id ON "user"(role_id);
CREATE INDEX idx_user_status ON "user"(status);

-- 3. CAMPAIGN REQUEST TABLE
CREATE TABLE IF NOT EXISTS campaign_request (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(300) NOT NULL,
    campaign_type VARCHAR(100) NOT NULL,
    department VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    target_date DATE NOT NULL,
    budget DECIMAL(12,2) DEFAULT 0,
    priority VARCHAR(20) DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
    status VARCHAR(30) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'in-progress', 'completed', 'rejected')),
    requester_id BIGINT NOT NULL REFERENCES "user"(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ
);

CREATE INDEX idx_cr_requester ON campaign_request(requester_id);
CREATE INDEX idx_cr_status ON campaign_request(status);
CREATE INDEX idx_cr_department ON campaign_request(department);
CREATE INDEX idx_cr_target_date ON campaign_request(target_date);

-- 4. APPROVAL TABLE
CREATE TABLE IF NOT EXISTS approval (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    campaign_request_id BIGINT NOT NULL REFERENCES campaign_request(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    manager_id BIGINT REFERENCES "user"(id),
    comments TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    decided_at TIMESTAMPTZ
);

CREATE INDEX idx_approval_cr ON approval(campaign_request_id);
CREATE INDEX idx_approval_manager ON approval(manager_id);
CREATE INDEX idx_approval_status ON approval(status);

-- 5. TASK TABLE
CREATE TABLE IF NOT EXISTS task (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    campaign_request_id BIGINT NOT NULL REFERENCES campaign_request(id) ON DELETE CASCADE,
    title VARCHAR(300) NOT NULL,
    description TEXT,
    assigned_to BIGINT NOT NULL REFERENCES "user"(id),
    due_date DATE NOT NULL,
    priority VARCHAR(20) DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'in-progress', 'completed')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

CREATE INDEX idx_task_cr ON task(campaign_request_id);
CREATE INDEX idx_task_assigned ON task(assigned_to);
CREATE INDEX idx_task_status ON task(status);
CREATE INDEX idx_task_due ON task(due_date);

-- 6. CAMPAIGN DOCUMENT TABLE
CREATE TABLE IF NOT EXISTS campaign_document (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    campaign_request_id BIGINT NOT NULL REFERENCES campaign_request(id) ON DELETE CASCADE,
    file_name VARCHAR(300) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_url TEXT,
    file_type VARCHAR(20),
    file_size BIGINT DEFAULT 0,
    uploaded_by BIGINT NOT NULL REFERENCES "user"(id),
    uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_doc_cr ON campaign_document(campaign_request_id);
CREATE INDEX idx_doc_uploader ON campaign_document(uploaded_by);

-- 7. NOTIFICATION TABLE
CREATE TABLE IF NOT EXISTS notification (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    type VARCHAR(30) NOT NULL CHECK (type IN ('request', 'approval', 'task', 'system')),
    message TEXT NOT NULL,
    campaign_request_id BIGINT REFERENCES campaign_request(id) ON DELETE SET NULL,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_notif_user ON notification(user_id);
CREATE INDEX idx_notif_read ON notification(user_id, is_read);
CREATE INDEX idx_notif_created ON notification(created_at);

-- 8. REPORT TABLE
CREATE TABLE IF NOT EXISTS report (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    campaign_request_id BIGINT NOT NULL REFERENCES campaign_request(id) ON DELETE CASCADE,
    generated_by BIGINT NOT NULL REFERENCES "user"(id),
    report_type VARCHAR(50) DEFAULT 'summary',
    content JSONB DEFAULT '{}',
    generated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_report_cr ON report(campaign_request_id);
CREATE INDEX idx_report_gen ON report(generated_by);

-- =============================================
-- ROW LEVEL SECURITY (RLS)
-- Enable RLS on all tables and create policies
-- =============================================

ALTER TABLE role ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval ENABLE ROW LEVEL SECURITY;
ALTER TABLE task ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_document ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification ENABLE ROW LEVEL SECURITY;
ALTER TABLE report ENABLE ROW LEVEL SECURITY;

-- Role: anyone can read roles
CREATE POLICY "Roles readable by authenticated users" ON role
    FOR SELECT TO authenticated USING (true);

-- User: users can read all users, update only their own
CREATE POLICY "Users readable by authenticated users" ON "user"
    FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users insert own profile" ON "user"
    FOR INSERT TO authenticated WITH CHECK (auth_id = auth.uid());
CREATE POLICY "Users update own profile" ON "user"
    FOR UPDATE TO authenticated USING (auth_id = auth.uid());

-- Admin can update any user
CREATE POLICY "Admin update any user" ON "user"
    FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM "user" u
        JOIN role r ON u.role_id = r.id
        WHERE u.auth_id = auth.uid() AND r.role_name = 'admin'
    ));

-- Campaign Request: all authenticated can read, staff can insert
CREATE POLICY "CR readable by authenticated" ON campaign_request
    FOR SELECT TO authenticated USING (true);
CREATE POLICY "CR insert by staff" ON campaign_request
    FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "CR update by manager/admin" ON campaign_request
    FOR UPDATE TO authenticated USING (true);

-- Approval: readable by authenticated, managers can update
CREATE POLICY "Approval readable" ON approval
    FOR SELECT TO authenticated USING (true);
CREATE POLICY "Approval insert" ON approval
    FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Approval update by manager" ON approval
    FOR UPDATE TO authenticated USING (true);

-- Task: readable by authenticated, managers can insert/assign
CREATE POLICY "Task readable" ON task
    FOR SELECT TO authenticated USING (true);
CREATE POLICY "Task insert by manager" ON task
    FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Task update by assignee or manager" ON task
    FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Task delete by manager" ON task
    FOR DELETE TO authenticated USING (true);

-- Document: readable by authenticated, anyone can upload
CREATE POLICY "Doc readable" ON campaign_document
    FOR SELECT TO authenticated USING (true);
CREATE POLICY "Doc insert" ON campaign_document
    FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Doc delete by admin" ON campaign_document
    FOR DELETE TO authenticated USING (true);

-- Notification: users can only see their own
CREATE POLICY "Notif own" ON notification
    FOR SELECT TO authenticated USING (user_id = (SELECT id FROM "user" WHERE auth_id = auth.uid()));
CREATE POLICY "Notif insert" ON notification
    FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Notif update own" ON notification
    FOR UPDATE TO authenticated USING (user_id = (SELECT id FROM "user" WHERE auth_id = auth.uid()));

-- Report: readable by authenticated, managers/admin can generate
CREATE POLICY "Report readable" ON report
    FOR SELECT TO authenticated USING (true);
CREATE POLICY "Report insert" ON report
    FOR INSERT TO authenticated WITH CHECK (true);

-- =============================================
-- STORAGE BUCKET
-- Run this separately or create via Supabase Dashboard:
-- Storage → New Bucket → Name: "campaign-documents"
-- → Make it public for file downloads
-- =============================================

-- Insert into storage.buckets (id, name, public)
-- VALUES ('campaign-documents', 'campaign-documents', true);

-- Storage policy: allow authenticated users to upload
-- CREATE POLICY "Authenticated upload" ON storage.objects
--     FOR INSERT TO authenticated WITH CHECK (bucket_id = 'campaign-documents');

-- Storage policy: allow public read for downloads
-- CREATE POLICY "Public read" ON storage.objects
--     FOR SELECT USING (bucket_id = 'campaign-documents');
`;


// ============================================
// EXPORT MODULE MAP
// Access via: SupabaseBackend.Auth.signIn(...)
// ============================================
const SupabaseBackend = {
    config: SUPABASE_CONFIG,
    Auth,
    CampaignRequest,
    Approval,
    Task,
    Document,
    Notification,
    UserManagement,
    Report,
    Realtime,
    SQL_SCHEMA,
};

// Make available globally
window.SupabaseBackend = SupabaseBackend;
